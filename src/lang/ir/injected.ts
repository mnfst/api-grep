import type { Scoped } from "./language.js";
import type { CallExpr, ClassDef, FunctionDef, Param } from "./model.js";
import type { IrCtx } from "./raw.js";

/** Parameters whose injected value is being read. A scan is synchronous, so one set serves the whole process. */
const injecting = new Set<Param>();

/**
 * A parameter's value: the argument a wrapper expansion substituted, else what a DI container injects (`injection`).
 * The injection is not read again for a parameter it is reading: a default naming its own parameter
 * (`def f(dtype=dtype())`, read in the function's scope) would recurse until the stack overflows.
 */
export function paramValue(p: Param, fn: FunctionDef, ctx: IrCtx): Scoped | undefined {
  const sub = ctx.subst?.get(p);
  const injection = ctx.idx.lang.injection;
  if (sub || !injection || injecting.has(p)) return sub;
  injecting.add(p);
  try {
    return injection.param(p, fn, ctx);
  } finally {
    injecting.delete(p);
  }
}

/** A field nothing assigns, injected by its annotation (`@Autowired`, `@Inject lateinit var`). */
export const injectedField = (cls: ClassDef | undefined, name: string, ctx: IrCtx): Scoped | undefined => (cls ? ctx.idx.lang.injection?.field(cls, name, ctx) : undefined);

/** A container lookup (`get<HttpClient>()`): the value it is given. */
export const injectedCall = (call: CallExpr, fn: FunctionDef, ctx: IrCtx): Scoped | undefined => ctx.idx.lang.injection?.call(call, fn, ctx);
