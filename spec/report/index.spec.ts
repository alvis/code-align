import { describe, it, expect } from 'vitest';

import { readDocument } from '#document/index';
import { exceptions } from '#document/known';
import { review } from '#document/revisions';
import { failure } from '#executable/error';
import { assess } from '#executable/evaluate';
import { render } from '#report/index';
import { Problem } from '#rule/index';

import type { Fact, Report, Known } from '#rule/types';

const need = { id: 'need', states: 'Allow entry.', possible: 'file(index)' };
const requireGuide = {
  id: 'guide',
  states: 'Require guide.',
  when: 'file(index)',
  then: 'file(guide)',
};
const forbid = {
  id: 'deny',
  states: 'Forbid guides.',
  when: 'file(guide)',
  then: 'never',
};
const checks = [need, requireGuide, forbid];
const seed = { id: 'old', reason: 'Migration.' };
function result(
  entries: unknown[],
  facts: Fact[] = [],
  ...metadata: [known?: Known[], unchecked?: string[]]
): Report {
  const [known = [], unchecked = []] = metadata;
  const doc = readDocument(
    'Guide.md',
    'Allow entry. Require guide. Forbid guides.\n\n## Checks\n\n~~~yaml\n' +
      JSON.stringify({ checks: entries, unchecked }) +
      '\n~~~',
  );
  const reviewed = review([doc], true, null);
  reviewed.warnings = [];
  const final = assess([doc], reviewed, {
    known,
    catalog: new Map([
      ['file', 1],
      ['edge', 2],
    ]),
    facts: facts.map((fact) => ({
      fact,
      locations: [{ path: 'file.ts', line: 7 }],
    })),
  });

  return {
    schemaVersion: 2,
    command: 'check',
    base: null,
    replacement: 'whole',
    changes: null,
    unseen: [],
    ...final,
  };
}
const text = (r: Report) => render(r, 'text', { command: 'check', facts: [] });
const read = (known: unknown[]) =>
  exceptions(JSON.stringify({ version: 1, known }));
