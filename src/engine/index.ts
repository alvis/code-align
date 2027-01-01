import type { Atom, Fact, Rule } from '#rule/types';

type Names = Record<string, string>;
interface Row {
  tuple: Fact;
  evidence: Fact[];
}
interface Table {
  rows: Row[];
  columns: Map<number, Map<string, Row[]>>;
}
export interface Hit {
  index: number;
  facts: Fact[];
  premises: Fact[][];
  expected: Fact | null;
}
const key = (f: Fact): string => JSON.stringify(f);

/**
 * Bind a fresh capture or require equality with its existing value.
 * @param env Bindings from preceding matches
 * @param name Capture token including its mode
 * @param value Input to validate
 * @returns A compatible environment or no matches
 */
function bind(env: Names, name: string, value: string): Names[] {
  if (Object.hasOwn(env, name)) {
    return env[name] === value ? [env] : [];
  }

  return [{ ...env, [name]: value }];
}

/**
 * Enumerate segment assignments, including every globstar split.
 * @param parts Compiled pattern tokens
 * @param value Input to validate
 * @param env Bindings from preceding matches
 * @returns Bindings that match the entire argument
 */
function match(parts: string[], value: string, env: Names): Names[] {
  if (parts.length === 1) {
    const p = parts[0]!;
    if (p === '**') {
      return [env];
    }
    if (p.startsWith('@')) {
      return bind(env, p, value);
    }
    if (p.startsWith('=')) {
      return p.slice(1) === value ? [env] : [];
    }
  }
  const path = value === '' ? [] : value.split('/');
  function walk(i: number, j: number, names: Names): Names[] {
    if (i === parts.length) {
      return j === path.length ? [names] : [];
    }
    const token = parts[i]!;
    if (token === '**') {
      const result: Names[] = [];
      for (let k = j; k <= path.length; k++) {
        result.push(...walk(i + 1, k, names));
      }

      return result;
    }
    const segment = path[j];
    if (segment === undefined) {
      return [];
    }
    if (token.startsWith('?') && segment) {
      return bind(names, token, segment).flatMap((next) =>
        walk(i + 1, j + 1, next),
      );
    }

    return token === '=' + segment ? walk(i + 1, j + 1, names) : [];
  }

  return walk(0, 0, env);
}

/**
 * Instantiate a conclusion using the matched bindings.
 * @param atom Positive conclusion
 * @param names Bindings for the current rule
 * @returns One ground fact
 */
function fill(atom: Atom, names: Names): Fact {
  return [
    atom.rel,
    ...atom.args.map((parts) =>
      parts.map((part) => names[part] ?? part.slice(1)).join('/'),
    ),
  ];
}

// Keep real edges in each shortest witness. A start is visited only if a path returns to it.
/**
 * Search from each origin without assuming a zero-length path.
 * @param rel Binary relation with a trailing plus
 * @param edges Direct edges with their evidence
 * @returns Reachable pairs with shortest witnesses
 */
function reach(rel: string, edges: Row[]): Row[] {
  const outgoing = new Map<string, Fact[]>();
  for (const { tuple } of edges) {
    const from = tuple[1]!;
    if (!outgoing.has(from)) {
      outgoing.set(from, []);
    }
    outgoing.get(from)!.push(tuple);
  }
  const paths: Row[] = [];
  for (const start of outgoing.keys()) {
    const seen = new Set<string>();
    const queue: Array<[string, Fact[]]> = [[start, []]];
    let cursor = 0;
    while (cursor < queue.length) {
      const [from, path] = queue[cursor++]!;
      for (const edge of outgoing.get(from) ?? []) {
        const to = edge[2]!;
        if (seen.has(to)) {
          continue;
        }
        seen.add(to);
        const evidence = [...path, edge];
        paths.push({ tuple: [rel, start, to], evidence });
        queue.push([to, evidence]);
      }
    }
  }

  return paths;
}

// Build columns only for equality lookups requested in this snapshot. Each
// bucket is a subsequence of the original rows, including reachability rows.
const lookup = (table: Table, column: number, value: string): Row[] => {
  let buckets = table.columns.get(column);
  if (!buckets) {
    buckets = new Map<string, Row[]>();
    for (const row of table.rows) {
      const part = row.tuple[column]!;
      const group = buckets.get(part);
      if (group) {
        group.push(row);
      } else {
        buckets.set(part, [row]);
      }
    }
    table.columns.set(column, buckets);
  }

  return buckets.get(value) ?? [];
};

// An unbound capture or globstar has no exact value. An empty string is
// still a usable key, as is a whole-file binding with embedded slashes.
const exact = (parts: string[], names: Names): string | undefined => {
  let result = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const value = part.startsWith('=') ? part.slice(1) : names[part];
    if (value === undefined) {
      return undefined;
    }
    result += i === 0 ? value : '/' + value;
  }

  return result;
};

