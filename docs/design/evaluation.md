# What a pass establishes · proposal

## Two questions

| | Can the decisions hold together? | Does this checkout comply? |
| --- | --- | --- |
| Initial facts | Union of all active `possible` facts | Complete collected facts with source locations |
| Positive conclusion | Add the grounded head and explain it | Report a missing head without adding it |
| Forbidden match | Contradiction | Broken rule |
| Reachability | Recompute as edges are added | Paths in observed edges only |

A seed does not require the current checkout to contain it. An observed fact cannot generate a contradiction by itself. If a page must be registered and registration is forbidden, an observed page alone can break a rule. A **required possible** page makes those two rules inconsistent even in an empty checkout.

For each rule in force, intersect the set of body and positive head relation names with the **direct** seed names, stripping `+`. Both `list` and `check` warn on each empty intersection, including every rule when there are no seeds. Also show whether the body matched the forced closure. Direct overlap proves neither activation nor full coverage. An indirectly reached rule may still receive the required warning.

## Executable semantics

Use structural tuple identity. The engine receives validated typed rules, seeds and tuples without reading files. Index by relation and bound positions. Join selective atoms first while retaining body order in evidence. Use only newly added tuples to drive subsequent joins, accounting for each changed position. Buffer additions until a round ends. Store a predecessor for every new fact. A seed wins over a derivation. Among equal-round candidates choose by the canonical order in [the report contract](json.md).

Maintain reachability only where requested. From each relevant start, visit outgoing neighbours first, retaining a shortest path per endpoint with lexicographic tie-breaking. Start with **no** zero-length path, so a self-edge and a return to the starting vertex count. Update affected searches when edges grow, including paths that combine new and old edges. A positive body using a path cites the actual edges from that round. A circular explanation cannot justify its own first edge.

At stability enumerate every matching prohibition. For each grounded match print its proof in dependency order with repeated nodes shared, including each premise in a join and each edge in a path. For checkout failures expand evidence to all locations and print the required fact if one is missing. Deduplicate a finding by rule, ordered grounded body endpoints and expected result. Distinct occurrences of one edge share a fact. Keep a canonical path for display and record the exact edges for exception matching.

Example with required `draft(x)` and `visible(x)`, a join requiring `public(x)` and a ban on public drafts.

```text
[1] draft(x)       required by ADR-1 #draft    “A draft must be possible.”
[2] visible(x)     required by ADR-2 #visible  “Visibility must be possible.”
[3] public(x)      ADR-3 #publish using [1,2]  “Visible drafts are public.”
    forbidden      ADR-4 #private using [1,3]  “Drafts cannot be public.”
```

## Proof obligations after approval

Start `lean/` with the supplied `Rule`, `Forced`, `consistent_iff` and axiom check, unchanged. Pin Lean 4.37.1. Retain an automated assertion of the empty axiom list for the theorem. Reject placeholders and added axioms. Audit dependencies of each new correctness theorem in CI. Keep executable comparison separate from kernel proofs.

1. Define independent declarative relations for splitting, capture equality, joins, guards and nonempty paths. Implement them in total Lean over decoded terms. Show the enumerator yields exactly satisfying assignments. Prove both directions for visited-pair search using edge induction and a finite worklist bound.
2. Ground over the finite value set from the [termination argument](language.md). Represent reachability by fresh internal predicates with edge and path-extension rules. Only these rules produce the fresh predicates. Show the least extension gives exactly nonempty paths. Any obeying world extends by its true paths, and projecting any obeying extension back preserves obligations because bodies use reachability positively.
3. Prove the exhaustive round evaluator includes only forced facts by induction. Show the finite bound gives a closed result, hence contains every forced fact by induction on `Forced`. Even over arbitrary text, all forced arguments lie in the finite set. No extra value can trigger a body in this constructed world. Apply `consistent_iff` to the ground rules. For a checkout, prove that a returned violation has matching premises and a forbidden or absent head, and that all breaches are enumerated. Check that evidence replays.
4. Lean reads typed pattern trees, relation signatures, required facts and observed facts. It must do its own matching and grounding. Sending pre-grounded TypeScript results would miss the risky part. The proof boundary excludes decoding Markdown, YAML and JSON, extracting facts, deciding replacements, rendering and judging whether a quote implies a rule.

## How to detect disagreement

Generate at least 10,000 reproducible, distinct small inputs per CI comparison. Batch them as one JSON object per line through a single Lean process. Include recursive rules, repeated names, ambiguous wildcards, empty and nested values, conflicting seeds, joins, guards, copied values, cycles, disconnected graphs, competing derivations and missing heads. Mix constructed witnesses with unconstrained cases. Require at least 40% contradictory and 40% consistent by actual results, plus both checkout outcomes. Compare normalized forced sets, reachable pairs, grounded contradictions, missing heads, prohibitions and replayable evidence. Reject skipped cases, unknown IDs, duplicate outputs, crashes and truncated streams. Save the seed, smallest failing input and both outputs. In separate negative controls change a semantic operation in each implementation in isolation, such as permitting a zero-step path. Require a real mismatch on a fixed witness, never a build failure.

Time an installed cold check and extraction separately on a 360-file, roughly 2,200-import fixture, plus the smaller 744-fact workload. Track repetitions on the same runner. Investigate any run exceeding a few seconds, with a proposed regression target of three seconds wall time. Include a dense graph and a broad join in stress tests. Never cap evidence silently.
