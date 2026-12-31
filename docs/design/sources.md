# Configuration and fact sources

## Settings

Use `alignment.config.ts` at the Git root to select the decisions and the evidence available to check them. The example below includes every source. Remove any source you cannot supply, including `command` if you have no custom collector.

```ts
import { defineConfig } from 'code-align';

export default defineConfig({
  decisions: ['docs/decisions/**/*.md'],
  replacement: 'partial',
  vocabulary: {
    package: {
      'entry point': 'packages/{name}/index.ts',
      'guide': 'docs/{name}/index.md',
    },
  },
  sources: {
    file: true,
    depends: true,
    suffix: true,
    tests: { include: ['**/*.{test,spec}.{js,jsx,ts,tsx}'] },
    syntax: { include: ['src/**/*.{js,jsx,ts,tsx}', 'tests/**/*.ts'] },
    imports: { include: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'] },
    configuration: {
      include: [
        '**/package.json',
        '**/tsconfig.json',
        'tools/build.yaml',
        '!fixtures/**',
      ],
    },
    command: {
      argv: ['node', 'tools/observations.mjs'],
      relations: { route: 1, points: 2, registered: 1, redirects: 2 },
    },
  },
});
```

`decisions`, `replacement` and `sources` are required. Choose `partial` or `whole` [replacement](revisions.md) explicitly. Settings reject unknown fields. Omitted sources are off. Use `true` for `file`, `depends` and `suffix`. Give each of `tests`, `syntax`, `imports` and `configuration` its own nonempty `include` array.

Globs use repository-relative paths with `/` separators. Combine positive patterns and subtract leading `!` exclusions. Include at least one positive pattern. Globs support `*`, `?`, `**`, braces, classes and dotfiles. Decision discovery includes non-ignored untracked files. The four `include` lists select tracked files independently. To match `testFile({file:**})` and `calls({file:**}, console.log)` on the same file, select its path in **both** `tests` and `syntax`. A path matching only `tests` contributes no syntax evidence.

The optional `vocabulary` gives [supported sentences](language.md) a precise meaning. Subjects use lower-case letters and hyphens. Nouns may contain several such words separated by spaces. A file template must contain at least one whole `{name}` segment. Its remaining segments are literal.

### What `init` writes

- Decision paths start with `CONTRIBUTING.md`, `docs/decisions/**/*.md` and `docs/architecture/decisions/**/*.md`. Tracked files are always enabled.
- A root `package.json` enables `depends` and selects `**/package.json` and `**/tsconfig.json` for `configuration`.
- Tracked JavaScript or TypeScript beyond `alignment.config.ts` enables `suffix`, `tests`, `syntax` and `imports`. Tests use `**/*.{test,spec}.{js,jsx,ts,tsx}`. Syntax and imports use `**/*.{ts,tsx,js,jsx,mts,mjs,cts,cjs}` excluding `alignment.config.ts`.

These are starting choices written once. Review the selections after adding languages, changing test conventions or moving files. `tests`, `syntax` and `configuration` can match zero files. An enabled `imports` scope with no matches stops the run. A check with zero enforceable rules fails. An existing rule can still match no evidence.

## Evidence

The **relation catalog** maps each enabled relation to its arity, the number of text values per fact. Enabling a source registers all its relations even if it observes no rows. Rules and required possibilities must use a registered name and the correct arity. Local prose recognition uses the enabled built-ins. A command can supply additional relations.

Inspect the evidence before relying on a rule.

```sh
code-align facts testFile
code-align facts calls
code-align facts configKey
code-align facts npmName
```

The `tests` group registers the relation `testFile`. Pass that relation name to `facts`. An unknown filter is an error. The filter controls output only. `facts` still runs every enabled collector. Identical facts retain all distinct source locations. File-level evidence has no line. Other locations use one-based lines.

### Paths and tests

