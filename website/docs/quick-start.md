---
title: Quick start
description: Write two sentences in Markdown, delete a package guide and see the pull request check catch it.
sidebar_position: 1
slug: /quick-start
---

import Download from "@site/src/components/Download"

**Every package with an entry point must have a guide.** Write that sentence in `CONTRIBUTING.md` and code-align can catch a missing guide, even if the package itself stays untouched.

[Try the sentences in the playground](/#playground) to see a Lean program in your browser. To check real files with the TypeScript CLI, follow the steps below. The CLI runs locally without Lean or an AI model.

## Install the preview

Use Git, npm and Node.js 24. Node.js 22.13 or later in the 22.x series and Node.js 26 or later also work. Start in a disposable repository.

```bash
git init -b main guide-demo
cd guide-demo
npm init -y
```

<Download href="/code-align.tgz">Download code-align.tgz</Download> and save it in `guide-demo/`.

<details>
<summary>Build the package from source</summary>

From a separate checkout of the code-align implementation, run the following commands.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm pack --out code-align.tgz
```

Copy the resulting archive into `guide-demo/`.

</details>

In `guide-demo/`, install the package and generate the settings.

```bash
npm install --save-dev ./code-align.tgz
npx code-align init
```

Enter **whole** when prompted. This means a later decision must replace the entire document to change an accepted rule. Teams that replace individual rules can choose [partial replacement](./ci.md#decision-history).

## Connect words to paths

Tell code-align once where this repository keeps its entry points and guides. For this demo, replace the contents of `alignment.config.ts` with the following settings.

```ts
import { defineConfig } from 'code-align'

export default defineConfig({
  decisions: ['CONTRIBUTING.md'],
  replacement: 'whole',
  sources: { file: true },
  vocabulary: {
    package: {
      'entry point': 'packages/{name}/index.ts',
      guide: 'docs/{name}/index.md',
    },
  },
})
```

The same `{name}` appears in both paths. For `packages/search/index.ts`, the guide belongs at `docs/search/index.md`. In your own repository, keep your existing sources and add the `vocabulary` field to the generated settings.

## Write the decisions

Save this as `CONTRIBUTING.md`. These two sentences are the entire policy.

```markdown
# Publishing packages

Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
```

The first sentence applies to every package. The second lets code-align detect a future decision that would make a search entry point impossible. The search package can still be absent today.

## Break the rule

Create both files and stage them along with the decision and settings. Then ask code-align which sentences it recognized.

```bash
mkdir -p packages/search docs/search
touch packages/search/index.ts
printf '# Search\n' > docs/search/index.md
git add CONTRIBUTING.md alignment.config.ts packages docs
npx code-align list
```

Look for **active** beside both sentences. The warning about the base revision is expected because `list` skips the history comparison. A **Review** line means a sentence needs a person’s attention. Check the [supported wording](./rules.md#sentence-patterns) and the vocabulary if a decision appears there unexpectedly.

Commit the starting point, switch branches and delete the guide. Git needs a name and email configured for the commit.

```bash
git commit -m "Give search a guide"
git switch -c update-guides
git rm docs/search/index.md
npx code-align check --base main
```

The command exits with **1**. The report quotes the first sentence and shows the evidence.

```text
1 file changed · 2 checks in scope · 1 new finding · 0 existing
In scope · CONTRIBUTING.md#auto-b73bc24b6648
In scope · CONTRIBUTING.md#auto-98c2aad9cd77
New · Broken rule · CONTRIBUTING.md#auto-b73bc24b6648 “Every package with an entry point must have a guide.”
  file(packages/search/index.ts) · packages/search/index.ts
  Missing · file(docs/search/index.md)
Check failed
```

Only the guide changed. Checking the entire repository lets code-align find the entry point that still requires it.

## Repair the change

Write an updated guide and stage it. The file check reads Git’s index, so new files become visible when you add them.

```bash
mkdir -p docs/search
printf '# Search\n\nImport the search function from the package entry point.\n' > docs/search/index.md
git add docs/search/index.md
npx code-align check --base main
```

You should see **Check passed** with one changed file and zero findings. The check establishes that the guide exists. A reviewer still needs to decide whether it explains the package well.

Next, [try a conflicting decision](./rules.md#find-conflicting-decisions) or [set up pull request checks](./ci.md).
