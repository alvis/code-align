import { expect, it } from 'vitest';

import { inspect } from '#executable/check';
import { initialize, settings, validate } from '#executable/config';
import { defineConfig } from '#index';
import { render } from '#report/index';

import { repository } from '../repository';

const config = defineConfig({
  decisions: ['*.md'],
  replacement: 'partial',
  sources: { file: true },
});
const file = 'alignment.config.ts';
const setup = (value: unknown) => 'export default ' + JSON.stringify(value);
const check = {
  id: 'no',
  states: 'Avoid temp files.',
  when: 'file(tmp/{x})',
  then: 'never',
};
const doc = (checks: unknown[] = [check], scope = ['src/**']) =>
  'Avoid temp files. Review compatibility.\n\n## Checks\n~~~yaml\n' +
  JSON.stringify({ checks, unchecked: ['Review compatibility.'], scope }) +
  '\n~~~';
const base = { command: 'check', base: 'HEAD' } as const;
it('fails empty and uncovered checkouts while allowing inspection', async () => {
  const { root, write, commit } = repository();
  write(file, setup(config));
  commit();
  const empty = (await inspect(root, base)).report;
  expect(empty).toMatchObject({
    exitCode: 1,
    changes: { existing: [0] },
    findings: [{ code: 'no-rules' }],
    warnings: [{ code: 'no-documents' }],
  });
  write('Old.md', 'Status: Superseded\n\n' + doc());
  write('Notes.md', 'Check usability by hand.');
  const { report } = await inspect(root, { command: 'check' });
  expect(report).toMatchObject({
    exitCode: 1,
    rules: [{ state: 'inactive' }],
    findings: [{ code: 'no-rules' }],
  });
  for (const command of ['list', 'facts'] as const) {
    expect((await inspect(root, { command })).report).toMatchObject({
      exitCode: 0,
      findings: [],
    });
  }
}, 15_000);
it('detects a change that replaces the last rule with prose', async () => {
  const { root, write, commit } = repository();
  write(file, setup(config));
  write('Guide.md', doc());
  commit();
  write(
    'Next.md',
    'Review manually.\n\n## Checks\n~~~yaml\nreplaces:\n  - document: Guide.md\n~~~',
  );
  const { report } = await inspect(root, base);
  expect(report).toMatchObject({
    exitCode: 1,
    changes: { introduced: [0] },
    findings: [{ code: 'no-rules' }],
  });
});
it('fails when an exact exception suspends the only prohibition', async () => {
  const { root, write, commit } = repository();
  write(file, setup(config));
  const rule = ['Guide.md', 'no'];
  write(
    'Guide.md',
    'The file tmp/a must be allowed.\n\n' +
      doc([
        check,
        {
          id: 'seed',
          states: 'The file tmp/a must be allowed.',
          possible: 'file(tmp/a)',
        },
      ]),
  );
  commit();
  write('alignment.known.yaml', {
    version: 1,
    known: [
      {
        id: 'old',
        reason: 'Legacy.',
        setAside: rule,
        contradiction: {
          rule,
          via: [[0]],
          steps: [
            { fact: ['file', 'tmp/a'], rule: ['Guide.md', 'seed'], via: [] },
          ],
        },
      },
    ],
  });
  const { report } = await inspect(root, base);
  expect(report).toMatchObject({
    exitCode: 1,
    suspended: [{ rule }],
    changes: { existing: [0], unclassified: [1] },
    findings: [
      { code: 'contradiction', known: { id: 'old' } },
      { code: 'no-rules' },
    ],
  });
});

