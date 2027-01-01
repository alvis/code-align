-- Includes observed facts.
-- Suspended rules omitted: 0
-- Computed imports unseen: 0
import Lean.Data.Json

section
/-- one ground instance of a rule: when every fact of `body` holds, `head` must hold; with no head, never -/
structure Rule (Fact : Type) where
  body : List Fact
  head : Option Fact

variable {Fact : Type}

def Rule.holds (r : Rule Fact) (world : Fact → Prop) : Prop :=
  (∀ f ∈ r.body, world f) → match r.head with
    | some h => world h
    | none => False

/-- what the rules force once every required fact is present -/
inductive Forced (required : Fact → Prop) (rules : Rule Fact → Prop) : Fact → Prop
  | need {f} : required f → Forced required rules f
  | step {r h} : rules r → r.head = some h → (∀ f ∈ r.body, Forced required rules f) → Forced required rules h

/-- some world obeys every rule and has every required fact, exactly when nothing forced is forbidden -/
theorem consistent_iff (required : Fact → Prop) (rules : Rule Fact → Prop) :
    (∃ world : Fact → Prop, (∀ f, required f → world f) ∧ ∀ r, rules r → r.holds world) ↔
      ∀ r, rules r → r.head = none → ¬ ∀ f ∈ r.body, Forced required rules f := by
  constructor
  · rintro ⟨world, has, obeys⟩ r listed never all
    have least : ∀ f, Forced required rules f → world f := by
      intro f forced
      induction forced with
      | need n => exact has _ n
      | step inn eq _ ih => have h := obeys _ inn ih; rw [eq] at h; exact h
    have h := obeys r listed fun f m => least f (all f m)
    rw [never] at h; exact h
  · intro clear
    refine ⟨Forced required rules, fun _ n => .need n, fun r listed all => ?_⟩
    cases eq : r.head with
    | none => exact clear r listed eq all
    | some h => exact .step listed eq all

/-- info: 'consistent_iff' does not depend on any axioms -/
#guard_msgs in
#print axioms consistent_iff

/-- Retain only the ground instances admitted by a predicate on the bindings. -/
def enabledInstance {Schema Env : Type}
    (rules : Schema → Prop) (ground : Schema → Env → Rule Fact)
    (keep : Schema → Env → Bool) (r : Rule Fact) : Prop :=
  ∃ s e, rules s ∧ keep s e = true ∧ ground s e = r

/-- A comparison of bound values is independent of the world. Filtering by
such a comparison preserves the ground consistency criterion. -/
theorem guarded_consistent {Schema Env : Type}
    (required : Fact → Prop) (rules : Schema → Prop)
    (ground : Schema → Env → Rule Fact) (keep : Schema → Env → Bool) :
    (∃ world : Fact → Prop, (∀ f, required f → world f) ∧
      ∀ s e, rules s → keep s e = true → (ground s e).holds world) ↔
      ∀ s e, rules s → keep s e = true → (ground s e).head = none →
        ¬ ∀ f ∈ (ground s e).body, Forced required (enabledInstance rules ground keep) f := by
  have base := consistent_iff required (enabledInstance rules ground keep)
  constructor
  · rintro ⟨world, start, obey⟩ s e hs he h
    apply base.mp _ _ ⟨s, e, hs, he, rfl⟩ h
    refine ⟨world, start, ?_⟩
    rintro _ ⟨s', e', hs', he', rfl⟩
    exact obey s' e' hs' he'
  · intro clear
    have ok : ∀ r, enabledInstance rules ground keep r → r.head = none →
        ¬ ∀ f ∈ r.body, Forced required (enabledInstance rules ground keep) f := by
      rintro _ ⟨s, e, hs, he, rfl⟩
      exact clear s e hs he
    obtain ⟨world, start, obey⟩ := base.mpr ok
    exact ⟨world, start, fun s e hs he => obey _ ⟨s, e, hs, he, rfl⟩⟩

/-- info: 'guarded_consistent' does not depend on any axioms -/
#guard_msgs in
#print axioms guarded_consistent

/-- A finite evaluator certifies its result by derivations for every addition
and closure under every positive instance. These two checks suffice. -/
theorem result_iff (required : Fact → Prop) (rules : Rule Fact → Prop)
    (result : Fact → Prop) (start : ∀ f, required f → result f)
    (closed : ∀ r, rules r → ∀ h, r.head = some h → (∀ f ∈ r.body, result f) → result h)
    (explained : ∀ f, result f → Forced required rules f) (f : Fact) :
    result f ↔ Forced required rules f := by
  refine ⟨explained f, ?_⟩
  intro h
  induction h with
  | need n => exact start _ n
  | step inn eq _ ih => exact closed _ inn _ eq ih

/-- info: 'result_iff' does not depend on any axioms -/
#guard_msgs in
#print axioms result_iff

end

open Lean

abbrev Tuple := List String
abbrev Env := List (String × String)

