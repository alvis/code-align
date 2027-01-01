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
