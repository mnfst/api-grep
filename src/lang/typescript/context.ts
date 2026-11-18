import { readFileSync } from "node:fs";
import path from "node:path";
import { boundedResolutionHost } from "../../bounded-fs.js";
import { defaultRegistry, type Registry } from "../../detect/registry/index.js";
import { PackageJsonReader } from "../../package-json.js";
import { scopeOf, type CheckerLanguage, type Scope } from "../../project.js";
import type { ScanOptions } from "../../scan.js";
import type { ChunkCtx } from "./chunks.js";
import { declaredPackages } from "./coverage.js";
import type { GraphInput } from "./graph.js";

/** npm packages declared by the package.json files between a file and the scanned directory, read once per directory. */
function declaredNear(rootDir: string, packages: PackageJsonReader): (file: string) => Set<string> {
  const memo = new Map<string, Set<string>>();
  return (file) => {
    const dir = path.dirname(file);
    let out = memo.get(dir);
    if (!out) memo.set(dir, (out = declaredPackages(rootDir, [file], packages)));
    return out;
  };
}

/** What the TypeScript scan reads once: the files in scope, the registry, the package.json files. */
export interface TsSetup {
  scope: Scope;
  registry: Registry;
  packages: PackageJsonReader;
}

/** The same in every thread of a scan, given the same options. */
export function tsSetup(rootDir: string, opts: Pick<ScanOptions, "tsconfig" | "include" | "exclude" | "registry">, languages: CheckerLanguage[]): TsSetup {
  const scope = scopeOf({ dir: rootDir, tsconfig: opts.tsconfig, include: opts.include, exclude: opts.exclude, languages });
  return { scope, registry: opts.registry ?? defaultRegistry(), packages: new PackageJsonReader(rootDir) };
}

/** What every chunk of a scan shares. */
export function chunkCtx({ scope, registry, packages }: TsSetup, wrappers: boolean | undefined, groupOf: (file: string) => number | undefined, full: boolean): ChunkCtx {
  return {
    rootDir: scope.dir,
    registry,
    build: { rootDir: scope.dir, envHints: scope.envHints, sdkVersion: (file: string, name: string) => packages.versionOf(file, name) },
    wrappers: wrappers !== false,
    declared: declaredNear(scope.dir, packages),
    groupOf,
    full,
  };
}

/** The text the checker reads for a file in scope: an HTML page's or a component's scripts, else the file. */
function textOf(scope: Scope): (file: string) => string | undefined {
  return (file) => {
    const doc = scope.html.get(file);
    if (doc) return doc.script || undefined;
    try {
      return readFileSync(file, "utf8");
    } catch {
      return undefined;
    }
  };
}

/** What the file graph reads of `files`, the same in every thread. */
export function graphInput(scope: Scope, files: string[]): GraphInput {
  return { files, options: scope.options, optionsFor: (f) => scope.aliases.optionsFor(f), textOf: textOf(scope), host: boundedResolutionHost(scope.root) };
}