structure Atom where
  rel : String
  args : List (List String)
  deriving FromJson

structure Schema where
  body : List Atom
  head : Option Atom
  guards : List (List (String × List (List String)))
  deriving FromJson

structure Input where
  rules : List Schema
  required : List Tuple
  observed : List Tuple
  deriving FromJson

def bindName (key value : String) (env : Env) : List Env :=
  match env.lookup key with
  | some old => if old == value then [env] else []
  | none => [(key,value) :: env]

/-- Enumerate every split, including a zero length match at the end. -/
def segments : List String → List String → Env → List Env
  | [], xs, e => if xs.isEmpty then [e] else []
  | p :: ps, xs, e =>
    if p == "**" then
      (List.range (xs.length + 1)).flatMap fun n => segments ps (xs.drop n) e
    else match xs with
      | [] => []
      | x :: rest =>
        if p == "=" ++ x then segments ps rest e
        else if p.startsWith "?" && !x.isEmpty then
          (bindName p x e).flatMap fun env => segments ps rest env
        else []

def pattern (ps : List String) (value : String) (env : Env) : List Env :=
  match ps with
  | [p] => if p.startsWith "@" then bindName p value env
           else if p == "=" ++ value then [env]
           else segments ps (if value.isEmpty then [] else value.splitOn "/") env
  | _ => segments ps (if value.isEmpty then [] else value.splitOn "/") env

def excluded (s : Schema) (env : Env) : Bool :=
  s.guards.any fun guard => guard.all fun (key, choices) =>
    choices.any fun p => !(pattern p ((env.lookup key).getD "") env).isEmpty

def render (env : Env) (a : Atom) : Tuple :=
  a.rel :: a.args.map fun arg =>
    String.intercalate "/" (arg.map fun p => (env.lookup p).getD (p.drop 1).toString)

/-- Only actual edges seed reachability. Repeated composition with a direct
edge needs at most the number of edges, even for a simple cycle. -/
def reach (rel : String) (world : List Tuple) : List Tuple :=
  let edges := world.filterMap fun
    | [r,x,y] => if r ++ "+" == rel then some (x,y) else none
    | _ => none
  let step := fun (pairs : List (String × String)) =>
    (pairs ++ pairs.flatMap fun (x,y) =>
      edges.filterMap fun (u,v) => if y == u then some (x,v) else none).eraseDups
  (edges.length.repeat step edges).map fun (x,y) => [rel,x,y]

abbrev Instance := Nat × List Tuple × Option Tuple

def instances (rules : List Schema) (world : List Tuple) : List Instance :=
  (rules.zipIdx.flatMap fun (s,i) =>
    let joins := s.body.foldl (fun (acc : List (Env × List Tuple)) a =>
      let rows := if a.rel.endsWith "+" then reach a.rel world
                  else world.filter fun t => t.head? == some a.rel
      acc.flatMap fun (bindings, facts) => rows.flatMap fun row =>
        let hits := (a.args.zip (row.drop 1)).foldl
          (fun es (p,v) => es.flatMap (pattern p v)) [bindings]
        hits.map fun e => (e, facts ++ [row])) [([],[])]
    joins.filterMap fun (e,body) =>
      if excluded s e then none else some (i, body, s.head.map (render e))).eraseDups

def saturate (rules : List Schema) : Nat → List Tuple → Except String (List Tuple)
  | 0, _ => .error "closure bound exhausted"
  | n + 1, world =>
    let next := (world ++ (instances rules world).filterMap (·.2.2)).eraseDups
    if next.length == world.length then .ok world else saturate rules n next

/-- Bound new facts by the number of assignments to head variables.
Whole captures can only copy values or take a value from a finite segment template. -/
def bound (input : Input) : Nat :=
  let heads := input.rules.filterMap (·.head)
  let initial := input.required.flatten
  let parts := initial ++ ((input.rules.flatMap (·.body)) ++ heads).flatMap
    (fun a => a.args.flatten.map fun p => (p.drop 1).toString)
  let count := 1 + (parts.flatMap fun p => p.splitOn "/").length
  let args := heads.flatMap (·.args)
  let size := initial.length + 1 + (args.map fun arg =>
    count ^ (arg.filter (·.startsWith "?")).length).sum
  1 + (heads.map fun a => size ^ a.args.length).sum

def evaluate (input : Input) : Except String Json := do
  let forced ← saturate input.rules (bound input) input.required.eraseDups
  let failures := fun (world : List Tuple) => (instances input.rules world).filter fun
    | (_,_,none) => true
    | (_,_,some h) => !world.contains h
  let paths := fun (world : List Tuple) => ((input.rules.flatMap (·.body)).filter
    (fun a => a.rel.endsWith "+") |>.flatMap (fun a => reach a.rel world)).eraseDups
  return Json.mkObj [
    ("forced", toJson forced), ("conflicts", toJson (failures forced)),
    ("broken", toJson (failures input.observed)),
    ("paths", toJson (paths forced)), ("observedPaths", toJson (paths input.observed))]

