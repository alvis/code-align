import { expect, it } from 'vitest';

import { readDocument } from '#document/index';
import { translate } from '#document/prose';
import { review } from '#document/revisions';
import { inspect } from '#executable/check';
import { validate } from '#executable/config';
import { render } from '#report/index';

import { repository } from '../repository';

const vocabulary = {
  package: {
    'entry point': 'packages/{name}/index.ts',
    'guide': 'docs/{name}/index.md',
  },
};
const decision = 'Every package with an entry point must have a guide.';
const possible =
  'A package named search must be allowed to have an entry point.';
const ban = 'No package may have a guide.';
const config = {
  replacement: 'whole',
  decisions: ['*.md'],
  sources: { file: true },
  vocabulary,
};
const policy = 'CONTRIBUTING.md';

it('compiles ordinary decisions with the configured vocabulary and no YAML', async () => {
  const { root, write, commit, run } = repository();
  write('alignment.config.ts', 'export default ' + JSON.stringify(config));
  const prose =
    '# Guide\n\n' +
    decision +
    ' ' +
    possible +
    '\n\nCheck the examples by hand.';
  write(policy, prose);
  write('packages/search/index.ts', '');
  write('docs/search/index.md', '');
  commit();
  const options = { command: 'check', base: 'HEAD' } as const;
  expect((await inspect(root, options)).report.exitCode).toBe(0);
  run('rm', 'docs/search/index.md');
  const { report } = await inspect(root, options);
  expect(report).toMatchObject({
    exitCode: 1,
    changes: {
      introduced: [0],
      manual: [{ path: policy, sentence: 'Check the examples by hand.' }],
    },
    findings: [
      {
        code: 'missing-head',
        match: {
          expected: ['file', 'docs/search/index.md'],
          premises: [[['file', 'packages/search/index.ts']]],
        },
      },
    ],
  });
  expect(report.rules[0]).toMatchObject({
    states: decision,
    quoteLines: [3],
    line: 3,
  });
  expect(report.rules[1]).toMatchObject({ states: possible, line: 3 });
  run('rm', 'packages/search/index.ts');
  write(policy, prose + '\n\n' + ban);
  const conflict = (await inspect(root, { command: 'check' })).report;
  expect(conflict.findings).toMatchObject([
    {
      code: 'contradiction',
      proof: {
        steps: [
          { fact: ['file', 'packages/search/index.ts'] },
          { fact: ['file', 'docs/search/index.md'] },
        ],
      },
    },
  ]);
  const text = render(conflict, 'text', { command: 'list', facts: [] });
  for (const expected of [
    decision,
    possible,
    ban,
    'Review · CONTRIBUTING.md “Check the examples by hand.”',
  ]) {
    expect(text).toContain(expected);
  }
}, 20_000);

it('uses explicit paths when no vocabulary is supplied', () => {
  const article = [
    '# Repository conventions',
    '',
    '- **Every** file matching `modules/{x}/main.ts` requires',
    '  `manuals/{x}/readme.md`.',
    '- The file modules/Red/main.ts must be allowed.',
    '- Files matching manuals/{x}/readme.md are forbidden.',
    '- We should review these. Files in src/cli must not import from src/adapters.',
    '- Every file in texts must have a matching file in translations.',
    '',
    '~~~markdown',
    'Files matching ** are forbidden.',
    '~~~',
    '',
    'The file modules/Red/main.ts must be allowed.',
  ].join('\n');
  const parsed = readDocument('guide.md', article);
  expect(parsed.entries.map((e) => JSON.parse(e.expression))).toEqual([
    { when: 'file(modules/{x}/main.ts)', then: 'file(manuals/{x}/readme.md)' },
    { possible: 'file(modules/Red/main.ts)' },
    { when: 'file(manuals/{x}/readme.md)', then: 'never' },
    { when: 'imports(src/cli/**, src/adapters/**)', then: 'never' },
    { when: 'file(texts/{filename})', then: 'file(translations/{filename})' },
  ]);
  expect(parsed.entries[1]?.quoteLines).toEqual([5, 14]);
  expect(parsed.unchecked).toEqual(['We should review these.']);
  expect(
    translate('Every file in `src/cli` must never import from `src/adapters`.'),
  ).toEqual({
    when: 'imports(src/cli/**, src/adapters/**)',
    then: 'never',
  });
});

it('leaves ambiguity for review, preserving every original quote', () => {
  const unsupported = [
    'Every service with an entry point must have a guide.',
    'No package may have a secret.',
    'A package named green must be allowed to have a menu.',
    'Should this change?',
    'Example `A. No package may have a guide. B.` to review.',
    'A constructor named foo must be allowed to have a name.',
    'Files matching src/../secret are forbidden.',
    'A package named `..` must be allowed to have a guide.',
    'Every package with an entry point must have a menu.',
    'Every package with an entry point must have a guide or a test.',
  ];
  expect(
    readDocument(policy, unsupported.join('\n\n'), vocabulary),
  ).toMatchObject({ entries: [], unchecked: unsupported });
  expect(readDocument(policy, decision)).toMatchObject({
    entries: [],
    unchecked: [decision],
  });
  expect(
    readDocument(
      policy,
      decision + '\n\n## Checks\n~~~yaml\nchecks: []\n~~~',
      vocabulary,
    ).entries,
  ).toEqual([]);
  expect(() =>
    readDocument(
      policy,
      'Every file matching modules/{x} requires docs/{other}.',
    ),
  ).toThrow('Unbound name');
});

it('keeps rule identities independent of line shifts and rephrasing', () => {
  const record = (s: string) => [readDocument(policy, s, vocabulary)];
  const before = record(decision);
  const after = record('Notes.\n\n' + decision.replace('Every', 'Each'));
  expect(after[0]?.entries[0]?.id).toMatch(/^auto-[a-f0-9]{12}$/);
  expect(review(after, true, before).warnings.map((w) => w.code)).toContain(
    'clarification',
  );
  expect(
    review(record('We may like a guide.'), true, before).findings,
  ).toMatchObject([{ code: 'removed-rule' }]);
});

it('can replace a prose decision without supplying any structured rules', () => {
  const old = readDocument(policy, decision, vocabulary);
  const next = readDocument(
    'new.md',
    [
      ban,
      '## Checks',
      '~~~yaml',
      'scope: [docs/**]',
      'replaces:',
      '  - document: CONTRIBUTING.md',
      '~~~',
    ].join('\n'),
    vocabulary,
  );
  expect(next.scope).toEqual(['docs/**']);
  const result = review([old, next], true, null);
  expect(result.findings).toEqual([]);
  expect(result.entries.map((e) => e.states)).toEqual([ban]);
});

it('validates vocabulary keys, relative templates and their bindings', () => {
  for (const invalid of [
    { Service: {} },
    { service: { 'Bad key': 'folder/{name}' } },
    { service: { page: '../{name}' } },
    { service: { page: 'folder/page' } },
    { service: { page: '{other}/{name}/index.md' } },
  ]) {
    expect(() => validate({ ...config, vocabulary: invalid })).toThrow();
  }
});
