import { ExitCode } from '@stricli/core';
import { afterEach, expect, it, vi } from 'vitest';

import { entry } from '#executable/entry';

import { repository } from '../repository';

const { question, close } = vi.hoisted(() => ({
  question: vi.fn().mockResolvedValue('whole'),
  close: vi.fn(),
}));
vi.mock('node:readline/promises', () => ({
  createInterface: () => ({ question, close }),
}));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();

  return {
    ...fs,
    readFileSync: (...args: Parameters<typeof fs.readFileSync>) =>
      args[0] === 0 ? 'partial\n' : fs.readFileSync(...args),
  };
});
const previous = process.exitCode;
const argv = process.argv;
const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const interactive = (value: boolean) =>
  Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value });
afterEach(() => {
  vi.restoreAllMocks();
  process.argv = argv;
  process.exitCode = previous;
  if (tty) {
    Object.defineProperty(process.stdin, 'isTTY', tty);
  } else {
    Reflect.deleteProperty(process.stdin, 'isTTY');
  }
});
function shell() {
  const repo = repository();
  process.exitCode = 0;
  vi.spyOn(process, 'cwd').mockReturnValue(repo.root);
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

  return { ...repo, out, err };
}
it('uses Stricli for help, version and usage errors', async () => {
  const { out } = shell();
  await entry(['--help']);
  expect(out.mock.calls.flat().join('')).toContain('code-align');
  await entry(['--version']);
  expect(out.mock.calls.flat().join('')).toContain('0.0.0');
  await entry([]);
  expect(process.exitCode).toBe(ExitCode.UnknownCommand);
  await entry(['check', '--format', 'xml']);
  expect(process.exitCode).toBeLessThan(0);
  process.exitCode = ExitCode.CommandRunError;
  await expect(entry(['--help'])).rejects.toThrow('unexpectedly');
});
it('prompts interactively, supports piping choices and preserves thrown errors', async () => {
  const { out } = shell();
  interactive(true);
  question.mockResolvedValue('whole');
  await entry(['init']);
  expect(question).toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
  interactive(false);
  await expect(entry(['init'])).rejects.toThrow('already exists');
  await entry(['init', '--force']);
  expect(out).toHaveBeenCalledWith(
    expect.stringContaining('Created alignment.config.ts'),
  );
});
it('separates report, failure and crash statuses at the process boundary', async () => {
  const { write, out, err, run } = shell();
  const main = async (...args: string[]) => {
    process.argv = [...argv.slice(0, 2), ...args];
    vi.resetModules();
    await import('#executable/index');
  };
  write(
    'alignment.config.ts',
    'export default {decisions:["*.md"],replacement:"whole",sources:{file:true}}',
  );
  write(
    'Guide.md',
    'Never commit secrets.\n\n## Checks\n~~~yaml\nchecks:\n  - id: secrets\n    states: Never commit secrets.\n    when: file(secret)\n    then: never\n~~~',
  );
  await main('list');
  expect(out).toHaveBeenCalledWith(expect.stringContaining('Guide.md#secrets'));
  expect(process.exitCode).toBe(0);
  write('secret', '');
  run('add', 'secret');
  await entry(['facts', 'file']);
  expect(out).toHaveBeenCalledWith(expect.stringContaining('file(secret)'));
  await main('check', '--format=json');
  expect(process.exitCode).toBe(1);
  expect(out).toHaveBeenCalledWith(expect.stringContaining('"exitCode":1'));
  process.exitCode = 0;
  await main('check', '--base', 'no-such-revision', '--format', 'json');
  expect(process.exitCode).toBe(2);
  expect(err).toHaveBeenCalledWith(
    expect.stringContaining('"code":"invalid-base"'),
  );
}, 15_000);

it('exports decisions and optionally includes observed facts without running Lean', async () => {
  const { write, run, out } = shell();
  write(
    'alignment.config.ts',
    'export default {decisions:["*.md"],replacement:"partial",sources:{file:true}}',
  );
  write('guide.md', 'Keep reviews brief.');
  await expect(entry(['lean'])).rejects.toMatchObject({ code: 'no-rules' });
  write('guide.md', 'Files matching outputs/** are forbidden.');
  write('outputs/real', '');
  run('add', '.');
  expect(await entry(['lean'])).toBe(0);
  expect(out.mock.calls.at(-1)?.[0]).toContain('-- Decisions only.');
  expect(await entry(['lean', '--with-facts'])).toBe(0);
  expect(out.mock.calls.at(-1)?.[0]).toContain('-- Includes observed facts.');
  expect(out.mock.calls.at(-1)?.[0]).toContain('consistent_iff');
  expect(out.mock.calls.at(-1)?.[0]).not.toEqual(out.mock.calls.at(-2)?.[0]);
  write(
    'guide.md',
    'This has changed.\n\n## Checks\n~~~yaml\nchecks:\n  - id: avoid\n    states: These words are gone.\n    when: file(outputs/**)\n    then: never\n~~~',
  );
  await expect(entry(['lean'])).rejects.toMatchObject({
    code: 'outdated-quote',
  });
}, 15_000);

it('calls the model only for new decision text and replays approved data offline', async () => {
  const { out, write, run } = shell();
  const source = 'Keep internal modules isolated.';
  write(
    'alignment.config.ts',
    'if(process.env.OPENAI_API_KEY)throw new Error("key inherited"); export default { decisions:["*.md"], replacement:"whole",sources:{file:true} }',
  );
  write('guide.md', source);
  const request = vi.fn().mockResolvedValue(
    Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                decisions: [
                  {
                    id: '0',
                    review: '',
                    checks: [
                      {
                        quote: source,
                        when: ['file(output/**)'],
                        then: 'never',
                        unless: [],
                      },
                    ],
                  },
                ],
              }),
            },
          ],
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', request);
  vi.stubEnv('OPENAI_API_KEY', 'test-credential');
  try {
    expect(await entry(['compile', '--model', 'gpt-example'])).toBe(0);
    expect(request).toHaveBeenCalledTimes(1);
    vi.stubEnv('OPENAI_API_KEY', undefined);
    write('output/data.ts', '');
    run('add', '.');
    expect(await entry(['compile'])).toBe(0);
    expect(out.mock.calls.at(-1)?.[0]).toContain('new model inputs 0');
    expect(await entry(['check'])).toBe(1);
    expect(out.mock.calls.at(-1)?.[0]).toContain('output/data.ts');
    expect(await entry(['lean', '--with-facts'])).toBe(0);
    expect(out.mock.calls.at(-1)?.[0]).toContain('generated-');
    write('guide.md', source + ' Changed.');
    await expect(entry(['check'])).rejects.toThrow('compile');
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}, 20_000);
