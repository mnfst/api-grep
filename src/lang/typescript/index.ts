import path from "node:path";
import type { Registry } from "../../detect/registry/index.js";
import { relativePosix } from "../../files.js";
import { languageOf } from "../../language.js";
import type { PackageJsonReader } from "../../package-json.js";
import type { TsInit } from "../../parallel/messages.js";
import { TaskQueue, type ScanPool } from "../../parallel/pool.js";
import { leftOutOf, tsFiles, type CheckerLanguage, type Scope, type Unreadable } from "../../project.js";
import type { Call } from "../../report/schema.js";
import { formCall } from "../html/forms.js";
import type { LanguageFrontEnd, LanguageScanInput, LanguageScanResult } from "../types.js";
import { Merged } from "./batched.js";
import { BATCH_BYTES, packBatches, projectOrder, sizeOf } from "./batches.js";
import { chunkRanges } from "./chunks.js";
import { chunkCtx, graphInput, tsSetup, type TsSetup } from "./context.js";
import { importsCoverage } from "./coverage.js";
import { fileGroups, type FileGroups, type FileLinks } from "./graph.js";
import { ready, scanBatchesInPool } from "./pooled.js";

export const CHECKER_LANGUAGES: CheckerLanguage[] = ["typescript", "javascript", "html"];

/** Form submissions of the HTML pages in scope whose inline scripts could be read (a skipped page sends nothing). */
function formCalls(scope: Scope, pages: string[], scanned: Set<string>): Call[] {
  return pages.flatMap((p) => {
    const doc = scope.html.get(p)!;
    return doc.script && !scanned.has(p) ? [] : doc.forms.map((f) => formCall(f, relativePosix(scope.dir, p), scope.envHints));
  });
}

/** Files seen and scanned per language (an HTML page without inline script is scanned for its forms). */
function fileCounts(seen: string[], scanned: string[]): LanguageScanResult["files"] {
  const out: LanguageScanResult["files"] = {};
  for (const [list, key] of [[seen, "filesSeen"], [scanned, "filesScanned"]] as const) {
    for (const f of list) {
      const counts = (out[languageOf(f)] ??= { filesSeen: 0, filesScanned: 0 });
      counts[key]++;
    }
  }
  return out;
}

/** The files a project would hold: a page or component without script, or that could not be read, is none. */
function sourceFiles(scope: Scope): string[] {
  const unreadable = new Set(scope.unreadable.map((u) => u.path));
  return scope.files.filter((f) => !unreadable.has(f) && (!scope.html.has(f) || !!scope.html.get(f)?.script));
}

/** Files in scope per links task: what the file graph reads of them is read on the pool's threads. */
const LINKS_PER_TASK = 400;

/** What the file graph needs of each file in scope, read on the pool's threads, in order. */
async function readLinks(pool: ScanPool, files: string[], init: TsInit): Promise<FileLinks[]> {
  const queue = new TaskQueue();
  const slices: Promise<FileLinks[]>[] = [];
  for (let i = 0; i < files.length; i += LINKS_PER_TASK) {
    const slice = files.slice(i, i + LINKS_PER_TASK);
    slices.push(queue.run<"links">((w) => ({ kind: "links", files: slice, init: ready(w) ? undefined : init })));
  }
  pool.add(queue);
  return (await Promise.all(slices)).flat();
}

/** A repository whose source fits in one batch is one group: reading every file's imports first would only cost time. */
async function groupsOf(files: string[], scope: Scope, budget: number, pool: ScanPool | undefined, init: TsInit): Promise<FileGroups> {
  if (files.reduce((a, f) => a + sizeOf(f), 0) <= budget) return { groups: [files.map((_, i) => i)], groupOf: () => undefined };
  const known = pool ? await readLinks(pool, files, init) : undefined;
  return fileGroups({ ...graphInput(scope, files), known: known && ((i) => known[i]) });
}

/**
 * Scans the files in batches of files that can see each other, each in a project of its own (#68): a large monorepo
 * no longer holds every syntax tree and type at once. A batch reads its files in the order a single project would.
 * With a pool, the chunks of the batches run on its worker threads; the report is the same.
 */
async function scanBatches(setup: TsSetup, input: LanguageScanInput, languages: CheckerLanguage[]): Promise<Merged> {
  const { scope } = setup;
  const files = sourceFiles(scope);
  const budget = input.opts.batchBytes ?? BATCH_BYTES;
  const init = { languages, full: !input.changed };
  const { groups, groupOf, roots } = await groupsOf(files, scope, budget, input.pool, init);
  const merged = new Merged();
  const ctx = {
    ...chunkCtx(setup, input.opts.wrappers, groupOf, !input.changed),
    scope,
    changed: input.changed,
    order: projectOrder(files),
    hosts: input.hosts,
    chunkBytes: input.opts.chunkBytes,
  };
  const batches = packBatches(files, groups, budget, input.changed);
  // one chunk of work gains nothing from another thread
  const chunks = batches.reduce((n, b) => n + chunkRanges(b, ctx.chunkBytes).length, 0);
  if (input.pool && chunks > 1) await scanBatchesInPool(input.pool, batches, merged, ctx, init, { roots: roots && [...roots] });
  else for (const batch of batches) merged.scanBatch(batch, ctx);
  return merged;
}

