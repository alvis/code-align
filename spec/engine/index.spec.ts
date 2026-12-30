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
