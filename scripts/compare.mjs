import { spawnSync } from 'node:child_process';
import { deepStrictEqual, strictEqual } from 'node:assert';
import { evaluate } from '../lib/engine/index.js';

let state = 731;
const pick = (xs) =>
  xs[(state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % xs.length];
const atom = (rel, ...args) => ({ rel, args });
const schema = (body, head = null, guards = []) => ({ body, head, guards });
const v = ['?x'],
  p = ['@p'],
  s = ['=src', '**', '?x', '**'];
const cycle = schema([atom('edge+', p, p)]);
function generate(i) {
  const root = 'root/' + i;
  const target = pick(['b', 'a', 'x/y', '', 'c.d', 'é']);
  const graph = [
    ['edge', root, target],
    ['edge', target, 'leaf'],
  ];
  const input = ['item', 'src/' + pick(['a', 'a/b', '/a', 'c.d', 'b/z/q'])];
  // Include equal and unequal bindings, empty whole values, a quoted
  // placeholder and both directions of a segment/whole comparison.
  const left = i % 2 ? '@left' : '?left';
  const right = Math.floor(i / 2) % 2 ? '@right' : '?right';
  const [a, b] = [
    ['a', 'a'],
    ['a', 'b'],
    ['a/b', 'a/b'],
    ['a/b', 'a'],
    ['a', 'a/b'],
    ['', ''],
    ['', 'b'],
    ['a', ''],
    ['{right}', 'b'],
    ['é', 'e\u0301'],
  ][Math.floor(i / 4) % 10];
  const rules = [
    cycle,
    schema([atom('pair', [left], [right])], atom('distinct', [left], [right]), [
      [[left, [[right], ['={right}']]]],
    ]),
    schema([atom('item', s)], atom('name', v), [[['?x', [['=z'], ['=q']]]]]),
    schema([atom('name', v), atom('flag', v)], atom('out', ['=dir', '?x'])),
    schema([atom('out', p)], atom('copy', p)),
    schema([atom('copy', p)], atom('out', p)),
    schema([atom('edge+', p, ['=leaf'])], atom('reaches', p)),
    schema(
      [atom('reaches', p), atom('edge', p, ['@q'])],
      atom('marked', ['@q']),
      [
        [
          ['@p', [['=root', '**']]],
          ['@q', [['=b']]],
        ],
      ],
    ),
    schema([atom('item', ['**', '?x', '?x'])], atom('repeat', v)),
    schema([atom('item', ['=literal/slash'])], atom('name', ['=literal'])),
    schema([atom('copy', ['=dir', '?x'])], null, [
      [['?x', [['=a'], ['=b'], ['=c.d']]]],
    ]),
  ];
  const shared = [
    input,
    ['pair', a, b],
    ['flag', pick(['a', 'b', 'c.d'])],
    ['item', pick(['a/a', 'b/a', 'literal/slash', 'src/a/b/b'])],
  ];
  const required = [...shared, ...graph];
  if (i % 4 === 0) required.push(['edge', 'leaf', root]);
  if (i % 4 === 1) required.push(['copy', 'dir/disallowed']);
  const observed =
    i % 5 === 0
      ? [
          ['item', 'a/a'],
          ['repeat', 'a'],
          ['flag', 'a'],
        ]
      : [
          ...shared,
          ...graph,
          ['edge', 'leaf', pick([root, 'other', 'leaf'])],
          ['name', pick(['a', 'b'])],
        ];
  // Rotate independent clauses and vary the graph and match shapes.
  const extra = pick(['item', 'flag', 'name']);
  const pattern = pick([
    ['**', '?x'],
    ['?x', '**'],
    ['?x', '?x'],
    ['=src', '?x'],
  ]);
  rules.push(schema([atom(extra, pattern)], atom('selected', v)));
  if (i % 7 === 0)
    required.push(['edge', 'other', target], ['edge', root, 'other']);
  if (i % 3 === 0) rules.reverse();
  const offset = pick([0, 2, 3, 5, 7]);
  rules.push(...rules.splice(0, offset));
  return { rules, required, observed };
}
const project = (hits) =>
  hits.map(({ index, facts, expected }) => [index, [facts, expected]]);
function run(input) {
  const a = evaluate(input.rules, input.required, true);
  const b = evaluate(input.rules, input.observed, false);
  return {
    forced: a.world,
    conflicts: project(a.violations),
    broken: project(b.violations),
    paths: a.paths,
    observedPaths: b.paths,
  };
}
const cases = Array.from({ length: 10000 }, (_, i) => generate(i));
const encoded = cases.map((c) => JSON.stringify(c));
strictEqual(new Set(encoded).size, 10000);
const child = spawnSync('lean/.lake/build/bin/compare', [], {
  input: encoded.join('\n') + '\n',
  encoding: 'utf8',
  maxBuffer: 128 * 1024 * 1024,
});
if (child.status !== 0) throw new Error(child.stderr || String(child.error));
const results = child.stdout.trim().split('\n');
strictEqual(results.length, cases.length);
const normalize = (r) =>
  Object.fromEntries(
    Object.entries(r).map(([k, rows]) => [
      k,
      rows.map((x) => JSON.stringify(x)).sort(),
    ]),
  );
let conflicts = 0;
let broken = 0;
for (const [i, item] of cases.entries()) {
  const actual = run(item);
  const expected = JSON.parse(results[i]);
  deepStrictEqual(
    normalize(actual),
    normalize(expected),
    'case ' + i + ' ' + encoded[i],
  );
  if (actual.conflicts.length) conflicts++;
  if (actual.broken.length) broken++;
}
if (Math.min(broken, cases.length - broken) < 1000)
  throw new Error('Missing checkout diversity');
if (Math.min(conflicts, cases.length - conflicts) < 4000)
  throw new Error('Unbalanced cases');
console.log(
  cases.length,
  'matched,',
  conflicts,
  'contradictions,',
  cases.length - conflicts,
  'consistent,',
  cases.length - broken,
  'clean checkouts',
);
