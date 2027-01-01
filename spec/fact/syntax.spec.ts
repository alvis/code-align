import { symlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it, vi } from 'vitest';

import { collectSyntax } from '#fact/syntax';

import { repository } from '../repository';

import type { Add } from '#fact/files';

// These regression tests assert the original spelling and callback relations.
const original = new Set([
  'calls',
  'constructs',
  'callIn',
  'importedCallIn',
  'typeUse',
  'declares',
  'implements',
  'assertion',
  'moduleSpecifier',
  'importSyntax',
]);
const inspect = async (lines: string[], path = 'src/demo.ts') => {
  const { root, write } = repository();
  write(path, lines.join('\r\n'));
  const facts: Array<[number, ...string[]]> = [];
  await collectSyntax(
    root,
    [path],
    ([relation, subject, ...values], where, line) => {
      if (!original.has(relation!)) {
        return;
      }
      expect([subject, where]).toEqual([path, path]);
      facts.push([line!, relation!, ...values]);
    },
  );

  return facts;
};

it('recognizes only statically named calls and construction, ignoring comments, strings, factories and computed targets', async () => {
  expect(
    await inspect(
      [
        '/* ignored()',
        '   new Fake() */',
        String.raw`const text = "fake()"; const pattern = /bogus\(\)/;`,
        'api /* spacing */ ?.client.send?.();',
        'new sdk.Client(); new Worker;',
        'modules[key](); factory().run();',
        'this.finish(); (run)();',
        'class Child extends Base { done() { super.done(); } }',
        'const view = <div title="fake()">{actual()}</div>;',
      ],
      'view.jsx',
    ),
  ).toEqual([
    [4, 'calls', 'api.client.send'],
    [5, 'constructs', 'sdk.Client'],
    [5, 'constructs', 'Worker'],
    [6, 'calls', 'factory'],
    [7, 'calls', 'this.finish'],
    [7, 'calls', 'run'],
    [8, 'declares', 'class', 'Child'],
    [8, 'calls', 'super.done'],
    [9, 'calls', 'actual'],
  ]);
});

it('keeps types written in JSDoc out of source-level type bans', async () => {
  expect(
    await inspect(
      [
        '/** @param {Record<string, any>} value */',
        'function use(value) { consume(value); }',
      ],
      'widget.js',
    ),
  ).toEqual([
    [2, 'declares', 'function', 'use'],
    [2, 'calls', 'consume'],
  ]);
});

it('binds only the nearest inline callback and resets inside nested functions', async () => {
  expect(
    await inspect(
      [
        'suite.test("example", (() => {',
        '  if (flag) run?.();',
        '  function helper() { separate(); }',
        '  nested(function () { other.read(); });',
        '  const later = () => deferred();',
        '  (function () { local(); })();',
        '  (choice ? one : two)(() => direct());',
        '  new Kit();',
        '}));',
        'outside();',
      ],
      'suite.mjs',
    ),
  ).toEqual([
    [1, 'calls', 'suite.test'],
    [2, 'calls', 'run'],
    [2, 'callIn', 'suite.test', 'run'],
    [3, 'declares', 'function', 'helper'],
    [3, 'calls', 'separate'],
    [4, 'calls', 'nested'],
    [4, 'callIn', 'suite.test', 'nested'],
    [4, 'calls', 'other.read'],
    [4, 'callIn', 'nested', 'other.read'],
    [5, 'calls', 'deferred'],
    [6, 'calls', 'local'],
    [7, 'calls', 'direct'],
    [8, 'constructs', 'Kit'],
    [10, 'calls', 'outside'],
  ]);
});

