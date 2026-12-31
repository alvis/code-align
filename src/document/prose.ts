import type { Config } from '#rule/types';

type Expression = { when: string; then: string } | { possible: string };
type Terms = NonNullable<Config['vocabulary']>;

const file = (path: string): string => 'file(' + path + ')';
const prohibit = (path: string): Expression => ({
  when: file(path),
  then: 'never',
});
const requireFile = (from: string, to: string): Expression => ({
  when: file(from),
  then: file(to),
});
const lookup = (
  terms: Terms,
  kind: string,
  noun: string,
): string | undefined => {
  const paths = Object.hasOwn(terms, kind) ? terms[kind] : undefined;

  return paths && Object.hasOwn(paths, noun) ? paths[noun] : undefined;
};

const vocabularyRule = (sentence: string, terms: Terms): Expression | null => {
  const pair =
    /^(?:every|each) ([a-z-]+) with an? ([a-z -]+) must have an? ([a-z -]+)$/i.exec(
      sentence,
    );
  if (pair) {
    const kind = pair[1]!.toLowerCase();
    const from = lookup(terms, kind, pair[2]!.toLowerCase());
    const to = lookup(terms, kind, pair[3]!.toLowerCase());

    return from && to ? requireFile(from, to) : null;
  }
  const ban = /^no ([a-z-]+) may have an? ([a-z -]+)$/i.exec(sentence);
  if (ban) {
    const path = lookup(terms, ban[1]!.toLowerCase(), ban[2]!.toLowerCase());

    return path ? prohibit(path) : null;
  }
  const seed =
    /^an? ([a-z-]+) named ([\w.-]+) must be allowed to have an? ([a-z -]+)$/i.exec(
      sentence,
    );
  if (seed) {
    const path = lookup(terms, seed[1]!.toLowerCase(), seed[3]!.toLowerCase());

    if (path) {
      return { possible: file(path.replaceAll('{name}', () => seed[2]!)) };
    }
  }

  return null;
};

/**
 * Recognize one complete decision. Never infer an unknown noun from the checkout.
 * @param sentence Markdown prose with emphasis already removed
 * @param vocabulary Repository path templates grouped by subject
 * @returns A source expression for the rule parser, or null for manual review
 */
export function translate(
  sentence: string,
  vocabulary: Terms = {},
): Expression | null {
  const text = sentence
    .trim()
    .replaceAll(/\s+/gu, ' ')
    .replace(/\.$/, '')
    .replaceAll(/(?<= )`([^`\s]+)`(?= |$)/gu, '$1');
  if (/[?!`]/u.test(text) || /(?:^|[ /])\.{1,2}(?:[ /]|$)/u.test(text)) {
    return null;
  }
  const required = /^every file matching (\S+) requires (\S+)$/i.exec(text);
  if (required) {
    return requireFile(required[1]!, required[2]!);
  }
  const possible = /^the file (\S+) must be allowed$/i.exec(text);
  if (possible) {
    return { possible: file(possible[1]!) };
  }
  const ban = /^files matching (\S+) are forbidden$/i.exec(text);
  if (ban) {
    return prohibit(ban[1]!);
  }
  const imports =
    /^(?:every file|files) in (\S+) must (?:never|not) import from (\S+)$/i.exec(
      text,
    );
  if (imports) {
    return {
      when: 'imports(' + imports[1]! + '/**, ' + imports[2]! + '/**)',
      then: 'never',
    };
  }
  const pair = /^every file in (\S+) must have a matching file in (\S+)$/i.exec(
    text,
  );

  return pair
    ? requireFile(pair[1]! + '/{filename}', pair[2]! + '/{filename}')
    : vocabularyRule(text, vocabulary);
}
