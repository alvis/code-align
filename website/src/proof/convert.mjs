// Snapshot of code-align's src/document/prose.ts with types removed.
const file = (path) => 'file(' + path + ')';
const prohibit = (path) => ({
  when: file(path),
  then: 'never',
});
const requireFile = (from, to) => ({
  when: file(from),
  then: file(to),
});
const lookup = (terms, kind, noun) => {
  const paths = Object.hasOwn(terms, kind) ? terms[kind] : undefined;
  return paths && Object.hasOwn(paths, noun) ? paths[noun] : undefined;
};
const vocabularyRule = (sentence, terms) => {
  const pair = /^(?:every|each) ([a-z-]+) with an? ([a-z -]+) must have an? ([a-z -]+)$/i.exec(
    sentence,
  );
  if (pair) {
    const kind = pair[1].toLowerCase();
    const from = lookup(terms, kind, pair[2].toLowerCase());
    const to = lookup(terms, kind, pair[3].toLowerCase());
    return from && to ? requireFile(from, to) : null;
  }
  const ban = /^no ([a-z-]+) may have an? ([a-z -]+)$/i.exec(sentence);
  if (ban) {
    const path = lookup(terms, ban[1].toLowerCase(), ban[2].toLowerCase());
    return path ? prohibit(path) : null;
  }
  const seed = /^an? ([a-z-]+) named ([\w.-]+) must be allowed to have an? ([a-z -]+)$/i.exec(
    sentence,
  );
  if (seed) {
    const path = lookup(terms, seed[1].toLowerCase(), seed[3].toLowerCase());
    if (path && !/^\.{1,2}$/.test(seed[2])) {
      return {
        possible: file(path.replaceAll('{name}', () => seed[2])),
      };
    }
  }
  return null;
};
function translate(sentence, vocabulary = {}) {
  const text = sentence
    .trim()
    .replaceAll(/\s+/gu, ' ')
    .replace(/\.$/, '')
    .replaceAll(/(?<= )`([^`\s]+)`(?= |$)/gu, '$1');
  if (/[?!`]/u.test(text) || /(?:^|[ /])\.{1,2}(?:[ /]|$)/u.test(text)) {
    return null;
  }
  const required = /^every file matching (\S+) requires (\S+)$/i.exec(text);
  if (required) {
    return requireFile(required[1], required[2]);
  }
  const possible = /^the file (\S+) must be allowed$/i.exec(text);
  if (possible) {
    return {
      possible: file(possible[1]),
    };
  }
  const ban = /^files matching (\S+) are forbidden$/i.exec(text);
  if (ban) {
    return prohibit(ban[1]);
  }
  const imports = /^(?:every file|files) in (\S+) must (?:never|not) import from (\S+)$/i.exec(
    text,
  );
  if (imports) {
    return {
      when: 'imports(' + imports[1] + '/**, ' + imports[2] + '/**)',
      then: 'never',
    };
  }
  const pair = /^every file in (\S+) must have a matching file in (\S+)$/i.exec(text);
  return pair
    ? requireFile(pair[1] + '/{filename}', pair[2] + '/{filename}')
    : vocabularyRule(text, vocabulary);
}

// These meanings belong to the sample project, never to the general checker.
const vocabulary = {
  package: { 'entry point': 'packages/{name}/index.ts', guide: 'docs/{name}/index.md' },
};

