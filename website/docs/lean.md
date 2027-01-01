---
title: How Lean checks the reasoning
slug: /lean
sidebar_position: 5
description: Turn three sentences into a Lean program and follow a contradiction, even in an empty repository.
---

import Download from "@site/src/components/Download"

[Open the playground](/#playground) and select **Conflict**. The editor starts with three decisions.

```text
Every package with an entry point must have a guide.
A package named search must be allowed to have an entry point.
No package may have a guide.
```

The playground translates supported sentences into a standalone Lean program in your browser. The [CLI](./cli.md) checks your repository locally in TypeScript. You can run it without Lean. Both tools use fixed sentence patterns and run without an AI model.

## Run the generated program

Select **Checks** to inspect the paths each sentence uses. Switch to **Decision.lean** and choose **Full program** to read the proof. If the playground shows **Review needed**, check the [supported wording](./rules.md#sentence-patterns) before downloading.

Choose **Download .lean**. With Lean 4.37.1 installed, run this command in the download directory.

```bash
lean Decision.lean
```

For **Conflict**, look for `no_valid_world`. Lean verifies that the three decisions cannot hold together. The program also prints the facts and the numbers of any conflicting or broken rules. Leave the observed files unchecked to see one conflict and zero violations.

## Why the decisions conflict

The [package vocabulary](./rules.md#connect-words-to-paths) gives “entry point” and “guide” a precise meaning. For a package named `search`, the checker follows three steps.

1. The second sentence says the team must be free to create `packages/search/index.ts`.
2. The first sentence requires `docs/search/index.md` whenever that entry point exists.
3. The last sentence forbids `docs/search/index.md`.

Keeping the entry point possible would require a guide that the team has forbidden. **These decisions conflict even in an empty repository.** Remove the last sentence in the playground and compare the result.

## What a checkout can tell you

A **fact** is a statement such as `file(packages/search/index.ts)`. The checker uses two different sets of facts to answer two questions.

- **Does the checkout pass?** Start with files Git actually tracks. A tracked entry point needs a tracked guide.
- **Can the decisions coexist?** Start with everything the team says must remain possible. Add each fact that follows from the rules. Repeat until the set stops growing. If a ban applies to any of these facts, the decisions conflict.

The first two sentences alone allow a repository with neither file. They also allow a repository with both files. The third sentence changes which combinations are possible.

| Decisions | Files observed | Contradictions | Broken rules |
| --- | --- | ---: | ---: |
| First two | Entry point only | 0 | 1 |
| First two | Entry point and guide | 0 | 0 |
| All three | Neither file | 1 | 0 |
| All three | Entry point and guide | 1 | 1 |

Restoring a missing guide fixes the first row. Resolving the conflict in the last two rows requires changing a decision.

## What Lean verifies

Once the package names are filled in, every solution has to include all the facts forced by the rules. If none of the bans applies, those facts themselves form a solution. The Lean theorem `consistent_iff` proves this reasoning for rules with concrete values. The theorem `no_valid_world` applies it to the search example in the reference archive.

The browser matches paths and fills in names before it generates the program. Lean checks the proof for those specific facts and rules. People still need to review the wording, the path mappings and the evidence collected from the repository.

The project also compares the TypeScript checker with a Lean evaluator on 10,000 generated cases. Those tests can reveal differences between implementations.

## Reproduce the reference results

<Download href="/guide-proof.zip">Download the reference proof archive</Download> to reproduce the four rows above. The archive preserves an earlier example with a YAML `Checks` section and different wording for the ban. Its `Guide.lean` file proves the same conflict for `search`. Use the [playground](/#playground) to translate your own sentences.

Unpack the archive into a clean directory. With Lean 4.37.1, its C compiler driver, Python 3 and Bash installed, run the following command there.

```bash
bash reproduce.sh
```

Look for these lines before the four results.

```text
'consistent_iff' does not depend on any axioms
'no_valid_world' does not depend on any axioms
```
