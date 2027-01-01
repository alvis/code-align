import { expect, it } from 'vitest';

import { evidenceRules } from '#document/evidence';
import { readDecisions } from '#document/generated';
import { evaluate } from '#engine/index';
import { groups } from '#fact/catalog';
import { collectSyntax } from '#fact/syntax';
import { parseEntry } from '#rule/index';

import { repository } from '../repository';

const catalog = new Map(
  Object.entries({ ...groups.syntax, ...groups.imports }),
);
const rules = (source: string) =>
  evidenceRules(source, catalog).map(
    (r) => parseEntry({ id: 'candidate', ...r }).rule!,
  );

it('uses sibling comparisons in ordinary prose without imposing a rule inside one directory', () => {
  const text =
    'Sibling directories under `packages/views/` must not import from one another.';
  const config = {
    raw: undefined,
    select: () => true,
    catalog: new Map([['imports', 2]]),
  };
  const [d] = readDecisions(['Decisions.md'], () => text, config);
  expect(d!.entries).toHaveLength(1);
  expect(d!.entries[0]!.states).toBe(text);
  const cross = [
    'imports',
    'packages/views/a/main.ts',
    'packages/views/b/core/x.ts',
  ];
  const facts = [
    cross,
    ['imports', 'packages/views/a/main.ts', 'packages/views/a/local.ts'],
    ['imports', 'packages/views/root.ts', 'packages/views/b/main.ts'],
  ];
  const violations = evaluate([d!.entries[0]!.rule!], facts, false).violations;
  expect(violations).toHaveLength(1);
  expect(violations[0]!.facts).toEqual([cross]);
});

it('only produces usable checks in the configured scope, keeps the original quotation and separates sentences', () => {
  const phrase = 'Every `<input>` must have a `name` attribute.';
  const body =
    '# Decisions\n\n## Intent\n\nKeep controls accessible. ' +
    phrase +
    '\n\nNever mutate **parameters**.';
  expect(evidenceRules(body, catalog).map((x) => x.states)).toEqual([
    phrase,
    'Never mutate **parameters**.',
  ]);
  expect(evidenceRules(body, new Map([['jsxElement', 3]]))).toEqual([]);
  expect(
    rules('Never mutate parameters.\n\nNever mutate parameters.'),
  ).toHaveLength(1);
  for (const text of [
    '### Examples\n\nNever mutate parameters.',
    '# Draft\n\nNever mutate parameters.',
    '# JavaScript for tests\n\nNever mutate parameters.',
    'Historical policy:\n\nNever mutate parameters.',
    'Never mutate parameters.\n\nAn exception exists for adapters.',
    '> Never mutate parameters.',
    '```md\nNever mutate parameters.\n```',
    'Do not call `open()` from `app` in tests.',
    'Sibling folders under `../package/` must not import from each other.',
    'Never mutate parameters unless the caller requests it.',
  ]) {
    expect(rules(text)).toEqual([]);
  }
});

it('recovers only the mechanically necessary part of declaration, catch, import and attribute rules', () => {
  const inputs = [
    ['Public interfaces must have JSDoc.', 'exportSyntax'],
    ['One-line JSDoc only when there are no parameters.', 'singleLineDoc'],
    ['Types/interfaces/classes/enums must use PascalCase.', 'lowerInitial'],
    [
      'Never start a catch block by testing the caught value with `instanceof Failure`.',
      'catchTest',
    ],
    [
      'Informative images need descriptive `alt` text to explain the picture. Decorative images need `alt=""` so readers can skip them.',
      'jsxElement',
    ],
    ['Type-only imports must appear last.', 'nextImport'],
    [
      'Import order is strict across two groups: value imports, then type-only imports.',
      'nextImport',
    ],
    [
      'Every call to `open()` must be preceded on every path by a call to `setup()` within the same function.',
      'flowCall',
    ],
  ];
  for (const [text, name] of inputs) {
    expect(rules(text!)[0]!.body[0]!.rel).toBe(name);
  }
});

it('detects literal top-level loading, avoids conditional polyfills and resolves named call aliases', async () => {
  const { root, write } = repository();
  const path = 'feature.ts';
  write(
    path,
    [
      'import { debug as verbose } from "@unit/tools";',
      'if(flag){await import("conditional");}',
      'const load = async () => {const plugin = await import("lazy");};',
      'const resource = await import(name);',
      'const result = (await import("nested")).x;',
      'const run = await import("static");',
      'verbose();',
      'function inner(verbose: () => void) { verbose(); }',
      'for (let x = await import("first"); flag;) { break; }',
      'const {a = await import("fallback")} = options;',
    ].join('\n'),
  );
  const facts: string[][] = [];
  const lines: number[] = [];
  await collectSyntax(root, [path], (fact, _, line) => {
    facts.push(fact);
    if (fact[0] === 'importedCall' || fact[2] === 'dynamic-top-level-literal') {
      lines.push(line!);
    }
  });
  const dynamic =
    'Dynamic `import()` is only permitted when the path is computed at runtime.';
  const named = 'Never call `debug()` from `@unit/tools`.';
  const translated = rules(dynamic + '\n\n' + named);
  expect(translated).toHaveLength(2);
  expect(lines).toEqual([6, 7]);
  expect(evaluate(translated, facts, false).violations).toHaveLength(2);
});
