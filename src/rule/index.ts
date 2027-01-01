import type { At, Atom, Fact, Guard, Key, Rule } from './types';

/** A diagnostic with a stable code and optional decision location. */
export class Problem extends Error {
  public readonly at: At | null;
  public readonly rule: Key | null;

  /**
   * Associate a diagnostic with its original input.
   * @param code Stable diagnostic identifier
   * @param message Human-readable diagnostic
   * @param at Origin in a decision or source file
   */
  constructor(
    public readonly code: string,
    message: string,
    at: (At & { rule?: Key | null }) | null = null,
  ) {
    super(message);
    this.at = at && { path: at.path, line: at.line };
    this.rule = at?.rule ?? null;
  }
}

/**
 * Require a mapping and optionally reject unknown fields.
 * @param value Input to validate
 * @param keys Allowed property names
 * @returns Checked mapping
 */
export function object(
  value: unknown,
  keys?: string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected a mapping');
  }
  if (keys) {
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) {
        throw new Error('Unexpected field ' + key);
      }
    }
  }

  return value as Record<string, unknown>;
}
/**
 * Require well-formed nonblank text.
 * @param value Input to validate
 * @returns The original string without trimming
 */
export function string(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || !value.isWellFormed()) {
    throw new Error('Expected nonempty text');
  }

  return value;
}
/**
 * Validate a sequence and its minimum length.
 * @param value Input to validate
 * @param allowEmpty Whether to accept an empty sequence
 * @returns Items in author order
 */
export function list(value: unknown, allowEmpty = false): unknown[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    throw new Error('Expected a nonempty list');
  }

  return value;
}
/**
 * Check the grammar of a local identifier.
 * @param value Input to validate
 * @returns Validated ID
 */
export function slug(value: unknown): string {
  const id = string(value);
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error('Invalid id ' + id);
  }

  return id;
}
/**
 * Reject absolute paths and traversal components.
 * @param value Input to validate
 * @returns Validated path
 */
export function pathName(value: unknown): string {
  const path = string(value);
  if (
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').some((p) => !p || p === '.' || p === '..')
  ) {
    throw new Error('Invalid repository path ' + path);
  }

  return path;
}

type Mode = 'when' | 'then' | 'guard' | 'possible';

const patternFor = (
  names: Map<string, string>,
): ((text: string, mode: Mode) => string[]) => {
  function reference(text: string, name: string): string {
    if (text !== '{' + name + '}') {
      throw new Error('A guard reference must be a single {name}: ' + text);
    }
    const token = names.get(name);
    if (!token) {
      throw new Error('Unbound guard reference ' + name);
    }

    return token;
  }
  function pattern(text: string, mode: Mode): string[] {
    if (text.startsWith('"')) {
      const literal = JSON.parse(text);
      if (typeof literal !== 'string' || !literal.isWellFormed()) {
        throw new Error('Invalid text literal');
      }

      return ['=' + literal];
    }
    const parts = text.split('/');

    return parts.map((part) => {
      if (part === '**' && (mode === 'when' || mode === 'guard')) {
        return part;
      }
      if (/^[A-Za-z0-9_@.$~%:#=-]+$/.test(part)) {
        return '=' + part;
      }
      const capture = /^\{([A-Za-z_]\w*)(:\*\*)?\}$/.exec(part);
      if (!capture || mode === 'possible') {
        throw new Error('Unsupported ' + mode + ' pattern ' + text);
      }
      const name = capture[1]!;
      if (mode === 'guard') {
        return reference(text, name);
      }
      if (capture[2] && parts.length !== 1) {
        throw new Error('A whole value cannot be extended: ' + text);
      }
      const token = (capture[2] ? '@' : '?') + name;
      if (mode === 'then' && !names.has(name)) {
        throw new Error('Unbound name ' + name);
      }
      if (names.has(name) && names.get(name) !== token) {
        throw new Error('Incompatible capture ' + name);
      }
      names.set(name, token);

      return token;
    });
  }

  return pattern;
};
/**
 * Share capture modes and arities across one rule.
 * @param names Bindings for the current rule
 * @param relations Arity table shared by this entry
 * @returns Atom and pattern parsers for this rule
 */
function compiler(
  names: Map<string, string>,
  relations: Map<string, number>,
): {
  atom: (raw: unknown, mode: Mode) => Atom;
  pattern: (text: string, mode: Mode) => string[];
} {
  const pattern = patternFor(names);
  function atom(raw: unknown, mode: Mode): Atom {
    const text = string(raw).trim();
    const parsed = /^([A-Za-z_]\w*\+?)[ \t]*\((.*)\)$/.exec(text);
    if (!parsed) {
      throw new Error('Expected one positive fact, got ' + text);
    }
    const rel = parsed[1]!;
    const source = parsed[2]! + ',';
    const args: string[][] = [];
    const part = /[ \t]*("(?:[^"\\]|\\.)*"|[^,"\s]+)[ \t]*,/y;
    while (part.lastIndex < source.length) {
      const token = part.exec(source);
      if (!token) {
        throw new Error('Invalid fact arguments ' + text);
      }
      args.push(pattern(token[1]!, mode));
    }
    if (rel.endsWith('+') && (mode !== 'when' || args.length !== 2)) {
      throw new Error('Only a binary when relation supports +');
    }
    const name = rel.replace(/\+$/, '');
    if (relations.has(name) && relations.get(name) !== args.length) {
      throw new Error('Inconsistent arity for ' + name);
    }
    relations.set(name, args.length);

    return { rel, args };
  }

  return { atom, pattern };
}
const exclusions = (
  row: Record<string, unknown>,
  names: Map<string, string>,
  pattern: ReturnType<typeof patternFor>,
): Guard[] => {
  const guards: Guard[] = [];
  if ('unless' in row) {
    for (const item of list(
      Array.isArray(row.unless) ? row.unless : [row.unless],
    )) {
      const entries = Object.entries(object(item));
      if (entries.length === 0) {
        throw new Error('Empty guard');
      }
      guards.push(
        entries.map(([k, choices]) => {
          const token = names.get(k);
          if (!token) {
            throw new Error('Unbound guard ' + k);
          }

          return [
            token,
            list(choices).map((choice) => pattern(string(choice), 'guard')),
          ];
        }),
      );
    }
  }

  return guards;
};
/**
 * Compile a rule or required possibility, rejecting unsafe heads.
 * @param value Input to validate
 * @returns Checked syntax and required relation signatures
 */
export function parseEntry(value: unknown): {
  id: string;
  states: string;
  rule: Rule | null;
  possible: Fact | null;
  relations: Map<string, number>;
} {
  const row = object(
    value,
    'possible' in object(value)
      ? ['id', 'states', 'possible']
      : ['id', 'states', 'when', 'unless', 'then'],
  );
  const id = slug(row.id);
  const states = string(row.states);
  const names = new Map<string, string>();
  const relations = new Map<string, number>();
  const { atom, pattern } = compiler(names, relations);
  let possible: Fact | null = null;
  let rule: Rule | null = null;
  if ('possible' in row) {
    const a = atom(row.possible, 'possible');
    possible = [
      a.rel,
      ...a.args.map((arg) => arg.map((p) => p.slice(1)).join('/')),
    ];
  } else {
    const body = list(Array.isArray(row.when) ? row.when : [row.when]).map(
      (item) => atom(item, 'when'),
    );
    rule = {
      body,
      guards: exclusions(row, names, pattern),
      head: row.then === 'never' ? null : atom(row.then, 'then'),
    };
  }

  return { id, states, possible, rule, relations };
}
