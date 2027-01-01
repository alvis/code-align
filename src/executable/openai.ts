import { createHash } from 'node:crypto';

import { list, object, Problem, string } from '../rule/index';

import { normalizeExpression } from './normalize';
import { passages } from './passages';
import { requestBody } from './prompt';

import type { Generate } from './compile';

type Inputs = Parameters<Generate>[1];
type Outputs = Awaited<ReturnType<Generate>>;

const check = (value: unknown): unknown => {
  const row = object(value, ['quote', 'when', 'then', 'unless']);
  const states = string(row.quote);
  const unless = list(row.unless, true).map((item) => {
    const guard = object(item, ['name', 'values']);

    return { [string(guard.name)]: list(guard.values).map(string) };
  });
  const { when, then } = normalizeExpression(
    {
      when: list(row.when, true).map(string),
      then: string(row.then),
      unless,
    },
    states,
  );
  if (when.length === 0 && unless.length > 0) {
    throw new Error('A possibility cannot have exceptions');
  }
  const expression =
    when.length > 0
      ? { when, then, ...(unless.length > 0 && { unless }) }
      : { possible: then };
  const idLength = 16;
  const id =
    'generated-' +
    createHash('sha256')
      .update(JSON.stringify(expression))
      .digest('hex')
      .slice(0, idLength);

  return { id, states, ...expression };
};

/**
 * Decode constrained data. Only the local rule parser can compile it.
 * @param raw Parsed structured output
 * @returns Source-linked candidates and remaining review notes
 */
export function decode(raw: unknown): Outputs {
  return list(object(raw, ['decisions']).decisions).map((value) => {
    const row = object(value, ['id', 'checks', 'review']);
    const note = row.review === '' ? [] : [string(row.review)];

    return {
      id: string(row.id),
      checks: list(row.checks, true).map(check),
      review: note,
    };
  });
}

const maxCharacters = 26_000;
const maxItems = 12;
const timeout = 360_000;

/**
 * Group fresh passages without splitting a semantic unit.
 * @param inputs Source text and opaque identifiers
 * @returns Request groups in source order
 */
function batches(inputs: Inputs): Inputs[] {
  const groups: Inputs[] = [];
  let batch: Inputs = [];
  let chars = 0;
  for (const item of inputs) {
    if (
      batch.length === 0 ||
      chars + item.source.length > maxCharacters ||
      batch.length >= maxItems
    ) {
      batch = [];
      groups.push(batch);
      chars = 0;
    }
    batch.push(item);
    chars += item.source.length;
  }

  return groups;
}

const send = async (key: string, payload: string): Promise<Outputs> => {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + key,
      'Content-Type': 'application/json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    body: payload,
  });
  if (!response.ok) {
    throw new Problem(
      'unreadable-source',
      'OpenAI returned HTTP ' +
        response.status +
        '. Check model access and API limits.',
    );
  }
  const result = object(await response.json());
  if (result.status !== 'completed') {
    throw new Error('Incomplete response');
  }
  const contents = list(result.output)
    .map((item) => object(item))
    .filter((item) => item.type === 'message')
    .flatMap((item) => list(item.content))
    .map((item) => object(item));
  if (contents.length !== 1 || contents[0]!.type !== 'output_text') {
    throw new Error('Expected a single translation');
  }

  return decode(JSON.parse(string(contents[0]!.text)));
};

/**
 * Request high-effort proposals only for the cache misses supplied by compile.
 * @param model OpenAI model identifier
 * @param inputs Changed sources only
 * @param catalog Declared relation signatures
 * @returns Untrusted clauses for local syntax and source checks
 */
export const generate: Generate = async (model, inputs, catalog) => {
  const key = process.env.OPENAI_API_KEY;
  if (!key?.trim()) {
    throw new Problem(
      'invalid-config',
      'Set OPENAI_API_KEY for code-align compile.',
    );
  }
  try {
    const { fresh, combine } = await passages(key, model, inputs);
    const results: Outputs = [];
    for (const group of batches(fresh)) {
      const ask = async (items: Inputs): Promise<Outputs> =>
        send(key, JSON.stringify(requestBody(model, items, catalog)));
      const rows = await ask(group);
      // A completed response can still omit an ID. Retry only those omissions
      // once, never a duplicate, a reordered result or an ambiguous failure.
      const found = new Map(rows.map((row) => [row.id, row]));
      const returned = group.filter(({ id }) => found.has(id));
      if (
        rows.length !== returned.length ||
        rows.some((row, index) => row.id !== returned[index]!.id)
      ) {
        throw new Error('Mismatched response');
      }
      const missing = group.filter(({ id }) => !found.has(id));
      if (missing.length > 0) {
        const retry = await ask(missing);
        if (
          retry.length !== missing.length ||
          retry.some((row, index) => row.id !== missing[index]!.id)
        ) {
          throw new Error('Incomplete retry');
        }
        for (const row of retry) {
          found.set(row.id, row);
        }
      }
      results.push(...group.map(({ id }) => found.get(id)!));
    }

    return combine(results);
  } catch (error) {
    if (error instanceof Problem) {
      throw error;
    }
    throw new Problem(
      'unreadable-source',
      'OpenAI request failed or returned an incomplete or invalid translation. The existing snapshot is unchanged.',
    );
  }
};
