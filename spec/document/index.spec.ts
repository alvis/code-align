import { describe, it, expect } from 'vitest';

import { readDocument, normalize } from '#document/index';
import { review } from '#document/revisions';

const first = {
  id: 'boundary',
  states: 'Keep code local.',
  when: 'file({x})',
  then: 'never',
  unless: { x: ['ok'] },
};
const seed = { id: 'seed', states: 'Allow a guide.', possible: 'file(guide)' };
function doc(
  path = 'guide.md',
  checks: unknown[] = [first],
  ...metadata: [replaces?: unknown[], status?: string]
) {
  const [replaces = [], status = ''] = metadata;

  return readDocument(
    path,
    status +
      '\n\nKeep **code** local. Allow a guide.\n\n## 📌 Checks\n\n~~~yaml\n' +
      JSON.stringify({ checks, replaces }) +
      '\n~~~',
  );
}
const target = { document: 'guide.md' };
describe('plain documents and recorded decisions', () => {
  it('compares text without changing identifiers, backticks or punctuation', () => {
    expect(normalize('Keep *this* and **that**.\nUse `foo_bar`.')).toBe(
      'Keep this and that. Use `foo_bar`.',
    );
    expect(doc().entries[0]?.quoteLines).toEqual([3]);
    expect(
      doc('guide.md', [{ ...first, states: 'code local.' }]).entries[0]
        ?.quoteLines,
    ).toEqual([]);
    expect(
      doc('guide.md', [{ ...first, states: 'Keep code' }]).entries[0]
        ?.quoteLines,
    ).toEqual([]);
    expect(
      doc('001-foo.md', [seed], [], '- **Status:** `Accepted`'),
    ).toMatchObject({ active: true, number: '001' });
    expect(doc('foo.md', [], [], 'Status: Draft').active).toBe(false);
    expect(doc('superseded/hello.md').active).toBe(false);
    expect(
      doc('x.md', [], [], '> **Status:** Superseded\n\n- Status: Accepted')
        .active,
    ).toBe(false);
    expect(
      doc(
        'guide.md',
        [],
        [],
        '- Status: Accepted, superseded in part by a later note.',
      ).partial,
    ).toBe(true);
  });
  it('keeps nested field descriptions as quotable prose without changing decision status', () => {
    const states = '`status`: `Draft` marks a new ticket.';
    const fields =
      '- Ticket fields\n  - ' +
      states +
      '\n  - `amends`: optional ticket link.';
    const record = doc(
      'guide.md',
      [{ ...first, states }],
      [],
      '- **Status:** Accepted\n\n' + fields,
    );
    expect(record).toMatchObject({
      active: true,
      status: 'Accepted',
      partial: false,
    });
    expect(record.entries[0]?.quoteLines).toEqual([4]);
    expect(doc('guide.md', [], [], fields).status).toBeNull();
    expect(doc('guide.md', [], [], '- `Status`: `Draft`').active).toBe(false);
    expect(
      doc('guide.md', [], [], '- Metadata\n  - **Status:** Draft').active,
    ).toBe(false);
  });
  it('refuses malformed documents and misleading duplicates', () => {
    for (const s of [
      'Status: Huh',
      'Status: Accepted\n\nStatus: Draft',
      '## Checks',
      '## Checks\n\n## Checks',
      '## Checks\n\ntext',
      '## Checks\n\n~~~json\n{}\n~~~',
      '## Checks\n\n~~~yaml\nchecks: []',
      '~~~yaml\nchecks: []\n~~~',
    ]) {
      expect(() => readDocument('notes.md', s)).toThrow();
    }
    expect(() => doc('a', [first, first])).toThrow('Duplicate');
    expect(() => doc('a', [first, { ...first, id: 'copy' }])).toThrow(
      'Duplicate',
    );
    expect(() => doc('a', [], [{ ...target, id: 'b' }])).toThrow('sentence');
    expect(() =>
      doc('a', [
        {
          id: 'rule',
          states: 'One.',
          when: 'not(x)',
          then: 'any(x,y)',
          count: 1,
        },
      ]),
    ).toThrow('unchecked');
  });
  it('retires partial rules while the successor remains active', () => {
    const part = { ...target, states: first.states, id: first.id };
    expect(
      review([doc('amend.md', [], [part]), doc()], false, null).entries,
    ).toEqual([]);
    expect(
      review([doc('amend.md', [], [part], 'Status: Draft'), doc()], false, null)
        .entries,
    ).toHaveLength(1);
    expect(
      review([doc('amend.md', [], [part]), doc()], true, null).findings[0]
        ?.code,
    ).toBe('invalid-replacement');
    expect(
      review(
        [doc('amend.md', [], [{ ...part, id: 'bad' }]), doc()],
        false,
        null,
      ).findings,
    ).toHaveLength(1);
    expect(
      review(
        [doc('amend.md', [], [{ ...target, states: first.states }]), doc()],
        false,
        null,
      ).findings,
    ).toEqual([]);
    expect(
      review([doc('amend.md', [], [target, target]), doc()], false, null)
        .findings,
    ).toHaveLength(1);
    expect(
      review(
        [doc('a', [], [{ document: 'b' }]), doc('b', [], [{ document: 'a' }])],
        true,
        null,
      ).findings[0]?.message,
    ).toContain('cycle');
    expect(review([doc('x', [], [target])], false, null).findings).toHaveLength(
      1,
    );
    expect(
      review(
        [doc('x', [], [], '- Status: Accepted, partly superseded')],
        true,
        null,
      ).findings[0]?.code,
    ).toBe('partial-status');
  });
  it('checks changed rules, additions and deactivations against the base', () => {
    const before = () => [doc('guide.md', [first, seed])];
    const compare = (checks: unknown[]) =>
      review([doc('guide.md', checks)], true, before());
    expect(
      compare([seed, { ...first, when: 'file({a})', unless: { a: ['ok'] } }])
        .findings,
    ).toEqual([]);
    expect(
      compare([seed, { ...first, then: 'file({x})' }]).findings[0]?.code,
    ).toBe('changed-rule');
    expect(compare([seed]).findings[0]?.code).toBe('removed-rule');
    expect(
      compare([first, seed, { ...seed, id: 'extra', possible: 'file(other)' }])
        .warnings[0]?.code,
    ).toBe('review-addition');
    expect(
      compare([seed, { ...first, states: seed.states }]).warnings[0]?.code,
    ).toBe('clarification');
    expect(review([], true, before()).findings[0]?.code).toBe('removed-rule');
    expect(
      review([...before(), doc('new', [], [target])], true, before()).findings,
    ).toEqual([]);
    expect(
      review([doc('new', [], [target]), doc()], true, [doc('new'), doc()])
        .findings.length,
    ).toBeGreaterThan(0);
    expect(
      review([doc('same', [], [{ document: 'b' }]), doc('b')], false, {
        docs: [doc('same', [], [{ document: 'a' }]), doc('a')],
        renames: new Map([['a', 'b']]),
      }).findings,
    ).toEqual([]);
  });
});
it('finds the real line of each quoted sentence', () => {
  const text =
    'Earlier.\nKeep code local.\nKeep *code* local.\n\n## Checks\n~~~yaml\n' +
    JSON.stringify({ checks: [first] }) +
    '\n~~~';
  expect(readDocument('notes.md', text).entries[0]?.quoteLines).toEqual([2, 3]);
});
it('compares joins under renaming and stable replacement paths', () => {
  const join = { ...first, when: 'imports({x},{y})' };
  const second = { ...first, when: 'imports({b},{a})', unless: { b: ['ok'] } };
  const prior = () => [doc('a', [join], [target]), doc()];
  expect(
    review([doc('a', [second], [target]), doc()], true, prior()).findings,
  ).toEqual([]);
});

