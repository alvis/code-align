import { normalize } from './index';
import { meaning } from './meaning';

import type { Issue, Notice } from '#rule/types';

import type { Decision, Entry } from './index';

const serial = (value: unknown): string => JSON.stringify(value);
type Note = (
  code: string,
  message: string,
  target: string | { path: string; entry?: Entry; warn?: boolean },
) => void;
type Documents = Map<string, Decision>;
const ordered = (
  docs: Decision[],
  byPath: Documents,
  note: Note,
): Decision[] => {
  const seen = new Set<string>();
  const stack = new Set<string>();
  const order: Decision[] = [];
  function visit(doc: Decision): void {
    if (stack.has(doc.path)) {
      note('invalid-replacement', 'Replacement cycle', doc.path);
    }
    if (seen.has(doc.path) || !doc.active) {
      return;
    }
    seen.add(doc.path);
    stack.add(doc.path);
    for (const r of doc.replaces) {
      const target = byPath.get(r.document);
      if (target) {
        visit(target);
      }
    }
    stack.delete(doc.path);
    order.push(doc);
  }
  for (const d of docs) {
    visit(d);
  }

  return order;
};
const applyReference = (
  {
    d,
    r,
    targets,
  }: { d: Decision; r: Decision['replaces'][number]; targets: Set<string> },
  {
    byPath,
    retired,
    whole,
    note,
  }: {
    byPath: Documents;
    retired: Map<string, string>;
    whole: boolean;
    note: Note;
  },
): void => {
  const target = byPath.get(r.document);
  if (
    !target ||
    target === d ||
    targets.has(serial(r)) ||
    (whole && r.states)
  ) {
    note('invalid-replacement', 'Invalid replacement of ' + r.document, d.path);
  } else if (r.states) {
    const matches = target.entries.filter(
      (e) => normalize(e.states) === r.states && (!r.id || e.id === r.id),
    );
    if (matches.length === 1) {
      matches[0]!.replaced = true;
    } else {
      note(
        'invalid-replacement',
        'Missing or ambiguous rule in ' + r.document,
        d.path,
      );
    }
  } else {
    target.active = false;
    retired.set(target.path, d.path);
  }
};
const retire = (
  order: Decision[],
  byPath: Documents,
  policy: { whole: boolean; note: Note },
): Map<string, string> => {
  const { whole, note } = policy;
  const retired = new Map<string, string>();
  for (const d of order.reverse()) {
    if (!d.active) {
      continue;
    }
    const targets = new Set<string>();
    if (whole && d.partial) {
      note('partial-status', 'A partial amendment is still in force', d.path);
    }
    for (const r of d.replaces) {
      applyReference({ d, r, targets }, { byPath, retired, whole, note });
      targets.add(serial(r));
    }
  }

  return retired;
};
const verify = (docs: Decision[], warnings: Notice[], note: Note): void => {
  if (docs.length === 0) {
    warnings.push({
      code: 'no-documents',
      message: 'No decision documents matched.',
      rule: null,
      at: null,
    });
  }
  for (const d of docs) {
    if (!d.active) {
      continue;
    }
    if (d.entries.length === 0) {
      note('uncovered', 'No checks', { path: d.path, warn: true });
    }
    for (const e of d.entries) {
      if (!e.replaced && e.quoteLines.length === 0) {
        note('outdated-quote', e.states, { path: d.path, entry: e });
      }
    }
    for (const text of d.stale) {
      note('outdated-quote', text, d.path);
    }
  }
};
const compareEntries = (old: Decision, now: Decision, note: Note): void => {
  const { path } = now;
  for (const before of old.entries) {
    const after = now.entries.find((e) => e.id === before.id);
    if (!after) {
      note('removed-rule', before.states, { path, entry: before });
    } else if (meaning(before) !== meaning(after)) {
      note('changed-rule', 'Rule meaning changed in place', {
        path,
        entry: after,
      });
    } else if (normalize(before.states) !== normalize(after.states)) {
      note(
        'clarification',
        'Confirm that this is a clarification of “' + before.states + '”',
        { path, entry: after, warn: true },
      );
    }
  }
  for (const e of now.entries) {
    if (old.entries.every((o) => o.id !== e.id)) {
      note('review-addition', e.states, { path, entry: e, warn: true });
    }
  }
};
const compareBase = (
  base: Decision[] | null,
  byPath: Documents,
  context: {
    retired: Map<string, string>;
    renames: Map<string, string>;
    whole: boolean;
    warnings: Notice[];
    note: Note;
  },
): void => {
  const { retired, renames, whole, warnings, note } = context;
  if (!base) {
    warnings.push({
      code: 'no-base',
      message: 'Replacement was not checked against a base revision.',
      rule: null,
      at: null,
    });
  } else {
    review(base, whole, null);
    const previous = new Map(
      base
        .filter((d) => d.active)
        .map((d) => [renames.get(d.path) ?? d.path, d]),
    );
    for (const [path, old] of previous) {
      const now = byPath.get(path);
      const successor = retired.get(path);
      if (successor && !previous.has(successor)) {
        continue;
      }
      if (!now?.active) {
        note(
          'removed-rule',
          'A new decision must replace ' + old.path,
          old.path,
        );
        continue;
      }
      const refs = old.replaces.map((r) => ({
        ...r,
        document: renames.get(r.document) ?? r.document,
      }));
      if (
        serial(refs.map(serial).sort()) !==
        serial(now.replaces.map(serial).sort())
      ) {
        note('changed-rule', 'Replacement list changed in place', path);
      }
      compareEntries(old, now, note);
    }
  }
};
/**
 * Resolve replacements before checking quotations and history.
 * @param docs Selected decision documents
 * @param whole Whether to require replacement of an entire decision
 * @param history Earlier decisions with optional paths for detected renames
 * @returns Active entries and review diagnostics
 */
export function review(
  docs: Decision[],
  whole: boolean,
  history:
    Decision[] | null | { docs: Decision[]; renames: Map<string, string> },
): { findings: Issue[]; warnings: Notice[]; entries: Entry[] } {
  const { docs: base, renames } =
    history && !Array.isArray(history)
      ? history
      : { docs: history, renames: new Map<string, string>() };

  const findings: Issue[] = [];
  const warnings: Notice[] = [];
  function note(
    code: string,
    message: string,
    target: string | { path: string; entry?: Entry; warn?: boolean },
  ): void {
    const { path, entry, warn } =
      typeof target === 'string' ? { path: target } : target;
    const notice = {
      code,
      message,
      at: entry?.at ?? { path, line: 1 },
      rule: entry?.key ?? null,
    };
    if (warn) {
      warnings.push(notice);
    } else {
      findings.push({ ...notice, record: null });
    }
  }
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const order = ordered(docs, byPath, note);
  const retired = retire(order, byPath, { whole, note });
  verify(docs, warnings, note);
  compareBase(base, byPath, { retired, renames, whole, warnings, note });

  return {
    findings,
    warnings,
    entries: docs
      .filter((d) => d.active)
      .flatMap((d) => d.entries.filter((e) => !e.replaced)),
  };
}