const isLiteral = (part) => /^[A-Za-z0-9_@.$~%:#=-]+$/.test(part) && part !== '.' && part !== '..';
const isCapture = (part) => /^\{[A-Za-z_]\w*\}$/.test(part);
const isPath = (p) => typeof p === 'string' && p.length <= 256 && p.split('/').every(isLiteral);

function compile(sentence) {
  if (sentence.length > 400) return null;
  const parsed = translate(sentence, vocabulary);
  if (!parsed) return null;
  const rule = { sentence, ...parsed };
  if (parsed.possible) {
    const path = parsed.possible.slice(5, -1);
    return isPath(path) ? { rule, seed: ['file', path] } : null;
  }
  const body =
    /^file\(([^,()]+)\)$/.exec(parsed.when) ??
    /^imports\(([^,()]+), ([^,()]+)\)$/.exec(parsed.when);
  if (!body) return null;
  const relation = body.length === 2 ? 'file' : 'imports';
  const args = body.slice(1).map((x) => x.split('/'));
  const names = new Set(args.flat().filter(isCapture));
  if (args.flat().some((p) => !isLiteral(p) && !names.has(p) && p !== '**')) return null;
  const head = parsed.then === 'never' ? null : parsed.then.slice(5, -1).split('/');
  if (head?.some((p) => !isLiteral(p) && !names.has(p))) return null;
  return { rule, relation, args, head };
}

// A capture binds one segment. A glob can bind zero or more, never in a head.
function* match(parts, path, bindings, budget, i = 0, j = 0) {
  budget();
  if (i === parts.length) {
    if (j === path.length) yield bindings;
    return;
  }
  const part = parts[i];
  if (part === '**') {
    for (let k = j; k <= path.length; k++) yield* match(parts, path, bindings, budget, i + 1, k);
  } else if (j < path.length) {
    if (isCapture(part) && !bindings.has(part)) {
      yield* match(parts, path, new Map(bindings).set(part, path[j]), budget, i + 1, j + 1);
    } else if ((bindings.get(part) ?? part) === path[j]) {
      yield* match(parts, path, bindings, budget, i + 1, j + 1);
    }
  }
}

// Only facts reachable from required possibilities enter the consistency proof.
// A separate pass on observed facts never adds a missing head to the checkout.
function ground(entries, facts) {
  const known = new Map();
  function intern(tuple) {
    const key = JSON.stringify(tuple);
    if (!known.has(key)) known.set(key, tuple);
    if (known.size > 64) throw new RangeError('The site example supports up to 64 distinct facts.');
    return known.get(key);
  }
  const required = new Set(entries.filter((e) => e.seed).map((e) => intern(e.seed)));
  const observed = new Set(facts.map(intern));
  const forced = new Set(required);
  const causes = new Map();
  const instances = new Map();
  const conflicts = [];
  const issues = [];
  let work = 0;
  function budget() {
    if (++work > 50000) throw new RangeError('Please simplify the patterns in this example.');
  }
  function apply(world, derive) {
    for (const fact of world) {
      for (const [index, p] of entries.entries()) {
        if (p.relation !== fact[0]) continue;
        let envs = [new Map()];
        for (const [i, pattern] of p.args.entries()) {
          const path = fact[i + 1].split('/');
          envs = envs.flatMap((env) => Array.from(match(pattern, path, env, budget)));
        }
        const outputs = new Set(
          envs.map((env) =>
            p.head ? intern(['file', p.head.map((part) => env.get(part) ?? part).join('/')]) : null,
          ),
        );
        for (const missing of outputs) {
          const key = JSON.stringify([index, fact, missing]);
          if (!instances.has(key))
            instances.set(key, { sentence: p.rule.sentence, fact, missing, index });
          if (instances.size > 80)
            throw new RangeError('Please reduce the number of matches for this example.');
          const row = instances.get(key);
          if (derive && !missing) conflicts.push(row);
          if (derive && missing && !world.has(missing)) {
            causes.set(missing, row);
            world.add(missing);
          }
          if (!derive && !world.has(missing)) issues.push(row);
        }
      }
    }
  }
  apply(forced, true);
  apply(observed, false);
  return {
    known: [...known.values()],
    required: [...required],
    forced: [...forced],
    observed: [...observed],
    instances: [...instances.values()],
    causes,
    conflicts,
    issues,
  };
}
// Derive a Lean certificate, not a hard-coded success message. Separate fact
// constructors keep the proof of distinctness independent of string equality.
function generate(entries, model, skipped) {
  const { known, required, observed, instances, forced, causes, conflicts } = model;
  const entry = known.find((f) => f[0] === 'file' && /^packages\/[^/]+\/index\.ts$/.test(f[1]));
  const guide =
    entry &&
    known.find((f) => f[0] === 'file' && f[1] === 'docs/' + entry[1].split('/')[1] + '/index.md');
  const name = (f) => {
    const i = known.indexOf(f);
    if (f === entry) return 'entry';
    if (f === guide) return 'guide';
    return 'fact' + (i + 1);
  };
  const ref = (r) => 'rule' + (instances.indexOf(r) + 1);
  const list = (xs, key) => '[' + xs.map(key).join(', ') + ']';
  const predicate = (xs, key, variable) =>
    xs.map((x) => variable + ' = ' + key(x) + ' ∨ ').join('') + 'False';
  const member = (i) => '(.inr '.repeat(i) + '(.inl rfl)' + ')'.repeat(i);
  const factNames = known.length ? known.map(name) : ['unused'];
  const mapping = known.length
    ? known.map(
        (f) => '  | ' + name(f) + ' => [' + f.map((x) => JSON.stringify(x)).join(', ') + ']',
      )
    : ['  | unused => []'];
  const ruleDefinitions = instances.map(
    (r) =>
      'def ' +
      ref(r) +
      ' : Rule Fact := ⟨[' +
      name(r.fact) +
      '], ' +
      (r.missing ? 'some ' + name(r.missing) : 'none') +
      '⟩',
  );
  const annotation = entries.map(({ rule }, i) => {
    const ids = instances.filter((r) => r.index === i).map(ref);
    return (
      '-- ' +
      (rule.possible
        ? 'Required: ' + rule.possible
        : rule.when + ' → ' + rule.then + '  [' + (ids.join(', ') || 'no matching fact') + ']')
    );
  });
  const definitions = [
    'inductive Fact where',
    '  | ' + factNames.join(' | '),
    '  deriving DecidableEq, Repr',
    'open Fact',
    '',
    'def describe : Fact → List String',
    ...mapping,
    '',
    ...ruleDefinitions,
    'def requiredFacts : List Fact := ' + list(required, name),
    'def observed : List Fact := ' + list(observed, name),
    'def rules : List (Rule Fact) := ' + list(instances, ref),
    '',
    'def required (' +
      (required.length ? 'f' : '_f') +
      ' : Fact) := ' +
      predicate(required, name, 'f'),
    'def active (' +
      (instances.length ? 'r' : '_r') +
      ' : Rule Fact) := ' +
      predicate(instances, ref, 'r'),
  ];
  const world =
    '∃ world : Fact → Prop,\n      (∀ f, required f → world f) ∧ ∀ r, active r → r.holds world';
  const proof = [];
  if (conflicts.length) {
    const ban = conflicts[0];
    proof.push(
      'theorem premise {P : Fact → Prop} {a : Fact} (ha : P a) : ∀ x ∈ [a], P x := by',
      '  intro x hx',
      '  cases hx with',
      '  | head => exact ha',
      '  | tail _ h => cases h',
      '',
      'theorem no_valid_world :',
      '    ¬ ' + world + ' := by',
      '  intro valid',
    );
    function reason(f) {
      const cause = causes.get(f);
      const term = cause
        ? '.step (r := ' +
          ref(cause) +
          ') ' +
          member(instances.indexOf(cause)) +
          ' rfl (premise ' +
          reason(cause.fact) +
          ')'
        : '.need ' + member(required.indexOf(f));
      const id = 'step' + (forced.indexOf(f) + 1);
      proof.push('  have ' + id + ' : Forced required active ' + name(f) + ' :=', '    ' + term);
      return id;
    }
    const last = reason(ban.fact);
    proof.push(
      '  exact (consistent_iff required active).mp valid',
      '    ' + ref(ban) + ' ' + member(instances.indexOf(ban)) + ' rfl (premise ' + last + ')',
    );
  } else {
    function split(variable, branches) {
      if (!branches.length)
        return ['  · intro ' + variable + ' impossible', '    cases impossible'];
      return [
        '  · intro ' + variable + ' h',
        '    rcases h with ' + 'rfl | '.repeat(branches.length) + 'impossible',
        ...branches.map((b) => '    · ' + b),
        '    · cases impossible',
      ];
    }
    proof.push(
      'def candidate : Fact → Prop',
      ...factNames.map(
        (f, i) => '  | ' + f + ' => ' + (forced.includes(known[i]) ? 'True' : 'False'),
      ),
      '',
      'theorem valid_world :',
      '    ' + world + ' := by',
      '  refine ⟨candidate, ?_, ?_⟩',
      ...split(
        'f',
        required.map(() => 'exact True.intro'),
      ),
      ...split(
        'r',
        instances.map((r) =>
          forced.includes(r.fact)
            ? 'intro _; exact True.intro'
            : 'intro all; exact False.elim (all _ (.head _))',
        ),
      ),
    );
  }
  const snippet = definitions.slice(0, -4).join('\n');
  const program = [
    '-- code-align · Decision example for Lean 4.37.1',
    '-- Save as Decision.lean and run lean Decision.lean.',
    '-- Scope: ground instances reached by the supplied seeds or observed facts.',
    '-- The proof assumes the supplied translation and matching are accurate.',
    ...(skipped ? ['-- Excluded sentences requiring review: ' + skipped] : []),
    ...annotation,
    '',
    method,
    '',
    ...definitions,
    '',
    ...proof,
    '',
    '#print axioms consistent_iff',
    '#print axioms ' + (conflicts.length ? 'no_valid_world' : 'valid_world'),
    '',
    evaluator,
    '',
  ].join('\n');
  return { snippet, program };
}
const method = `section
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

end`;
const evaluator = `-- Replay the ground instances and compare the two worlds.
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
#eval ("Broken rules", violations observed)`;

export function convert(sentences = [], facts = []) {
  const unsupported = [];
  const entries = [];
  const valid =
    Array.isArray(sentences) && Array.from(sentences).every((s) => typeof s === 'string');
  for (const item of valid ? sentences : []) {
    const sentence = item.trim();
    if (!sentence) continue;
    const result = compile(sentence);
    if (result) entries.push(result);
    else unsupported.push(sentence);
  }
  const rules = entries.map((e) => e.rule);
  const fail = (error) => ({
    error,
    unsupported,
    rules,
    program: '',
    snippet: '',
    required: [],
    observed: [],
    forced: [],
    conflicts: [],
    issues: [],
    broken: false,
    conflict: false,
  });
  if (!valid) return fail('Enter a list of decision sentences.');
  if (!rules.length) return fail('No supported sentences to check.');
  if (rules.length > 32) return fail('The playground supports up to 32 decisions.');
  if (
    !Array.isArray(facts) ||
    Array.from(facts).some(
      (f) =>
        !Array.isArray(f) ||
        !((f[0] === 'file' && f.length === 2) || (f[0] === 'imports' && f.length === 3)) ||
        !Array.from(f.slice(1)).every(isPath),
    )
  )
    return fail('Use a file or import fact with repository-relative paths.');
  try {
    const model = ground(entries, facts);
    const { required, observed, forced, conflicts, issues } = model;
    return {
      ...generate(entries, model, unsupported.length),
      rules,
      unsupported,
      required,
      observed,
      forced,
      conflicts,
      issues,
      conflict: !!conflicts.length,
      broken: !!issues.length,
    };
  } catch (error) {
    if (error instanceof RangeError) return fail(error.message);
    throw error;
  }
}
