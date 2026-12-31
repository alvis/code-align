import { mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { readDocument } from '../document/index';
import { review } from '../document/revisions';
import { git } from '../fact/files';
import { collect } from '../fact/index';
import { Problem } from '../rule/index';

import { assess } from './evaluate';

import type { Evidence, Finding, Report, Config } from '#rule/types';

type Decision = ReturnType<typeof readDocument>;
export interface Comparison {
  base: string;
  paths: string[];
  renames: Map<string, string>;
  docs: Decision[];
}
/**
 * Resolve a local revision and read its decision blobs.
 * @param root Absolute Git working directory
 * @param revision Local Git revision supplied by the caller
 * @param options Decision selectors and vocabulary used for both revisions
 * @param options.select Predicate matching a decision path
 * @param options.vocabulary Current path templates applied on both sides
 * @returns Commit, changed paths, renames and previous documents
 */
export function comparison(
  root: string,
  revision: string,
  options: {
    select: (path: string) => boolean;
    vocabulary?: Config['vocabulary'];
  },
): Comparison {
  const { select, vocabulary } = options;
  try {
    const base = git(
      root,
      'rev-parse',
      '--verify',
      '--end-of-options',
      revision + '^{commit}',
    ).trim();
    const paths = new Set<string>();
    const renames = new Map<string, string>();
    const diff = git(
      root,
      'diff',
      '--no-ext-diff',
      '--name-status',
      '-z',
      '--find-renames',
      base,
      '--',
    ).split('\0');
    for (let i = 0; i < diff.length - 1;) {
      const status = diff[i++]!;
      const path = diff[i++]!;
      paths.add(path);
      if (!status.startsWith('R')) {
        continue;
      }
      const next = diff[i++]!;
      renames.set(path, next);
      paths.add(next);
    }
    const files = git(root, 'ls-tree', '-r', '-z', '--name-only', base)
      .split('\0')
      .filter(Boolean)
      .filter(select);

    return {
      base,
      paths: [...paths].sort(),
      renames,
      docs: files.map((path) =>
        readDocument(path, git(root, 'show', base + ':' + path), vocabulary),
      ),
    };
  } catch (error) {
    if (error instanceof Problem) {
      throw error;
    }
    throw new Problem('invalid-base', String(error));
  }
}

// This private checkout never runs settings or commands from the base revision.
/**
 * Read built-in facts in a temporary checkout without running base commands.
 * @param root Absolute Git working directory
 * @param base Resolved base commit
 * @param sources Enabled sources and their scopes
 * @returns Prior observations
 */
async function baseFacts(
  root: string,
  base: string,
  sources: Config['sources'],
): Promise<Evidence[]> {
  const temp = realpathSync(mkdtempSync(resolve(tmpdir(), 'code-align-')));
  try {
    git(
      root,
      'clone',
      '--quiet',
      '--local',
      '--shared',
      '--no-checkout',
      '--',
      root,
      temp,
    );
    git(
      temp,
      '-c',
      'core.hooksPath=/dev/null',
      'checkout',
      '--quiet',
      '--detach',
      base,
    );

    return (await collect(temp, { ...sources, command: undefined })).facts;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/**
 * Compare grounded findings independently of line shifts.
 * @param f Finding to compare
 * @param renames Document moves detected by Git
 * @returns Stable comparison key
 */
function identity(f: Finding, renames = new Map<string, string>()): string {
  if ('match' in f) {
    const [path, id] = f.match.rule;

    return JSON.stringify({
      ...f.match,
      rule: [renames.get(path) ?? path, id],
    });
  }

  return 'proof' in f
    ? JSON.stringify(f.proof)
    : JSON.stringify([f.code, f.rule, f.message, f.at?.path]);
}

type Changes = NonNullable<Report['changes']>;
export const classify = async (
  report: Report,
  changes: Changes,
  context: {
    root: string;
    diff: Comparison;
    config: Config;
  },
): Promise<void> => {
  const { root, diff, config } = context;
  const whole = config.replacement === 'whole';
  const previous = review(diff.docs, whole, null);

  const catalog = new Map(previous.entries.flatMap((e) => [...e.relations]));
  const custom = new Set(Object.keys(config.sources.command?.relations ?? {}));
  const requested = new Set(
    report.findings.flatMap((f) =>
      'match' in f ? JSON.stringify(f.match.rule) : [],
    ),
  );
  const relations = new Set(
    previous.entries
      .filter((entry) => {
        const [path, id] = entry.key;

        return requested.has(
          JSON.stringify([diff.renames.get(path) ?? path, id]),
        );
      })
      .flatMap((entry) => [...entry.relations.keys()]),
  );
  const sources = Object.fromEntries(
    Object.entries(config.sources).filter(([key]) => relations.has(key)),
  );
  const baseline =
    Object.keys(sources).length > 0
      ? await baseFacts(root, diff.base, sources)
      : [];
  const past = assess(diff.docs, previous, {
    known: [],
    catalog,
    facts: baseline,
  });
  const ids = new Set(past.findings.map((f) => identity(f, diff.renames)));
  for (const [i, f] of report.findings.entries()) {
    if (
      ('match' in f &&
        report.rules
          .find((r) => JSON.stringify(r.key) === JSON.stringify(f.match.rule))!
          .relations.some((r) => custom.has(r))) ||
      f.code === 'unused-exception' ||
      // The baseline never applies the checkout's exceptions.
      (f.code === 'no-rules' && report.suspended.length > 0)
    ) {
      changes.unclassified.push(i);
    } else if (ids.has(identity(f))) {
      changes.existing.push(i);
    } else {
      changes.introduced.push(i);
    }
  }
};
