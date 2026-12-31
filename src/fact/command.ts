import { execFileSync } from 'node:child_process';

import { data } from '../rule/data';
import { list, object, pathName, Problem } from '../rule/index';

import { read, maxOutput } from './files';

import type { Add } from './files';

const location = (
  row: Record<string, unknown>,
  root: string,
  lines: Map<string, number>,
): { path: string | undefined; line: unknown } => {
  const path = 'path' in row ? pathName(row.path) : undefined;
  if (path && !lines.has(path)) {
    lines.set(path, read(root, path).split('\n').length);
  }
  const line = row.line;
  if (
    'line' in row &&
    (!path ||
      typeof line !== 'number' ||
      !Number.isSafeInteger(line) ||
      line < 1 ||
      line > lines.get(path)!)
  ) {
    throw new Error('Invalid fact location');
  }

  return { path, line };
};
/**
 * Run the configured command without a shell and validate its entire response.
 * @param root Absolute Git working directory
 * @param command Selected command
 * @param command.argv Executable followed by literal arguments
 * @param command.relations Declared output arities
 * @param add Receives each observation and its location
 */
export function collectCommand(
  root: string,
  command: { argv: string[]; relations: Record<string, number> },
  add: Add,
): void {
  let text: string;
  try {
    const output = execFileSync(command.argv[0]!, command.argv.slice(1), {
      cwd: root,
      env: { ...process.env, OPENAI_API_KEY: undefined },
      stdio: 'pipe',
      maxBuffer: maxOutput,
    });
    text = new TextDecoder('utf-8', { fatal: true }).decode(output);
  } catch (error) {
    throw new Problem('command-failed', String(error));
  }
  try {
    const doc = object(data(text, true).value, ['schemaVersion', 'relations']);
    if (doc.schemaVersion !== 1) {
      throw new Error('Expected schemaVersion 1');
    }
    const rows = object(doc.relations, Object.keys(command.relations));
    const lines = new Map<string, number>();
    for (const [name, arity] of Object.entries(command.relations)) {
      if (!Object.hasOwn(rows, name)) {
        throw new Error('Missing relation ' + name);
      }
      for (const item of list(rows[name], true)) {
        const row = object(item, ['values', 'path', 'line']);
        const values = list(row.values);
        if (
          values.length !== arity ||
          values.some((v) => typeof v !== 'string' || !v.isWellFormed())
        ) {
          throw new Error('Invalid ' + name + '/' + arity + ' tuple');
        }
        const { path, line } = location(row, root, lines);
        add([name, ...(values as string[])], path, line as number | undefined);
      }
    }
  } catch (error) {
    throw new Problem('invalid-facts', String(error));
  }
}
