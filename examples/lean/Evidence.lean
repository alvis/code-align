import Main
import Guide

/- Executable checks of one fixture. These are tests, distinct from the two
   checked proofs in Guide.lean and Method.lean. -/
def packagePattern : Atom := ⟨"file", [["=packages", "?name", "=index.ts"]]⟩
def guidePattern : Atom := ⟨"file", [["=docs", "?name", "=index.md"]]⟩
def needsGuide : Schema := ⟨[packagePattern], some guidePattern, []⟩
def banGuides : Schema := ⟨[guidePattern], none, []⟩
def rules : List Schema := [banGuides, needsGuide]
def exampleInput : Input := ⟨rules, [entry], []⟩

-- Bind {name} and verify the requirement on the observed entry.
#guard pattern packagePattern.args.head! "packages/search/index.ts" [] ==
  [[("?name", "search")]]
#guard instances [needsGuide] [entry] == [(0, [entry], some guide)]

-- Check the two forced facts and the exact evidence for both rules.
def forced := (saturate rules (bound exampleInput) [entry]).toOption
#guard forced == some [entry, guide]
#guard instances rules [entry, guide] ==
  [(0, [guide], none), (1, [entry], some guide)]

-- Display the computed paths from the evaluator.
#eval forced
#eval instances rules [entry, guide]
