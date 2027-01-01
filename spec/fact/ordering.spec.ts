import { expect, it } from 'vitest';

import { evaluate } from '#engine/index';
import { collectSyntax } from '#fact/syntax';
import { parseEntry } from '#rule/index';

import { repository } from '../repository';

import type { Fact } from '#rule/types';

const inspect = async (lines: string[], path = 'src/demo.ts') => {
  const { root, write } = repository();
  write(path, lines.join('\n'));
  const rows: Array<[number, ...string[]]> = [];
  await collectSyntax(root, [path], (fact, where, line) => {
    expect(where).toBe(path);
    rows.push([line!, ...fact]);
  });

  return (relation: string) => rows.filter(([, name]) => name === relation);
};

it('joins imported names to lexical uses including direct and dotted targets across closures', async () => {
  const path = 'src/handler.ts';
  const facts = await inspect(
    [
      "import { trace as log, metrics as stats } from 'diag';",
      "import other from 'diag'; import * as ns from 'diag';",
      "import { type Point, trace as debug } from 'diag';",
      'log(); (stats).timer.stop?.(); debug();',
      'function inner(log: Listener) { log(); }',
      'function later(){ log(); const log = fallback; }',
      'try { log(); } catch(log) { log(); }',
      'function scope(){ stats.reset(); var stats; }',
      'for(const log of hooks) { log(); }',
      'request(() => stats.flush());',
      'other(); ns.log(); Point(); const indirect=log; indirect();',
      'stats[key](); new log(); this.log();',
      'import { default as renamed } from "diag"; renamed();',
      'import { one as same } from "a"; import { two as same } from "b"; same();',
    ],
    path,
  );
  expect(facts('importedCall')).toEqual([
    [4, 'importedCall', path, 'diag', 'trace'],
    [4, 'importedCall', path, 'diag', 'metrics.timer.stop'],
    [4, 'importedCall', path, 'diag', 'trace'],
    [7, 'importedCall', path, 'diag', 'trace'],
    [10, 'importedCall', path, 'diag', 'metrics.flush'],
  ]);
});

it('uses lexical parameter identity for direct assignments, updates and deletion only', async () => {
  const lines = [
    'function change(item: Entry, key: string) {',
    ' item.value = 1;',
    ' item[key] += 2;',
    ' ++item.count; --item[key];',
    ' item.count++; item[key]--;',
    ' delete item[key];',
    ' (item as Entry).value ||= 4;',
    ' (item!).value ??= 5;',
    ' const later = () => { item.value = 6; };',
    ' { const item = {}; item.bad = 99; }',
    ' try {} catch(item) { item.bad = 1; }',
    ' const alias=item; alias.value=7;',
    ' item.nested.key = 8; item = {}; item.set(3);',
    ' !item.key; item.key === 3; item.key > 1; -item[key];',
    ' undeclared.value = 4;',
    '}',
    'function destructured({item}) { item.value = 0; }',
    'const set = obj => { (obj).value = 1; };',
  ];
  const facts = await inspect(lines);
  expect(facts('parameterWrite')).toEqual([
    ...[2, 3, 4, 4, 5, 5, 6, 7, 8, 9].map((line) => [
      line,
      'parameterWrite',
      'src/demo.ts',
      'item',
    ]),
    [18, 'parameterWrite', 'src/demo.ts', 'obj'],
  ]);
});

