import { fromMarkdown } from 'mdast-util-from-markdown';

import { parseEntry } from '../rule/index';

import { separateScope, settingPremises } from './obligations';

import type { obligations } from './obligations';

type Rules = ReturnType<typeof obligations>;
type Node = ReturnType<typeof fromMarkdown>['children'][number];

const paragraphs = (node: Node): Node[] =>
  node.type === 'list'
    ? node.children.flatMap((item) =>
        item.children.filter((n) => n.type === 'paragraph'),
      )
    : [node];

const tests = (states: string, condition: string): Rules => [
  { states, when: ['testFile({file:**})', condition], then: 'never' },
];

const clauses = (raw: string): Rules => {
  // Each independent sentence is a source span. Do not generalize a conditional sentence.
  const states = raw.split(/(?<=\.)\s+/u, 1)[0]!;
  if (
    /^(?:Never|Do not) mix `?type`? (?:with|and) (?:runtime|value) imports(?: in one (?:line|statement))?\.$/iu.test(
      states,
    ) ||
    /^(?:Never mix (?:type and (?:runtime|value)|value and type) imports|Mixed type and (?:value|runtime) imports are forbidden)\.$/iu.test(
      states,
    )
  ) {
    return [{ states, when: ['importSyntax(**, mixed)'], then: 'never' }];
  }
  if (
    /^(?:Test (?:files|code)|Tests) (?:inherit(?:s)? [^.:]+: no|must (?:not|never) use) `any`(?:, [^.;]+)?\.$/iu.test(
      states,
    )
  ) {
    return tests(states, 'typeUse({file:**}, any)');
  }
  if (
    /^(?:Avoid|Never use|Do not use) `await import\(\.\.\.\)` in tests\.$/iu.test(
      states,
    )
  ) {
    return tests(states, 'importSyntax({file:**}, dynamic-awaited)');
  }
  const explicit =
    /^(?:the use of |using )?(?:an? )?explicit `([a-z_$][\w$]*)` type (?:anywhere )?in (typescript|javascript) (?:source|code) is (?:banned|forbidden|prohibited)\.$/iu.exec(
      states,
    );
  if (explicit) {
    return [
      {
        states,
        when: [
          'sourceLanguage({file:**}, ' + explicit[2]!.toLowerCase() + ')',
          'typeUse({file:**}, ' + explicit[1]! + ')',
        ],
        then: 'never',
      },
    ];
  }

  return imports(raw, states);
};

const imports = (raw: string, states: string): Rules => {
  const scoped =
    /^For (?:each|every) file (?:under|in) `([\w./-]+\/)\*\*`, (?:parse|scan|check) imports\. (?:Flag|Reject) (?:any|every) import of (.+)\.$/iu.exec(
      raw,
    );
  if (scoped && !scoped[1]!.includes('..')) {
    const modules = scoped[2]!.split(/, (?:or )?| or /u);

    const rules: Rules = [];
    for (const m of modules) {
      const name = /^`([\w@./-]+)(\/\*)?`$/u.exec(m);
      if (!name || name[1]!.includes('..')) {
        continue;
      }
      const target = name[1]! + (name[2] ? '/{part}/**' : '');

      rules.push({
        states: raw,
        when: ['moduleSpecifier(' + scoped[1]! + '**, ' + target + ')'],
        then: 'never',
      });
    }

    return rules;
  }
  const map =
    /^(?:Map|Configure) [\w -]+ in `([\w./-]*package\.json)` with `"(#[\w./*-]+)":\s*"(\.\/[\w./*-]+)"`(?:, alongside [^.;]+(?:\.md\))?)?\.$/iu.exec(
      states,
    );
  if (map && !map[1]!.includes('..')) {
    const key = JSON.stringify('imports/' + map[2]!.replaceAll('/', '~1'));
    const value = JSON.stringify(JSON.stringify(map[3]));

    return [
      {
        states,
        when: settingPremises(map[1]!, 'imports/' + map[2]!, map[3]!),
        then: 'config(' + map[1]! + ', ' + key + ', ' + value + ')',
      },
    ];
  }

  return [];
};

/**
 * Derive checks from explicit import and test constraints in Markdown prose.
 * @param text Exact decision bytes decoded as UTF-8
 * @param catalog Enabled sources
 * @returns Supported, source-anchored checks
 */
export function structural(text: string, catalog: Map<string, number>): Rules {
  const out = new Map<string, Rules[number]>();
  if (
    separateScope.test(text) ||
    /\b(?:unless|except|excluding|superseded|waived)\b/iu.test(text)
  ) {
    return [];
  }
  let example = Infinity;
  for (const node of fromMarkdown(text).children.flatMap(paragraphs)) {
    const raw = text.slice(
      node.position!.start.offset,
      node.position!.end.offset,
    );
    if (node.type === 'heading' && node.depth <= example) {
      example =
        /\b(?:sample|examples?|historical|old|withdrawn|deprecated|illustration)\b/iu.test(
          raw,
        )
          ? node.depth
          : Infinity;
    }
    if (node.type !== 'paragraph' || Number.isFinite(example)) {
      continue;
    }
    for (const entry of clauses(raw)) {
      const parsed = parseEntry({ id: 'candidate', ...entry });
      if ([...parsed.relations].every(([rel, n]) => catalog.get(rel) === n)) {
        out.set(JSON.stringify(parsed.rule), entry);
      }
    }
  }

  return [...out.values()];
}
