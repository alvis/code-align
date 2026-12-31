import { afterEach, expect, it, vi } from 'vitest';

import { decode, generate } from '#executable/openai';

const proposed = {
  id: '0',
  review: 'Read the remaining notes.',
  checks: [
    {
      quote: 'Protect drafts.',
      when: ['file({user}/draft)'],
      then: 'never',
      unless: [{ name: 'user', values: ['write'] }],
    },
    {
      quote: 'Public files need a license.',
      when: ['file(public/{f})'],
      then: 'file(licenses/{f})',
      unless: [],
    },
    {
      quote: 'Allow this file.',
      when: [],
      then: 'file(public/blue)',
      unless: [],
    },
  ],
};
const output = (decisions: unknown[]) => ({
  status: 'completed',
  output: [
    { type: 'reasoning' },
    {
      type: 'message',
      content: [{ type: 'output_text', text: JSON.stringify({ decisions }) }],
    },
  ],
});
const inputs = [{ id: '0', source: 'Protect drafts.' }];
const catalog = new Map([['file', 1]]);
const call = async () => generate('gpt-example', inputs, catalog);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('sends original text with a fixed endpoint, high reasoning, a closed schema and no storage', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-credential');
  const fetch = vi.fn().mockResolvedValue(Response.json(output([proposed])));
  vi.stubGlobal('fetch', fetch);
  const [result] = await call();
  const [endpoint, request] = fetch.mock.calls[0]!;
  expect(endpoint).toBe('https://api.openai.com/v1/responses');
  expect(request).toMatchObject({
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer test-credential' },
  });
  const json = JSON.parse(request.body);
  expect(json).toMatchObject({
    store: false,
    reasoning: { effort: 'high' },
    model: 'gpt-example',
    input: JSON.stringify(inputs),
    text: {
      format: {
        type: 'json_schema',
        strict: true,
        schema: { additionalProperties: false },
      },
    },
  });
  expect(json.instructions).toContain('file/1');
  expect(request.body).not.toContain('test-credential');
  expect(result).toMatchObject({
    review: [proposed.review],
    checks: [
      {
        id: expect.stringMatching(/^generated-[a-f0-9]+$/),
        states: 'Protect drafts.',
        unless: [{ user: ['write'] }],
      },
      { when: ['file(public/{f})'], then: 'file(licenses/{f})' },
      { possible: 'file(public/blue)' },
    ],
  });
  expect(decode({ decisions: [proposed] })[0]).toEqual(result);
  expect(() =>
    decode({
      decisions: [
        { ...proposed, checks: [{ ...proposed.checks[0], when: [] }] },
      ],
    }),
  ).toThrow('exceptions');
});
it('separates large requests and validates batch identity and completeness', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-credential');
  const fetch = vi.fn(async (_url, request) => {
    const rows = JSON.parse(JSON.parse(request.body).input) as Array<{
      id: string;
    }>;

    return Response.json(
      output(rows.map(({ id }) => ({ id, checks: [], review: '' }))),
    );
  });
  vi.stubGlobal('fetch', fetch);
  const docs = Array.from({ length: 14 }, (_, index) => ({
    id: String(index),
    source: index === 13 ? 'x'.repeat(26_000) : 'Abc',
  }));
  const rows = await generate('gpt-example', docs, catalog);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(rows).toEqual(docs.map(({ id }) => ({ id, checks: [], review: [] })));
});
it('refuses to leak keys or model payloads in failures', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('OPENAI_API_KEY', undefined);
  await expect(call()).rejects.toThrow('OPENAI_API_KEY');
  expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv('OPENAI_API_KEY', 'test-credential');
  fetch.mockResolvedValueOnce(new Response('test-credential', { status: 429 }));
  await expect(call()).rejects.toThrow(
    /^OpenAI returned HTTP 429\. Check model access and API limits\.$/,
  );
  for (const result of [
    { status: 'incomplete' },
    {
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'refusal' }] }],
    },
    { status: 'completed', output: [{ type: 'reasoning' }] },
    output([{ ...proposed, id: 'wrong' }]),
    output([proposed, proposed]),
  ]) {
    fetch.mockResolvedValueOnce(Response.json(result));
    await expect(call()).rejects.toThrow('incomplete or invalid');
  }
  fetch.mockRejectedValueOnce(new Error('test-credential'));
  await expect(call()).rejects.toThrow(
    /^OpenAI request failed or returned an incomplete or invalid translation\. The existing snapshot is unchanged\.$/,
  );
});

it('retries only omitted decisions once and restores the original order', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-credential');
  const group = ['first', 'middle', 'last'].map((source, i) => ({
    source,
    id: String(i),
  }));
  const answer = (...ids: string[]) =>
    Response.json(output(ids.map((id) => ({ id, checks: [], review: '' }))));
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(answer('0', '2'))
    .mockResolvedValueOnce(answer('1'));
  vi.stubGlobal('fetch', fetch);
  const rows = await generate('gpt-example', group, catalog);
  expect(rows.map((row) => row.id)).toEqual(['0', '1', '2']);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1]![1].body).input).toEqual(
    JSON.stringify([group[1]]),
  );
  for (const retry of [answer('1'), answer('2', '1')]) {
    fetch.mockResolvedValueOnce(answer('0')).mockResolvedValueOnce(retry);
    await expect(generate('gpt-example', group, catalog)).rejects.toThrow(
      'incomplete or invalid',
    );
  }
  fetch.mockResolvedValueOnce(answer('2', '0'));
  await expect(generate('gpt-example', group, catalog)).rejects.toThrow(
    'incomplete or invalid',
  );
  expect(fetch).toHaveBeenCalledTimes(7);
});
