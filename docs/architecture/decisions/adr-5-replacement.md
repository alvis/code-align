# ADR-5 (C5) Require a replacement policy

- Status: Accepted

A partial amendment can preserve the exact history of an older document. A complete restatement gives readers a single current text. Choosing either implicitly risks retiring a rule that the repository still relies on.

## Decision

Require `partial` or `whole` at initialization and on every load. For this package propose `whole` so reviewers can find the current boundary in a single document. [Compare against a local base revision](../../design/revisions.md) and identify checks by document and local ID. Request review of wording changes. Structural comparison cannot decide whether a sentence changed its meaning.

Only the executable layer may import the document layer from another source layer. Keep orchestration in testable functions alongside the executable, with a separate entry for the public configuration helper.

## Checks

```yaml
checks:
  - id: document-callers
    states: Only the executable layer may import the document layer from another source layer.
    when: imports({source:**}, src/document/**)
    unless: { source: [src/executable/**, src/document/**] }
    then: never
unchecked:
  - Request review of wording changes.
```
