import {
  lstatSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';

import { lockPath, parseLock, replay, sourceHash } from '../document/generated';
import { readDocument } from '../document/index';
import { review } from '../document/revisions';
import { filter, git, inside, read } from '../fact/files';
import { Problem } from '../rule/index';

import { settings } from './config';

import type { Config } from '#rule/types';

import type { Generated } from '../document/generated';

interface Input {
  previous?: Generated;
  id: string;
  source: string;
}
interface Output {
  sent?: number;
  segments?: Generated['segments'];
  id: string;
  checks: unknown[];
  review: string[];
}
export type Generate = (
  model: string,
  inputs: Input[],
  catalog: Map<string, number>,
) => Promise<Output[]>;

const snapshot = (root: string): string | undefined => {
  const stat = lstatSync(resolve(root, lockPath), { throwIfNoEntry: false });
  if (!stat) {
    if (git(root, 'ls-files', '--cached', '--', lockPath)) {
      throw new Problem(
        'invalid-document',
        'Restore the tracked ' + lockPath + ' before compiling.',
      );
    }

    return undefined;
  }
  if (!stat.isFile()) {
    throw new Problem('invalid-document', 'Expected a regular ' + lockPath);
  }

  return read(root, lockPath);
};

const replace = (
  root: string,
  prior: string | undefined,
  next: string,
): void => {
  const dir = mkdtempSync(resolve(root, '.code-align-'));
  try {
    const staged = resolve(dir, lockPath);
    writeFileSync(staged, next, { flag: 'wx', mode: 0o600 });
    if (snapshot(root) !== prior) {
      throw new Problem(
        'invalid-document',
        lockPath + ' changed during compilation',
      );
    }
    renameSync(staged, resolve(root, lockPath));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// The model receives only the original text and opaque IDs. Reject broad
// selectors and aliases before sending any document.
const sources = (root: string, config: Config): Map<string, string> => {
  const selected = filter(config.decisions);
  const paths = git(
    root,
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
  )
    .split('\0')
    .filter((p) => p && p !== lockPath && selected(p));
  const documents = new Map<string, string>();
  for (const path of paths.sort()) {
    if (
      !/\.(md|markdown|mdx)$/i.test(path) ||
      inside(root, path) !== path ||
      !lstatSync(resolve(root, path)).isFile()
    ) {
      throw new Problem(
        'invalid-config',
        'Select only regular Markdown decisions: ' + path,
      );
    }
    documents.set(path, read(root, path));
  }

  return documents;
};

interface Plan {
  records: Generated[];
  pending: Map<string, Input>;
}
const plan = (
  texts: Map<string, string>,
  previous: Generated[],
  options: { model: string; config: Config },
): Plan => {
  const { model, config } = options;
  const docs = [...texts].map(([path, text]) =>
    readDocument(path, text, config.vocabulary),
  );
  const active = docs.filter((d) => d.active);
  // Replay needs a binding even for a document retired by another decision.
  review(docs, config.replacement === 'whole', null);
  const cached = new Map(previous.map((row) => [row.hash, row]));
  const byPath = new Map(
    previous.filter((row) => row.segments).map((row) => [row.path, row]),
  );
  const pending = new Map<string, Input>();
  const records = active.map((doc): Generated => {
    const { path } = doc;
    const source = texts.get(path)!;
    const hash = sourceHash(source);
    const prior = cached.get(hash);
    if (prior) {
      return { ...prior, path };
    }
    if (
      doc.active &&
      !doc.explicit &&
      (doc.unchecked.length > 0 ||
        (doc.entries.length === 0 && source.trim().length > 0)) &&
      !pending.has(hash)
    ) {
      pending.set(hash, {
        source,
        id: String(pending.size),
        ...(byPath.has(path) && { previous: byPath.get(path) }),
      });
    }

    return { path, hash, model, effort: 'high', checks: [], review: [] };
  });

  return { records, pending };
};

const merge = ({ records, pending }: Plan, responses: Output[]): void => {
  const answers = new Map(responses.map((row) => [row.id, row]));
  if (
    responses.length !== pending.size ||
    [...pending.values()].some((item) => !answers.has(item.id))
  ) {
    throw new Problem(
      'invalid-document',
      'Expected one generated result per decision',
    );
  }
  for (const record of records) {
    const input = pending.get(record.hash);
    if (!input) {
      continue;
    }
    const output = answers.get(input.id)!;
    record.checks = output.checks;
    record.review = output.review;
    record.segments = output.segments;
  }
};

const validate = (
  next: string,
  texts: Map<string, string>,
  context: ReturnType<typeof settings>,
): void => {
  const { config, catalog } = context;
  for (const record of parseLock(next).documents) {
    const doc = replay(record.path, texts.get(record.path)!, {
      vocabulary: config.vocabulary,
      generated: record,
      catalog: context.builtins,
    });
    for (const entry of doc.entries) {
      for (const [relation, arity] of entry.relations) {
        if (catalog.get(relation) !== arity) {
          throw new Problem(
            'unknown-relation',
            'No source declares ' + relation + '/' + arity + '.',
            { ...entry.at, rule: entry.key },
          );
        }
      }
    }
  }
};

/**
 * Refresh only changed decisions and atomically publish the validated snapshot.
 * @param root Absolute Git working directory
 * @param model Requested model for new inputs, otherwise the recorded model
 * @param generate Provider for fresh translations
 * @returns Number of new inputs and destination of the reviewed data
 */
export async function compile(
  root: string,
  model: string | undefined,
  generate: Generate,
): Promise<string> {
  const prior = snapshot(root);
  const previous = prior === undefined ? [] : parseLock(prior).documents;
  const selected = model ?? previous[0]?.model;
  if (!selected || !/^gpt-[a-z0-9][a-z0-9.-]*$/.test(selected)) {
    throw new Problem(
      'invalid-config',
      'Specify a valid OpenAI model with --model',
    );
  }
  const context = settings(root);
  const { config, catalog } = context;
  const texts = sources(root, config);
  const batch = plan(texts, previous, { model: selected, config });
  const count = batch.pending.size;
  let sent = 0;
  if (count) {
    const outputs = await generate(
      selected,
      [...batch.pending.values()],
      catalog,
    );
    merge(batch, outputs);
    sent = outputs.reduce((sum, doc) => sum + (doc.sent ?? 1), 0);
  }

  const next =
    JSON.stringify({ version: 1, documents: batch.records }, null, 2) + '\n';
  validate(next, texts, context);
  if (next !== prior) {
    if (
      count &&
      JSON.stringify([...sources(root, config)]) !== JSON.stringify([...texts])
    ) {
      throw new Problem(
        'invalid-document',
        'Decision files changed during compilation',
      );
    }
    replace(root, prior, next);
  }

  return (
    lockPath +
    ' · active documents ' +
    batch.records.length +
    ' · new model inputs ' +
    sent
  );
}
