import { statSync } from "node:fs";
import os from "node:os";
import { languageFiles, SHARED_EXCLUDES } from "../lang/files.js";
import { EXTENSIONS } from "../project.js";

/**
 * Threads a scan uses: `requested` (`--threads`), else `API_GREP_THREADS`, else one per core the process may run on.
 * One runs everything in the calling thread, as before worker threads existed.
 */
export function threadCount(requested?: number, env: NodeJS.ProcessEnv = process.env): number {
  const fromEnv = env.API_GREP_THREADS?.trim() ? Number(env.API_GREP_THREADS) : undefined;
  const n = requested ?? fromEnv ?? os.availableParallelism();
  return Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1;
}

/** Source files of every front end, by extension: an estimate of what a scan reads. */
const SOURCE_EXTENSIONS = [...Object.values(EXTENSIONS).flat(), ".py", ".ipynb", ".php", ".kt", ".kts", ".java", ".go", ".rs", ".dart", ".sh", ".bash", ".zsh"];

/**
 * Whether the source files in scope hold more than `bytes`. Below one chunk of work (`CHUNK_BYTES`), threads would only
 * cost their start: a small repository is scanned in the calling thread.
 */
export function sourceOver(dir: string, include: string[] | undefined, exclude: string[] | undefined, bytes: number): boolean {
  let total = 0;
  for (const f of languageFiles(dir, SOURCE_EXTENSIONS, include, [...SHARED_EXCLUDES, ...(exclude ?? [])])) {
    try {
      total += statSync(f).size;
    } catch {
      continue;
    }
    if (total > bytes) return true;
  }
  return false;
}
