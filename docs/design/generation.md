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

Only `compile` initiates a model request. The input includes comments, examples and code snippets inside the selected Markdown. The provider never receives the observed repository facts or unrelated code. Use separate runs for documents with different disclosure permissions.

1. Local Markdown parsing takes exact source slices at paragraph, heading and list-item boundaries. Fences stay intact. A single block goes directly to translation.
2. For two or more fresh blocks, the [Decisions API](https://developers.openai.com/api/docs/guides/decisions) receives indexed blocks and a predicate for each adjacent pair. It uses `gpt-6-luna` to estimate whether a new independent decision starts there. A probability of 0.85 or higher starts a new passage. Each request asks up to 128 questions with a target of 24,000 characters and one overlapping block between windows. An indivisible pair can exceed that target. Invalid or missing answers stop compilation.
3. The [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) receives opaque passage IDs, the original text, the relation catalog, instructions and a [structured output schema](https://developers.openai.com/api/docs/guides/structured-outputs). The selected model uses high reasoning effort and `store: false`. Up to 12 passages share a request with a target of 26,000 characters. A single long passage stays intact. The reported new model input count measures fresh translation passages, not HTTP requests or boundary questions.

Both endpoints require API access and incur charges. The client uses Node’s `fetch`, disables redirects and enables no model tools. The provider’s [data controls](https://developers.openai.com/api/docs/guides/your-data) apply. Treat the split as a suggestion. A later exception or a shared heading can change the meaning of an earlier sentence even when its text stays identical. Review the merged result in context.

Settings and repository fact commands execute local code. Git, the settings child and the fact command receive an environment with `OPENAI_API_KEY` removed. Code that can read local files can still read local secrets. Never run an untrusted checkout with access to secrets.

## Change detection

`alignment.generated.json` version 1 contains a list of documents. Each record stores its path, SHA-256 digest of the decoded Markdown, model, effort, checks and review notes.

- The first run requires `--model`. Without that flag subsequent runs use the model in the first saved record. Specify it explicitly when using mixed models. A new model argument applies only to fresh inputs.
- An identical file digest skips both APIs, including for renames, code-only changes and a response with no checks. A whitespace edit can change the digest.
- A document with more than one passage also saves ordered segment lengths in UTF-16 code units, SHA-256 digests of UTF-8 text, translator names and counts of checks and notes. After an edit to that path, matching complete passages at Markdown boundaries keep their saved results. Only unmatched gaps go through splitting and translation. A first edit to a legacy or one-passage record can send the whole file. Editing and renaming at the same time can also lose the passage match.
- Offline replay verifies that the segments cover the entire file, their counts cover the checks and notes, and every quote occurs within its own passage. Keep these counts in sync if editing a snapshot.
- A retired document, an explicit checks section or a document fully covered by the local parser needs no model input. A document retired by a replacement retains its binding. When that replacement goes away, review the original document's coverage.
- Local checks run on every invocation. A settings change alone does not prompt the model again. Review the source catalog and coverage when the available evidence changes.
- Missing response IDs get one targeted retry. Duplicate, reordered or still missing results stop compilation. Malformed checks, unknown relations, stale quotations and concurrent edits prevent replacing the old snapshot. Only a successful compilation persists results. Running again after failure can incur charges for unsaved inputs.

## Repeated checks and generated syntax

Two passages in one document may describe the same rule. The compiler keeps the first check and records each additional occurrence as a `repeats` reference with the check ID and that passage’s own verbatim quote. A single passage with repeats also stores segment metadata. Changing capture names or the order of conditions can still give the same rule. Different conditions, exceptions or consequences keep separate checks. Each document has its own checks.

Every occurrence must pass quotation validation in its own passage. If the first passage disappears, a surviving passage can supply the check and its quote offline. To remove a check during review, also remove its repeat references and update the primary segment’s check count. Omit empty `repeats` lists.

Before computing a generated check ID, the compiler recognizes a few mistakes in the provider’s notation.

- If a whole value is bound as `{path:**}`, later uses of that name as a complete argument retain that mode. A missing closing brace on a repeated whole capture can be restored.
- A final unused capture in `file(build/{child:**})` becomes `file(build/{child}/**)`. It still requires at least one descendant. A capture used elsewhere or in an exception cannot be rewritten this way.
- A consequence such as `never public({item})` becomes an extra positive condition and a standalone `never`. The extra fact must first pass all restrictions on a demanded fact.
- A required file with bracketed path segments can be treated as a literal when the exact path appears as inline code in the quoted source.

These conversions apply only to incoming proposals. The normal grammar still validates the result, including arities and capture bindings. The original decision, its quote and existing snapshots are never rewritten to make an invalid proposal pass. Review the resulting scope before committing.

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

See [the evidence research and validation strategy](evidence.md) for the alternatives considered and the checks required before an observation is used for enforcement.