it('flags partial supersession even in the status prefix', () => {
  for (const status of [
    'Superseded in part',
    'Partly superseded',
    'Partially superseded',
  ]) {
    const d = doc('guide.md', [first], [], 'Status: ' + status);
    expect(review([d], true, null).findings[0]?.code).toBe('partial-status');
  }
});

it('canonicalizes both sides of a guard comparison and keeps literals unchanged', () => {
  const original = {
    ...first,
    when: ['pair({x}, {y:**})', 'item({z})'],
    unless: { x: ['{y}', '"{y}"'] },
  };
  const before = [doc('guide.md', [original])];
  const compare = (value: string) =>
    review(
      [
        doc('guide.md', [
          {
            ...first,
            when: ['item({a})', 'pair({b}, {c:**})'],
            unless: { b: ['"{y}"', value] },
          },
        ]),
      ],
      true,
      before,
    ).findings;
  expect(compare('{c}')).toEqual([]);
  expect(compare('{a}')[0]?.code).toBe('changed-rule');
  expect(compare('"{c}"')[0]?.code).toBe('changed-rule');
});

it('compares symmetric joins without enumerating permutations of unrelated names', () => {
  const many =
    'edge(' +
    Array.from({ length: 14 }, (_, i) => '{x' + i + '}').join(',') +
    ')';
  const when = ['file({x})', 'file({y})', many];
  const compare = (body: string[]) =>
    doc('rules.md', [{ ...first, when: body }]);
  expect(
    review([compare(when)], true, [compare(when.toReversed())]).findings,
  ).toEqual([]);
});
