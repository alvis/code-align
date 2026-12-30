import type { Atom, Fact, Rule } from '#rule/types';

type Names = Record<string, string>;
interface Row {
  tuple: Fact;
  evidence: Fact[];
}
export interface Hit {
  index: number;
  facts: Fact[];
  premises: Fact[][];
  expected: Fact | null;
}
const key = (f: Fact): string => JSON.stringify(f);
const compare = (a: Fact, b: Fact): number => (key(a) < key(b) ? -1 : 1);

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

const joinRows = (rule: Rule, index: number, inputs: Row[][]): Hit[] => {
  const hits: Hit[] = [];
  const found = new Set<string>();
  const ordered = inputs
    .map((_, i) => i)
    .sort((a, b) => inputs[a]!.length - inputs[b]!.length);
  const selected: Row[] = [];
  function join(depth: number, names: Names): void {
    if (depth === ordered.length) {
      if (
        rule.guards.some((group) =>
          group.every(([name, choices]) =>
            choices.some((pattern) => match(pattern, names[name]!, {}).length),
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
    for (const row of inputs[pos]!) {
      let envs = [names];
      for (const [k, parts] of rule.body[pos]!.args.entries()) {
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
  const tables = new Map<string, Row[]>();
  for (const tuple of [...world.values()].sort(compare)) {
    const name = tuple[0]!;
    if (!tables.has(name)) {
      tables.set(name, []);
    }
    tables.get(name)!.push({ tuple, evidence: [tuple] });
  }
  const paths: Fact[] = [];
  const hits: Hit[] = [];
  for (const [index, rule] of rules.entries()) {
    const inputs = rule.body.map(({ rel }) => {
      if (rel.endsWith('+') && !tables.has(rel)) {
        const rows = reach(rel, tables.get(rel.slice(0, -1)) ?? []);
        tables.set(rel, rows);
        for (const row of rows) {
          paths.push(row.tuple);
        }
      }

      return tables.get(rel) ?? [];
    });
    hits.push(...joinRows(rule, index, inputs));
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
  const world = new Map(initial.map((f) => [key(f), f]));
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
