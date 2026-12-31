# Turning existing decisions into checks

A team can keep writing decisions in ordinary Markdown. Start with `code-align list` to see which obligations the [local parser](language.md) recognizes. It works offline. For more varied wording, the optional `compile` command can ask OpenAI to propose additional checks. No one has to maintain a second copy of the prose in a rule language.

## Authoring on a trusted machine

1. Choose narrow Markdown globs in `alignment.config.ts`. Check the selection with `code-align list`. Include only documents you can share with OpenAI. Check untracked files too.
2. Make `OPENAI_API_KEY` available to the authoring process. Keep the key in a secret manager or a private, Git-ignored environment file. Never put it in a tracked file, a command argument or a PR job.
3. Choose a model available to your account that supports high reasoning effort and structured responses. For an installed package and a private environment file, use the commands below.

```sh
node --env-file=.env.local node_modules/code-align/bin/cli.js compile --model gpt-6.2-sol
npx code-align list
git add alignment.generated.json
git diff --cached -- alignment.generated.json
```

Review the proposed checks against the decisions. Commit the reviewed snapshot with the source changes. The source documents stay untouched. Keep the snapshot under the same access controls as the decisions since it contains quotes, file paths and review notes.

## What goes to the model

Only `compile` initiates a model request. It sends opaque IDs, original Markdown, the relation names and arities, a fixed instruction and the response schema. It never attaches the rest of the repository or the observed facts. Examples, comments and snippets within selected documents are part of the request. Up to 12 documents share a request, with a target limit of 26,000 characters. A single large document travels intact. Do not mix documents with different disclosure permissions.

The client uses Node's `fetch` with the [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), high reasoning effort and `store: false`. It enables no model tools and rejects redirects. The provider's [data controls](https://developers.openai.com/api/docs/guides/your-data) still apply. Requests incur API charges.

Settings and repository fact commands execute local code. Git, the settings child and the fact command receive an environment with `OPENAI_API_KEY` removed. Code that can read local files can still read local secrets. Never run an untrusted checkout with access to secrets.

## Change detection

`alignment.generated.json` version 1 contains a list of documents. Each record stores its path, SHA-256 digest of the decoded Markdown, model, effort, checks and review notes.

- The first run requires `--model`. Without that flag subsequent runs use the model in the first saved record. Specify it explicitly when using mixed models. A new model argument applies only to fresh inputs.
- Selected active Markdown documents are the unit of change. A whitespace edit can invalidate a digest. Keeping one decision per file minimizes disclosures. Identical documents, renames and code-only changes reuse the saved result, including a response that offered no checks.
- A retired document, an explicit checks section or a document fully covered by the local parser needs no model input. A document retired by a replacement retains its binding. When that replacement goes away, review the original document's coverage.
- Local checks run on every invocation. A settings change alone does not prompt the model again. Review the source catalog and coverage when the available evidence changes.
- Missing response IDs get one targeted retry. Duplicate, reordered or still missing results stop compilation. Malformed checks, unknown relations, stale quotations and concurrent edits prevent replacing the old snapshot. Only a successful compilation persists results. Running again after failure can incur charges for unsaved inputs.

## Reviewing meaning

For a rule about a particular configuration file, ask whether the filename is required or just appears in an example. For a boundary rule, look for a permitted exception and try a code change that exercises it. Check whether a later decision has retired the restriction. Compare the intended paths with `code-align facts`. A detected quote establishes provenance. It cannot establish that a translation is correct.

The model returns constrained data. The local parser checks bindings, termination restrictions and signatures. Exact quotations are located in the original Markdown. Equivalent native checks take precedence. Unrecognized source sentences remain visible alongside model review notes, even when part of a sentence has a check.

If the proposal changes the meaning, keep it out of the merge. A reviewer can discard an incorrect generated entry and record the uncovered requirement in the review notes. Preserve the source digest. The checker does not authenticate the snapshot, so protect it with code review.

## Offline checks and Lean

```sh
npx code-align check --base origin/main
npx code-align lean --with-facts > Checkout.lean
lean Checkout.lean
```

CI needs no model credentials. When a snapshot exists, `check`, `list`, `facts` and `lean` verify it against current documents. The base comparison uses the snapshot from that revision and refuses to silently drop a previously tracked snapshot. A stale snapshot stops the check with exit 2. A checkout with no enforceable rules fails with exit 1.

The CLI converts the validated rules and optional evidence into data for the bundled Lean evaluator. The exported file contains the evaluator and the consistency theorem. The model never generates executable Lean. The theorem concerns the formal rules. It cannot certify the translation, the supplied evidence or the completeness of the decisions. With no required possibilities, prohibitions alone cannot establish a contradiction. Use the local [check report](json.md) for CI policy and exit status.
