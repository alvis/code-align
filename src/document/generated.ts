import { createHash } from 'node:crypto';

import { data } from '../rule/data';
import {
  list,
  object,
  parseEntry,
  pathName,
  Problem,
  string,
} from '../rule/index';

import { readDocument, readEntries } from './index';
import { meaning } from './meaning';
import { obligations } from './obligations';
import { packageObligations } from './packages';
import { structural } from './structural';

import type { Config } from '#rule/types';

import type { Decision } from './index';

export const lockPath = 'alignment.generated.json';

export interface Segment {
  length: number;
  hash: string;
  model: string;
  checks: number;
  notes: number;
  repeats?: Array<{ id: string; states: string }>;
}

export interface Generated {
  segments?: Segment[];
  path: string;
  hash: string;
  model: string;
  effort: 'high';
  checks: unknown[];
  review: string[];
}

export interface Selection {
  select: (path: string) => boolean;
  catalog?: Map<string, number>;
  vocabulary?: Config['vocabulary'];
}

export const sourceHash = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

const invalid = (message: string): Problem =>
  new Problem('invalid-document', message + '. Run code-align compile.', {
    path: lockPath,
    line: null,
  });

const isCount = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

const segment = (value: unknown): Segment => {
  const keys = ['length', 'hash', 'model', 'checks', 'notes', 'repeats'];
  const row = object(value, keys);
  const hash = string(row.hash);
  if (
    !/^[a-f0-9]{64}$/.test(hash) ||
    !isCount(row.length) ||
    !isCount(row.checks) ||
    !isCount(row.notes) ||
    row.length === 0
  ) {
    throw invalid('Invalid segment metadata');
  }

  return {
    length: row.length,
    hash,
    model: string(row.model),
    checks: row.checks,
    notes: row.notes,
    ...('repeats' in row && {
      repeats: list(row.repeats).map((item) => {
        const ref = object(item, ['id', 'states']);

        return { id: string(ref.id), states: string(ref.states) };
      }),
    }),
  };
};

const record = (value: unknown): Generated => {
  const row = object(value, [
    'path',
    'hash',
    'model',
    'effort',
    'checks',
    'review',
    'segments',
  ]);
  const path = pathName(row.path);
  const hash = string(row.hash);
  if (!/^[a-f0-9]{64}$/.test(hash) || row.effort !== 'high') {
    throw new Error('Invalid source hash or reasoning effort for ' + path);
  }
  const checks = list(row.checks, true);
  const ids = new Set<string>();
  for (const check of checks) {
    const { id, rule } = parseEntry(check);
    if (rule) {
      list(object(check).when);
    }
    if (ids.has(id)) {
      throw new Error('Duplicate generated check in ' + path + ' #' + id);
    }
    ids.add(id);
  }

  const segments =
    'segments' in row ? list(row.segments).map(segment) : undefined;
  if (segments?.some((part) => part.repeats?.some(({ id }) => !ids.has(id)))) {
    throw new Error('Unknown repeated check in ' + path);
  }

  return {
    path,
    hash,
    model: string(row.model),
    effort: row.effort,
    checks,
    review: list(row.review, true).map(string),
    ...(segments && { segments }),
  };
};

/**
 * Validate a checked-in snapshot as data. Never evaluate generated source.
 * @param raw JSON contents of the snapshot
 * @returns Versioned decisions and their source bindings
 */
export function parseLock(raw: string): { version: 1; documents: Generated[] } {
  try {
    const lock = object(data(raw, true).value, ['version', 'documents']);
    if (lock.version !== 1) {
      throw new Error('Unsupported generated decision version');
    }
    const documents = list(lock.documents, true).map(record);
    if (new Set(documents.map((d) => d.path)).size !== documents.length) {
      throw new Error('Duplicate generated document path');
    }

    return { version: 1, documents };
  } catch (error) {
    throw invalid(String(error));
  }
}

const verifySegments = (text: string, generated: Generated): void => {
  if (!generated.segments) {
    return;
  }
  let offset = 0;
  let count = 0;
  let notes = 0;
  for (const part of generated.segments) {
    const passage = text.slice(offset, offset + part.length);
    const entries = generated.checks.slice(count, count + part.checks);
    if (
      sourceHash(passage) !== part.hash ||
      entries.some(
        (check) => !passage.includes(string(object(check).states)),
      ) ||
      part.repeats?.some(({ states }) => !passage.includes(states))
    ) {
      throw invalid('Invalid segment or quotation in ' + generated.path);
    }
    count += part.checks;
    offset += part.length;
    notes += part.notes;
  }
  if (
    offset !== text.length ||
    count !== generated.checks.length ||
    notes !== generated.review.length
  ) {
    throw invalid('Incomplete segment coverage in ' + generated.path);
  }
};

