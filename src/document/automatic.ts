import { createHash } from 'node:crypto';

import { directoryBan } from './directories';
import { translate } from './prose';

import type { Config } from '#rule/types';

type Paragraph = { value: string; line: number };
export interface CheckSource {
  checks: unknown;
  unchecked: string[];
  line: number;
  locate: (keys: Array<string | number>) => number;
  lines: (quote: string) => number[];
}

// Punctuation in an inline example never starts a new requirement.
const split = (value: string): string[] => {
  let mark = 0;
  let start = 0;
  const spans: string[] = [];
  for (const token of value.matchAll(/`+|[.!?]\s+/gu)) {
    const part = token[0];
    if (part.startsWith('`')) {
      mark = mark === part.length ? 0 : mark || part.length;
    } else if (!mark) {
      const end = token.index + part.length;
      spans.push(value.slice(start, end));
      start = end;
    }
  }
  spans.push(value.slice(start));

  return spans;
};

// Index once so long documents with many unchecked sentences stay linear.
const sentences = (
  paragraphs: Paragraph[],
): {
  occurrences: Map<string, number[]>;
  contexts: Map<string, Set<string>>;
} => {
  const contexts = new Map<string, Set<string>>();
  const occurrences = new Map<string, number[]>();
  for (const { value, line } of paragraphs) {
    let start = line;
    let previous = '';
    for (const span of split(value)) {
      const text = span.trim().replaceAll(/\s+/gu, ' ');
      const parents = contexts.get(text) ?? new Set<string>();
      parents.add(previous);
      contexts.set(text, parents);
      previous = text;
      const positions = occurrences.get(text) ?? [];
      positions.push(start);
      occurrences.set(text, positions);
      start += span.split('\n').length - 1;
    }
  }

  return { occurrences, contexts };
};
/**
 * Compile supported sentences and retain their locations for the normal rule parser.
 * @param paragraphs Rendered Markdown paragraphs with source lines
 * @param vocabulary Path templates associated with the configured nouns
 * @returns Unvalidated entries, their source index and the manual review list
 */
export function automatic(
  paragraphs: Paragraph[],
  vocabulary: Config['vocabulary'],
): CheckSource {
  const { occurrences: quotes, contexts } = sentences(paragraphs);
  const checks: unknown[] = [];
  const unchecked: string[] = [];
  const locations: number[] = [];
  const length = 12;
  for (const [states, positions] of quotes) {
    const parents = contexts.get(states)!;
    const fields = translate(states, vocabulary);
    const expression =
      fields ??
      directoryBan(states, parents.size === 1 ? [...parents][0]! : '');
    if (expression) {
      const digest = createHash('sha256')
        .update(JSON.stringify(expression))
        .digest('hex');
      const id = 'auto-' + digest.slice(0, length);
      checks.push({ id, states, ...expression });
      locations.push(positions[0]!);
    }
    if (!fields) {
      unchecked.push(states);
    }
  }

  return {
    checks,
    unchecked,
    line: 0,
    locate: (keys: Array<string | number>): number =>
      locations[Number(keys[1])]!,
    lines: (text: string): number[] => quotes.get(text)!,
  };
}