it('preserves adjacent static declaration sites, duplicate locations and distinct type-only groups', async () => {
  const path = 'src/x.ts';
  const facts = await inspect(
    [
      'import type { N } from "node:fs";',
      'import { type Entry } from "./types";',
      'import "node:path"; import "./base.css";',
      'export * from "elsewhere"; void import(dynamic);',
      'import "../lib";',
      'import { type Flag, run } from "#api";',
      'import main, {type Output} from "@scope/plugin";',
      'import {} from "path";',
      'import * as tool from "node:fs";',
      'import "./base.css";',
      'import "https://example.org/m";',
      'import "/root/path";',
      'declare module "other" { import { x } from "nested"; }',
    ],
    path,
  );
  const names = [
    'node:fs',
    './types',
    'node:path',
    './base.css',
    '../lib',
    '#api',
    '@scope/plugin',
    'path',
    'node:fs',
    './base.css',
    'https://example.org/m',
    '/root/path',
  ];
  const site = (n: number) => path + '#' + n;
  const lines = [1, 2, 3, 3, 5, 6, 7, 8, 9, 10, 11, 12];
  expect(facts('staticImport')).toEqual(
    names.map((s, i) => [lines[i], 'staticImport', path, s, site(i + 1)]),
  );
  expect(facts('nextImport')).toEqual(
    lines.slice(1).map((n, i) => [n, 'nextImport', site(i + 1), site(i + 2)]),
  );
  expect(facts('repeatedImport')).toEqual([
    [9, 'repeatedImport', path, 'node:fs'],
    [10, 'repeatedImport', path, './base.css'],
  ]);
  const groups = [
    'type',
    'type',
    'node',
    'relative',
    'relative',
    'alias',
    'package',
    'package',
    'node',
    'relative',
  ];
  expect(facts('importGroup')).toEqual(
    groups.map((g, i) => [lines[i], 'importGroup', site(i + 1), g]),
  );
});

it('links ordered imports across intervening declarations without crossing files or depending on line shifts', async () => {
  const { root, write } = repository();
  write(
    'a.ts',
    '\nimport "./theme.css";\nimport "util";\nimport "./base.css";',
  );
  write('b.ts', 'import "./base.css"; import "./theme.css";');
  const tuples: Fact[] = [];
  await collectSyntax(root, ['a.ts', 'b.ts'], (fact) => {
    tuples.push(fact);
  });
  const { rule } = parseEntry({
    id: 'order',
    states: 'Base styles must precede theme styles.',
    when: [
      'staticImport({f:**}, ./theme.css, {earlier:**})',
      'nextImport+({earlier:**}, {later:**})',
      'staticImport({f:**}, ./base.css, {later:**})',
    ],
    then: 'never',
  });
  const hits = evaluate([rule!], tuples, false).violations;
  expect(hits).toHaveLength(1);
  expect(hits[0]!.facts).toContainEqual([
    'staticImport',
    'a.ts',
    './theme.css',
    'a.ts#1',
  ]);
  expect(hits[0]!.facts).toContainEqual([
    'staticImport',
    'a.ts',
    './base.css',
    'a.ts#3',
  ]);
});

it('restricts call adjacency to direct expression statements in the same block', async () => {
  const path = 'src/run.js';
  const facts = await inspect(
    [
      'begin();',
      '/* comment */ (finish());',
      'if(ok) pass(); else reject();',
      'const callback = () => { inner(); last(); };',
      'before(); optional?.(); after();',
      'flag && guarded();',
      'before(); api?.action(); after();',
      'if (flag) { nested(); mayThrow(); }',
      'try { load(); } finally { clean(); }',
      'outer(inner());',
      'returnValue ? ok() : fail();',
      'async function task() { start(); await work(); done(); }',
    ],
    path,
  );
  expect(facts('callNext')).toEqual([
    [4, 'callNext', path, 'inner', 'last'],
    [8, 'callNext', path, 'nested', 'mayThrow'],
    [2, 'callNext', path, 'begin', 'finish'],
  ]);
});

it('reports immediate branch, return, throw, and await contexts without inheriting through expressions', async () => {
  const path = 'src/run.ts';
  const facts = await inspect(
    [
      'async function work(flag:boolean){',
      ' if (flag) { save(value()); await (refresh()); } else retry();',
      ' if (check()) return (accept());',
      ' if (flag) throw buildError();',
      ' if (flag) throw new errors.Failure();',
      ' if (flag) throw await deferred();',
      ' const later = () => work(false);',
      ' if (flag) return flag ? a() : b();',
      ' if (flag) { const f = () => { inside(); }; }',
      ' return await (commit());',
      '}',
    ],
    path,
  );
  expect(facts('callContext')).toEqual([
    [2, 'callContext', path, 'then', 'save'],
    [2, 'callContext', path, 'await', 'refresh'],
    [2, 'callContext', path, 'then', 'refresh'],
    [2, 'callContext', path, 'else', 'retry'],
    [3, 'callContext', path, 'return', 'accept'],
    [4, 'callContext', path, 'throw', 'buildError'],
    [5, 'callContext', path, 'throw-new', 'errors.Failure'],
    [10, 'callContext', path, 'return-await', 'commit'],
  ]);
});
