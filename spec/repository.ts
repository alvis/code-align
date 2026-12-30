import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';

import { afterEach } from 'vitest';

import { git } from '#fact/files';

const clean: string[] = [];
afterEach(() => {
  for (const path of clean.splice(0)) {
    rmSync(path, { force: true, recursive: true });
  }
});
export function repository() {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'decision-test-')));
  clean.push(root);
  const run = (...args: string[]) => git(root, ...args);
  run('init', '--quiet');
  const write = (path: string, contents: unknown) => {
    const filename = resolve(root, path);
    mkdirSync(dirname(filename), { recursive: true });
    writeFileSync(
      filename,
      typeof contents === 'string' ? contents : JSON.stringify(contents),
    );
  };
  const commit = () => {
    run('add', '.');
    run(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.org',
      'commit',
      '-qm',
      'fixture',
    );
  };

  return { root, run, write, commit };
}
