import { replayDiagnostics, type DiagnosticEntry, type DiagnosticsSink } from "../../report/diagnostics.js";

export type { DiagnosticsSink } from "../../report/diagnostics.js";

function sink(list: DiagnosticEntry[]): DiagnosticsSink {
  return {
    skip: (entry) => list.push({ kind: "skip", entry }),
    unfollow: (entry) => list.push({ kind: "unfollow", entry }),
    drop: (entry) => list.push({ kind: "drop", entry }),
  };
}

/**
 * Diagnostics of every batch, handed to the collector at the end in the order a single project gives them: what the
 * detectors reported, file by file, then the calls dropped while building, file by file.
 */
export class DeferredDiagnostics {
  readonly detected: DiagnosticEntry[] = [];
  readonly built: DiagnosticEntry[] = [];
  readonly detecting = sink(this.detected);
  readonly building = sink(this.built);

  /** Adds what another log holds (a chunk's, in chunk order), after what this one holds. */
  append(other: Pick<DeferredDiagnostics, "detected" | "built">): void {
    this.detected.push(...other.detected);
    this.built.push(...other.built);
  }

  /** `rank` orders files (paths relative to the scanned directory). */
  flush(diag: DiagnosticsSink, rank: (file: string) => number): void {
    for (const list of [this.detected, this.built]) {
      const sorted = list.map((e, i) => ({ e, i, r: rank(e.entry.file) })).sort((a, b) => a.r - b.r || a.i - b.i);
      replayDiagnostics(
        sorted.map(({ e }) => e),
        diag,
      );
      list.length = 0;
    }
  }
}
