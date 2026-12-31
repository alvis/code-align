import { evaluate } from '../engine/index';
import { Problem } from '../rule/index';

import type {
  Report,
  Issue,
  Notice,
  Evidence,
  Fact,
  Key,
  Known,
  Proof,
  Rule,
  Excuse,
  Finding,
} from '#rule/types';

import type { Decision, Entry } from '../document/index';
import type { Hit } from '../engine/index';

const encode = (v: unknown): string => JSON.stringify(v);
const equal = (a: unknown, b: unknown): boolean => encode(a) === encode(b);
const excuse = ({ id, reason }: Known): Excuse => ({ id, reason });

/**
 * Construct shared proof steps from the first derivation of each fact.
 * @param entries Active checks and required facts
 * @returns Conflict proofs and rules exercised by required facts
 */
function close(entries: Entry[]): { proofs: Proof[]; activated: Set<Entry> } {
  const checks = entries.filter((e) => e.rule);
  const rules: Rule[] = checks.map((e) => e.rule!);
  const seeds = new Map<string, Entry>();
  for (const entry of entries) {
    if (entry.possible && !seeds.has(encode(entry.possible))) {
      seeds.set(encode(entry.possible), entry);
    }
  }
  const result = evaluate(
    rules,
    [...seeds.values()].map((e) => e.possible!),
    true,
  );
  const proofs = result.violations.map((hit) => {
    const steps: Proof['steps'] = [];
    const ids = new Map<string, number>();
    function parents(h: Hit): number[][] {
      return h.premises.map((path) => path.map(visit));
    }
    function visit(fact: Fact): number {
      const id = encode(fact);
      if (ids.has(id)) {
        return ids.get(id)!;
      }
      const cause = result.causes.get(id);
      const rule = cause ? checks[cause.index]!.key : seeds.get(id)!.key;
      const via = cause ? parents(cause) : [];
      ids.set(id, steps.length);
      steps.push({ rule, fact, via });

      return steps.length - 1;
    }
    const via = parents(hit);

    return { steps, via, rule: checks[hit.index]!.key };
  });

  return {
    proofs,
    activated: new Set(result.hits.map((h) => checks[h.index]!)),
  };
}

interface State {
  findings: Finding[];
  known: Known[];
  used: Set<Known>;
}
const coverage = (
  entries: Entry[],
  catalog: Map<string, number>,
  warnings: Notice[],
): void => {
  const required = new Set(entries.map((e) => e.possible?.[0]));
  for (const entry of entries) {
    for (const [name, arity] of entry.relations) {
      if (catalog.get(name) !== arity) {
        throw new Problem(
          'unknown-relation',
          'No source declares ' + name + '/' + arity + '.',
          { ...entry.at, rule: entry.key },
        );
      }
    }
    if (
      entry.rule &&
      [...entry.relations.keys()].every((name) => !required.has(name))
    ) {
      warnings.push({
        code: 'no-shared-relation',
        message: 'No relation shared with any possible fact.',
        rule: entry.key,
        at: entry.at,
      });
    }
  }
};
const conflicts = (
  entries: Entry[],
  state: State,
): {
  enabled: Entry[];
  disabled: Set<string>;
  full: ReturnType<typeof close>;
  suspended: Report['suspended'];
} => {
  const { used, findings, known } = state;

  const disabled = new Set<string>();
  const suspended: Array<{ rule: Key; known: Excuse; proof: Proof }> = [];
  const full = close(entries);
  for (const proof of full.proofs) {
    const record = known.find(
      (k) =>
        !used.has(k) &&
        k.contradiction &&
        equal(k.contradiction.steps, proof.steps) &&
        equal(k.contradiction.via, proof.via) &&
        equal(k.contradiction.rule, proof.rule) &&
        (equal(proof.rule, k.setAside) ||
          proof.steps.some(
            (step) => step.via.length > 0 && equal(step.rule, k.setAside),
          )),
    );
    if (record) {
      used.add(record);
      disabled.add(encode(record.setAside));
      suspended.push({ rule: record.setAside!, proof, known: excuse(record) });
    }
    findings.push({
      code: 'contradiction',
      phase: 'full',
      proof,
      known: record ? excuse(record) : null,
    });
  }
  const enabled = entries.filter((e) => !disabled.has(encode(e.key)));
  if (disabled.size > 0) {
    for (const proof of close(enabled).proofs) {
      if (full.proofs.every((p) => !equal(p, proof))) {
        findings.push({
          code: 'contradiction',
          phase: 'remaining',
          proof,
          known: null,
        });
      }
    }
  }

  return { enabled, disabled, full, suspended };
};
const checkEvidence = (
  enabled: Entry[],
  state: State,
  facts: Evidence[],
): void => {
  const { used, findings, known } = state;

  const checks = enabled.filter((entry) => entry.rule);
  if (checks.length === 0) {
    findings.push({
      code: 'no-rules',
      message:
        'No active rules to enforce. Run code-align list to review coverage.',
      at: null,
      rule: null,
      record: null,
    });

    return;
  }
  // Large syntax tables need no sorting or indexing when no live rule reads them.
  const needed = new Set(
    checks.flatMap((entry) => [...entry.relations.keys()]),
  );
  const usedFacts = facts.filter(({ fact }) => needed.has(fact[0]!));
  const byFact = new Map(usedFacts.map((f) => [encode(f.fact), f]));
  const actual = evaluate(
    checks.map((e) => e.rule!),
    usedFacts.map((f) => f.fact),
    false,
  );
  for (const { index, expected, premises, facts: body } of actual.violations) {
    const match = { rule: checks[index]!.key, premises, expected };
    const record = known.find((k) => !used.has(k) && equal(k.broken, match));
    if (record) {
      used.add(record);
    }
    const evidence = [...new Set(premises.flat().map(encode))].map((id) =>
      byFact.get(id)!,
    );
    const loop = body.some((f) => f[0]!.endsWith('+') && f[1] === f[2]);
    findings.push({
      code: expected ? 'missing-head' : loop ? 'loop' : 'forbidden',
      match,
      evidence,
      known: record ? excuse(record) : null,
    });
  }
};

