/**
 * Rewrites of valid Go the grammar does not parse, tried only on a file that does not parse as written, and kept only
 * when the rewrite parses:
 * - Go 1.26's `new(expr)` (`Owner: new("alice")`): the grammar reads `new`'s argument as a type only, so `new` of a
 *   value that is no type is blanked, the same length, leaving the parenthesized value (what it points to);
 * - a newline is added after the last declaration, which the grammar wants (nothing moves).
 */

const NEW_CALL = /(?<![\w.])new\(/g;
// what the grammar reads as a type: pointers, slices, arrays and maps of a (qualified) name, or a generic instance
const TYPE_ARG = /^\s*(?:\*|\[\d*\]|map\[[\w.*[\]]+\])*\s*[A-Za-z_][\w.]*(?:\[[\w.*,\s[\]]*\])?\s*$/;

/** The index of the `)` closing the `(` at `open`, skipping strings and runes; -1 when unbalanced. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch && text[i] !== "\n"; i++) if (text[i] === "\\") i++;
    } else if (ch === "`") {
      i = text.indexOf("`", i + 1);
      if (i < 0) return -1;
    } else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }
  return -1;
}

export function repairGo(text: string): string {
  let out = text;
  for (const m of text.matchAll(NEW_CALL)) {
    const open = m.index + 3;
    const end = closing(text, open);
    if (end > 0 && !TYPE_ARG.test(text.slice(open + 1, end))) out = `${out.slice(0, m.index)}   ${out.slice(open)}`;
  }
  return `${out}\n`;
}
