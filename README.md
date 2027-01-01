<div align="center">

<img src="./logo.svg" alt="Code-align mascot, a smiling spirit level with a centered bubble" width="220" />

# code-align

[![Node.js](https://img.shields.io/badge/node-%5E22.13.0%20%7C%2024.x%20%7C%20%E2%89%A526-43853d?style=flat-square)](https://nodejs.org/)
[![Git](https://img.shields.io/badge/Git-local-F05032?style=flat-square)](https://git-scm.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](LICENSE)

**Check pull requests against the decisions your team has written down.**

_Keep decisions in a README, team guide or design note. Code-align converts supported sentences into checks. See which line of code broke a rule, or follow the reasoning when two decisions disagree._

</div>

> **Pre-release.** Build from source or use a locally packed tarball. This package has not been published to npm.

<br/>
<div align="center">

•&emsp;⚡ [Quick Start](#-quick-start)&emsp;•&emsp;📐 [Rules](#-rules)&emsp;•&emsp;⚙️ [Configuration](#-configuration)&emsp;•&emsp;🔐 [CI](#-continuous-integration)&emsp;•&emsp;📖 [Usage](#-usage)&emsp;•&emsp;📚 [CLI Reference](#-cli-reference)&emsp;•

</div>
<br/>

---

## ⚡ Quick Start

**1. Install the CLI in your repository.** In a checkout of code-align, run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm pack --out /tmp/code-align.tgz`. Then switch to the Git root of the repository you want to check.

```bash
npm install --save-dev /tmp/code-align.tgz
npx code-align --help
```

**2. Choose how decisions can change.** Run the following from the Git root.

```bash
npx code-align init
```

For a reproducible CI install, store the tarball at a path available to your runner and commit the lockfile.

Choose `whole` if a new document must replace the old one in full. Choose `partial` if a new decision can replace individual rules. There’s no default. Review the generated `alignment.config.ts` and `.github/workflows/code-align.yaml`.

**3. State the decision once.** For example, put these sentences in `CONTRIBUTING.md`.

```markdown
# Contributing

Files in src/cli must not import from src/adapters.
Keep messages easy to understand.
```

Code-align turns the first sentence into an import check. It puts the second under **Review** because an import graph cannot tell you whether a message is clear. No one needs to write a structured rule.

**4. Inspect the rules and run the check.** Use a base revision that exists in your local clone.

```bash
npx code-align list
npx code-align facts imports
npx code-align check --base origin/main
```

If `src/cli/run.ts` imports an adapter, the [failure report](#-usage) points to the import. Enable the imports source if your first source file was added after initialization. With just this prohibition, expect a warning too. The guide hasn’t said which imports must remain possible.

---

## ✨ Why code-align?

### 😩 The Problem

A reviewer sees a new import and remembers a decision about layer boundaries. Where did the team write it down? Does it still apply? Could an earlier decision actually require that import?

### 💡 The Solution

Write the decision once. Code-align translates supported sentences locally, checks the decisions together, then checks the checkout against them. Follow each failure back to the evidence a reviewer needs.

---

## 🚀 Key Features

| Feature               | What it gives you                                                                       |
| --------------------- | --------------------------------------------------------------------------------------- |
| Contradictions        | Follow each required possibility through the rules to the prohibition it reaches.       |
| Broken rules          | See the original sentence, matching facts, missing requirement and source locations.    |
| Automatic translation | Inspect the rule generated from each recognized sentence with `code-align list`.        |
| Quote checks          | Find rules whose quoted sentence has disappeared from the document.                     |
| Decision history      | Check replacements against a local Git revision.                                        |
| Known problems        | Record exact exceptions with reasons and fail when they outlive the problem.            |
| Review scope          | See manual checks, rules with no related possibility and imports with computed targets. |

---

## 🧰 Support Matrix

| Source                    | Fact                                                                      | What it covers                                                                                         |
| ------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Workspace manifests       | `depends(from, to)`                                                       | Dependencies between local package folders                                                             |
| TypeScript and JavaScript | `imports(from, to)`                                                       | Static, type-only, re-exported and literal dynamic imports, including path aliases and package imports |
| Calls and callbacks       | `calls`, `constructs`, `callIn`, `importedCallIn`                         | Direct calls, constructors and calls inside inline callbacks, including verified named imports         |
| TypeScript syntax         | `typeUse`, `declares`, `implements`, `assertion`                          | Explicit types, declarations, implementations and assertions                                           |
| Function signatures       | `requiredParameter`, `returnAnnotation`, `parameterWrite`                 | Plain required positions, written return types and direct property writes on a parameter               |
| Bindings and order        | `importedCall`, `nextImport`, `precedes`                                  | Named import identity, import sequence and declaration order                                           |
| Branches and JSX          | `flowCall`, `beforeCall`, `jsxElement`, `jsxAttribute`                    | Prior calls on all continuing branches in simple functions and attributes on individual JSX tags       |
| Source conventions        | `testFile`, `sourceLanguage`, `suffix`, `moduleSpecifier`, `importSyntax` | Test scope, filenames and import syntax                                                                |
| Configuration             | `configFile`, `configKey`, `config`, `npmName`                            | Parsed files, nested keys, scalar values and package names                                             |
| Git index                 | `file(path)`                                                              | Tracked paths, including files already tracked before an ignore rule was added                         |
| Repository command        | Your named relations                                                      | Validated JSON with fixed arities and optional file and line evidence                                  |

Untracked files, including ignored untracked files, never appear in `file`. Computed imports such as `import(pluginName)` appear as unseen. An unreadable source or unresolved local literal stops the check.

---

## 💡 Core Concept

**What must stay possible?** Start with all `possible` facts together. Add every fact the rules require until nothing changes. If a prohibition matches, the decisions contradict each other. Prohibitions alone can always hold in an empty repository.

**What does the code do?** Start with observed facts. If a required fact is missing, report the breach. A possibility can be absent from today’s checkout.

> [!IMPORTANT]
> **A pass has limits.** It cannot cover sentences without rules, prove that a rule captures its sentence or see facts the sources missed. Review `unchecked` sentences, unseen imports and suspended rules alongside the result.

---

## 📐 Rules

Use path names directly in a decision, or define your repository’s terms once in [the settings](#-configuration). For example, with the vocabulary below the following sentences produce two checks.

```markdown
Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
```

A tracked `packages/search/index.ts` requires a tracked `docs/search/index.md`. The second sentence also lets code-align test whether your decisions permit a search package, even before you create it.

The [sentence reference](docs/design/language.md) lists all supported forms. Unrecognized sentences go to **Review**. Read the generated expressions in `code-align list` to verify which paths and facts the checker uses. Existing documents with explicit `checks` keep those entries.

| Syntax                        | Meaning                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| `when`                        | Match one fact or join a list of facts. Repeated names must agree.        |
| `then: never`                 | Forbid each matching case.                                                |
| `then: file(docs/index.md)`   | Require this fact for every match.                                        |
| `possible`                    | Keep a specific fact possible alongside all other possibilities.          |
| `{name}` · `**` · `{path:**}` | Bind one segment, match any number of segments, or capture a whole value. |
| `unless`                      | Exempt bindings matching a literal, a pattern or another bound value.     |
| `imports+({p:**}, {p:**})`    | Find a nonempty path from a file back to itself.                          |
| `unchecked`                   | List sentences that still need a person’s review.                         |

See the [rule language](docs/design/language.md) for valid output templates, unsupported conditions and examples.

---

## 🧾 Prerequisites

- **Node.js** `^22.13.0 || ^24.0.0 || >=26.0.0` and a package manager.
- **Git** with the base revision available locally for replacement checks.
- **Lean 4.37.1** is optional for replaying exported programs or verifying the engine. The CLI runs without it.
- **OpenAI access** is optional for [translating unfamiliar wording](#translate-existing-prose-with-openai). Local checks, built-in translation and Lean export require no key.

---

## ⚙ Configuration

Use `decisions` in `alignment.config.ts` to choose Markdown files by path or glob. You can start with a single existing file. Each rule is identified by the document path and its local ID. A title, number and status line are optional.

```ts
import { defineConfig } from 'code-align';

export default defineConfig({
  decisions: ['CONTRIBUTING.md', 'docs/decisions/**/*.md'],
  replacement: 'whole',
  vocabulary: {
    package: {
      'entry point': 'packages/{name}/index.ts',
      'guide': 'docs/{name}/index.md',
    },
  },
  sources: {
    file: true,
    imports: { include: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'] },
    syntax: { include: ['src/**/*.{ts,tsx,js,jsx}'] },
    tests: { include: ['src/**/*.{test,spec}.{ts,tsx,js,jsx}'] },
    suffix: true,
    configuration: {
      include: ['**/package.json', '**/tsconfig.json', 'release.json'],
    },
  },
});
```

The optional `vocabulary` maps each term to a file pattern. The same `{name}` must match the same path segment. No paths are built into the checker.

Checks in selected documents apply by default. Mark a draft with `Status: Draft` to keep it out of force. A superseded status or a `superseded/` folder retires a document. A document with no recognized decisions appears in `list` as uncovered.

`code-align check` exits 1 with `no-rules` when the repository has no active rule to enforce. This includes an empty selection, unrecognized prose, or a set containing only possibilities, retired rules or suspended rules. Use `code-align list` to review coverage. An active rule can pass even when its condition matches no files.

Use [the source contract](docs/design/sources.md) for additional relations. Keep exceptions in `alignment.known.yaml` with the exact evidence and a reason. A recorded contradiction suspends the specified rule while the conflict remains. Reports name the suspension. An obsolete exception fails the check.

---

## 🔐 Continuous Integration

Run `check` in CI. Keep `compile` in a trusted authoring environment and commit `alignment.generated.json` if you use it. Missing or stale translations stop the run. The checker uses local Git data. It needs no GitHub API token, network service or AI model. Install dependencies and check out the base history before running it.

> [!WARNING]
> The settings file and repository command execute code from the checkout. Run pull requests from forks without secrets or write credentials. Use `pull_request` and disable persisted checkout credentials.

In a CI job with dependencies installed, set `BASE_SHA` to the pull request’s base commit. Keep the command’s exit status when saving the report.

```bash
npx code-align check --base "$BASE_SHA" --format markdown > alignment.md
```

---

### How are PR changes checked?

`--base` resolves a local Git revision. On a PR merge checkout, use the base SHA. On a feature branch, use the common ancestor to avoid including unrelated changes on the target branch.

```bash
base=$(git merge-base HEAD origin/main)
npx code-align check --base "$base"
```

The summary counts Git changes, including both paths of a rename. Optional `scope` globs in a document’s Checks block select which rules and manual questions to highlight. Editing the document itself always includes it. Omitting scope keeps it in every review. Stage new code files to include them in Git’s index.

Every active rule still runs across the checkout. Deleting a file can break a requirement in unchanged code, and a new edge can complete a loop through several old files. Existing violations still fail unless recorded in [the known file](docs/design/revisions.md#known-problems). The checker compares grounded evidence and ignores shifted line numbers. It labels findings it cannot compare safely as unclassified, including those relying on repository commands. It never runs the base revision’s configuration or commands.

---

## 📖 Usage

### Check decisions in existing prose

With `sources.syntax` enabled, code-align can recognize instructions like “Never mutate parameters.” and “Every function signature must declare its return type.” It will check direct property writes on parameter bindings and unannotated named top-level functions. It keeps the rest visible for review. A locally shadowed variable does not count as the parameter.

```bash
npx code-align facts parameterWrite
npx code-align facts returnAnnotation
npx code-align facts beforeCall
```

The [fact reference](docs/design/sources.md#calls-on-every-branch) shows which functions support branch analysis and how to interpret missing evidence. The local parser also works on unchanged decisions whose earlier model response contained no rules. A parser upgrade can add findings without another API request.

### Check calls, types and settings

With the sources above, the local translator can read these sentences from a guide.

```markdown
Never call `logger.trace()`.
Tests must not use `any`.
`release.json` must set `audit` to `true`.
```

```bash
npx code-align list
npx code-align facts calls
npx code-align facts typeUse
npx code-align facts config
npx code-align check --base origin/main
```

The first check matches a spelled call. The second joins explicit type uses to the test files selected by your globs. The third checks the boolean in a tracked, selected file. To require the file itself, add a separate file requirement. Inferred types, runtime behavior and computed settings need other evidence. Review the [fact definitions](docs/design/sources.md) before enabling a source.

Configuration values can appear in reports, fact listings and Lean exports. Include only files whose contents are safe to share with your reviewers. The configuration reader parses literal data without running the selected files.

### Translate existing prose with OpenAI

Try `code-align list` first. When the built-in parser leaves decisions for review, you can ask OpenAI to propose additional checks. This step is optional and makes billable requests. Review the selected Markdown paths and run it only in a trusted checkout with `OPENAI_API_KEY` available.

```bash
npx code-align compile --model gpt-6.2-sol
npx code-align list
git add alignment.generated.json
git diff --cached -- alignment.generated.json
npx code-align check --base origin/main
```

The first run sends eligible Markdown to OpenAI. For multi-block text, the Decisions API identifies independent passages. The chosen model translates the passages, and code-align saves each passage’s hash and checks. Later edits reuse unchanged passages where the saved boundaries still match. A first edit to an older, unsplit snapshot can resend the whole file. Renames with identical text, code-only PRs and new fact sources reuse the saved translation with zero API calls.

Keep secrets out of decisions. Review exceptions, shared context and remaining gaps before committing the generated file alongside the decisions. Local extraction can find more rules as the source catalog grows, even when the saved model response stays the same.

The model returns data. Code-align verifies exact quotations, checks the rule syntax, then uses the same rules for the local checker and the [Lean export](#replay-the-checks-in-lean). A model can quote the right sentence and still enforce the wrong rule. See [generation and review](docs/design/generation.md) for examples and privacy limits.

### Find a forbidden import

```bash
npx code-align check --base origin/main
```

```text
1 file changed · 1 check in scope · 1 new finding · 0 existing
In scope · CONTRIBUTING.md#auto-7039d87b6466
Review · CONTRIBUTING.md “Keep messages easy to understand.”
New · Broken rule · CONTRIBUTING.md#auto-7039d87b6466 “Files in src/cli must not import from src/adapters.”
  imports(src/cli/run.ts, src/adapters/http.ts) · src/cli/run.ts:1
Warning · CONTRIBUTING.md#auto-7039d87b6466 · No relation shared with any possible fact.
Check failed
```

Inspect the evidence with `npx code-align facts imports`. Move the dependency behind the permitted boundary, then run the check again.

### Explain a contradiction

Use the vocabulary above. Put one sentence in each of three documents under `docs/decisions/`. The output below shows an example with no tracked package files.

| Document    | Decision                                                       |
| ----------- | -------------------------------------------------------------- |
| `search.md` | A package named search must be allowed to have an entry point. |
| `guides.md` | Every package with an entry point must have a guide.           |
| `layout.md` | No package may have a guide.                                   |

```bash
npx code-align check
```

```text
Contradiction
  [1] file(packages/search/index.ts) must stay possible · docs/decisions/search.md#auto-98c2aad9cd77 “A package named search must be allowed to have an entry point.”
  [2] file(docs/search/index.md) required by docs/decisions/guides.md#auto-b73bc24b6648 “Every package with an entry point must have a guide.” using [1]
  forbidden by docs/decisions/layout.md#auto-071d78a2b5de “No package may have a guide.” using [2]
Warning · Replacement was not checked against a base revision.
Check failed
```

Deleting the guide cannot fix this conflict. The decisions still require and forbid it in the same possible checkout.

### Replay the checks in Lean

```bash
npx code-align lean > Decisions.lean
npx code-align lean --with-facts > Checkout.lean
lean Checkout.lean
```

The first command exports current rules and required possibilities. The second also embeds the facts collected from the checkout, including facts from any configured command. Treat the resulting file as repository data. Export runs locally without Lean. To replay a file, use Lean 4.37.1.

Both files contain the method proof, the executable evaluator and an input snapshot. Lean prints the forced facts, conflicting rules and broken rules. The first number of each finding indexes `ruleKeys` starting at zero. Suspended rules are omitted. The evaluator shows raw breaches, including ones excused in CI. Use `check` for the policy result and exit code. A successful Lean replay means the program ran, even if its output contains conflicts.

The proof covers reasoning over formal rules. Read `code-align list` to check the translation and see which parts of a document still need review. An export with zero enforceable rules is refused.

### Save a machine-readable report

```bash
npx code-align check --base origin/main --format json > alignment.json
```

A completed check writes one JSON object to stdout, even when it finds violations. The [version 2 contract](docs/design/json.md) describes the findings, proof steps, warnings and source locations. Execution errors go to stderr.

---

## 📚 CLI Reference

| Command or flag                     | Effect                                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `code-align init`                   | Ask for a replacement policy and write the settings and example workflow.                                              |
| `code-align init --force`           | Allow existing setup files to be overwritten.                                                                          |
| `code-align compile [--model <id>]` | Propose checks for new or changed decisions using OpenAI at high reasoning effort. Specify the model on the first run. |
| `code-align check`                  | Find contradictions, broken rules, stale quotes and unused exceptions.                                                 |
| `--base <revision>`                 | Compare decisions with a local commit, branch or tag.                                                                  |
| `--format text\|markdown\|json`     | Choose the check report format. Text is the default.                                                                   |
| `code-align lean [--with-facts]`    | Write standalone Lean source to stdout. Include collected evidence with `--with-facts`.                                |
| `code-align facts [relation]`       | Print all collected facts or filter by one relation.                                                                   |
| `code-align list`                   | Show decisions, rules, possibilities, coverage warnings and manual checks.                                             |
| `--help`                            | Show application or command help.                                                                                      |
| `--version`                         | Show the installed version at the top level.                                                                           |

| Exit code | Meaning                                                                    |
| --------- | -------------------------------------------------------------------------- |
| `0`       | The command completed with no unexcused failures. Read the warnings.       |
| `1`       | A check failed, including an invalid replacement or an obsolete exception. |
| `2`       | The check could not finish. Correct the input or execution problem.        |
| Negative  | Stricli usage error. Shells may display a wrapped positive value.          |

A bare `code-align` invocation shows help and returns Stricli’s `UnknownCommand` code.

---

## 🔧 Maintenance

The contributor setup uses pnpm and [Presetter 10](https://github.com/alvis/presetter/tree/v10.0.0). TypeScript 7 checks types. [tsrs](https://github.com/oxc-project/tsrs) builds the ESM package. A separate Lean 4.37.1 job compares the evaluators on at least 10,000 generated cases.

After changing the Lean evaluator or proof, run `node scripts/embed-lean.mjs` to refresh the exported source template. Tests check it against both originals.

Review the [design decisions](docs/architecture/decisions/), [verification plan](docs/design/evaluation.md) and [dependency choices](docs/design/dependencies.md). See [reviewing generated rules](docs/drafting-checks.md).

Try the [runnable examples](examples/), read the [coverage findings](docs/research/coverage.md) or explore the [documentation site and demo](website/README.md). See [AGENTS.md](AGENTS.md) for the contributor workflow.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test:coverage
(cd lean && lake build)
pnpm compare
node scripts/test-lean-export.mjs
bash scripts/test-comparison.sh
node bin/cli.js check
```

---

<div align="center">

**[⭐ Star on GitHub](https://github.com/alvis/code-align)** · **[🐛 Report an issue](https://github.com/alvis/code-align/issues)** · **[📖 Documentation](https://github.com/alvis/code-align#readme)**

_Built for teams that want to know which decision a change affects._

</div>

---

## 📄 License

Distributed under the [MIT License](LICENSE).

[![License](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](https://opensource.org/license/mit)
