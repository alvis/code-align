import { describe, it, expect } from 'vitest';

import { evaluate } from '#engine/index';
import { parseEntry } from '#rule/index';

const rule = (when: string | string[], then = 'never', unless?: object) =>
  parseEntry({
    id: 'r',
    states: 'Rule.',
    when,
    then,
    ...(unless && { unless }),
  }).rule!;
describe('two evaluation modes', () => {
  it('joins on all bindings and keeps a finite explanation even through recursion', () => {
    const rules = [
      rule(['a(**/{x}/**)', 'b({x})'], 'c(meta/{x})', [{ x: ['skip'] }]),
      rule('c({p:**})', 'd({p:**})'),
      rule('d({p:**})', 'c({p:**})'),
      rule('d(meta/y)'),
    ];
    const seeds = [
      ['a', 'x/y/y/skip'],
      ['b', 'y'],
      ['b', 'skip'],
      ['b', 'miss'],
    ];
    const r = evaluate(rules, seeds, true);
    expect(r.world.slice(seeds.length)).toEqual([
      ['c', 'meta/y'],
      ['d', 'meta/y'],
    ]);
    expect(r.causes.size).toBe(2);
    expect(r.violations.map((h) => h.index)).toEqual([3]);
    expect(
      evaluate(rules, seeds, false).violations.map((h) => h.expected),
    ).toEqual([['c', 'meta/y']]);
  });
  it('finds nonempty return paths with original evidence and repeated endpoint equality', () => {
    const rules = [rule('x+({p:**},{p:**})'), rule('x+({p:**},a)')];
    expect(evaluate(rules, [], true).violations).toEqual([]);
    expect(evaluate(rules, [['x', 'a', 'b']], false).violations).toEqual([]);
    const edges = [
      ['x', 'a', 'b'],
      ['x', 'b', 'a'],
      ['x', 'a', 'c'],
    ];
    const result = evaluate(rules, edges, false);
    expect(result.violations[0]?.premises).toEqual([edges.slice(0, 2)]);
    expect(result.paths).toContainEqual(['x+', 'b', 'c']);
  });
  it('handles empty text, adjacent globs, quoted slashes and a bound segment', () => {
    const rules = [
      rule('x("a/b")'),
      rule('x(**/**)'),
      rule('x({s}/{s})'),
      rule('x(a/**)'),
      rule('x(**/{y})'),
    ];
    const hits = evaluate(
      rules,
      [
        ['x', 'a/b'],
        ['x', 'a/a'],
        ['x', 'b'],
        ['x', ''],
        ['x', 'a/'],
      ],
      false,
    ).violations;
    expect(hits.filter((h) => h.index === 2)).toHaveLength(1);
    expect(hits.filter((h) => h.index === 1)).toHaveLength(5);
  });
});

describe('bound value exclusions', () => {
  it('needs distinct witnesses for a conflict or a checkout violation', () => {
    const check = rule(
      ['owner({item}, {a:**})', 'owner({item}, {b:**})'],
      'never',
      { a: ['{b}'] },
    );
    const a = ['owner', 'page', 'teams/a'];
    const b = ['owner', 'page', 'teams/b'];
    const another = ['owner', 'other', 'teams/b'];
    for (const derive of [true, false]) {
      expect(evaluate([check], [a, a, another], derive).violations).toEqual([]);
      expect(
        evaluate([check], [a, b, another], derive).violations.map(
          (v) => v.facts,
        ),
      ).toEqual([
        [a, b],
        [b, a],
      ]);
    }
  });
  it.each([{ x: ['{y}'] }, { y: ['{x}'] }])(
    'compares a whole value to a segment in either direction with %j',
    (unless) => {
      const rules = [
        rule('pair({x:**}, dir/{y})', 'different({x:**}, {y})', unless),
      ];
      const input = [
        ['pair', 'z', 'dir/z'],
        ['pair', 'a/z', 'dir/z'],
        ['pair', '', 'dir/z'],
        ['pair', 'Z', 'dir/z'],
      ];
      const expected = [
        ['different', '', 'z'],
        ['different', 'Z', 'z'],
        ['different', 'a/z', 'z'],
      ];
      expect(evaluate(rules, input, true).world.slice(input.length)).toEqual(
        expected,
      );
      expect(
        evaluate(rules, input, false).violations.map((h) => h.expected),
      ).toEqual(expected);
    },
  );
  it('combines literal braces, fixed patterns and comparisons without binding new names', () => {
    const rules = [
      rule('pair({a:**}, {b:**})', 'never', [
        { a: ['{b}', '"{b}"', 'ignored/**'] },
        { a: ['allowed'], b: ['other'] },
      ]),
    ];
    const unequal = ['pair', 'allowed', 'different'];
    const facts = [
      ['pair', '', ''],
      ['pair', '{b}', 'other'],
      ['pair', 'ignored/sub', 'other'],
      ['pair', 'allowed', 'other'],
      unequal,
    ];
    expect(evaluate(rules, facts, false).hits.map((h) => h.facts)).toEqual([
      [unequal],
    ]);
  });
});

