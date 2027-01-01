import { relative, resolve } from 'node:path';

import * as ts from '@typescript/native/ast';
import { API } from '@typescript/native/async';
import { createFileSystem } from '@typescript/native/fs';

import { Problem } from '../rule/index';

import { details } from './declarations';
import { read } from './files';
import { importedCalls, writeReceiver } from './imported';
import {
  callOrder,
  context,
  dynamicImport,
  importOrder,
  outer,
} from './ordering';
import { signature } from './signature';

import type { Add } from './files';
import type { Candidates, Target } from './imported';
import type { Statements } from './ordering';

type Emit = (relation: string, ...values: string[]) => void;

// Only accept chains with a statically spelled root and properties. In
// particular, factory().run() does not imply a call to factory.run().
const callee = (node: ts.Expression): Target | undefined => {
  if (ts.isIdentifier(node)) {
    return { text: node.text, root: node };
  }
  if (ts.isThisExpression(node) || ts.isSuperExpression(node)) {
    return { text: node.getText() };
  }
  if (ts.isPropertyAccessExpression(node)) {
    const base = callee(node.expression);

    return base && { ...base, text: base.text + '.' + node.name.text };
  }

  return ts.isParenthesizedExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAssertionExpression(node) ||
    ts.isSatisfiesExpression(node)
    ? callee(node.expression)
    : undefined;
};

const callback = (node: ts.FunctionLikeDeclaration): Target | undefined => {
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    const argument = outer(node);
    const { parent } = argument;
    if (ts.isCallExpression(parent) && parent.arguments.includes(argument)) {
      return callee(parent.expression);
    }
  }

  return undefined;
};

const invalidImport = (node: ts.Node, path: string): Problem =>
  new Problem('unreadable-source', 'Invalid import specifier', {
    path,
    line:
      node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line +
      1,
  });

const imported = (
  node: ts.ImportDeclaration | ts.CallExpression,
  emit: Emit,
  imports: { path: string; order: ReturnType<typeof importOrder> },
): void => {
  const { path, order } = imports;
  if (ts.isCallExpression(node)) {
    const specifier = node.arguments[0];
    if (!specifier) {
      throw invalidImport(node, path);
    }
    dynamicImport(node, ts.isStringLiteralLikeNode(specifier), emit);

    return;
  }
  if (!ts.isStringLiteral(node.moduleSpecifier)) {
    throw invalidImport(node, path);
  }
  emit('moduleSpecifier', node.moduleSpecifier.text);
  order(node, node.moduleSpecifier.text);
  const clause = node.importClause;
  if (!clause) {
    emit('importSyntax', 'side-effect');
  } else if (
    clause.namedBindings &&
    ts.isNamespaceImport(clause.namedBindings)
  ) {
    emit('importSyntax', 'namespace');
  } else if (
    clause.namedBindings &&
    clause.phaseModifier !== ts.SyntaxKind.TypeKeyword &&
    clause.namedBindings.elements.some((e) => e.isTypeOnly) &&
    (clause.name || clause.namedBindings.elements.some((e) => !e.isTypeOnly))
  ) {
    emit('importSyntax', 'mixed');
  }
};

const entity = (name: ts.EntityName): string =>
  ts.isQualifiedName(name)
    ? entity(name.left) + '.' + name.right.text
    : name.text;

const typeReference = (node: ts.TypeReferenceNode, emit: Emit): void => {
  const name = entity(node.typeName);
  // TypeScript represents the 'const' in an 'as const' assertion as a reference.
  if (name !== 'const') {
    emit('typeUse', name);
  }
  const clause = node.parent;
  if (
    ts.isHeritageClause(clause) &&
    clause.token === ts.SyntaxKind.ImplementsKeyword &&
    ts.isClassLikeDeclaration(clause.parent) &&
    clause.parent.name
  ) {
    emit('implements', clause.parent.name.text, name);
  }
};

const declaration = (node: ts.Node, emit: Emit): void => {
  if (ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node)) {
    if (node.name) {
      emit(
        'declares',
        ts.isClassDeclaration(node) ? 'class' : 'function',
        node.name.text,
      );
    }
  } else if (ts.isTypeAliasDeclaration(node)) {
    emit('declares', 'type', node.name.text);
  } else if (ts.isInterfaceDeclaration(node)) {
    emit('declares', 'interface', node.name.text);
  } else if (ts.isEnumDeclaration(node)) {
    emit('declares', 'enum', node.name.text);
  }
};

