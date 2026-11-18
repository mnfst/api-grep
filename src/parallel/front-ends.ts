import type { HostSink } from "../hosts/literals.js";
import { LANGUAGES } from "../lang/index.js";
import type { LanguageFrontEnd, LanguageScanResult } from "../lang/types.js";
import { replayDiagnostics, type DiagnosticsSink } from "../report/diagnostics.js";
import type { Language } from "../report/schema.js";
import { TaskQueue, type ScanPool } from "./pool.js";

/** What a front end run on a worker thread found, once its diagnostics and literals are handed on in report order. */
export type Elsewhere = (diag: DiagnosticsSink, hosts: HostSink | undefined) => Promise<LanguageScanResult | undefined>;

/**
 * Starts every front end that does not spread its own work over the pool (`LanguageFrontEnd.pooled`) on the pool's
 * threads, in report order, one per free thread. Each gives back what it reported: the scan's thread replays it when
 * that front end's turn comes.
 */
export function startFrontEnds(pool: ScanPool, selected: { frontEnd: LanguageFrontEnd; languages: Language[] }[], full: boolean): Map<LanguageFrontEnd, Elsewhere> {
  const queue = new TaskQueue();
  const out = new Map<LanguageFrontEnd, Elsewhere>();
  for (const { frontEnd, languages } of selected) {
    if (frontEnd.pooled) continue;
    const running = queue.run<"front-end">(() => ({ kind: "front-end", index: LANGUAGES.indexOf(frontEnd), languages, full }));
    // awaited in its turn: a failure before then is not unhandled
    running.catch(() => undefined);
    out.set(frontEnd, async (diag, hosts) => {
      const done = await running;
      replayDiagnostics(done.diagnostics, diag);
      hosts?.replay(done.hosts);
      return done.result;
    });
  }
  pool.add(queue);
  return out;
}
