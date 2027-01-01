import * as ts from '@typescript/native/ast';

import type { Checker } from '@typescript/native/async';

export interface Target {
  text: string;
  root?: ts.Identifier;
}

interface Invocation {
  runner: Target | undefined;
  target: Target;
  emit: (relation: string, ...values: string[]) => void;
}

interface Binding {
  from: string;
  declared: ts.Identifier;
  original: string;
}

const namedImports = (source: ts.SourceFile): Map<string, Binding> => {
  const bindings = new Map<string, Binding>();
  for (const node of source.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    ) {
      continue;
    }
    const clause = node.importClause;
    const names = clause?.namedBindings;
    if (
      !names ||
      !ts.isNamedImports(names) ||
      clause.phaseModifier === ts.SyntaxKind.TypeKeyword
    ) {
      continue;
    }
    for (const item of names.elements) {
      if (
        item.isTypeOnly ||
        item.propertyName?.text === 'default' ||
        (item.propertyName && !ts.isIdentifier(item.propertyName))
      ) {
        continue;
      }
      bindings.set(item.name.text, {
        from: node.moduleSpecifier.text,
        declared: item.name,
        original: item.propertyName?.text ?? item.name.text,
      });
    }
  }

  return bindings;
};

interface Reference extends Binding {
  used: ts.Identifier;
  name: string;
}

const candidate = (
  names: Map<string, Binding>,
  target: Target,
): Reference | undefined => {
  const { root, text } = target;
  const binding = root && names.get(root.text);

  return (
    binding && {
      ...binding,
      used: root,
      name: binding.original + text.slice(binding.declared.text.length),
    }
  );
};

type Emit = Invocation['emit'];

export interface Candidates {
  calls: Invocation[];
  writes: Map<ts.Identifier, Emit>;
}

const assignment = (node: ts.Node): ts.Expression | undefined => {
  if (
    ts.isBinaryExpression(node) &&
    ts.isAssignmentOperator(node.operatorToken.kind)
  ) {
    return node.left;
  }
  if (ts.isDeleteExpression(node)) {
    return node.expression;
  }

  return ts.isPostfixUnaryExpression(node) ||
    (ts.isPrefixUnaryExpression(node) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken))
    ? node.operand
    : undefined;
};

const unwrap = (expression: ts.Expression): ts.Expression => {
  let node = expression;
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAssertionExpression(node)
  ) {
    node = node.expression;
  }

  return node;
};

/**
 * Find the receiver of a property assignment, update or deletion.
 * @param node Syntax to inspect
 * @returns The immediate receiver when it is a lexical identifier
 */
export function writeReceiver(node: ts.Node): ts.Identifier | undefined {
  const target = assignment(node);
  if (!target) {
    return undefined;
  }
  const access = unwrap(target);
  if (!ts.isAccessExpression(access)) {
    return undefined;
  }
  const root = unwrap(access.expression);

  return ts.isIdentifier(root) ? root : undefined;
}

/**
 * Verify import identities and parameter receivers in a single batched lookup.
 * @param source Parsed source in the isolated program
 * @param candidates Statically named calls and receivers of property writes
 * @param checker TypeScript checker for this snapshot
 */
export async function importedCalls(
  source: ts.SourceFile,
  candidates: Candidates,
  checker: Checker,
): Promise<void> {
  const { calls, writes } = candidates;
  const names = namedImports(source);
  const requested = new Set(writes.keys());
  const matches = calls.flatMap(({ runner, target, emit }) => {
    const inner = candidate(names, target);
    if (!inner) {
      return [];
    }
    requested.add(inner.declared);
    requested.add(inner.used);
    const outer = runner && candidate(names, runner);
    if (outer) {
      requested.add(outer.declared);
      requested.add(outer.used);
    }

    return { outer, inner, emit };
  });
  if (requested.size === 0) {
    return;
  }
  const nodes = [...requested];
  const symbols = await checker.getSymbolAtLocation(nodes);
  const bindings = new Map(nodes.map((node, i) => [node, symbols[i]]));
  const verified = ({ used, declared }: Reference): boolean => {
    const symbol = bindings.get(used);

    return (
      symbol?.declarations.length === 1 &&
      symbol.id === bindings.get(declared)?.id
    );
  };
  for (const { outer, inner, emit } of matches) {
    if (!verified(inner)) {
      continue;
    }
    emit('importedCall', inner.from, inner.name);
    if (outer?.from === inner.from && verified(outer)) {
      emit('importedCallIn', outer.from, outer.name, inner.name);
    }
  }
  for (const [id, emit] of writes) {
    const symbol = bindings.get(id);
    if (
      symbol?.declarations.length === 1 &&
      symbol.declarations[0]!.kind === ts.SyntaxKind.Parameter
    ) {
      emit('parameterWrite', id.text);
    }
  }
}