const typeSyntax = (node: ts.Node, emit: Emit): void => {
  if (ts.isTypeReferenceNode(node)) {
    typeReference(node, emit);
  } else if (
    ts.isKeywordTypeNode(node) ||
    ts.isThisTypeNode(node) ||
    (ts.isLiteralTypeNode(node) && ts.isNullLiteral(node.literal))
  ) {
    emit('typeUse', node.getText());
  } else if (ts.isAssertionExpression(node)) {
    emit('assertion', ts.isAsExpression(node) ? 'as' : 'angle');
    let inner = node.expression;
    while (ts.isParenthesizedExpression(inner)) {
      inner = inner.expression;
    }
    if (ts.isAssertionExpression(inner)) {
      emit('assertion', 'double');
    }
  } else if (ts.isNonNullExpression(node)) {
    emit('assertion', 'non-null');
  } else if (ts.isSatisfiesExpression(node)) {
    emit('assertion', 'satisfies');
  } else {
    declaration(node, emit);
  }
};

const located =
  (source: ts.SourceFile, path: string, add: Add): ((node: ts.Node) => Emit) =>
  (node) =>
  (relation, ...values) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    add([relation, path, ...values], path, line);
  };

const inspect = (source: ts.SourceFile, path: string, add: Add): Candidates => {
  const candidates: Candidates = { calls: [], writes: new Map() };
  const statements: Statements = new WeakMap();
  const imports = { path, order: importOrder(path, add) };
  const observeSignature = signature(source);
  const at = located(source, path, add);

  const invocation = (
    node: ts.CallExpression | ts.NewExpression,
    enclosing: Target | undefined,
    emit: Emit,
  ): void => {
    const target = callee(node.expression);
    if (!target) {
      return;
    }
    context(node, { name: target.text, emit }, statements);
    if (ts.isNewExpression(node)) {
      emit('constructs', target.text);

      return;
    }
    emit('calls', target.text);
    if (enclosing) {
      emit('callIn', enclosing.text, target.text);
    }
    candidates.calls.push({ runner: enclosing, target, emit });
  };
  const visit = (node: ts.Node, enclosing?: Target): void => {
    // TypeScript exposes JSDoc as AST children too. Keep documentation
    // annotations separate from source syntax, including in JS files.
    if ((node.flags & ts.NodeFlags.JSDoc) !== 0) {
      return;
    }
    const emit = at(node);
    details(node, emit, at);
    observeSignature(node, emit);
    const receiver = writeReceiver(node);
    if (receiver) {
      candidates.writes.set(receiver, emit);
    }
    if (
      ts.isImportDeclaration(node) ||
      (ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword)
    ) {
      imported(node, emit, imports);
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      invocation(node, enclosing, emit);
    } else {
      typeSyntax(node, emit);
    }
    const scope = ts.isFunctionLikeDeclaration(node)
      ? callback(node)
      : enclosing;
    node.forEachChild((child) => visit(child, scope));
    if (ts.isSourceFile(node) || ts.isBlock(node)) {
      callOrder(node, statements);
    }
  };
  visit(source);

  return candidates;
};

/**
 * Parse only the supplied source texts in an isolated TypeScript filesystem.
 * @param root Absolute Git working directory
 * @param paths Selected tracked JavaScript and TypeScript files
 * @param add Receives syntactic observations at their original locations
 */
export async function collectSyntax(
  root: string,
  paths: string[],
  add: Add,
): Promise<void> {
  if (paths.length === 0) {
    return;
  }
  const files = paths.map(
    (path) => [resolve(root, path), read(root, path)] as const,
  );
  const api = new API();
  try {
    const snapshot = await api.createSnapshot({
      fileSystem: createFileSystem(files),
      createPrograms: [
        {
          rootFiles: files.map(([file]) => file),
          compilerOptions: {
            allowJs: true,
            noResolve: true,
            noLib: true,
            types: [],
            noEmit: true,
          },
        },
      ],
    });
    const [program] = snapshot.operation.createdPrograms;
    const { checker } = snapshot.getProject(program.id)!;
    const [issue] = await program.getSyntacticDiagnostics();
    if (issue) {
      throw new Problem('unreadable-source', issue.text, {
        path: relative(root, issue.fileName!),
        line: issue.startPosition!.line + 1,
      });
    }
    await Promise.all(
      files.map(async ([file]) => {
        const source = await program.getSourceFile(file);
        const path = relative(root, file);
        if (!source || source.scriptKind === ts.ScriptKind.JSON) {
          throw new Problem(
            'unreadable-source',
            'Expected JavaScript or TypeScript: ' + path,
            { path, line: null },
          );
        }
        await importedCalls(source, inspect(source, path, add), checker);
      }),
    );
    await snapshot.dispose();
  } finally {
    await api.close();
  }
}
