import { parseEntry } from '../rule/index';

interface Expression {
  when: string[];
  then: string;
  unless: Array<Record<string, string[]>>;
}

// Consume each JSON string in one piece, even when it contains commas,
// escaped quotes or text resembling an unquoted argument.
const tokens = /"(?:[^"\\]|\\.)*"|[^"(),\s]+/gu;
const capture = /^\{([A-Za-z_]\w*)(?::\*\*)?\}?$/u;

interface Usage {
  count: number;
  whole: boolean;
}

const references = ({ when, then }: Expression): Map<string, Usage> => {
  const uses = new Map<string, Usage>();
  for (const [index, atom] of [...when, then].entries()) {
    for (const [value] of atom.matchAll(tokens)) {
      if (value.startsWith('"')) {
        continue;
      }
      for (const part of value.split('/')) {
        const name = capture.exec(part)?.[1];
        if (!name) {
          continue;
        }
        const reference = uses.get(name) ?? {
          count: 0,
          whole: index < when.length && value === '{' + name + ':**}',
        };
        reference.count++;
        uses.set(name, reference);
      }
    }
  }

  return uses;
};

const literal = (part: string): boolean =>
  /^[A-Za-z0-9_@.$~%:#=-]+$/u.test(part) && part !== '.' && part !== '..';

const descendant = (value: string): string | undefined => {
  const parts = value.split('/');
  const name = /^\{([A-Za-z_]\w*):\*\*\}$/u.exec(parts.pop()!)?.[1];

  return !name ||
    !literal(parts.pop()!) ||
    parts.some((p) => !(p === '**' || literal(p)))
    ? undefined
    : name;
};

/**
 * Recover two local notation mistakes in generated rules. Only the first
 * complete binding establishes a capture mode. An unused path tail must
 * still consume a child below its literal directory.
 * @param expression Model output before ID generation
 * @returns The repaired rule or the original for ordinary parser validation
 */
function normalizeCaptures(expression: Expression): Expression {
  const { when, then, unless } = expression;
  if (when.every((atom) => !atom.includes(':**'))) {
    return expression;
  }
  const uses = references(expression);
  const repair = (atom: string, index: number): string =>
    atom.replace(tokens, (value: string) => {
      const name = /^\{([A-Za-z_]\w*)(?:\}|:\*\*)$/u.exec(value)?.[1];
      if (name && uses.get(name)?.whole) {
        return '{' + name + ':**}';
      }
      if (
        index < when.length &&
        !value.startsWith('"') &&
        value.includes('/')
      ) {
        const tail = descendant(value);
        if (
          tail &&
          uses.get(tail)?.count === 1 &&
          unless.every(
            (guard) =>
              !Object.hasOwn(guard, tail) &&
              Object.values(guard).every(
                (options) => !options.includes('{' + tail + '}'),
              ),
          )
        ) {
          return (
            value.slice(0, value.lastIndexOf('/') + 1) + '{' + tail + '}/**'
          );
        }
      }

      return value;
    });
  const body = when.map(repair);
  const head = repair(then, when.length);
  if (head === then && body.every((atom, i) => atom === when[i])) {
    return expression;
  }
  // No partial repairs when another token is unsafe, ambiguous or unsupported.
  try {
    parseEntry({
      id: 'generated',
      states: 'Generated rule',
      when: body,
      then: head,
      ...(unless.length > 0 && { unless }),
    });

    return { when: body, then: head, unless };
  } catch {
    return expression;
  }
}

// Treat bracketed names as data only when the quote explicitly names this
// exact path as inline code. Wildcards, interpolation and ranges stay invalid.
const literalTarget = (then: string, states: string): string | undefined => {
  const path = /^file\(([^()]+)\)$/u.exec(then)?.[1];
  if (!path?.includes('[') || !states.includes('`' + path + '`')) {
    return undefined;
  }
  const valid = path
    .split('/')
    .every(
      (part) => literal(part) || /^\[(?:\.\.\.)?[a-zA-Z_]\w*\]$/u.test(part),
    );

  return valid ? 'file(' + JSON.stringify(path) + ')' : undefined;
};

/**
 * Normalize generated syntax before computing IDs. Require the object of
 * a prohibition to be a legal head first, so moving it into the body can
 * never introduce fresh captures, wildcards or transitive relations.
 * @param expression Provider proposal
 * @param states Original quote for literal filename verification
 * @returns Unmodified or locally validated proposal
 */
export function normalizeExpression(
  expression: Expression,
  states = '',
): Expression {
  const { when, then, unless } = expression;
  if (when.length === 0) {
    return expression;
  }
  const forbidden = /^never[ \t]+([A-Za-z_].*)$/u.exec(then)?.[1];
  const target = forbidden ?? literalTarget(then, states);
  if (!target) {
    return normalizeCaptures(expression);
  }
  try {
    parseEntry({
      id: 'generated',
      states: 'Generated rule',
      when,
      then: target,
      ...(unless.length > 0 && { unless }),
    });

    return forbidden
      ? { when: [...when, target], then: 'never', unless }
      : { when, then: target, unless };
  } catch {
    return expression;
  }
}
