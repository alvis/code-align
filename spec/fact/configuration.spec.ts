import { expect, it, vi } from 'vitest';

import { collectConfiguration } from '#fact/configuration';

import { repository } from '../repository';

const keyIn = (file: string) => (name: string, line: number) => [
  ['configKey', file, name],
  file,
  line,
];

it('reports one-based key locations, array positions, typed scalar values and escaped JSON Pointer paths', async () => {
  const { root, write } = repository();
  const file = 'settings.json';
  write(
    file,
    [
      '{',
      '  "a~/b": {',
      '    "flags": [',
      '      "true", true, 0, "0", -1.25, null',
      '    ], "empty": [], "also": {}',
      '  }, "__proto__": "ok"',
      '}',
    ].join('\n'),
  );
  const add = vi.fn();
  await collectConfiguration(root, [file], add);
  const head = 'a~0~1b';
  const key = keyIn(file);
  expect(add.mock.calls).toEqual([
    key(head, 2),
    key(head + '/flags', 3),
    ...['"true"', 'true', '0', '"0"', '-1.25', 'null'].flatMap((v, i) => {
      const name = head + '/flags/' + i;

      return [key(name, 4), [['config', file, name, v], file, 4]];
    }),
    key(head + '/empty', 5),
    key(head + '/also', 5),
    key('__proto__', 6),
    [['config', file, '__proto__', '"ok"'], file, 6],
  ]);
});

it('accepts comments and trailing commas only in designated JSONC files, preserving comment-like strings', async () => {
  const { root, write } = repository();
  const files = [
    'options.jsonc',
    'tsconfig.json',
    'web/tsconfig.app.json',
    'jsconfig.json',
  ];
  for (const file of files) {
    write(
      file,
      '/* heading */\n{\n// hint\n"paths": ["https://example.org/*",],\n}',
    );
  }
  const add = vi.fn();
  await collectConfiguration(root, files, add);
  for (const file of files) {
    expect(add).toHaveBeenCalledWith(
      ['config', file, 'paths/0', '"https://example.org/*"'],
      file,
      4,
    );
  }
});

it('tracks YAML mappings, sequence items, empty values and scalars at their original lines', async () => {
  const { root, write } = repository();
  const file = 'workflow.yml';
  write(
    file,
    'on:\n  push:\n    branches:\n      - main\n      - "a/b"\nmode: { empty }\n',
  );
  const add = vi.fn();
  await collectConfiguration(root, [file], add);
  const key = keyIn(file);
  expect(add.mock.calls).toEqual([
    key('on', 1),
    key('on/push', 2),
    key('on/push/branches', 3),
    key('on/push/branches/0', 4),
    [['config', file, 'on/push/branches/0', '"main"'], file, 4],
    key('on/push/branches/1', 5),
    [['config', file, 'on/push/branches/1', '"a/b"'], file, 5],
    key('mode', 6),
    key('mode/empty', 6),
    [['config', file, 'mode/empty', 'null'], file, 6],
  ]);
});

it('reads static module syntax without loading any imports or calling defineConfig', async () => {
  const { root, write } = repository();
  write(
    'tool.config.mts',
    [
      "import { defineConfig } from 'unavailable-module';",
      'export default defineConfig({',
      "  runner: { environment: 'node', retries: -1 },",
      "  'a/b': false,",
      '});',
    ].join('\n'),
  );
  write('tool.config.js', "export default [{path: 'src'}];");
  const add = vi.fn();
  await collectConfiguration(root, ['tool.config.mts', 'tool.config.js'], add);
  expect(add.mock.calls.filter(([fact]) => fact[0] === 'config')).toEqual([
    [
      ['config', 'tool.config.mts', 'runner/environment', '"node"'],
      'tool.config.mts',
      3,
    ],
    [
      ['config', 'tool.config.mts', 'runner/retries', '-1'],
      'tool.config.mts',
      3,
    ],
    [['config', 'tool.config.mts', 'a~1b', 'false'], 'tool.config.mts', 4],
    [['config', 'tool.config.js', '0/path', '"src"'], 'tool.config.js', 1],
  ]);
});

it('rejects invalid, ambiguous or unsupported inputs without emitting misleading facts', async () => {
  const { root, write } = repository();
  const add = vi.fn();
  const cases = [
    ['policy.toml', 'x = true'],
    ['policy.json', '{"n": 1,}'],
    ['policy.json', '{"ok": 1, "ok": 2}'],
    ['policy.json', '{"n":9007199254740993}'],
    ['policy.json', '{"n":1e9999}'],
    ['policy.json', String.raw`{"bad":"\ud800"}`],
    ['policy.json', String.raw`{"\ud800":0}`],
    ['policy.jsonc', '// only a comment'],
    ['policy.jsonc', '{unquoted: 1}'],
    ['policy.jsonc', "{'quoted': true}"],
    ['policy.jsonc', '{"x": 1_000}'],
    ['policy.jsonc', String.raw`{"a":1,"\u0061":2}`],
    ['policy.jsonc', '{"x":1 "y":2}'],
    ['policy.jsonc', '[1,,2]'],
    ['data.yaml', 'x: 1\nx: 2'],
    ['data.yaml', 'x: &flag true'],
    ['data.yaml', 'x: *flag'],
    ['data.yaml', 'x: !!str true'],
    ['data.yaml', '<<: {name: y}'],
    ['data.yaml', '12: 34'],
    ['data.yaml', '[a,b]: x'],
    ['data.yaml', 'x: .inf'],
    ['data.yaml', 'yes'],
    ['data.yaml', '%YAML 1.1\n---\nenabled: yes'],
    ['data.yaml', '---\n{}\n---\n{}'],
  ] as const;
  for (const [file, text] of cases) {
    write(file, text);
    await expect(
      collectConfiguration(root, [file], add),
      text,
    ).rejects.toMatchObject({ code: 'unreadable-source', at: { path: file } });
  }
  expect(add).not.toHaveBeenCalled();
});

it('rejects dynamic exports, spreads, holes, computed names and duplicate module properties', async () => {
  const { root, write } = repository();
  const file = 'tool.ts';
  for (const text of [
    'export = {}',
    'const config = {}',
    'doWork(); export default {}',
    'export default {key:1, key:2}',
    'export default {key:1, "key":2}',
    'export default {__proto__: {}}',
    'export default {key?: 1}',
    'export default {get x(){return 1}}',
    'export default {x: process.env.NEW}',
    'export default { [a]: 1 }',
    'export default { x: 1, ...options }',
    'export default defineConfig({}, {})',
    'export default defineConfig?.({})',
    'export default plugin({})',
    'export default [7, ,4]',
  ]) {
    write(file, text);
    await expect(
      collectConfiguration(root, [file], vi.fn()),
      text,
    ).rejects.toMatchObject({ code: 'unreadable-source', at: { path: file } });
  }
  write(file, 'export default {\n static: true,\n dynamic: getSetting()\n}');
  await expect(
    collectConfiguration(root, [file], vi.fn()),
  ).rejects.toMatchObject({ at: { path: file, line: 3 } });
});
