// Fast browser-independent tests. Set LEAN_BIN to the Lean 4.37.1 executable
// to additionally check the actual downloaded programs against the kernel.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { convert } from '../src/proof/convert.mjs';

const requirement = 'Every package with an entry point must have a guide.';
const possible = 'A package named search must be allowed to have an entry point.';
const ban = 'No package may have a guide.';
const boundary = 'Files in src/cli must not import from src/adapters.';
const entry = ['file', 'packages/search/index.ts'];
const guide = ['file', 'docs/search/index.md'];
const edge = ['imports', 'src/cli/run.ts', 'src/adapters/http.ts'];
const policy = [requirement, possible];

function check(sentences, facts, conflicts, broken) {
  const result = convert(sentences, facts);
  assert.ifError(result.error);
  assert.deepEqual(result.unsupported, []);
  assert.equal(result.conflict, conflicts.length > 0);
  assert.equal(result.broken, broken.length > 0);
  const theorem = result.conflict ? 'no_valid_world' : 'valid_world';
  assert.ok(result.program.includes('theorem ' + theorem + ' :'));
  assert.ok(result.program.includes(result.snippet));
  assert.doesNotMatch(result.program, /\b(sorry|admit|axiom)\b/);
  if (process.env.LEAN_BIN) {
    const output = execFileSync(process.env.LEAN_BIN, ['--stdin'], {
      encoding: 'utf8',
      input: result.program,
      timeout: 30000,
    });
    for (const name of ['consistent_iff', theorem]) {
      assert.ok(output.includes("'" + name + "' does not depend on any axioms"), output);
    }
    assert.ok(
      output.includes('("Contradicting rules", ' + JSON.stringify(conflicts) + ')'),
      output,
    );
    assert.ok(output.includes('("Broken rules", ' + JSON.stringify(broken) + ')'), output);
  }
  return result;
}

// The same decision conflict survives every change to the checkout.
const conflict = check([...policy, ban], [], [2], []);
assert.deepEqual(conflict.required, [entry]);
assert.deepEqual(conflict.forced, [entry, guide]);
assert.deepEqual(conflict.conflicts[0].fact, guide);
assert.match(conflict.snippet, /⟨\[entry\], some guide⟩/);
assert.match(conflict.snippet, /⟨\[guide\], none⟩/);
check([...policy, ban], [entry, guide], [2], [2]);
const missing = check(policy, [entry], [], [1]);
assert.deepEqual(missing.issues[0].missing, guide);
assert.deepEqual(missing.observed, [entry]);
check(policy, [entry, guide], [], []);
check([boundary], [edge], [], [1]);
assert.equal(convert([boundary], [['imports', 'src/cli.ts', edge[2]]]).broken, false);

// No seeds means no contradiction. Repeated names must agree in one match.
assert.equal(convert([requirement, ban], [entry, guide]).conflict, false);
const repeated = ['Files matching lib/{name}/**/{name} are forbidden.'];
assert.equal(convert(repeated, [['file', 'lib/a/b/a']]).broken, true);
assert.equal(convert(repeated, [['file', 'lib/a/b']]).broken, false);

// Exercise arbitrary user paths and ensure a positive cycle terminates.
const cycle = [
  'Every file matching a/{id} requires b/{id}.',
  'Every file matching b/{id} requires a/{id}.',
  'The file a/custom must be allowed.',
];
assert.deepEqual(convert(cycle).forced, [
  ['file', 'a/custom'],
  ['file', 'b/custom'],
]);
for (const text of [
  'Keep it simple.',
  'No package may have a constructor.',
  'Every file matching a/{id} requires b/{other}.',
  'Every file matching a/{id} requires b/**.',
  'The file ../path must be allowed.',
  'The file x) must be allowed.\n#eval "unexpected"',
]) {
  const result = convert([text]);
  assert.deepEqual(result.unsupported, [text]);
  assert.equal(result.program, '');
}
assert.equal(convert(policy, [['file', 'x\n#eval "unexpected"']]).program, '');
assert.equal(convert(policy, [['imports', 'missing-target']]).program, '');
console.log('Verified the decision playground' + (process.env.LEAN_BIN ? ' and Lean exports' : ''));
