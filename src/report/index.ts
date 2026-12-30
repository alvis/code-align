import type { At, Evidence, Fact, Key, Report, Finding } from '#rule/types';

const where = (at: At): string => at.path + (at.line ? ':' + at.line : '');
const label = (key: Key): string => key.join('#');
const fact = ([name, ...args]: Fact): string =>
  name +
  '(' +
  args
    .map((arg) => (/^[\w.@$~%:#=/-]+$/.test(arg) ? arg : JSON.stringify(arg)))
    .join(', ') +
  ')';
const evidenceLine = (e: Evidence): string =>
  fact(e.fact) +
  (e.locations.length > 0 ? ' · ' + e.locations.map(where).join(', ') : '');

const hex = 16;
const digits = 4;
const indentWidth = 4;
const indent = ' '.repeat(indentWidth);
type Describe = (key: Key) => string;
interface Output {
  lines: string[];
  describe: Describe;
  report: Report;
}
const summary = (changes: Report['changes'], lines: string[]): void => {
  const count = (n: number, noun: string): string =>
    n + ' ' + noun + (n === 1 ? '' : 's');
  if (!changes) {
    return;
  }

  lines.push(
    count(changes.paths.length, 'file') +
      ' changed · ' +
      count(changes.affected.length, 'check') +
      ' in scope · ' +
      count(changes.introduced.length, 'new finding') +
      ' · ' +
      changes.existing.length +
      ' existing',
  );
  for (const key of changes.affected) {
    lines.push('In scope · ' + label(key));
  }
  for (const m of changes.manual) {
    lines.push('Review · ' + m.path + ' “' + m.sentence + '”');
  }
};
const listRules = (
  doc: Report['documents'][number],
  { report, lines, describe }: Output,
): void => {
  lines.push(
    doc.path +
      ' · ' +
      (doc.active ? 'active' : 'inactive') +
      (doc.status ? ' (' + doc.status + ')' : ''),
  );
  for (const r of report.rules) {
    if (r.key[0] === doc.path) {
      lines.push(
        '  ' + r.state + ' · ' + describe(r.key),
        indent + r.expression,
      );
    }
  }
};
const documents = (
  { report, lines, describe }: Output,
  command: string,
): void => {
  const { changes } = report;
  for (const doc of report.documents) {
    if (command === 'list') {
      listRules(doc, { report, lines, describe });
    }
    if (!changes && command !== 'facts' && (doc.active || command === 'list')) {
      for (const quote of doc.unchecked) {
        lines.push('Review · ' + doc.path + ' “' + quote + '”');
      }
    }
  }
};
const proofLines = (
  f: Extract<Finding, { proof: unknown }>,
  prefix: string,
  { lines, describe }: Output,
): void => {
  lines.push(prefix + 'Contradiction');
  const using = (via: number[][]): string =>
    via.length > 0
      ? ' using ' +
        via
          .map((branch) => branch.map((n) => '[' + (n + 1) + ']').join(' → '))
          .join(', ')
      : '';
  for (const [j, s] of f.proof.steps.entries()) {
    lines.push(
      '  [' +
        (j + 1) +
        '] ' +
        fact(s.fact) +
        (s.via.length > 0 ? ' required by ' : ' must stay possible · ') +
        describe(s.rule) +
        using(s.via),
    );
  }
  lines.push('  forbidden by ' + describe(f.proof.rule) + using(f.proof.via));
};
const breach = (
  f: Extract<Finding, { match: unknown }>,
  prefix: string,
  { lines, describe }: Output,
): void => {
  lines.push(prefix + 'Broken rule · ' + describe(f.match.rule));
  for (const e of f.evidence) {
    lines.push('  ' + evidenceLine(e));
  }
  if (f.code === 'loop') {
    lines.push(
      '  Loop · ' +
        f.match.premises
          .filter((p) => p[0]![1] === p.at(-1)![2])
          .map((p) => [p[0]![1], ...p.map((edge) => edge[2])].join(' → '))
          .join(', '),
    );
  }
  if (f.match.expected) {
    lines.push('  Missing · ' + fact(f.match.expected));
  }
};
const changeLabel = (changes: Report['changes'], i: number): string => {
  const status = changes
    ? changes.introduced.includes(i)
      ? 'New · '
      : changes.existing.includes(i)
        ? 'Existing · '
        : 'Unclassified · '
    : '';

  return status;
};
const finding = (f: Finding, i: number, output: Output): void => {
  const {
    lines,
    report: { changes },
  } = output;

  const prefix =
    changeLabel(changes, i) +
    ('known' in f && f.known
      ? 'Known · ' + f.known.id + ' · ' + f.known.reason + ' · '
      : '');
  if ('proof' in f) {
    proofLines(f, prefix, output);
  } else if ('match' in f) {
    breach(f, prefix, output);
  } else {
    lines.push(
      prefix +
        f.code +
        ' · ' +
        (f.at ? where(f.at) + ' · ' : '') +
        (f.rule ? label(f.rule) + ' · ' : '') +
        f.message +
        (f.record ? ' · ' + f.record.reason : ''),
    );
  }
};

const warnings = ({ report, lines }: Output): void => {
  for (const w of report.warnings) {
    lines.push(
      'Warning · ' +
        (w.rule ? label(w.rule) + ' · ' : w.at ? where(w.at) + ' · ' : '') +
        w.message,
    );
  }
  for (const u of report.unseen) {
    lines.push('Unseen · ' + where(u.at) + ' · ' + u.expression);
  }
};
/**
 * Format a command result and escape terminal control characters.
 * @param report Completed check result
 * @param format Requested output encoding
 * @param view Command-specific display options
 * @param view.command Selected subcommand
 * @param view.facts Observations requested for display
 * @returns Report for standard output
 */
export function render(
  report: Report,
  format: 'json' | 'markdown' | 'text',
  view: { command: string; facts: Evidence[] },
): string {
  const { command, facts } = view;
  if (format === 'json') {
    return JSON.stringify(report);
  }
  const lines: string[] = [];
  const { changes } = report;
  const describe = (key: Key): string => {
    const entry = report.rules.find((r) => label(r.key) === label(key));

    return label(key) + (entry ? ' “' + entry.states + '”' : '');
  };
  const output = { report, describe, lines };
  summary(changes, lines);
  if (command === 'facts') {
    for (const e of facts) {
      lines.push(evidenceLine(e));
    }
  }
  documents(output, command);
  for (const { rule, known } of report.suspended) {
    lines.push(
      'Suspended · ' + describe(rule) + ' · ' + known.id + ' · ' + known.reason,
    );
  }
  report.findings.forEach((f, i) => finding(f, i, output));
  warnings(output);
  if (command === 'check') {
    lines.push(report.exitCode ? 'Check failed' : 'Check passed');
  }
  const text = lines
    .join('\n')
    .replaceAll(
      /(?!\n)\p{Cc}/gu,
      (c) =>
        String.raw`\u` + c.codePointAt(0)!.toString(hex).padStart(digits, '0'),
    );

  return format === 'markdown'
    ? '## Code alignment\n\n' +
        text
          .split('\n')
          .map((line) => indent + line)
          .join('\n')
    : text;
}
