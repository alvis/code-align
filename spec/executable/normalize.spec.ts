import { expect, it } from 'vitest';

import { evaluate } from '#engine/index';
import { normalizeExpression } from '#executable/normalize';
import { parseEntry } from '#rule/index';

const expression = (
  when: string[],
  then = 'never',
  unless: Array<Record<string, string[]>> = [],
) => ({ when, then, unless });
const parse = ({ when, then, unless }: ReturnType<typeof expression>) =>
  parseEntry({
    id: 'candidate',
    states: 'Rule under review.',
    when,
    then,
    ...(unless.length > 0 && { unless }),
  }).rule!;

it('propagates an explicit whole binding to later standalone uses in the body and head', () => {
  const raw = expression(
    ['marked({path:**})', 'linked( {path}, {other:**} )', 'visible({other})'],
    'paired({other}, {path})',
  );
  const fixed = normalizeExpression(raw);
  expect(fixed).toEqual(
    expression(
      [
        'marked({path:**})',
        'linked( {path:**}, {other:**} )',
        'visible({other:**})',
      ],
      'paired({other:**}, {path:**})',
    ),
  );
  expect(normalizeExpression(fixed)).toBe(fixed);
  expect(() => parse(raw)).toThrow('Incompatible capture');
  const facts = [
    ['marked', 'lib/a.ts'],
    ['linked', 'lib/a.ts', 'other/x.ts'],
    ['visible', 'other/x.ts'],
  ];
  const rule = parse(fixed);
  expect(evaluate([rule], facts, false).violations).toHaveLength(1);
  expect(
    evaluate([rule], [...facts, ['paired', 'other/x.ts', 'lib/a.ts']], false)
      .violations,
  ).toEqual([]);
});

it('preserves JSON strings, escapes, unrelated bindings and all exception values', () => {
  const literal = JSON.stringify('a, "{item}", tree/{x:**}, {key:**}, {other}');
  const guards = [{ item: [literal, 'generated/**'] }];
  const raw = expression(
    [
      'pair({item:**}, {item})',
      'data(' + literal + ', {key})',
      'ref("{item}")',
    ],
    'value({key}, {item})',
    guards,
  );
  const fixed = normalizeExpression(raw);
  expect(fixed).toEqual(
    expression(
      [
        'pair({item:**}, {item:**})',
        'data(' + literal + ', {key})',
        'ref("{item}")',
      ],
      'value({key}, {item:**})',
      guards,
    ),
  );
  expect(fixed.unless).toBe(guards);
  expect(parse(fixed).guards).toHaveLength(1);
});

it('closes a missing brace only for an exact previously bound whole argument', () => {
  const raw = expression(
    ['load({name:**})', 'flag({name:**, x)'],
    'saved({name:**)',
  );
  const fixed = normalizeExpression(raw);
  expect(fixed).toEqual(
    expression(['load({name:**})', 'flag({name:**}, x)'], 'saved({name:**})'),
  );
  expect(() => parse(fixed)).not.toThrow();
});

it('keeps the nonempty descendant requirement and does not match a file at the prefix itself', () => {
  const raw = expression(['file(**/artifacts/{leaf:**})']);
  const fixed = normalizeExpression(raw);
  expect(fixed).toEqual(expression(['file(**/artifacts/{leaf}/**)']));
  const files = [
    'artifacts',
    'app/artifacts',
    'src/a',
    'artifacts/main',
    'app/artifacts/a/sub',
  ];
  const violations = evaluate(
    [parse(fixed)],
    files.map((name) => ['file', name]),
    false,
  ).violations;
  expect(violations).toHaveLength(2);
  expect(
    normalizeExpression(
      expression(['edge(src/**/assets/{child:**}, dst/{other:**})']),
    ),
  ).toEqual(expression(['edge(src/**/assets/{child}/**, dst/{other}/**)']));
});

