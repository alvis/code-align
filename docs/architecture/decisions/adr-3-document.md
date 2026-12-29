# ADR-3 (C3) Keep rules beside their source

- Status: Proposed

Line numbers move. Bullet numbers change across templates. A central rule registry would require authors to find and update two representations of an accepted decision.

## Proposal

Use a final Checks section with one YAML block. Match the quoted sentence against the same document outside that block. Use a local ID for human-readable diagnostics and for distinguishing several checks of the same sentence. Keep the sentence in every replacement reference. See [document syntax](../../design/language.md) and [revision handling](../../design/revisions.md).

The document layer may import repository files only from the document and rule layers. It returns records, source spans and diagnostics to the caller. It never runs the repository command.

## Checks

```yaml
checks:
  - id: document-inputs
    states: The document layer may import repository files only from the document and rule layers.
    when: imports(src/document/**, {target:**})
    unless: { target: [src/document/**, src/rule/**] }
    then: never
unchecked:
  - It never runs the repository command.
```
