import * as ts from '@typescript/native/ast';

import type { Add } from './files';

type Emit = (relation: string, ...values: string[]) => void;

const groupOf = (
  clause: ts.ImportClause | undefined,
  specifier: string,
): string | undefined => {
  const named = clause?.namedBindings;
  if (
    clause?.phaseModifier === ts.SyntaxKind.TypeKeyword ||
    (!clause?.name &&
      named &&
      ts.isNamedImports(named) &&
      named.elements.length > 0 &&
      named.elements.every((item) => item.isTypeOnly))
  ) {
    return 'type';
  }
  if (specifier.startsWith('node:')) {
    return 'node';
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return 'relative';
  }
  if (specifier.startsWith('#')) {
    return 'alias';
  }

  return /^[\w@-][^:\\\s]*$/u.test(specifier) ? 'package' : undefined;
};

/**
 * Link consecutive top-level static import declarations in source order.
 * @param path Repository-relative source path
 * @param add Receives evidence at the current declaration
 * @returns A visitor with per-file ordering state
 */
export function importOrder(
  path: string,
  add: Add,
): (node: ts.ImportDeclaration, specifier: string) => void {
  const seen = new Set<string>();
  let previous: string | undefined;
  let count = 0;

  return (node, specifier) => {
    if (!ts.isSourceFile(node.parent)) {
      return;
    }
    const site = path + '#' + ++count;
    const line =
      node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line +
      1;
    add(['staticImport', path, specifier, site], path, line);
    if (previous) {
      add(['nextImport', previous, site], path, line);
    }
    if (seen.has(specifier)) {
      add(['repeatedImport', path, specifier], path, line);
    }
    const group = groupOf(node.importClause, specifier);
    if (group) {
      add(['importGroup', site, group], path, line);
    }
    seen.add(specifier);
    previous = site;
  };
}

// Wrapping an expression in parentheses does not insert another operation.
export const outer = (expression: ts.Expression): ts.Expression => {
  let node = expression;
  while (ts.isParenthesizedExpression(node.parent)) {
    node = node.parent;
  }

  return node;
};

interface Direct {
  name: string;
  emit: Emit;
}
export type Statements = WeakMap<ts.Statement, Direct>;

const branch = (
  direct: ts.ExpressionStatement,
  { name, emit }: Direct,
): void => {
  const arm = ts.isBlock(direct.parent) ? direct.parent : direct;
  if (ts.isIfStatement(arm.parent)) {
    emit(
      'callContext',
      arm.parent.thenStatement === arm ? 'then' : 'else',
      name,
    );
  }
};

/**
 * Classify direct syntactic contexts. A nested call in an argument, a
 * different function or a conditional expression never inherits its context.
 * @param node Invocation
 * @param call Written target and emitter at its location
 * @param statements Adjacent statement candidates
 */
export function context(
  node: ts.CallExpression | ts.NewExpression,
  call: Direct,
  statements: Statements,
): void {
  const { name, emit } = call;
  const parent = outer(node).parent;
  if (ts.isNewExpression(node)) {
    if (ts.isThrowStatement(parent)) {
      emit('callContext', 'throw-new', name);
    }

    return;
  }
  const awaited = ts.isAwaitExpression(parent);
  const direct = awaited ? outer(parent).parent : parent;
  if (ts.isReturnStatement(direct)) {
    emit('callContext', awaited ? 'return-await' : 'return', name);
  } else if (ts.isThrowStatement(direct) && !awaited) {
    emit('callContext', 'throw', name);
  } else if (ts.isExpressionStatement(direct)) {
    if (awaited) {
      emit('callContext', 'await', name);
    } else if (!ts.isOptionalChain(node)) {
      statements.set(direct, call);
    }
    branch(direct, call);
  }
}

/**
 * Compare neighboring expression statements after visiting their children.
 * There is no inference across blocks, skipped statements or function calls.
 * @param block Statement container
 * @param statements Direct call candidates within this file
 */
export function callOrder(
  block: ts.Block | ts.SourceFile,
  statements: Statements,
): void {
  let last: Direct | undefined;
  for (const statement of block.statements) {
    const current = statements.get(statement);
    if (last && current) {
      current.emit('callNext', last.name, current.name);
    }
    last = current;
  }
}

const topLevel = (awaited: ts.AwaitExpression): boolean => {
  const declaration = awaited.parent;

  return (
    ts.isVariableDeclaration(declaration) &&
    declaration.initializer === awaited &&
    ts.isVariableStatement(declaration.parent.parent) &&
    ts.isSourceFile(declaration.parent.parent.parent)
  );
};

/**
 * Distinguish unconditional direct initializers from imports in branches.
 * @param node Dynamic import call
 * @param literal Whether the module specifier is a literal
 * @param emit Observations at the import location
 */
export function dynamicImport(
  node: ts.CallExpression,
  literal: boolean,
  emit: Emit,
): void {
  emit('importSyntax', literal ? 'dynamic-literal' : 'dynamic-computed');
  const parent = outer(node).parent;
  if (!ts.isAwaitExpression(parent)) {
    return;
  }
  if (literal && topLevel(parent)) {
    emit('importSyntax', 'dynamic-top-level-literal');
  }
  emit('importSyntax', 'dynamic-awaited');
}