it('leaves valid source alone including possibilities, quoted apparent captures and repeated segment names', () => {
  for (const raw of [
    expression([], 'required(value)'),
    expression(['file({name})'], 'same({name})'),
    expression(['link({root:**}, {root:**})'], 'seen({root:**})'),
    expression(['file("x/{literal:**}")', 'another({literal})']),
    expression(['path(base/{x}/{x})', 'name({x})', 'other({y:**})']),
    expression(['edge+({a:**}, {b:**})'], 'reaches({a:**}, {b:**})'),
  ]) {
    expect(normalizeExpression(raw)).toBe(raw);
  }
});

it('keeps the parser rejection for ambiguous modes, unsupported logic, reused tails and unsafe heads', () => {
  for (const raw of [
    expression(['pair({x}, {x:**})'], 'seen({x})'),
    expression(['file(base/{x})', 'entry({x:**})'], 'seen({x})'),
    expression(['file({x:**})'], 'file(base/{x})'),
    expression(['file({x:**})'], 'file({new:**})'),
    expression(['file({x:**})'], 'file({new:**)'),
    expression(['file({x:**)', 'link({x:**})']),
    expression(['file({x:**})', 'link({x}, {new:**})'], 'sink({missing})'),
    expression(['file({x:**})', 'same({x})'], 'never other({x})'),
    expression(['file(base/{leaf:**})', 'other({leaf})']),
    expression(['file(base/{leaf:**})'], 'other({leaf:**})'),
    expression(['file(base/{leaf:**})'], 'never', [{ leaf: ['drafts'] }]),
    expression(['file({root}/base/{leaf:**})']),
    expression(['file(base/{leaf:**})', 'entry({x})'], 'never', [
      { x: ['{leaf}'] },
    ]),
    expression(['file(base/**/{leaf:**})']),
    expression(['file(../base/{leaf:**})']),
    expression(['file(./{leaf:**})']),
    expression(['file(base/{leaf:**}/tail)']),
    expression(['file({root:**})'], 'file(base/{leaf:**})'),
    expression(['file({root:**})', 'other({root})'], 'never', [
      { root: ['{new}'] },
    ]),
  ]) {
    expect(normalizeExpression(raw)).toBe(raw);
    expect(() => parse(raw)).toThrow();
  }
});

it('moves a forbidden bound atom into the body and preserves its guard', () => {
  const raw = expression(['unit({u})'], 'never tagged({u}, retired)', [
    { u: ['old'] },
  ]);
  const fixed = normalizeExpression(raw);
  expect(fixed).toEqual(
    expression(['unit({u})', 'tagged({u}, retired)'], 'never', raw.unless),
  );
  const rule = parse(fixed);
  const facts = [
    ['unit', 'old'],
    ['tagged', 'old', 'retired'],
    ['unit', 'new'],
  ];
  expect(evaluate([rule], facts, false).violations).toEqual([]);
  expect(
    evaluate([rule], [...facts, ['tagged', 'new', 'retired']], false)
      .violations,
  ).toHaveLength(1);
  for (const then of [
    'never file({new})',
    'never file(**)',
    'never reaches+(a, b)',
    'never not file(ok)',
  ]) {
    const bad = expression(['unit({u})'], then);
    expect(normalizeExpression(bad)).toBe(bad);
  }
});

it('only escapes an exact inline code path with literal bracket segments', () => {
  const path = 'pages/[section]/[...parts]/view.ts';
  const raw = expression(['file(index.ts)'], 'file(' + path + ')');
  const fixed = normalizeExpression(raw, 'Keep `' + path + '`.');
  expect(fixed.then).toBe('file("' + path + '")');
  expect(
    evaluate(
      [parse(fixed)],
      [
        ['file', 'index.ts'],
        ['file', path],
      ],
      false,
    ).violations,
  ).toEqual([]);
  expect(normalizeExpression(raw, 'Similar path')).toBe(raw);
  for (const badPath of [
    'x/[a-z]/view.ts',
    '../[name]/x',
    'pages/**/[id]',
    'pages/{s}/[id]',
  ]) {
    const bad = expression(['file(index.ts)'], 'file(' + badPath + ')');
    expect(normalizeExpression(bad, '`' + badPath + '`')).toBe(bad);
  }
});
