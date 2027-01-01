import { expect, it } from 'vitest';

import { parseLock, replay, sourceHash } from '#document/generated';
import { decode } from '#executable/openai';
import { passages } from '#executable/passages';

const model = 'fixture';
const path = 'Policy.md';
const source =
  'Keep the cache private. The same restriction applies to archives.';
const clause = (
  when: string[],
  then = 'never',
  unless: Array<{ name: string; values: string[] }> = [],
) => ({ when, then, unless, quote: source });

it('coalesces equivalent generated conditions in a single passage without losing other scopes, heads or documents', async () => {
  const { combine } = await passages('key', model, [
    { id: 'a', source },
    { id: 'b', source },
  ]);
  const first = clause(['file({x:**})', 'public({x:**})']);
  const guard = [{ name: 'x', values: ['example/**'] }];
  const proposed = decode({
    decisions: [
      {
        id: '0',
        review: '',
        checks: [
          first,
          {
            ...clause(['public({y:**})', 'file({y})']),
            quote: 'Keep the cache private.',
          },
          clause(['file({x:**})'], 'never public({x:**})'),
          clause(first.when, 'never', guard),
          clause(first.when, 'tracked({x:**})'),
          clause([], 'enabled(cache)'),
          clause([], 'enabled(cache)'),
        ],
      },
      { id: '1', review: '', checks: [first] },
    ],
  });
  const [a, b] = combine(proposed);
  expect(a!.checks).toHaveLength(4);
  expect(b!.checks).toEqual([a!.checks[0]]);
  expect(a!.segments![0]!.repeats).toHaveLength(3);
  const { checks, segments, review } = a!;
  const doc = {
    path,
    hash: sourceHash(source),
    model,
    effort: 'high',
    checks,
    segments,
    review,
  };
  const generated = parseLock(JSON.stringify({ version: 1, documents: [doc] }))
    .documents[0];
  expect(replay(path, source, { generated }).entries).toHaveLength(4);
});

it('keeps malformed proposals for strict validation', async () => {
  const { combine } = await passages('key', model, [{ id: 'a', source }]);
  const bad = clause(['file({a})'], 'file({b})');
  const proposals = decode({
    decisions: [{ id: '0', review: '', checks: [bad, bad] }],
  });
  expect(combine(proposals)[0]!.checks).toEqual(proposals[0]!.checks);
});
