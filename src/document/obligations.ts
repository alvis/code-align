import { fromMarkdown } from 'mdast-util-from-markdown';

import { data } from '../rule/data';
import { object, parseEntry } from '../rule/index';

import { prose } from './quotes';

interface Obligation {
  states: string;
  when: string[];
  then: string;
}
type Check = Omit<Obligation, 'states'>;
type Block = ReturnType<typeof fromMarkdown>['children'][number];

const ban = (...when: string[]): Check => ({ when, then: 'never' });
const path = (name: string): boolean =>
  name.split('/').every((s) => /^[\w.@-]+$/u.test(s) && !/^\.{1,2}$/u.test(s));

const syntax = new Map([
  ['namespace imports', 'importSyntax(**, namespace)'],
  ['side-effect imports', 'importSyntax(**, side-effect)'],
  ['dynamic imports with literal paths', 'importSyntax(**, dynamic-literal)'],
  ['double type assertions', 'assertion(**, double)'],
  ['non-null assertions', 'assertion(**, non-null)'],
  ['`as` assertions', 'assertion(**, as)'],
  ['angle-bracket assertions', 'assertion(**, angle)'],
  ['enum declarations', 'declares(**, enum, **)'],
]);

// Only an explicit path or an unconditional ban can determine the source scope.
const prohibition = (text: string): Check[] => {
  const form = /^(.+) (?:is|are) (?:forbidden|banned|prohibited)$/i.exec(text);
  if (form) {
    const atom = syntax.get(form[1]!.toLowerCase());
    if (atom) {
      return [ban(atom)];
    }
  }

  const scope = /^(?:in|under) `([^`]+\/)`, (.+)$/i.exec(text);
  if (scope && !path(scope[1]!.slice(0, -1))) {
    return [];
  }
  const source = scope ? scope[1]! + '**' : '**';
  const body = scope ? scope[2]! : text;
  const call =
    /^(?:never|do not) (call|instantiate) `([a-z_$][\w$]*(?:\.[a-z_$][\w$]*)*)(?:\(\))?`$/i.exec(
      body,
    );
  if (call) {
    const rel = call[1]!.toLowerCase() === 'call' ? 'calls' : 'constructs';

    return [ban(rel + '(' + source + ', ' + call[2]! + ')')];
  }
  const type =
    /^(?:never|do not) use (?:the )?type `([a-z_$][\w$]*(?:\.[a-z_$][\w$]*)*)`$/i.exec(
      body,
    ) ??
    /^(?:the )?type `([a-z_$][\w$]*(?:\.[a-z_$][\w$]*)*)` is (?:forbidden|banned|prohibited)$/i.exec(
      body,
    ) ??
    /^`(any|unknown|never)` is (?:forbidden|banned|prohibited)$/u.exec(body);

  return type ? [ban('typeUse(' + source + ', ' + type[1]! + ')')] : [];
};

// A method on an arbitrary receiver might have unrelated semantics. Only
// recognize direct framework namespace calls in a file importing that runner.
const testCalls = (text: string): Check[] => {
  const directive =
    /^(?:never|do not) call (?:[\w/-]+ )*methods \(([^()]+(?:\(\)[^()]+)+)\) in a test or lifecycle hook$/i.exec(
      text,
    );
  if (!directive) {
    return [];
  }
  const methods = directive[1]!.split(/, (?:or )?| or /u);
  if (methods.some((m) => !/^`[\w$]+(?:\.[\w$]+)*\(\)`$/u.test(m))) {
    return [];
  }

  return methods.flatMap((method) => {
    const framework = /^`(vi|jest)\./u.exec(method);
    if (!framework) {
      return [];
    }
    const runner = framework[1] === 'vi' ? 'vitest' : '@jest/globals';

    return [
      'it',
      'test',
      'beforeEach',
      'afterEach',
      'beforeAll',
      'afterAll',
    ].map((hook) =>
      ban(
        'importedCallIn(**, ' +
          runner +
          ', ' +
          hook +
          ', ' +
          method.slice(1, -'()`'.length) +
          ')',
      ),
    );
  });
};

const segment = (key: string): string =>
  key.replaceAll('~', '~0').replaceAll('/', '~1');

// A subpath mapping for a component family only applies in a package that
// actually contains that family. A manifest alone is insufficient evidence.
export const settingPremises = (
  file: string,
  key: string,
  value: unknown,
): string[] => {
  const body = ['configFile(' + file + ')'];
  if (
    key.startsWith('imports/') &&
    typeof value === 'string' &&
    /(?:^|\/)package\.json$/u.test(file)
  ) {
    const tree = /^\.\/([\w@-]+(?:\/[\w@-]+)*)\/\*/u.exec(value);
    if (tree) {
      body.push(
        'file(' +
          file.slice(0, -'package.json'.length) +
          tree[1]! +
          '/{child}/**)',
      );
    }
  }

  return body;
};

const option = (file: string, key: string, value?: unknown): Check => {
  if (
    !key.isWellFormed() ||
    (typeof value === 'string' && !value.isWellFormed()) ||
    (typeof value === 'number' &&
      (!Number.isFinite(value) ||
        (Number.isInteger(value) && !Number.isSafeInteger(value))))
  ) {
    throw new Error('Unsupported key or configuration value');
  }
  const args = file + ', ' + JSON.stringify(key);

  return {
    when: settingPremises(file, key, value),
    then:
      (value === undefined
        ? 'configKey(' + args
        : 'config(' + args + ', ' + JSON.stringify(JSON.stringify(value))) +
      ')',
  };
};