// Anchor generated spans to the unmodified source, including normative headings.
const locate = (text: string, states: string, path: string): number[] => {
  const lines: number[] = [];
  let start = 0;
  let line = 1;
  for (
    let index = text.indexOf(states);
    index >= 0;
    index = text.indexOf(states, index + states.length)
  ) {
    line += text.slice(start, index).split('\n').length - 1;
    lines.push(line);
    start = index;
  }
  if (lines.length === 0) {
    throw invalid('Generated quote missing from ' + path);
  }

  return lines;
};

// Source-aware local rules can be discovered even on a cached document.
// Preserve the original manual-review text for every partial translation.
const localDecision = (
  path: string,
  text: string,
  options: Omit<Selection, 'select'>,
): Decision => {
  const doc = readDocument(path, text, options.vocabulary);
  const { catalog } = options;
  if (
    doc.explicit ||
    !doc.active ||
    !catalog ||
    (!catalog.has('calls') && !catalog.has('configFile'))
  ) {
    return doc;
  }
  const rules = [
    ...obligations(text, catalog),
    ...structural(text, catalog),
    ...packageObligations(text, catalog),
  ];
  const idLength = 16;
  const checks = rules.map(({ states, ...fields }) => ({
    id: 'syntax-' + sourceHash(JSON.stringify(fields)).slice(0, idLength),
    states,
    ...fields,
  }));
  const extra = readEntries(path, {
    checks,
    unchecked: [],
    line: 0,
    locate: (key) => locate(text, checks[Number(key[1])]!.states, path)[0]!,
    lines: (quote) => locate(text, quote, path),
  });
  doc.entries.push(...extra);

  return doc;
};

/**
 * Restore checks for an active decision while preserving native checks and review text.
 * @param path Repository-relative document path
 * @param text Original document contents
 * @param options Rules and path templates for this revision
 * @param options.vocabulary Repository path templates
 * @param options.catalog Available built-in facts
 * @param options.generated Cached record for this document, if present
 * @returns Checks and source locations from the original document
 */
export function replay(
  path: string,
  text: string,
  options: {
    vocabulary?: Config['vocabulary'];
    generated: Generated | undefined;
    catalog?: Map<string, number>;
  },
): Decision {
  const { generated } = options;
  const doc = localDecision(path, text, options);
  if (!doc.active) {
    if (generated) {
      throw invalid('Inactive decision still in generated checks: ' + path);
    }

    return doc;
  }
  if (generated?.path !== path || generated.hash !== sourceHash(text)) {
    throw invalid('Missing or stale generated checks for ' + path);
  }
  verifySegments(text, generated);
  const { checks } = generated;
  if (doc.explicit && checks.length > 0) {
    throw invalid('Generated rules cannot override explicit checks in ' + path);
  }
  const quotes = new Map<string, number[]>();
  const locations = checks.map((item) => {
    const quote = string(object(item).states);
    const lines = locate(text, quote, path);
    quotes.set(quote, lines);

    return lines[0]!;
  });
  const entries = readEntries(path, {
    checks,
    line: 0,
    unchecked: [],
    locate: (keys) => locations[Number(keys[1])]!,
    lines: (quote) => quotes.get(quote)!,
  });
  const native = new Set(doc.entries.map(meaning));
  const ids = new Set(doc.entries.map((e) => e.id));
  for (const entry of entries) {
    if (ids.has(entry.id)) {
      throw invalid(
        'Generated check ID conflicts with ' + path + '#' + entry.id,
      );
    }
    if (native.size === 0 || !native.has(meaning(entry))) {
      doc.entries.push(entry);
    }
  }
  doc.unchecked = [...new Set([...doc.unchecked, ...generated.review])];

  return doc;
}

/**
 * Match one revision's active decisions to that same revision's snapshot.
 * @param files File names in this revision
 * @param read File reader for this revision
 * @param options Selection settings and optional snapshot JSON
 * @returns Documents ready for replacement and evidence checks
 */
export function readDecisions(
  files: string[],
  read: (path: string) => string,
  options: Selection & { raw: string | undefined },
): Decision[] {
  const { select, raw } = options;
  const paths = [...new Set(files)]
    .filter((path) => path !== lockPath && select(path))
    .sort();
  if (raw === undefined) {
    return paths.map((path) => localDecision(path, read(path), options));
  }
  const byPath = new Map(parseLock(raw).documents.map((d) => [d.path, d]));
  const docs = paths.map((path) => {
    const cached = byPath.get(path);
    byPath.delete(path);

    return replay(path, read(path), { ...options, generated: cached });
  });
  if (byPath.size > 0) {
    throw invalid(
      'Missing generated decision source: ' + byPath.keys().next().value,
    );
  }

  return docs;
}
