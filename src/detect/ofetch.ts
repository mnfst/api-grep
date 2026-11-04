import { Node, type CallExpression, type Expression, type NewExpression } from "ts-morph";
import type { Callee, EvalCtx, RawCall } from "../types.js";
import { unwrap } from "../ast/expr.js";
import { getProp, toObjectLiteral } from "../ast/object.js";
import { exportedChain, factoryOptions } from "./callee.js";

/** ofetch's functions: `ofetch(url, opts)`, `$fetch(url, opts)` and their `.raw`, which sends the same request. */
const OFETCH_NAMES = new Set(["ofetch", "$fetch"]);
/** Nuxt's composables that send one request each: `useFetch(url, opts)` is `useAsyncData` over `$fetch(url, opts)`. */
const NUXT_COMPOSABLES = new Set(["useFetch", "useLazyFetch"]);
/** Where they come from: an auto-import (`callee.ts`), or Nuxt's aliases written out (`import { useFetch } from "#app"`). */
const OFETCH_PKGS = new Set(["ofetch", "#imports"]);
const NUXT_PKGS = new Set(["nuxt", "#app", "#imports"]);

function ofetchCall(callee: Callee): boolean {
  const ch = exportedChain(callee);
  const raw = ch.length === 2 && ch[1] === "raw";
  if ((ch.length === 1 || raw) && OFETCH_NAMES.has(ch[0]!)) return true;
  // an instance: `const api = $fetch.create({ baseURL })`, then `api(url)` / `api.raw(url)`
  return !!callee.instance && callee.instance.chain.at(-1) === "create" && (ch.length === 0 || (ch.length === 1 && ch[0] === "raw"));
}

function nuxtCall(node: CallExpression, callee: Callee): boolean {
  const ch = exportedChain(callee);
  if (ch.length !== 1 || !NUXT_COMPOSABLES.has(ch[0]!)) return false;
  // `useFetch(url).post(body).json()` is VueUse's composable, whose verb comes after the call
  const parent = node.getParent();
  return !(Node.isPropertyAccessExpression(parent) && Node.isCallExpression(parent.getParent()));
}

/** `useFetch(() => \`/api/${id}\`)`: the URL a getter returns. */
function urlOf(arg: Expression | undefined): Expression | undefined {
  const u = arg ? unwrap(arg) : undefined;
  if (u && Node.isArrowFunction(u)) {
    const body = u.getBody();
    return Node.isExpression(body) ? body : undefined;
  }
  return arg;
}

/**
 * ofetch (`ofetch`, `$fetch`, the instances `create` makes) and Nuxt's `useFetch` / `useLazyFetch`: fetch's options plus
 * `query` (or `params`) and `baseURL`; an object body is sent as JSON. Nuxt and Nitro make `$fetch` and the
 * composables globals (`callee.ts`).
 */
export function detectOfetch(node: CallExpression | NewExpression, callee: Callee, ctx: EvalCtx = {}): RawCall | null {
  if (!Node.isCallExpression(node)) return null;
  const pkg = callee.package ?? "";
  if (!(OFETCH_PKGS.has(pkg) && ofetchCall(callee)) && !(NUXT_PKGS.has(pkg) && nuxtCall(node, callee))) return null;
  const [url, opts] = node.getArguments() as Expression[];
  const instOpts = factoryOptions(callee, ["create"]);
  const raw: RawCall = {
    node,
    client: "fetch",
    urlExpr: urlOf(url),
    baseUrlExpr: getProp(opts, "baseURL", ctx) ?? getProp(instOpts, "baseURL", ctx),
    methodExpr: getProp(opts, "method", ctx),
    bodyExpr: getProp(opts, "body", ctx),
    bodyKey: "body",
    queryExpr: getProp(opts, "query", ctx) ?? getProp(opts, "params", ctx),
    headersExpr: getProp(opts, "headers", ctx),
    instanceHeadersExpr: getProp(instOpts, "headers", ctx),
    optionsExpr: opts,
  };
  if (opts && !toObjectLiteral(opts, ctx)) raw.optionsOpaque = true;
  return raw;
}
