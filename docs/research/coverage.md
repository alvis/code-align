# How much of a decision can we check?

At engine revision `983e048`, **50 of 518 unchanged decisions had at least one defensible check** after combining local recognition with the union of four reviewed translation caches. That is 9.7% partial coverage. No decision received full credit. The remaining 468 include obligations beyond the reach of static code facts. This is one mixed corpus, with no claim that its distribution represents other projects.

A decision can contain many sentences, examples and exceptions. Count each original once, even when it yields many rules. A proposal earns partial credit only if it enforces an independently valid obligation with its necessary conditions intact. Full credit requires every obligation in the original to be covered. A narrower, valid subcase may earn partial credit if we state the limitation. Dropping a condition that would make allowed code fail disqualifies the proposal.

## Baseline and provenance

The input consisted of 518 distinct original selections. Splitting preserved the source text and produced 1,194 passages per model. Four high-effort caches gave 4,776 passage results. Regrouping by original yielded 2,072 model–decision pairs. Replaying the caches required no model calls.

| Saved model | Originals with proposals | Credited from cache alone | Credited with current local checks |
| --- | ---: | ---: | ---: |
| gpt-6.3-astra | 50 | 27 | 44 |
| gpt-6.2-sol | 46 | 25 | 42 |
| gpt-6.1-terra | 38 | 19 | 36 |
| gpt-6-luna | 45 | 16 | 34 |
| Distinct originals across models | 62 | 36 | 50 |

The last row combines complementary results. No single model reached 50. The local compiler generated 74 checks across 26 originals. Twelve of those originals also earned credit from cached translations. The union is 26 + 36 − 12 = 50.

The scoring uses a prior agent review of the source passages and proposed checks. The offline replay reproduced the saved translations, grades and evaluator results. It did not add an independent human review. The private source material, judgments and model responses are deliberately absent from this repository.

## Why so many omissions?

- **No proposal** in 1,893 of 2,072 pairs. All four models skipped 456 originals. Fixing expression syntax alone cannot recover an empty response.
- **Proposed but conditional** in 42 pairs. A check depended on an unverified assumption about its scope, repository layout or evidence.
- **Unsafe** in 45 pairs. Typical failures include mistaking an example for a mandate or dropping an exception.
- **Invalid** in five pairs. The quote could not be anchored exactly to the source.
- **Credited** in 87 pairs. Overlap reduces these to 36 distinct originals.

A model's explanation of its omission is a lead to investigate. It cannot establish that the obligation is intrinsically uncheckable. Look for missing observations, a missing comparison or an interpretation that cannot preserve the qualifiers. See [the approaches considered](../design/evidence.md).

## What helped

Deduplicate equivalent expressions after validation, retain their provenance and reject repairs that change meaning. Preserve exact quotations. Keep a model's raw answer separate from the reviewed, executable subset.

Richer static observations raised local coverage from 12 to 26 originals and combined coverage from 37 to 50. Thirteen newly covered originals were skipped by all four models. This improvement came from local analysis using the same saved responses. It says nothing about how the models would perform with a different prompt.

- Follow a symbol to its import to distinguish an alias from a shadowing local declaration.
- Distinguish an explicit return annotation from an inferred type. A name appearing in two files cannot establish symbol identity.
- Track whether a prerequisite occurs on every supported path to a call. Source order alone misses early returns and conditional validation.
- Treat dynamic behavior, unsupported flow and unresolved configuration as limits. Check the [collector contracts](../design/sources.md) before interpreting silence as success.

The [branch example](../../examples/branch-flow/) exercises four violations and a passing control without changing the prose. A zero-rule repository must fail. A passing repository can still have substantial gaps in coverage.

## What the Lean comparison measures

The local compiler and optional saved proposals produce a common rule representation. The CLI exports a standalone Lean program containing the evaluator, proof, translated inputs and optionally observed facts. Ordinary checks run in TypeScript. See [the evaluation design](../design/evaluation.md).

The four combined sets produced 1,564 evaluation snapshots, including deliberate triggers and controls. TypeScript and Lean agreed on every snapshot. These are repeated evaluations of formalized obligations, distinct from the 518 source decisions and from the 10,000 generated engine cases. Agreement cannot validate a quotation, a collector, the interpretation of prose or the completeness of a repository scan. Some repositories could only supply partial evidence. Report translation quality separately from actual enforcement.

## Next experiment — rank candidate rules from contrasting examples

A preliminary probe found 371 labeled snippets across 127 skipped decisions in the public subset. Of these snippets, 350 parsed as TSX. For 77 decisions the usable snippets included both labels. A single structural feature distinguished bad from good examples in 7 cases with the earlier observations and 14 with the richer observations. **These are leads, with zero additional credit awarded.** See [the runnable probe](../../examples/contrasts/).

1. Identify a normative sentence and its scope. Pair only explicitly labeled examples for that obligation. Parse snippets without executing them. Record missing labels and parse failures.
2. Abstract incidental names, locations and literals. Generate a bounded set of simple templates, then joins over a shared binding. Require evidence for every condition, exception and target. Prefer the smallest rule consistent with the text.
3. Discard candidates that miss a labeled violation or reject a permitted example. Rank survivors by support in the sentence, independent examples, robustness to harmless edits and simplicity. Keep ambiguous ties in review.
4. Test held-out examples or separate synthetic controls before accepting a candidate. Rename bindings, add a shadowing declaration, move a prerequisite into one branch or change only an exempt context. Never edit the source decisions.
5. Read every proposed rule beside its original text and examples. Record a reason for every grant or rejection. Audit skipped originals for missed opportunities. Keep review materials private. Compare against the frozen baseline and report gains, regressions, overlaps, false positives and unsupported cases.

No model calls belong in this experiment. Future authoring can reuse [the existing change-based cache](../design/generation.md). An edit to the implementation, model selection or collector alone does not change the decision text.
