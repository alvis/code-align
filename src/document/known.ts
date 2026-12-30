import { data } from '../rule/data';
import { list, object, pathName, Problem, slug, string } from '../rule/index';

import type { Key, Known } from '#rule/types';

/**
 * Decode a two-part check reference.
 * @param row Unvalidated exception field
 * @returns Path and local ID
 */
function key(row: unknown): Key {
  const items = list(row);
  if (items.length !== 2) {
    throw new Error('Expected document path and id');
  }

  return [pathName(items[0]), slug(items[1])];
}
/**
 * Validate a ground tuple from a known problem.
 * @param row Unvalidated exception field
 * @returns Relation followed by ordered arguments
 */
function fact(row: unknown): string[] {
  const tuple = list(row);
  if (tuple.length < 2 || tuple.some((x) => typeof x !== 'string')) {
    throw new Error('Expected a fact tuple');
  }

  return tuple as string[];
}
/**
 * Validate proof paths against preceding steps.
 * @param row Unvalidated exception field
 * @param limit Index of the step being explained
 * @returns Groups of zero-based step indices
 */
function via(row: unknown, limit: number): number[][] {
  return list(row, true).map((p) =>
    list(p).map((x) => {
      if (
        typeof x !== 'number' ||
        !Number.isSafeInteger(x) ||
        x < 0 ||
        x >= limit
      ) {
        throw new Error('Invalid proof reference');
      }

      return x;
    }),
  );
}

/**
 * Read the optional ledger and reject repeated records.
 * @param text UTF-8 document contents
 * @returns Exact exceptions with reasons
 */
export function exceptions(text: string): Known[] {
  try {
    const doc = object(data(text).value, ['version', 'known']);
    if (doc.version !== 1) {
      throw new Error('Expected version 1');
    }
    const seen = new Set<string>();

    return list(doc.known, true).map((item) => {
      const row = object(
        item,
        'broken' in object(item)
          ? ['id', 'reason', 'broken']
          : ['id', 'reason', 'setAside', 'contradiction'],
      );
      const id = slug(row.id);
      const reason = string(row.reason);
      if (seen.has(id)) {
        throw new Error('Repeated exception ' + id);
      }
      seen.add(id);
      if ('broken' in row) {
        const m = object(row.broken, ['rule', 'premises', 'expected']);

        return {
          id,
          reason,
          broken: {
            rule: key(m.rule),
            premises: list(m.premises).map((p) => list(p).map(fact)),
            expected: m.expected === null ? null : fact(m.expected),
          },
        };
      }
      const p = object(row.contradiction, ['rule', 'steps', 'via']);
      const steps = list(p.steps).map((value, i) => {
        const s = object(value, ['fact', 'rule', 'via']);

        return { rule: key(s.rule), fact: fact(s.fact), via: via(s.via, i) };
      });

      return {
        id,
        reason,
        setAside: key(row.setAside),
        contradiction: {
          steps,
          rule: key(p.rule),
          via: via(p.via, steps.length),
        },
      };
    });
  } catch (error) {
    throw new Problem('invalid-known', String(error), {
      path: 'alignment.known.yaml',
      line: null,
    });
  }
}
