import { basename } from 'node:path';

import { fromMarkdown } from 'mdast-util-from-markdown';

import { data } from '../rule/data';
import {
  list,
  object,
  parseEntry,
  pathName,
  Problem,
  slug,
  string,
} from '../rule/index';

import { automatic } from './automatic';
import { prose, normalize, quoteLocator } from './quotes';

import type { Config, Key } from '#rule/types';

import type { CheckSource } from './automatic';
import type { Markdown } from './quotes';

export { normalize } from './quotes';

type Nodes = ReturnType<typeof fromMarkdown>['children'];
type Paragraph = { value: string; line: number };
export type Entry = ReturnType<typeof parseEntry> & {
  expression: string;
  key: Key;
  at: { path: string; line: number };
  quoteLines: number[];
  replaced: boolean;
};
export interface Decision {
  path: string;
  status: string | null;
  number: string | null;
  active: boolean;
  partial: boolean;
  explicit?: boolean;
  entries: Entry[];
  unchecked: string[];
  stale: string[];
  scope: string[];
  replaces: Array<{
    document: string;
    states: string | null;
    id: string | null;
  }>;
}
const metadata = (
  nodes: Nodes,
  text: string,
): { paragraphs: Paragraph[]; statuses: string[]; partial: boolean } => {
  const paragraphs: Array<{ value: string; line: number }> = [];
  const statuses: string[] = [];
  let partial = false;
  function walk(node: Markdown, listDepth: number): void {
    if (node.type !== 'paragraph') {
      for (const sub of node.children ?? []) {
        walk(sub, node.type === 'list' ? listDepth + 1 : listDepth);
      }

      return;
    }
    const value = prose(text, node);
    // A nested list item beginning with a code span describes a field in prose.
    const metadata =
      listDepth > 1 && value.startsWith('`')
        ? ''
        : value.replaceAll('`', '').replace(/^[^\p{L}\d]+/u, '');
    const status = /^status\s*:\s*(.+)/i.exec(metadata)?.[1];
    if (status) {
      statuses.push(status);
    }
    if (
      /^(status|amends?|amended by|supersed[^:]*):/i.test(metadata) &&
      /\b(partly|partially|in part|amends?|amended)\b/i.test(metadata)
    ) {
      partial = true;
    }
    if (!status) {
      paragraphs.push({
        value,
        line: node.position!.start.line,
      });
    }
  }
  nodes.forEach((node) => walk(node, 0));

  return { paragraphs, statuses, partial };
};
const findSection = (children: Nodes, text: string): number => {
  let section = -1;
  for (const [i, node] of children.entries()) {
    if (!(
      node.type === 'heading' &&
      /^[^\p{L}\d]*Checks$/iu.test(
        node.children
          .map((n) => prose(text, n))
          .join('')
          .trim(),
      )
    )) {
      continue;
    }

    if (section !== -1) {
      throw new Error('Duplicate Checks section');
    }
    section = i;
  }

  return section;
};
const activity = (
  path: string,
  statuses: string[],
): Pick<Decision, 'number' | 'status' | 'active'> => {
  const archived =
    path.toLowerCase().split('/').includes('superseded') ||
    statuses.some((v) => /^superseded\b(?!\s+in part)/i.test(v));
  const status =
    statuses.find((v) => /^superseded\b(?!\s+in part)/i.test(v)) ??
    statuses[0] ??
    null;
  if (
    !archived &&
    (statuses.length > 1 ||
      (status &&
        !/^(accepted|(?:partly|partially) superseded|superseded in part|proposed|draft|rejected|deprecated|withdrawn)\b/i.test(
          status,
        )))
  ) {
    throw new Error('Unknown or conflicting status');
  }
  const active =
    !archived &&
    (!status ||
      /^(?:accepted|(?:partly|partially) superseded|superseded in part)\b/i.test(
        status,
      ));
  const number =
    /^(?:adr[-_]?)?(\d+)(?=[-_.])/i.exec(basename(path))?.[1] ?? null;

  return { active, status, number };
};
const blockSource = (
  children: Nodes,
  section: number,
  text: string,
): { line: number; source: string } => {
  const raw = (part: Markdown): string =>
    text.slice(part.position!.start.offset, part.position!.end.offset);
  const block = children[section + 1];
  if (
    section >= 0 &&
    (section + 2 !== children.length ||
      block?.type !== 'code' ||
      !['yaml', 'yml'].includes(block.lang!) ||
      !/(?:^|\n)(?:`{3,}|~{3,})\s*$/.test(raw(block)))
  ) {
    throw new Error('Checks must end the document with one closed YAML fence');
  }
  if (
    section < 0 &&
    children.some(
      (n) =>
        n.type === 'code' &&
        /^checks:/m.test(n.value) &&
        ['yml', 'yaml'].includes(n.lang!),
    )
  ) {
    throw new Error('Missing Checks heading');
  }
  const source = section >= 0 && block?.type === 'code' ? block.value : '{}';
  const line = section >= 0 ? block!.position!.start.line : 1;

  return { line, source };
};
export const readEntries = (path: string, source: CheckSource): Entry[] => {
  const { line, checks, locate, lines } = source;
  const seen = new Set<string>();
  const entries = list(checks, true).map((item, i) => {
    const at = { path, line: line + locate(['checks', i]) };
    let key: Key | null = null;
    try {
      const id = slug(object(item).id);
      key = [path, id];
      const entry = parseEntry(item);
      const fingerprint = JSON.stringify([
        normalize(entry.states),
        entry.rule,
        entry.possible,
      ]);
      if (seen.has(id) || seen.has(fingerprint)) {
        throw new Error('Duplicate check ' + id);
      }
      seen.add(id);
      seen.add(fingerprint);

      return {
        ...entry,
        expression: JSON.stringify(
          Object.fromEntries(
            Object.entries(object(item)).filter(
              ([field]) => !['id', 'states'].includes(field),
            ),
          ),
        ),
        key,
        at,
        quoteLines: lines(entry.states),
        replaced: false,
      };
    } catch (error) {
      throw new Problem(
        'unsupported-rule',
        String(error) + '. Use unchecked for conditions outside the language.',
        { ...at, rule: key },
      );
    }
  });

  return entries;
};
const reference = (item: unknown): Decision['replaces'][number] => {
  const r = object(item, ['document', 'states', 'id']);
  if ('id' in r && !('states' in r)) {
    throw new Error('A rule reference needs its sentence');
  }

  return {
    document: pathName(r.document),
    states: 'states' in r ? normalize(string(r.states)) : null,
    id: 'id' in r ? slug(r.id) : null,
  };
};

/**
 * Compile plain decisions or validate an existing final Checks section.
 * @param path Repository-relative filename
 * @param text UTF-8 document contents
 * @param vocabulary Optional path templates for repository terms
 * @returns Decision metadata and checks with source positions
 */
export function readDocument(
  path: string,
  text: string,
  vocabulary?: Config['vocabulary'],
): Decision {
  let line = 1;
  try {
    const { children } = fromMarkdown(text);
    const section = findSection(children, text);
    const { paragraphs, partial, statuses } = metadata(
      children.slice(0, section < 0 ? children.length : section),
      text,
    );
    const state = activity(path, statuses);
    const fenced = blockSource(children, section, text);
    line = fenced.line;
    const parsed = data(fenced.source);
    const yaml = object(parsed.value, [
      'checks',
      'unchecked',
      'replaces',
      'scope',
    ]);
    const lines = quoteLocator(paragraphs);
    const source =
      'checks' in yaml
        ? {
            checks: yaml.checks,
            unchecked: [],
            line,
            locate: parsed.line,
            lines,
          }
        : automatic(paragraphs, vocabulary);
    const entries = readEntries(path, source);
    const manual = list(yaml.unchecked ?? [], true).map(string);
    const stale = manual.filter((t) => lines(t).length === 0);
    const scope = list(yaml.scope ?? [], true).map(string);

    return {
      path,
      ...state,
      partial,
      explicit: 'checks' in yaml,
      entries,
      unchecked: [...new Set([...source.unchecked, ...manual])],
      stale,
      scope,
      replaces: list(yaml.replaces ?? [], true).map(reference),
    };
  } catch (error) {
    if (error instanceof Problem) {
      throw error;
    }
    throw new Problem('invalid-document', String(error), {
      path,
      line,
    });
  }
}
