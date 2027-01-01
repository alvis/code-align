# code-align documentation

The interactive playground turns supported English sentences and example repository facts into checks and a downloadable Lean 4 program. Everything in that editor runs in the visitor’s browser. A separate pull request example replays recorded CLI results. The site never receives the text, the facts or a copy of the visitor’s repository.

## Run the site

Use Node.js 24 and pnpm 11.25.0. From the website directory, run these commands.

```sh
pnpm install --frozen-lockfile
pnpm start
```

Run `pnpm build` to produce a static site and verify internal links and anchors. Run `pnpm serve` to preview the production build. This preview assumes the site is at the root of its host. Update the canonical origin and review the pre-release download before publication.

## Reproduce the examples

The preview includes the package built from code-align commit `983e048`. The CLI built with `pnpm build` at the repository root is the default for `pnpm test`. To use the same tarball as readers, install it into a temporary directory.

```sh
dir=$(mktemp -d)
npm install --prefix "$dir" --ignore-scripts --no-audit --no-fund ./static/code-align.tgz
CODE_ALIGN_BIN="$dir/node_modules/.bin/code-align" pnpm test
```

The test invokes the CLI against four disposable Git examples. It checks exit status, schema version, expected finding kinds and the complete JSON report. After an intentional change, use the same environment setting with `node scripts/fixtures.mjs --write` and review the resulting diff.

## Verify the playground

Run `node scripts/proof-test.mjs` to check the converted sentences, facts and generated Lean code. Set `LEAN_BIN` to the path of Lean 4.37.1 to run the proof checker on the downloaded programs as well.

The converter mirrors the CLI’s recognition of supported sentences. It supplies a sample project vocabulary and enumerates the concrete rule instances for the input. The proof applies to those instances. Neither the compiler nor an AI system interprets unrestricted prose. Unrecognized decisions are flagged for review. Keep the converter synchronized with the CLI when changing the supported wording.

## Film and artwork

The [90-second example](film/README.md) replays the earlier CLI at `e3eb030` on a sample pull request. It shows an automatic check at 0:15, a conflict at 0:39 and the Lean program at 0:54. The film includes ElevenLabs narration, an original score and captions. The player includes a transcript and chapter controls.

The prism illustration is an original generated asset. Canvas draws the moving light paths and waves independently. The site respects reduced motion and stops the animation loops when their sections leave the viewport. Inter and JetBrains Mono come from Fontsource. Instrument Serif is served locally under the SIL Open Font License in `static/serif-LICENSE.txt`. The GitHub mark comes from Simple Icons.
