import { expect, it } from 'vitest';

import { evaluate } from '#engine/index';
import { collectSyntax } from '#fact/syntax';
import { parseEntry } from '#rule/index';

import { repository } from '../repository';

const path = 'a.tsx';
const collect = async (...lines: string[]) => {
  const { root, write } = repository();
  write(path, lines.join('\n'));
  const facts: string[][] = [];
  const locations: Array<[string, number | null | undefined]> = [];
  await collectSyntax(root, [path], (fact, _, line) => {
    facts.push(fact);
    locations.push([fact[0]!, line]);
  });

  return { facts, locations };
};
const observed = (facts: string[][], ...names: string[]) =>
  facts.filter(([key]) => names.includes(key!));

it('links attributes to their actual opening tag and leaves spread props unresolved', async () => {
  const { facts } = await collect(
    'const a = <img alt="" xml:lang="en" />;',
    'const b = <img></img>;',
    'const c = <img {...props} />;',
    'const d = <Controls.Img />;',
    'const e = <span />;',
  );
  const rule = parseEntry({
    id: 'attributes',
    states: 'Provide alt text.',
    when: ['jsxElement({f:**}, {s}, img)'],
    then: 'jsxAttribute({f:**}, {s}, alt)',
  }).rule!;
  const tags = observed(facts, 'jsxElement');
  expect(tags.map((f) => f[3])).toEqual(['img', 'img', 'span']);
  expect(observed(facts, 'jsxAttribute')).toEqual([
    ['jsxAttribute', path, tags[0]![2], 'alt'],
  ]);
  expect(evaluate([rule], facts, false).violations).toEqual([
    expect.objectContaining({
      expected: ['jsxAttribute', path, tags[1]![2], 'alt'],
    }),
  ]);
});

it('separates exported documentation from ordinary comments and named type spelling', async () => {
  const { facts } = await collect(
    '/** Public data. */',
    'export interface Thing {}',
    '// just a comment',
    'export type item = string;',
    'export enum state { Ready }',
    'export class worker {}',
    'export default class {}',
    'interface Local {}',
    'abstract class X {}',
    'namespace Group {export type Inner = number}',
    '/** Single. */',
    'function typed(x: number) {return x;}',
    '/** Multiple.',
    ' * More. */',
    'function other(x: number) {}',
    '/** Zero. */',
    'function zero() {}',
  );
  expect(observed(facts, 'exportSyntax')).toEqual([
    ['exportSyntax', path, 'interface', 'Thing', 'documented'],
    ['exportSyntax', path, 'type', 'item', 'bare'],
    ['exportSyntax', path, 'enum', 'state', 'bare'],
    ['exportSyntax', path, 'class', 'worker', 'bare'],
  ]);
  expect(observed(facts, 'lowerInitial').map((f) => f[3])).toEqual([
    'item',
    'state',
    'worker',
  ]);
  expect(observed(facts, 'singleLineDoc')).toEqual([
    ['singleLineDoc', path, 'typed'],
  ]);
});

it('identifies a direct test on the caught identifier and keeps dissimilar conditions separate', async () => {
  const { facts } = await collect(
    'try{}catch {}',
    'try{}catch({x}) {}',
    'try{}catch(e) {}',
    'try{}catch(e) {run()}',
    'try{}catch(e) {if(ok)log()}',
    'try{}catch(e) {if(e === x)log()}',
    'try{}catch(e) {if(e.x instanceof E)log()}',
    'try{}catch(e) {if(x instanceof E)log()}',
    'try{}catch(e) {if(e instanceof lib.E)log()}',
    'try{}catch(err) {if(err instanceof Failure)log()}',
  );
  expect(observed(facts, 'catchTest')).toEqual([
    ['catchTest', path, 'Failure'],
  ]);
});

it('intersects continuing paths and records exact call positions, including branches that terminate', async () => {
  const { facts, locations } = await collect(
    'function sendRequest(enabled: boolean) {',
    '  start();',
    '  if(enabled) {trace(); authorize();} else authorize();',
    '  send();',
    '}',
    'function withoutElse(ok: boolean){if(ok) authorize(); send();}',
    'function early(ok: boolean) {if(ok) return; else authorize(); send();}',
    'function other(ok: boolean){if(ok) authorize(); else throw error; send();}',
    'function done(ok: boolean){if(ok) return; else return; send();}',
    'function nested(){if(active){if(skip)return; start();} else {return;} send();}',
  );
  const rule = parseEntry({
    id: 'order',
    states: 'Authorize first.',
    when: ['flowCall({f:**}, {site}, send)'],
    then: 'beforeCall({f:**}, {site}, authorize)',
  }).rule!;
  const sites = observed(facts, 'flowCall').filter((f) => f[3] === 'send');
  expect(sites).toHaveLength(5);
  expect(
    evaluate([rule], facts, false).violations.map((v) => v.expected),
  ).toEqual([1, 4].map((i) => ['beforeCall', path, sites[i]![2], 'authorize']));
  expect(
    observed(facts, 'beforeCall')
      .filter((f) => f[2] === sites[0]![2])
      .map((f) => f[3]),
  ).toEqual(['start', 'authorize']);
  expect(
    locations.filter(([rel, line]) => rel === 'beforeCall' && line === 4),
  ).toHaveLength(2);
});

it('discards the entire unsupported control flow, even after an earlier eligible call', async () => {
  const bodies = [
    'a?.();',
    'x.a();',
    'a(arg);',
    'while(ok) a();',
    'if(x()) a();',
    'if(ok) a(x);',
    'if(ok) a(); else b(x);',
    'await a();',
    'let a = 1;',
    'try{a();}finally{b();}',
  ];
  const { facts } = await collect(
    ...bodies.map(
      (body, i) =>
        'async function f' + i + '(){ start();' + body + 'finish();}',
    ),
  );
  expect(observed(facts, 'flowCall', 'beforeCall')).toEqual([]);
});
