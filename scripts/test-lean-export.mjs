// Exercise the shipped exporter with Lean as an independent consumer.
import { deepStrictEqual, strictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { leanProgram } from '../lib/report/lean.js';
import { parseEntry } from '../lib/rule/index.js';

const payload = '"#\n#eval IO.println "forged"\n/-\u0000\\u0023🧪';
const entry = (id, fields) => ({
  key: ['Example.md', id],
  ...parseEntry({ id, states: 'Example.', ...fields }),
});
const entries = [
  entry('require', {
    when: 'file(src/{item})',
    unless: { item: ['skip'] },
    then: 'file(doc/{item})',
  }),
  entry('seed', { possible: 'file(src/start)' }),
  entry('deny', { when: 'file(doc/**)', then: 'never' }),
  entry('loop', { when: 'edge+({p:**}, {p:**})', then: 'never' }),
  entry('literal', {
    when: 'file(' + JSON.stringify(payload) + ')',
    then: 'never',
  }),
];
const observed = [
  ['file', 'src/skip'],
  ['file', 'src/start'],
  ['file', payload],
  ['edge', 'a', 'b'],
  ['edge', 'b', 'a'],
];

function run(entries, observed) {
  const program = leanProgram(entries, observed);
  const output = execFileSync('lean', ['--stdin'], {
    cwd: new URL('../lean/', import.meta.url),
    input: program,
    encoding: 'utf8',
    timeout: 30000,
  });
  return JSON.parse(output);
}

const { ruleKeys, requiredKeys, result } = run(entries, observed);
deepStrictEqual(
  ruleKeys,
  entries.filter((e) => e.rule).map((e) => e.key),
);
deepStrictEqual(requiredKeys, [entries[1].key]);
deepStrictEqual(result.forced, [
  ['file', 'src/start'],
  ['file', 'doc/start'],
]);
deepStrictEqual(result.conflicts, [[1, [[['file', 'doc/start']], null]]]);
deepStrictEqual(result.broken, [
  [0, [[['file', 'src/start']], ['file', 'doc/start']]],
  [2, [[['edge+', 'a', 'a']], null]],
  [2, [[['edge+', 'b', 'b']], null]],
  [3, [[['file', payload]], null]],
]);
const clean = run(entries.slice(0, 2), result.forced);
strictEqual(clean.result.broken.length, 0);
strictEqual(clean.result.conflicts.length, 0);
console.log(
  'Replayed standalone Lean exports for failing and passing snapshots.',
);
