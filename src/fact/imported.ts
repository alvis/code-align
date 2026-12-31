import * as ts from '@typescript/native/ast';

import type { Checker } from '@typescript/native/async';

export interface Target {
  text: string;
  root?: ts.Identifier;
}

export interface Pair {
  runner: Target;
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

/**
 * Verify lexical identity of the two named imports in one batched lookup.
 * @param source Parsed source in the isolated program
 * @param pairs Syntactically nested calls from this file
 * @param checker TypeScript checker for this snapshot
 */
export async function importedCalls(
  source: ts.SourceFile,
  pairs: Pair[],
  checker: Checker,
): Promise<void> {
  if (pairs.length === 0) {
    return;
  }
  const names = namedImports(source);
  const matches = pairs.flatMap(({ runner, target, emit }) => {
    const outer = candidate(names, runner);
    const inner = candidate(names, target);

    return outer && outer.from === inner?.from ? { outer, inner, emit } : [];
  });
  if (matches.length === 0) {
    return;
  }
  const nodes = [
    ...new Set(
      matches.flatMap(({ outer, inner }) => [
        outer.declared,
        outer.used,
        inner.declared,
        inner.used,
      ]),
    ),
  ];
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
    if (verified(outer) && verified(inner)) {
      emit('importedCallIn', outer.from, outer.name, inner.name);
    }
  }
}
