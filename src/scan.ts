import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { callId } from "./assemble.js";
import { buildExamples } from "./examples/build.js";
import type { Registry } from "./detect/registry/index.js";
import { changedFiles, headCommit } from "./git.js";
import { hostCoverage } from "./hosts/coverage.js";
import { HostLiterals } from "./hosts/literals.js";
import { a2aServers } from "./a2a-servers/coverage.js";
import { mcpToolRefs } from "./mcp-refs/coverage.js";
import { errorText } from "./lang/files.js";
import { selectLanguages } from "./lang/index.js";
import { CHUNK_BYTES } from "./lang/typescript/chunks.js";
import { startFrontEnds } from "./parallel/front-ends.js";
import type { WorkerScanOptions } from "./parallel/messages.js";
import { ScanPool } from "./parallel/pool.js";
import { sourceOver, threadCount } from "./parallel/threads.js";
import { readEnvExamples, withEnvExamples } from "./model/env-examples.js";
import type { LanguageScanResult } from "./lang/types.js";
import { SCHEMA_URL, SCHEMA_VERSION, type Call, type Language, type Report, type SdkCoverage, type Stats } from "./report/schema.js";
import { DiagnosticsCollector } from "./report/diagnostics.js";
import { splitValid } from "./report/valid.js";
import { toolVersion } from "./version.js";

export interface ScanOptions {
  dir: string;
  /** Languages to scan (default: every supported language with files in scope). */
  languages?: Language[];
  /** TypeScript: tsconfig.json to load (default: nearest). */
  tsconfig?: string;
  include?: string[];
  exclude?: string[];
  changedSince?: string;
  /** TypeScript SDK registry (default: the built-in one). */
  registry?: Registry;
  repo?: string;
  wrappers?: boolean;
  /** Maximum example requests per call (default 3, 0 disables). */
  examples?: number;
  /**
   * TypeScript / JavaScript: bytes of source per checker project (default `BATCH_BYTES`). Files that can see each other
   * always share one; a smaller value only lowers the peak memory of a scan.
   */
  batchBytes?: number;
  /**
   * TypeScript / JavaScript: bytes of source per chunk of a batch (default `CHUNK_BYTES`), the unit of work of the
   * threads. The report does not depend on it beyond a checker's order of typing (`chunks.ts`); tests make it small.
   */
  chunkBytes?: number;
  /** Threads to scan with (default `API_GREP_THREADS`, else one per core); 1 scans in the calling thread only. */
  threads?: number;
  /** Receives one line per unreadable file and per dropped call (also listed in `diagnostics`); the scan never stops on them. */
  onWarning?: (message: string) => void;
}

/** Occurrences per key, most frequent first. A Map: keys come from the scanned code (`constructor` is a provider name). */
function count<T>(items: T[], key: (t: T) => string): Record<string, number> {
  const out = new Map<string, number>();
  for (const it of items) out.set(key(it), (out.get(key(it)) ?? 0) + 1);
  return Object.fromEntries([...out].sort((a, b) => b[1] - a[1]));
}

export function computeStats(calls: Call[], filesScanned: number, durationMs: number): Stats {
  return {
    filesScanned,
    callsFound: calls.length,
    byLanguage: count(calls, (c) => c.location.language),
    byClient: count(calls, (c) => c.client),
    byProvider: count(calls, (c) => c.provider),
    byHostKind: count(calls, (c) => c.hostKind),
    withBodyShape: calls.filter((c) => c.body && c.body.type !== "dynamic" && c.body.type !== "unknown").length,
    withDynamic: calls.filter((c) => c.dynamic.length > 0).length,
    redacted: 0,
    durationMs,
  };
}

function sortCalls(calls: Call[]): Call[] {
  return calls.sort((a, b) => a.location.file.localeCompare(b.location.file) || a.location.line - b.location.line || a.location.col - b.location.col);
}

/**
 * One call per request per call site: a wrapper that reaches the same request twice (a retry, two branches building it)
 * gives it once; different requests from one call site keep distinct ids.
 *
 * A call with an operation name counts among the calls of that name at its place. A call without one counts among
 * every request sent from its place, a batch once (its calls differ only by operation), so its id is the one it had
 * before operations were reported even when a wrapper sends a JSON-RPC request from the same place.
 */
export function onePerRequest(calls: Call[]): Call[] {
  const seen = new Set<string>();
  const perId = new Map<string, number>();
  const perPlace = new Map<string, number>();
  const indexOfRequest = new Map<string, number>();
  return calls.flatMap((c) => {
    const { id, operation, ...request } = c;
    const place = `${c.location.file}:${c.location.line}:${c.location.col}`;
    const sent = `${place}:${JSON.stringify(request)}`;
    const key = `${id}:${JSON.stringify(operation ?? null)}:${sent}`;
    if (seen.has(key)) return [];
    seen.add(key);
    if (!indexOfRequest.has(sent)) {
      const atPlace = perPlace.get(place) ?? 0;
      perPlace.set(place, atPlace + 1);
      indexOfRequest.set(sent, atPlace);
    }
    const named = operation?.name;
    const n = named ? (perId.get(id) ?? 0) : indexOfRequest.get(sent)!;
    if (named) perId.set(id, n + 1);
    return [n === 0 ? c : { ...c, id: callId(c.location, n, named) }];
  });
}

