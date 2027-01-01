import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { lockPath, parseLock, replay, sourceHash } from '#document/generated';
import { compile } from '#executable/compile';
import { generate } from '#executable/openai';
import { splitDecisions } from '#executable/segments';

import { repository } from '../repository';

import type { Generated } from '#document/generated';

const key = 'test-key';
const model = 'gpt-fixture';
const catalog = new Map([['file', 1]]);
const path = 'Policy.md';
const send = vi.fn();

beforeEach(() => {
  send.mockReset();
  vi.stubEnv('OPENAI_API_KEY', key);
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const payload = (call: number) => JSON.parse(send.mock.calls[call]![1].body);
const boundaries = (...probabilities: number[]) =>
  Response.json({
    answers: probabilities.map((probability, i) => ({
      name: 'break_' + (i + 1),
      type: 'predicate',
      probability,
    })),
  });
const result = (...rules: Array<[string, string]>) => {
  const decisions = rules.map(([text, folder], i) => ({
    id: String(i),
    review: 'Review ' + folder,
    checks: [
      {
        quote: text.trim(),
        when: ['file(' + folder + '/**)'],
        then: 'never',
        unless: [],
      },
    ],
  }));

  return Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify({ decisions }) }],
      },
    ],
  });
};
const setup = () => {
  const repo = repository();
  repo.write(
    'alignment.config.ts',
    'export default ' +
      JSON.stringify({
        decisions: ['*.md'],
        replacement: 'partial',
        sources: { file: true },
      }),
  );
  const raw = () => readFileSync(resolve(repo.root, lockPath), 'utf8');
  const record = () => parseLock(raw()).documents[0]!;

  return { ...repo, raw, record };
};
const segment = (text: string, checks = 1, notes = 1) => ({
  length: text.length,
  hash: sourceHash(text),
  model,
  checks,
  notes,
});

it('keeps headings, lead-ins, nested lists, code fences and tables intact at verbatim Markdown boundaries', async () => {
  const pieces = [
    '# Équipe 🚦\r\n\r\nKeep this example:\r\n\r\n~~~ts\r\ncall()\r\n\r\n/* x */\r\n~~~\r\n\r\n',
    '## Checklist\r\n\r\nRequirements:\r\n\r\n- Start\r\n  - nested\r\n',
    '- Finish\r\n\r\n',
    'Review the table.\r\n\r\n',
    '| Step | End |\r\n| ---- | --- |\r\n| one | two |\r\n',
  ];
  const source = pieces.join('');
  send.mockResolvedValueOnce(boundaries(0.85, 0.849, 0, 1));
  const split = await splitDecisions(key, source);
  expect(split).toEqual([pieces[0], pieces.slice(1, 4).join(''), pieces[4]]);
  expect(split.join('')).toBe(source);
  expect(send).toHaveBeenCalledExactlyOnceWith(
    'https://api.openai.com/v1/decisions',
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
    }),
  );
  expect(payload(0)).toMatchObject({
    model: 'gpt-6-luna',
    input: [
      {
        role: 'user',
        content: [
          {
            type: 'input_json',
            data: pieces.map((text, index) => ({ index, text })),
          },
        ],
      },
    ],
    questions: pieces.slice(1).map((_, i) => ({
      type: 'predicate',
      name: 'break_' + (i + 1),
      instructions: expect.any(String),
    })),
  });
});

it('shares one intact block across request windows and evaluates each gap once', async () => {
  const pieces = Array.from({ length: 131 }, (_, i) => 'Rule ' + i + '.\n\n');
  send
    .mockResolvedValueOnce(boundaries(...Array<number>(128).fill(1)))
    .mockResolvedValueOnce(boundaries(0, 1));
  expect(await splitDecisions(key, pieces.join(''))).toEqual([
    ...pieces.slice(0, 128),
    pieces.slice(128, 130).join(''),
    pieces[130],
  ]);
  expect(payload(0).questions).toHaveLength(128);
  expect(payload(1).input[0].content[0].data).toEqual(
    pieces.slice(128).map((text, index) => ({ text, index })),
  );
  const long = 'Example.\n\n~~~\n' + 'x'.repeat(24_000) + '\n~~~\n\n';
  const sections = ['First.\n\n', long, 'Last.'];
  send
    .mockResolvedValueOnce(boundaries(1))
    .mockResolvedValueOnce(boundaries(1));
  expect(await splitDecisions(key, sections.join(''))).toEqual(sections);
  expect(payload(2).input[0].content[0].data[1].text).toBe(long);
  expect(payload(3).input[0].content[0].data[0].text).toBe(long);
  expect(send).toHaveBeenCalledTimes(4);
});

it('does not classify a single block or whitespace', async () => {
  for (const source of ['', '  \n', '## Topic\n\nOne policy.']) {
    expect(await splitDecisions(key, source)).toEqual([source]);
  }
  expect(send).not.toHaveBeenCalled();
});

