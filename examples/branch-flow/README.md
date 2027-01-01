# Check four decisions in ordinary Markdown

Read [CONTRIBUTING.md](CONTRIBUTING.md) and compare [the broken source](post.broken.txt) with [the fix](post.fixed.txt). The example uses the local compiler without model access. The TypeScript snippets are parsed as source and never executed.

From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm build
node examples/branch-flow/verify.mjs
```

The script creates a disposable Git repository. It copies `config.txt` to `alignment.config.ts` and stages the broken source as `src/post.ts`. It compares the CLI output with [the list](list.txt), [the failure report](failed.json) and [the exported Lean program](Branch.lean). Expect exit 1 from the first check.

| Line | Why it fails |
| --- | --- |
| 2 | The function lacks an explicit return type. |
| 4 | One path reaches publication without validation. |
| 7 | The function writes to its parameter. |
| 8 | An alias refers to the forbidden import. |

The script replaces the source with the passing control and verifies [the complete report](passed.json) and exit 0. The decision text stays unchanged.

With Lean 4.37.1 on PATH, run `LEAN_BIN="$(command -v lean)" node examples/branch-flow/verify.mjs` to check the exported evaluation against [its recorded result](oracle.txt). The export contains a snapshot of the failing facts. Changing the TypeScript requires a fresh export.
