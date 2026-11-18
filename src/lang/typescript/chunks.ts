import type { SourceFile } from "ts-morph";
import type { BuildCtx } from "../../build-call.js";
import { clearChunkMemos } from "../../chunk-memo.js";
import { CallIndex } from "../../detect/call-index.js";
import { ReceiverResolver } from "../../detect/receiver.js";
import type { Registry } from "../../detect/registry/index.js";
import { HostRecording, type ReadLiteral } from "../../hosts/literals.js";
import { loadBatch, type Scope, type Unreadable } from "../../project.js";
import type { DiagnosticEntry } from "../../report/diagnostics.js";
import type { Call } from "../../report/schema.js";
import { setDocumentRoot } from "../../resolve/graphql-source.js";
import { sizeOf } from "./batches.js";
import { MAX_INSTANTIATIONS, MAX_TYPES, relieve, resetChecker } from "./checker-budget.js";
import { importedPackages } from "./coverage.js";
import { DeferredDiagnostics } from "./deferred.js";
import { buildAll, detectAll } from "./detect-all.js";
import { collectHostLiterals } from "./host-literals.js";

/**
 * Source text per chunk: the files of a batch are detected and built in chunks of about this size, each starting with
 * a new checker and no cache (`chunk-memo.ts`), so a chunk gives the same answer in whichever thread runs it, after
 * whichever chunks (#68's batches stay the unit of loading). A smaller batch is one chunk, as it always was.
 */
export const CHUNK_BYTES = 2_000_000;

/** `[from, to)` ranges of `files` holding about `budget` bytes of source each, in order; a file is never split. */
export function chunkRanges(files: string[], budget = CHUNK_BYTES): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  let bytes = 0;
  files.forEach((f, i) => {
    const size = sizeOf(f);
    if (i > from && bytes + size > budget) {
      out.push([from, i]);
      from = i;
      bytes = 0;
    }
    bytes += size;
  });
  if (from < files.length) out.push([from, files.length]);
  return out;
}

/**
 * A quarter of the checker budget: a chunk whose detection made that many types or instantiations drops its checker
 * before the calls are built (a monorepo of one 35 MB group otherwise built its calls with 150,000 types still held, the
 * heap at its 2 GB limit). A count, as `relieve`'s own: the report depends on the input only.
 */
const BUILD_RELIEF = { types: MAX_TYPES / 4, instantiations: MAX_INSTANTIATIONS / 4 };

/** What a chunk needs besides its batch's project, the same in every thread. */
export interface ChunkCtx {
  rootDir: string;
  registry: Registry;
  build: BuildCtx;
  wrappers: boolean;
  /** npm packages declared by the manifests around a file. */
  declared: (file: string) => Set<string>;
  groupOf: (file: string) => number | undefined;
  /** Whether to read the packages each scanned file imports and its string literals (a full scan). */
  full: boolean;
}

/** What a chunk found: plain data, so a worker thread can hand it back. */
export interface ChunkResult {
  calls: Call[];
  /** Files detected without a problem (absolute paths), in order. */
  scanned: string[];
  /** npm packages each scanned file imports (a full scan). */
  imports: [string, string[]][];
  /** The string literals of the scanned files (a full scan). */
  hosts: ReadLiteral[];
  detected: DiagnosticEntry[];
  built: DiagnosticEntry[];
}

const pathOf = (sf: SourceFile): string => sf.getFilePath();

/** A batch's project, loaded once by each thread that runs chunks of it. */
export class OpenBatch {
  /** Every file the project loaded (absolute paths), in its order. */
  readonly paths: string[];
  readonly unreadable: Unreadable[];
  private readonly byPath: Map<string, SourceFile>;
  private used = false;
  private selection?: { paths: string[]; files: SourceFile[]; calls: CallIndex };

  constructor(scope: Scope, files: string[]) {
    const loaded = loadBatch(scope, files);
    setDocumentRoot(loaded.project, scope.dir);
    this.unreadable = loaded.unreadable;
    this.byPath = new Map(loaded.files.map((sf) => [pathOf(sf), sf]));
    this.paths = [...this.byPath.keys()];
  }

  sourceFiles(paths: string[]): SourceFile[] {
    return paths.map((p) => this.byPath.get(p)!);
  }

  /** The files of a batch's chunks, and the index of their calls (syntax only: every chunk shares it). */
  private select(paths: string[]): { files: SourceFile[]; calls: CallIndex } {
    const same = this.selection && this.selection.paths.length === paths.length && this.selection.paths.every((p, i) => p === paths[i]);
    if (!same) {
      const files = this.sourceFiles(paths);
      this.selection = { paths, files, calls: new CallIndex(files) };
    }
    return this.selection!;
  }

  /**
   * Detects and builds the calls of `selected.slice(from, to)`, the files of the batch to scan being `selected`. The
   * chunk starts with a new checker and no cache: what it finds depends on its files, not on what this thread ran.
   */
  run(selected: string[], [from, to]: [number, number], ctx: ChunkCtx): ChunkResult {
    const { files, calls } = this.select(selected);
    const project = files[0]?.getProject();
    if (project && this.used) resetChecker(project);
    this.used = true;
    clearChunkMemos();
    const receivers = new ReceiverResolver(files, ctx.registry, ctx.declared, ctx.groupOf, calls);
    const log = new DeferredDiagnostics();
    const { raws, scanned } = detectAll(files.slice(from, to), { rootDir: ctx.rootDir, registry: ctx.registry, receivers, wrappers: ctx.wrappers, diag: log.detecting });
    // the types detection made are mostly not the ones building reads: a large chunk builds with a new checker
    if (project) relieve(project, BUILD_RELIEF);
    const out: ChunkResult = { calls: buildAll(raws, ctx.build, log.building), scanned: scanned.map(pathOf), imports: [], hosts: [], detected: log.detected, built: log.built };
    if (!ctx.full) return out;
    const hosts = new HostRecording();
    for (const sf of scanned) {
      out.imports.push([pathOf(sf), [...importedPackages(sf)]]);
      collectHostLiterals(sf, ctx.rootDir, hosts);
    }
    out.hosts = hosts.literals;
    return out;
  }
}
