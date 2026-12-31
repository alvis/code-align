import { leanTemplate } from './lean-template';

import type { Fact, Key, Rule } from '#rule/types';

interface Source {
  key: Key;
  rule: Rule | null;
  possible: Fact | null;
}

const replay = `
structure Snapshot where
  ruleKeys : List (String × String)
  requiredKeys : List (String × String)
  input : Input
  deriving FromJson

def replay (text : String) : Except String Json := do
  let snap : Snapshot ← fromJson? (← Json.parse text)
  let result ← evaluate snap.input
  return Json.mkObj [
    ("ruleKeys", toJson snap.ruleKeys),
    ("requiredKeys", toJson snap.requiredKeys),
    ("result", result)]

-- Run with lean Snapshot.lean using Lean 4.37.1.
-- Each conflict or broken rule starts with a zero-based index into ruleKeys.
-- The theorems above cover the ground method. This run evaluates the supplied
-- rules and facts. Their agreement with the source text needs separate review.
def snapshotData : String := r#"
`;

const run = `
"#

#eval show IO Unit from do
  match replay snapshotData with
  | .error err => throw (IO.userError err)
  | .ok result => IO.println result.compress
`;

/**
 * Serialize validated inputs to the same standalone Lean evaluator as CI.
 * @param entries Active rules and required possibilities in source order
 * @param observed Fact tuples collected from the checkout
 * @returns Lean source for replaying the snapshot without project imports
 */
export function leanProgram(entries: Source[], observed: Fact[]): string {
  const checks = entries.filter((entry) => entry.rule);
  const seeds = entries.filter((entry) => entry.possible);
  const input = {
    rules: checks.map((entry) => entry.rule),
    required: seeds.map((entry) => entry.possible),
    observed,
  };
  const snapshot = {
    ruleKeys: checks.map((entry) => entry.key),
    requiredKeys: seeds.map((entry) => entry.key),
    input,
  };

  // A Lean raw string ends at a quote followed by a hash. JSON escapes
  // preserve every hash as data, even in file names and untrusted facts.
  const payload = JSON.stringify(snapshot, null, 2).replaceAll(
    '#',
    String.raw`\u0023`,
  );

  return leanTemplate + replay + payload + run;
}
