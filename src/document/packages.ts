import { fromMarkdown } from 'mdast-util-from-markdown';

interface Obligation {
  states: string;
  when: string[];
  then: string;
}
type Node = ReturnType<typeof fromMarkdown>['children'][number];

// Never combine a package name and a directory found in unrelated clauses.
const pair = (sentence: string): [string, string] | undefined => {
  const named =
    /^(?:Each|Every) (?:([\w-]+) )?package (?:is|must be) named `([^`]+)` and lives (?:under|in) `([^`]+)`(?: in ([\w-]+))?\.$/iu.exec(
      sentence,
    );
  if (named && named[1] === named[4]) {
    return [named[3]!, named[2]!];
  }
  const located =
    /^(?:The package|Packages|Each package|Every package) (?:under|in) `([^`]+)` (?:is|are|must be) (?:named|published as) `([^`]+)`\.$/iu.exec(
      sentence,
    ) ??
    /^The [\w -]+ lives? in `([^`]+)`, published as `([^`]+)`\.$/iu.exec(
      sentence,
    );
  if (located) {
    return [located[1]!, located[2]!];
  }
  const exact =
    /^The [\w-]+ is `(@[\w.-]+\/[\w.-]+)` \(`([\w./-]+)`\)(?:\.|, which [\w -]+:)$/iu.exec(
      sentence,
    );

  return exact ? [exact[2]!, exact[1]!] : undefined;
};

// A capture must be the final directory component and the full suffix of
// an npm name. A hyphen split is observable without constructing new values.
const obligation = (raw: string): Obligation | undefined => {
  if (
    /\b(?:unless|except|excluding|if|only|example|legacy|old|previous|formerly|not|waived)\b/iu.test(
      raw.replace(/`[^`]*`/gu, ''),
    )
  ) {
    return;
  }
  const states = raw
    .replace(/^\*\*[^*`]+[.:]\*\*\s+/u, '')
    .split(/(?<=\.)\s+/u, 1)[0]!;
  const linked = pair(states.replace(/\s+/gu, ' '));
  if (!linked) {
    return;
  }
  const [directory, identifier] = linked;
  const segments = directory
    .replace(/^\.\//u, '')
    .replace(/\/$/u, '')
    .split('/');
  const last = segments.at(-1)!;
  const variable = /^(?:<[a-zA-Z][\w-]*>|\{[a-zA-Z][\w-]*\})$/u.test(last);
  const literals = variable ? segments.slice(0, -1) : segments;
  if (
    literals.length === 0 ||
    literals.some((part) => !/^[\w.-]+$/u.test(part) || /^\.{1,2}$/u.test(part))
  ) {
    return;
  }
  if (variable) {
    segments[segments.length - 1] = '{name}';
  }
  const match = /^(?:(@[a-z0-9][a-z0-9._-]*)\/)?([^/]+)$/u.exec(identifier);
  if (!match) {
    return;
  }
  const name = match[2]!;
  const prefix = variable ? name.slice(0, -last.length) : '';
  if (
    variable
      ? !name.endsWith(last) ||
        (prefix && !/^[a-z0-9][a-z0-9._-]*-$/u.test(prefix))
      : !/^[a-z0-9][a-z0-9._-]*$/u.test(name)
  ) {
    return;
  }
  const file = segments.join('/') + '/package.json';
  const values = [
    file,
    match[1] ?? '""',
    prefix || '""',
    variable ? '{name}' : name,
  ];

  return {
    states,
    when: ['configFile(' + file + ')'],
    then: 'npmName(' + values.join(', ') + ')',
  };
};

const excluded = (heading: string): boolean =>
  /\b(?:examples?|illustrations?|samples?|context|history|historical|previous|old|deprecated|withdrawn|superseded)\b/iu.test(
    heading,
  ) ||
  /\b(?:alternatives?|proposals?|draft|exceptions?|if|only)\b/iu.test(heading);

const paragraphs = (node: Node): Node[] =>
  node.type === 'list'
    ? node.children.flatMap(({ children }) => children.slice(0, 1))
    : [node];

const candidates = (text: string): string[] => {
  const source = (node: Node): string =>
    text.slice(node.position!.start.offset, node.position!.end.offset);
  const result: string[] = [];
  let skip = Infinity;
  let conditional = false;
  for (const node of fromMarkdown(text).children) {
    if (node.type === 'heading' && node.depth <= skip) {
      skip = excluded(source(node)) ? node.depth : Infinity;
    }
    if (!conditional && skip === Infinity) {
      result.push(
        ...paragraphs(node)
          .filter((p) => p.type === 'paragraph')
          .map(source),
      );
    }
    conditional =
      node.type === 'paragraph' &&
      /\b(?:if|unless|except|only|examples?|for|when)\b[^.]*:$/iu.test(
        source(node),
      );
  }

  return result;
};

const npmNameArity = 4;

/**
 * Match explicit relationships between package directories and npm identifiers.
 * @param text Original Markdown
 * @param catalog Enabled observations and their arities
 * @returns Checks conditional on the corresponding manifest being observed
 */
export function packageObligations(
  text: string,
  catalog: Map<string, number>,
): Obligation[] {
  if (
    catalog.get('configFile') !== 1 ||
    catalog.get('npmName') !== npmNameArity
  ) {
    return [];
  }
  const out = new Map<string, Obligation>();
  for (const paragraph of candidates(text)) {
    const check = obligation(paragraph);
    if (check) {
      out.set(check.then, check);
    }
  }

  return [...out.values()];
}
