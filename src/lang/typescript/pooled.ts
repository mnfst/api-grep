import os from "node:os";
import type { Dispatch, PoolWorker, ScanPool, TaskSource } from "../../parallel/pool.js";
import type { Opened, TsGroups, TsInit } from "../../parallel/messages.js";
import type { BatchCtx, Claimed, Merged } from "./batched.js";
import { sizeOf } from "./batches.js";
import { chunkRanges, type ChunkResult } from "./chunks.js";

/**
 * Bytes of source the threads may hold in TypeScript projects at once. A project takes about 60 to 90 bytes of heap
 * per byte of source with its checker (#68: 16 MB in a 1.5 GB heap), and every thread working on a batch loads it:
 * with many cores, a large batch is not loaded by all of them. At least one project is always held.
 */
export function heldBytesBudget(): number {
  const total = os.totalmem();
  const limit = process.constrainedMemory?.() ?? 0;
  const memory = limit > 0 && limit < total ? limit : total;
  return (memory * 0.6) / 90;
}

/** Whether `w` was sent the scan's `TsInit`; marks it sent (the task being built carries it). */
export function ready(w: PoolWorker): boolean {
  const was = !!w.tsReady;
  w.tsReady = true;
  return was;
}

/**
 * The batches of a scan as tasks for worker threads. Each batch is opened (loaded) by one thread, in batch order, and
 * claimed in batch order once its project said what it loaded; its chunks then go to any free thread, first to those
 * holding its project, then to the others (each loads it once), within `heldBytesBudget`. Results are added in batch
 * and chunk order, so the report is the one a single thread gives.
 */
class BatchSource implements TaskSource {
  private readonly opened: (Opened | undefined)[] = [];
  private readonly claimed: (Claimed | undefined)[] = [];
  private readonly pending: number[][] = [];
  private readonly results: ChunkResult[][] = [];
  /** Source bytes of each batch, and the batch each thread holds. */
  private readonly bytes: number[];
  private readonly holds = new Map<number, number>();
  /** Chunks each batch should have, before it is claimed. */
  private readonly expected: number[];
  private nextOpen = 0;
  private nextClaim = 0;
  private running = 0;
  readonly finished: Promise<void>;
  private resolve!: () => void;
  private reject!: (err: Error) => void;

  constructor(
    private readonly batches: string[][],
    private readonly merged: Merged,
    private readonly ctx: BatchCtx,
    private readonly init: TsInit,
    private readonly groups: TsGroups,
    private readonly budget = heldBytesBudget(),
  ) {
    this.bytes = batches.map((b) => b.reduce((a, f) => a + sizeOf(f), 0));
    this.expected = batches.map((b) => chunkRanges(b, ctx.chunkBytes).length);
    this.finished = new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
    this.check();
  }

  next(w: PoolWorker): Dispatch | undefined {
    if (w.held !== undefined && this.pending[w.held]?.length) return this.chunk(w, w.held);
    if (this.nextOpen < this.batches.length && this.fits(w, this.nextOpen)) return this.open(w, this.nextOpen++);
    const other = this.pending.findIndex((p, b) => p && p.length > 0 && this.fits(w, b));
    if (other >= 0) return this.chunk(w, other);
    // a batch still loading elsewhere with chunks enough for more threads: load it here too meanwhile
    for (let b = this.nextClaim; b < this.nextOpen; b++) if (w.held !== b && this.expected[b]! > this.holders(b) && this.fits(w, b)) return this.open(w, b);
    if (w.held !== undefined && this.claimed[w.held] && this.pending[w.held]!.length === 0) return this.drop(w);
    return undefined;
  }

  abort(err: Error): void {
    this.reject(err);
  }

  /** Results in batch and chunk order, added to the scan's. */
  fold(): void {
    for (const batch of this.results) for (const chunk of batch) this.merged.add(chunk, this.ctx.hosts);
  }

  private holders(batch: number): number {
    let n = 0;
    for (const b of this.holds.values()) if (b === batch) n++;
    return n;
  }

  /** Whether `w` may load `batch` in place of what it holds: the other threads' projects and this one within budget. */
  private fits(w: PoolWorker, batch: number): boolean {
    let others = 0;
    for (const [id, b] of this.holds) if (id !== w.id) others += this.bytes[b]!;
    return others === 0 || others + this.bytes[batch]! <= this.budget;
  }

  private hold(w: PoolWorker, batch: number): TsInit | undefined {
    w.held = batch;
    this.holds.set(w.id, batch);
    return ready(w) ? undefined : this.init;
  }

  private drop(w: PoolWorker): Dispatch<"drop"> {
    w.held = undefined;
    this.holds.delete(w.id);
    return { task: { kind: "drop" }, done: () => undefined, fail: (e) => this.reject(e) };
  }

  private open(w: PoolWorker, batch: number): Dispatch<"open"> {
    const init = this.hold(w, batch);
    return { task: { kind: "open", batch, files: this.batches[batch]!, init }, done: (r) => this.onOpened(batch, r), fail: (e) => this.reject(e) };
  }

  private chunk(w: PoolWorker, batch: number): Dispatch<"chunk"> {
    const k = this.pending[batch]!.shift()!;
    const { selected, chunks } = this.claimed[batch]!;
    const init = this.hold(w, batch);
    const groups = w.groupsReady ? undefined : this.groups;
    w.groupsReady = true;
    const done = (r: ChunkResult): void => {
      this.results[batch]![k] = r;
      this.running--;
      this.check();
    };
    return { task: { kind: "chunk", batch, files: this.batches[batch]!, selected, range: chunks[k]!, init, groups }, done, fail: (e) => this.reject(e) };
  }

  private onOpened(batch: number, opened: Opened): void {
    if (batch >= this.nextClaim) this.opened[batch] ??= opened;
    for (; this.nextClaim < this.batches.length && this.opened[this.nextClaim]; this.nextClaim++) {
      const b = this.nextClaim;
      const claimed = this.merged.claim(this.opened[b]!, this.batches[b]!, this.ctx);
      this.opened[b] = undefined;
      this.claimed[b] = claimed;
      this.pending[b] = claimed.chunks.map((_, k) => k);
      this.results[b] = [];
      this.running += claimed.chunks.length;
    }
    this.check();
  }

  private check(): void {
    if (this.nextClaim === this.batches.length && this.running === 0) this.resolve();
  }
}

/** Scans `batches` on the pool's threads; the scan's own thread only claims batches and adds results. */
export async function scanBatchesInPool(pool: ScanPool, batches: string[][], merged: Merged, ctx: BatchCtx, init: TsInit, groups: TsGroups): Promise<void> {
  const source = new BatchSource(batches, merged, ctx, init, groups);
  pool.add(source);
  await source.finished;
  source.fold();
}
