import Lean.Data.Json
import Method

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

def main : IO Unit := do
  let stdin ← IO.getStdin
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    match Json.parse line >>= fromJson? >>= evaluate with
    | .error err => throw (IO.userError err)
    | .ok result => IO.println result.compress
