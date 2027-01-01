// Compare the sample reports against a built checkout or an installed code-align.
// Only --write updates the committed JSON. All Git operations stay in scratch repos.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = process.env.CODE_ALIGN_BIN
  ? resolve(process.env.CODE_ALIGN_BIN)
  : fileURLToPath(new URL('../../bin/cli.js', import.meta.url));
const data = fileURLToPath(new URL('../src/data/', import.meta.url));
const write = process.argv[2] === '--write';
assert(process.argv.length === (write ? 3 : 2), 'Usage: node scripts/fixtures.mjs [--write]');
if (write) mkdirSync(data, { recursive: true });

function repository(run) {
  const cwd = mkdtempSync(join(tmpdir(), 'code-align-demo-'));
  // Isolate Git even when this runs from a hook. Dates and identities determine the base SHA.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  );
  env.GIT_CONFIG_GLOBAL = devNull;
  env.GIT_CONFIG_NOSYSTEM = '1';
  for (const role of ['AUTHOR', 'COMMITTER']) {
    env[`GIT_${role}_DATE`] = '2026-12-01T00:00:00Z';
    env[`GIT_${role}_NAME`] = 'Reviewer';
    env[`GIT_${role}_EMAIL`] = 'reviewer@example.org';
  }
  const git = (...args) => execFileSync('git', args, { cwd, env });
  const save = (path, text) => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    git('add', '--', path);
  };
  const base = (message, branch) => {
    git('commit', '-qm', message);
    git('checkout', '-qb', branch);
  };
  const report = (name, codes) => {
    const args = ['check', '--base', 'main', '--format', 'json'];
    const result = spawnSync(cli, args, { cwd, env, encoding: 'utf8' });
    if (result.error) throw result.error;
    assert.equal(result.status, codes.length ? 1 : 0, result.stderr || result.stdout);
    const actual = JSON.parse(result.stdout);
    assert.equal(actual.schemaVersion, 2);
    assert.equal(actual.exitCode, result.status);
    assert.deepEqual(
      actual.findings.map((f) => f.code),
      codes,
    );
    const file = join(data, name + '.json');
    if (write) writeFileSync(file, JSON.stringify(actual, null, 2) + '\n');
    else assert.deepEqual(actual, JSON.parse(readFileSync(file, 'utf8')), name + ' report changed');
    console.log(write ? 'Saved' : 'Verified', name, '· exit', result.status);
  };
  try {
    git('init', '-q', '-b', 'main', '--object-format=sha1');
    run({ git, save, base, report });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

repository(({ git, save, base, report }) => {
  const guide = 'docs/search/index.md';
  const policy = `# Publishing packages

Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
`;
  save(
    'alignment.config.ts',
    "export default {decisions: ['CONTRIBUTING.md'], replacement: 'whole', vocabulary: {package: {'entry point':'packages/{name}/index.ts', guide:'docs/{name}/index.md'}}, sources: {file: true}}\n",
  );
  save('CONTRIBUTING.md', policy);
  save('packages/search/index.ts', 'export const search = (query: string) => query.trim()\n');
  save(guide, '# Search\n');
  base('Publish search', 'update-guides');

  git('rm', guide);
  report('fail', ['missing-head']);
  save(guide, '# Search\n\nImport the search function from the package entry point.\n');
  report('pass', []);

  save('CONTRIBUTING.md', policy + 'No package may have a guide.\n');
  report('conflict', ['contradiction', 'forbidden']);
});

repository(({ save, base, report }) => {
  save(
    'alignment.config.ts',
    `export default {
  decisions: ['CONTRIBUTING.md'],
  replacement: 'whole',
  sources: { imports: { include: ['src/**/*.ts'] } }
}
`,
  );
  save(
    'CONTRIBUTING.md',
    `# Contributing

Files in src/cli must not import from src/adapters.
Keep messages easy to understand.
`,
  );
  save('src/adapters/http.ts', 'export const send = () => true\n');
  save('src/cli/run.ts', 'export const run = () => true\n');
  base('Separate CLI and adapters', 'connect-http');
  save(
    'src/cli/run.ts',
    "import { send } from '../adapters/http'\nexport const run = () => send()\n",
  );
  report('imports', ['forbidden']);
});