it('rejects missing, reordered, refused or malformed answers before translation and keeps provider errors private', async () => {
  const source = 'One.\n\nTwo.\n\nThree.';
  const call = async () => generate(model, [{ id: '0', source }], catalog);
  send.mockResolvedValueOnce(new Response(key, { status: 403 }));
  await expect(call()).rejects.toThrow(
    /^OpenAI Decisions returned HTTP 403\. Check model access and API limits\.$/,
  );
  send.mockResolvedValueOnce(boundaries(1));
  await expect(splitDecisions(key, source)).rejects.toThrow(
    'Incomplete boundary decisions',
  );
  const first = { type: 'predicate', probability: 1, name: 'break_1' };
  const second = { ...first, name: 'break_2' };
  for (const answers of [
    [second, first],
    [first, { ...second, type: 'refusal' }],
    [first, { ...second, probability: '1' }],
    [first, { ...second, probability: -0.01 }],
    [first, { ...second, probability: 1.1 }],
  ]) {
    send.mockResolvedValueOnce(Response.json({ answers }));
    await expect(splitDecisions(key, source)).rejects.toThrow(
      'Invalid boundary decision',
    );
  }
  send.mockResolvedValueOnce(Response.json({ refusal: key }));
  await expect(call()).rejects.toThrow(
    /^OpenAI request failed or returned an incomplete or invalid translation\. The existing snapshot is unchanged\.$/,
  );
  expect(
    send.mock.calls.every(
      ([url]) => url === 'https://api.openai.com/v1/decisions',
    ),
  ).toBe(true);
});

const first = 'Keep generated drafts local.\n\n';
const middle = 'Leave reports out of source.\n\n';
const last = 'Build caches only in temporary folders.';
const altered = 'Leave exports out of source.\n\n';

it('only submits a changed middle passage, preserves the other checks, notes and models, and stays offline on a cache hit', async () => {
  const { root, write, raw, record } = setup();
  write(path, first + middle + last);
  send
    .mockResolvedValueOnce(boundaries(1, 1))
    .mockResolvedValueOnce(
      result([first, 'drafts'], [middle, 'reports'], [last, 'cache']),
    );
  expect(await compile(root, model, generate)).toContain('new model inputs 3');
  const initial = record();
  expect(initial.segments).toEqual([
    segment(first),
    segment(middle),
    segment(last),
  ]);
  expect(JSON.parse(payload(1).input)).toEqual(
    [first, middle, last].map((source, i) => ({ id: String(i), source })),
  );
  write(path, first + altered + last);
  send.mockResolvedValueOnce(result([altered, 'exports']));
  await compile(root, 'gpt-next', generate);
  expect(send).toHaveBeenCalledTimes(3);
  expect(JSON.parse(payload(2).input)).toEqual([{ id: '0', source: altered }]);
  expect(payload(2).model).toBe('gpt-next');
  const edited = record();
  expect(edited.segments).toEqual([
    segment(first),
    { ...segment(altered), model: 'gpt-next' },
    segment(last),
  ]);
  expect(edited.checks).toEqual([
    initial.checks[0],
    expect.objectContaining({ states: altered.trim() }),
    initial.checks[2],
  ]);
  expect(edited.review).toEqual([
    'Review drafts',
    'Review exports',
    'Review cache',
  ]);

  write(path, altered + first + last);
  expect(await compile(root, undefined, generate)).toContain(
    'new model inputs 0',
  );
  expect(record().checks).toEqual([
    edited.checks[1],
    edited.checks[0],
    edited.checks[2],
  ]);
  expect(record().review).toEqual([
    'Review exports',
    'Review drafts',
    'Review cache',
  ]);
  const unchanged = raw();
  vi.stubEnv('OPENAI_API_KEY', undefined);
  await compile(root, 'gpt-another', generate);
  expect(raw()).toBe(unchanged);
  expect(send).toHaveBeenCalledTimes(3);
}, 20_000);

it('prefers the longest overlapping cached passage and skips matches inside it', async () => {
  const whole = first + middle;
  for (const prior of [
    [whole, first, middle],
    [first, middle, whole],
  ]) {
    const previous: Generated = {
      path,
      model,
      hash: sourceHash(prior.join('')),
      effort: 'high',
      checks: [],
      review: prior.map((text) => (text === whole ? 'both' : 'one')),
      segments: prior.map((text) => segment(text, 0)),
    };
    expect(
      await generate(
        model,
        [{ id: 'document', source: whole, previous }],
        catalog,
      ),
    ).toEqual([{ id: 'document', sent: 0, checks: [], review: ['both'] }]);
  }
  expect(send).not.toHaveBeenCalled();
});

