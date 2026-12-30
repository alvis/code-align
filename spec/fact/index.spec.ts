import { unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, it, expect, vi } from 'vitest';

import { collectCommand } from '#fact/command';
import { packages } from '#fact/depends';
import { read, tracked } from '#fact/files';
import { collectImports } from '#fact/imports';
import { collect } from '#fact/index';

import { repository } from '../repository';

describe('local evidence', () => {
  it('reads the index, rejects missing paths and reports unresolved merges', async () => {
    const { root, write, run, commit } = repository();
    write('x', 'a');
    commit();
    write('.gitignore', 'x\nother');
    write('other', 'b');
    expect((await collect(root, { file: true })).facts).toEqual([
      { fact: ['file', 'x'], locations: [{ path: 'x', line: null }] },
    ]);
    unlinkSync(resolve(root, 'x'));
    expect(() => read(root, 'x')).toThrow('ENOENT');
    expect(() => tracked(root, vi.fn())).toThrow();
    const blob = run('rev-parse', 'HEAD:x').trim();
    run('update-index', '--force-remove', 'x');
    const { execFileSync } = await import('node:child_process');
    execFileSync('git', ['update-index', '--index-info'], {
      cwd: root,
      input: '100644 ' + blob + ' 1\tx\n',
    });
    expect(() => tracked(root, vi.fn())).toThrow('conflicts');
  });
  it('reads four dependency kinds including local paths, workspaces and packed archives', async () => {
    const { root, write, run } = repository();
    const add = vi.fn();
    expect(packages(root, false, add).folders.size).toBe(0);
    write('package.json', {
      workspaces: ['packages/*'],
      dependencies: {
        app: 'file:packages/app',
        tool: 'file:../tool.tgz',
        x: 'npm:app@1',
      },
    });
    write('packages/app/package.json', {
      name: 'app',
      optionalDependencies: { lib: 'workspace:*' },
      peerDependencies: { ext: '*' },
      devDependencies: { other: 'workspace:lib@*' },
    });
    write('packages/lib/package.json', { name: 'lib' });
    run('add', '.');
    expect(
      (await collect(root, { depends: true })).facts.map((e) => e.fact),
    ).toEqual([
      ['depends', '.', 'packages/app'],
      ['depends', 'packages/app', 'packages/lib'],
    ]);
    expect(packages(root, true, add).external.has('tool')).toBe(true);
    write('pnpm-workspace.yaml', 'packages: ["packages/app"]');
    expect(() => packages(root, true, add)).toThrow('Conflicting');
    write('pnpm-workspace.yaml', 'packages: ["packages/*"]');
    write('package.json', { workspaces: { packages: ['packages/*'] } });
    expect(packages(root, true, add).folders.get('app')).toBe('packages/app');
    write('package.json', {});
    write('packages/lib/package.json', { name: 'app' });
    expect(() => packages(root, true, add)).toThrow('Duplicate');
    write('pnpm-workspace.yaml', '{}');
    write('packages/lib/package.json', { name: 'other' });
    expect(() => packages(root, true, add)).toThrow('Unknown workspace');
    write('package.json', { dependencies: { bad: 'link:missing' } });
    expect(() => packages(root, true, add)).toThrow('Unknown local dependency');
  });
  it('distinguishes missing relations, malformed facts and command failures', async () => {
    const { root, write } = repository();
    write('one', 'yes');
    const run = (payload: unknown, version = 1) => {
      const argv = [
        process.execPath,
        '-e',
        'console.log(' +
          JSON.stringify(
            JSON.stringify({ schemaVersion: version, relations: payload }),
          ) +
          ')',
      ];

      return collectCommand(root, { relations: { test: 1 }, argv }, vi.fn());
    };
    const row = { values: ['a'] };
    expect(() => run({ test: [] }, 2)).toThrow('schemaVersion');
    expect(() => run({})).toThrow('Missing');
    for (const bad of [
      { values: [1] },
      { values: ['a', 'b'] },
      { ...row, line: 1 },
      ...['1', 0, 1.5, 10].map((line) => ({ ...row, line, path: 'one' })),
    ]) {
      expect(() => run({ test: [bad] })).toThrow('Invalid');
    }
    expect(() =>
      collectCommand(
        root,
        { relations: { x: 1 }, argv: ['does-not-exist'] },
        vi.fn(),
      ),
    ).toThrow();
    const result = await collect(root, {
      command: {
        relations: { test: 1 },
        argv: [
          process.execPath,
          '-e',
          'console.log(JSON.stringify({schemaVersion:1,relations:{test:[{values:["a"]},{values:["a"],path:"one",line:1},{values:["a"],path:"one",line:1}]}}))',
        ],
      },
    });
    expect(result.facts[0]?.locations).toHaveLength(1);
  });
  it('resolves static, type, re-export, package and path aliases and computed targets', async () => {
    const { root, write, run } = repository();
    write('package.json', {
      imports: { '#local': './src/b.ts' },
      dependencies: { '@scope/ext': '1' },
    });
    write('tsconfig.json', {
      compilerOptions: {
        module: 'ESNext',
        moduleResolution: 'bundler',
        paths: { 'alias/*': ['./src/*'] },
      },
    });
    write('src/b.ts', 'export type T=string;export const n=1');
    write(
      'src/a.ts',
      [
        'import type {T} from "#local"',
        'import {type T as TT} from "alias/b"',
        'import {n} from "./b.js"',
        'export {type T} from "./b"',
        'export type {T} from "./b"',
        'export * from "./b"',
        'import("./b")',
        'import(name)',
        'require(expr)',
        'import "node:fs"',
        'import "@scope/ext"',
        'type X=import("./b").T',
        'import type C=require("./b")',
        'console.log(n);require("./b")',
      ].join('\n'),
    );
    run('add', '.');
    const result = await collect(root, {
      file: true,
      imports: { include: ['src/**'] },
    });
    expect(result.unseen.map((x) => x.at.line)).toEqual([8, 9]);
    expect(
      result.facts
        .find((e) => e.fact[0] === 'imports')
        ?.locations.map((l) => l.line)
        .sort((a, b) => a! - b!),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 12, 13, 14]);
    const add = vi.fn();
    await collectImports(root, ['src/a.ts'], {
      packages: packages(root, true, add),
      add,
    });
    expect(add).toHaveBeenCalledWith(
      ['reference', 'src/a.ts', 'src/b.ts', 'type'],
      'src/a.ts',
      1,
    );
    write('tsconfig.json', '{bad');
    await expect(
      collect(root, { imports: { include: ['src/**'] } }),
    ).rejects.toThrow();
  }, 20_000);
  it('refuses broken imports, unreadable sources and empty scopes', async () => {
    const { root, write, run } = repository();
    const load = async () =>
      collect(root, { imports: { include: ['src/**'] } });
    await expect(load()).rejects.toThrow('No files');
    write('src/a.js', 'import "./missing"');
    run('add', '.');
    await expect(load()).rejects.toThrow('Cannot resolve');
    write('src/a.js', 'const = ');
    await expect(load()).rejects.toThrow();
    write('src/a.js', 'import "./types"');
    write('src/types.d.ts', 'export {}');
    await expect(load()).rejects.toThrow('implementation');
    write('src/a.js', 'import "../node_modules/foo/index.js"');
    write('node_modules/foo/index.js', 'export {}');
    await expect(load()).rejects.toThrow('escapes');
    write('src/a.js', 'import "foo"');
    expect((await load()).facts).toEqual([]);
    await expect(
      collectImports(root, ['src/missing.ts'], {
        packages: { folders: new Map(), external: new Set() },
        add: vi.fn(),
      }),
    ).rejects.toThrow();
  }, 20_000);
});
it('supports exclusions and links back to the workspace root', async () => {
  const { root, write, run } = repository();
  write('package.json', { name: 'home', workspaces: ['pkgs/*'] });
  write('pkgs/child/package.json', {
    name: 'child',
    dependencies: { home: 'link:../..' },
  });
  write('node_modules/skip/package.json', 'broken');
  write('unrelated/package.json', {});
  run('add', '.');
  expect((await collect(root, { depends: true })).facts[0]?.fact).toEqual([
    'depends',
    'pkgs/child',
    '.',
  ]);
  const { filter } = await import('#fact/files');
  expect(filter(['**', '!pkgs/**'])('pkgs/a')).toBe(false);
});
it('fails closed if the compiler cannot supply a source and skips non-literal metadata', async () => {
  const { root, write } = repository();
  write('file.js', '');
  const { Program } = await import('@typescript/native/async');
  const get = vi.spyOn(Program.prototype, 'getSourceFile');
  const load = async () =>
    collectImports(root, ['file.js'], {
      packages: { folders: new Map(), external: new Set() },
      add: vi.fn(),
    });
  get.mockResolvedValueOnce(undefined);
  await expect(load()).rejects.toThrow('Cannot read');
  get.mockResolvedValueOnce({
    imports: [{ kind: 0 }],
    forEachChild: () => undefined,
  } as never);
  expect(await load()).toEqual([]);
  get.mockRestore();
});

it('rejects an absent Git executable instead of looking in the checkout', () => {
  const { run } = repository();
  vi.stubEnv('PATH', undefined);
  try {
    expect(() => run('status')).toThrow('Git was not found');
  } finally {
    vi.unstubAllEnvs();
  }
});
