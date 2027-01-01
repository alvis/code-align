# What a pass establishes

## Two questions

|                     | Can the decisions hold together?     | Does this checkout comply?                     |
| ------------------- | ------------------------------------ | ---------------------------------------------- |
| Initial facts       | Union of all active `possible` facts | Complete collected facts with source locations |
| Positive conclusion | Add the grounded head and explain it | Report a missing head without adding it        |
| Forbidden match     | Contradiction                        | Broken rule                                    |
| Reachability        | Recompute as edges are added         | Paths in observed edges only                   |

A seed does not require the current checkout to contain it. An observed fact cannot generate a contradiction by itself. If a page must be registered and registration is forbidden, an observed page alone can break a rule. A **required possible** page makes those two rules inconsistent even in an empty checkout.

For each rule in force, intersect the set of body and positive head relation names with the **direct** seed names, stripping `+`. Both `list` and `check` warn on each empty intersection, including every rule when there are no seeds. Also show whether the body matched the forced closure. Direct overlap proves neither activation nor full coverage. An indirectly reached rule may still receive the required warning.

## Executable semantics

Use structural tuple identity. The engine receives validated typed rules, seeds and tuples without reading files. Index by relation. Join selective atoms first while retaining body order in evidence. Scan an immutable snapshot per round. Store a predecessor for every new fact. A seed wins over a derivation. Among equal-round candidates choose by the canonical order in [the report contract](json.md).

Maintain reachability only where requested. From each relevant start, visit outgoing neighbours first, retaining a shortest path per endpoint with lexicographic tie-breaking. Start with **no** zero-length path, so a self-edge and a return to the starting vertex count. Recompute searches when edges grow, including paths that combine new and old edges. A positive body using a path cites the actual edges from that round. A circular explanation cannot justify its own first edge.

At stability enumerate every matching prohibition. For each grounded match print its proof in dependency order with repeated nodes shared, including each premise in a join and each edge in a path. For checkout failures expand evidence to all locations and print the required fact if one is missing. Deduplicate a finding by rule, ordered grounded body endpoints and expected result. Distinct occurrences of one edge share a fact. Keep a canonical path for display and record the exact edges for exception matching.

Example with required `draft(x)` and `visible(x)`, a join requiring `public(x)` and a ban on public drafts.

```text
[1] draft(x)       required by document-1 #draft    “A draft must be possible.”
[2] visible(x)     required by document-2 #visible  “Visibility must be possible.”
[3] public(x)      document-3 #publish using [1,2]  “Visible drafts are public.”
    forbidden      document-4 #private using [1,3]  “Drafts cannot be public.”
```

## Proof boundary

Start `lean/` with the supplied `Rule`, `Forced`, `consistent_iff` and axiom check, unchanged. Pin Lean 4.37.1. Retain an automated assertion of the empty axiom list for the theorem. Reject placeholders and added axioms. Audit dependencies of each new correctness theorem in CI. Keep executable comparison separate from kernel proofs.

The axiom-free `consistent_iff` theorem in `lean/Method.lean` covers ground rules. `guarded_consistent` proves the same criterion after filtering the instances with a predicate on the rule and its bindings. Comparing two bound values in `unless` depends only on those bindings. Adding facts cannot change the comparison for an existing instance. Guards introduce no new values, so the termination bound stays the same. `result_iff` shows why a closed set containing the seeds and justified by derivations would suffice. Lake checks all three axiom lists.

The executable in `lean/Main.lean` handles segment splitting, joins, guards, positive paths and saturation independently. It uses an explicit bound based on the finite set of possible head arguments. The executable matcher, bound and graph search have differential tests, without a mechanized equivalence proof. Decoding, source extraction, replacement, rendering and the author's interpretation of a sentence remain outside the proof.

## Detecting disagreement

Run `pnpm build`, `(cd lean && lake build)`, `pnpm compare` and `bash scripts/test-comparison.sh`. The comparison sends 10,000 distinct generated inputs to a single Lean process. The seed is fixed in `scripts/compare.mjs`. Both implementations start from typed patterns, required facts and observed tuples. Compare normalized forced sets, reachable pairs, grounded contradictions, missing heads and prohibitions. Require at least 40% contradictory and at least 40% consistent cases. The negative controls change cycle detection in a temporary TypeScript build and transitive closure in a temporary Lean build. Each must produce an assertion mismatch. A build failure fails the test.
