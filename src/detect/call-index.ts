import { ts, type CallExpression, type NewExpression, type Node, type SourceFile } from "ts-morph";

type Call = ts.CallExpression | ts.NewExpression;

/** `unwrap` (`ast/expr.ts`) on the compiler's nodes: what a call's callee is once parentheses, casts and `await` are off. */
function unwrapped(e: ts.Expression): ts.Expression {
  let cur = e;
  while (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isNonNullExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isTypeAssertionExpression(cur) || ts.isAwaitExpression(cur)) cur = cur.expression;
  return cur;
}

/** The name a call or `new` uses; constructions are indexed apart (`new Client(x)` does not call a `Client` function). */
function calledName(call: Call, sf: ts.SourceFile): string | undefined {
  const e = unwrapped(call.expression);
  const name = ts.isIdentifier(e) ? e.getText(sf) : ts.isPropertyAccessExpression(e) ? e.name.getText(sf) : undefined;
  return name && ts.isNewExpression(call) ? `new ${name}` : name;
}

/** A file's calls, then its constructions, each in source order (as `getDescendantsOfKind` lists them). */
function callsOf(sf: ts.SourceFile): Call[] {
  const calls: Call[] = [];
  const news: Call[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n)) calls.push(n);
    else if (ts.isNewExpression(n)) news.push(n);
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(sf, visit);
  return [...calls, ...news];
}

interface Wraps {
  _getNodeFromCompilerNode(node: ts.Node): Node;
}

/**
 * Calls by the name they use across some files, indexed on first use. Syntax only, so the chunks of a batch share one
 * (`lang/typescript/chunks.ts`). The compiler's nodes are walked, and only those asked for are wrapped: wrapping every
 * call of a large project cost seconds.
 */
export class CallIndex {
  private index?: Map<string, { sf: SourceFile; node: Call }[]>;
  private readonly wrapped = new Map<string, (CallExpression | NewExpression)[]>();

  constructor(private readonly files: SourceFile[]) {}

  named(name: string): (CallExpression | NewExpression)[] {
    let out = this.wrapped.get(name);
    if (!out) {
      const found = this.build().get(name) ?? [];
      out = found.map(({ sf, node }) => (sf as unknown as Wraps)._getNodeFromCompilerNode(node) as CallExpression | NewExpression);
      this.wrapped.set(name, out);
    }
    return out;
  }

  private build(): Map<string, { sf: SourceFile; node: Call }[]> {
    if (this.index) return this.index;
    this.index = new Map();
    for (const sf of this.files) {
      for (const node of callsOf(sf.compilerNode)) {
        const n = calledName(node, sf.compilerNode);
        if (!n) continue;
        const list = this.index.get(n);
        if (list) list.push({ sf, node });
        else this.index.set(n, [{ sf, node }]);
      }
    }
    return this.index;
  }
}
