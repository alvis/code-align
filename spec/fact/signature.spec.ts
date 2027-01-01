import { expect, it } from 'vitest';

import { collectSyntax } from '#fact/syntax';

import { repository } from '../repository';

const relations = new Set([
  'returnAnnotation',
  'requiredParameter',
  'parameterSyntax',
  'classField',
  'precedes',
]);

const inspect = async (lines: string[], path = 'model.ts') => {
  const { root, write } = repository();
  write(path, lines.join('\r\n'));
  const facts: Array<[number, ...string[]]> = [];
  await collectSyntax(
    root,
    [path],
    ([relation, file, ...values], location, line) => {
      if (!relations.has(relation!)) {
        return;
      }

      expect([file, location]).toEqual([path, path]);
      facts.push([line!, relation!, ...values]);
    },
  );

  return facts;
};

it('observes TypeScript definitions without treating callbacks, overloads or nested declarations as standalone contracts', async () => {
  expect(
    await inspect(
      [
        'function load(x: string): string;',
        'function load(x: unknown) { return String(x) }',
        'const identity: (v: string) => string = (v) => v;',
        'function execute(a:string,b:string,c:string): void {',
        '  function nested() { return true }',
        '}',
        'export function result() { return 5 }',
        'export default function() {}',
      ],
      'model.tsx',
    ),
  ).toEqual([
    [4, 'returnAnnotation', 'execute', 'explicit'],
    [4, 'requiredParameter', 'function', 'execute', '1'],
    [4, 'requiredParameter', 'function', 'execute', '2'],
    [4, 'requiredParameter', 'function', 'execute', '3'],
    [7, 'returnAnnotation', 'result', 'inferred'],
  ]);
  expect(await inspect(['function run(a){}'], 'run.js')).toEqual([]);
  expect(
    await inspect(
      [
        'interface Request {}',
        'declare class Handler { private first: Request }',
      ],
      'run.d.ts',
    ),
  ).toEqual([]);
});

it('does not count rest, this, optional, initialized or destructured argument lists as ordinary required positions', async () => {
  const facts = await inspect([
    'function a(this: Api, v: string, k: number) {}',
    'function b(s: string, ...xs: string[]) {}',
    'function c(x: string, y = 1) {}',
    'function d(x?: string) {}',
    'function e({x}: Options | undefined) {}',
    'function f({x}: Options | undefined = {}) {}',
    'function g({x}: Options) {}',
    'function h({x}: A | B) {}',
    'function i({x}) {}',
    'function j({x}?: Options) {}',
    'function k(options?: Options) { const {x} = {...options} }',
  ]);
  expect(
    facts.filter(([, relation]) => relation !== 'returnAnnotation'),
  ).toEqual([
    [5, 'parameterSyntax', 'e', 'unguarded-object'],
    [10, 'parameterSyntax', 'j', 'unguarded-object'],
  ]);
});

it('distinguishes private syntax, protected and public fields and compares only instance methods of the same named class', async () => {
  expect(
    await inspect([
      'class Channel {',
      ' private hidden: string;',
      ' protected token: string;',
      ' #key: string;',
      ' path: string;',
      ' [selector]() {}',
      ' ["computed"]: number;',
      ' constructor(a: string,b: Handler,c: Context) {}',
      ' private first() {}',
      ' static stop() {}',
      ' protected open() {}',
      ' public close() {}',
      '}',
      'class Client {',
      ' init() {}',
      ' #start() {}',
      '}',
      'class Event {',
      ' constructor(x: number);',
      ' constructor(x: any) {}',
      '}',
      'declare class Other { private hidden: string; }',
      'export default class { private hidden: string; }',
    ]),
  ).toEqual([
    [2, 'classField', 'Channel', 'hidden', 'private'],
    [3, 'classField', 'Channel', 'token', 'protected'],
    [4, 'classField', 'Channel', '#key', 'hash'],
    [5, 'classField', 'Channel', 'path', 'public'],
    [8, 'requiredParameter', 'constructor', 'Channel', '1'],
    [8, 'requiredParameter', 'constructor', 'Channel', '2'],
    [8, 'requiredParameter', 'constructor', 'Channel', '3'],
    [9, 'precedes', 'class', 'public-method', 'private-method'],
    [12, 'precedes', 'class', 'private-method', 'public-method'],
    [16, 'precedes', 'class', 'public-method', 'private-method'],
  ]);
});

it('reports ordered top-level group pairs on the later declaration and skips ambiguous initializers, local exports and nested statements', async () => {
  const facts = await inspect([
    'class Utility {}',
    'type Name = string;',
    'import { foo } from "lib";',
    'interface Thing {}',
    'export { Utility };',
    'export { bar } from "lib";',
    'let prefix = "no";',
    'const y = factory();',
    'declare const z: string;',
    'const x = 1, flag = true;',
    'function run() { class Nested {} }',
  ]);
  const pairs = facts.filter(([, relation]) => relation === 'precedes');
  expect(pairs).toContainEqual([2, 'precedes', 'module', 'class', 'type']);
  expect(pairs).toContainEqual([3, 'precedes', 'module', 'type', 'import']);
  expect(pairs).toContainEqual([4, 'precedes', 'module', 'import', 'type']);
  expect(pairs).toContainEqual([
    6,
    'precedes',
    'module',
    'import',
    're-export',
  ]);
  expect(pairs).toContainEqual([
    10,
    'precedes',
    'module',
    're-export',
    'constant',
  ]);
  expect(pairs).toContainEqual([
    11,
    'precedes',
    'module',
    'constant',
    'function',
  ]);
  expect(new Set(pairs.map(([at]) => at))).toEqual(
    new Set([2, 3, 4, 6, 10, 11]),
  );
});
