# Working on code-align

Keep the CLI useful in any repository. People write ordinary Markdown decisions, team guidance and policies. They should be able to start without writing a formal rule, installing Lean or giving CI a model key. Preserve the original text and report what still needs review.

Read [the README](README.md), [design index](docs/design/README.md), [collector contracts](docs/design/sources.md) and [coverage findings](docs/research/coverage.md) before changing translation or evidence. The [branch example](examples/branch-flow/) shows the complete path from prose to findings and Lean.

## Build and verify

Use Node 24 and pnpm 11.25.0 for development. The root is one ESM npm package. Presetter 10 generates the project configuration and runs TypeScript 7 and tsrs. Edit Presetter inputs instead of generated files. Check current upstream documentation before adopting an API.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test:coverage
node examples/branch-flow/verify.mjs
node examples/contrasts/compare.mjs
node bin/cli.js check
```

Use `node bin/cli.js check --base <revision>` for replacement checks and change attribution. Keep full-repository enforcement. Check CLI output and exit status as well as unit behavior. Fail an empty enforceable rule set with `no-rules`. Preserve strict coverage and the tests for missing evidence. Mirror source modules under `spec/`.

For engine, rule and proof work, use Lean 4.37.1. After editing the Lean originals, run `node scripts/embed-lean.mjs`, review the embedded diff and rebuild. Then run

```sh
(cd lean && lake build)
pnpm compare
node scripts/test-lean-export.mjs
bash scripts/test-comparison.sh
```

The comparison includes 10,000 generated inputs. The mutation tests must detect a change on either side. Keep the proof free of added axioms. The proof covers the formal method. Check the translation separately against the sentence and the observed evidence.

The [website](website/README.md) has its own lockfile. Build the root CLI first. Inside `website/`, install with the frozen lockfile, run `pnpm test` with `LEAN_BIN` set when available and run `pnpm build`. Review fixture changes before replacing recorded outputs. Preserve the original film captures as historical evidence.

## Boundaries that matter

- Keep commands thin. Only the executable entry layer handles process errors. Exit 1 means a completed check failed and 2 means it could not run. Preserve Stricli usage errors. The report schema is v2 and the fact command protocol is v1.
- Keep `src/engine` pure. Its only cross-layer imports are types from `src/rule`. Check the project's [own decisions](docs/architecture/decisions/) whenever changing dependencies.
- Contradiction analysis starts from all required possibilities together and closes under implications. Repository checks inspect observed facts and must report missing consequences. Preserve derivations and source locations.
- Keep bindings finite, guard comparisons grounded and reachability nonempty. Repeated names must agree. Preserve equality exclusions across both evaluators. Unsupported obligations stay visible for review.
- Use symbol identity for aliases and shadowing. Test a violation beside a permitted near miss. Never execute code fragments found in documents. Do not infer runtime behavior from lexical order.
- Keep authoring separate from checking. Only explicit `compile` on changed decision content can use AI. Unchanged content, code-only edits, cache replay and CI use zero model calls. Test this with a throwing provider. Preserve raw receipts, source hashes, quotes and reviewed results separately.
- Repository configuration and custom commands run code. Run untrusted PRs without secrets. Exclude credentials, private text, facts, cache files, evaluation records and derived identifiers from public commits, logs, examples and issues. Use synthetic examples. Inspect staged files and package contents.
- Keep changes on a branch. Push, open a PR, publish packages or change another repository only when requested.

## Continuing the research

Start with [the coverage report](docs/research/coverage.md) and [contrast probe](examples/contrasts/). The probe suggests features and never enables rules. Require support in the normative text, scope-preserving controls and manual review before crediting a new translation. Count distinct original decisions. Always separate partial from full coverage, local from cached results and mechanical agreement from semantic correctness. A missing private benchmark or cache is a blocker for reproducing its results. Never recreate it with fresh model calls.