it('distinguishes declarations, qualified type references and named implementations', async () => {
  expect(
    await inspect([
      'export interface Writer extends Stream { next(): this; }',
      'export enum State { Ready }',
      'type Item = pkg /* gap */ .inner.Row<string>;',
      'class Sink extends Parent implements',
      '    ns.Writer<Item>, Flushable {}',
      'export default class implements Wire {}',
      'function accept(v: any | unknown | never | object | number | bigint): void {}',
      'type More = [boolean, undefined, null, symbol, "literal"];',
      'const v = undefined, empty = null; void v;',
    ]),
  ).toEqual([
    [1, 'declares', 'interface', 'Writer'],
    [1, 'typeUse', 'Stream'],
    [1, 'typeUse', 'this'],
    [2, 'declares', 'enum', 'State'],
    [3, 'declares', 'type', 'Item'],
    [3, 'typeUse', 'pkg.inner.Row'],
    [3, 'typeUse', 'string'],
    [4, 'declares', 'class', 'Sink'],
    [5, 'typeUse', 'ns.Writer'],
    [5, 'implements', 'Sink', 'ns.Writer'],
    [5, 'typeUse', 'Item'],
    [5, 'typeUse', 'Flushable'],
    [5, 'implements', 'Sink', 'Flushable'],
    [6, 'typeUse', 'Wire'],
    [7, 'declares', 'function', 'accept'],
    ...['any', 'unknown', 'never', 'object', 'number', 'bigint', 'void'].map(
      (name) => [7, 'typeUse', name],
    ),
    [8, 'declares', 'type', 'More'],
    ...['boolean', 'undefined', 'null', 'symbol'].map((name) => [
      8,
      'typeUse',
      name,
    ]),
  ]);
});

it('records casts, non-null assertions, satisfies, and nested assertions, without treating const as a type', async () => {
  expect(
    await inspect([
      'const a = (value as unknown) as T;',
      'const b = <X><Y>value;',
      'const c = [1,2] as const;',
      'callback!();',
      '(start as Start)();',
      '(go satisfies Action)();',
    ]),
  ).toEqual([
    [1, 'assertion', 'as'],
    [1, 'assertion', 'double'],
    [1, 'assertion', 'as'],
    [1, 'typeUse', 'unknown'],
    [1, 'typeUse', 'T'],
    [2, 'assertion', 'angle'],
    [2, 'assertion', 'double'],
    [2, 'typeUse', 'X'],
    [2, 'assertion', 'angle'],
    [2, 'typeUse', 'Y'],
    [3, 'assertion', 'as'],
    [4, 'calls', 'callback'],
    [4, 'assertion', 'non-null'],
    [5, 'calls', 'start'],
    [5, 'assertion', 'as'],
    [5, 'typeUse', 'Start'],
    [6, 'calls', 'go'],
    [6, 'assertion', 'satisfies'],
    [6, 'typeUse', 'Action'],
  ]);
});

it('classifies import syntax without loading dependencies or conflating re-exports with imports', async () => {
  expect(
    await inspect(
      [
        'import * as x from "@scope/x";',
        'import "bootstrap";',
        'import {type Shape, render} from "./view";',
        'import main, {type Options} from "missing";',
        'import {type Only} from "types";',
        'import type {Named} from "types2";',
        'import normal from "dep";',
        'export * from "elsewhere";',
        'await (import("later"));',
        'import(`constant`);',
        'await import("./" + name);',
        'import(path).then(load);',
      ],
      'demo.mts',
    ),
  ).toEqual([
    [1, 'moduleSpecifier', '@scope/x'],
    [1, 'importSyntax', 'namespace'],
    [2, 'moduleSpecifier', 'bootstrap'],
    [2, 'importSyntax', 'side-effect'],
    [3, 'moduleSpecifier', './view'],
    [3, 'importSyntax', 'mixed'],
    [4, 'moduleSpecifier', 'missing'],
    [4, 'importSyntax', 'mixed'],
    [5, 'moduleSpecifier', 'types'],
    [6, 'moduleSpecifier', 'types2'],
    [7, 'moduleSpecifier', 'dep'],
    [9, 'importSyntax', 'dynamic-literal'],
    [9, 'importSyntax', 'dynamic-awaited'],
    [10, 'importSyntax', 'dynamic-literal'],
    [11, 'importSyntax', 'dynamic-computed'],
    [11, 'importSyntax', 'dynamic-awaited'],
    [12, 'importSyntax', 'dynamic-computed'],
  ]);
});