it('validates settings before collecting evidence', () => {
  expect(() => validate({ ...config, replacement: null })).toThrow('Choose');
  for (const pattern of ['!x', '/abc', 'a/../x']) {
    expect(() => validate({ ...config, decisions: [pattern] })).toThrow(
      'globs',
    );
  }
  expect(() => validate({ ...config, sources: { depends: false } })).toThrow(
    'true',
  );
  const command = (relations: unknown) =>
    validate({
      ...config,
      sources: { command: { argv: ['node'], relations } },
    });
  for (const input of [
    { a: 0 },
    { file: 1 },
    { a: '1' },
    { a: 1.5 },
    { 'a+': 1 },
    {},
  ]) {
    expect(() => command(input)).toThrow();
  }
  expect(command({ a: 1 }).catalog.get('a')).toBe(1);
});
it('writes a runnable pair, detects existing files, and reads the typed config', () => {
  const { root, write, run } = repository();
  expect(() => settings(root)).toThrow('alignment.config');
  expect(() => initialize(root, '', false)).toThrow('Choose');
  write('.github/workflows/code-align.yaml', 'original');
  expect(() => initialize(root, 'whole', false)).toThrow('code-align.yaml');
  initialize(root, 'whole', true);
  expect(settings(root).config.sources).toEqual({ file: true });
  write('package.json', {});
  write('a.ts', '');
  run('add', '.');
  expect(() => initialize(root, 'partial', false)).toThrow('--force');
  initialize(root, 'partial', true);
  expect([...settings(root).catalog]).toEqual([
    ['file', 1],
    ['depends', 2],
    ['suffix', 2],
    ['imports', 2],
    ['testFile', 1],
    ['sourceLanguage', 2],
    ['calls', 2],
    ['constructs', 2],
    ['callIn', 3],
    ['importedCallIn', 4],
    ['typeUse', 2],
    ['declares', 3],
    ['implements', 3],
    ['assertion', 2],
    ['importSyntax', 2],
    ['moduleSpecifier', 2],
    ['importedCall', 3],
    ['staticImport', 3],
    ['nextImport', 2],
    ['repeatedImport', 2],
    ['importGroup', 2],
    ['callNext', 3],
    ['callContext', 3],
    ['parameterWrite', 2],
    ['returnAnnotation', 3],
    ['requiredParameter', 4],
    ['parameterSyntax', 3],
    ['classField', 4],
    ['precedes', 4],
    ['lowerInitial', 3],
    ['exportSyntax', 4],
    ['singleLineDoc', 2],
    ['jsxElement', 3],
    ['jsxAttribute', 3],
    ['catchTest', 2],
    ['flowCall', 3],
    ['beforeCall', 3],
    ['configFile', 1],
    ['config', 3],
    ['configKey', 2],
    ['npmName', 4],
  ]);
});
it('compares full evidence even for changes outside review scope', async () => {
  const { root, write, commit, run } = repository();
  write(file, setup(config));
  write('Guide.md', doc());
  write('tmp/old', '');
  commit();
  write('tmp/new', '');
  run('add', '.');
  let r = (await inspect(root, base)).report;
  expect(r.changes).toEqual({
    paths: ['tmp/new'],
    affected: [],
    manual: [],
    introduced: [0],
    existing: [1],
    unclassified: [],
  });
  expect(r.exitCode).toBe(1);
  write('src/a', '');
  write(file, setup(config) + '\n');
  run('add', '.');
  r = (await inspect(root, base)).report;
  expect(r.changes?.affected).toEqual([['Guide.md', 'no']]);
  expect(r.changes?.manual).toHaveLength(1);
  expect(r.warnings.map((w) => w.code)).toContain('settings-changed');
  run('mv', 'Guide.md', 'Renamed.md');
  expect((await inspect(root, base)).report.changes?.paths).toContain(
    'Renamed.md',
  );
  await expect(
    inspect(root, { ...base, base: 'unknown' }),
  ).rejects.toMatchObject({ code: 'invalid-base' });
  await expect(
    inspect(root, { command: 'facts', relation: 'unknown' }),
  ).rejects.toMatchObject({ code: 'unknown-relation' });
  write('Broken.md', '## Checks');
  commit();
  write('Broken.md', 'normal');
  await expect(inspect(root, base)).rejects.toMatchObject({
    code: 'invalid-document',
  });
}, 15_000);
it('never executes historic commands and keeps custom facts unclassified', async () => {
  const { root, write, commit } = repository();
  write('Guide.md', doc([{ ...check, when: 'old(x)' }], []));
  const cmd = { argv: ['node', '-e', 'console.log(1)'], relations: { old: 1 } };
  write(file, setup({ ...config, sources: { command: cmd } }));
  commit();
  cmd.argv[2] =
    'console.log(JSON.stringify({schemaVersion:1,relations:{old:[{values:["x"]}]}}))';
  write(file, setup({ ...config, sources: { command: cmd } }));
  write('alignment.known.yaml', { version: 1, known: [] });
  const { report } = await inspect(root, base);
  expect(report.changes?.unclassified).toEqual([0]);
  expect(
    (await inspect(root, { command: 'facts', relation: 'old' })).facts,
  ).toHaveLength(1);
  expect((await inspect(root, { command: 'facts' })).facts).toHaveLength(1);
});
it('lists inactive, superseded and live decisions alongside uncovered prose', async () => {
  const { root, write } = repository();
  write(file, setup(config));
  write('Old.md', 'Status: Proposed\n\n' + doc());
  write('New.md', doc());
  write(
    'Other.md',
    doc().replace(
      '{"checks"',
      '{"replaces":[{"document":"New.md","states":"Avoid temp files."}],"checks"',
    ),
  );
  write('Notes.md', 'Plain text.');
  const { report } = await inspect(root, { command: 'list' });
  expect(report.rules.map((r) => r.state)).toEqual([
    'replaced',
    'inactive',
    'active',
  ]);
  expect(render(report, 'text', { command: 'list', facts: [] })).toContain(
    'Old.md · inactive (Proposed)',
  );
});
it('compares contradictions and quote changes and defers stale code exceptions when listing', async () => {
  const { root, write, commit } = repository();
  write(file, setup(config));
  write(
    'Guide.md',
    doc([check, { id: 'seed', states: 'Old quote.', possible: 'file(tmp/a)' }]),
  );
  write('alignment.known.yaml', {
    version: 1,
    known: [
      {
        id: 'known',
        reason: 'Legacy.',
        broken: {
          rule: ['Guide.md', 'no'],
          premises: [[['file', 'tmp/a']]],
          expected: null,
        },
      },
    ],
  });
  commit();
  const { report } = await inspect(root, base);
  expect(report.changes?.existing).toEqual([0, 1]);
  expect(render(report, 'text', { command: 'check', facts: [] })).toContain(
    '0 files changed',
  );
  expect(
    (await inspect(root, { command: 'list' })).report.findings,
  ).toHaveLength(2);
});

it('refuses to overwrite through symlinks even when forced', async () => {
  const { root, write } = repository();
  const { symlinkSync, readFileSync } = await import('node:fs');
  write('other', 'safe');
  symlinkSync('other', root + '/alignment.config.ts');
  expect(() => initialize(root, 'partial', true)).toThrow('symbolic link');
  expect(readFileSync(root + '/other', 'utf8')).toBe('safe');
});
it('limits historical reads to relevant evidence while validating all enabled sources today', async () => {
  const { root, write, commit, run } = repository();
  write(file, setup({ ...config, sources: { file: true, depends: true } }));
  write('Guide.md', doc());
  write('tmp/old', '');
  commit();
  write('package.json', {});
  run('mv', 'Guide.md', 'Moved.md');
  write('tmp/new', '');
  run('add', 'tmp/new');
  const { report } = await inspect(root, base);
  expect(report.changes).toMatchObject({ introduced: [0], existing: [1] });
  expect(report.exitCode).toBe(1);
  write('package.json', 'invalid');
  await expect(inspect(root, base)).rejects.toThrow();
});
