import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

import {
  buildApplication,
  buildCommand,
  buildRouteMap,
  ExitCode,
  run,
} from '@stricli/core';

import { render } from '../report/index';

import { exportLean, inspect } from './check';
import { initialize } from './config';

import type { CommandContext } from '@stricli/core';

interface Context extends CommandContext {
  fail: (error: unknown) => void;
  result: (text: string, exitCode: number) => void;
}
interface CheckFlags {
  base?: string;
  format?: 'text' | 'markdown' | 'json';
}
interface InitFlags {
  force?: boolean;
}
/**
 * Transfer command failures to the application boundary.
 * @param action Command handler
 * @returns Handler that records thrown values on the context
 */
function settle<F extends object, A extends ReadonlyArray<string | undefined>>(
  action: (this: Context, flags: F, ...args: A) => Promise<void>,
) {
  return async function (this: Context, flags: F, ...args: A) {
    try {
      await action.call(this, flags, ...args);
    } catch (error) {
      this.fail(error);
    }
  };
}
const init = buildCommand({
  func: settle<InitFlags, []>(async function ({ force }) {
    const prompt = 'Replacement policy (whole/partial)? ';
    let choice: string;
    if (process.stdin.isTTY) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stderr,
      });
      try {
        choice = await rl.question(prompt);
      } finally {
        rl.close();
      }
    } else {
      choice = readFileSync(0, 'utf8');
    }
    this.result(initialize(process.cwd(), choice.trim(), !!force), 0);
  }),
  parameters: {
    flags: {
      force: {
        kind: 'boolean',
        optional: true,
        brief: 'Replace existing settings and workflow',
      },
    },
  },
  docs: { brief: 'Set up decision checks and CI' },
});
/**
 * Adapt the common inspection operation to Stricli.
 * @param command Selected command
 * @returns Handler for the selected view
 */
function show(command: 'list' | 'facts' | 'check') {
  return async function (this: Context, flags: CheckFlags, relation?: string) {
    const { report, facts } = await inspect(process.cwd(), {
      command,
      base: flags.base,
      relation,
    });
    this.result(
      render(report, flags.format ?? 'text', {
        command,
        facts,
      }),
      report.exitCode,
    );
  };
}
const check = buildCommand({
  func: settle<CheckFlags, []>(show('check')),
  parameters: {
    flags: {
      base: {
        kind: 'parsed',
        parse: String,
        optional: true,
        placeholder: 'revision',
        brief: 'Compare decisions with a local revision',
      },
      format: {
        kind: 'enum',
        values: ['text', 'markdown', 'json'],
        optional: true,
        brief: 'Report format',
      },
    },
  },
  docs: { brief: 'Check decisions and code together' },
});
const list = buildCommand({
  func: settle<object, []>(show('list')),
  parameters: {},
  docs: { brief: 'Show rules and manual checks' },
});
const facts = buildCommand({
  func: settle<object, [string?]>(show('facts')),
  parameters: {
    positional: {
      kind: 'tuple',
      parameters: [
        {
          parse: String,
          optional: true,
          placeholder: 'relation',
          brief: 'Filter by relation',
        },
      ],
    },
  },
  docs: { brief: 'Inspect collected facts' },
});

interface CompileFlags {
  model?: string;
}

const compileCommand = buildCommand({
  func: settle<CompileFlags, []>(async function ({ model }) {
    const { compile } = await import('./compile');
    const { generate } = await import('./openai');
    this.result(await compile(process.cwd(), model, generate), 0);
  }),
  parameters: {
    flags: {
      model: {
        kind: 'parsed',
        parse: String,
        optional: true,
        placeholder: 'model',
        brief: 'OpenAI model for new and edited decisions',
      },
    },
  },
  docs: {
    brief: 'Send changed Markdown decisions to OpenAI and cache the checks',
  },
});

interface LeanFlags {
  withFacts?: boolean;
}
const lean = buildCommand({
  func: settle<LeanFlags, []>(async function ({ withFacts }) {
    this.result(await exportLean(process.cwd(), !!withFacts), 0);
  }),
  parameters: {
    flags: {
      withFacts: {
        kind: 'boolean',
        optional: true,
        brief: 'Embed the current checkout’s observed facts',
      },
    },
  },
  docs: { brief: 'Write the active rules as a standalone Lean program' },
});

const app = buildApplication(
  buildRouteMap({
    routes: { init, compile: compileCommand, check, facts, list, lean },
    docs: { brief: 'Check code against decisions written in Markdown' },
  }),
  {
    name: 'code-align',
    versionInfo: {
      getCurrentVersion: async () =>
        (
          JSON.parse(
            readFileSync(
              new URL('../../package.json', import.meta.url),
              'utf8',
            ),
          ) as { version: string }
        ).version,
    },
    scanner: { caseStyle: 'allow-kebab-for-camel' },
  },
);

/**
 * Run the command router and rethrow captured failures.
 * @param args Arguments after the program name
 * @returns Status of a completed check
 */
export async function entry(args: string[]): Promise<number> {
  if (args.length === 0) {
    process.exitCode = ExitCode.UnknownCommand;
  }
  let failure: { error: unknown } | undefined;
  let result = 0;
  await run(app, args, {
    process,
    fail: (error) => {
      failure = { error };
    },
    result: (text, code) => {
      result = code;
      process.stdout.write(text + '\n');
    },
  });
  if (failure) {
    throw failure.error;
  }
  if (process.exitCode === ExitCode.CommandRunError) {
    throw new Error('Command failed unexpectedly');
  }

  return result;
}