it('uses only the selected files even if local imports or project settings are broken', async () => {
  const { root, write } = repository();
  write('tsconfig.json', '{');
  write('other.ts', 'invalid = ;');
  write('x.tsx', 'import "./other"; const jsx = <div>{view()}</div>');
  write('x.d.ts', 'declare function foo(): never;');
  write('y.cjs', 'boot();');
  const add = vi.fn<Add>();
  await collectSyntax(root, [], add);
  expect(add).not.toHaveBeenCalled();
  await collectSyntax(root, ['x.tsx', 'x.d.ts', 'y.cjs'], add);
  expect(add.mock.calls.filter(([[rel]]) => original.has(rel!))).toHaveLength(
    6,
  );
  expect(add).toHaveBeenCalledWith(['calls', 'x.tsx', 'view'], 'x.tsx', 1);
  expect(add).toHaveBeenCalledWith(
    ['declares', 'x.d.ts', 'function', 'foo'],
    'x.d.ts',
    1,
  );
  expect(add).toHaveBeenCalledWith(['calls', 'y.cjs', 'boot'], 'y.cjs', 1);
});

it('stops on syntax errors before delivering any observations', async () => {
  const { root, write } = repository();
  write('ok.ts', 'good();');
  write('broken.ts', '/* trivia */\nvalid();\nconst bad = ;');
  const add = vi.fn<Add>();
  await expect(
    collectSyntax(root, ['ok.ts', 'broken.ts'], add),
  ).rejects.toMatchObject({
    code: 'unreadable-source',
    at: { path: 'broken.ts', line: 3 },
  });
  expect(add).not.toHaveBeenCalled();
});

it('rejects missing, invalid UTF-8, escaped and unsupported source files', async () => {
  const { root, write } = repository();
  const other = repository();
  other.write('outside.ts', 'foo()');
  symlinkSync(resolve(other.root, 'outside.ts'), resolve(root, 'escaped.ts'));
  writeFileSync(resolve(root, 'invalid.ts'), Buffer.from([0xff]));
  write('other.txt', 'unrecognized()');
  write('metadata.json', '{}');
  const add = vi.fn<Add>();
  for (const path of [
    'missing.ts',
    'invalid.ts',
    'escaped.ts',
    'other.txt',
    'metadata.json',
  ]) {
    await expect(collectSyntax(root, [path], add)).rejects.toMatchObject({
      code: 'unreadable-source',
      at: { path, line: null },
    });
  }
  expect(add).not.toHaveBeenCalled();
});

it('rejects malformed import specifiers even when the compiler defers the error to type checking', async () => {
  for (const expression of ['import {x} from unobservable;', 'import();']) {
    await expect(inspect(['// header', expression])).rejects.toMatchObject({
      code: 'unreadable-source',
      at: { path: 'src/demo.ts', line: 2 },
    });
  }
});

it('resolves both imported names in lexical scope and normalizes aliases from separate declarations', async () => {
  const facts = await inspect([
    'import { test as run } from "runner";',
    'import { hooks as api, setup } from "runner";',
    'run("example", () => {',
    '  api.clear?.();',
    '  setup();',
    '  { const api = unrelated(); api.clear(); }',
    '  api.restore();',
    '});',
    'function helper(run: Runner) { run(() => api.clear()); }',
    'run((api) => api.clear());',
    'run(() => { api.clear(); const api = later(); });',
    'run.only(() => (api).stub.reset());',
    'run(() => this.clear());',
  ]);
  expect(facts.filter(([, name]) => name === 'importedCallIn')).toEqual([
    [4, 'importedCallIn', 'runner', 'test', 'hooks.clear'],
    [5, 'importedCallIn', 'runner', 'test', 'setup'],
    [7, 'importedCallIn', 'runner', 'test', 'hooks.restore'],
    [12, 'importedCallIn', 'runner', 'test.only', 'hooks.stub.reset'],
  ]);
  expect(facts).toContainEqual([10, 'callIn', 'run', 'api.clear']);
});

it('does not use unrelated imports, other modules, or type, namespace and default imports as identity evidence', async () => {
  const facts = await inspect([
    'import "runner";',
    'import run from "runner";',
    'import * as api from "runner";',
    'import type { Stage } from "runner";',
    'import {test, type Tool, "other.run" as quoted} from "runner";',
    'import {tool} from "other";',
    'test(() => { local(); tool.clear(); api.clear(); Stage.go(); Tool.log(); quoted(); run(); });',
    'run(() => test());',
    'this.test(() => test());',
  ]);
  expect(facts.some(([, name]) => name === 'importedCallIn')).toBe(false);
});
