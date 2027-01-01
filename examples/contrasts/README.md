# What distinguishes a bad example?

From the repository root, build the CLI and run `node examples/contrasts/compare.mjs`. The script reads [one synthetic decision](example.md) by default. You can pass paths to other local Markdown files, one decision per file. Review the output locally since it can contain source details.

The probe recognizes explicit comment labels in fenced JS or TS, parses the fragments as TSX and prints features shared by every bad example and absent from every good one. Fragments over 4,200 characters are omitted. A missing label skips the decision. A parse error stops the probe. It never runs example code, calls a model or installs a check.

The sample separates on an inferred return type. A private function with an inferred return type is also allowed by this decision. A blanket ban on inferred return types would reject that control. A defensible candidate must additionally bind the export to the **same function**. This missing condition is why [the experiment](../../docs/research/coverage.md) counts separations separately from correct translations.
