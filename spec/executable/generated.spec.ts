import { unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

import { lockPath, sourceHash } from '#document/generated';
import { exportLean, inspect } from '#executable/check';

import { repository } from '../repository';

const guide = 'Policy.md';
const states = 'Keep build output out of version control.';
const config =
  'export default {decisions:["*.md"],replacement:"whole",sources:{file:true}}';
const old = { command: 'check', base: 'HEAD' } as const;
const lock = (when = 'file(out/**)') => ({
  version: 1,
  documents: [
    {
      path: guide,
      model: 'model',
      effort: 'high',
      hash: sourceHash(states),
      review: [],
      checks: [{ id: 'local', states, when: [when], then: 'never' }],
    },
  ],
});

it('checks, lists and replays stored rules and identifies historical findings without running the old config', async () => {
  const { root, write, commit } = repository();
  write('alignment.config.ts', 'throw new Error("Never run the old config")');
  write(guide, states);
  write(lockPath, lock());
  write('out/old', '');
  commit();
  write('alignment.config.ts', config);
  const { report } = await inspect(root, old);
  expect(report).toMatchObject({
    exitCode: 1,
    changes: { existing: [0], introduced: [] },
    findings: [{ code: 'forbidden', match: { rule: [guide, 'local'] } }],
  });
  expect((await inspect(root, { command: 'list' })).report).toMatchObject({
    exitCode: 0,
    rules: [{ states }],
  });
  expect(await exportLean(root, true)).toContain('out/old');
  write(lockPath, lock('file(dist/**)'));
  expect((await inspect(root, old)).report.findings).toMatchObject([
    { code: 'changed-rule' },
  ]);
}, 20_000);

it('recognizes the first generated snapshot and refuses deletion in either the index or a PR', async () => {
  const { root, write, commit, run } = repository();
  write('alignment.config.ts', config);
  write(guide, states);
  commit();
  write(lockPath, lock());
  expect(
    (await inspect(root, old)).report.warnings.map((w) => w.code),
  ).toContain('review-addition');
  commit();
  unlinkSync(resolve(root, guide));
  await expect(inspect(root, old)).rejects.toMatchObject({
    code: 'invalid-document',
  });
  write(guide, states);
  unlinkSync(resolve(root, lockPath));
  await expect(inspect(root, { command: 'list' })).rejects.toThrow(
    'code-align compile',
  );
  run('add', '-u');
  await expect(inspect(root, old)).rejects.toThrow('code-align compile');
}, 20_000);