| Source   | Relation               | Evidence                                                                                                                                      |
| -------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`   | `file(path)`           | Each path in Git's index, relative to the root.                                                                                               |
| `suffix` | `suffix(file, ending)` | Every nonempty suffix after a dot in the basename. `lib/view.spec.ts` yields `spec.ts` and `ts`. Directory dots do not count.                 |
| `tests`  | `testFile(file)`       | Every tracked path selected by the test globs. This is a path classification. It cannot tell whether a runner discovers or executes the test. |

Git normally keeps ignored, untracked files out of these sources. An already tracked file stays visible after it matches `.gitignore`. Collectors read the current working copy of tracked files. An unreadable index, unresolved merge or missing tracked path stops collection.

### Dependencies and imports

`depends(package, dependency)` connects workspace folders, with `.` for the root. The collector reads the root manifest, pnpm workspace patterns or `package.json` workspaces, including the `packages` list form. It covers regular, development, peer and optional dependencies, reporting the declaring key's line. Local names, aliases and directory specifications identify packages. Installed versions do not determine these edges. External dependencies produce no edge. Conflicting inventories, duplicate names, invalid manifests and missing local targets stop collection.

`imports(file, target)` connects a selected JavaScript or TypeScript importer to a resolved local file. The target may be outside the importer scope. Static imports, side effects, explicit type imports, re-exports, import-equals, literal dynamic imports and literal `require` calls count. A template without substitutions is literal. Computed targets appear in `unseen` with the expression and location.

Resolution uses the nearest `tsconfig.json` or `jsconfig.json`, with TypeScript bundler resolution as the fallback. It handles path mappings, package `imports` and `exports`, workspace packages and extension substitution. Node built-ins and recognized external dependencies yield no local edge. Unresolved internal references, unknown bare specifiers, invalid project settings and local targets escaping the repository stop the run. A value import resolving only to a declaration file also fails. Build required outputs before checking launchers that import them, or select the source roots under review.

### JavaScript and TypeScript syntax

`syntax` parses the selected files without loading their imports or using project settings. Syntax errors stop the run. Use `imports` separately for resolved edges. The following relations describe written syntax. They cannot establish runtime behavior, reachability or inferred types.

| Relation                                          | Evidence                                                                                                                                                                          |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sourceLanguage(file, language)`                  | `typescript` or `javascript` by source extension.                                                                                                                                 |
| `calls(file, callee)`                             | A call through a statically spelled identifier or dotted name, including `this`, `super` and optional chaining.                                                                   |
| `constructs(file, callee)`                        | A `new` expression with a statically spelled constructor.                                                                                                                         |
| `callIn(file, enclosing, callee)`                 | A call in an inline arrow or function expression passed directly to the enclosing call. A nested function starts a new scope.                                                     |
| `importedCallIn(file, module, enclosing, callee)` | Both call targets refer to named imports from the same module. Aliases map back to the imported names. Locally shadowed bindings do not count.                                    |
| `typeUse(file, type)`                             | An explicit named or qualified type reference, keyword type, `this` type or `null` type. JSDoc annotations are excluded.                                                          |
| `declares(file, kind, name)`                      | A named `class`, `function`, `interface`, `type` or `enum` declaration.                                                                                                           |
| `implements(file, className, interfaceName)`      | An explicit `implements` entry on a named class.                                                                                                                                  |
| `assertion(file, kind)`                           | `as`, `angle`, `non-null`, `satisfies` or `double`. Nested casts can also produce individual cast facts.                                                                          |
| `moduleSpecifier(file, specifier)`                | The literal source of a static ES import, including external and type-only imports. Re-exports and dynamic imports are outside this relation.                                     |
| `importSyntax(file, kind)`                        | `side-effect`, `namespace`, `mixed`, `dynamic-literal`, `dynamic-computed` or `dynamic-awaited`. A directly awaited dynamic import also has a literal or computed classification. |

For example, `import { suite as group, run as go } from "runner"` followed by `group(() => go())` in `a.ts` yields `callIn(a.ts, group, go)` and `importedCallIn(a.ts, runner, suite, run)`. A callback parameter named `go` would hide the import. Dotted members retain their suffix. Default, namespace and type-only imports do not establish this relationship.

A spelling alone cannot identify the receiver's type. Computed targets such as `obj[key]()` and the outer call in `factory().run()` lack a static dotted name. The inner `factory()` call is still observable.

### Static configuration

`configuration` reads the selected declarations without executing modules, resolving inherited settings or applying tool defaults. Each file must contain an object or array.

