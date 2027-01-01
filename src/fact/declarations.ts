import * as ts from '@typescript/native/ast';

import { flow } from './flow';

export type EmitDetail = (relation: string, ...values: string[]) => void;

const typeName = (
  node:
    | ts.ClassDeclaration
    | ts.InterfaceDeclaration
    | ts.TypeAliasDeclaration
    | ts.EnumDeclaration,
  emit: EmitDetail,
): void => {
  const name = node.name?.text;
  if (!name) {
    return;
  }
  const kind = ts.isClassDeclaration(node)
    ? 'class'
    : ts.isEnumDeclaration(node)
      ? 'enum'
      : ts.isInterfaceDeclaration(node)
        ? 'interface'
        : 'type';
  if (/^[a-z]/u.test(name)) {
    emit('lowerInitial', kind, name);
  }
  if (
    ts.isSourceFile(node.parent) &&
    node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  ) {
    emit(
      'exportSyntax',
      kind,
      name,
      node.jsDoc?.length ? 'documented' : 'bare',
    );
  }
};

const element = (
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  emit: EmitDetail,
): void => {
  const props = node.attributes.properties;
  if (
    !ts.isIdentifier(node.tagName) ||
    props.some((p) => ts.isJsxSpreadAttribute(p))
  ) {
    return;
  }

  const site = String(node.getStart());
  emit('jsxElement', site, node.tagName.text);
  for (const prop of props) {
    if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name)) {
      emit('jsxAttribute', site, prop.name.text);
    }
  }
};

const catchCondition = (node: ts.CatchClause, emit: EmitDetail): void => {
  const variable = node.variableDeclaration?.name;
  const first = node.block.statements[0];
  if (
    !variable ||
    !ts.isIdentifier(variable) ||
    !first ||
    !ts.isIfStatement(first)
  ) {
    return;
  }
  const test = first.expression;
  if (
    ts.isBinaryExpression(test) &&
    test.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword &&
    ts.isIdentifier(test.left) &&
    test.left.text === variable.text &&
    ts.isIdentifier(test.right)
  ) {
    emit('catchTest', test.right.text);
  }
};

/**
 * Collect observations whose scope is a single syntax node or function.
 * @param node Syntax tree node
 * @param emit Callback with the current file and source line
 * @param at Select the location of a nested call
 */
export function details(
  node: ts.Node,
  emit: EmitDetail,
  at: (n: ts.Node) => EmitDetail,
): void {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    element(node, emit);
  } else if (
    ts.isClassDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node)
  ) {
    typeName(node, emit);
  } else if (
    ts.isFunctionLikeDeclaration(node) &&
    node.body &&
    ts.isBlock(node.body)
  ) {
    flow(node.body, at);
    if (
      ts.isFunctionDeclaration(node) &&
      node.name &&
      node.parameters.length > 0 &&
      node.jsDoc?.some((doc) => !/[\n\r]/u.test(doc.getText()))
    ) {
      emit('singleLineDoc', node.name.text);
    }
  } else if (ts.isCatchClause(node)) {
    catchCondition(node, emit);
  }
}
