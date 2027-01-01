import * as ts from '@typescript/native/ast';

import type { EmitDetail } from './declarations';

// null is a terminated path. Forks copy their input and joins keep just the
// direct calls known to precede the next site on every continuing branch.
type Path = Set<string> | null;
const join = (a: Path, b: Path): Path => {
  return !a || !b ? (a ?? b) : new Set([...a].filter((name) => b.has(name)));
};

interface Site {
  name: string;
  at: ts.Identifier;
  before: string[];
}

const direct = (statement: ts.Statement): ts.Identifier | undefined => {
  if (!ts.isExpressionStatement(statement)) {
    return undefined;
  }
  const call = statement.expression;

  return ts.isCallExpression(call) &&
    !call.questionDotToken &&
    ts.isIdentifier(call.expression) &&
    call.arguments.length === 0
    ? call.expression
    : undefined;
};

// Exclude an unsupported function in full. In particular an opaque statement
// could itself call the required predecessor. Do not infer a missing call.
const walk = (
  node: ts.Statement,
  path: Set<string>,
  sites: Site[],
): Path | undefined => {
  if (ts.isBlock(node)) {
    let next: Path | undefined = path;
    for (const statement of node.statements) {
      if (!next) {
        return next;
      }
      next = walk(statement, next, sites);
    }

    return next;
  }
  if (ts.isReturnStatement(node) || ts.isThrowStatement(node)) {
    return null;
  }
  if (ts.isIfStatement(node) && ts.isIdentifier(node.expression)) {
    const yes = walk(node.thenStatement, new Set(path), sites);
    const no = node.elseStatement
      ? walk(node.elseStatement, path, sites)
      : path;

    return yes === undefined || no === undefined ? undefined : join(yes, no);
  }
  const target = direct(node);
  if (!target) {
    return undefined;
  }
  sites.push({ name: target.text, at: target, before: [...path] });
  path.add(target.text);

  return path;
};

/**
 * Emit branch-sensitive must-precede evidence for a closed statement subset.
 * @param body Body of one function
 * @param at Select the original call location
 */
export function flow(body: ts.Block, at: (n: ts.Node) => EmitDetail): void {
  const sites: Site[] = [];
  if (walk(body, new Set(), sites) === undefined) {
    return;
  }
  for (const { name, at: node, before } of sites) {
    const emit = at(node);
    const site = String(node.getStart());
    emit('flowCall', site, name);
    for (const prior of before) {
      emit('beforeCall', site, prior);
    }
  }
}
