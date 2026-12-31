import { resolve } from 'node:path';

import * as ts from '@typescript/native/ast';
import { API, ScriptKind } from '@typescript/native/async';
import {
  isAlias,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
} from 'yaml';

import { Problem } from '../rule/index';

import { read } from './files';

import type { ParsedNode } from 'yaml';

import type { At } from '#rule/types';

import type { Add } from './files';

interface Entry {
  key: string;
  line: number;
  value: string | Entry[];
}

const invalid = (at: At, message: string): Problem =>
  new Problem('unreadable-source', message, at);

// Keep strings distinguishable from numbers, booleans and null. Refuse
// values that cannot survive a JSON round trip without losing information.
const scalar = (value: unknown, at: At): string => {
  if (
    (typeof value === 'number' &&
      (!Number.isFinite(value) ||
        (Number.isInteger(value) && !Number.isSafeInteger(value)))) ||
    (typeof value === 'string' && !value.isWellFormed())
  ) {
    throw invalid(at, 'Invalid configuration scalar');
  }

  return JSON.stringify(value);
};

const yaml = (text: string, at: At): Entry['value'] => {
  const counter = new LineCounter();
  const doc = parseDocument(text, { lineCounter: counter, uniqueKeys: true });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) {
    at.line = counter.linePos(issue.pos[0]).line;
    throw invalid(at, 'Invalid YAML configuration: ' + issue.code);
  }
  if (doc.directives.yaml.version !== '1.2') {
    throw invalid(at, 'Expected YAML 1.2');
  }
  const start = (node: ParsedNode): number => {
    at.line = counter.linePos(node.range[0]).line;
    if (node.anchor || node.tag) {
      throw invalid(at, 'YAML anchors and tags are unsupported');
    }

    return at.line;
  };
  const visit = (node: ParsedNode | null): Entry['value'] => {
    if (!node) {
      return 'null';
    }
    start(node);
    if (isMap(node)) {
      return node.items.map(({ key, value }) => {
        const line = start(key);
        if (
          !isScalar(key) ||
          typeof key.value !== 'string' ||
          key.value === '<<'
        ) {
          throw invalid(at, 'Expected a string key without YAML merges');
        }

        return { key: key.value, line, value: visit(value) };
      });
    }
    if (isSeq(node)) {
      return node.items.map((item, i) => ({
        key: String(i),
        line: start(item),
        value: visit(item),
      }));
    }

    if (isAlias(node)) {
      throw invalid(at, 'YAML aliases are unsupported');
    }

    return scalar(node.value, at);
  };

  return visit(doc.contents);
};

const literal = (text: string, at: At): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    throw invalid(at, 'Expected a static JSON literal');
  }
};

const exported = (file: ts.SourceFile, at: At): ts.Expression => {
  const statements = file.statements.filter((s) => !ts.isImportDeclaration(s));
  const declaration = statements[0];
  if (
    statements.length !== 1 ||
    !ts.isExportAssignment(declaration!) ||
    declaration.isExportEquals
  ) {
    throw invalid(at, 'Expected a single static default export');
  }
  const value = declaration.expression;

  return ts.isCallExpression(value) &&
    value.expression.getText() === 'defineConfig' &&
    !value.questionDotToken &&
    value.arguments.length === 1
    ? value.arguments[0]!
    : value;
};

const entries = (
  file: ts.SourceFile,
  at: At,
  json: boolean,
): Entry['value'] => {
  if (file.flags & ts.NodeFlags.ThisNodeOrAnySubNodesHasError) {
    throw invalid(at, 'Malformed configuration syntax');
  }
  const lineOf = (node: ts.Node): number =>
    file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const visit = (node: ts.Expression): Entry['value'] => {
    at.line = lineOf(node);
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.map((item, i) => ({
        key: String(i),
        line: lineOf(item),
        value: visit(item),
      }));
    }
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.map((item) => {
        const line = lineOf(item);
        at.line = line;
        if (
          !ts.isPropertyAssignment(item) ||
          item.postfixToken ||
          !(
            ts.isStringLiteral(item.name) ||
            (!json && ts.isIdentifier(item.name))
          )
        ) {
          throw invalid(at, 'Expected a static configuration property');
        }
        const key = json
          ? (literal(item.name.getText(), at) as string)
          : item.name.text;
        if (!json && key === '__proto__') {
          throw invalid(at, 'Object prototype assignment is unsupported');
        }

        return { key, line, value: visit(item.initializer) };
      });
    }

    const value =
      !json && ts.isStringLiteralLikeNode(node)
        ? node.text
        : literal(node.getText(), at);

    return scalar(value, at);
  };
  if (!json) {
    return visit(exported(file, at));
  }
  const first = file.statements[0];
  if (!first || !ts.isExpressionStatement(first)) {
    throw invalid(at, 'Expected JSON content');
  }

  return visit(first.expression);
};

