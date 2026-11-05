import { Node, type CallExpression, type NewExpression } from "ts-morph";
import type { FunctionLike } from "../ast/function.js";
import type { Callee, EvalCtx, Subst } from "../types.js";

/** What reads an instance's options: `ctx` plus the arguments the app's own factory was called with. */
export function instanceCtx(c: Callee, ctx: EvalCtx): EvalCtx {
  const args = c.instance?.factoryArgs;
  return args ? { ...ctx, subst: new Map([...(ctx.subst ?? []), ...args]) } : ctx;
}

/** A local factory's parameters bound to what `call` passes, rest parameters aside. */
export function factoryArgsOf(fn: FunctionLike, call: CallExpression | NewExpression | undefined): Subst | undefined {
  if (!call || !("getParameters" in fn)) return undefined;
  const args = call.getArguments();
  const out: Subst = new Map();
  fn.getParameters().forEach((p, i) => {
    const arg = args[i];
    if (arg && Node.isExpression(arg) && !p.isRestParameter()) out.set(p, arg);
  });
  return out.size > 0 ? out : undefined;
}

/**
 * The client a factory returns, with the factory's arguments on its instance: `createAxios({ baseURL })` returning
 * `axios.create(config)` reads the caller's `baseURL`.
 */
export function withFactoryArgs(c: Callee | undefined, args: Subst | undefined): Callee | undefined {
  return c?.instance && args ? { ...c, instance: { ...c.instance, factoryArgs: args } } : c;
}
