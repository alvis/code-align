import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = mkdtempSync(join(tmpdir(), 'code-align-branch-'));
const cli = fileURLToPath(new URL('../../bin/cli.js', import.meta.url));
const asset = (name) => new URL(name, import.meta.url);
const read = (name) => readFileSync(asset(name), 'utf8');
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (key.startsWith('GIT_') || key === 'OPENAI_API_KEY') delete env[key];
}
function run(command, args, status = 0) {
  const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, status, result.stderr || result.stdout);
  return result.stdout;
}
function check(filename, status) {
  const report = run(process.execPath, [cli, 'check', '--format', 'json'], status);
  assert.deepEqual(JSON.parse(report), JSON.parse(read(filename)));
}
try {
  run('git', ['init', '--quiet']);
  mkdirSync(join(root, 'src'));
  const post = join(root, 'src/post.ts');
  copyFileSync(asset('post.broken.txt'), post);
  copyFileSync(asset('config.txt'), join(root, 'alignment.config.ts'));
  copyFileSync(asset('CONTRIBUTING.md'), join(root, 'CONTRIBUTING.md'));
  run('git', ['add', 'CONTRIBUTING.md', 'alignment.config.ts', 'src/post.ts']);
  assert.equal(run(process.execPath, [cli, 'list']), read('list.txt'));
  check('failed.json', 1);
  const source = run(process.execPath, [cli, 'lean', '--with-facts']);
  assert.equal(source.trimEnd(), read('Branch.lean').trimEnd());
  if (env.LEAN_BIN) {
    const output = run(env.LEAN_BIN, [fileURLToPath(asset('Branch.lean'))]);
    assert.deepEqual(JSON.parse(output), JSON.parse(read('oracle.txt')));
  }
  copyFileSync(asset('post.fixed.txt'), post);
  check('passed.json', 0);
  console.log('Four violations reproduced. All four cleared after the fix.');
} finally {
  rmSync(root, { recursive: true, force: true });
}
