# Configuration and fact sources

## Settings

`alignment.config.ts` default-exports the result of `defineConfig` from the package root. Provide types and validate at runtime. The following is an example configuration, with placeholders chosen by a repository.

```ts
import { defineConfig } from "code-align"

export default defineConfig({
  decisions: ["docs/decisions/**/*.md"],
  replacement: "partial",
  vocabulary: {
    package: {
      "entry point": "packages/{name}/index.ts",
      guide: "docs/{name}/index.md"
    }
  },
  sources: {
    file: true,
    depends: true,
    imports: { include: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"] },
    command: {
      argv: ["node", "tools/observations.mjs"],
      relations: { route: 1, points: 2, registered: 1, redirects: 2 }
    }
  }
})
```

The optional `vocabulary` associates a subject with nouns and their file paths. Use lower-case English words and hyphens for subjects. A noun can contain several words separated by spaces. Each value must be a repository-relative file template with at least one `{name}` segment. Other segments are literal. These templates give [supported sentences](language.md) a precise meaning. Both sides of a revision comparison use the current vocabulary. Review changes to the settings separately, because a pull request can change how the same sentence is interpreted.

All objects are closed. The only configuration fields are those shown above. Set `file` or `depends` to true to enable it. Set `imports` to an object with one nonempty array of inclusion globs. The command object takes a nonempty string vector `argv` and a nonempty name-to-arity map `relations`. Require nonempty `decisions`, `replacement` and an explicit `sources` map. An omitted source is off. `init` proposes tracked files and workspace dependencies plus imports of tracked JS/TS sources when present. Only enable a source the repository can provide. A non-JS project can use `file` alone. Globs are root-relative with slash separators, `*`, `?`, `**`, braces, classes, dotfiles and leading `!` exclusions. Union positive patterns and subtract exclusions. Reject escaping paths and malformed settings. Resolve symlinks to check containment. Never follow a directory cycle. Reject undecodable names and inputs.

## Evidence

- **`file/1`** uses Git's NUL-delimited index, with paths relative to the repository root. Ignore rules normally keep untracked files out of this set. Git still lists an already tracked file that later matches `.gitignore`. Document that distinction explicitly. Fail for an unreadable index, unresolved merge or missing tracked input. A path has no line.
- **`depends/2`** uses the root and workspace package manifests. Expand pnpm workspace package patterns or `package.json` workspaces (array or `packages` list). Use pnpm semantics including the root and excluding dependency installations. Refuse conflicting inventories, duplicate names, invalid manifests and missing local targets. With no workspaces a single valid package has no inter-workspace edges. Read dependencies, development, peer and optional dependencies. Map local names and explicit local aliases or directory specifications to package folders, with `.` for the root. Count named workspace-to-workspace declarations regardless of installed versions. Registry-only packages outside the inventory yield no local edge. Report the declaring key's line. Fail ambiguous or unsupported local specifications.
- **`imports/2`** takes a nonempty include list of tracked source paths, including JSX, TSX, module variants and declarations. An explicitly enabled include with no source matches is a configuration error. Targets may lie beyond the importer scope. Parse each selected file once into a syntax tree and fail syntax diagnostics. Include static, side-effect, type-only, inline type, import types, re-export, import-equals and literal dynamic imports. Count literal CommonJS `require` calls conservatively. Preserve each specifier line. A template without substitutions is literal. Surface every computed target with expression and location as unseen, including computed `require`. Comments and strings resembling imports produce no edges.
- Load the nearest applicable tsconfig or jsconfig, including inherited options and project references. With no config use TypeScript bundler resolution with JS, package imports and exports enabled. Cache per project, resolution mode, issuer and specifier. Resolve aliases, package `imports` conditions, workspace subpaths, extension substitution and index files. Prefer actual in-repository implementation files for value imports. Never silently resolve a value to a declaration stub when its local implementation is unknown. Report unresolved or ambiguous internal references, invalid configs, read errors and aliases escaping the repository as fatal. Include resolved local targets with normalized root-relative paths. Recognize external packages through declared dependencies or resolved external installations and Node built-ins. An unknown bare specifier is an error. Check local mappings and workspace names before skipping externals. A broken alias cannot quietly fall back to an unrelated external package.
- Build required outputs before checking a launcher that imports generated code, or explicitly select only the source roots under review. For the package itself build first, then examine `src/**`. The repository command also emits `reference/3` as specified in [the evaluation decision](../architecture/decisions/adr-2-evaluation.md). An omitted built-in cannot be redefined by a command.

## Command protocol v1

Run one executable plus arguments from the Git root without shell interpolation. The command configuration declares each additional relation and its positive safe integer arity even if its result is empty. Enforce distinct relation names, no reserved built-in names and no suffix `+`. Require exactly one JSON object on stdout. Example for the settings above.

```json
{
  "schemaVersion": 1,
  "relations": {
    "route": [{"values":["home"]}],
    "points": [{"values":["home","pages/front"],"path":"src/home.ts","line":12}],
    "registered": [{"values":["pages/front"],"path":"pages/front.md"}],
    "redirects": []
  }
}
```

Require exactly the declared keys and arrays of objects with exactly `values` and optional `path` and `line`. Values are ordered text strings with the declared arity. A path is a nonempty normalized repository-relative file path. A line requires a path and a positive safe integer within the file. Validate supplied locations. Reject duplicate keys, extra data, invalid encoding, invalid Unicode, wrong versions and additional fields. Use JSON syntax validation before inspecting a duplicate-preserving parse tree for duplicate names, including escaped equivalents. Ensure strict parsing also for package manifests. Treat nonzero status, a signal, truncation or malformed output as exit 2. Keep source diagnostics on stderr. Preserve all locations when merging duplicate tuples. Validate the relation catalog against every in-force check and seed before collection. `facts [relation]` rejects unknown filters.

## Trust boundary

Checks use local Git objects, local resolution and local commands only. Disable Git lazy fetch and interactive prompting. No checking code calls a model or a network service. Running the config and command executes repository code. A child process with captured streams protects the report protocol from incidental logging. It cannot guarantee isolation or prevent malicious network access. Require offline commands and document OS-level network isolation for untrusted runs. Use fork-safe `pull_request` jobs, read-only checkout without persisted credentials, no secrets, no write token or OIDC, and no privileged follow-up that executes artifacts. Review facts and configuration changes alongside document changes. A strict schema can detect missing keys, never a source that lies with a plausible empty array.
