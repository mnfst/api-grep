import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig } from "tsup";
import { BUILT_GRAMMARS, GRAMMARS } from "../src/lang/grammars.js";

export default defineConfig({
  // the worker threads of a scan load `scan-worker.js` from the directory of the bundle that starts them
  entry: { cli: "src/cli.ts", index: "src/index.ts", "scan-worker": "src/parallel/scan-worker.ts" },
  format: ["esm"],
  target: "node20",
  // tsup 8 sets `baseUrl: "."` on its own declaration build, which TypeScript 6
  // deprecates; tsconfig.json has no baseUrl. tsup 9 drops it, but needs Node 22.18+.
  dts: { entry: "src/index.ts", compilerOptions: { ignoreDeprecations: "6.0" } },
  clean: true,
  sourcemap: true,
  banner: { js: "#!/usr/bin/env node" },
  splitting: false,
  onSuccess: () => {
    const require = createRequire(import.meta.url);
    mkdirSync("dist/grammars", { recursive: true });
    for (const [name, pkg] of Object.entries(GRAMMARS)) {
      const file = `tree-sitter-${name}.wasm`;
      copyFileSync(require.resolve(`${pkg}/${file}`), path.join("dist/grammars", file));
    }
    // grammars built from source and committed (`pnpm gen:dart-grammar`), with their license
    for (const [name, rel] of Object.entries(BUILT_GRAMMARS)) {
      const file = path.join("src/lang", rel);
      copyFileSync(file, path.join("dist/grammars", `tree-sitter-${name}.wasm`));
      copyFileSync(file.replace(/\.wasm$/, ".LICENSE"), path.join("dist/grammars", `tree-sitter-${name}.LICENSE`));
    }
    return Promise.resolve();
  },
});
