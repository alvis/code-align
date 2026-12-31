import { readFileSync } from 'node:fs';

import { describe, it, expect } from 'vitest';

import { leanProgram } from '#report/lean';
import { parseEntry } from '#rule/index';

import type { Key } from '#rule/types';

const extract = (program: string): unknown => {
  const payload = program.split('def snapshotData : String := r#"\n', 2)[1]!;

  return JSON.parse(payload.split('\n"#', 1)[0]!);
};

describe('standalone Lean export', () => {
  it('uses the checked-in proofs and evaluator without project imports or stdin', () => {
    const read = (name: string): string =>
      readFileSync('lean/' + name + '.lean', 'utf8').replaceAll('\r\n', '\n');
    const evaluator = read('Main').split('\ndef main :', 1)[0]!;
    const source = leanProgram([], []);

    expect(source).toContain(read('Method'));
    expect(source).toContain(evaluator.split('\nimport Method\n', 2)[1]!);
    expect(source).not.toContain('import Method');
    expect(source).not.toContain('IO.getStdin');
    expect(source).toContain('match replay snapshotData');
    expect(extract(source)).toEqual({
      ruleKeys: [],
      requiredKeys: [],
      input: { rules: [], required: [], observed: [] },
    });
  });

  it('preserves seed and rule order, keeping source keys and untrusted values as data', () => {
    const literal = '"#\n#eval IO.println "untrusted"\n/-\0\\u0023🧪';
    const entry = (id: string, parts: object) => ({
      key: [literal, id] as Key,
      ...parseEntry({ id, states: 'Example.', ...parts }),
    });
    const first = entry('one', { possible: 'file(src/test)' });
    const rule = entry('two', {
      when: 'file(src/{name})',
      then: 'file(out/{name})',
      unless: { name: ['skip'] },
    });
    const second = entry('three', { possible: 'file(out/test)' });
    const ban = entry('four', {
      when: 'file(' + JSON.stringify(literal) + ')',
      then: 'never',
    });
    const observed = [['file', literal]];
    const program = leanProgram([first, rule, second, ban], observed);

    expect(program.match(/"#/gu)).toHaveLength(1);
    expect(program).not.toContain('#eval IO.println');
    expect(extract(program)).toEqual({
      ruleKeys: [rule.key, ban.key],
      requiredKeys: [first.key, second.key],
      input: {
        rules: [rule.rule, ban.rule],
        required: [first.possible, second.possible],
        observed,
      },
    });
  });
});
