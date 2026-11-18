import { selectChanged } from "../../git.js";
import type { HostSink } from "../../hosts/literals.js";
import type { Scope, Unreadable } from "../../project.js";
import type { Call } from "../../report/schema.js";
import { chunkRanges, OpenBatch, type ChunkCtx, type ChunkResult } from "./chunks.js";
import { DeferredDiagnostics } from "./deferred.js";

export interface BatchCtx extends ChunkCtx {
  scope: Scope;
  changed?: Set<string>;
  /** Rank of each file in scope in a single project: a batch reads its files in that order. */
  order: Map<string, number>;
  hosts?: HostSink;
  /** Bytes of source per chunk (`CHUNK_BYTES`). */
  chunkBytes?: number;
}

/** A batch's files to scan, once the batches before it claimed theirs. */
export interface Claimed {
  /** The files to scan (absolute paths), in a single project's order. */
  selected: string[];
  /** Their chunks, `[from, to)` ranges of `selected`. */
  chunks: [number, number][];
}

/**
 * What the batches of a scan found. Each batch has a project of its own, dropped once its calls are built: only plain
 * data (calls, diagnostics, imported packages) outlives it. Batches are claimed, and chunks added, in batch order.
 */
export class Merged {
  readonly calls: Call[] = [];
  /** Files the batches loaded to scan (absolute paths). */
  readonly loaded: string[] = [];
  /** Those a --changed-since scan kept. */
  readonly selected: string[] = [];
  readonly scanned: string[] = [];
  readonly unreadable: Unreadable[] = [];
  /** npm packages each scanned file imports. */
  readonly imports = new Map<string, Set<string>>();
  readonly log = new DeferredDiagnostics();

  /**
   * The files a batch scans, given what its project loaded (`paths`) and the files it was made of. A file in scope is
   * scanned by its own batch (with the files that see it); a file of the scanned directory out of scope that a batch
   * imports (a minified script), by the first batch importing it.
   */
  claim(batch: { paths: string[]; unreadable: Unreadable[] }, files: string[], ctx: Pick<BatchCtx, "order" | "chunkBytes">, select?: (own: string[]) => string[]): Claimed {
    this.unreadable.push(...batch.unreadable);
    const rank = (p: string): number => ctx.order.get(p) ?? Number.MAX_SAFE_INTEGER;
    const mine = new Set(files);
    const done = new Set(this.loaded);
    const own = batch.paths.filter((p) => mine.has(p) || (!ctx.order.has(p) && !done.has(p))).sort((a, b) => rank(a) - rank(b));
    this.loaded.push(...own);
    const selected = select ? select(own) : own;
    this.selected.push(...selected);
    return { selected, chunks: chunkRanges(selected, ctx.chunkBytes) };
  }

  /** What a chunk found, after the chunks before it. */
  add(chunk: ChunkResult, hosts?: HostSink): void {
    this.calls.push(...chunk.calls);
    this.scanned.push(...chunk.scanned);
    for (const [file, packages] of chunk.imports) this.imports.set(file, new Set(packages));
    hosts?.replay(chunk.hosts);
    this.log.append(chunk);
  }

  /** Loads a batch and runs its chunks one after the other, in this thread. */
  scanBatch(files: string[], ctx: BatchCtx): void {
    const batch = new OpenBatch(ctx.scope, files);
    const changed = ctx.changed;
    const select = changed ? (own: string[]): string[] => selectChanged(batch.sourceFiles(own), changed).map((sf) => sf.getFilePath() as string) : undefined;
    const { selected, chunks } = this.claim(batch, files, ctx, select);
    for (const range of chunks) this.add(batch.run(selected, range, ctx), ctx.hosts);
  }
}
