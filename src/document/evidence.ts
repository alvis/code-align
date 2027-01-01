import { fromMarkdown } from 'mdast-util-from-markdown';

import { parseEntry } from '../rule/index';

import { obligations, separateScope } from './obligations';
import { packageObligations } from './packages';
import { normalize } from './quotes';
import { signatures } from './signatures';
import { structural } from './structural';

type Action = {
  when: string[];
  then: string;
  unless?: Array<Record<string, string[]>>;
};

const ban = (...when: string[]): Action => ({ when, then: 'never' });

const imports = (s: string): Action[] => {
  if (
    /^Dynamic `import\(\)` is only permitted when the path is computed at runtime(?: \([^()]*\))?\.$/iu.test(
      s,
    )
  ) {
    return [ban('importSyntax(**, dynamic-top-level-literal)')];
  }
  if (
    /^Type-only imports must (?:come|appear) last\.$/iu.test(s) ||
    /^Import order is strict across [\w ]+ groups: [^;]+, then type-only imports(?: — with blank-line separation between categories)?\.$/iu.test(
      s,
    )
  ) {
    return ['node', 'relative', 'alias', 'package'].map((kind) =>
      ban(
        'nextImport({a:**}, {b:**})',
        'importGroup({a:**}, type)',
        'importGroup({b:**}, ' + kind + ')',
      ),
    );
  }
  const siblings =
    /^Sibling (?:directories|folders) under `([\w-]+(?:\/[\w-]+)*)\/?` must (?:never|not) import from (?:each other|one another)\.$/iu.exec(
      s,
    );
  if (siblings) {
    const root = siblings[1]! + '/';

    return [
      {
        ...ban(
          'imports(' +
            root +
            '{from}/{source}/**, ' +
            root +
            '{to}/{target}/**)',
        ),
        unless: [{ from: ['{to}'] }],
      },
    ];
  }
  const named =
    /^(?:Never|Do not) call `([a-z_$][\w$]*)\(\)` (?:imported )?from `([\w@./-]+)`\.$/iu.exec(
      s,
    );

  return named
    ? [
        ban(
          'importedCall(**, ' +
            JSON.stringify(named[2]) +
            ', ' +
            named[1]! +
            ')',
        ),
      ]
    : [];
};