it('refuses a quote borrowed from a different passage and preserves the last good snapshot on refusals', async () => {
  const { root, write, raw } = setup();
  write(path, last);
  send.mockResolvedValueOnce(result([last, 'cache']));
  await compile(root, model, generate);
  const previous = raw();
  write(path, first + middle);
  send
    .mockResolvedValueOnce(boundaries(1))
    .mockResolvedValueOnce(result([middle, 'drafts'], [middle, 'reports']));
  await expect(compile(root, model, generate)).rejects.toThrow(
    'Invalid segment or quotation',
  );
  expect(raw()).toBe(previous);
  send.mockResolvedValueOnce(boundaries(1)).mockResolvedValueOnce(
    Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'refusal' }] }],
    }),
  );
  await expect(compile(root, model, generate)).rejects.toThrow(
    'incomplete or invalid',
  );
  expect(raw()).toBe(previous);
}, 15_000);

it('requires valid segment metadata covering exactly the source, checks and review notes during replay', () => {
  const source = first + middle;
  const old = segment(first, 0, 0);
  const tail = segment(middle, 0, 0);
  const load = (parts: unknown[]) => {
    const raw = JSON.stringify({
      version: 1,
      documents: [
        {
          path,
          hash: sourceHash(source),
          model,
          effort: 'high',
          checks: [],
          review: [],
          segments: parts,
        },
      ],
    });

    return replay(path, source, { generated: parseLock(raw).documents[0] });
  };
  for (const changes of [
    { hash: 'x' },
    { length: 0 },
    { checks: -1 },
    { notes: 1.5 },
    { notes: '1' },
  ]) {
    expect(() => load([{ ...old, ...changes }, tail])).toThrow(
      'Invalid segment metadata',
    );
  }
  expect(() => load([{ ...old, hash: sourceHash(middle) }, tail])).toThrow(
    'Invalid segment or quotation',
  );
  for (const parts of [
    [old],
    [old, { ...tail, checks: 1 }],
    [old, { ...tail, notes: 1 }],
  ]) {
    expect(() => load(parts)).toThrow('Incomplete segment coverage');
  }
  expect(load([old, tail]).active).toBe(true);
});

it('rediscovers local syntax checks when source capabilities change without retranslating saved passages', () => {
  const rule = 'Never call `legacy.start()`.';
  const source = first + rule;
  const generated: Generated = {
    path,
    hash: sourceHash(source),
    model,
    effort: 'high',
    checks: [],
    review: ['Review deployment context.'],
    segments: [segment(first, 0, 1), segment(rule, 0, 0)],
  };
  expect(replay(path, source, { catalog, generated }).entries).toEqual([]);
  const doc = replay(path, source, {
    catalog: new Map([['calls', 2]]),
    generated,
  });
  expect(doc.entries).toMatchObject([
    { states: rule, quoteLines: [3], at: { path, line: 3 } },
  ]);
  expect(doc.unchecked).toContain('Review deployment context.');
  expect(send).not.toHaveBeenCalled();
});

it('enforces one check for repeated obligations and promotes the surviving quote offline', async () => {
  const { root, write, raw, record } = setup();
  const other = 'Only keep drafts in temporary folders.';
  write(path, first + other);
  send
    .mockResolvedValueOnce(boundaries(1))
    .mockResolvedValueOnce(result([first, 'drafts'], [other, 'drafts']));
  await compile(root, model, generate);
  const initial = record();
  expect(initial.checks).toHaveLength(1);
  const { id } = initial.checks[0] as { id: string };
  expect(initial.segments).toEqual([
    segment(first),
    { ...segment(other, 0), repeats: [{ id, states: other }] },
  ]);
  const prior = raw();
  send.mockClear();
  expect(await compile(root, model, generate)).toContain('new model inputs 0');
  expect(send).not.toHaveBeenCalled();
  expect(raw()).toBe(prior);
  expect(() =>
    parseLock(prior.replace('"id": "' + id + '"', '"id": "different"')),
  ).toThrow('Unknown repeated check');
  initial.segments![1]!.repeats![0]!.states = first.trim();
  expect(() => replay(path, first + other, { generated: initial })).toThrow(
    'segment or quotation',
  );
  write(path, other);
  send.mockClear();
  expect(await compile(root, model, generate)).toContain('new model inputs 0');
  expect(send).not.toHaveBeenCalled();
  expect(record().checks).toEqual([
    { ...(initial.checks[0] as object), states: other },
  ]);
  expect(record().review).toEqual(['Review drafts']);
});

it('fails on an invented quote in a duplicate passage and leaves the snapshot untouched', async () => {
  const { root, write, raw } = setup();
  write(path, last);
  send.mockResolvedValueOnce(result([last, 'cache']));
  await compile(root, model, generate);
  const saved = raw();
  write(path, first + middle);
  send
    .mockResolvedValueOnce(boundaries(1))
    .mockResolvedValueOnce(result([first, 'drafts'], [first, 'drafts']));
  await expect(compile(root, model, generate)).rejects.toThrow(
    'segment or quotation',
  );
  expect(raw()).toBe(saved);
});
