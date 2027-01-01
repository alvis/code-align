import * as ts from '@typescript/native/ast';

type Emit = (relation: string, ...values: string[]) => void;
type Observe = (node: ts.Node, emit: Emit) => void;

const parameters = (
  node: ts.FunctionDeclaration | ts.ConstructorDeclaration,
  name: string,
  emit: Emit,
): void => {
  // Count only a plain required positional list. A "this" parameter is
  // erased at runtime. A rest parameter may collect arbitrarily many values.
  if (
    node.parameters.every(
      (p) =>
        ts.isIdentifier(p.name) &&
        p.name.text !== 'this' &&
        !p.dotDotDotToken &&
        !p.questionToken &&
        !p.initializer,
    )
  ) {
    const kind = ts.isFunctionDeclaration(node) ? 'function' : 'constructor';
    for (const i of node.parameters.keys()) {
      emit('requiredParameter', kind, name, String(i + 1));
    }
  }
  for (const p of node.parameters) {
    if (
      ts.isObjectBindingPattern(p.name) &&
      !p.initializer &&
      (p.questionToken ||
        (p.type &&
          ts.isUnionTypeNode(p.type) &&
          p.type.types.some((t) => t.kind === ts.SyntaxKind.UndefinedKeyword)))
    ) {
      emit('parameterSyntax', name, 'unguarded-object');
    }
  }
};

// A constant initialized by an arbitrary expression could itself be a
// function. Only literal initializers unambiguously belong to this group.
const group = (node: ts.Node): string | undefined => {
  if (ts.isImportDeclaration(node)) {
    return 'import';
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
    return 're-export';
  }
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
    return 'type';
  }
  if (ts.isClassDeclaration(node)) {
    return 'class';
  }
  if (ts.isFunctionDeclaration(node) && node.body) {
    return 'function';
  }

  return ts.isVariableStatement(node) &&
    (node.declarationList.flags & ts.NodeFlags.Const) !== 0 &&
    node.declarationList.declarations.every(
      ({ initializer }) =>
        initializer &&
        (ts.isLiteralExpression(initializer) ||
          ts.isBooleanLiteral(initializer)),
    )
    ? 'constant'
    : undefined;
};

// The number of groups is bounded. Report an inversion at the later symbol
// without comparing every pair of declarations in a large module.
const order = (scope: string) => {
  const seen = new Set<string>();

  return (current: string, emit: Emit): void => {
    for (const earlier of seen) {
      if (earlier !== current) {
        emit('precedes', scope, earlier, current);
      }
    }
    seen.add(current);
  };
};

const visibility = (
  node: ts.MethodDeclaration | ts.PropertyDeclaration,
): string => {
  if (ts.isPrivateIdentifier(node.name)) {
    return 'hash';
  }
  const flags = ts.getCombinedModifierFlags(node);
  if (flags & ts.ModifierFlags.Private) {
    return 'private';
  }

  return flags & ts.ModifierFlags.Protected ? 'protected' : 'public';
};

const members = (owner: ts.ClassDeclaration, name: string): Observe => {
  const method = order('class');
  const overloads = owner.members.some(
    (n) => ts.isConstructorDeclaration(n) && !n.body,
  );

  return (node, emit) => {
    if (ts.isConstructorDeclaration(node) && !overloads) {
      parameters(node, name, emit);
    } else if (
      ts.isPropertyDeclaration(node) &&
      (ts.isIdentifier(node.name) || ts.isPrivateIdentifier(node.name))
    ) {
      emit('classField', name, node.name.text, visibility(node));
    } else if (
      ts.isMethodDeclaration(node) &&
      node.body &&
      !(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Static)
    ) {
      const access = visibility(node);
      if (access !== 'protected') {
        method(access === 'public' ? 'public-method' : 'private-method', emit);
      }
    }
  };
};

/**
 * Observe top-level TypeScript declarations in a single source-order traversal.
 * Ignore overload implementations, declaration files and contextual callbacks.
 * @param source Parsed file
 * @returns Visitor receiving the emitter for the current node
 */
export function signature(source: ts.SourceFile): Observe {
  if (
    source.isDeclarationFile ||
    (source.scriptKind !== ts.ScriptKind.TS &&
      source.scriptKind !== ts.ScriptKind.TSX)
  ) {
    return () => undefined;
  }
  const moduleOrder = order('module');
  const classes = new Map<ts.Node, Observe>();
  const overloads = new Set(
    source.statements.flatMap((node) =>
      ts.isFunctionDeclaration(node) && !node.body && node.name
        ? [node.name.text]
        : [],
    ),
  );

  return (node, emit) => {
    if (node.parent !== source) {
      classes.get(node.parent)?.(node, emit);

      return;
    }
    const category = group(node);
    if (category) {
      moduleOrder(category, emit);
    }
    if (
      ts.isClassDeclaration(node) &&
      node.name &&
      !(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient)
    ) {
      classes.set(node, members(node, node.name.text));
    }
    if (
      !ts.isFunctionDeclaration(node) ||
      !node.body ||
      !node.name ||
      overloads.has(node.name.text)
    ) {
      return;
    }
    const name = node.name.text;
    emit('returnAnnotation', name, node.type ? 'explicit' : 'inferred');
    parameters(node, name, emit);
  };
}