// A block is meaningful only when prose explicitly mandates that block.
const fields = (file: string, record: unknown, prefix: string): Check[] =>
  Object.entries(object(record)).flatMap(([key, value]) => {
    const name = prefix + segment(key);

    return value !== null && typeof value === 'object'
      ? fields(file, value, name + '/')
      : [option(file, name, value)];
  });

const settings = (text: string, next: Block | undefined): Check[] => {
  const target =
    /^`([^`]+)` must (?:have|contain) (?:the )?key `([^`]+)`$/i.exec(text) ??
    /^`([^`]+)` must set `([^`]+)` to `([^`]+)`$/i.exec(text) ??
    /^(?:keep|include) (?:both|these|the following) (?:mappings|settings|options) in `([^`]+)`:$/i.exec(
      text,
    );

  if (
    !target ||
    !path(target[1]!) ||
    !/\.(?:jsonc?|ya?ml|[cm]?[jt]s)$/u.test(target[1]!)
  ) {
    return [];
  }
  const file = target[1]!;
  const key = target[2];
  if (key === undefined) {
    return next?.type === 'code' && next.lang === 'json'
      ? fields(file, data(next.value, true).value, '')
      : [];
  }

  const value: unknown =
    target[3] === undefined ? undefined : JSON.parse(target[3]);

  return value !== null && typeof value === 'object'
    ? []
    : [option(file, segment(key), value)];
};

// A later exception can narrow a seemingly absolute earlier sentence.
// Skip the document when that dependency cannot be resolved locally.
export const separateScope =
  /\b(?:follows?|keeps?|uses?|have|has) (?:its|their) (?:own|existing)\b/iu;
const exception =
  /\b(?:except|exceptions?|unless|excluding|exempt|waived|may|permitted|allowed|conditionally|superseded)\b/i;
const qualified =
  /\b(?:if|when|examples?|samples?|before|draft|proposed|historical|illustrations?|optional|(?<!-)only|but|outside)\b/i;
const section =
  /^#+ (?:intent|rules?|fix|requirements?|decisions?|constraints?|configuration)$/i;

const normative = (heading: string, depth: number): boolean =>
  !qualified.test(heading) &&
  !/\b(?:for|under|inside|during|in|tests?)\b/i.test(heading) &&
  (depth === 1 || section.test(heading));

const paragraphs = (node: Block): Block[] =>
  node.type === 'list'
    ? node.children.flatMap((item) =>
        item.children.length === 1 ? item.children : [],
      )
    : [node];

const recognize = (
  text: string,
  node: Block,
  next: Block | undefined,
): Obligation[] => {
  const start = node.position!.start.offset!;
  const source = text.slice(start, node.position!.end.offset);
  if (
    node.type !== 'paragraph' ||
    qualified.test(source) ||
    !/\b(?:forbidden|banned|prohibited|never|do|must|keep|include)\b/i.test(
      source,
    )
  ) {
    return [];
  }

  // Do not split inside inline code. Only text nodes delimit sentences.
  const offsets = node.children.flatMap((child) => {
    const begin = child.position!.start.offset!;
    const span = text.slice(begin, child.position!.end.offset);

    return child.type === 'text'
      ? [...span.matchAll(/\.\s+/gu)].map((m) => begin + m.index + 1 - start)
      : [];
  });
  let previous = 0;

  return [...offsets, source.length].flatMap((end) => {
    const raw = source.slice(previous, end).trim();
    previous = end;
    const body = prose(raw, fromMarkdown(raw)).trim().replace(/\.$/u, '');
    const block = next?.type === 'code' && body.endsWith(':');
    const states = block ? text.slice(start, next.position!.end.offset) : raw;
    if (block && !/\n(?:`{3,}|~{3,})$/u.test(states.trimEnd())) {
      return [];
    }
    const checks = [
      ...prohibition(body),
      ...testCalls(body.split(';', 1)[0]!),
      ...settings(body, next),
    ];

    return checks.map((check) => ({ states, ...check }));
  });
};

const candidates = (text: string): Obligation[] => {
  const nodes = fromMarkdown(text).children;
  const found: Obligation[] = [];
  let blocked = Infinity;
  let introduction = false;
  for (const [i, node] of nodes.entries()) {
    const source = text.slice(
      node.position!.start.offset,
      node.position!.end.offset,
    );
    if (node.type === 'heading' && node.depth <= blocked) {
      blocked = normative(source, node.depth) ? Infinity : node.depth;
    }
    const skip = introduction || Number.isFinite(blocked);
    introduction = node.type === 'paragraph' && source.endsWith(':');
    if (skip) {
      continue;
    }

    for (const item of paragraphs(node)) {
      try {
        found.push(...recognize(text, item, nodes[i + 1]));
      } catch {
        // A malformed or ambiguous configuration is not evidence for a rule.
        continue;
      }
    }
  }

  return found;
};

/**
 * Extract literal obligations from normative prose, keeping original Markdown
 * as evidence. Ambiguous scopes, examples and missing facts stay in review.
 * @param text Unmodified decision Markdown
 * @param catalog Enabled relation names and arities
 * @returns Checks supported by the supplied vocabulary
 */
export function obligations(
  text: string,
  catalog: Map<string, number>,
): Obligation[] {
  if (exception.test(text) || separateScope.test(text)) {
    return [];
  }
  const selected = new Map<string, Obligation>();
  for (const entry of candidates(text)) {
    const parsed = parseEntry({ id: 'local', ...entry });
    if ([...parsed.relations].every(([r, n]) => catalog.get(r) === n)) {
      selected.set(JSON.stringify(parsed.rule), entry);
    }
  }

  return [...selected.values()];
}
