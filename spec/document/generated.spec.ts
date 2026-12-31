import { expect, it } from 'vitest';

import {
  lockPath,
  parseLock,
  readDecisions,
  replay,
  sourceHash,
} from '#document/generated';
import { readDocument } from '#document/index';

const path = 'Policy.md';
const text =
  '# Build **outputs** stay local.\n\n## Build **outputs** stay local.\n\nCheck the environment by hand.';
const ban = {
  id: 'local',
  states: 'Build **outputs** stay local.',
  when: ['file(out/**)'],
  then: 'never',
};
const seed = {
  id: 'allow',
  states: 'Check the environment by hand.',
  possible: 'file(out/test)',
};
const record = {
  path,
  hash: sourceHash(text),
  model: 'model',
  effort: 'high' as const,
  checks: [ban, seed],
  review: ['Check the target system.'],
};
const lock = (...documents: unknown[]) =>
  JSON.stringify({ version: 1, documents });

it('anchors original spans and headings, retaining unresolved text and additional review notes', () => {
  const raw = lock(record);
  expect(parseLock(raw)).toEqual({ version: 1, documents: [record] });
  const [doc] = readDecisions([path], () => text, { select: () => true, raw });
  expect(doc).toMatchObject({
    explicit: false,
    active: true,
    entries: [
      {
        id: 'local',
        key: [path, 'local'],
        at: { path, line: 1 },
        quoteLines: [1, 3],
      },
      {
        id: 'allow',
        possible: ['file', 'out/test'],
        at: { path, line: 5 },
        quoteLines: [5],
      },
    ],
    unchecked: ['Check the environment by hand.', 'Check the target system.'],
  });
});

it('rejects invalid generated snapshots before replay', () => {
  const docs = [
    '{',
    '{"version":1,"version":1,"documents":[]}',
    '{"version":2,"documents":[]}',
    lock({ ...record, hash: 'other' }),
    lock({ ...record, effort: 'low' }),
    lock({ ...record, arbitrary: true }),
    lock({ ...record, path: '../policy.md' }),
    lock(record, record),
    lock({ ...record, checks: [ban, ban] }),
    lock({ ...record, checks: [{ ...ban, when: 'file(x)' }] }),
    lock({
      ...record,
      checks: [{ ...ban, when: ['file({a})'], then: 'file({b})' }],
    }),
    lock({ ...record, review: [1] }),
  ];
  for (const raw of docs) {
    expect(() => parseLock(raw)).toThrow(
      expect.objectContaining({
        code: 'invalid-document',
        at: { path: lockPath, line: null },
      }),
    );
  }
});

it('binds the full source and rejects edited, omitted, invented or surplus decisions', () => {
  const load = (source: string, raw: string) =>
    readDecisions([path], () => source, { select: () => true, raw });
  expect(() => load(text + '\n', lock(record))).toThrow('code-align compile');
  expect(() => load(text, lock())).toThrow('Missing or stale');
  expect(() =>
    load(
      text,
      lock({
        ...record,
        checks: [{ ...ban, states: 'Build outputs stay local.' }],
      }),
    ),
  ).toThrow('quote missing');
  expect(() =>
    load(text, lock(record, { ...record, path: 'deleted.md' })),
  ).toThrow('deleted.md');
  expect(() => load('Status: Draft', lock(record))).toThrow('Inactive');
  expect(load('Status: Draft', lock())[0]?.active).toBe(false);
  expect(readDocument(path, text).entries).toEqual([]);
});

it('keeps native expressions authoritative under capture renaming, duplicate IDs and explicit checks', () => {
  const native = 'Every file matching out/{item} requires sources/{item}.';
  const first = readDocument(path, native).entries[0]!;
  const generated = {
    ...record,
    hash: sourceHash(native),
    checks: [
      {
        id: 'alternate',
        states: native,
        when: ['file(out/{x})'],
        then: 'file(sources/{x})',
      },
    ],
  };
  expect(replay(path, native, { generated }).entries).toEqual([first]);
  expect(() =>
    replay(path, native, {
      generated: {
        ...generated,
        checks: [{ ...ban, states: native, id: first.id }],
      },
    }),
  ).toThrow('conflicts');
  const explicit = native + '\n\n## Checks\n~~~yaml\nchecks: []\n~~~';
  const manual = { ...generated, hash: sourceHash(explicit) };
  expect(() => replay(path, explicit, { generated: manual })).toThrow(
    'explicit checks',
  );
  expect(
    replay(path, explicit, { generated: { ...manual, checks: [] } }),
  ).toMatchObject({ explicit: true, entries: [] });
});
