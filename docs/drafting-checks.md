# Review generated checks

Start with the team’s existing decision documents. A README, contribution guide or short note can work. Select the paths in `alignment.config.ts`. A title, number and status are optional.

1. Read the whole document, its current status and any replacements. Keep existing decisions intact. Run `code-align list` to see the generated checks, the sentences each one came from and the list for manual review.
2. Run `code-align facts`. Verify the interpretation against paths and relationships the repository actually uses. Ask the reviewer to resolve any ambiguity. Never infer that all projects use a particular directory layout.
3. For a team noun with a consistent path, propose one definition under the appropriate subject in the repository’s [vocabulary](design/sources.md). Check all decisions that use that word before changing its definition. On a pull request both revisions use the current settings.
4. When drafting a new decision, use the [sentence reference](design/language.md) to describe the intended behaviour. Name something that must remain possible only when the team actually requires that possibility. Leave decisions requiring judgement or unavailable facts for manual review.
5. In a disposable checkout, demonstrate an allowed change and a failing change. Stage new files so Git sees them. Run `code-align check --base origin/main` with the actual base available. Verify the sentence, evidence, path and line. Undo each example before starting the next.
6. Give the reviewer the original text, generated expression, examples, limits, manual questions and any changed coverage. Ask them to confirm the meaning and scope. Never add a known problem or retire a rule solely to make a check pass.

## Example review

> Every package with an entry point must have a guide. The guide should explain the main use case.

With the [example vocabulary](design/sources.md), the first sentence generates a check. A tracked `packages/ui/index.ts` with no tracked `docs/ui/index.md` fails. A present but empty guide passes the automated part. The second sentence appears under **Review** because usefulness still needs judgement.

An existing explicit `checks` array remains authoritative. Before retiring any existing entries, compare both interpretations and follow the [replacement policy](design/revisions.md). Advanced checks may have no equivalent in the supported English forms.
