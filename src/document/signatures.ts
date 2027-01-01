import { fromMarkdown } from 'mdast-util-from-markdown';

import { parseEntry } from '../rule/index';

import { separateScope } from './obligations';
import { normalize } from './quotes';

import type { obligations } from './obligations';

type Block = ReturnType<typeof fromMarkdown>['children'][number];
type Rules = ReturnType<typeof obligations>;

const groups = new Map([
  ['imports', 'import'],
  ['re-exports', 're-export'],
  ['types', 'type'],
  ['constants', 'constant'],
  ['classes', 'class'],
  ['functions', 'function'],
]);

// A specified order implies a prohibition on each reversed pair, even
// where all intermediate sections happen to be missing from a file.
const ordering = (text: string): string[] => {
  const sequenceRule =
    /^(?:use|follow) (?:this|the following) (?:file|module) order: ([a-z, -]+)$/u.exec(
      text,
    );
  if (sequenceRule) {
    const sequence = sequenceRule[1]!
      .split(/, (?:and )?/u)
      .map((name) => groups.get(name));

    return sequence.includes(undefined) ||
      new Set(sequence).size !== sequence.length
      ? []
      : sequence.flatMap((after, i) =>
          sequence
            .slice(0, i)
            .map(
              (before) => 'precedes(**, module, ' + after + ', ' + before + ')',
            ),
        );
  }
  const methods =
    /^(?:within|in) a class, (?:order|place) (public|private) methods before (public|private) methods(?: following (?:the )?[a-z -]+ principle)?$/u.exec(
      text,
    );

  return methods && methods[1] !== methods[2]
    ? [
        'precedes(**, class, ' +
          methods[2]! +
          '-method, ' +
          methods[1]! +
          '-method)',
      ]
    : [];
};

const limits = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];
const arity = (text: string, split: boolean): string[] => {
  const positions =
    /^(?:use )?positional parameters only for up to ([a-z]+|\d{1,2}) required arguments?(?: with obvious order)?$/u.exec(
      text,
    );
  if (positions) {
    const token = positions[1]!;
    const limit = /^\d/u.test(token) ? Number(token) : limits.indexOf(token);

    return limit < 0
      ? []
      : ['requiredParameter(**, function, **, ' + String(limit + 1) + ')'];
  }
  // A second options argument can be separately sanctioned. This checks
  // only the positional upper bound, never the dependency object's meaning.
  if (
    !/\b(?:when|if|for|only|during|in|but|with)\b/u.test(text) &&
    /^(?:class )?constructors must take exactly one object parameter(?: [—-] typed as [^.;]+)?$/u.test(
      text,
    )
  ) {
    return [
      'requiredParameter(**, constructor, **, ' + (split ? '3' : '2') + ')',
    ];
  }

  return [];
};

const clauses = (text: string, split: boolean): string[] => {
  if (
    /^(?:(?:each|every) function(?: signature)? must declare its return type|all function(?: signature)?s must declare their return types?)$/u.test(
      text,
    )
  ) {
    return ['returnAnnotation(**, **, inferred)'];
  }
  if (
    /^optional object parameters must be destructured safely(?: using defaults or guarded merging)?$/u.test(
      text,
    ) ||
    /^never destructure optional objects directly in signatures without (?:safe )?defaults(?: or guarded merging)?$/u.test(
      text,
    )
  ) {
    return ['parameterSyntax(**, **, unguarded-object)'];
  }

  return /^use (?:`readonly` where appropriate and )?private class fields as `#[\w$]+` \(not `private`\)(?: for runtime-enforced privacy)?$/u.test(
    text,
  )
    ? ['classField(**, **, **, private)']
    : [...arity(text, split), ...ordering(text)];
};

const paragraphs = (node: Block): Block[] =>
  node.type === 'list'
    ? node.children.flatMap((item) =>
        item.children.length === 1 ? item.children : [],
      )
    : [node];

// Keep examples, directives with unfamiliar qualifiers and conditionally
// scoped lists out of the unconditional signature rules.
const qualifications = [
  separateScope,
  /\b(?:unless|except(?:ions?)?|excluding|exempt|waived|superseded|optional for|outside|does not apply|need not|only applies|applies only|not enforced|ignored|obsolete)\b/iu,
  /\b(?:(?:is|are) optional|may (?!rely on contextual typing)|(?:can|must) omit|allowed|are permitted|split into (?!two (?:parameters|arguments)))\b/iu,
];
const heading = (source: string, depth: number): boolean => {
  const title = source.replace(/^#+\s+/u, '');

  return depth > 1
    ? /^(?:intent|rules?|requirements?|decisions?|constraints?|edge cases)$/iu.test(
        title,
      )
    : !/\b(?:historical|draft|old|proposed|examples?|sample|illustration|tests?|fixtures?|python|rust|javascript)\b/iu.test(
        title,
      ) && !/\b(?:outside|during|inside|under|for|in|only)\b/iu.test(title);
};

const candidates = (text: string): string[] => {
  const selected: string[] = [];
  let blocked = Infinity;
  let introduction = false;
  for (const node of fromMarkdown(text).children) {
    const source = text.slice(
      node.position!.start.offset,
      node.position!.end.offset,
    );
    if (node.type === 'heading' && node.depth <= blocked) {
      blocked = heading(source, node.depth) ? Infinity : node.depth;
    }
    const skip = introduction || Number.isFinite(blocked);
    introduction = node.type === 'paragraph' && source.endsWith(':');
    if (skip) {
      continue;
    }
    for (const part of paragraphs(node)) {
      if (part.type !== 'paragraph') {
        continue;
      }

      const raw = text.slice(
        part.position!.start.offset,
        part.position!.end.offset,
      );
      selected.push(raw.split(/(?<=\.)\s+/u, 1)[0]!);
    }
  }

  return selected;
};

/**
 * Translate explicit declaration constraints into conservative TypeScript checks.
 * @param text Original decision text
 * @param catalog Relations provided by the configured fact sources
 * @returns Partial checks, each backed by an unchanged sentence
 */
export function signatures(text: string, catalog: Map<string, number>): Rules {
  if (
    !/\b(?:functions?|positional|constructors|class|order|destructured?)\b/iu.test(
      text,
    ) ||
    qualifications.some((pattern) => pattern.test(text))
  ) {
    return [];
  }
  const found = new Map<string, Rules[number]>();
  const split = /\bsplit into two (?:parameters|arguments)\b/iu.test(text);
  for (const states of candidates(text)) {
    const body = normalize(states).toLowerCase().replace(/\.$/u, '');
    for (const atom of clauses(body, split)) {
      const entry = { states, when: [atom], then: 'never' };
      const parsed = parseEntry({ id: 'local', ...entry });
      if (
        [...parsed.relations].every(
          ([name, count]) => catalog.get(name) === count,
        )
      ) {
        found.set(atom, entry);
      }
    }
  }

  return [...found.values()];
}
