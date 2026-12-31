import { expect, it } from 'vitest';

import { inspect, exportLean } from '#executable/check';
import { validate } from '#executable/config';

import { repository } from '../repository';

const config = {
  decisions: ['*.md'],
  replacement: 'partial',
  sources: {
    syntax: { include: ['src/**/*.ts'] },
    suffix: true,
    tests: { include: ['**/*.spec.ts'] },
    configuration: { include: ['settings.json'] },
  },
};

it('keeps syntax and configuration providers distinct from custom command sources', () => {
  expect(() =>
    validate({
      ...config,
      sources: {
        ...config.sources,
        command: { argv: ['echo'], relations: { calls: 2 } },
      },
    }),
  ).toThrow('Invalid relation');
  expect(() =>
    validate({ ...config, sources: { syntax: { include: [] } } }),
  ).toThrow('nonempty');
  expect(
    validate({
      ...config,
      sources: { command: { argv: ['echo'], relations: { calls: 2 } } },
    }).builtins.size,
  ).toBe(0);
});
it('classifies new and preexisting AST and configuration violations across a PR using the same file bindings', async () => {
  const { root, write, commit, run } = repository();
  write('alignment.config.ts', 'export default ' + JSON.stringify(config));
  write(
    'policy.md',
    'Never call `console.debug`.\n\nTests must not use `any`.\n\n`settings.json` must set `strict` to `true`.',
  );
  write('settings.json', { strict: true });
  write('src/check.spec.ts', 'console.debug(0);');
  write('src/other.ts', 'const x: any = null;');
  commit();
  const previous = await inspect(root, { command: 'check' });
  expect(previous.report.findings).toHaveLength(1);
  write('settings.json', { strict: 'true' });
  write('src/check.spec.ts', '\nconsole.debug(0);\nlet x: any;');
  write('src/file.ts', 'console.debug(1);');
  run('add', '.');
  const result = await inspect(root, { command: 'check', base: 'HEAD' });
  expect(result.report.changes!.existing).toHaveLength(1);
  expect(result.report.changes!.introduced).toHaveLength(3);
  expect(result.report.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: 'missing-head',
        match: expect.objectContaining({
          expected: ['config', 'settings.json', 'strict', 'true'],
        }),
      }),
    ]),
  );
  expect(result.facts).toContainEqual({
    fact: ['typeUse', 'src/check.spec.ts', 'any'],
    locations: [{ path: 'src/check.spec.ts', line: 3 }],
  });
  expect(result.facts).toContainEqual({
    fact: ['suffix', 'src/check.spec.ts', 'spec.ts'],
    locations: [{ path: 'src/check.spec.ts', line: null }],
  });
  expect(await exportLean(root, true)).toContain('typeUse');
}, 30_000);

it('observes package names without inventing names, and keeps JS separate from typed sources', async () => {
  const { root, write, commit } = repository();
  write(
    'alignment.config.ts',
    'export default ' +
      JSON.stringify({
        ...config,
        sources: {
          syntax: { include: ['**/*.js'] },
          configuration: { include: ['**/package.json'] },
        },
      }),
  );
  write('index.js', 'run();');
  write('package.json', { name: '@org/app-mail-send' });
  write('a/package.json', { name: 'util' });
  write('b/package.json', { name: 0 });
  write('c/package.json', { name: 'dir/name' });
  commit();
  const { facts } = await inspect(root, { command: 'facts' });
  expect(
    facts.filter((x) => x.fact[0] === 'npmName').map((x) => x.fact),
  ).toEqual([
    ['npmName', 'a/package.json', '', '', 'util'],
    ['npmName', 'package.json', '@org', '', 'app-mail-send'],
    ['npmName', 'package.json', '@org', 'app-', 'mail-send'],
    ['npmName', 'package.json', '@org', 'app-mail-', 'send'],
  ]);
  expect(facts).toContainEqual({
    fact: ['sourceLanguage', 'index.js', 'javascript'],
    locations: [{ path: 'index.js', line: null }],
  });
});
