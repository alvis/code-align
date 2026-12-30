import { Problem } from '../rule/index';

/**
 * Format a fatal diagnostic separately from completed reports.
 * @param error Failure caught at the executable boundary
 * @param args Arguments after the program name
 * @returns Text or JSON for standard error
 */
export function failure(error: unknown, args: string[]): string {
  const p =
    error instanceof Problem
      ? error
      : new Problem('unreadable-source', String(error));
  const { code, message, at, rule } = p;
  if (
    args.includes('--format=json') ||
    args[args.indexOf('--format') + 1] === 'json'
  ) {
    return JSON.stringify({
      schemaVersion: 1,
      command: 'check',
      exitCode: 2,
      error: { code, message, at, rule },
    });
  }

  return [
    code,
    at && at.path + (at.line ? ':' + at.line : ''),
    rule && '#' + rule[1],
    message,
  ]
    .filter(Boolean)
    .join(' · ');
}
