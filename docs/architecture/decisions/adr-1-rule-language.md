# ADR-1 (C1) A small language for structural rules

- Status: Accepted

A reviewer needs to compare each claim with its sentence. A program embedded in a decision could compute anything, including a result the contradiction checker cannot explain. A table of forbidden paths alone cannot require a matching declaration.

## Decision

Use [positive rules with fixed comparisons](../../design/language.md). Each matching assignment requires one fact or forbids the match. A separate ground fact records what must stay possible. A person reviews every claim that needs an unsupported operator. An author may document partial coverage by listing the sentence in both places.

Keep one-segment names. Add an explicit whole-value capture for paths of unknown depth. Copy such a value unchanged or discard it. Restrict construction to fixed templates over individual segments. This keeps the closure finite. Without the whole-value capture, an exception for a nested folder could silently be unreachable.

The rule layer imports only its own source files within the repository.

## Checks

```yaml
checks:
  - id: independent-rule-layer
    states: The rule layer imports only its own source files within the repository.
    when: imports(src/rule/**, {target:**})
    unless: { target: [src/rule/**] }
    then: never
unchecked:
  - A person reviews every claim that needs an unsupported operator.
```
