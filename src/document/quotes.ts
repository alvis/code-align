import { fromMarkdown } from 'mdast-util-from-markdown';

type Paragraph = { line: number; value: string };
export interface Markdown {
  type: string;
  position?: {
    start: { offset?: number; line: number };
    end: { offset?: number };
  };
  children?: Markdown[];
}

/**
 * Remove emphasis delimiters using Markdown source offsets.
 * @param source Unmodified Markdown source
 * @param part Subtree with source positions
 * @returns Original spelling of the remaining text
 */
export function prose(source: string, part: Markdown): string {
  const start = part.position!.start.offset!;
  const end = part.position!.end.offset!;
  let result = '';
  let cursor = start;
  for (const child of part.children ?? []) {
    result +=
      source.slice(cursor, child.position!.start.offset) + prose(source, child);
    cursor = child.position!.end.offset!;
  }
  result += source.slice(cursor, end);
  const trim = part.type === 'strong' ? 2 : Number(part.type === 'emphasis');

  return trim ? result.slice(trim, -trim) : result;
}
const collapse = (s: string): string => s.trim().replaceAll(/\s+/gu, ' ');
/**
 * Collapse whitespace after removing emphasis.
 * @param s Markdown fragment
 * @returns Comparable sentence text
 */
export function normalize(s: string): string {
  const tree = fromMarkdown(s);

  return collapse(prose(s, tree));
}
export const quoteLocator = (
  paragraphs: Paragraph[],
): ((quote: string) => number[]) => {
  function lines(quote: string): number[] {
    const phrase = normalize(quote);

    return paragraphs.flatMap(({ value: source, line: start }) => {
      const value = collapse(source);
      const matches: number[] = [];
      for (
        let i = value.indexOf(phrase);
        i >= 0;
        i = value.indexOf(phrase, i + 1)
      ) {
        const before = value.slice(0, i);
        const after = value.slice(i + phrase.length);
        if (!(
          (!before || /[.!?]\s$/.test(before)) &&
          (!after || (/[.!?]$/.test(phrase) && after.startsWith(' ')))
        )) {
          continue;
        }
        const offset = [...source.matchAll(/\S+/gu)][
          before.split(' ').length - 1
        ]!.index;
        matches.push(start + source.slice(0, offset).split('\n').length - 1);
      }

      return matches;
    });
  }

  return lines;
};
