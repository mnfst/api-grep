import type { Scoped } from "./language.js";
import type { CallExpr, FunctionDef } from "./model.js";
import type { IrCtx } from "./raw.js";

/** Calls whose `resolveCall` is running. A scan is synchronous, so one set serves the whole process. */
const active = new Set<CallExpr>();
/** Nested resolutions at most: each hook dereferences with a budget of its own, so their nesting is bounded here. */
const MAX_NESTED = 16;

/**
 * The language's `resolveCall` for `call`, unless that call is already being resolved further up: a value defined
 * from itself (`line = json.loads(line)` in a loop) would otherwise recurse until the stack overflows, each hook
 * starting a dereferencing budget of its own.
 */
export function resolveCallOf(call: CallExpr, fn: FunctionDef, ctx: IrCtx): Scoped | undefined {
  const hook = ctx.idx.lang.resolveCall;
  if (!hook || active.has(call) || active.size >= MAX_NESTED) return undefined;
  active.add(call);
  try {
    return hook(call, fn, ctx);
  } finally {
    active.delete(call);
  }
}