- Strict JSON is the default for `.json`. Comments and trailing commas are allowed in `.jsonc`, `tsconfig.json`, `jsconfig.json` and their named variants such as `tsconfig.app.json`.
- `.yaml` and `.yml` accept one YAML 1.2 document with string keys. Anchors, tags, aliases and merges are unsupported.
- `.js`, `.mjs`, `.ts` and `.mts` accept imports and a single static default export, optionally wrapped in `defineConfig(...)`. Values must be literals, arrays or objects. Spreads, computed keys, environment reads and other dynamic expressions fail.

Unsupported formats, invalid syntax, duplicate keys, unsafe integers and nonfinite numbers stop collection. Keys use slash-separated segments without an initial slash. Escape `~` as `~0` and `/` as `~1` within a segment. Array indices start at zero.

| Relation                               | Evidence                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `configFile(file)`                     | A selected, successfully parsed configuration file. An empty object still counts.                                    |
| `configKey(file, key)`                 | A declared property or array item, including containers.                                                             |
| `config(file, key, value)`             | A scalar encoded as JSON text, with the quotes retained for a string.                                                |
| `npmName(file, scope, prefix, suffix)` | A top-level string `name` in a selected `package.json`. The scope includes `@`, or is empty for an unscoped package. |

For `{"flags":{"a/b":[true,"true"]}}`, the first scalar has key `flags/a~1b/0` and value `true`. The second has key `flags/a~1b/1` and value `"true"`. The rule language spells the latter literal as `"\"true\""`. Key locations point to the property or array item.

A package named `@gallery/art-brush-red` yields three prefix and suffix pairs, `("", "art-brush-red")`, `("art-", "brush-red")` and `("art-brush-", "red")`. Splitting an observed name allows the same directory segment to be matched in a package name. The following obligation checks a selected manifest when it exists. Requiring the manifest itself needs separate evidence.

```text
configFile(brushes/{name}/package.json)
  → npmName(brushes/{name}/package.json, @gallery, art-brush-, {name})
```

## Command protocol v1

Run one executable with literal arguments from the Git root. Give `argv` a nonempty array of strings and `relations` a nonempty map from names to positive safe integer arities. Use identifier names without a `+` suffix. Avoid collisions with enabled groups. `file`, `depends` and `imports` are always reserved.

Write exactly one JSON object to stdout, including an array for every declared relation. For the settings above, a valid response could be the following.

```json
{
  "schemaVersion": 1,
  "relations": {
    "route": [{ "values": ["home"] }],
    "points": [
      { "values": ["home", "pages/front"], "path": "src/home.ts", "line": 12 }
    ],
    "registered": [{ "values": ["pages/front"], "path": "pages/front.md" }],
    "redirects": []
  }
}
```

Each row contains exactly `values` and optional `path` and `line`. Values are ordered strings of the declared arity. A path must be normalized, repository-relative and readable. A line requires a path and a positive safe integer within the file. Duplicate keys, extra fields, invalid encoding, a wrong version, malformed output or a failed command stop the run with exit 2. Use stderr for diagnostics. Schema validation cannot detect a collector that incorrectly returns an empty array.

## Trust boundary

`check --base <revision>` checks the current repository in full. Classification uses the current settings and vocabulary on both revisions. It reads the base decision files and saved translations from Git and collects the needed built-in groups in a temporary checkout. The base settings and command never run. Findings that depend on command facts remain unclassified. Review scope and catalog changes alongside decisions. Narrower globs can remove evidence.

**Treat facts and reports as sensitive.** Configuration values, paths, module names, snippets and command results can appear in terminal output, PR summaries, JSON reports or `lean --with-facts` exports. Values are not redacted. Select only shareable files, exclude sensitive configuration and limit access to logs and artifacts.

Checking works offline. Only optional [compilation](generation.md) sends new or changed decision text and the relation catalog to the model provider. Collected facts stay local. A code-only change needs no model access.

The settings module and custom command execute repository code. For fork PRs use an unprivileged `pull_request` job with read-only checkout, no persisted credentials, secrets, write token or OIDC. Use OS-level network restrictions for untrusted code. Child processes and captured streams do not provide isolation.