describe('indexed joins', () => {
  it('keeps rule order, original premise order and the first explanation after filtering', () => {
    const rules = [
      rule(
        ['item({f:**}, active)', 'priority({label}, {f:**})'],
        'selected(yes)',
      ),
      rule('selected(yes)'),
    ];
    const a = ['item', 'a/1', 'active'];
    const z = ['item', 'z/1', 'active'];
    const first = ['priority', 'a', 'z/1'];
    const last = ['priority', 'z', 'a/1'];
    const seeds = [
      a,
      last,
      z,
      first,
      ['priority', 'm', 'missing'],
      ['item', 'other', 'inactive'],
      ['item', 'z/1', 'inactive'],
      ['unrelated', 'fact'],
    ];
    const checked = evaluate(rules, seeds, true);
    expect(checked.world).toEqual([...seeds, ['selected', 'yes']]);
    expect(checked.hits.map((hit) => hit.facts)).toEqual([
      [z, first],
      [a, last],
      [['selected', 'yes']],
    ]);
    expect([...checked.causes.values()].map((hit) => hit.premises)).toEqual([
      [[z], [first]],
    ]);
  });

  it('uses complete file names for large syntax joins without crossing file boundaries', () => {
    const count = 2048;
    const rows = Array.from({ length: count }, (_, i) => {
      const file = 'packages/' + i + '/view.spec.ts';

      return [
        ['suffix', file, 'spec.ts'],
        ['suffix', file, 'ts'],
        ['typeUse', file, i === 0 ? 'any' : 'unknown'],
        ['typeUse', file, 'string'],
        ['moduleSpecifier', file, 'runner'],
        ['moduleSpecifier', file, 'library'],
        ['callIn', file, 'test', i === 1 ? 'reset' : 'load'],
        ['callIn', file, 'setup', 'reset'],
      ];
    }).flat();
    const rules = [
      rule(['suffix({f:**}, spec.ts)', 'typeUse({f:**}, any)']),
      rule(['moduleSpecifier({f:**}, runner)', 'callIn({f:**}, test, reset)']),
      rule(['typeUse({f:**}, any)', 'callIn({f:**}, test, reset)']),
    ];
    expect(
      evaluate(rules, rows.toReversed(), false).hits.map((h) => h.facts),
    ).toEqual([
      [
        ['suffix', 'packages/0/view.spec.ts', 'spec.ts'],
        ['typeUse', 'packages/0/view.spec.ts', 'any'],
      ],
      [
        ['moduleSpecifier', 'packages/1/view.spec.ts', 'runner'],
        ['callIn', 'packages/1/view.spec.ts', 'test', 'reset'],
      ],
    ]);
  });

  it('handles empty keys, literal slashes and exact paths assembled from bound segments', () => {
    const rules = [
      rule(['label({x})', 'path(lib/{x}/entry.ts)']),
      rule(['name({f:**})', 'path({f:**})']),
      rule('path("lib/a/entry.ts")'),
      rule('path(**)'),
    ];
    const facts = [
      ['path', 'lib/a/entry.ts'],
      ['path', ''],
      ['path', 'lib/b/entry.ts'],
      ['label', 'a'],
      ['name', ''],
      ['name', 'lib/c/entry.ts'],
    ];
    expect(evaluate(rules, facts, false).hits.map((h) => h.facts)).toEqual([
      [facts[3], facts[0]],
      [facts[4], facts[1]],
      [facts[0]],
      [facts[1]],
      [facts[0]],
      [facts[2]],
    ]);
  });
});