const declarations = (s: string): Action[] => {
  if (
    /^(?:Treat (?:input )?parameters as immutable|(?:Never|Do not) mutate (?:function |input )?parameters)\.$/iu.test(
      s,
    )
  ) {
    return [ban('parameterWrite(**, **)')];
  }
  if (
    /^(?:Public|Exported) interfaces(?: and exported contract types)? must (?:include|have) (?:compliant )?JSDoc\.$/iu.test(
      s,
    )
  ) {
    return [ban('exportSyntax(**, interface, **, bare)')];
  }
  if (
    /^(?:Use )?one-line JSDoc only when there are no parameters(?: and the return is [^`]*`[^`]+`(?:\/`[^`]+`)?)?\.$/iu.test(
      s,
    )
  ) {
    return [ban('singleLineDoc(**, **)')];
  }

  return /^(?:Enforce canonical casing by symbol type: [^;]+; )?types\/interfaces\/classes\/enums (?:must )?use `?PascalCase`?(?:; exported global constants use `UPPER_SNAKE_CASE`)?\.$/iu.test(
    s,
  )
    ? [ban('lowerInitial(**, **, **)')]
    : imports(s);
};

const action = (s: string): Action[] => {
  const order =
    /^Every call to `([a-z_$][\w$]*)\(\)` must be preceded (?:on every (?:path|branch) )?by (?:a call to )?`([a-z_$][\w$]*)\(\)` (?:in|within) the same function\.$/iu.exec(
      s,
    );
  if (order) {
    return [
      {
        when: ['flowCall({file:**}, {site}, ' + order[1]! + ')'],
        then: 'beforeCall({file:**}, {site}, ' + order[2]! + ')',
      },
    ];
  }
  const attr =
    /^Every `<([a-z][\w-]*)>` (?:tag |element )?must (?:have|include) an? `([a-z][\w-]*)` attribute\.$/iu.exec(
      s,
    );
  if (attr) {
    return [attribute(attr[1]!, attr[2]!)];
  }
  const caught =
    /^Never start a catch block by testing the caught value with `instanceof ([a-z_$][\w$]*)`\.$/iu.exec(
      s,
    );

  return caught ? [ban('catchTest(**, ' + caught[1]! + ')')] : declarations(s);
};

const attribute = (tag: string, name: string): Action => ({
  when: ['jsxElement({file:**}, {site}, ' + tag + ')'],
  then: 'jsxAttribute({file:**}, {site}, ' + name + ')',
});

type Block = ReturnType<typeof fromMarkdown>['children'][number];
type Proposal = Action & { states: string };
const paragraph = (
  text: string,
  node: Extract<Block, { type: 'paragraph' }>,
): Proposal[] => {
  const raw = (part: Block): string =>
    text.slice(part.position!.start.offset, part.position!.end.offset);
  const result: Proposal[] = [];
  const source = raw(node);
  const body = source.replaceAll(/\s+/gu, ' ');
  if (
    /^Informative images need descriptive `alt` text [^.]+\. Decorative images need `alt=""` [^.]+\.$/iu.test(
      body,
    )
  ) {
    result.push({ ...attribute('img', 'alt'), states: source });
  }
  const boundaries = node.children.flatMap((child) =>
    child.type === 'text'
      ? [...raw(child).matchAll(/\.(?=\s|$)/gu)].map(
          (m) => child.position!.start.offset! + m.index + 1,
        )
      : [],
  );
  let start = node.position!.start.offset!;
  for (const end of boundaries) {
    const states = text.slice(start, end).trim();
    start = end;
    const sentence = /[*_]/u.test(states)
      ? normalize(states)
      : states.replaceAll(/\s+/gu, ' ');
    for (const check of action(sentence)) {
      result.push({ states, ...check });
    }
  }

  return result;
};

// Only whole sentences from normative paragraphs. A heading, sample or
// illustrative contrast alone cannot authorize an enforced rule.
const detected = (text: string): Proposal[] => {
  const result: Proposal[] = [];
  const nodes = fromMarkdown(text).children;
  const raw = (node: (typeof nodes)[number]): string =>
    text.slice(node.position!.start.offset, node.position!.end.offset);
  const words = nodes
    .filter((n) => n.type !== 'code')
    .map(raw)
    .join('\n');
  if (
    separateScope.test(words) ||
    /\b(?:unless|except(?:ion(?:s)?)?|exempt|excluding|outside|superseded|waived|does not apply|may omit|optional for|allowed for)\b/iu.test(
      words,
    )
  ) {
    return [];
  }
  let blocked = Infinity;
  let lead = false;
  for (const node of nodes) {
    const source = raw(node);
    if (node.type === 'heading' && node.depth <= blocked) {
      const title = source.replace(/^#+\s+/u, '');
      const relevant =
        node.depth === 1
          ? !/\b(?:examples?|samples?|history|historical|proposed|draft|tests?|fixtures?)\b/iu.test(
              title,
            ) &&
            !/\b(?:python|rust|under|only in|for(?! images$))\b/iu.test(title)
          : /^(?:intent|rules?|constraints?|requirements?|decisions?)$/iu.test(
              title,
            );
      blocked = relevant ? Infinity : node.depth;
    }
    const skip = lead || Number.isFinite(blocked);
    lead = node.type === 'paragraph' && source.endsWith(':');
    if (skip || node.type !== 'paragraph') {
      continue;
    }
    result.push(...paragraph(text, node));
  }

  return result;
};

/**
 * Recover independent checks from verbatim decisions using only the configured
 * sources. Keep a single obligation for repeated evidence.
 * @param text Decision Markdown
 * @param catalog Enabled built-in relations
 * @returns Supported checks with their original quotations
 */
export function evidenceRules(
  text: string,
  catalog: Map<string, number>,
): Proposal[] {
  const checks = [
    ...obligations(text, catalog),
    ...structural(text, catalog),
    ...packageObligations(text, catalog),
    ...signatures(text, catalog),
    ...detected(text),
  ];
  const unique = new Map<string, Proposal>();
  for (const check of checks) {
    const parsed = parseEntry({ id: 'candidate', ...check });
    if (
      [...parsed.relations].every(
        ([name, arity]) => catalog.get(name) === arity,
      )
    ) {
      unique.set(JSON.stringify(parsed.rule), check);
    }
  }

  return [...unique.values()];
}
