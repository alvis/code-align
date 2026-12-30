import { existsSync, globSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

import { data } from '../rule/data';
import { list, object, string } from '../rule/index';

import { filter, read } from './files';

import type { Add } from './files';

export interface Packages {
  folders: Map<string, string>;
  external: Set<string>;
}
type Manifest = {
  path: string;
  manifest: Record<string, unknown>;
  line: (path: Array<string | number>) => number;
};
const scopes = (
  root: string,
  first: Manifest,
): { workspaces: unknown; npm: string[]; hasPnpm: boolean; pnpm: string[] } => {
  const workspaces = first.manifest.workspaces;
  const npm =
    workspaces === undefined
      ? []
      : list(
          Array.isArray(workspaces) ? workspaces : object(workspaces).packages,
          true,
        ).map(string);
  const hasPnpm = existsSync(resolve(root, 'pnpm-workspace.yaml'));
  const pnpm = hasPnpm
    ? list(
        object(data(read(root, 'pnpm-workspace.yaml')).value).packages ?? [
          '**',
        ],
        true,
      ).map(string)
    : [];

  return { workspaces, npm, hasPnpm, pnpm };
};
const inventory = (root: string): Manifest[] => {
  const load = (path: string): Manifest => {
    const doc = data(read(root, path), true);

    return { ...doc, path, manifest: object(doc.value) };
  };
  const first = load('package.json');
  const { workspaces, npm, hasPnpm, pnpm } = scopes(root, first);
  const manifests = [first];
  if (!hasPnpm && !workspaces) {
    return manifests;
  }
  const a = filter(npm);
  const b = filter(pnpm);
  for (const path of globSync('**/package.json', {
    cwd: root,
    exclude: (path: string) =>
      /(?:^|\/)(?:node_modules|\.git)(?:\/|$)/.test(path),
  }).sort()) {
    const folder = dirname(path);
    if (folder === '.') {
      continue;
    }
    if (hasPnpm && workspaces && a(folder) !== b(folder)) {
      throw new Error('Conflicting workspaces: ' + folder);
    }
    if (hasPnpm ? b(folder) : a(folder)) {
      manifests.push(load(path));
    }
  }

  return manifests;
};
const record = (
  { name, spec, from }: { name: string; spec: unknown; from: string },
  {
    root,
    manifests,
    folders,
    external,
  }: Packages & { root: string; manifests: Manifest[] },
  emit: (folder: string) => void,
): void => {
  const version = string(spec);
  if (/^file:.*\.(?:tgz|tar\.gz)$/.test(version)) {
    external.add(name);

    return;
  }
  const selector = version.replace(/^(?:workspace|npm):/, '');
  const alias = /^(@?[^@]+)@/.exec(selector)?.[1];
  let target = folders.get(alias ?? name);
  if (/^(?:file:|link:|workspace:\.|\.)/.test(version)) {
    target =
      relative(root, resolve(root, from, version.replace(/^[^:]+:/, ''))) ||
      '.';
    if (manifests.every((m) => dirname(m.path) !== target)) {
      throw new Error('Unknown local dependency ' + target);
    }
  }
  if (target) {
    emit(target);
  } else if (version.startsWith('workspace:')) {
    throw new Error('Unknown workspace ' + name);
  } else {
    external.add(name);
  }
};
const indexNames = (
  manifests: Manifest[],
  folders: Map<string, string>,
): void => {
  for (const { manifest, path } of manifests) {
    if (!manifest.name && path === 'package.json') {
      continue;
    }
    const name = string(manifest.name);
    if (folders.has(name)) {
      throw new Error('Duplicate package ' + name);
    }
    folders.set(name, dirname(path));
  }
};
/**
 * Index workspace manifests and emit local dependency edges.
 * @param root Absolute Git working directory
 * @param required Whether a root manifest is mandatory
 * @param add Receives each observation and its location
 * @returns Local package directories and declared external names
 */
export function packages(root: string, required: boolean, add: Add): Packages {
  const folders = new Map<string, string>();
  const external = new Set<string>();
  if (!required && !existsSync(resolve(root, 'package.json'))) {
    return { folders, external };
  }
  const manifests = inventory(root);
  indexNames(manifests, folders);
  for (const { manifest, path, line } of manifests) {
    const from = dirname(path);
    for (const group of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      if (!Object.hasOwn(manifest, group)) {
        continue;
      }
      for (const [name, spec] of Object.entries(object(manifest[group]))) {
        record(
          { name, spec, from },
          { root, manifests, folders, external },
          (target) => add(['depends', from, target], path, line([group, name])),
        );
      }
    }
  }

  return { folders, external };
}
