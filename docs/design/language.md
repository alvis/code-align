# Rule language v1

## From decisions to checks

Write a decision in a Markdown paragraph or list item. Code-align recognizes complete sentences, compiles them locally and associates every generated check with the exact wording and source lines. It prints all other sentences under **Review**. Headings, code blocks and status lines do not create rules.

Separate sentences with a period, question mark or exclamation mark followed by whitespace. A final period is optional. The keywords are case-insensitive. Paths and names are case-sensitive. A path can have Markdown backticks. You can use Markdown emphasis. Repeated copies of a sentence share a check and retain all their source lines.

| Sentence                                                                    | Generated expression                                                   |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Every file matching packages/{name}/index.ts requires docs/{name}/index.md. | `file(packages/{name}/index.ts)` requires `file(docs/{name}/index.md)` |
| The file packages/search/index.ts must be allowed.                          | `possible` for `file(packages/search/index.ts)`                        |
| Files matching docs/{name}/index.md are forbidden.                          | Forbid `file(docs/{name}/index.md)`                                    |
| Files in src/cli must not import from src/adapters.                         | Forbid `imports(src/cli/**, src/adapters/**)`                          |
| Every file in originals must have a matching file in copies.                | `file(originals/{filename})` requires `file(copies/{filename})`        |

Import bans also accept “Every file” in place of “Files” and “must never” in place of “must not”. A matching filename means the same immediate child in both folders.

### Partial folder checks

Code-align recognizes a few direct instructions about tracked paths. It also keeps each sentence under **Review** because a folder can be empty or ignored, and a sentence may contain additional requirements.

- “No checkout holds a `.cache/` folder.” forbids tracked files below the root folder `.cache/`.
- “Walk `web/views/` and flag any folder named `draft`.” forbids tracked files below a `draft/` folder anywhere within `web/views/`.
- “`assets/` is organized by medium. The allowed subfolders are a closed set: `icons/`, `photos/`.” checks the immediate subfolder names below `assets/`. Files directly in `assets/` are allowed. Both sentences must appear together in the same paragraph. An ambiguous preceding sentence leaves the list for review.

These checks accept literal paths in backticks. They cannot tell whether a file belongs in an allowed folder. Test them against local examples before relying on them.

### Checks from scope and order

No separate expression is required for these examples. The full original paragraph stays available for review. Choose [source scopes](sources.md) that include every participating file.

