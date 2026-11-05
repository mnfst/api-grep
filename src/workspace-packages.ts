import path from "node:path";
import { packageFromSpecifier } from "./ast/origin.js";
import { readConfigFile } from "./files.js";
import { sdkPackages } from "./normalize/provider.js";

/** A package of the repository: its directory and the files its package.json names as its entry. */
interface LocalPackage {
  dir: string;
  entries: string[];
  /** `exports` subpaths given as one file: `"./client": "./src/client.ts"`. */
  subpaths: Map<string, string>;
}

/** Entry files tried when the package.json names none that exists (its `main` is a build output the repository lacks). */
const FALLBACK_ENTRIES = ["./src/index", "./index", "./lib/index"];
/** Package directories read per scan: a bound on hostile input. */
const MAX_PACKAGES = 5000;

type Resolve<T> = (spec: string, from: string) => T | undefined;

/**
 * The packages a monorepo holds, imported by name (`import { client } from "@acme/http"` in `apps/web`, the package in
 * `packages/http`). Without node_modules the checker resolves no such import, and every call made through the
 * package's helpers is lost. An import the checker could not resolve whose package name a package.json of the
 * repository declares resolves to that package's source: the entry its package.json names (`source`, `types`,
 * `module`, `main`, `exports`), else `src/index`. A name the registries know (`openai`, a vendored SDK) keeps reading
 * as the SDK. The checker resolves these imports, the file graph does not (`graph.ts`): a package every app imports
 * would join the whole repository in one group, past what a heap holds. Each batch still loads the package's files
 * it imports, to resolve its calls, and the package is scanned once, in its own batch.
 */
export class WorkspacePackages {
  private byName?: Map<string, LocalPackage>;

  constructor(
    private readonly root: string,
    private readonly files: readonly string[],
  ) {}

  resolve<T>(spec: string, resolve: Resolve<T>): T | undefined {
    const name = packageFromSpecifier(spec);
    if (!name || spec.startsWith("node:") || !/^[@\w]/.test(spec)) return undefined;
    const pkg = this.packages().get(name);
    if (!pkg) return undefined;
    const from = path.join(pkg.dir, "index.ts");
    const sub = spec.slice(name.length).replace(/^\//, "");
    const candidates = sub ? [pkg.subpaths.get(`./${sub}`), `./${sub}`, `./src/${sub}`] : [...pkg.entries, ...FALLBACK_ENTRIES];
    for (const c of candidates) {
      const r = c ? resolve(c, from) : undefined;
      if (r) return r;
    }
    return undefined;
  }

  private packages(): Map<string, LocalPackage> {
    if (this.byName) return this.byName;
    const sdks = sdkPackages("npm");
    const out = new Map<string, LocalPackage>();
    for (const dir of this.packageDirs()) {
      const pkg = readPackage(dir, this.root);
      // two packages of one name: neither is the one an import means
      if (!pkg || sdks.has(pkg.name)) continue;
      if (out.has(pkg.name)) out.set(pkg.name, { dir: "", entries: [], subpaths: new Map() });
      else out.set(pkg.name, pkg.local);
    }
    for (const [name, p] of out) if (!p.dir) out.delete(name);
    return (this.byName = out);
  }

  /** Directories holding a source file or above one, up to the root, outside node_modules. */
  private packageDirs(): string[] {
    const dirs = new Set<string>();
    for (const f of this.files) {
      if (f.split(/[\\/]/).includes("node_modules")) continue;
      for (let d = path.dirname(f); d.startsWith(this.root) && !dirs.has(d); d = path.dirname(d)) {
        dirs.add(d);
        if (dirs.size >= MAX_PACKAGES || d === this.root) break;
      }
    }
    return [...dirs];
  }
}

function readPackage(dir: string, root: string): { name: string; local: LocalPackage } | undefined {
  const text = readConfigFile(path.join(dir, "package.json"), root);
  if (text === undefined) return undefined;
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (!json || typeof json !== "object" || typeof json.name !== "string" || !json.name) return undefined;
  const entries = ["source", "types", "typings", "module", "main"].flatMap((k) => (typeof json[k] === "string" ? [relative(json[k])] : []));
  const subpaths = new Map<string, string>();
  const exp = json.exports;
  if (typeof exp === "string") entries.unshift(relative(exp));
  else if (exp && typeof exp === "object") {
    for (const [key, value] of Object.entries(exp as Record<string, unknown>)) {
      const file = exportTarget(value);
      if (!file) continue;
      if (key === ".") entries.unshift(relative(file));
      else if (key.startsWith("./") && !key.includes("*")) subpaths.set(key, relative(file));
    }
  }
  return { name: json.name, local: { dir, entries, subpaths } };
}

/** `"./src/index.ts"`, or the first file of a conditions object (`{ "types": ..., "import": ... }`). */
function exportTarget(value: unknown, depth = 0): string | undefined {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || depth > 3) return undefined;
  for (const v of Object.values(value as Record<string, unknown>)) {
    const t = exportTarget(v, depth + 1);
    if (t) return t;
  }
  return undefined;
}

/**
 * `./src/index` for `src/index.ts`: tried without a TypeScript extension, which the checker only accepts in an import
 * that writes one (the import here is the package's name).
 */
function relative(p: string): string {
  const bare = p.replace(/\.d\.[cm]?ts$|\.[cm]?tsx?$/, "");
  return bare.startsWith("./") || bare.startsWith("../") ? bare : `./${bare}`;
}
