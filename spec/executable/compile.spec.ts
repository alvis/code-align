import {
  readFileSync,
  readdirSync,
  renameSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import { resolve } from 'node:path';

import { expect, it, vi } from 'vitest';

import { lockPath, parseLock, sourceHash } from '#document/generated';
import { inspect, exportLean } from '#executable/check';
import { compile } from '#executable/compile';

import { repository } from '../repository';

import type { Generate } from '#executable/compile';

const model = 'gpt-product';
const text = 'Keep generated pages out of the checkout.';
const proposal = (states: string) => ({
  id: 'pages',
  states,
  when: ['file(dist/**)'],
  then: 'never',
});
const generate: Generate = async (_model, inputs) =>
  inputs.map(({ id, source }) => ({
    id,
    checks: [proposal(source)],
    review: [],
  }));
const setup = (decisions = ['*.md', '*.markdown', '*.mdx']) => {
  const repo = repository();
  repo.write(
    'alignment.config.ts',
    'export default ' +
      JSON.stringify({
        decisions,
        replacement: 'partial',
        sources: { file: true },
      }),
  );
  const raw = () => readFileSync(resolve(repo.root, lockPath), 'utf8');
  const rows = () => parseLock(raw()).documents;

  return { ...repo, raw, rows };
};

it('sends exact changed content once and reuses a cached check for copies, renames and code-only edits', async () => {
  const { root, write, run, raw, rows } = setup();
  write('a.md', text);
  write('b.markdown', text);
  const fresh = vi.fn(generate);
  await expect(compile(root, model, fresh)).resolves.toContain(
    'new model inputs 1',
  );
  expect(fresh).toHaveBeenCalledExactlyOnceWith(
    model,
    [{ id: '0', source: text }],
    new Map([['file', 1]]),
  );
  expect(rows().map((d) => [d.path, d.model, d.effort, d.hash])).toEqual([
    ['a.md', model, 'high', sourceHash(text)],
    ['b.markdown', model, 'high', sourceHash(text)],
  ]);
  const before = raw();
  write('dist/index.html', '');
  run('add', 'dist');
  const changed = vi.fn(generate);
  await compile(root, 'gpt-different', changed);
  expect(raw()).toBe(before);
  expect(
    (await inspect(root, { command: 'check' })).report.findings.map(
      (f) => f.code,
    ),
  ).toEqual(['forbidden', 'forbidden']);
  expect(await exportLean(root, true)).toContain('dist/index.html');
  renameSync(resolve(root, 'a.md'), resolve(root, 'moved.mdx'));
  unlinkSync(resolve(root, 'b.markdown'));
  await compile(root, undefined, changed);
  expect(changed).not.toHaveBeenCalled();
  expect(rows().map((d) => d.path)).toEqual(['moved.mdx']);
  write('next.md', text + ' New policy.');
  await compile(root, undefined, changed);
  expect(changed).toHaveBeenCalledExactlyOnceWith(
    model,
    [{ id: '0', source: text + ' New policy.' }],
    new Map([['file', 1]]),
  );
  write('next.md', 'A third decision.');
  await compile(root, 'gpt-other', changed);
  expect(changed).toHaveBeenLastCalledWith(
    'gpt-other',
    [{ id: '0', source: 'A third decision.' }],
    new Map([['file', 1]]),
  );
  expect(rows().map((d) => d.model)).toEqual([model, 'gpt-other']);
}, 25_000);

it('skips archived, retired, fully supported and explicitly authored decisions', async () => {
  const { root, write, rows } = setup();
  write('a.md', 'Status: Draft\n\n' + text);
  write('b.md', 'Files matching tmp/** are forbidden.');
  write('old.md', text);
  write(
    'new.md',
    'Manual review.\n\n## Checks\n~~~yaml\nchecks: []\nunchecked: [Manual review.]\nreplaces:\n  - document: old.md\n~~~',
  );
  const fresh = vi.fn(generate);
  await compile(root, model, fresh);
  expect(fresh).not.toHaveBeenCalled();
  expect(rows().map((d) => [d.path, d.checks])).toEqual([
    ['b.md', []],
    ['new.md', []],
    ['old.md', []],
  ]);
  expect((await inspect(root, { command: 'check' })).report.exitCode).toBe(0);
}, 15_000);

it('keeps native checks once and maps reordered model responses back to their source', async () => {
  const { root, write } = setup();
  write('a.md', 'Files matching dist/** are forbidden.\n\nExplain decisions.');
  write('b.md', 'Only allow reversible changes.');
  await compile(root, model, async () => [
    { id: '1', checks: [], review: ['Needs judgment.'] },
    {
      id: '0',
      checks: [proposal('Files matching dist/** are forbidden.')],
      review: [],
    },
  ]);
  const { report } = await inspect(root, { command: 'list' });
  expect(report.rules).toHaveLength(1);
  expect(report.rules[0]!.key[1]).toMatch(/^auto-/);
  expect(report.documents[1]!.unchecked).toContain('Needs judgment.');
}, 15_000);

it('validates the complete response before replacing a valid lock', async () => {
  const { root, write, raw } = setup();
  write('doc.md', text);
  await compile(root, model, generate);
  const original = raw();
  write('doc.md', 'Untranslated.');
  for (const [response, reason] of [
    [[], 'one generated result'],
    [[{ id: 'unknown', checks: [], review: [] }], 'one generated result'],
    [[{ id: '0', checks: [proposal('Invented.')], review: [] }], 'quote'],
    [
      [
        {
          id: '0',
          checks: [{ ...proposal('Untranslated.'), when: ['unknown(file)'] }],
          review: [],
        },
      ],
      'No source declares',
    ],
    [
      [
        {
          id: '0',
          checks: [{ ...proposal('Untranslated.'), then: 'file({unbound})' }],
          review: [],
        },
      ],
      'Unbound',
    ],
  ] satisfies Array<[Awaited<ReturnType<Generate>>, string]>) {
    await expect(compile(root, model, async () => response)).rejects.toThrow(
      reason,
    );
    expect(raw()).toBe(original);
  }
  await expect(
    compile(root, model, async () => {
      throw new Error('Provider unavailable');
    }),
  ).rejects.toThrow('Provider unavailable');
  expect(raw()).toBe(original);
}, 25_000);

it('preserves user edits made during generation and cleans up temporary writes', async () => {
  const { root, write, raw } = setup();
  write('a.md', text);
  await expect(
    compile(root, model, async (...args) => {
      write('a.md', 'Concurrent edit.');

      return generate(...args);
    }),
  ).rejects.toThrow('Decision files changed');
  await expect(
    compile(root, model, async (...args) => {
      write(lockPath, 'An unrelated file.');

      return generate(...args);
    }),
  ).rejects.toThrow('changed during compilation');
  expect(raw()).toBe('An unrelated file.');
  expect(
    readdirSync(root).some((name) => name.startsWith('.code-align-')),
  ).toBe(false);
}, 15_000);

it('refuses invalid model names, symlinks, broad selectors and unrelated output files before dispatch', async () => {
  const { root, write, raw } = setup();
  const fresh = vi.fn(generate);
  await expect(compile(root, undefined, fresh)).rejects.toThrow('--model');
  await expect(compile(root, '../unexpected', fresh)).rejects.toThrow(
    '--model',
  );
  write('config.txt', 'private');
  symlinkSync('config.txt', resolve(root, 'doc.md'));
  await expect(compile(root, model, fresh)).rejects.toThrow('regular Markdown');
  symlinkSync('config.txt', resolve(root, lockPath));
  await expect(compile(root, model, fresh)).rejects.toThrow(
    'regular ' + lockPath,
  );
  unlinkSync(resolve(root, lockPath));
  write(lockPath, 'user content');
  await expect(compile(root, model, fresh)).rejects.toMatchObject({
    code: 'invalid-document',
  });
  expect(raw()).toBe('user content');
  const broad = setup(['**/*']);
  await expect(compile(broad.root, model, fresh)).rejects.toThrow(
    'regular Markdown',
  );
  expect(fresh).not.toHaveBeenCalled();
}, 15_000);

it('sends headings as original Markdown and refuses to recreate a deleted tracked snapshot', async () => {
  const { root, write, run } = setup();
  write('policy.md', '# Never ship generated pages');
  write('blank.md', ' '.repeat(3));
  const fresh = vi.fn(generate);
  await compile(root, model, fresh);
  expect(fresh).toHaveBeenCalledExactlyOnceWith(
    model,
    [{ id: '0', source: '# Never ship generated pages' }],
    new Map([['file', 1]]),
  );
  run('add', lockPath);
  unlinkSync(resolve(root, lockPath));
  await expect(compile(root, model, fresh)).rejects.toThrow(
    'Restore the tracked',
  );
  expect(fresh).toHaveBeenCalledTimes(1);
}, 15_000);
