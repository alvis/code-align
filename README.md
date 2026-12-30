<div align="center">

<img src="./logo.svg" alt="Code-align mascot, a smiling spirit level with a centered bubble" width="220" />

# code-align

[![Node.js](https://img.shields.io/badge/node-%5E22.13.0%20%7C%2024.x%20%7C%20%E2%89%A526-43853d?style=flat-square)](https://nodejs.org/)
[![Git](https://img.shields.io/badge/Git-local-F05032?style=flat-square)](https://git-scm.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![Design](https://img.shields.io/badge/status-design%20review-f4b642?style=flat-square)](docs/design/README.md)

**Catch the import that breaks a decision. Find the decisions that disagree.**

_Turn the rules in your architecture decision records (ADRs) into local checks. See the sentence behind each failure, the code that broke it, or the chain of decisions that made it impossible to comply._

</div>

> 🧩 **Design preview.** The CLI is awaiting implementation. The commands and output below illustrate the [proposed interface](docs/design/README.md). There’s no published release to install yet.

<br/>
<div align="center">

•&emsp;⚡ [Quick Start](#-quick-start)&emsp;•&emsp;📐 [Rules](#-rules)&emsp;•&emsp;⚙️ [Configuration](#-configuration)&emsp;•&emsp;🔐 [CI](#-continuous-integration)&emsp;•&emsp;📖 [Usage](#-usage)&emsp;•&emsp;📚 [CLI Reference](#-cli-reference)&emsp;•

</div>
<br/>

---

## ⚡ Quick Start

**1. Install the CLI in your repository** once the package is available. Use the local version in CI so everyone runs the same checks.

```bash
npm install --save-dev code-align
npx code-align --help
```

**2. Choose how decisions can change.** Run the following from the Git root.

```bash
npx code-align init
```

Choose `whole` to replace an accepted ADR in full or `partial` to replace individual rules. There’s no default. Review the generated `alignment.config.ts` and `.github/workflows/code-align.yaml`.

**3. Add a check to an ADR.** Save this example as `docs/architecture/decisions/adr-7-cli.md`. The `states` field quotes the sentence above the Checks section.

````markdown
# ADR-7 · CLI dependencies

- Status: Accepted

The CLI must never import adapters directly.

## Checks

```yaml
checks:
  - id: cli-boundary
    states: The CLI must never import adapters directly.
    when: imports(src/cli/**, src/adapters/**)
    then: never
```
````

**4. Inspect the rules and run the check.** Use a base revision that exists in your local clone.

```bash
npx code-align list
npx code-align facts imports
npx code-align check --base origin/main
```

If `src/cli/run.ts` imports an adapter, the [failure report](#-usage) points to the import. With just this prohibition, expect a warning too. No ADR has yet said which imports must remain possible.

---

## ✨ Why code-align?

### 😩 The Problem

A reviewer sees a new import and remembers a decision about layer boundaries. Which ADR said it? Does it still apply? Could an earlier decision actually require that import?

### 💡 The Solution

Keep the rule next to the sentence. Check the decisions together, then check the checkout against them. Follow each failure back to the evidence a reviewer needs.

---

## 🚀 Key Features

| Feature | What it gives you |
| --- | --- |
| Contradictions | Follow each required possibility through the rules to the prohibition it reaches. |
| Broken rules | See the ADR, sentence, matching facts, missing requirement and source locations. |
| Quote checks | Find rules whose original wording disappeared from the ADR. |
| Decision history | Check replacements against a local Git revision. |
| Known problems | Record exact exceptions with reasons and fail when they outlive the problem. |
| Review scope | See manual checks, rules with no related possibility and imports with computed targets. |

---

## 🧰 Support Matrix

| Source | Fact | What it covers |
| --- | --- | --- |
| Workspace manifests | `depends(from, to)` | Dependencies between local package folders |
| TypeScript and JavaScript | `imports(from, to)` | Static, type-only, re-exported and literal dynamic imports, including path aliases and package imports |
| Git index | `file(path)` | Tracked paths, including files already tracked before an ignore rule was added |
| Repository command | Your named relations | Validated JSON with fixed arities and optional file and line evidence |

Untracked files, including ignored untracked files, never appear in `file`. Computed imports such as `import(pluginName)` appear as unseen. An unreadable source or unresolved local literal stops the check.

---

## 💡 Core Concept

**What must stay possible?** Start with all `possible` facts together. Add every fact the rules require until nothing changes. If a prohibition matches, the decisions contradict each other. Prohibitions alone can always hold in an empty repository.

**What does the code do?** Start with observed facts. If a required fact is missing, report the breach. A possibility can be absent from today’s checkout.

> [!IMPORTANT]
> **A pass has limits.** It cannot cover sentences without rules, prove that a rule captures its sentence or see facts the sources missed. Review `unchecked` sentences, unseen imports and suspended rules alongside the result.

---

## 📐 Rules

| Syntax | Meaning |
| --- | --- |
| `when` | Match one fact or join a list of facts. Repeated names must agree. |
| `then: never` | Forbid each matching case. |
| `then: file(docs/index.md)` | Require this fact for every match. |
| `possible` | Keep a specific fact possible alongside all other possibilities. |
| `{name}` · `**` · `{path:**}` | Bind one segment, match any number of segments, or capture a whole value. |
| `unless` | Exempt bindings that match fixed values or patterns. |
| `imports+({p:**}, {p:**})` | Find a nonempty path from a file back to itself. |
| `unchecked` | List sentences that still need a person’s review. |

For example, require a guide for each package that has an entry point.

```yaml
checks:
  - id: package-guide
    states: Every package with an entry point must have a guide.
    when: file(packages/{name}/index.ts)
    then: file(docs/{name}/index.md)
```

A tracked `packages/search/index.ts` requires a tracked `docs/search/index.md`. The name binds one whole path segment.

See the [rule language](docs/design/language.md) for valid output templates, unsupported conditions and examples.

---

## 🧾 Prerequisites

- **Node.js** `^22.13.0 || ^24.0.0 || >=26.0.0` and a package manager.
- **Git** with the base revision available locally for replacement checks.
- **Lean** is only for contributors verifying the engine. Users run the npm package.

---

## ⚙ Configuration

Set the ADR glob, required replacement policy and evidence sources in `alignment.config.ts`. For the CLI example, select the source files you want to check.

```ts
import { defineConfig } from "code-align"

export default defineConfig({
  adrs: ["docs/architecture/decisions/**/adr-*.md"],
  replacement: "whole",
  sources: {
    file: true,
    imports: { include: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"] }
  }
})
```

Use [the source contract](docs/design/sources.md) for additional relations. Keep exceptions in `alignment.known.yaml` with the exact evidence and a reason. A recorded contradiction suspends the specified rule while the conflict remains. Reports name the suspension. An obsolete exception fails the check.

---

## 🔐 Continuous Integration

The checker uses local Git data. It needs no GitHub API token, network service or AI model. Install dependencies and check out the base history before running it.

> [!WARNING]
> The settings file and repository command execute code from the checkout. Run pull requests from forks without secrets or write credentials. Use `pull_request` and disable persisted checkout credentials.

In a CI job with dependencies installed, set `BASE_SHA` to the pull request’s base commit. Keep the command’s exit status when saving the report.

```bash
npx code-align check --base "$BASE_SHA" --format markdown > alignment.md
```

---

## 📖 Usage

### Find a forbidden import

```bash
npx code-align check --base origin/main
```

```text
Broken rule · ADR-7 #cli-boundary
  “The CLI must never import adapters directly.”
  docs/architecture/decisions/adr-7-cli.md
  src/cli/run.ts:12 → src/adapters/http.ts
  imports(src/cli/run.ts, src/adapters/http.ts)

Warning · ADR-7 #cli-boundary shares no relation with a possible fact.
```

Inspect the evidence with `npx code-align facts imports`. Move the dependency behind the permitted boundary, then run the check again.

### Explain a contradiction

```bash
npx code-align check
```

```text
Contradiction
  file(packages/search/index.ts)  must stay possible · ADR-3 #search
    “The search package must be allowed to have an entry point.”
  file(docs/search/index.md)      required by ADR-4 #package-guide
    “Every package with an entry point must have a guide.”
  file(docs/search/index.md)      forbidden by ADR-8 #no-guides
    “Package guides must never use the path `docs/{name}/index.md`.”

Replacement was not checked against a base revision.
```

The first and last steps come from the following entries in ADR-3 and ADR-8 respectively. The middle step uses the guide rule [above](#-rules).

```yaml
# ADR-3
checks:
  - id: search
    states: The search package must be allowed to have an entry point.
    possible: file(packages/search/index.ts)
```

```yaml
# ADR-8
checks:
  - id: no-guides
    states: Package guides must never use the path `docs/{name}/index.md`.
    when: file(docs/{name}/index.md)
    then: never
```

Deleting the guide cannot fix this conflict. The decisions still require and forbid it in the same possible checkout.

### Save a machine-readable report

```bash
npx code-align check --base origin/main --format json > alignment.json
```

A completed check writes one JSON object to stdout, even when it finds violations. The [version 1 contract](docs/design/json.md) describes the findings, proof steps, warnings and source locations. Execution errors go to stderr.

---

## 📚 CLI Reference

| Command or flag | Effect |
| --- | --- |
| `code-align init` | Ask for a replacement policy and write the settings and example workflow. |
| `code-align init --force` | Allow existing setup files to be overwritten. |
| `code-align check` | Find contradictions, broken rules, stale quotes and unused exceptions. |
| `--base <revision>` | Compare ADRs with a local commit, branch or tag. |
| `--format text\|markdown\|json` | Choose the check report format. Text is the default. |
| `code-align facts [relation]` | Print all collected facts or filter by one relation. |
| `code-align list` | Show decisions, rules, possibilities, coverage warnings and manual checks. |
| `--help` | Show application or command help. |
| `--version` | Show the installed version at the top level. |

| Exit code | Meaning |
| --- | --- |
| `0` | The command completed with no unexcused failures. Read the warnings. |
| `1` | A check failed, including an invalid replacement or an obsolete exception. |
| `2` | The check could not finish. Correct the input or execution problem. |
| Negative | Stricli usage error. Shells may display a wrapped positive value. |

A bare `code-align` invocation shows help and returns Stricli’s `UnknownCommand` code.

---

## 🔧 Maintenance

The planned contributor setup uses pnpm and [Presetter 10](https://github.com/alvis/presetter/tree/v10.0.0). TypeScript 7 checks types. [tsrs](https://github.com/oxc-project/tsrs) builds the ESM package. A separate Lean 4.37.1 job compares the evaluators on at least 10,000 generated cases.

Review the [design decisions](docs/architecture/decisions/), [verification plan](docs/design/evaluation.md) and [dependency choices](docs/design/dependencies.md) before implementation.

---

<div align="center">

**[⭐ Star on GitHub](https://github.com/alvis/code-align)** · **[🐛 Report an issue](https://github.com/alvis/code-align/issues)** · **[📖 Documentation](https://github.com/alvis/code-align#readme)**

_Built for teams that want to know which decision a change affects._

</div>

---

## 📄 License

Planned for release under the [MIT License](https://opensource.org/license/mit).

[![License](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)](https://opensource.org/license/mit)
