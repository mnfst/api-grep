import path from "node:path";

/** `/common/api.js`: a path from the web root a browser module is served from, not from the file system's. */
const ROOT_ABSOLUTE = /^\/[^/]/;

/**
 * Resolves a root-absolute import the checker could not (`import { api } from "/common/api.js"`): the web root is a
 * directory above the importing file, so each one is tried from the nearest up, as `./common/api.js` from that
 * directory. The host reads inside the scan's root only (`bounded-fs.ts`), so no directory above it matches.
 */
export function resolveRootAbsolute<T>(name: string, containingFile: string, resolve: (spec: string, from: string) => T | undefined): T | undefined {
  if (!ROOT_ABSOLUTE.test(name)) return undefined;
  let dir = path.dirname(containingFile);
  for (;;) {
    const r = resolve(`.${name}`, path.join(dir, "index.js"));
    if (r) return r;
    const up = path.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}