describe('reviewable failures', () => {
  it('reports the lack of enforceable rules in every format', () => {
    const message =
      'No active rules to enforce. Run code-align list to review coverage.';
    const view = { command: 'check', facts: [] };
    for (const entries of [[], [need]]) {
      const r = result(entries);
      expect(text(r)).toBe('no-rules · ' + message + '\nCheck failed');
      expect(render(r, 'markdown', view)).toBe(
        '## Code alignment\n\n    no-rules · ' + message + '\n    Check failed',
      );
      expect(JSON.parse(render(r, 'json', view))).toMatchObject({
        schemaVersion: 2,
        exitCode: 1,
        findings: [
          { code: 'no-rules', message, at: null, rule: null, record: null },
        ],
      });
    }
    expect(result([forbid]).exitCode).toBe(0);
  });
  it('shows the exact contradiction and only suspends a named cause', () => {
    const r = result(checks);
    expect(text(r)).toBe(
      'Contradiction\n  [1] file(index) must stay possible · Guide.md#need “Allow entry.”\n  [2] file(guide) required by Guide.md#guide “Require guide.” using [1]\n  forbidden by Guide.md#deny “Forbid guides.” using [2]\nCheck failed',
    );
    const f = r.findings[0]!;
    if (!('proof' in f)) {
      throw new Error('Expected a contradiction');
    }
    const record = {
      ...seed,
      setAside: ['Guide.md', 'guide'],
      contradiction: f.proof,
    };
    const allowed = result(checks, [['file', 'index']], read([record]));
    expect(allowed.exitCode).toBe(0);
    expect(text(allowed)).toContain(
      'Suspended · Guide.md#guide “Require guide.” · old · Migration.',
    );
    expect(
      result(checks, [], read([{ ...record, setAside: ['Guide.md', 'deny'] }]))
        .exitCode,
    ).toBe(0);
    expect(
      result(checks, [], read([{ ...record, setAside: ['Guide.md', 'need'] }]))
        .exitCode,
    ).toBe(1);
    expect(
      result(
        [
          ...checks,
          {
            ...requireGuide,
            id: 'other',
            when: ['file(index)', 'file(index)'],
          },
        ],
        [],
        read([record]),
      ).findings,
    ).toHaveLength(2);
    expect(
      result(checks.slice(1), [['file', 'index']], read([record])).findings,
    ).toHaveLength(2);
    expect(() =>
      read([{ ...record, contradiction: { ...f.proof, via: [[9]] } }]),
    ).toThrow('reference');
  });
  it('retains all path edges, prints loops and preserves JSON', () => {
    const r = result(
      [{ ...forbid, when: 'edge+({p:**},{p:**})' }],
      [['edge', 'a', 'a']],
    );
    expect(text(r)).toBe(
      'Broken rule · Guide.md#deny “Forbid guides.”\n  edge(a, a) · file.ts:7\n  Loop · a → a\nWarning · Guide.md#deny · No relation shared with any possible fact.\nCheck failed',
    );
    expect(
      JSON.parse(render(r, 'json', { command: 'check', facts: [] })),
    ).toEqual(r);
    expect(render(r, 'markdown', { command: 'check', facts: [] })).toContain(
      '    Loop · a → a',
    );
  });
  it('checks each code failure independently and expires exact excuses', () => {
    const r = result(checks.slice(1), [['file', 'index']]);
    expect(text(r)).toBe(
      'Broken rule · Guide.md#guide “Require guide.”\n  file(index) · file.ts:7\n  Missing · file(guide)\nWarning · Guide.md#guide · No relation shared with any possible fact.\nWarning · Guide.md#deny · No relation shared with any possible fact.\nCheck failed',
    );
    expect(text(result([forbid], [['file', 'guide']]))).toBe(
      'Broken rule · Guide.md#deny “Forbid guides.”\n  file(guide) · file.ts:7\nWarning · Guide.md#deny · No relation shared with any possible fact.\nCheck failed',
    );
    const broken = {
      rule: ['Guide.md', 'guide'],
      premises: [[['file', 'index']]],
      expected: ['file', 'guide'],
    };
    const record = { ...seed, broken };
    const known = read([record]);
    expect(result(checks.slice(1), [['file', 'index']], known).exitCode).toBe(
      0,
    );
    expect(text(result(checks.slice(1), [], known))).toBe(
      'unused-exception · alignment.known.yaml · Guide.md#guide · Exception no longer applies: old · Migration.\nWarning · Guide.md#guide · No relation shared with any possible fact.\nWarning · Guide.md#deny · No relation shared with any possible fact.\nCheck failed',
    );
    expect(() => read([record, record])).toThrow('Repeated');
    expect(() =>
      read([{ ...record, broken: { ...broken, rule: ['x'] } }]),
    ).toThrow('document path');
    expect(() =>
      read([{ ...record, broken: { ...broken, expected: ['file'] } }]),
    ).toThrow('tuple');
    expect(() =>
      read([{ ...record, broken: { ...broken, expected: ['file', 1] } }]),
    ).toThrow('tuple');
    expect(
      read([{ ...record, broken: { ...broken, expected: null } }])[0]?.broken
        ?.expected,
    ).toBeNull();
    expect(() => exceptions('version: 0')).toThrow('version');
  });
  it('keeps outdated quotes and unsupported rules separate from errors collecting evidence', () => {
    expect(text(result([{ ...need, states: 'Changed.' }]))).toBe(
      'outdated-quote · Guide.md:6 · Guide.md#need · Changed.\nno-rules · No active rules to enforce. Run code-align list to review coverage.\nCheck failed',
    );
    expect(text(result([], [], [], ['Old.']))).toBe(
      'Review · Guide.md “Old.”\noutdated-quote · Guide.md:1 · Old.\nno-rules · No active rules to enforce. Run code-align list to review coverage.\nCheck failed',
    );
    const args = ['check', '--format', 'json'];
    try {
      result([{ ...need, possible: 'unknown(x)' }]);
      expect.fail();
    } catch (error) {
      expect(failure(error, args)).toBe(
        '{"schemaVersion":2,"command":"check","exitCode":2,"error":{"code":"unknown-relation","message":"No source declares unknown/1.","at":{"path":"Guide.md","line":6},"rule":["Guide.md","need"]}}',
      );
    }
    try {
      result([{ ...forbid, when: 'not file(x)' }]);
      expect.fail();
    } catch (error) {
      expect(failure(error, [])).toBe(
        'unsupported-rule · Guide.md:6 · #deny · Error: Expected one positive fact, got not file(x). Use unchecked for conditions outside the language.',
      );
    }
    expect(
      failure(
        new Problem('unreadable-source', 'Access denied', {
          path: 'x',
          line: null,
        }),
        [],
      ),
    ).toBe('unreadable-source · x · Access denied');
    expect(failure(new Error('access denied'), ['--format=json'])).toBe(
      '{"schemaVersion":2,"command":"check","exitCode":2,"error":{"code":"unreadable-source","message":"Error: access denied","at":null,"rule":null}}',
    );
  });
  it('renders review scope and escapes control characters', () => {
    const r = result(checks, [['file', 'index']]);
    r.changes = {
      paths: ['a'],
      affected: [['Guide.md', 'guide']],
      manual: [{ path: 'Guide.md', sentence: 'Check.' }],
      introduced: [0],
      existing: [1],
      unclassified: [],
    };
    r.unseen = [{ at: { path: 'a', line: 1 }, expression: 'a\u{1B}' }];
    expect(text(r)).toContain('New · Contradiction');
    expect(text(r)).toContain('Existing · Broken rule');
    expect(text(r)).toContain(String.raw`a\u001b`);
    r.changes.existing = [];
    expect(text(r)).toContain('Unclassified · Broken rule');
    expect(
      render(r, 'text', {
        command: 'facts',
        facts: [{ fact: ['file', 'a b'], locations: [] }],
      }),
    ).toContain('file("a b")');
  });
});
it('keeps additional independent conflicts visible after a suspension', () => {
  const r = result(checks);
  const f = r.findings[0]!;
  if (!('proof' in f)) {
    throw new Error('Expected a contradiction');
  }
  const record = {
    ...seed,
    setAside: ['Guide.md', 'guide'],
    contradiction: f.proof,
  };
  const other = { ...forbid, id: 'other', when: 'file(index)' };
  const report = result([...checks, other], [], read([record]));
  expect(report.findings).toHaveLength(2);
  expect(report.exitCode).toBe(1);
  report.rules = [];
  report.findings.push({
    code: 'removed-rule',
    message: 'Gone',
    at: null,
    rule: null,
    record: null,
  });
  expect(text(report)).toContain('removed-rule · Gone');
});
