import type { Entry } from './index';

const serial = (value: unknown): string => JSON.stringify(value);
/**
 * Canonicalize rule structure independently of capture names.
 * @param entry Check to compare
 * @returns Structural key for comparing two revisions
 */
export function meaning(entry: Pick<Entry, 'rule' | 'possible'>): string {
  if (!entry.rule) {
    return serial(entry.possible);
  }
  const { body, head, guards } = entry.rule;
  const names = new Set(
    body.flatMap((atom) => atom.args.flat()).filter((t) => /^[?@]/.test(t)),
  );
  // Only permute names whose occurrences are structurally indistinguishable.
  const signatures = new Map(
    [...names].map((name) => [
      name,
      serial(
        body
          .flatMap((a) =>
            a.args.flatMap((arg, i) =>
              arg.flatMap((token, j) =>
                token === name ? serial([a.rel, i, j]) : [],
              ),
            ),
          )
          .sort(),
      ),
    ]),
  );
  const positions = [...signatures.values()].sort();
  let best = '';
  function label(map: Map<string, string>): void {
    if (map.size < names.size) {
      for (const name of names) {
        if (!map.has(name) && signatures.get(name) === positions[map.size]) {
          label(new Map(map).set(name, name[0] + String(map.size)));
        }
      }

      return;
    }
    const rename = (part: string): string => map.get(part) ?? part;
    const atom = (a: (typeof body)[number]): string =>
      serial([a.rel, a.args.map((arg) => arg.map(rename))]);
    const choices = (options: string[][]): string[] =>
      [...new Set(options.map((option) => serial(option.map(rename))))].sort();
    const groups = guards
      .map((group) =>
        serial(
          group
            .map(([name, options]) => serial([rename(name), choices(options)]))
            .sort(),
        ),
      )
      .sort();
    const value = serial([body.map(atom).sort(), head && atom(head), groups]);
    if (!best || value < best) {
      best = value;
    }
  }
  label(new Map());

  return best;
}
