-- code-align · Decision example for Lean 4.37.1
-- Save as Decision.lean and run lean Decision.lean.
-- Scope: ground instances reached by the supplied seeds or observed facts.
-- The proof assumes the supplied translation and matching are accurate.
-- file(packages/{name}/index.ts) → file(docs/{name}/index.md)  [rule1]
-- Required: file(packages/search/index.ts)
-- file(docs/{name}/index.md) → never  [rule2]

section
/-- A ground rule requires its head whenever its entire body holds. A missing head forbids that match. -/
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

end

inductive Fact where
  | entry | guide
  deriving DecidableEq, Repr
open Fact

def describe : Fact → List String
  | entry => ["file", "packages/search/index.ts"]
  | guide => ["file", "docs/search/index.md"]

def rule1 : Rule Fact := ⟨[entry], some guide⟩
def rule2 : Rule Fact := ⟨[guide], none⟩
def requiredFacts : List Fact := [entry]
def observed : List Fact := []
def rules : List (Rule Fact) := [rule1, rule2]

def required (f : Fact) := f = entry ∨ False
def active (r : Rule Fact) := r = rule1 ∨ r = rule2 ∨ False

theorem premise {P : Fact → Prop} {a : Fact} (ha : P a) : ∀ x ∈ [a], P x := by
  intro x hx
  cases hx with
  | head => exact ha
  | tail _ h => cases h

theorem no_valid_world :
    ¬ ∃ world : Fact → Prop,
      (∀ f, required f → world f) ∧ ∀ r, active r → r.holds world := by
  intro valid
  have step1 : Forced required active entry :=
    .need (.inl rfl)
  have step2 : Forced required active guide :=
    .step (r := rule1) (.inl rfl) rfl (premise step1)
  exact (consistent_iff required active).mp valid
    rule2 (.inr (.inl rfl)) rfl (premise step2)

#print axioms consistent_iff
#print axioms no_valid_world

-- Replay the ground instances and compare the two worlds.
def triggered (world : List Fact) (r : Rule Fact) : Bool :=
  r.body.all fun f => world.contains f

def step (world : List Fact) : List Fact :=
  (world ++ (rules.filter (triggered world)).filterMap Rule.head).eraseDups

-- Each round adds a new positive head or has already reached a fixed point.
def forcedFacts := rules.length.repeat step requiredFacts

def violations (world : List Fact) : List Nat :=
  rules.zipIdx.filterMap fun (r,i) =>
    if triggered world r && !r.head.any world.contains then some (i + 1) else none

#eval ("Required", requiredFacts.map describe)
#eval ("Forced", forcedFacts.map describe)
#eval ("Observed", observed.map describe)
#eval ("Contradicting rules", violations forcedFacts)
#eval ("Broken rules", violations observed)
