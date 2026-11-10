import type { ModuleModel, Pos } from "./model.js";

const isPos = (v: object): v is Pos => {
  const p = v as Partial<Pos>;
  return typeof p.line === "number" && typeof p.col === "number" && typeof p.offset === "number";
};

/**
 * Moves every position of a lowered module to the file's own lines, for a file read as text laid out on other lines
 * (`ReadText.lineOf`: a notebook's cells packed one after another). Positions are found by their shape, each once.
 */
export function remapLines(module: ModuleModel, lineOf: ((line: number) => number) | undefined): ModuleModel {
  if (!lineOf) return module;
  const seen = new WeakSet<object>();
  const stack: unknown[] = [module];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    if (isPos(v)) v.line = lineOf(v.line);
    else if (v instanceof Map) for (const [k, x] of v) stack.push(k, x);
    else if (v instanceof Set) for (const x of v) stack.push(x);
    else for (const x of Object.values(v)) stack.push(x);
  }
  return module;
}
