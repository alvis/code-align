# Package and dependency choices · awaiting approval

## Runtime candidates

Stricli is settled for the CLI. The chosen build stack is Presetter 10 with TypeScript 7 and tsrs. Shipping the compiler for runtime import extraction remains a separate decision. Versions are the inspected candidate releases. Recheck documentation, engine ranges and packaging at implementation time.

| Purpose | Recommendation | Alternative and trade-off |
| --- | --- | --- |
| CLI | [`@stricli/core` 1.3.0](https://github.com/bloomberg/stricli/blob/main/docs/docs/features/configuration.mdx) | Already selected. Its version integration supersedes `versionInfo` upstream. Keep the requested 1.3 API. |
| JS and TS imports | [TypeScript 7.1.2](https://www.npmjs.com/package/typescript/v/7.1.2) via Presetter’s `@typescript/native` alias. Use the `/async` project API and `/ast` for syntax and [module resolution](https://www.typescriptlang.org/docs/handbook/modules/reference.html). | Oxc parser and resolver provide another native option. They require separate tests for TypeScript resolution parity. A lexer alone cannot resolve aliases. |
| Checks, exceptions and pnpm workspaces | [`yaml` 2.9.1](https://eemeli.org/yaml/) with `parseDocument`, source ranges, duplicate-key checks and node inspection | `js-yaml` is a smaller surface for plain data, but requires more work to preserve source spans and prohibit aliases. |
| Markdown | [`mdast-util-from-markdown` 2.1.0](https://github.com/syntax-tree/mdast-util-from-markdown#readme) for CommonMark positions | `markdown-it` supplies tokens but needs extra inline source positioning. A custom scanner risks stripping literal underscores and matching examples. The recommended parser adds transitive dependencies. |
| Globs | [`picomatch` 4.0.7](https://github.com/micromatch/picomatch#readme) over paths, including historical Git trees | Node's `path.matchesGlob` is experimental at the Node floor. A custom subset would need a separate workspace glob solution. |
| Settings | [`jiti` 2.7.0](https://github.com/unjs/jiti#readme) async import with filesystem cache disabled | Use compiler transpilation and a Node loader to save a dependency, at the cost of maintaining ESM resolution for local TS helpers. [Node 22.13](https://nodejs.org/download/release/v22.13.0/docs/api/typescript.html) still needs a flag for native stripping and supports only restricted syntax. |

The proposed set has six direct runtime dependencies including Stricli. For imports, start one local compiler service per invocation, load each project once, use `getResolvedModuleFromModuleSpecifier` for program references and retain source locations from the AST. Close the compiler service on success and failure. Measure startup and check the native binary on both Linux and macOS in an installed package. Load it only when the import source is enabled. No added package for Git, process execution, prompting, validation, colors, report rendering or test case generation.

## Presetter 10, TypeScript 7 and tsrs

Follow the [standalone manifest](https://github.com/alvis/presetter/blob/v10.0.0/examples/standalone/package.json), [setup](https://github.com/alvis/presetter/blob/v10.0.0/presets/essentials/src/index.ts) and [delegated scripts](https://github.com/alvis/presetter/blob/v10.0.0/presets/essentials/templates/scripts.yaml).

| Operation | Presetter v10 behaviour |
| --- | --- |
| `pnpm typecheck` | Native TypeScript 7 provides `tsc` via `@typescript/native` aliased to `typescript@^7`. |
| `pnpm build` | [tsrs](https://github.com/oxc-project/tsrs#readme) emits JavaScript and declarations using the generated build configuration. The preset runs `tsc-alias` once for ESM paths. |
| Lint and other development tools | Keep the generated `typescript` compatibility alias for tools that still need the TypeScript 6 JavaScript API. It is development-only. |

If the runtime proposal is approved, move the native alias into runtime dependencies at `npm:typescript@7.1.2` so consumers receive it under the same name. Import its explicit subpaths. Keep tsrs and the compatibility alias out of the shipped runtime dependencies. If another parser is selected, retain the native compiler as a development dependency. In either case, keep the generated build and typecheck delegates.

## Setup after approval

Use pnpm and `presetter use` on a minimal standalone manifest. Compare the resulting files and delegates to [standalone](https://github.com/alvis/presetter/tree/v10.0.0/examples/standalone), then configure the requested `preset("code-align", { extends: [esm, node, strict] })` in that order. Let Presetter generate all owned files. Check the [migration guide](https://github.com/alvis/presetter/blob/main/website/docs/tutorials/migration-guides/v9-to-v10.md) for forwarded `--`, build extensions and Vitest projects. Keep a single MIT ESM package, Node `^22.13.0 || ^24.0.0 || >=26.0.0`, `#*` into `./src/*.ts` and `publishConfig.imports` into `./lib/*.js`. Expose the typed configuration helper at the package root. Verify actual packed contents and imports, including omission of Lean and examples. No publishing step.

Follow [Presetter entry](https://github.com/alvis/presetter/blob/v10.0.0/packages/presetter/src/executable/entry.ts), [entry tests](https://github.com/alvis/presetter/blob/v10.0.0/packages/presetter/spec/executable/entry.spec.ts), [launcher](https://github.com/alvis/presetter/blob/v10.0.0/packages/presetter/bin/cli.js), [index](https://github.com/alvis/presetter/blob/v10.0.0/packages/presetter/src/executable/index.ts) and [error handling](https://github.com/alvis/presetter/blob/v10.0.0/packages/presetter/src/executable/error.ts). Cross-check [open-agent's manifest](https://github.com/alvis/open-agent/blob/9eac822c5416b0696b38c7d62b1059a5871de63f/package.json), [preset](https://github.com/alvis/open-agent/blob/9eac822c5416b0696b38c7d62b1059a5871de63f/presetter.config.ts) and [launcher](https://github.com/alvis/open-agent/blob/9eac822c5416b0696b38c7d62b1059a5871de63f/bin/cli.mjs) for single-package conventions. Use the requested presets, Node range and error mapping here.

## CI and evidence

Call [quality.yaml@v10.0.0](https://github.com/alvis/presetter/blob/v10.0.0/.github/workflows/quality.yaml) with `conflict-gate: false` to avoid pull request API lookups and `changed-only: false` for full tests and coverage. [CI documentation](https://github.com/alvis/presetter/blob/main/website/docs/advanced/continuous-integration.md) explains the defaults and draft skip. Run a separate, stable Lean comparison job on every PR, including drafts, so relevant changes cannot bypass it through a path filter. Require its status in branch protection when the repository owner enables that setting. Pin [Lean 4.37.1](https://lean-lang.org/doc/reference/4.37.1/), build with Lake and run [the comparison](evaluation.md). Run the installed tool against its own accepted checks and the local PR base on every PR, including documentation changes. Use a full-history checkout.

Mirror `src/` in `spec/`. Keep strict 100% branches, functions, statements and lines, including error paths and executable startup. No coverage escapes. Check exact stdout, stderr and exit status for every report variant, unsupported input, unresolvable imports, unknown sources, stale exceptions and failures in each layer. Include negative controls and malformed command fixtures. In a clean Linux and macOS matrix install the packed tarball into empty Git repositories, feed both policy choices to `init`, check the empty result and warnings, add an example and test a failure. Verify that `--force` is needed to overwrite either generated file. Do not publish.
