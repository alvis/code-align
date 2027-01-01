import { expect, it } from 'vitest';

import { signatures } from '#document/signatures';
import { evaluate } from '#engine/index';
import { groups } from '#fact/catalog';
import { collectSyntax } from '#fact/syntax';
import { parseEntry } from '#rule/index';

import { repository } from '../repository';

const catalog = new Map(Object.entries(groups.syntax));
const returns = 'Each function signature **must** declare its return type.';
const destructure = 'Optional object parameters must be destructured safely.';
const args = 'Use positional parameters only for up to two required arguments.';
const constructor = 'Constructors must take exactly one object parameter.';
const methods = 'In a class, place public methods before private methods.';
const fields = 'Use private class fields as `#name` (not `private`).';
const order =
  'Follow the following module order: imports, types, and functions.';
const when = (text: string) =>
  signatures(text, catalog).map((item) => item.when[0]);

it('preserves exact source, normalizes emphasis and deduplicates equivalent statements', () => {
  expect(
    signatures(
      '# Contracts\n\n## Intent\n\n' +
        returns +
        ' Give callers a clear contract.',
      catalog,
    ),
  ).toEqual([
    {
      states: returns,
      when: ['returnAnnotation(**, **, inferred)'],
      then: 'never',
    },
  ]);
  expect(
    when(
      '- ' +
        returns +
        '\n- All function signatures must declare their return types.',
    ),
  ).toEqual(['returnAnnotation(**, **, inferred)']);
  expect(signatures(returns, new Map())).toEqual([]);
  expect(signatures(returns, new Map([['returnAnnotation', 2]]))).toEqual([]);
  expect(
    when(
      'Never destructure optional objects directly in signatures without defaults or guarded merging.',
    ),
  ).toEqual(when(destructure));
});

it('does not generalize examples, scoped lists, nested qualifications or withdrawals', () => {
  for (const text of [
    '# Examples\n\n## Intent\n\n' + returns,
    '## Client code\n\n' + returns,
    'For selected handlers:\n\n- ' + returns,
    '- ' + returns + '\n  - For public handlers.',
    '> ' + returns,
    '~~~text\n' + returns + '\n~~~',
    'Adapters follow their own rules.\n\n' + returns,
    returns + ' Tests may omit annotations.',
    returns + '\n\nExcept helpers.',
    returns + '\n\nThis applies only to the CLI.',
    'Only exported signatures must declare their return type.',
    'Each function signature must declare its return type when exported.',
    'Class constructors must take exactly one object parameter — typed as Options for public services.',
    constructor + ' Split into four parameters in adapters.',
  ]) {
    expect(when(text), text).toEqual([]);
  }
  expect(
    when('## Examples\n\n' + destructure + '\n\n## Requirements\n\n' + returns),
  ).toEqual(when(returns));
});

it('derives the first prohibited positional argument and accommodates a two-parameter split', () => {
  expect(when(args)).toEqual(['requiredParameter(**, function, **, 3)']);
  expect(
    when('Positional parameters only for up to 4 required arguments.'),
  ).toEqual(['requiredParameter(**, function, **, 5)']);
  expect(
    when('Positional parameters only for up to several required arguments.'),
  ).toEqual([]);
  expect(when(constructor)).toEqual([
    'requiredParameter(**, constructor, **, 2)',
  ]);
  expect(
    when(constructor + '\n\nWhen adding options, split into two parameters.'),
  ).toEqual(['requiredParameter(**, constructor, **, 3)']);
});

it('rejects only the reverse of each stated ordering and declines unknown or inconsistent categories', () => {
  expect(when(order)).toEqual([
    'precedes(**, module, type, import)',
    'precedes(**, module, function, import)',
    'precedes(**, module, function, type)',
  ]);
  expect(when('Use this file order: imports, helpers, functions.')).toEqual([]);
  expect(when('Use this file order: imports, functions, imports.')).toEqual([]);
  expect(
    when('Within a class, order public methods before public methods.'),
  ).toEqual([]);
  expect(when(methods)).toEqual([
    'precedes(**, class, private-method, public-method)',
  ]);
});

it('links the extracted rules to actual TypeScript violations while allowing defaults, type annotations, typed arrows and hash fields', async () => {
  const { root, write } = repository();
  write(
    'good.ts',
    [
      'import { Token } from "lib";',
      'interface Settings {}',
      'const render: () => number = () => 0;',
      'class Session { #token: Token; open() {} #close() {} }',
      'function run({}: Settings | undefined = {}): void {}',
    ].join('\n'),
  );
  write(
    'bad.ts',
    [
      'function first(x: number,y: number,z: number) {}',
      'interface Settings {}',
      'function run({}: Settings | undefined): void {}',
      'class Session { private secret: string; #close() {} open() {} }',
    ].join('\n'),
  );
  const facts: string[][] = [];
  await collectSyntax(root, ['good.ts', 'bad.ts'], (fact) => {
    facts.push(fact);
  });
  const rules = signatures(
    [returns, args, destructure, fields, methods, order].join('\n\n'),
    catalog,
  ).map((entry) => parseEntry({ id: 'signature', ...entry }).rule!);
  expect(
    evaluate(rules, facts, false).violations.map((v) => v.facts[0]),
  ).toEqual([
    ['returnAnnotation', 'bad.ts', 'first', 'inferred'],
    ['requiredParameter', 'bad.ts', 'function', 'first', '3'],
    ['parameterSyntax', 'bad.ts', 'run', 'unguarded-object'],
    ['classField', 'bad.ts', 'Session', 'secret', 'private'],
    ['precedes', 'bad.ts', 'class', 'private-method', 'public-method'],
    ['precedes', 'bad.ts', 'module', 'function', 'type'],
  ]);
});
