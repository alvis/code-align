#!/usr/bin/env bash
# Verify that the comparison detects independent defects in cycle and path handling.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{scripts,lean/.lake/build/bin,lib/engine}
cp scripts/compare.mjs "$work/scripts/"
cp lean/{*.lean,lean-toolchain,lakefile.toml,lake-manifest.json} "$work/lean/"
cp lean/.lake/build/bin/compare "$work/lean/.lake/build/bin/"
echo '{"type":"module"}' > "$work/package.json"
expect_mismatch() {
  if (cd "$work" && node scripts/compare.mjs >out 2>&1); then
    echo "Missed the defect in $1" >&2
    exit 1
  fi
  grep -q 'AssertionError.*case [0-9]' "$work/out" || { cat "$work/out" >&2; exit 1; }
  echo "Detected the defect in $1"
}
sed 's/const seen = new Set();/const seen = new Set([start]);/' lib/engine/index.js > "$work/lib/engine/index.js"
expect_mismatch TypeScript
cp lib/engine/index.js "$work/lib/engine/"
sed 's/(edges.length.repeat step edges)/edges/' lean/Main.lean > "$work/lean/Main.lean"
rm "$work/lean/.lake/build/bin/compare"
(cd "$work/lean" && lake build)
expect_mismatch Lean
