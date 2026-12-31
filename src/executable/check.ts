import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { lockPath, readDecisions } from '../document/generated';
import { exceptions } from '../document/known';
import { review } from '../document/revisions';
import { filter, git, read } from '../fact/files';
import { collect } from '../fact/index';
import { Problem } from '../rule/index';

import { settings } from './config';
import { assess } from './evaluate';

import { classify, comparison } from './history';

import type { Evidence, Report } from '#rule/types';

import type { Selection } from '../document/generated';
import type { Decision, Entry } from '../document/index';

import type { Comparison } from './history';

type Changes = NonNullable<Report['changes']>;

export interface Options {
  command: 'check' | 'facts' | 'list';
  base?: string;
  relation?: string;
}

const discover = (
  root: string,
  selection: Selection,
  requireLock: boolean,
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
    .filter(Boolean);
  const locked = existsSync(resolve(root, lockPath));
  if (!locked && (requireLock || files.includes(lockPath))) {
    throw new Problem(
      'invalid-document',
      'Missing ' + lockPath + '. Run code-align compile.',
    );
  }

  return readDecisions(
    files,
    (path) => {
      if (locked && !existsSync(resolve(root, path))) {
        throw new Problem(
          'invalid-document',
          'Missing decision source ' + path + '. Run code-align compile.',
        );
      }

      return read(root, path);
    },
    { ...selection, raw: locked ? read(root, lockPath) : undefined },
  );
};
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
const readKnown = (root: string): ReturnType<typeof exceptions> => {
  const knownPath = 'alignment.known.yaml';

  return existsSync(resolve(root, knownPath))
    ? exceptions(read(root, knownPath))
    : [];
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
): Promise<{ report: Report; facts: Evidence[]; entries: Entry[] }> {
  const { config, catalog, builtins } = settings(root);
  const selection = {
    select: filter(config.decisions),
    catalog: builtins,
    vocabulary: config.vocabulary,
  };
  const diff = options.base ? comparison(root, options.base, selection) : null;
  const docs = discover(root, selection, diff?.locked ?? false);
  const whole = config.replacement === 'whole';
  const decisions = review(docs, whole, diff);
  if (diff?.paths.includes('alignment.config.ts')) {
    decisions.warnings.push({
      code: 'settings-changed',
      message: 'Review changes to vocabulary, source scope and policy.',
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
  const evidence =
    options.command === 'list' ? null : await collect(root, config.sources);
  const result = assess(docs, decisions, {
    known: readKnown(root),
    catalog,
    facts: options.command === 'check' ? evidence!.facts : null,
  });
  const report: Report = {
    schemaVersion: 2,
    command: 'check',
    base: diff?.base ?? null,
    replacement: config.replacement,
    ...result,
    unseen: evidence?.unseen ?? [],
    changes: null,
  };
  if (diff) {
    report.changes = scope(docs, diff);
    await classify(report, report.changes, { root, diff, config });
  }

  return {
    report,
    entries: decisions.entries,
    facts:
      evidence?.facts.filter(
        (e) => !options.relation || e.fact[0] === options.relation,
      ) ?? [],
  };
}

/**
 * Export the current formal rules and optional evidence as a Lean program.
 * @param root Absolute Git working directory
 * @param withFacts Collect facts using the configured local sources
 * @returns A standalone evaluation of the rules still in force
 */
export async function exportLean(
  root: string,
  withFacts: boolean,
): Promise<string> {
  const { entries, report, facts } = await inspect(root, {
    command: withFacts ? 'check' : 'list',
  });
  const active = new Set(
    report.rules
      .filter((r) => r.state === 'active')
      .map((r) => JSON.stringify(r.key)),
  );
  const enabled = entries.filter((e) => active.has(JSON.stringify(e.key)));
  if (enabled.every((e) => !e.rule)) {
    throw new Problem(
      'no-rules',
      'No enforceable rules to export. Run code-align list.',
    );
  }
  const invalid = report.findings.find((f) => 'record' in f);
  if (invalid && 'record' in invalid) {
    throw new Problem(invalid.code, invalid.message, invalid.at);
  }
  const { leanProgram } = await import('../report/lean');
  const preamble = [
    withFacts
      ? '-- Includes observed facts.'
      : '-- Decisions only. No code facts were collected.',
    '-- Suspended rules omitted: ' + report.suspended.length,
    '-- Computed imports unseen: ' + report.unseen.length,
  ];

  return [
    ...preamble,
    leanProgram(
      enabled,
      facts.map((e) => e.fact),
    ),
  ].join('\n');
}
