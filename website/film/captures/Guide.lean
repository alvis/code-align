import Method

-- The two file facts referenced in the example proof.
abbrev Fact := List String
def entry : Fact := ["file", "packages/search/index.ts"]
def guide : Fact := ["file", "docs/search/index.md"]

-- Ground instances for {name} = search.
def required (f : Fact) := f = entry
def packageGuide : Rule Fact := ⟨[entry], some guide⟩
def forbidGuides : Rule Fact := ⟨[guide], none⟩
def active (r : Rule Fact) := r = packageGuide ∨ r = forbidGuides

-- A singleton premise needs just its one proof.
theorem premise {P : Fact → Prop} {a : Fact} (ha : P a) :
    ∀ x ∈ [a], P x := by
  intro x hx
  cases hx with
  | head => exact ha
  | tail _ h => cases h

-- 1. The search entry point must stay possible.
theorem search_possible : Forced required active entry :=
  .need rfl

-- 2. The package-guide rule forces the corresponding guide.
theorem guide_required : Forced required active guide :=
  .step (r := packageGuide) (.inl rfl) rfl (premise search_possible)

-- 3. The prohibition forbids exactly that guide.
theorem no_valid_world :
    ¬ ∃ world : Fact → Prop,
      (∀ f, required f → world f) ∧ ∀ r, active r → r.holds world := by
  intro valid
  exact (consistent_iff required active).mp valid
    forbidGuides (.inr rfl) rfl (premise guide_required)

#print axioms consistent_iff
#print axioms no_valid_world
