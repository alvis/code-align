import { expect, it } from 'vitest';

import { obligations } from '#document/obligations';
import { evaluate } from '#engine/index';
import { parseEntry } from '#rule/index';

const catalog = new Map(
  Object.entries({
    configFile: 1,
    calls: 2,
    constructs: 2,
    typeUse: 2,
    assertion: 2,
    importSyntax: 2,
    declares: 3,
    callIn: 3,
    importedCallIn: 4,
    config: 3,
    configKey: 2,
  }),
);
const read = (text: string) => obligations(text, catalog);
const compile = (text: string) =>
  read(text).map((entry) => parseEntry({ id: 'local', ...entry }).rule!);

it('keeps exact Markdown and limits named calls, types and constructors to the written scope', () => {
  const sentences = [
    'In `lib/io/`, **never** call `net.dial()`.',
    'Do not instantiate `OldDriver`.',
    'Never use the type `Legacy.Result`.',
    'The type `Opaque` is prohibited.',
    '`any` is forbidden.',
    'Side-effect imports are banned.',
    'Double type assertions are forbidden.',
    'Enum declarations are forbidden.',
  ];
  const text = '# Standards\n\n## Rules\n\n- ' + sentences.join('\n- ');
  const entries = read(text);
  expect(entries.map((e) => e.states)).toEqual(sentences);
  expect(entries.map((e) => e.when)).toEqual([
    ['calls(lib/io/**, net.dial)'],
    ['constructs(**, OldDriver)'],
    ['typeUse(**, Legacy.Result)'],
    ['typeUse(**, Opaque)'],
    ['typeUse(**, any)'],
    ['importSyntax(**, side-effect)'],
    ['assertion(**, double)'],
    ['declares(**, enum, **)'],
  ]);
  const result = evaluate(
    compile(text),
    [
      ['calls', 'lib/io/driver.ts', 'net.dial'],
      ['calls', 'other/driver.ts', 'net.dial'],
      ['typeUse', 'client.ts', 'Legacy.Result'],
      ['typeUse', 'client.ts', 'Result'],
    ],
    false,
  );
  expect(result.violations).toHaveLength(2);
});

it('binds named calls to callbacks and the runner imported by the same file', () => {
  const directive =
    'Never call logging methods (`vi.audit()`, `custom.trace()`, or `jest.log()`) in a test or lifecycle hook.';
  const text = 'Automatic logging is active. ' + directive;
  const entries = read(text);
  expect(entries.every((e) => e.states === directive)).toBe(true);
  const result = evaluate(
    compile(text),
    [
      ['callIn', 'focus.ts', 'it', 'vi.audit'],
      ['importedCallIn', 'focus.ts', 'vitest', 'beforeEach', 'vi.audit'],
      ['importedCallIn', 'focus.ts', 'vitest', 'beforeEach', 'custom.trace'],
      ['importedCallIn', 'focus.ts', 'vitest', 'other', 'vi.audit'],
      ['importedCallIn', 'other.ts', '@jest/globals', 'it', 'vi.audit'],
      ['importedCallIn', 'other.ts', '@jest/globals', 'it', 'jest.log'],
    ],
    false,
  );
  expect(result.violations).toHaveLength(2);
  expect(
    read(
      'Never call logging methods (`vi.audit()` or other functions) in a test or lifecycle hook.',
    ),
  ).toEqual([]);
});

it('matches literal configuration keys, booleans and strings without pattern expansion', () => {
  const text = [
    '`config/app.yaml` must contain the key `budget`.',
    '`config/app.yaml` must set `enabled` to `true`.',
    '`settings.mjs` must set `group~/name` to `"*  / x, y"`.',
  ].join(' ');
  const rules = compile(text);
  expect(rules).toHaveLength(3);
  expect(
    evaluate(rules, [['file', 'config/app.yaml']], false).violations,
  ).toEqual([]);
  const actual = evaluate(
    rules,
    [
      ['configFile', 'config/app.yaml'],
      ['configFile', 'settings.mjs'],
      ['configKey', 'config/app.yaml', 'budget'],
      ['config', 'config/app.yaml', 'enabled', '"true"'],
      ['config', 'settings.mjs', 'group~0~1name', '"*  / x, y"'],
    ],
    false,
  );
  expect(actual.violations.map((v) => v.expected)).toEqual([
    ['config', 'config/app.yaml', 'enabled', 'true'],
  ]);
});

const required = 'Keep both mappings in `config/links.json`:';
const fence = (value: string) => '\n\n~~~json\n' + value + '\n~~~';
it('anchors a mandated JSON block to its directive and escapes each nested key separately', () => {
  const body =
    required + fence('{"paths":{"@nav/*":"./links/*","fallback":null}}');
  const rules = compile('- ' + body);
  expect(read('- ' + body).map((e) => e.states)).toEqual([body, body]);
  expect(
    evaluate(
      rules,
      [
        ['configFile', 'config/links.json'],
        ['config', 'config/links.json', 'paths/@nav~1*', '"./links/*"'],
        ['config', 'config/links.json', 'paths/fallback', 'null'],
      ],
      false,
    ).violations,
  ).toEqual([]);
});

it('declines malformed paths and ambiguous or illustrative configuration', () => {
  for (const text of [
    'Under `../src/`, do not call `net.dial`.',
    '`../app.json` must set `size` to `3`.',
    '`demo.txt` must set `flag` to `false`.',
    '`app.json` must set `flag` to `someVariable`.',
    '`app.json` must set `flags` to `[]`.',
    '`app.json` must set `limit` to `1e999`.',
    '`app.json` must set `limit` to `9007199254740993`.',
    '`app.json` must set `name` to `"\\ud800"`.',
    required + fence(String.raw`{"\ud800":1}`),
    required + fence('{"x":0,"x":1}'),
    required + fence('{"flags":[true]}'),
    required + '\n\n~~~json\n{"flag":true}',
    required + fence('{"flag":true}').replace('~~~json', '~~~text'),
    'For example, include these settings in `app.json`:' + fence('{"x":0}'),
  ]) {
    expect(read(text)).toEqual([]);
  }
});

it('leaves prose with inherited qualifiers, exceptions, code samples or ambiguous conditions for review', () => {
  const ban = 'Never call `obsolete()`.';
  for (const text of [
    'If a client is active, ' + ban,
    'Never call `obsolete()` in a production build.',
    ban + '\n\nWorkspace packages use their own rules.',
    ban + '\n\n## Exceptions\n\nOlder clients can use this.',
    '# Examples\n\n## Intent\n\n' + ban,
    '# In tests\n\n' + ban,
    '## Background\n\n' + ban,
    '> ' + ban,
    'For tests:\n\n- ' + ban + '\n- ' + ban,
    '- For one client:\n  - ' + ban,
    '~~~markdown\n' + ban + '\n~~~',
    'See `a. Never call` or use it.',
  ]) {
    expect(read(text)).toEqual([]);
  }
  expect(
    read('## Examples\n\n' + ban + '\n\n## Rules\n\n' + ban + ' ' + ban),
  ).toEqual([{ states: ban, when: ['calls(**, obsolete)'], then: 'never' }]);
});

it('requires an enabled fact source of the right arity for every predicate', () => {
  const text = 'Never call `work`. `app.json` must have the key `active`.';
  expect(
    obligations(
      text,
      new Map([
        ['calls', 1],
        ['configKey', 2],
      ]),
    ),
  ).toEqual([]);
});
