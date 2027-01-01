import { sourceHash } from '../document/generated';
import { meaning } from '../document/meaning';
import { object, parseEntry, string } from '../rule/index';

import { blocks, splitDecisions } from './segments';

import type { Generated, Segment } from '../document/generated';

import type { Generate } from './compile';

type Inputs = Parameters<Generate>[1];
type Outputs = Awaited<ReturnType<Generate>>;
type Answer = Pick<Generated, 'checks' | 'review'>;
type Part = { source: string; model: string; answer: Answer | number };

// Never send the old snapshot to the provider. Reuse a segment only at
// Markdown boundaries and only when its entire byte sequence still matches.
const unchanged = (source: string, prior: Generated): Map<number, Part> => {
  const starts = new Set<number>();
  let position = 0;
  for (const block of blocks(source)) {
    starts.add(position);
    position += block.length;
  }
  starts.add(position);
  const found = new Map<number, Part>();
  const byId = new Map(
    prior.checks.map((value) => {
      const check = object(value);

      return [string(check.id), check];
    }),
  );
  let count = 0;
  let notes = 0;
  for (const s of prior.segments!) {
    const checks = prior.checks.slice(count, count + s.checks);
    // A later passage can survive an edit that removes the first occurrence.
    for (const { id, states } of s.repeats ?? []) {
      checks.push({ ...byId.get(id), states });
    }
    const review = prior.review.slice(notes, notes + s.notes);
    count += s.checks;
    notes += s.notes;
    for (const start of starts) {
      if (!starts.has(start + s.length)) {
        continue;
      }
      const candidate = source.slice(start, start + s.length);
      if (
        sourceHash(candidate) === s.hash &&
        (found.get(start)?.source.length ?? 0) < s.length
      ) {
        found.set(start, {
          source: candidate,
          model: s.model,
          answer: { checks, review },
        });
      }
    }
  }

  return found;
};

// Defer malformed candidates to the snapshot validator, which can report
// the document and the original error. Never let a bad candidate disappear.
const identify = (
  value: unknown,
): { id: string; states: string; key: string } | undefined => {
  try {
    const entry = parseEntry(value);

    return { id: entry.id, states: entry.states, key: meaning(entry) };
  } catch {
    return undefined;
  }
};

const gather = (
  id: string,
  parts: Part[],
  results: Outputs,
): Outputs[number] => {
  const checks: unknown[] = [];
  const review: string[] = [];
  const seen = new Map<string, string>();
  const segments = parts.map(({ source, model, answer }) => {
    const row = typeof answer === 'number' ? results[answer]! : answer;
    const repeats: NonNullable<Segment['repeats']> = [];
    const start = checks.length;
    for (const value of row.checks) {
      const entry = identify(value);
      if (entry) {
        const prior = seen.get(entry.key);
        if (prior) {
          repeats.push({ id: prior, states: entry.states });
          continue;
        }
        seen.set(entry.key, entry.id);
      }
      checks.push(value);
    }
    review.push(...row.review);

    return {
      length: source.length,
      hash: sourceHash(source),
      model,
      checks: checks.length - start,
      notes: row.review.length,
      ...(repeats.length > 0 && { repeats }),
    };
  });

  const sent = parts.filter(({ answer }) => typeof answer === 'number').length;

  return {
    id,
    checks,
    review,
    ...(sent !== 1 && { sent }),
    ...((parts.length > 1 || segments[0]?.repeats) && { segments }),
  };
};

/**
 * Split changed text and put returned clauses back in document order.
 * @param key Authoring credential used only for boundary classification
 * @param model Translator for new input
 * @param inputs Documents whose full hash changed
 * @returns Uncached passages and a merger for their answers
 */
export async function passages(
  key: string,
  model: string,
  inputs: Inputs,
): Promise<{ fresh: Inputs; combine: (results: Outputs) => Outputs }> {
  const fresh: Inputs = [];
  const documents = new Map<string, Part[]>();
  for (const { source, id, previous } of inputs) {
    const parts: Part[] = [];
    const add = async (text: string): Promise<void> => {
      if (!text) {
        return;
      }
      for (const piece of await splitDecisions(key, text)) {
        const index = fresh.length;
        parts.push({ source: piece, model, answer: index });
        fresh.push({ id: String(index), source: piece });
      }
    };
    let offset = 0;
    if (previous) {
      const matches = unchanged(source, previous);
      for (const start of [...matches.keys()].sort((a, b) => a - b)) {
        if (start < offset) {
          continue;
        }
        const match = matches.get(start)!;
        await add(source.slice(offset, start));
        parts.push(match);
        offset = start + match.source.length;
      }
    }
    await add(source.slice(offset));
    documents.set(id, parts);
  }

  return {
    fresh,
    combine: (results) =>
      [...documents].map(([id, parts]) => gather(id, parts, results)),
  };
}
