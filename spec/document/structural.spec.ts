import { expect, it } from 'vitest';

import { readDecisions } from '#document/generated';
import { settingPremises } from '#document/obligations';
import { structural } from '#document/structural';

const catalog = new Map([
  ['testFile', 1],
  ['file', 1],
  ['sourceLanguage', 2],
  ['typeUse', 2],
  ['importSyntax', 2],
  ['configFile', 1],
  ['config', 3],
  ['moduleSpecifier', 2],
  ['calls', 2],
]);
const text = 'Mixed type and runtime imports are forbidden.';
it('uses unqualified prose only in active documents with the required observations', () => {
  expect(structural('# Example\n\n' + text, catalog)).toEqual([]);
  expect(structural('These are waived. ' + text, catalog)).toEqual([]);
  expect(structural(text, new Map())).toEqual([]);
  expect(structural('- ' + text + '\n- ' + text, catalog)).toEqual([
    { states: text, when: ['importSyntax(**, mixed)'], then: 'never' },
  ]);
  const doc = (value: string) =>
    readDecisions(['a.md'], () => value, {
      select: () => true,
      raw: undefined,
      catalog,
    })[0]!;
  expect(doc('Status: Draft\n\n' + text).entries).toEqual([]);
  expect(doc(text + '\n\n## Checks\n~~~yaml\nchecks: []\n~~~').entries).toEqual(
    [],
  );
  expect(doc('## Rules\n\n' + text).entries[0]).toMatchObject({
    states: text,
    quoteLines: [3],
  });
  expect(doc('Do not mix type and value imports.').entries).toHaveLength(1);
});
it('joins selected tests to syntax within one file', () => {
  expect(structural('Tests must not use `any`.', catalog)).toHaveLength(1);
  expect(
    structural(
      'Explicit `unknown` type in JavaScript code is banned.',
      catalog,
    )[0]?.when[0],
  ).toEqual('sourceLanguage({file:**}, javascript)');
  const [item] = structural(
    'Do not use `await import(...)` in tests.',
    catalog,
  );
  expect(item!.when).toEqual([
    'testFile({file:**})',
    'importSyntax({file:**}, dynamic-awaited)',
  ]);
});
it('recognizes scoped static import bans and package mappings without inferring config file existence', () => {
  const ban =
    'For every file under `tools/**`, check imports. Reject any import of `fs`, `os/*`, or application code.';
  expect(structural(ban, catalog).map((x) => x.when)).toEqual([
    ['moduleSpecifier(tools/**, fs)'],
    ['moduleSpecifier(tools/**, os/{part}/**)'],
  ]);
  const mapping =
    'Map service paths in `demo/package.json` with `"#service/*": "./src/service/*.js"`.';
  expect(
    structural(
      mapping + '\n\nWorkspace packages have their own rules.',
      catalog,
    ),
  ).toEqual([]);
  const [entry] = structural(mapping, catalog);
  expect(entry).toMatchObject({
    when: [
      'configFile(demo/package.json)',
      'file(demo/src/service/{child}/**)',
    ],
    then:
      'config(demo/package.json, "imports/#service~1*", ' +
      JSON.stringify(JSON.stringify('./src/service/*.js')) +
      ')',
  });
});

it('restricts patterned package mappings to a tracked implementation tree', () => {
  expect(
    settingPremises('package.json', 'imports/#tools', './tools.js'),
  ).toEqual(['configFile(package.json)']);
  expect(settingPremises('other.json', 'imports/#tools', './tools/*')).toEqual([
    'configFile(other.json)',
  ]);
  expect(settingPremises('package.json', 'imports/#tools', false)).toEqual([
    'configFile(package.json)',
  ]);
});