function withExamples(calls: Call[], max: number, opts: ScanOptions): Call[] {
  if (max <= 0) return calls;
  for (const c of calls) {
    try {
      c.examples = buildExamples(c, max);
    } catch (err) {
      opts.onWarning?.(`no examples for call at ${c.location.file}:${c.location.line}: ${errorText(err)}`);
    }
  }
  return calls;
}

interface Scanned {
  calls: Call[];
  filesSeen: number;
  filesScanned: number;
  coverage: SdkCoverage[];
  languages: Record<string, { filesSeen: number; filesScanned: number }>;
}

/** The options a worker thread gets: data only. */
function workerOptions(opts: ScanOptions): WorkerScanOptions {
  const { dir, languages, tsconfig, include, exclude, repo, wrappers, examples, batchBytes, chunkBytes } = opts;
  return { dir, languages, tsconfig, include, exclude, repo, wrappers, examples, batchBytes, chunkBytes };
}

/**
 * Worker threads for a scan of more than one thread and more than one chunk of source. A --changed-since scan reads a
 * few files, and a registry given in code cannot be handed to another thread: both scan in this one.
 */
function poolFor(rootDir: string, opts: ScanOptions, changed?: Set<string>): ScanPool | undefined {
  const threads = changed || opts.registry ? 1 : threadCount(opts.threads);
  if (threads <= 1 || !sourceOver(rootDir, opts.include, opts.exclude, opts.chunkBytes ?? CHUNK_BYTES)) return undefined;
  return new ScanPool(threads, workerOptions(opts));
}

/**
 * Runs each language front end and merges what they found, in report order. With worker threads, the front ends but
 * TypeScript's run whole on them meanwhile, and TypeScript spreads its chunks over them; what each reported is handed
 * on in the order a single thread reports it.
 */
async function scanLanguages(rootDir: string, opts: ScanOptions, diag: DiagnosticsCollector, changed?: Set<string>, hosts?: HostLiterals): Promise<Scanned> {
  const out: Scanned = { calls: [], filesSeen: 0, filesScanned: 0, coverage: [], languages: {} };
  const selected = selectLanguages(opts.languages);
  const pool = poolFor(rootDir, opts, changed);
  try {
    const elsewhere = pool ? startFrontEnds(pool, selected, !!hosts) : undefined;
    for (const { frontEnd, languages } of selected) {
      const there = elsewhere?.get(frontEnd);
      const r: LanguageScanResult | undefined = there ? await there(diag, hosts) : await frontEnd.scan({ rootDir, opts, diag, changed, languages, hosts, pool });
      if (!r) continue;
      out.calls.push(...r.calls);
      out.coverage.push(...r.coverage);
      for (const [id, counts] of Object.entries(r.files)) {
        out.filesSeen += counts.filesSeen;
        out.filesScanned += counts.filesScanned;
        out.languages[id] = counts;
      }
    }
  } finally {
    await pool?.close();
  }
  return out;
}

export async function scan(opts: ScanOptions): Promise<Report> {
  const started = Date.now();
  const rootDir = path.resolve(opts.dir);
  if (!existsSync(rootDir) || !statSync(rootDir).isDirectory()) throw new Error(`directory not found: ${rootDir}`);
  const diag = new DiagnosticsCollector(opts.onWarning);
  const changed = opts.changedSince ? await changedFiles(rootDir, opts.changedSince) : undefined;
  // a --changed-since scan sees a few files: their imports and hosts say nothing about the repo
  const hosts = changed ? undefined : new HostLiterals();
  const found = await scanLanguages(rootDir, opts, diag, changed, hosts);
  const built = withEnvExamples(onePerRequest(sortCalls(found.calls)), readEnvExamples(rootDir));
  const { valid: calls, dropped } = splitValid(withExamples(built, opts.examples ?? 3, opts));
  for (const d of dropped) diag.drop(d);
  return {
    $schema: SCHEMA_URL,
    schemaVersion: SCHEMA_VERSION,
    tool: "api-grep",
    version: toolVersion(),
    repo: opts.repo,
    commit: await headCommit(rootDir),
    calls,
    stats: computeStats(calls, found.filesScanned, Date.now() - started),
    diagnostics: diag.finish(found.filesSeen, found.filesScanned, found.languages),
    coverage: hosts ? { sdks: found.coverage, hosts: hostCoverage(hosts, calls), mcpToolRefs: mcpToolRefs(rootDir, opts), a2aServers: a2aServers(rootDir, opts) } : undefined,
  };
}
