import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { delimiter, isAbsolute, relative, resolve } from 'node:path';

import picomatch from 'picomatch';

import { Problem, pathName } from '../rule/index';

import type { Fact } from '#rule/types';

export const maxOutput = 134_217_728;
export type Add = (fact: Fact, path?: string, line?: number | null) => void;
// Use the system Git selected by the caller, without a shell or a repository-supplied binary name.
const gitBinary = (): string => {
  const name = 'git';
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (isAbsolute(dir) && existsSync(resolve(dir, name))) {
      return resolve(dir, name);
    }
  }
  throw new Problem('unreadable-source', 'Git was not found on PATH');
};
/**
 * Read local Git data with prompting and lazy downloads disabled.
 * @param root Absolute Git working directory
 * @param args Arguments after the program name
 * @returns Decoded command output
 */
export function git(root: string, ...args: string[]): string {
  const bytes = execFileSync(gitBinary(), args, {
    cwd: root,
    stdio: 'pipe',
    maxBuffer: maxOutput,
    env: {
      ...process.env,
      OPENAI_API_KEY: undefined,
      GIT_NO_LAZY_FETCH: '1',
      GIT_TERMINAL_PROMPT: '0',
    },
  });

  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
/**
 * Resolve links and check containment in the working directory.
 * @param root Absolute Git working directory
 * @param path Repository-relative filename
 * @returns Canonical repository-relative filename
 */
export function inside(root: string, path: string): string {
  const local = relative(root, realpathSync(resolve(root, path)));

  return pathName(local);
}
/**
 * Read a repository file using strict UTF-8 decoding.
 * @param root Absolute Git working directory
 * @param path Repository-relative filename
 * @returns Source text
 */
export function read(root: string, path: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      readFileSync(resolve(root, inside(root, path))),
    );
  } catch (error) {
    throw new Problem('unreadable-source', String(error), { path, line: null });
  }
}
/**
 * Combine inclusion patterns and subtract exclusions.
 * @param patterns Positive and negative path globs
 * @returns Predicate for repository paths
 */
export function filter(patterns: string[]) {
  const options = { dot: true, nonegate: true };
  const include = picomatch(
    patterns.filter((p) => !p.startsWith('!')),
    options,
  );
  const exclude = picomatch(
    patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1)),
    options,
  );

  return (path: string) => include(path) && !exclude(path);
}
/**
 * Enumerate the index after rejecting unresolved conflicts.
 * @param root Absolute Git working directory
 * @param add Receives each observation and its location
 * @returns Sorted tracked paths
 */
export function tracked(root: string, add: Add): string[] {
  if (git(root, 'ls-files', '-u', '-z')) {
    throw new Problem(
      'unreadable-source',
      'Resolve the Git index conflicts first',
    );
  }
  const paths = git(root, 'ls-files', '-z').split('\0').filter(Boolean).sort();
  for (const path of paths) {
    statSync(resolve(root, path));
    add(['file', path], path);
  }

  return paths;
}
