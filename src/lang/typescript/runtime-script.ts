import { ts } from "ts-morph";

/** `#!/usr/bin/env node` (or bun, deno, tsx, ts-node, zx): a file a server runtime runs, as a module of its own. */
const RUNTIME_SHEBANG = /^#![^\n]*\b(?:node|nodejs|bun|deno|tsx|ts-node|zx)\b/;
const JS = /\.(?:[cm]?jsx?|html?)$/i;

/** Text that starts with a server runtime's `#!` line. */
export function runsOnServerRuntime(text: string): boolean {
  return RUNTIME_SHEBANG.test(text);
}

/**
 * A JavaScript file without `import` / `export` that calls `require(x)` is a CommonJS module for the checker: its
 * declarations stay in the file. Any other script shares them with every file (a wrong "script" only merges more).
 */
export function isCommonJs(sf: ts.SourceFile): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "require" && n.arguments.length === 1) found = true;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

/** The checker's own view: an ES module, or a JavaScript file that `require`s. */
export function checkerModule(sf: ts.SourceFile, file: string): boolean {
  return ts.isExternalModule(sf) || (JS.test(file) && isCommonJs(sf));
}

/**
 * The text the checker should read for `file`: a Node / Bun / Deno script without `import`, `export` or `require`
 * gets `export {}` after its last line. Node runs every file in a scope of its own; the checker reads such a file as
 * a browser script and shares its top-level names with every other one, so 50 command-line scripts each declaring
 * `const BASE_URL` all read the first one's. Code positions do not move. Undefined: read the file as it is.
 */
export function ownScopeText(file: string, text: string): string | undefined {
  if (!runsOnServerRuntime(text)) return undefined;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  return checkerModule(sf, file) ? undefined : `${text}\nexport {};\n`;
}
