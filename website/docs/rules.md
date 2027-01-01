---
title: Writing decisions
description: Write decisions in Markdown and see which sentences the checker understands.
sidebar_position: 2
slug: /rules
---

Put your decisions in a Markdown file listed under `decisions` in `alignment.config.ts`. Write each decision as a complete sentence. Code-align recognizes a small set of sentence patterns and generates a check for each match.

[Try the package example in the playground](/#playground) to see its Lean translation. Use [`code-align list`](./cli.md#list) to review the checks the CLI generates for your repository.

## Connect words to paths

The team decides what “guide” means in this repository. The [quick start](./quick-start.md) defines it once in `alignment.config.ts`.

```ts
vocabulary: {
  package: {
    'entry point': 'packages/{name}/index.ts',
    guide: 'docs/{name}/index.md',
  },
},
```

Enable `file: true` under `sources`. Use lowercase words for your terms. Each path needs a `{name}` segment. When an entry point belongs to `search`, its guide must also belong to `search`. A guide for `billing` cannot satisfy that requirement.

## Sentence patterns

Use the wording below as a starting point. Each row is a separate example. Choose one way to express each decision. Writing the same check twice in different words can produce a duplicate ID. The first three examples use the package vocabulary.

| Sentence | What it means |
| --- | --- |
| Every package with an entry point must have a guide. | Each tracked entry point requires a guide for the same package. |
| A package named search must be allowed to have an entry point. | The decisions must allow a search entry point, even if it has yet to be created. |
| No package may have a guide. | Any guide matching the configured path breaks the rule. |

You can also name files and folders directly. These forms work without a vocabulary.

| Sentence | What it means |
| --- | --- |
| `Every file matching packages/{name}/index.ts requires docs/{name}/index.md.` | Pair files by the same package name. |
| `The file packages/search/index.ts must be allowed.` | Keep this exact file possible. |
| `Files matching docs/{name}/index.md are forbidden.` | Ban matching guide files. |
| `Every file in originals must have a matching file in copies.` | Require the same filename directly inside the other folder. |
| `Files in src/cli must not import from src/adapters.` | Forbid direct imports between these folders, including their subfolders. |

Paths are relative to the repository root. For the import example, add the following field under `sources` so the CLI can inspect JavaScript and TypeScript files.

```ts
imports: { include: ['src/**/*.{ts,tsx,js,jsx,mts,mjs,cts,cjs}'] },
```

Run [`code-align facts imports`](./cli.md#facts) to inspect the resolved imports and their source locations.

## Find conflicting decisions

Try adding one sentence to the [quick start](./quick-start.md) decisions.

```markdown
Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
No package may have a guide.
```

Save the document and run `npx code-align check`. The checker starts with every possibility the team wants to preserve. It follows all the requirements together.

1. The team wants to allow `packages/search/index.ts`.
2. That entry point requires `docs/search/index.md`.
3. The new ban forbids that exact guide.

The decisions conflict even before anyone creates the package. Remove the ban to resolve the conflict. [Follow the reasoning in Lean](./lean.md) to see why restoring a file alone cannot resolve it.

## What still needs review

A sentence like “Each guide should make the first example easy to follow” calls for judgment. An unfamiliar word or unsupported phrasing can also prevent a match. Check the **Review** lines in `npx code-align list`. A passing check covers only the recognized decisions and the facts the enabled sources can see.

For each decision, ask whether the chosen path captures what the team meant. A file check establishes that Git tracks the guide. A reviewer can open the guide and try the example.

## Reading older Checks sections

Earlier documents may end with a `Checks` heading and a fenced YAML block. When that block contains a `checks` key, its list supplies all the checks for that document. New decisions use the Markdown sentences above. The following example shows how an older document represented the guide requirement.

```yaml
checks:
  - id: package-guide
    states: Every package with an entry point must have a guide.
    when: file(packages/{name}/index.ts)
    then: file(docs/{name}/index.md)
```

The `states` field quotes the decision and `id` identifies the check within its document. You may also see the following fields and patterns when inspecting a generated expression with `list` or reading an older document.

| Field or pattern | Meaning |
| --- | --- |
| `possible` | A concrete fact that must remain possible alongside all the others. |
| `when` | One fact or a list of facts that must hold together. |
| `unless` | An exception for particular values or patterns. |
| `then` | The fact required for each match. The value `never` forbids the match. |
| `{name}` | One nonempty path segment. Reusing the name requires the same text. |
| `**` | Zero or more path segments. |
| `{path:**}` | The entire value, including slashes. |
| `imports+` | A chain of one or more imports. |
| `unchecked` | Sentences explicitly left for a reviewer. |

A conclusion can reuse names from `when`. It can copy an entire path or combine fixed text with individual path segments. The checker rejects constructions that could generate longer paths indefinitely.

Before converting an existing document, compare its checks and identifiers with `list` and review the [decision history](./ci.md#decision-history). Other documents and temporary exceptions can refer to those identifiers.