| Source sentence                                                                                         | Enforced subset                                                                                                              |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Sibling folders under `src/areas/` must not import from one another.                                    | Compare the first directory in both resolved paths and ignore a pair when they are equal.                                    |
| Never call `publish()` imported from `@example/events`.                                                 | Direct calls on a verified named import, including a local alias.                                                            |
| Never mutate parameters.                                                                                | Direct property and element writes through a parameter binding.                                                              |
| Every function signature must declare its return type.                                                  | Missing written return annotation on an unoverloaded, named, top-level TypeScript function with a body.                      |
| Use positional parameters only for up to two required arguments.                                        | A third required identifier in a plain required parameter list.                                                              |
| Type-only imports must come last.                                                                       | A type-only declaration immediately followed by an identified value import group in the static sequence.                     |
| Every `<input>` must have a `name` attribute.                                                           | A matching JSX element without a spread or the named attribute.                                                              |
| Every call to `commit()` must be preceded on every path by a call to `validate()` in the same function. | For [supported branches](sources.md#calls-on-every-branch), a direct call site reachable without an earlier validation call. |

These recognizers use a restricted set of sentence forms and require the relevant built-in relations. They do not turn differences between labeled code examples into policy. Scope or exception wording can leave even a recognizable instruction for review. Review remains essential for exceptions expressed elsewhere or in unfamiliar terms.

### Checks from source observations

With [syntax and configuration sources](sources.md) enabled, the local parser can recognize additional obligations. It keeps the original text in review because these checks often cover only one part of a decision. Examples include the following.

| Source sentence                                                | What triggers a finding                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| In `src/ui/`, never call `transport.send()`.                   | A direct call with that spelling under the named path                   |
| Do not instantiate `LegacyClient`.                             | A direct `new LegacyClient` expression                                  |
| Tests must not use `any`.                                      | An explicit `any` in a file selected by both the syntax and test globs  |
| Mixed type and runtime imports are forbidden.                  | Type-only and ordinary bindings in one static import                    |
| Double type assertions are forbidden.                          | An assertion nested directly inside another assertion                   |
| `build.json` must contain the key `target`.                    | The selected file was parsed and has no such key                        |
| `release.json` must set `audit` to `true`.                     | The selected file lacks that exact boolean setting                      |
| Each package in `libs/<name>` must be named `@org/lib-<name>`. | An observed package manifest in that folder lacks the matching npm name |

It can also read literal JSON mappings following a directive such as “Keep both mappings in `links.json`”. A selected file must exist for these conditional checks to fire. Examples alone do not create obligations. An exception or uncertain scope can leave the passage entirely in review. Inspect the exact generated checks with `code-align list`. Their IDs start with `syntax-` and use sixteen hexadecimal digits from a hash of the check fields.

### Repository vocabulary

An optional [vocabulary](sources.md) gives team words concrete paths. With the package vocabulary shown there, these three sentences have the same meaning as the first three rows.

- Every package with an entry point must have a guide.
- A package named search must be allowed to have an entry point.
- No package may have a guide.

The first form also accepts “Each”. Both articles “a” and “an” work. Each subject has its own nouns. An unknown noun or subject stays under **Review**. The checker never guesses which path the team means. The named item is one segment made of letters, digits, underscore, dot or hyphen. A placeholder always matches one whole segment. Templates can only reuse a name bound by the condition.

Code-align assigns a stable local ID from the first twelve hexadecimal digits of the SHA-256 digest of the generated expression in compact JSON, prefixed with `auto-`. A line move does not affect this ID. Inspect it with `code-align list`. Duplicate IDs from distinct sentences fail validation. Invalid rule expressions go through the same safety checks as explicit entries.

## Existing checks and optional metadata

A document can end with a top-level Markdown section titled `Checks` for replacement metadata, review scope or existing explicit entries. Accept ATX or setext headings at any depth, with optional leading emoji and whitespace. Reserve this heading alone. Other headings never identify rules. Require one closed, unindented fenced block tagged `yaml` or `yml` and only whitespace after it. Duplicate sections, misplaced check blocks and malformed fences are errors. If the YAML includes a `checks` key, those entries are authoritative, including an empty list. Omit that key to translate prose automatically while keeping any `scope`, `replaces` or `unchecked` metadata.

Example for a hypothetical routing decision, including its source text.

When a route points to a page, that page must be registered. The front page must be a possible destination for the home route. No route may redirect back to itself. The labels must make sense to readers.

````markdown
## Checks

```yaml
checks:
  - id: destinations
    states: When a route points to a page, that page must be registered.
    when:
      - route({route})
      - points({route}, {page:**})
    then: registered({page:**})
  - id: home
    states: The front page must be a possible destination for the home route.
    possible: points(home, pages/front)
  - id: loop
    states: No route may redirect back to itself.
    when: redirects+({p:**}, {p:**})
    then: never
unchecked:
  - The labels must make sense to readers.
```
````

The example seeds only `points`. Requiring `route(home)` to be possible as well would need a second explicit seed. Otherwise the join may never fire. The report warns about `redirects` because it shares no relation with a seed.

## YAML shapes

Read a single UTF-8 YAML 1.2 core document. Reject duplicate or unknown keys, non-string keys, aliases, anchors, explicit tags, merge keys and coercions. Brackets below mean a sequence in YAML, `?` marks an optional property, and `|` separates grammatical alternatives. All scalar fields here are strings. Quote a whole atom in YAML if it contains YAML punctuation that would change parsing. Use block sequences for atoms with commas.

```text
document  = {checks?: [entry…], unchecked?: [sentence…], scope?: [glob…], replaces?: [replacement…]}
entry     = {id: id, states: sentence, when: body, unless?: guards, then: conclusion}
          | {id: id, states: sentence, possible: ground}
body      = atom | [atom, …]
guards    = guard | [guard, …]
guard     = {name: [choice, …], …}
conclusion = "never" | head
replacement = {document: path} | {document: path, states: sentence, id?: id}
```

`scope` takes repository-relative path globs. A matching changed file or an edit to this document puts its checks and manual questions in the PR summary. An omitted or empty scope includes every change. Enforcement is always repository-wide.

`checks` may be empty. Omitted optional document lists mean empty. Every supplied body, guard, guard list and pattern list is nonempty. A sentence is a nonblank string from the same document. An ID is unique within that file, case sensitive, and matches `[a-z][a-z0-9-]*`. Each replacement uses a repository-relative path. See [revision handling](revisions.md). Several checks can quote one sentence and a partially covered sentence may also be unchecked. Duplicate semantic entries with identical normalized quotes are errors. Multiple documents may require the same fact.

## Atoms

The following grammar applies after YAML decoding. Names and relation identifiers match `[A-Za-z_][A-Za-z0-9_]*`. All terms match case sensitively. Spaces and tabs are permitted adjacent to parentheses and commas. No other unquoted whitespace is legal. A quoted string is a JSON double-quoted string, including its escapes, decoded exactly once. Use valid Unicode scalar sequences.

```text
atom       ::= relation ["+"] "(" pattern {"," pattern} ")"
ground     ::= relation "(" value {"," value} ")"
head       ::= relation "(" output {"," output} ")"
pattern    ::= string | whole | part {"/" part}
part       ::= literal | segment | "**"
choice     ::= string | "{" name "}" | fixed {"/" fixed}
fixed      ::= literal | "**"
output     ::= string | whole | unit {"/" unit}
unit       ::= literal | segment
value      ::= string | literal {"/" literal}
segment    ::= "{" name "}"
whole      ::= "{" name ":**}"
literal    ::= [A-Za-z0-9_@.$~%:#=-]+
```

In a guard, a choice is a fixed pattern or a reference to one bound value. Use the YAML scalar `'"archive/a,b"'` to keep a comma inside a quoted literal. A quoted string occupies the whole argument and is always literal, including `"**"` or `"a,b"`. It can denote arbitrary text including the empty string. An unquoted literal denotes itself. Paths have no implicit case folding, dot removal, Unicode normalization or extension inference. Relation arity is a fixed positive integer declared by a source. Every occurrence must agree with it, including seeds. A suffix `+` belongs only to a binary relation in a body. It requires a nonempty directed path. It is neither part of the source name nor legal in a head, guard or seed.

## Matching

1. Split unquoted path patterns and actual values on literal slash, preserving empty components. Treat the empty value as zero components. A literal consumes one equal component. `{x}` consumes exactly one nonempty component. `**` consumes zero or more components, including empty ones. Match the entire argument. Thus `docs/**` matches `docs` and `docs/a/b`. For ambiguous splits enumerate all distinct bindings.
2. `{x:**}` takes an entire text value, including any slashes. Permit it only as a complete argument. Bind each name in one mode throughout a rule. Reuse requires exact equality across positions, atoms and path endpoints. Scope ends with the entry.
3. Join all body matches on their shared names. Reusing a fact is allowed. With no shared name use the Cartesian product. An `unless` map suppresses a match if **every** key matches at least one of its listed choices. A list of maps suppresses a match if any map matches. Both the keys and any references must already be bound in `when`. Guards never consult the fact set. Use one map per exceptional tuple to avoid accidentally allowing a cross product.
4. For each surviving match, `never` forbids the body. Otherwise substitute the bound names into the head. A head denotes one exact fact. Only segments may appear inside slash templates. Whole captures may only be copied unchanged. New names, anonymous wildcards in outputs, embedded captures such as `pre{x}`, and fact tests in guards fail validation.

For example, `depends({package}, data/billing)` cannot match a two-segment package. The whole capture makes the intended exception reachable.

```yaml
checks:
  - id: sole-reader
    states: Only the billing service reads the billing database.
    when: depends({package:**}, data/billing)
    unless: { package: [services/billing] }
    then: never
```

The alternative is to retain segment capture alone, write separate rules for each known depth and use one-segment identifiers for graph nodes. That loses coverage for arbitrary depths. A single-segment variable stays useful in `owns(teams/{t}) → registered({t})`.

### Distinct values

The same fact can satisfy both conditions below. Excluding equal owners means a finding needs two different owners of the same item.

```yaml
checks:
  - id: unique-owner
    states: An item cannot have two different owners.
    when:
      - owner({item}, {first:**})
      - owner({item}, {second:**})
    unless: { first: ['{second}'] }
    then: never
```

A reference always uses `{second}` as the entire choice, even for a whole value captured by `{second:**}`. Compare the exact text, including slashes and empty values. A segment and a whole value can compare equal. The YAML choice `'"{second}"'` matches the literal text `{second}`. The parser rejects `{second:**}` and `prefix/{second}` as guard choices. This rule allows items with no owners and cannot tell two occurrences of the same fact apart.

## Refusal and termination

Fail before evaluation with file, line, entry ID, offending token, reason and a fix. For example `when: edge({x:**}, a)` with `then: edge(prefix/{x:**}, a)` could grow forever. Reject the composite output. Reject `then: ready({other})` when `other` is unbound. Reject negated conditions, counting, alternatives between facts, existential heads, numeric or ordering comparisons and expressions outside the grammar. Explain which operation is unsupported when recognizable and suggest moving the sentence to `unchecked`. The parser cannot recognize a mistranslation of English into a valid rule.

Let S contain every nonempty component of the finite input values, seeds and decoded argument constants in rules, including literal template components. Let V contain all original values, all constants and every instantiation of each finite output template with segments from S. Whole copies introduce no new value. Splitting a generated value produces no new nonempty component beyond S. Induction on derivations keeps every argument in V, even when rules feed one another.

There are at most the sum of `|V|^arity` over relation names distinct facts, plus at most `|V|²` reachability pairs per binary relation used with `+`. Bindings and splits are finite. A growing round adds at least one new tuple. Stop on the first unchanged round. The implementation can discover values on demand without allocating the bound. A limit or interrupted run must give exit 2, never a partial pass.
