---
title: CLI reference
description: See which Markdown sentences became checks, inspect the evidence and read a report.
sidebar_position: 3
slug: /cli
---

Run commands from the Git root after [installing the package](./quick-start.md). The CLI reads Markdown and checks your repository locally in TypeScript. It needs neither Lean nor an AI model.

To translate a supported sentence into a downloadable Lean program, use the [browser playground](/#playground). The CLI produces reports in text, Markdown or JSON.

Use `npx code-align --help` for command help or `npx code-align --version` for the installed version.

## init

```bash
npx code-align init
```

Choose `whole` or `partial` [replacement](./ci.md#decision-history). The command writes `alignment.config.ts` and `.github/workflows/code-align.yaml`. Review both before committing. Use `--force` only when you intend to replace the existing files.

In the settings, `decisions` selects Markdown documents and `sources` selects the evidence to collect. To use terms like “entry point” and “guide”, add a [vocabulary](./quick-start.md#connect-words-to-paths) once for the repository. Sentences that name files directly can use the generated file settings as they are.

## list

```bash
npx code-align list
```

Start here after editing a decision. Find the document, check that it is active and look for the sentence you wrote. Under each recognized sentence, the CLI prints the expression it generated. The [guide example](./quick-start.md) produces this requirement.

```json
{"when":"file(packages/{name}/index.ts)","then":"file(docs/{name}/index.md)"}
```

The expression lets you verify which paths the check will compare. Keep the original sentence in Markdown. The CLI generates the check ID from the expression, so moving the sentence to another line keeps its ID.

**Review** marks sentences for a person to consider. If you expected an automatic check, compare the wording with the [supported patterns](./rules.md#sentence-patterns) and check the vocabulary. An active document with zero checks triggers a warning. If the whole repository has no enforceable checks, the check fails. Also look for contradictions, suspended checks and warnings about rules without a related possibility.

## facts

```bash
npx code-align facts
npx code-align facts file
npx code-align facts imports
```

Omit the relation to see everything. To investigate a missing guide, use `facts file` and look for both paths. For an import restriction, use `facts imports`. Enable the [import source](./rules.md#sentence-patterns) first.

| Relation | Evidence |
| --- | --- |
| `file(path)` | Paths in Git’s index. Ignored untracked files stay invisible. An already tracked file still appears if an ignore pattern is added later. |
| `imports(from, to)` | Resolved TypeScript and JavaScript imports, including type imports, re-exports and literal dynamic imports. |
| `depends(from, to)` | Local package folders connected by workspace dependency declarations. |

For example, if a forbidden import appears in a report, follow the location after the fact.

```text
imports(src/cli/run.ts, src/adapters/http.ts) · src/cli/run.ts:1
```

The import starts on line 1 of `src/cli/run.ts`. A computed target such as `import(pluginName)` appears as **unseen**. An unresolved local literal stops the check.

### Supply your own facts

For projects with custom checks, a `command` under `sources` can supply extra facts. The number next to a relation gives the count of text values in each fact. This setting adds evidence. The supported English sentence patterns stay the same.

```ts
command: {
  argv: ['node', 'tools/routes.mjs'],
  relations: { route: 2 }
}
```

The command runs at the repository root. It must print a single JSON object with all declared relations, including empty arrays. Send diagnostics to stderr. Optional evidence must point to an existing file using a repository-relative path. Include a line number only if that line exists.

```json
{
  "schemaVersion": 1,
  "relations": {
    "route": [
      { "values": ["GET", "/search"], "path": "src/routes.ts", "line": 12 }
    ]
  }
}
```

## check

```bash
npx code-align check
npx code-align check --base main --format markdown
npx code-align check --base main --format json > alignment.json
```

The command looks for conflicts between active decisions and checks the repository against them. A **Broken rule** points to observed evidence, such as a tracked entry point whose guide is missing. A **Contradiction** means the decisions cannot all hold together. The report also flags stale quotes in older documents and obsolete exceptions.

Use [`--base`](./ci.md) with a local commit, branch or tag to compare decisions and classify changes. Omit it to check the current state without replacement history.

Text is the default. Markdown works well for job summaries. JSON reports have `schemaVersion: 2`. Read `exitCode`, `findings` and `warnings` first. With a base, `changes` identifies affected paths and groups findings by their indexes. Review `unseen` and `suspended` for gaps in coverage.

## Exit status

| Code | Meaning |
| --- | --- |
| `0` | The command passed. Review any warnings. |
| `1` | A decision, check, replacement, quote or exception needs attention. |
| `2` | The tool could not finish. Check the settings, sources and Git history. |
| Negative | Stricli rejected the invocation. A shell may wrap the value into a positive number. |

Completed reports go to stdout, including failed checks. Execution errors go to stderr. Running without a command shows help and returns `UnknownCommand`.