/** Orders by `rank`, keeping the order of equals. */
function sortedBy<T>(items: T[], rank: (t: T) => number): T[] {
  return items
    .map((t, i) => ({ t, i, r: rank(t) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.t);
}

/** Unreadable files in load order, and files --include / --exclude left out, reported before what the batches found. */
function reportScope(scope: Scope, merged: Merged, input: LanguageScanInput): { unreadable: Unreadable[]; leftOut: string[] } {
  const index = new Map(scope.files.map((f, i) => [f, i]));
  let unreadable = sortedBy([...scope.unreadable, ...merged.unreadable], (u) => index.get(u.path) ?? 0);
  if (input.changed) unreadable = unreadable.filter((u) => input.changed!.has(u.path));
  for (const u of unreadable) input.diag.skip({ file: u.file, reason: "parse-error", detail: u.detail });
  if (input.changed) return { unreadable, leftOut: [] };
  const leftOut = leftOutOf(scope, [...merged.loaded, ...unreadable.map((u) => u.path)]);
  for (const l of leftOut) input.diag.skip(l);
  return { unreadable, leftOut: leftOut.map((l) => path.join(scope.dir, l.file)) };
}

/** Rank of each file (absolute path) in a single project of every file, the dependencies the batches pulled in last. */
function singleProjectOrder(scope: Scope, merged: Merged): (file: string) => number {
  const sources = new Set(sourceFiles(scope));
  const failed = new Set(merged.unreadable.map((u) => u.path));
  const order = projectOrder([...sources].filter((f) => !failed.has(f)).concat(merged.loaded.filter((f) => !sources.has(f))));
  return (file) => order.get(file) ?? Number.MAX_SAFE_INTEGER;
}

/** Calls, diagnostics, coverage and file counts of the batches, in the order of a single-project scan. */
function finish(scope: Scope, merged: Merged, input: LanguageScanInput, registry: Registry, packages: PackageJsonReader): LanguageScanResult {
  const { unreadable, leftOut } = reportScope(scope, merged, input);
  const rank = singleProjectOrder(scope, merged);
  const relative = new Map(merged.loaded.map((f) => [relativePosix(scope.dir, f), rank(f)]));
  const rankOf = (file: string): number => relative.get(file) ?? Number.MAX_SAFE_INTEGER;
  merged.log.flush(input.diag, rankOf);
  const selected = new Set(merged.selected);
  const pages = [...scope.html.keys()].filter((p) => !input.changed || input.changed.has(p) || selected.has(p));
  const scanned = new Set(merged.scanned);
  const calls = [...sortedBy(merged.calls, (c) => rankOf(c.location.file)), ...formCalls(scope, pages, scanned)];
  const plainPages = pages.filter((p) => !scope.html.get(p)!.script);
  const pageImports = pages.filter((p) => scanned.has(p) || plainPages.includes(p)).map((p) => ({ file: p, packages: scope.html.get(p)!.cdnPackages }));
  const imports = new Map(sortedBy([...merged.imports], ([f]) => rank(f)));
  // a --changed-since scan sees a few files: their imports say nothing about the repo's SDKs
  const coverage = input.changed ? [] : importsCoverage(scope.dir, imports, calls, registry, pageImports, packages).sdks;
  const kept = sortedBy(input.changed ? merged.selected : merged.loaded, rank);
  const seen = [...kept, ...(input.changed ? [] : leftOut), ...unreadable.map((u) => u.path)];
  return { calls, files: fileCounts([...seen, ...plainPages], [...scanned, ...plainPages]), coverage };
}

async function scanTypeScript(input: LanguageScanInput): Promise<LanguageScanResult | undefined> {
  const { rootDir, opts } = input;
  const languages = CHECKER_LANGUAGES.filter((l) => input.languages.includes(l));
  // a directory without TypeScript, JavaScript or HTML (a Python repository) never pays for a ts-morph Project
  if (tsFiles(rootDir, undefined, [], languages).length === 0) return undefined;
  const setup = tsSetup(rootDir, opts, languages);
  return finish(setup.scope, await scanBatches(setup, input, languages), input, setup.registry, setup.packages);
}

export const typescript: LanguageFrontEnd = { ids: CHECKER_LANGUAGES, ecosystem: "npm", pooled: true, scan: scanTypeScript };
