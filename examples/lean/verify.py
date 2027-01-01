"""Replay the guide example through the real Lean evaluator. Uses only Python stdlib."""
import json
from pathlib import Path
import re
from subprocess import run

capture = json.loads(Path("contradiction.json").read_text())
assert capture["argv"] == ["code-align", "list"] and capture["status"] == 1
output = capture["output"]
doc = Path("CONTRIBUTING.md").read_text()
matches = re.findall(r'  active · CONTRIBUTING\.md#(\S+) “(.+?)”\n    (\{.*\})', output)
assert [m[0] for m in matches] == ["forbid-guides", "package-guide", "search"]
data = {key: json.loads(expression) for key, _, expression in matches}
for key, sentence, expression in matches[1:]:
    assert f"- id: {key}\n    states: {sentence}" in doc
    for field, value in json.loads(expression).items():
        assert f"    {field}: {value}" in doc
assert matches[0][1] == "Package guides cannot live under docs."
assert data["forbid-guides"] == {"when": "file(docs/{name}/index.md)", "then": "never"}
assert data["package-guide"] == {"when": "file(packages/{name}/index.ts)", "then": "file(docs/{name}/index.md)"}
assert data["search"] == {"possible": "file(packages/search/index.ts)"}
source = Path("Guide.lean").read_text()

# A fixture adapter for these particular three examples, not a Markdown parser.
def atom(expr):
    path = re.fullmatch(r'file\((.+)\)', expr)[1]
    parts = ["?name" if p == "{name}" else "=" + p for p in path.split("/")]
    return {"rel":"file", "args":[parts]}

def schema(key):
    rule = data[key]
    head = None if rule["then"] == "never" else atom(rule["then"])
    return {"body":[atom(rule["when"])], "head":head, "guards":[]}

def ground(expr):
    path = re.fullmatch(r'file\((.+)\)', expr)[1].replace("{name}", "search")
    fact = ["file", path]
    assert json.dumps(fact) in source
    return fact

entry = ground(data["search"]["possible"])
guide = ground(data["package-guide"]["then"])
assert ground(data["package-guide"]["when"]) == entry
assert ground(data["forbid-guides"]["when"]) == guide
assert f"[1] file({entry[1]}) must stay possible · CONTRIBUTING.md#search" in output
assert f"[2] file({guide[1]}) required by CONTRIBUTING.md#package-guide" in output
assert ' using [1]\n  forbidden by CONTRIBUTING.md#forbid-guides' in output
assert ' using [2]\n' in output

cases = [
    ("Guide deleted", ["package-guide"], [entry], []),
    ("Guide restored", ["package-guide"], [entry,guide], []),
    ("Ban added, no files observed", ["forbid-guides","package-guide"], [], [[0, [[guide], None]]]),
    ("Ban added, guide restored", ["forbid-guides","package-guide"], [entry,guide], [[0, [[guide], None]]])
]
inputs = [dict(rules=[schema(k) for k in keys],required=[entry],observed=observed)
          for _, keys, observed, _ in cases]
lines = "".join(json.dumps(case,separators=(",",":"))+"\n" for case in inputs)
Path("examples.jsonl").write_text(lines)
Path("conflict.jsonl").write_text(lines.splitlines(keepends=True)[2])
result = run(["./compare"],input=lines,text=True,capture_output=True,check=True)
Path("results.jsonl").write_text(result.stdout)
results = [json.loads(line) for line in result.stdout.splitlines()]
assert len(results)==len(cases)
for (name,keys,observed,conflicts),actual in zip(cases,results):
    broken = []
    if entry in observed and guide not in observed:
        broken.append([keys.index("package-guide"),[[entry],guide]])
    if "forbid-guides" in keys and guide in observed:
        broken.append([keys.index("forbid-guides"),[[guide],None]])
    expected = dict(forced=[entry,guide],conflicts=conflicts,broken=broken,paths=[],observedPaths=[])
    assert actual==expected,(name,actual,expected)
    print(f"{name}: conflicts = {len(actual['conflicts'])}, broken rules = {len(actual['broken'])}")