const expire = (state: State, facts: Evidence[] | null): void => {
  const { used, findings, known } = state;
  for (const k of known) {
    if (!used.has(k) && (facts || k.contradiction)) {
      findings.push({
        code: 'unused-exception',
        message: 'Exception no longer applies: ' + k.id,
        at: { path: 'alignment.known.yaml', line: null },
        rule: k.setAside ?? k.broken!.rule,
        record: excuse(k),
      });
    }
  }
};
const describe = (
  docs: Decision[],
  context: {
    disabled: Set<string>;
    full: ReturnType<typeof close>;
    entries: Entry[];
  },
): Pick<Report, 'documents' | 'rules'> => {
  const { disabled, full, entries } = context;
  const documents = docs.map(
    ({ path, number, status, active, unchecked, scope, entries: all }) => ({
      path,
      number,
      status,
      active,
      unchecked,
      scope,
      covered: all.length > 0,
    }),
  );
  const rules = docs.flatMap((d) =>
    d.entries.map((e) => ({
      key: e.key,
      line: e.at.line,
      expression: e.expression,
      states: e.states,
      quoteLines: e.quoteLines,
      state: !d.active
        ? 'inactive'
        : e.replaced
          ? 'replaced'
          : disabled.has(encode(e.key))
            ? 'suspended'
            : 'active',
      relations: [...e.relations.keys()].sort(),
      forcedMatch: entries.includes(e) && e.rule ? full.activated.has(e) : null,
    })),
  );

  return { documents, rules };
};
/**
 * Reconcile full and residual conflicts with exact exceptions.
 * @param docs Selected decision documents
 * @param review Decision review before evaluating rules
 * @param review.findings Existing policy and quotation failures
 * @param review.warnings Notices to extend with coverage information
 * @param review.entries Checks and possibilities in force
 * @param options Inputs for the selected operation
 * @param options.known Recorded exceptions
 * @param options.catalog Declared relation arities
 * @param options.facts Collected evidence or null for a document-only check
 * @returns Decision catalog, findings, suspensions and result status
 */
export function assess(
  docs: Decision[],
  review: { findings: Issue[]; warnings: Notice[]; entries: Entry[] },
  options: {
    known: Known[];
    catalog: Map<string, number>;
    facts: Evidence[] | null;
  },
): Pick<
  Report,
  'exitCode' | 'rules' | 'documents' | 'findings' | 'warnings' | 'suspended'
> {
  const { known, catalog, facts } = options;
  const { entries, warnings } = review;
  const findings: Finding[] = [...review.findings];
  coverage(entries, catalog, warnings);
  const state: State = { known, findings, used: new Set<Known>() };
  const { enabled, disabled, full, suspended } = conflicts(entries, state);
  if (facts) {
    checkEvidence(enabled, state, facts);
  }
  expire(state, facts);
  const { documents, rules } = describe(docs, { disabled, full, entries });
  const exitCode = findings.some((f) => !('known' in f && f.known)) ? 1 : 0;

  return { exitCode, documents, rules, findings, warnings, suspended };
}
