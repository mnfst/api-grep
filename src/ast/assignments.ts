import { Node, SyntaxKind, type BinaryExpression, type SourceFile } from "ts-morph";

const ASSIGNS = new Set([SyntaxKind.EqualsToken, SyntaxKind.QuestionQuestionEqualsToken, SyntaxKind.BarBarEqualsToken]);
const BY_FILE = new WeakMap<SourceFile, Map<string, BinaryExpression[]>>();

/**
 * The assignments of a file to a bare name (`x = v`, `x ??= v`, `x ||= v`), in source order. The file is walked once
 * and looked up by name after: a walk per variable read made large files (an HTML page's scripts) quadratic.
 */
export function assignmentsTo(sf: SourceFile, name: string): BinaryExpression[] {
  let byName = BY_FILE.get(sf);
  if (!byName) {
    byName = new Map();
    for (const bin of sf.getDescendantsOfKind(SyntaxKind.BinaryExpression)) {
      const left = bin.getLeft();
      if (!ASSIGNS.has(bin.getOperatorToken().getKind()) || !Node.isIdentifier(left)) continue;
      const list = byName.get(left.getText());
      if (list) list.push(bin);
      else byName.set(left.getText(), [bin]);
    }
    BY_FILE.set(sf, byName);
  }
  return byName.get(name) ?? [];
}

/** `assignmentsTo` inside `scope` (a function, or the file). */
export function assignmentsIn(scope: Node, name: string): BinaryExpression[] {
  const all = assignmentsTo(scope.getSourceFile(), name);
  if (Node.isSourceFile(scope)) return all;
  const [start, end] = [scope.getPos(), scope.getEnd()];
  return all.filter((b) => b.getPos() >= start && b.getEnd() <= end);
}
