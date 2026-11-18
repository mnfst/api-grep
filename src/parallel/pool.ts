import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { ReplyMessage, Task, TaskMessage, TaskResults, WorkerData, WorkerScanOptions } from "./messages.js";

/** A worker thread of the pool, and what it holds. */
export interface PoolWorker {
  readonly id: number;
  /** The TypeScript batch whose project it holds (its last open or chunk task). */
  held?: number;
  /** Whether it was sent what every TypeScript task of the scan shares (`TsInit`), and the file groups (`TsGroups`). */
  tsReady?: boolean;
  groupsReady?: boolean;
}

/** A task a source gives a free worker, and what to do with its outcome. */
export type Dispatch<K extends Task["kind"] = Task["kind"]> = K extends Task["kind"]
  ? { task: Extract<Task, { kind: K }>; done: (result: TaskResults[K]) => void; fail: (err: Error) => void }
  : never;

/** Hands out tasks: asked again whenever a worker is free, until it has none left. */
export interface TaskSource {
  next(worker: PoolWorker): Dispatch | undefined;
  /** Every worker died: what the source still holds will never run. */
  abort(err: Error): void;
}

/** Tasks in the order given, each to the first free worker. */
export class TaskQueue implements TaskSource {
  private readonly queue: ((w: PoolWorker) => Dispatch)[] = [];
  private readonly failures: ((err: Error) => void)[] = [];

  /** Runs the task `make` gives for the worker that takes it. */
  run<K extends Task["kind"]>(make: (w: PoolWorker) => Extract<Task, { kind: K }>): Promise<TaskResults[K]> {
    return new Promise((done, fail) => {
      this.failures.push(fail);
      this.queue.push((w) => ({ task: make(w), done, fail }) as unknown as Dispatch);
    });
  }

  next(w: PoolWorker): Dispatch | undefined {
    return this.queue.shift()?.(w);
  }

  abort(err: Error): void {
    for (const fail of this.failures) fail(err);
  }
}

interface Slot extends PoolWorker {
  thread?: Worker;
  running?: { id: number; dispatch: Dispatch };
  dead?: boolean;
}

/**
 * The worker entry next to this module: `scan-worker.js` in the build, the TypeScript source (through tsx) when
 * api-grep runs from source.
 */
function workerEntry(): { url: URL; execArgv?: string[] } {
  const built = new URL("./scan-worker.js", import.meta.url);
  if (existsSync(fileURLToPath(built))) return { url: built };
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  return { url: new URL("./scan-worker.ts", import.meta.url), execArgv: ["--import", tsx] };
}

/**
 * Worker threads for one scan, started when a task needs one, up to `size`. Sources (TypeScript chunks, other front
 * ends) are asked for a task, in the order they were added, whenever a worker is free; a task's outcome goes back to
 * its source. A worker that dies fails its task.
 */
export class ScanPool {
  private readonly slots: Slot[] = [];
  private readonly sources: TaskSource[] = [];
  private readonly entry = workerEntry();
  private nextId = 0;

  constructor(
    private readonly size: number,
    private readonly opts: WorkerScanOptions,
  ) {}

  add(source: TaskSource): void {
    this.sources.push(source);
    this.dispatch();
  }

  /** Asks the sources for work for every free worker, then for new ones; a task's outcome asks again. */
  dispatch(): void {
    for (const slot of this.slots) if (!slot.running && !slot.dead) this.offer(slot);
    while (this.slots.length < this.size) {
      const slot: Slot = { id: this.slots.length };
      const d = this.ask(slot);
      if (!d) return;
      this.start(slot);
      this.post(slot, d);
    }
  }

  private ask(slot: Slot): Dispatch | undefined {
    for (const source of this.sources) {
      const d = source.next(slot);
      if (d) return d;
    }
    return undefined;
  }

  private offer(slot: Slot): void {
    const d = this.ask(slot);
    if (d) this.post(slot, d);
  }

  private start(slot: Slot): void {
    const workerData: WorkerData = { opts: this.opts };
    const thread = new Worker(this.entry.url, { workerData, execArgv: this.entry.execArgv });
    thread.on("message", (m: ReplyMessage) => this.settle(slot, m));
    thread.on("error", (err) => this.lose(slot, err));
    thread.on("exit", (code) => this.lose(slot, new Error(`a scan thread stopped (exit code ${code})`)));
    slot.thread = thread;
    this.slots.push(slot);
  }

  private post(slot: Slot, d: Dispatch): void {
    const id = this.nextId++;
    slot.running = { id, dispatch: d };
    slot.thread!.postMessage({ id, task: d.task } satisfies TaskMessage);
  }

  private settle(slot: Slot, m: ReplyMessage): void {
    const running = slot.running;
    if (!running || running.id !== m.id) return;
    slot.running = undefined;
    if ("error" in m) running.dispatch.fail(new Error(m.error));
    else (running.dispatch.done as (r: unknown) => void)(m.result);
    this.dispatch();
  }

  private lose(slot: Slot, err: Error): void {
    if (slot.dead) return;
    slot.dead = true;
    const running = slot.running;
    slot.running = undefined;
    running?.dispatch.fail(err);
    // nothing else would ever run what the sources still hold
    if (this.slots.length >= this.size && this.slots.every((s) => s.dead)) for (const source of this.sources) source.abort(err);
  }

  async close(): Promise<void> {
    for (const s of this.slots) s.dead = true;
    await Promise.all(this.slots.flatMap((s) => (s.thread ? [s.thread.terminate()] : [])));
  }
}
