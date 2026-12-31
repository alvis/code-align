import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { collectCommand } from './command';
import { packages } from './depends';
import { filter, tracked } from './files';

import type { Config, At, Evidence } from '#rule/types';

import type { Add } from './files';

const suffixes = (paths: string[], add: Add): void => {
  for (const path of paths) {
    const name = path.split('/').at(-1)!;
    for (const dot of name.matchAll(/\.(?=.)/gu)) {
      add(['suffix', path, name.slice(dot.index + 1)], path);
    }
  }
};

const collectStructure = async (
  root: string,
  sources: Config['sources'],
  { paths, add }: { paths: string[]; add: Add },
): Promise<void> => {
  if (sources.suffix) {
    suffixes(paths, add);
  }
  if (sources.tests) {
    const tests = paths.filter(filter(sources.tests.include));
    for (const path of tests) {
      add(['testFile', path], path);
    }
  }
  if (sources.syntax) {
    const { collectSyntax } = await import('./syntax');
    const selected = paths.filter(filter(sources.syntax.include));
    await collectSyntax(root, selected, add);
    for (const path of selected) {
      add(
        [
          'sourceLanguage',
          path,
          /\.[cm]?tsx?$/iu.test(path) ? 'typescript' : 'javascript',
        ],
        path,
      );
    }
  }
  if (!sources.configuration) {
    return;
  }
  const { collectConfiguration } = await import('./configuration');
  const selected = paths.filter(filter(sources.configuration.include));
  await collectConfiguration(root, selected, add);
  for (const path of selected) {
    add(['configFile', path], path);
  }
};

/**
 * Read enabled sources and merge duplicate tuples.
 * @param root Absolute Git working directory
 * @param sources Enabled sources and their scopes
 * @returns Facts with source locations and unseen imports
 */
export async function collect(
  root: string,
  sources: Config['sources'],
): Promise<{
  facts: Evidence[];
  unseen: Array<{ at: At; expression: string }>;
}> {
  const map = new Map<string, Evidence>();
  const add: Add = (fact, path, line = null) => {
    const id = JSON.stringify(fact);
    if (!map.has(id)) {
      map.set(id, { fact, locations: [] });
    }
    const locations = map.get(id)!.locations;
    if (
      path &&
      locations.every((at) => !(at.path === path && at.line === line))
    ) {
      locations.push({ path, line });
    }
  };
  const ignore = (): undefined => undefined;
  const paths = tracked(root, sources.file ? add : ignore);
  await collectStructure(root, sources, { paths, add });
  const inventory =
    sources.depends || sources.imports
      ? packages(root, !!sources.depends, sources.depends ? add : ignore)
      : null;
  let unseen: Array<{ at: At; expression: string }> = [];
  if (sources.imports) {
    const { collectImports } = await import('./imports');
    const selected = paths.filter(filter(sources.imports.include));
    for (const path of selected) {
      new TextDecoder('utf-8', { fatal: true }).decode(
        readFileSync(resolve(root, path)),
      );
    }
    unseen = await collectImports(root, selected, {
      packages: inventory!,
      add: (fact, path, line) => {
        if (fact[0] === 'imports') {
          add(fact, path, line);
        }
      },
    });
  }
  if (sources.command) {
    collectCommand(root, sources.command, add);
  }
  const sort = (a: unknown, b: unknown): number =>
    JSON.stringify(a) < JSON.stringify(b) ? -1 : 1;
  const facts = [...map.keys()].sort().map((id) => map.get(id)!);
  for (const item of facts) {
    item.locations.sort(sort);
  }

  return { facts, unseen: unseen.toSorted(sort) };
}
