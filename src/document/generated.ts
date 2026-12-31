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

import type { Config } from '#rule/types';

import type { Decision } from './index';

export const lockPath = 'alignment.generated.json';

export interface Generated {
  path: string;
  hash: string;
  model: string;
  effort: 'high';
  checks: unknown[];
  review: string[];
}

export interface Selection {
  select: (path: string) => boolean;
  vocabulary?: Config['vocabulary'];
}

export const sourceHash = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

const invalid = (message: string): Problem =>
  new Problem('invalid-document', message + '. Run code-align compile.', {
    path: lockPath,
    line: null,
  });

const record = (value: unknown): Generated => {
  const row = object(value, [
    'path',
    'hash',
    'model',
    'effort',
    'checks',
    'review',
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

  return {
    path,
    hash,
    model: string(row.model),
    effort: row.effort,
    checks,
    review: list(row.review, true).map(string),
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

/**
 * Restore checks for an active decision while preserving native checks and review text.
 * @param path Repository-relative document path
 * @param text Original document contents
 * @param options Rules and path templates for this revision
 * @param options.vocabulary Repository path templates
 * @param options.generated Cached record for this document, if present
 * @returns Checks and source locations from the original document
 */
export function replay(
  path: string,
  text: string,
  options: {
    vocabulary?: Config['vocabulary'];
    generated: Generated | undefined;
  },
): Decision {
  const { vocabulary, generated } = options;
  const doc = readDocument(path, text, vocabulary);
  if (!doc.active) {
    if (generated) {
      throw invalid('Inactive decision still in generated checks: ' + path);
    }

    return doc;
  }
  if (generated?.path !== path || generated.hash !== sourceHash(text)) {
    throw invalid('Missing or stale generated checks for ' + path);
  }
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
  const { select, vocabulary, raw } = options;
  const paths = [...new Set(files)]
    .filter((path) => path !== lockPath && select(path))
    .sort();
  if (raw === undefined) {
    return paths.map((path) => readDocument(path, read(path), vocabulary));
  }
  const byPath = new Map(parseLock(raw).documents.map((d) => [d.path, d]));
  const docs = paths.map((path) => {
    const cached = byPath.get(path);
    byPath.delete(path);

    return replay(path, read(path), { vocabulary, generated: cached });
  });
  if (byPath.size > 0) {
    throw invalid(
      'Missing generated decision source: ' + byPath.keys().next().value,
    );
  }

  return docs;
}
