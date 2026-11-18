import path from "node:path";
import { HostRecording } from "../hosts/literals.js";
import { LANGUAGES } from "../lang/index.js";
import { OpenBatch, type ChunkCtx, type ChunkResult } from "../lang/typescript/chunks.js";
import { chunkCtx, graphInput, tsSetup, type TsSetup } from "../lang/typescript/context.js";
import { groupLookup, LinkReader, type FileLinks } from "../lang/typescript/graph.js";
import { DiagnosticsRecording } from "../report/diagnostics.js";
import type { ChunkTask, FrontEndDone, FrontEndTask, LinksTask, Opened, OpenTask, Task, TsInit, WorkerScanOptions } from "./messages.js";

/** What a worker thread keeps between the tasks of its scan: the TypeScript setup and the one batch it holds. */
export class WorkerState {
  private init?: TsInit;
  private setup?: TsSetup;
  private ctx?: ChunkCtx;
  private reader?: { read: (file: string) => FileLinks };
  private held?: { batch: number; open: OpenBatch };

  constructor(private readonly opts: WorkerScanOptions) {}

  private get rootDir(): string {
    return path.resolve(this.opts.dir);
  }

  run(task: Task): unknown {
    if (task.kind === "front-end") return this.frontEnd(task);
    if (task.kind === "links") return this.links(task);
    if (task.kind === "open") return this.open(task);
    if (task.kind === "drop") return (this.held = undefined);
    return this.chunk(task);
  }

  /** A front end in this thread: what it reports is kept, for the scan's thread to replay in report order. */
  private async frontEnd(task: FrontEndTask): Promise<FrontEndDone> {
    const diag = new DiagnosticsRecording();
    const hosts = task.full ? new HostRecording() : undefined;
    const result = await LANGUAGES[task.index]!.scan({ rootDir: this.rootDir, opts: this.opts, diag, languages: task.languages, hosts });
    return { result, diagnostics: diag.entries, hosts: hosts?.literals ?? [] };
  }

  private start(init: TsInit | undefined): TsSetup {
    if (init) {
      this.init = init;
      this.setup = tsSetup(this.rootDir, this.opts, init.languages);
      this.reader = undefined;
    }
    return this.setup!;
  }

  /** One reader for the scan: its resolution caches serve every links task of this thread. */
  private links(task: LinksTask): FileLinks[] {
    const setup = this.start(task.init);
    if (!this.reader) {
      const input = graphInput(setup.scope, []);
      const reader = new LinkReader(input);
      this.reader = { read: (f) => reader.read(f, input.textOf(f)) };
    }
    return task.files.map((f) => this.reader!.read(f));
  }

  /** The batch's project, loaded unless this thread holds it already (it then drops the one it held). */
  private batch(batch: number, files: string[]): OpenBatch {
    if (this.held?.batch !== batch) {
      this.held = undefined;
      this.held = { batch, open: new OpenBatch(this.setup!.scope, files) };
    }
    return this.held.open;
  }

  private open(task: OpenTask): Opened {
    this.start(task.init);
    const { paths, unreadable } = this.batch(task.batch, task.files);
    return { paths, unreadable };
  }

  private chunk(task: ChunkTask): ChunkResult {
    const setup = this.start(task.init);
    if (task.groups) {
      const roots = task.groups.roots;
      this.ctx = chunkCtx(setup, this.opts.wrappers, roots ? groupLookup(new Map(roots)) : () => undefined, this.init!.full);
    }
    return this.batch(task.batch, task.files).run(task.selected, task.range, this.ctx!);
  }
}
