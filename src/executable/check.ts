import { existsSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { readDocument } from '../document/index';
import { exceptions } from '../document/known';
import { review } from '../document/revisions';
import { filter, git, read } from '../fact/files';
import { collect } from '../fact/index';
import { Problem } from '../rule/index';

import { settings } from './config';
import { assess } from './evaluate';

import type { Evidence, Finding, Report } from '#rule/types';

import type { Config } from '../index';

type Decision = ReturnType<typeof readDocument>;
interface Comparison {
  base: string;
  paths: string[];
  renames: Map<string, string>;
  docs: Decision[];
}
export interface Options {
  command: 'check' | 'facts' | 'list';
  base?: string;
  relation?: string;
}

/**
 * Resolve a local revision and read its decision blobs.
 * @param root Absolute Git working directory
 * @param revision Local Git revision supplied by the caller
 * @param select Predicate selecting decision paths
 * @returns Commit, changed paths, renames and previous documents
 */
function comparison(
  root: string,
  revision: string,
  select: (path: string) => boolean,
): Comparison {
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
        readDocument(path, git(root, 'show', base + ':' + path)),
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
 * @returns Stable comparison key
 */
function identity(f: Finding): string {
  if ('match' in f) {
    return JSON.stringify(f.match);
  }

  return 'proof' in f
    ? JSON.stringify(f.proof)
    : JSON.stringify([f.code, f.rule, f.message, f.at?.path]);
}

const discover = (
  root: string,
  select: (path: string) => boolean,
): Decision[] => {
  const files = git(
    root,
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
  )
    .split('\0')
    .filter(Boolean)
    .filter(select);
  const docs = [...new Set(files)]
    .sort()
    .map((path) => readDocument(path, read(root, path)));

  return docs;
};
type Changes = NonNullable<Report['changes']>;
const scope = (docs: Decision[], diff: Comparison): Changes => {
  const { paths } = diff;
  const affected = docs.filter(
    (d) =>
      d.active &&
      (paths.includes(d.path) ||
        d.scope.length === 0 ||
        paths.some(filter(d.scope))),
  );
  const changes: NonNullable<Report['changes']> = {
    paths,
    affected: affected.flatMap((d) =>
      d.entries.filter((e) => !e.replaced).map((e) => e.key),
    ),
    manual: affected.flatMap((d) =>
      d.unchecked.map((sentence) => ({ path: d.path, sentence })),
    ),
    introduced: [],
    existing: [],
    unclassified: [],
  };

  return changes;
};
const classify = async (
  report: Report,
  changes: Changes,
  context: {
    root: string;
    diff: Comparison;
    config: Config;
    catalog: Map<string, number>;
  },
): Promise<void> => {
  const { root, diff, config, catalog } = context;
  const whole = config.replacement === 'whole';
  const previous = review(diff.docs, whole, null);
  const needsFacts = report.findings.some((f) => 'match' in f);
  const custom = new Set(Object.keys(config.sources.command?.relations ?? {}));
  const baseline =
    needsFacts &&
    previous.entries.some(
      (e) => e.rule && [...e.relations.keys()].every((k) => !custom.has(k)),
    )
      ? await baseFacts(root, diff.base, config.sources)
      : null;
  const past = assess(diff.docs, previous, {
    known: [],
    catalog,
    facts: baseline,
  });
  const ids = new Set(past.findings.map(identity));
  for (const [i, f] of report.findings.entries()) {
    if (
      ('match' in f &&
        report.rules
          .find((r) => JSON.stringify(r.key) === JSON.stringify(f.match.rule))!
          .relations.some((r) => custom.has(r))) ||
      f.code === 'unused-exception'
    ) {
      changes.unclassified.push(i);
    } else if (ids.has(identity(f))) {
      changes.existing.push(i);
    } else {
      changes.introduced.push(i);
    }
  }
};
/**
 * Collect repository evidence and evaluate the selected command.
 * @param root Absolute Git working directory
 * @param options Inputs for the selected operation
 * @returns Report and any observations requested for display
 */
export async function inspect(
  root: string,
  options: Options,
): Promise<{ report: Report; facts: Evidence[] }> {
  const { config, catalog } = settings(root);
  const select = filter(config.decisions);
  const docs = discover(root, select);
  const diff = options.base ? comparison(root, options.base, select) : null;
  const whole = config.replacement === 'whole';
  const decisions = review(docs, whole, diff);
  if (diff?.paths.includes('alignment.config.ts')) {
    decisions.warnings.push({
      code: 'settings-changed',
      message: 'Review changes to source scope and policy.',
      rule: null,
      at: null,
    });
  }
  if (options.relation && !catalog.has(options.relation)) {
    throw new Problem(
      'unknown-relation',
      'Unknown relation ' + options.relation,
    );
  }
  const knownPath = 'alignment.known.yaml';
  const known = existsSync(resolve(root, knownPath))
    ? exceptions(read(root, knownPath))
    : [];
  const evidence =
    options.command === 'list' ? null : await collect(root, config.sources);
  const result = assess(docs, decisions, {
    known,
    catalog,
    facts: options.command === 'check' ? evidence!.facts : null,
  });
  const report: Report = {
    schemaVersion: 1,
    command: 'check',
    base: diff?.base ?? null,
    replacement: config.replacement,
    ...result,
    unseen: evidence?.unseen ?? [],
    changes: null,
  };
  if (diff) {
    report.changes = scope(docs, diff);
    await classify(report, report.changes, { root, diff, config, catalog });
  }

  return {
    report,
    facts:
      evidence?.facts.filter(
        (e) => !options.relation || e.fact[0] === options.relation,
      ) ?? [],
  };
}