// Split only observed names. Constructing a new hyphenated identifier in a
// rule head would make the set of possible strings unbounded.
const nameParts = (
  { path, line }: { path: string; line: number },
  encoded: string,
  add: Add,
): void => {
  const value: unknown = JSON.parse(encoded);
  if (typeof value !== 'string') {
    return;
  }
  const match = /^(?:(@[^/]+)\/)?([^/]+)$/u.exec(value);
  if (!match) {
    return;
  }
  const scope = match[1] ?? '';
  const name = match[2]!;
  add(['npmName', path, scope, '', name], path, line);
  for (const dash of name.matchAll(/-(?=.)/gu)) {
    const pos = dash.index + 1;
    add(
      ['npmName', path, scope, name.slice(0, pos), name.slice(pos)],
      path,
      line,
    );
  }
};

// Stage the whole tree before emitting any facts from this configuration.
const emit = (path: string, value: Entry['value'], add: Add): void => {
  if (typeof value === 'string') {
    throw invalid(
      { path, line: 1 },
      'Expected a configuration object or array',
    );
  }
  const pending: Entry[] = [];
  const walk = (parent: string[], rows: Entry[]): void => {
    const names = new Set<string>();
    for (const row of rows) {
      const { key, line, value: data } = row;
      if (!key.isWellFormed() || names.has(key)) {
        throw invalid({ path, line }, 'Invalid or duplicate configuration key');
      }
      names.add(key);
      const parts = [
        ...parent,
        key.replaceAll('~', '~0').replaceAll('/', '~1'),
      ];
      pending.push({ key: parts.join('/'), line, value: data });
      if (Array.isArray(data)) {
        walk(parts, data);
      }
    }
  };
  walk([], value);
  for (const { key, line, value: data } of pending) {
    add(['configKey', path, key], path, line);
    if (typeof data !== 'string') {
      continue;
    }

    add(['config', path, key, data], path, line);
    if (key === 'name' && /(?:^|\/)package\.json$/u.test(path)) {
      nameParts({ path, line }, data, add);
    }
  }
};

/**
 * Extract declared settings without importing or running configuration modules.
 * @param root Absolute repository root
 * @param paths Selected tracked configuration files
 * @param add Receives typed scalar values and all key paths
 */
export async function collectConfiguration(
  root: string,
  paths: string[],
  add: Add,
): Promise<void> {
  let api: API | undefined;
  try {
    for (const path of paths) {
      const text = read(root, path);
      const at: At = { path, line: null };
      if (/\.ya?ml$/i.test(path)) {
        emit(path, yaml(text, at), add);
        continue;
      }
      const json = /\.jsonc?$/i.test(path);
      if (!json && !/\.m?[jt]s$/i.test(path)) {
        throw invalid(at, 'Unsupported configuration file format');
      }
      if (
        json &&
        !/(?:\.jsonc|(?:^|\/)[jt]sconfig(?:\.[^/]+)?\.json)$/i.test(path)
      ) {
        literal(text, at);
      }
      api ??= new API();
      const parsed = await api.createSourceFile(
        resolve(root, path),
        text,
        json ? { scriptKind: ScriptKind.JSON } : undefined,
      );
      try {
        emit(path, entries(parsed.sourceFile, at, json), add);
      } finally {
        await parsed.dispose();
      }
    }
  } finally {
    await api?.close();
  }
}
