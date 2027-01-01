# How code-align works

A pass means that at least one rule was enforceable, that the active, unexcused structural checks held for the observations supplied, and that the remaining rules admit a world containing all required possibilities together. A pass says nothing about unrecorded sentences, translations that change their meaning or facts a source missed. A passing report can include known problems, computed imports and an unchecked revision history. Reports must make those limits visible.

## Decisions

| Decision | Choice  |
| --- | ---  |
| [C1 · language](../architecture/decisions/adr-1-rule-language.md) | Use a small positive rule language with explicit IDs and whole-value captures.  |
| [C2 · evaluation](../architecture/decisions/adr-2-evaluation.md) | Ship TypeScript. Prove the method in Lean and compare independent implementations in CI.  |
| [C3 · location](../architecture/decisions/adr-3-document.md) | Compile supported sentences automatically and preserve existing explicit Checks sections.  |
| [K4 · sources](../architecture/decisions/adr-4-sources.md) | Offer three built-ins and a strict JSON command.  |
| [C5 · replacement](../architecture/decisions/adr-5-replacement.md) | Ask every repository for a policy. Use `whole` for this package.  |
| [C6 · exceptions](../architecture/decisions/adr-6-known-problems.md) | Use exact grounded evidence and explanations in one file.  |
| K7 · evidence | Test the public import matrix in a disposable checkout.  |

See the [runtime dependencies](dependencies.md), [JSON contract](json.md), [configuration](sources.md), [rule language](language.md), [evaluation](evaluation.md) and [replacement policy](revisions.md).

See [coverage findings and the next experiment](../research/coverage.md) for the offline translation baseline.

### Why these questions matter

- A segment cannot bind `services/billing`. Using the sketch verbatim would miss both the intended exception and other nested dependents. Whole captures cover deep paths without permitting recursive growth.
- A pair of import paths loses whether the import was type-only. Retain the built-in pair and add a repository command for this package's own classification. Nothing in the published checker knows its host's layout.
- The [sentence audit](sentence-audit.md) covers 79 sentences from three whole public decisions. Ten have a checkable static interpretation with added observations, 67 need other evidence and two need cardinality. The evidence supports leaving cardinality out. A human should still read the unchecked text.

## Command behaviour

| Invocation | Behaviour |
| --- | --- |
| `code-align init [--force]` | Ask for `whole` or `partial` without a default. Allow a piped answer. On EOF without a valid choice fail before writing. Preflight both `alignment.config.ts` and `.github/workflows/code-align.yaml`, refuse collisions without force. Emit a fork-safe local check with a checked-out base. |
| `code-align compile [--model <id>]` | Optionally [generate checks from changed documents](generation.md) in a trusted authoring environment. Validate and save a versioned snapshot for offline replay. |
| `code-align check [--base <revision>] [--format text\|markdown\|json]` | Default to text. Discover decisions, validate and compare them, collect evidence, evaluate both questions and reconcile known entries. Print all completed findings with evidence. Return 1 with `no-rules` if the active set contains no enforceable rule. |
| `code-align lean [--with-facts]` | Export the active rules, seeds and optional observations as a standalone Lean 4.37.1 program. Refuse an empty rule set or invalid decision metadata. A successful export says nothing about whether the checks pass. |
| `code-align list` | Show each document, status, rules, seeds, coverage warnings, suspensions and manual sentences. Evaluate the decision closure without extracting checkout facts. |
| `code-align facts [relation]` | Show sorted observed tuples and locations, unseen imports and current suspensions. Apply the filter only to displayed tuples. |

`list` and `facts` are inspection commands. They report applicable document failures and contradictions, and leave checkout enforcement and stale code-exception detection to `check`. Completed clean results use exit 0, unexcused findings use 1 and an incomplete run uses 2. Results go to stdout and execution diagnostics go to stderr. Preserve negative Stricli usage codes. Document shell wrapping of negative values.

### Wiring and layers

Follow Presetter's typed `buildCommand`, `buildRouteMap` and `buildApplication` with name, `versionInfo` from the package manifest and `scanner: { caseStyle: 'allow-kebab-for-camel' }`. Export `entry(args)`. Call `run` with a `CommandContext` extension. Preselect `ExitCode.UnknownCommand` for no arguments. Commands translate flags, invoke testable functions and print reports. A finding is a result. Wrap each command with `settle` to record thrown failures on its context and have `entry` rethrow after `run`. Preserve failures even for non-Error thrown values. Reserve `executable/index.ts` for mapping failures to stderr and exit 2. Guard against an unexpected `CommandRunError` being mistaken for a finding. A shebang and an import of `../lib/executable/index.js` suffice in `bin/cli.js`.

The executable coordinates the document and fact readers, engine and report functions. Document and fact readers may use the rule layer. Report code can use rule and engine data. The engine has no file access and imports only its own modules and rule types. The rule layer has no other internal dependency. The package checks those boundaries in CI. See [setup and testing](dependencies.md).

## Public trial

Use disposable local copies only. In the [public layer decision](https://github.com/alvis/open-agent/blob/9eac822c5416b0696b38c7d62b1059a5871de63f/docs/architecture/decisions/workstation/adr-18-layer-boundaries-and-runtime-output-contracts.md) apply the six-layer direction, adapter-to-ports restriction and CLI exception to value and type edges alike. Include a positive ports example. Test allowed cases first. Plant one resolvable violating edge for each prohibition in isolation, including type-only, alias, dynamic and re-export cases. Require the correct quote, rule and line, then restore the copy. Use `partial` for this trial because active records include partial statuses.
