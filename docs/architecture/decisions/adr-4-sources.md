# ADR-4 (K4) Evidence from local sources

- Status: Accepted

A false negative in extraction can make an invalid change pass. Embedding a recogniser for each team's conventions would make the package depend on its consumers.

## Decision

Offer tracked files, workspace dependencies and resolved JavaScript and TypeScript imports. Require a declared, validated local command for other relations. Distinguish a complete empty relation from one the command omitted. Fail on unreadable sources and unresolved local literals. Surface computed targets separately. The [source contract](../../design/sources.md) defines the boundaries and the trust placed in repository code.

The fact layer may import repository files only from the fact and rule layers. The command for this package must classify every module reference in the engine, including type queries, side effects and re-exports. Treat mixed and dynamic imports as value references. Fail the command if it cannot classify a target.

## Checks

```yaml
checks:
  - id: fact-inputs
    states: The fact layer may import repository files only from the fact and rule layers.
    when: imports(src/fact/**, {target:**})
    unless: { target: [src/fact/**, src/rule/**] }
    then: never
unchecked:
  - The command for this package must classify every module reference in the engine, including type queries, side effects and re-exports.
```
