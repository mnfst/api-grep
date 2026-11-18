import type { ReadLiteral } from "../hosts/literals.js";
import type { ChunkResult } from "../lang/typescript/chunks.js";
import type { FileLinks } from "../lang/typescript/graph.js";
import type { LanguageScanResult } from "../lang/types.js";
import type { CheckerLanguage, Unreadable } from "../project.js";
import type { DiagnosticEntry } from "../report/diagnostics.js";
import type { Language } from "../report/schema.js";
import type { ScanOptions } from "../scan.js";

/** The options of a scan a worker thread is given: data only (no callback, no custom registry). */
export type WorkerScanOptions = Omit<ScanOptions, "registry" | "onWarning" | "changedSince" | "threads">;

/** A whole front end other than TypeScript's (`LANGUAGES[index]`), run in a worker. */
export interface FrontEndTask {
  kind: "front-end";
  index: number;
  languages: Language[];
  /** Whether the scan reads string literals for `coverage.hosts` (a full scan). */
  full: boolean;
}

export interface FrontEndDone {
  result?: LanguageScanResult;
  diagnostics: DiagnosticEntry[];
  hosts: ReadLiteral[];
}

/** What every TypeScript task of a scan needs, sent once to each worker. */
export interface TsInit {
  languages: CheckerLanguage[];
  /** Whether chunks read imports and string literals (a full scan). */
  full: boolean;
}

/** The file graph's group of each file it reached (`FileGroups.roots`), none for a repository in one group. */
export interface TsGroups {
  roots?: [string, number][];
}

/** Reads what some files in scope link to, for the file graph (`graph.ts`). */
export interface LinksTask {
  kind: "links";
  files: string[];
  init?: TsInit;
}

/** Loads a batch's project and keeps it, dropping the one the worker held. */
export interface OpenTask {
  kind: "open";
  batch: number;
  files: string[];
  init?: TsInit;
}

export interface Opened {
  paths: string[];
  unreadable: Unreadable[];
}

/** Runs a chunk of a batch, loading the batch first when the worker holds another. */
export interface ChunkTask {
  kind: "chunk";
  batch: number;
  files: string[];
  selected: string[];
  range: [number, number];
  init?: TsInit;
  /** Sent with a worker's first chunk. */
  groups?: TsGroups;
}

/** Drops the batch the worker holds: it has no chunk left, and other threads may need the memory. */
export interface DropTask {
  kind: "drop";
}

export type Task = FrontEndTask | LinksTask | OpenTask | ChunkTask | DropTask;

export interface TaskResults {
  "front-end": FrontEndDone;
  links: FileLinks[];
  open: Opened;
  chunk: ChunkResult;
  drop: undefined;
}

/** What the main thread posts: a task and its id. */
export interface TaskMessage {
  id: number;
  task: Task;
}

/** What a worker posts back: the task's result, or why it failed. */
export type ReplyMessage = { id: number; result: unknown } | { id: number; error: string };

export interface WorkerData {
  opts: WorkerScanOptions;
}