const candidates = (table: Table, atom: Atom, names: Names): Row[] => {
  let rows = table.rows;
  for (const [i, parts] of atom.args.entries()) {
    if (rows.length <= 1) {
      break;
    }
    const value = exact(parts, names);
    if (value === undefined) {
      continue;
    }
    const matches = lookup(table, i + 1, value);
    if (matches.length < rows.length) {
      rows = matches;
    }
  }

  return rows;
};

const joinRows = (rule: Rule, index: number, inputs: Table[]): Hit[] => {
  const hits: Hit[] = [];
  const found = new Set<string>();
  // Keep the original join order, even when the first literal is selective.
  // The first derivation of a fact supplies its explanation.
  const ordered = inputs
    .map((_, i) => i)
    .sort((a, b) => inputs[a]!.rows.length - inputs[b]!.rows.length);
  const selected: Row[] = [];
  function join(depth: number, names: Names): void {
    if (depth === ordered.length) {
      if (
        rule.guards.some((group) =>
          group.every(([name, choices]) =>
            choices.some(
              (pattern) => match(pattern, names[name]!, names).length,
            ),
          ),
        )
      ) {
        return;
      }
      const expected = rule.head ? fill(rule.head, names) : null;
      const facts = selected.map((row) => row.tuple);
      const id = JSON.stringify([facts, expected]);
      if (found.has(id)) {
        return;
      }
      found.add(id);
      hits.push({
        index,
        expected,
        facts,
        premises: selected.map((row) => row.evidence),
      });

      return;
    }
    const pos = ordered[depth]!;
    const atom = rule.body[pos]!;
    for (const row of candidates(inputs[pos]!, atom, names)) {
      let envs = [names];
      for (const [k, parts] of atom.args.entries()) {
        envs = envs.flatMap((env) => match(parts, row.tuple[k + 1]!, env));
        if (envs.length === 0) {
          break;
        }
      }
      selected[pos] = row;
      for (const env of envs) {
        join(depth + 1, env);
      }
    }
  }
  join(0, {});

  return hits;
};

// The world already stores the canonical JSON used for sorting. Rules can
// use a small subset of a repository's facts, especially its syntax facts.
const relevant = (rules: Rule[], world: Map<string, Fact>): string[] => {
  const wanted = new Set<string>();
  for (const rule of rules) {
    for (const { rel } of rule.body) {
      wanted.add(rel);
      if (rel.endsWith('+')) {
        wanted.add(rel.slice(0, -1));
      }
    }
  }
  const ids: string[] = [];
  for (const [id, fact] of world) {
    if (wanted.has(fact[0]!)) {
      ids.push(id);
    }
  }

  return ids.sort();
};

/**
 * Evaluate every rule against a single snapshot.
 * @param rules Validated rules in document order
 * @param world Facts available at the start of this round
 * @returns Grounded matches and transitive pairs
 */
function scan(
  rules: Rule[],
  world: Map<string, Fact>,
): { hits: Hit[]; paths: Fact[] } {
  const tables = new Map<string, Table>();
  for (const id of relevant(rules, world)) {
    const tuple = world.get(id)!;
    const name = tuple[0]!;
    if (!tables.has(name)) {
      tables.set(name, { rows: [], columns: new Map() });
    }
    tables.get(name)!.rows.push({ tuple, evidence: [tuple] });
  }
  const paths: Fact[] = [];
  const hits: Hit[] = [];
  for (const [index, rule] of rules.entries()) {
    const inputs = rule.body.map(({ rel }) => {
      if (rel.endsWith('+') && !tables.has(rel)) {
        const rows = reach(rel, tables.get(rel.slice(0, -1))?.rows ?? []);
        tables.set(rel, { rows, columns: new Map() });
        for (const row of rows) {
          paths.push(row.tuple);
        }
      }

      return tables.get(rel) ?? { rows: [], columns: new Map() };
    });
    for (const hit of joinRows(rule, index, inputs)) {
      hits.push(hit);
    }
  }

  return { hits, paths };
}

/**
 * Compute the required closure or check observed facts directly.
 * @param rules Validated rules in document order
 * @param initial Required or observed facts
 * @param derive Whether to add missing heads before looking for conflicts
 * @returns Final facts, derivations, paths and violations
 */
export function evaluate(
  rules: Rule[],
  initial: Fact[],
  derive: boolean,
): {
  world: Fact[];
  hits: Hit[];
  paths: Fact[];
  violations: Hit[];
  causes: Map<string, Hit>;
} {
  const world = new Map<string, Fact>();
  for (const fact of initial) {
    world.set(key(fact), fact);
  }
  const causes = new Map<string, Hit>();
  for (;;) {
    const before = world.size;
    const { hits, paths } = scan(rules, world);
    const violations: Hit[] = [];
    for (const hit of hits) {
      if (!hit.expected) {
        violations.push(hit);
        continue;
      }
      const id = key(hit.expected);
      if (world.has(id)) {
        continue;
      }
      if (!derive) {
        violations.push(hit);
        continue;
      }
      causes.set(id, hit);
      world.set(id, hit.expected);
    }
    if (before === world.size) {
      return { world: [...world.values()], hits, paths, violations, causes };
    }
  }
}