structure Snapshot where
  ruleKeys : List (String × String)
  requiredKeys : List (String × String)
  input : Input
  deriving FromJson

def replay (text : String) : Except String Json := do
  let snap : Snapshot ← fromJson? (← Json.parse text)
  let result ← evaluate snap.input
  return Json.mkObj [
    ("ruleKeys", toJson snap.ruleKeys),
    ("requiredKeys", toJson snap.requiredKeys),
    ("result", result)]

-- Run with lean Snapshot.lean using Lean 4.37.1.
-- Each conflict or broken rule starts with a zero-based index into ruleKeys.
-- The theorems above cover the ground method. This run evaluates the supplied
-- rules and facts. Their agreement with the source text needs separate review.
def snapshotData : String := r#"
{
  "ruleKeys": [
    [
      "CONTRIBUTING.md",
      "syntax-2127780f3030f9cb"
    ],
    [
      "CONTRIBUTING.md",
      "syntax-63e330e42e150880"
    ],
    [
      "CONTRIBUTING.md",
      "syntax-7e95bceea8bfe1f2"
    ],
    [
      "CONTRIBUTING.md",
      "syntax-d13b91d5c1629fed"
    ]
  ],
  "requiredKeys": [],
  "input": {
    "rules": [
      {
        "body": [
          {
            "rel": "returnAnnotation",
            "args": [
              [
                "**"
              ],
              [
                "**"
              ],
              [
                "=inferred"
              ]
            ]
          }
        ],
        "guards": [],
        "head": null
      },
      {
        "body": [
          {
            "rel": "flowCall",
            "args": [
              [
                "@file"
              ],
              [
                "?site"
              ],
              [
                "=publish"
              ]
            ]
          }
        ],
        "guards": [],
        "head": {
          "rel": "beforeCall",
          "args": [
            [
              "@file"
            ],
            [
              "?site"
            ],
            [
              "=validate"
            ]
          ]
        }
      },
      {
        "body": [
          {
            "rel": "parameterWrite",
            "args": [
              [
                "**"
              ],
              [
                "**"
              ]
            ]
          }
        ],
        "guards": [],
        "head": null
      },
      {
        "body": [
          {
            "rel": "importedCall",
            "args": [
              [
                "**"
              ],
              [
                "=tools"
              ],
              [
                "=archive"
              ]
            ]
          }
        ],
        "guards": [],
        "head": null
      }
    ],
    "required": [],
    "observed": [
      [
        "callContext",
        "src/post.ts",
        "then",
        "validate"
      ],
      [
        "calls",
        "src/post.ts",
        "old"
      ],
      [
        "calls",
        "src/post.ts",
        "publish"
      ],
      [
        "calls",
        "src/post.ts",
        "validate"
      ],
      [
        "declares",
        "src/post.ts",
        "function",
        "change"
      ],
      [
        "declares",
        "src/post.ts",
        "function",
        "post"
      ],
      [
        "file",
        "CONTRIBUTING.md"
      ],
      [
        "file",
        "alignment.config.ts"
      ],
      [
        "file",
        "src/post.ts"
      ],
      [
        "flowCall",
        "src/post.ts",
        "104",
        "publish"
      ],
      [
        "flowCall",
        "src/post.ts",
        "90",
        "validate"
      ],
      [
        "importGroup",
        "src/post.ts\u00231",
        "package"
      ],
      [
        "importedCall",
        "src/post.ts",
        "tools",
        "archive"
      ],
      [
        "moduleSpecifier",
        "src/post.ts",
        "tools"
      ],
      [
        "parameterWrite",
        "src/post.ts",
        "value"
      ],
      [
        "precedes",
        "src/post.ts",
        "module",
        "import",
        "function"
      ],
      [
        "requiredParameter",
        "src/post.ts",
        "function",
        "change",
        "1"
      ],
      [
        "requiredParameter",
        "src/post.ts",
        "function",
        "post",
        "1"
      ],
      [
        "returnAnnotation",
        "src/post.ts",
        "change",
        "explicit"
      ],
      [
        "returnAnnotation",
        "src/post.ts",
        "post",
        "inferred"
      ],
      [
        "sourceLanguage",
        "src/post.ts",
        "typescript"
      ],
      [
        "staticImport",
        "src/post.ts",
        "tools",
        "src/post.ts\u00231"
      ],
      [
        "typeUse",
        "src/post.ts",
        "boolean"
      ],
      [
        "typeUse",
        "src/post.ts",
        "number"
      ],
      [
        "typeUse",
        "src/post.ts",
        "void"
      ]
    ]
  }
}
"#

#eval show IO Unit from do
  match replay snapshotData with
  | .error err => throw (IO.userError err)
  | .ok result => IO.println result.compress
