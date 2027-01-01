import { describe, it, expect } from 'vitest';

import { defineConfig } from '#index';
import { data } from '#rule/data';
import { parseEntry, object, pathName, list, slug, string } from '#rule/index';

const valid = {
  id: 'rule',
  states: 'Use a guide.',
  when: 'file(src/{x})',
  then: 'file(docs/{x})',
};
describe('rule language', () => {
  it('copies whole values and accepts literal punctuation', () => {
    expect(
      parseEntry({ ...valid, when: 'file({x:**})', then: 'file({x:**})' }).rule
        ?.head?.args,
    ).toEqual([['@x']]);
    expect(
      parseEntry({
        id: 'seed',
        states: 'Allowed.',
        possible: 'p("a,b", src/file.ts, "")',
      }).possible,
    ).toEqual(['p', 'a,b', 'src/file.ts', '']);
    expect(
      parseEntry({ ...valid, unless: { x: ['a', 'b'] } }).rule?.guards,
    ).toEqual([[['?x', [['=a'], ['=b']]]]]);
    expect(
      defineConfig({
        decisions: ['README.md'],
        replacement: 'whole',
        sources: { file: true },
      }).replacement,
    ).toBe('whole');
  });
  it('resolves guard references in their original mode and leaves quoted text literal', () => {
    const entry = parseEntry({
      ...valid,
      when: 'pair(src/{x}, {y:**})',
      unless: { x: ['{y}', '"{y}"', 'skip/**'], y: ['{x}'] },
    });
    expect(entry.rule?.guards).toEqual([
      [
        ['?x', [['@y'], ['={y}'], ['=skip', '**']]],
        ['@y', [['?x']]],
      ],
    ]);
    expect(() =>
      parseEntry({ ...valid, unless: { x: ['{missing}'] } }),
    ).toThrow('Unbound guard reference missing');
    expect(() =>
      parseEntry({ id: 'seed', states: 'Seed.', possible: 'p({x})' }),
    ).toThrow('Unsupported possible pattern');
  });
  it.each([
    { when: '!missing(a)' },
    { when: 'file(x,)' },
    { when: 'file()' },
    { then: 'file({other})' },
    { when: 'p+({x})' },
    { then: 'p+(a,b)' },
    { when: 'file({x:**})', then: 'file(src/{x:**})' },
    { when: 'file({x:**})', then: 'file({x})' },
    { then: 'file(**)' },
    { when: 'file(a)', then: 'file(a,b)' },
    { unless: {} },
    { unless: { y: ['a'] } },
    { unless: { x: ['{x:**}'] } },
    { unless: { x: ['**/{x}'] } },
    { unless: { x: ['{x}/suffix'] } },
    { unless: { x: ['prefix{x}'] } },
    { unless: { x: ['{x}{x}'] } },
    { unless: { x: ['{x} > 2'] } },
    { when: 'item("a" "b")' },
    { when: String.raw`r("\ud800")` },
    { count: 2 },
  ])('refuses unsafe or unsupported rules %j', (bad) => {
    expect(() => parseEntry({ ...valid, ...bad })).toThrow();
  });
  it('rejects malformed input', () => {
    for (const fn of [
      () => object([]),
      () => object(null),
      () => pathName('/tmp'),
      () => pathName('..'),
      () => pathName('./a'),
      () => pathName(String.raw`a\b`),
      () => pathName('\0'),
      () => string(1),
      () => string(' '),
      () => list([]),
      () => list({}),
      () => slug('***'),
    ]) {
      expect(fn).toThrow();
    }
    for (const input of [
      'a: &x 1\nb: *x',
      'a: 1\na: 2',
      'true: 1',
      'a: !custom x',
      '<<: x',
      'a: [',
    ]) {
      expect(() => data(input)).toThrow();
    }
    expect(data('a: 1').line(['missing'])).toBe(1);
  });
});
