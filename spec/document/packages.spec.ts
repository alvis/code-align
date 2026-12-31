import { expect, it } from 'vitest';

import { packageObligations } from '#document/packages';
import { evaluate } from '#engine/index';
import { parseEntry } from '#rule/index';

const catalog = new Map([
  ['configFile', 1],
  ['npmName', 4],
]);
const template =
  'Each package is named `@gallery/art-brush-<shade>` and lives under `brushes/<shade>/`.';
const exact = 'The renderer is `@gallery/paint-ui` (`modules/canvas`).';

it('checks the manifest suffix against the final folder of the same manifest', () => {
  const checks = packageObligations(
    '- ' + template + ' More detail.\n- ' + template,
    catalog,
  );
  expect(checks).toEqual([
    {
      states: template,
      when: ['configFile(brushes/{name}/package.json)'],
      then: 'npmName(brushes/{name}/package.json, @gallery, art-brush-, {name})',
    },
  ]);
  const rule = parseEntry({ id: 'shade', ...checks[0] }).rule!;
  const file = 'brushes/red/package.json';
  const name = ['npmName', file, '@gallery', 'art-brush-', 'red'];
  expect(
    evaluate([rule], [['configFile', file], name], false).violations,
  ).toEqual([]);
  expect(
    evaluate(
      [rule],
      [
        ['configFile', file],
        ['npmName', file, '@gallery', 'art-brush-', 'blue'],
      ],
      false,
    ).violations[0]?.expected,
  ).toEqual(name);
  expect(
    evaluate([rule], [['configFile', 'brushes/extra/red/package.json']], false)
      .violations,
  ).toEqual([]);
});

it('preserves the original quoted span and treats a concrete package name as a literal', () => {
  const sentence =
    'The fonts live in `./fonts/{font}`,\n   published as `@gallery/{font}`.';
  const input =
    '1. **Resource layout.** ' + sentence + ' More here.\n\n' + exact;
  expect(packageObligations(input, catalog)).toEqual([
    {
      states: sentence,
      when: ['configFile(fonts/{name}/package.json)'],
      then: 'npmName(fonts/{name}/package.json, @gallery, "", {name})',
    },
    {
      states: exact,
      when: ['configFile(modules/canvas/package.json)'],
      then: 'npmName(modules/canvas/package.json, @gallery, "", paint-ui)',
    },
  ]);
  expect(
    packageObligations(
      'The package in `modules/ink` must be named `swatch`.',
      catalog,
    )[0]?.then,
  ).toBe('npmName(modules/ink/package.json, "", "", swatch)');
  expect(
    packageObligations(
      'Every palette package is named `dye-<id>` and lives in `shades/<id>` in palette.',
      catalog,
    ),
  ).toHaveLength(1);
});

it('ignores examples, code, qualifications, nested clauses and unavailable sources', () => {
  const examples =
    '# Examples\n\n## Formats\n\n' +
    template +
    '\n\n# Rules\n\n~~~\n' +
    template +
    '\n~~~\n\n> ' +
    template +
    '\n\nIf available:\n\n- ' +
    template +
    '\n\n- Exceptions\n  - ' +
    template +
    '\n\n- \n\n' +
    exact;
  expect(packageObligations(examples, catalog).map((c) => c.states)).toEqual([
    exact,
  ]);
  expect(packageObligations(template, new Map())).toEqual([]);
  expect(
    packageObligations(
      template,
      new Map([
        ['configFile', 1],
        ['npmName', 3],
      ]),
    ),
  ).toEqual([]);
});

it('rejects unlinked names, unrepresentable joins, traversal and exceptions', () => {
  for (const sentence of [
    template.replace('art-brush-', 'art-brush'),
    template.replace('<shade>', '<other>'),
    template.replace('brushes/', ''),
    template.replace('brushes/', '../'),
    template.replace('brushes/', 'themes/<kind>/'),
    template.replace('brushes/', '/brushes/'),
    template.replace('brushes/', 'brushes/**/'),
    template.replace('brushes/<shade>', 'brushes/one'),
    template.replace('@gallery/', '@gallery/extra/'),
    template.replace('Each package', 'Each private package'),
    template + ' Except for archived modules.',
    exact.replace('paint-ui', 'paint,ui'),
    'The package in `tools` is named `bad,name`.',
    'The old renderer is `@gallery/paint-ui` (`modules/canvas`).',
    'Look up `@gallery/art-swab`. Find `tools/swab`.',
  ]) {
    expect(packageObligations(sentence, catalog), sentence).toEqual([]);
  }
});
