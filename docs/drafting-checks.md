# Draft checks for a reviewer

Start with the team's own Markdown. Ask who owns the decision and what behaviour it protects. A README, contribution guide or short note can work. There is no required filename, heading scheme, number or status. Select the document in `alignment.config.ts`.

1. Read the whole document, its current status and any replacements. Locate the exact sentences that state decisions. Keep case, punctuation, code spans and links intact. Do not rewrite a decision to make it easier to check.
2. Run `code-align list` and `code-align facts`. For every sentence, identify a concrete counterexample and the observable tuples that would reveal it. Inspect a sample from the real repository. Never assume a package folder, file scope or alias based on its name.
3. Translate each enforceable obligation into one or more entries with stable local IDs. Bind a single path segment with `{name}`. Use `{path:**}` to carry a whole value. A repeated name requires equality. Use `then: never` for a forbidden case and a positive `then` for a required observation. Capture exceptions only when the text supports them.
4. Use `possible` only for a specific fact the team requires to remain possible together with the others. Test the implications of that exact fact. Do not add possibilities merely to remove warnings.
5. List sentences needing judgement, missing evidence, alternatives, counts or absence tests under `unchecked`. Add `scope` globs when reviewers can say which changed paths make this document relevant. Omit them if unsure. Avoid excluding paths from the fact sources to quiet failures.
6. Run `code-align check --base origin/main` with the actual base available. In a disposable checkout, demonstrate an allowed example and a failing example for each check. Stage new files in that copy so Git sees them. Verify the sentence, evidence, path and line. Undo each example before the next.
7. Give the reviewer the quoted text, rule, examples, limitations, manual questions and any changed coverage. Ask them to verify meaning, including exceptions and scope. Never add a known problem or retire a rule solely to get a passing run.

## Example review

> Each package with an entry point must have a guide. The guide should explain the main use case.

```yaml
scope: [packages/**, docs/**]
checks:
  - id: guide
    states: Each package with an entry point must have a guide.
    when: file(packages/{name}/index.ts)
    then: file(docs/{name}/index.md)
unchecked:
  - The guide should explain the main use case.
```

The reviewer should confirm that an entry point always has that exact path. A tracked `packages/ui/index.ts` with no tracked `docs/ui/index.md` fails. A present but empty guide passes the automated part. Its usefulness still requires review.

See the [language](design/language.md), [fact sources](design/sources.md) and [replacement policy](design/revisions.md).
