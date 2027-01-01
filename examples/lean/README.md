# The missing guide

The guide can be missing for two very different reasons. A change to the checkout can fail a rule. A new rule can make the decisions impossible to satisfy together. Here is the same example in both forms.

## Reproduce the run

Unpack in a clean directory. Use Lean 4.37.1 with its C compiler driver, Python 3 and Bash.

```sh
bash reproduce.sh
```

The script compiles the original `Method.lean` and `Main.lean` from the code-align implementation at `eab168a`. It checks the example proof in `Guide.lean` and runs the finite tests in `Evidence.lean`. It then builds the real reference executable, verifies four cases and prints its raw JSON response for the conflicting policy with no observed files.

The sample starts with `CONTRIBUTING.md`. A second decision in the captured `contradiction.json` report adds the sentence “Package guides cannot live under docs.” The new rule forbids `file(docs/{name}/index.md)`.

## Revisit the proof

After the initial run, replay any of the following commands in the same directory.

```sh
export LEAN_PATH=.
lean Guide.lean
lean Evidence.lean
./compare < conflict.jsonl
```

The first command after setting the path checks these two theorems.

```text
'consistent_iff' does not depend on any axioms
'no_valid_world' does not depend on any axioms
```

The first theorem verifies the method for ground rules. The second applies it to the specific entry point and guide. The exact proof needs only the instances where the package name is `search`. No world can contain that entry point, obey the requirement for its guide and also obey the ban on that guide.

The executable tests inspect pattern binding, the closure and the matching rule instances. The JSON input is an internal evaluator format. Its rule index 0 is the ban and index 1 requires the guide. The `required` input contains the entry point. An empty `observed` input makes the policy conflict visible even in a checkout with no files. `verify.py` adapts only these captured examples and checks each returned value.

| Case | Policy conflicts | Broken rules in checkout |
| --- | ---: | ---: |
| Guide removed | 0 | 1 |
| Guide restored | 0 | 0 |
| Ban added with no files observed | 1 | 0 |
| Ban added with both files observed | 1 | 1 |

Lean proves the general ground-rule method and this specific contradiction. Running the executable evaluates patterns on this fixture. Neither step verifies the translation of English into checks, source extraction or the TypeScript implementation. The package runs locally in TypeScript. Users need no Lean installation or AI service.
