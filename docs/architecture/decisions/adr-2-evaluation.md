# ADR-2 (C2) One meaning for two evaluators

- Status: Proposed

Distributing a proof assistant would add a second installation to every CI job. A single TypeScript implementation would leave subtle errors in joins and reachability harder to detect.

## Proposal

Ship the TypeScript evaluator in the npm package. Keep an independently executable Lean 4.37.1 model and the supplied ground consistency theorem under `lean/`. The theorem relates existence to the absence of a forced prohibition. The [verification plan](../../design/evaluation.md) separates that theorem from the additional proofs and differential tests. Agreement on finite samples cannot prove the TypeScript program correct.

The engine may import only its own files and types from the rule layer. The engine performs no I/O. A repository command will record every module reference, including external targets and Node built-ins, as `reference(source, target, kind)`. A type edge requires explicit type-only syntax throughout. This supplies information lost in a pair of paths. The extra relation belongs to this repository alone.

It must remain possible for `src/engine/index.ts` to import types from `src/rule/types.ts`.

## Checks

```yaml
checks:
  - id: allow-rule-types
    states: 'It must remain possible for `src/engine/index.ts` to import types from `src/rule/types.ts`.'
    possible: imports(src/engine/index.ts, src/rule/types.ts)
  - id: allow-type-reference
    states: 'It must remain possible for `src/engine/index.ts` to import types from `src/rule/types.ts`.'
    possible: reference(src/engine/index.ts, src/rule/types.ts, type)
  - id: engine-boundary
    states: The engine may import only its own files and types from the rule layer.
    when: reference(src/engine/**, {target:**}, {kind})
    unless:
      - target: [src/engine/**]
      - target: [src/rule/**]
        kind: [type]
    then: never
  - id: engine-internal-edges
    states: The engine may import only its own files and types from the rule layer.
    when: imports(src/engine/**, {target:**})
    unless: { target: [src/engine/**, src/rule/**] }
    then: never
unchecked:
  - The engine performs no I/O.
```
