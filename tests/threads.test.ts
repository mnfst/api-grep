import os from "node:os";
import { describe, expect, it } from "vitest";
import { HostLiterals, HostRecording } from "../src/hosts/literals.js";
import { chunkRanges } from "../src/lang/typescript/chunks.js";
import { ScanPool, type Dispatch } from "../src/parallel/pool.js";
import { threadCount } from "../src/parallel/threads.js";
import { DiagnosticsCollector, DiagnosticsRecording, replayDiagnostics } from "../src/report/diagnostics.js";
import type { Report } from "../src/report/schema.js";
import { FIXTURES, scanFixture } from "./fixture-helpers.js";

/** The report without what differs from run to run. */
const stable = (r: Report): Report => ({ ...r, stats: { ...r.stats, durationMs: 0 } });

// a few kilobytes per chunk and per batch: each tree is many chunks of several batches, spread over the threads
const SMALL = { exclude: [], chunkBytes: 3_000, batchBytes: 20_000 };

describe("a scan on several threads gives the report of one thread", () => {
  it.each(["wrappers", "resolve", "javascript", "html", "diagnostics", "hosts", "polyglot", "python", "go"])("%s", async (group) => {
    const one = await scanFixture(group, { ...SMALL, threads: 1 });
    const many = await scanFixture(group, { ...SMALL, threads: 3 });
    expect(stable(many)).toEqual(stable(one));
  }, 300_000);
});

// the chunks of a batch each start with a new checker and no cache: the answers stay those of one pass
describe("a scan in chunks gives the report of a scan in one chunk", () => {
  it.each(["wrappers", "resolve", "javascript", "html", "diagnostics"])("%s", async (group) => {
    const whole = await scanFixture(group, { exclude: [], threads: 1 });
    const chunked = await scanFixture(group, { exclude: [], threads: 1, chunkBytes: 3_000 });
    expect(stable(chunked)).toEqual(stable(whole));
  }, 300_000);
});

describe("chunks", () => {
  it("cuts files in order into ranges of about the budget, a file never split", () => {
    const files = ["a.ts", "b.ts", "c.ts", "d.ts"].map((f) => `${FIXTURES}/missing/${f}`);
    // missing files weigh nothing: one chunk
    expect(chunkRanges(files, 1)).toEqual([[0, 4]]);
    expect(chunkRanges([], 1)).toEqual([]);
    const real = ["fetch/literal.ts", "fetch/literal.ts", "fetch/literal.ts"].map((f) => `${FIXTURES}/${f}`);
    expect(chunkRanges(real, 1)).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    expect(chunkRanges(real, 1e9)).toEqual([[0, 3]]);
  });
});

describe("what a thread reports, replayed", () => {
  it("gives the hosts of literals read here", () => {
    const literals: [string, string, number][] = [
      ["https://api.acme.com/v1/users", "b.ts", 3],
      ["see https://docs.acme.com/guide", "a.ts", 9],
      ["api.other.io", "a.ts", 2],
      ["https://api.acme.com/v2", "a.ts", 1],
    ];
    const here = new HostLiterals();
    const there = new HostRecording();
    for (const [text, file, line] of literals) {
      here.add(text, file, line, "typescript");
      there.add(text, file, line, "typescript");
    }
    const replayed = new HostLiterals();
    replayed.replay(there.literals);
    expect([...replayed.seen]).toEqual([...here.seen]);
  });

  it("gives the diagnostics reported here, a limit listed once", () => {
    const report = (d: DiagnosticsCollector): void => {
      d.skip({ file: "a.py", reason: "parse-error", detail: "line 2" });
      d.unfollow({ file: "b.py", line: 3, reason: "graphql-limit", detail: "depth" });
      d.unfollow({ file: "b.py", line: 3, reason: "graphql-limit", detail: "depth" });
      d.drop({ file: "c.py", line: 1, reason: "internal-error" });
    };
    const here = new DiagnosticsCollector();
    report(here);
    const there = new DiagnosticsRecording();
    report(there);
    const replayed = new DiagnosticsCollector();
    replayDiagnostics(there.entries, replayed);
    expect(replayed.finish(3, 3)).toEqual(here.finish(3, 3));
  });
});

describe("threads", () => {
  it("takes --threads, else API_GREP_THREADS, else the cores, at least one", () => {
    expect(threadCount(3, {})).toBe(3);
    expect(threadCount(undefined, { API_GREP_THREADS: "2" })).toBe(2);
    expect(threadCount(undefined, { API_GREP_THREADS: "0" })).toBe(1);
    expect(threadCount(undefined, { API_GREP_THREADS: "many" })).toBe(1);
    expect(threadCount(undefined, {})).toBe(os.availableParallelism());
  });

  it("fails the task a thread cannot run, and the scan with it", async () => {
    const pool = new ScanPool(1, { dir: FIXTURES });
    try {
      const outcome = new Promise<unknown>((resolve, reject) => {
        const d: Dispatch<"front-end"> = { task: { kind: "front-end", index: 999, languages: [], full: false }, done: resolve, fail: reject };
        let given = false;
        pool.add({ next: () => (given ? undefined : ((given = true), d)), abort: reject });
      });
      await expect(outcome).rejects.toThrow();
    } finally {
      await pool.close();
    }
  }, 60_000);
});
