# ADR-6 (C6) Explain every exception

- Status: Accepted

A blanket ignore can hide new violations. A line-based exception can also break when an unrelated edit moves evidence.

## Decision

Keep exact, reasoned exceptions in `alignment.known.yaml`. Match code findings by rule, grounded evidence and expected result. For contradictions require a reproducible derivation and an explicit rule to suspend. Check the full set first, then recompute without suspended rules. Reject stale entries. The [matching procedure](../../design/revisions.md) explains what happens if another conflict remains.

The report layer may import repository files only from itself, the engine and the rule layer. Only the executable layer may import the report layer from another source layer. A report always identifies any suspended rule and the reason.

## Checks

```yaml
checks:
  - id: report-inputs
    states: The report layer may import repository files only from itself, the engine and the rule layer.
    when: imports(src/report/**, {target:**})
    unless: { target: [src/report/**, src/engine/**, src/rule/**] }
    then: never
  - id: report-callers
    states: Only the executable layer may import the report layer from another source layer.
    when: imports({source:**}, src/report/**)
    unless: { source: [src/executable/**, src/report/**] }
    then: never
unchecked:
  - A report always identifies any suspended rule and the reason.
```
