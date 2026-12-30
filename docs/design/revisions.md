# Which rules apply

## Discover, quote and compare

Use configured repository-relative globs over the checkout and the same globs over Git tree paths at the base. Include untracked documents locally. Report zero matches prominently, with no claim of coverage. A matched path must be readable. A document's identity is its repository-relative path. Read the leading decimal number from the basename after an optional case-insensitive `adr` and optional hyphen or underscore, followed by a separator or extension. Keep the original digits for display. Use the path for references even when numbers happen to be unique.

Read standalone `Status:` metadata outside code and comments, allowing list markers, block quotes, emphasis, backticks and optional emoji. Match the leading status word case-insensitively. A `superseded` directory component or explicit Superseded status wins even over an old Accepted line. Accepted is in force. Proposed, Draft, Rejected, Withdrawn and Deprecated are listed inactive. Without a status, the document applies by default. Unknown or conflicting statuses outside archived records require correction. Detect partial metadata such as “partly superseded”, “superseded in part”, “supersedes in part”, “partially superseded”, “amends” and “amended by” on status and amendment lines. Distinguish “supersedes” from “superseded”. Never infer a replacement from a prose link, dates or ordering of numbers.

Parse Markdown with source spans. Search prose paragraphs and list-item prose, including inline code in its original spelling. Exclude the checks section, code blocks, comments and metadata. Remove only real emphasis and strong delimiters from original slices, collapse whitespace runs to a space and trim, on both sides. Retain backticks, escapes, case, punctuation, link destinations, identifiers and Unicode spelling. Require a contiguous normalized quote within one prose block. Require the author to quote a complete sentence. Flag an obvious fragment inside a word or a longer sentence using prose boundaries (block ends or sentence punctuation followed by whitespace). Ask a reviewer about abbreviations and ambiguous boundaries. Never match across separate paragraphs or against the rule's own text. Report all matching spans for repeated text. Apply the same quote check to `unchecked`. A stale quote on an active entry fails even if its logic still parses.

Resolve `--base` as a commit with local Git, passing arguments without a shell and using `--end-of-options`. Read blobs at that exact revision without fetching or running its settings or commands. To compare built-in findings, the tool may materialize a temporary local checkout of the base. Failure to resolve or read it is exit 2. Compare active base records to current ones, including deletions, status changes and moves into archives. Use unambiguous Git renames to correlate moves, otherwise require explicit references. Use the head settings for both trees and explicitly report that changes to policy, globs, relation meaning or extraction require review. Flag changed settings, even if the new globs select nothing. Without a base, say “Replacement was not checked against a base revision.” Still evaluate the current replacement graph, quote integrity and policy restrictions.

## Replacement graph

```yaml
# partial, on the newer document
replaces:
  - document: docs/7-visibility.md
    states: Visible drafts are public.
    id: publish
checks: []
```

```yaml
# whole, on the newer document
replaces:
  - document: docs/7-visibility.md
checks: []
```

Resolve paths against the repository root. Keep archived documents addressable. For whole replacements a moved archive must remain discoverable, with references updated to its current path. Compare references after resolving confirmed renames. Missing, ambiguous, duplicate, cyclic and self references fail. Evaluate the acyclic graph from replacers to targets. A fully inactive document contributes no replacements. Show every active suppressor. Keep quoted entries of a target visible as retired in `list`. The graph operates on document activity for outgoing edges, even if all of a document's own entries have been replaced individually.

| Change | `partial` | `whole` |
| --- | --- | --- |
| Replace a rule or seed | Target path and normalized sentence are required. Require ID if several entries share the quote. Suppress just that entry while the newer document is active. | Fail even without a base. A partial status on an active document also fails every run. |
| Replace the entire document | Permit a whole reference. | Require a whole reference. Retire all its rules, seeds and outgoing replacements. |
| Change or delete an accepted check in place | Fail. Leave the original intact and put the replacement in a new document. | Fail unless a new accepted document in this change replaces the whole record. |
| Reword a quote alone | Match by path and ID. Ask for confirmation of clarification and update any incoming references. | Same review notice, provided the rule is unchanged. |
| Add first Checks section | Allow adoption. Review new translations. | Same. |
| Remove or deactivate an accepted document | Require an explicit whole successor. | Require an explicit whole successor. Keep the old document accessible. |

With a base, “new” means a new file or first acceptance of a draft in the change. Compare the normalized syntax tree by ID, including body, guard, conclusion or seed and replacement list. Ignore formatting, entry order, conjunction order, guard ordering, duplicates within guard value sets and consistent variable renaming. Group captures by the positions where they occur, then select the lexicographically least serialization within those groups. Do not reorder the stored body for reporting. Review changes to the order of evidence in exceptions. A changed ID counts as removal plus addition. Treat remaining structural differences conservatively as meaning changes. Compare outgoing replacements too, so editing an old amendment cannot restore or retire rules silently. Flag additional checks after adoption for review. Ask the reviewer to require a successor if an addition introduces a new obligation. Prose changes beyond recorded quotes and equivalence of different programs remain human decisions. Use exit 1 for policy violations and stale references, 2 for malformed inputs.

## Known problems

Optional root file `alignment.known.yaml`. Absence means no exceptions. Use the same strict YAML restrictions as for Checks. The only keys are `version: 1` and `known`, a sequence of entries. Every entry has a unique slug `id`, a nonblank `reason` and exactly one of `broken` and `contradiction`. A contradiction also requires `setAside`. Use the JSON [evidence shapes](json.md) in YAML. For compactness, a rule key here is the pair `[path, id]`. No wildcard, number-only reference, location or free-form error message is a match key.

```yaml
version: 1
known:
  - id: old-link
    reason: The archived page will be registered during the next content migration.
    broken:
      rule: [docs/2-links.md, destinations]
      premises:
        - [[route, home]]
        - [[points, home, pages/old]]
      expected: [registered, pages/old]
  - id: visibility
    reason: The preview policy is awaiting a decision on publication.
    setAside: [docs/3-publication.md, publish]
    contradiction:
      steps:
        - {rule: [docs/1-draft.md, draft], fact: [draft, x], via: []}
        - {rule: [docs/2-preview.md, visible], fact: [visible, x], via: []}
        - {rule: [docs/3-publication.md, publish], fact: [public, x], via: [[0], [1]]}
      rule: [docs/4-access.md, private]
      via: [[0], [2]]
```

1. Find contradictions **before** applying exceptions. Match exact canonical proofs including roots, intermediate facts, rule keys, paths and final prohibition. The selected rule must be a contributing rule, never a seed. An extra branch, changed canonical witness or different grounded conflict needs explicit review. Reject duplicate excuses. A rule cannot be set aside by an invalid record.
2. Keep reporting every unrecorded full-set contradiction, even if a suspension would remove it. Recompute closure after removing all valid suspensions and fail any surviving contradiction, including one with an alternative derivation. Display both original and residual evidence when different. A suspended rule is wholly inactive for code enforcement. Its other code matches are consequently outside coverage. Every report, including `facts` and `list`, names it, the reason and the corresponding conflict. Re-evaluate from scratch on the next run.
3. Compare each broken exception to an actual remaining finding using rule key, **all** ordered premise tuples (including path edges) and the missing head, or `null` for a prohibition. Exempt only that exact match regardless of line shifts. Unmatched, redundant, obsolete or ambiguous records fail with their ID and reason. A retired rule, a fixed breach or a vanished conflict therefore fails until the record is removed. An obsolete suspension restores enforcement immediately. Exceptions cannot excuse document errors, policy failures, warnings or an incomplete run.
