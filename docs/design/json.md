# Public check report v2

Version 2 adds `no-rules` to the finding codes. Both completed reports and fatal errors carry `schemaVersion: 2`. Repository fact commands still emit version 1.

`check` exits 1 when there are no active rules left to enforce after replacements and suspensions. A `possible` fact alone imposes no constraint on the checkout. The `no-rules` finding has null `at`, `rule` and `record` fields and cannot be excused. A rule can be active even if no observed fact matches its condition.

`check --format json` writes exactly one newline-terminated UTF-8 JSON object on stdout for a completed run, including a failing one. A fatal problem after JSON mode is selected writes one error envelope on stderr, with no result on stdout. Stricli help, version and usage retain their own interface. Text and Markdown render the same result and escape control characters and untrusted Markdown. They expand references to show document path, sentence, rule ID and evidence locations.

## Example of a completed check

A required registration is missing. Line 12 supplied the observed link. The missing registration has no invented source location.

```json
{
  "schemaVersion": 2,
  "command": "check",
  "exitCode": 1,
  "base": null,
  "changes": null,
  "replacement": "whole",
  "documents": [
    {"path":"docs/2-links.md","number":"2","status":"Accepted","active":true,"scope":[],"unchecked":[],"covered":true}
  ],
  "rules": [
    {"key":["docs/2-links.md","target"],"line":14,"expression":"{\"when\":\"points({x},{p:**})\",\"then\":\"registered({p:**})\"}","states":"Every link points to a registered page.","quoteLines":[5],"state":"active","relations":["points","registered"],"forcedMatch":false}
  ],
  "findings": [
    {
      "code":"missing-head",
      "match":{
        "rule":["docs/2-links.md","target"],
        "premises":[[["points","home","pages/old"]]],
        "expected":["registered","pages/old"]
      },
      "evidence":[{"fact":["points","home","pages/old"],"locations":[{"path":"src/home.ts","line":12}]}],
      "known":null
    }
  ],
  "warnings":[
    {"code":"no-base","message":"Replacement was not checked against a base revision.","rule":null,"at":null},
    {"code":"no-shared-relation","message":"No relation shared with any possible fact.","rule":["docs/2-links.md","target"],"at":{"path":"docs/2-links.md","line":14}}
  ],
  "suspended":[],
  "unseen":[]
}
```

## Wire types

All fields shown are required, including nullable fields. Brackets in the grammar denote fixed tuples, `T[]` denotes an array, `T?` denotes a value or JSON null, and `|` separates alternatives. Integers are safe JSON integers. Keys and paths are strings. Input and output fact tuples are ordered. The first item is the relation. A location line is one-based or null if only the file is known.

```text
Key       = [repositoryRelativePath, localId]
At        = {path: string, line: positiveInteger?}
Fact      = [relation, string, ...string[]]
Evidence  = {fact: Fact, locations: At[]}
Match     = {rule: Key, premises: Fact[][], expected: Fact?}
Step      = {rule: Key, fact: Fact, via: index[][]}
Proof     = {steps: Step[], rule: Key, via: index[][]}
Excuse    = {id: string, reason: string}
Document  = {path: string, number: string?, status: string?, scope: string[], active: boolean,
             unchecked: string[], covered: boolean}
Rule      = {key: Key, line: positiveInteger, expression: string, states: string, quoteLines: positiveInteger[],
             state: "active" | "inactive" | "replaced" | "suspended",
             relations: string[], forcedMatch: boolean?}
Warning   = {code: WarningCode, message: string, rule: Key?, at: At?}
Suspended = {rule: Key, known: Excuse, proof: Proof}
Unseen    = {at: At, expression: string}
Changes   = {paths: string[], affected: Key[], manual: {path: string, sentence: string}[],
             introduced: index[], existing: index[], unclassified: index[]}
Report    = {schemaVersion: 2, command: "check", exitCode: 0 | 1, base: string?, changes: Changes?,
             replacement: "whole" | "partial", documents: Document[], rules: Rule[],
             findings: Finding[], warnings: Warning[], suspended: Suspended[], unseen: Unseen[]}
Finding   = {code: "forbidden" | "missing-head" | "loop", match: Match,
             evidence: Evidence[], known: Excuse?}
          | {code: "contradiction", phase: "full" | "remaining", proof: Proof, known: Excuse?}
          | {code: "no-rules", at: null, rule: null, message: string, record: null}
          | {code: "outdated-quote" | "invalid-replacement" | "partial-status" |
                   "changed-rule" | "removed-rule" | "unused-exception",
             at: At, rule: Key?, message: string, record: Excuse?}
WarningCode = "no-base" | "no-shared-relation" | "clarification" | "settings-changed" |
              "uncovered" | "no-documents" | "review-addition"
Error     = {schemaVersion: 2, command: "check", exitCode: 2,
             error: {code: ErrorCode, message: string, at: At?, rule: Key?}}
ErrorCode = "invalid-config" | "invalid-document" | "unsupported-rule" | "invalid-known" |
            "unknown-relation" | "unreadable-source" | "unresolved-import" |
            "invalid-facts" | "command-failed" | "invalid-base" | "internal"
```

- `base` is the resolved commit ID or null. `covered` indicates at least one authored check or seed. `status` retains its original value. Rule lines identify YAML entries. A stale quote has an empty `quoteLines`. The catalog includes seeds and inactive entries. Removed keys may refer to the base alone. `forcedMatch` is null for seeds and inactive entries, and reports body activation in the full closure for active and suspended rules.
- Each `premises` element corresponds to one body atom in author order. It holds one fact for a direct match or a nonempty path in edge order. `expected` is null for `never`. Use `loop` for a prohibition witnessed by a nonempty return path. `evidence` covers every distinct premise fact with all known locations. An empty locations array means the source supplied none. Computed imports appear in `unseen` with the actual expression and location.
- `steps` are topologically ordered. A seed has empty `via`. Otherwise each inner array references a direct fact or a path, as above, using zero-based indices strictly earlier than the current step. The final `rule` and `via` identify the prohibition. The [known file](revisions.md) contains a concrete proof example in YAML. Produce a proof by walking the prohibition's premises left to right, emitting each dependency once before its consumer. Replay all edges, body bindings, guards and heads.
- `known` is null for a live failure. Keep excused findings visible. Document findings always fail. Include the record only for exception errors. Exit 1 iff an unexcused finding exists. Merge identical full and remaining contradictions into one full finding unless a recorded one survives, in which case keep its unexcused remaining finding too.
- `expression` is a compact JSON string of the authored check without its ID and sentence. `number` and `status` may be null. `changes` is null without a base. With a base, its three index arrays partition the current `findings` by zero-based position. `paths` lists changed paths, `affected` lists checks in review scope and `manual` lists their manual review sentences. Custom observations and obsolete exceptions may be unclassified.
- Documents use repository path order. Within documents keep author order. Findings retain evaluation order, with document review followed by contradictions, observed breaches or `no-rules`, then obsolete records. Treat indices as local to the report.
- Consumers ignore unknown extra fields. Removing fields, changing types or semantics, changing ordering guarantees or extending closed enumerations requires a new schema version. Messages are human text. Branch on codes.

```json
{"schemaVersion":2,"command":"check","exitCode":2,"error":{"code":"unknown-relation","message":"No source declares points/2.","at":{"path":"docs/2-links.md","line":16},"rule":["docs/2-links.md","target"]}}
```
