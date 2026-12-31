import { spawnSync } from 'node:child_process';

import { lstatSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { groups } from '../fact/catalog';
import { git } from '../fact/files';
import { list, object, pathName, Problem, string } from '../rule/index';

import type { Config } from '../index';

/**
 * Validate the scope of a repository source.
 * @param value Input to validate
 * @returns Root-relative inclusion and exclusion patterns
 */
function patterns(value: unknown): string[] {
  const choices = list(value).map(string);
  if (
    choices.every((v) => v.startsWith('!')) ||
    choices.some((v) => /^!?\//.test(v) || v.split('/').includes('..'))
  ) {
    throw new Error('Invalid repository globs');
  }

  return choices;
}

const register = (raw: unknown, catalog: Map<string, number>): void => {
  const command = object(raw, ['argv', 'relations']);
  list(command.argv).forEach(string);
  const relations = Object.entries(object(command.relations));
  if (relations.length === 0) {
    throw new Error('Declare command relations');
  }
  for (const [key, arity] of relations) {
    if (
      !/^[A-Za-z_]\w*$/.test(key) ||
      ['depends', 'imports', 'file'].includes(key) ||
      catalog.has(key) ||
      typeof arity !== 'number' ||
      !Number.isSafeInteger(arity) ||
      arity < 1
    ) {
      throw new Error('Invalid relation ' + key);
    }
    catalog.set(key, arity);
  }
};
const vocabulary = (raw: unknown): void => {
  for (const [subject, nouns] of Object.entries(object(raw))) {
    if (!/^[a-z][a-z-]*$/.test(subject)) {
      throw new Error('Expected a lower-case vocabulary subject');
    }
    for (const [noun, value] of Object.entries(object(nouns))) {
      const parts = pathName(value).split('/');
      if (
        !/^[a-z][a-z-]*(?: [a-z][a-z-]*)*$/.test(noun) ||
        !parts.includes('{name}') ||
        parts.some(
          (part) => !/^(?:\{name\}|[A-Za-z0-9_@.$~%:#=-]+)$/.test(part),
        )
      ) {
        throw new Error(
          'Expected a lower-case noun and a file path with a {name} segment',
        );
      }
    }
  }
};
const registerGroups = (
  sources: Record<string, unknown>,
  catalog: Map<string, number>,
): void => {
  for (const [group, relations] of Object.entries(groups)) {
    if (!Object.hasOwn(sources, group)) {
      continue;
    }

    patterns(object(sources[group], ['include']).include);
    for (const [name, arity] of Object.entries(relations)) {
      catalog.set(name, arity);
    }
  }
};

/**
 * Validate the settings and register each supplied relation.
 * @param raw Unvalidated repository settings
 * @returns Typed settings and their relation catalog
 */
export function validate(raw: unknown): {
  config: Config;
  catalog: Map<string, number>;
  builtins: Map<string, number>;
} {
  const config = object(raw, [
    'decisions',
    'replacement',
    'sources',
    'vocabulary',
  ]);
  if (config.replacement !== 'partial' && config.replacement !== 'whole') {
    throw new Error('Choose whole or partial replacement');
  }
  patterns(config.decisions);
  if ('vocabulary' in config) {
    vocabulary(config.vocabulary);
  }
  const sources = object(config.sources, [
    'depends',
    'file',
    'imports',
    'suffix',
    'tests',
    'syntax',
    'configuration',
    'command',
  ]);
  const catalog = new Map<string, number>();
  for (const key of ['file', 'depends', 'suffix']) {
    if (!Object.hasOwn(sources, key)) {
      continue;
    }

    if (sources[key] !== true) {
      throw new Error('Set ' + key + ' to true or omit it');
    }
    catalog.set(key, key === 'file' ? 1 : 2);
  }
  registerGroups(sources, catalog);
  const builtins = new Map(catalog);
  if ('command' in sources) {
    register(sources.command, catalog);
  }

  return { config: raw as Config, catalog, builtins };
}

/**
 * Load the repository configuration in a child process.
 * @param root Absolute Git working directory
 * @returns Validated settings and relation catalog
 */
export function settings(root: string): ReturnType<typeof validate> {
  const path = 'alignment.config.ts';
  try {
    // A dedicated pipe keeps user logging separate from JSON output.
    const loader = `import {createJiti} from ${JSON.stringify(import.meta.resolve('jiti'))};
     import {writeFileSync} from 'node:fs';
     const jiti=createJiti(process.argv[1],{fsCache:false,alias:{'code-align':process.argv[2]}});
     const config=await jiti.import(process.argv[1],{default:true});
     writeFileSync(3,JSON.stringify(config));`;
    const result = spawnConfig(root, loader, path);

    return validate(JSON.parse(result));
  } catch (error) {
    throw new Problem('invalid-config', String(error), { path, line: null });
  }
}

/**
 * Capture the settings over a dedicated descriptor.
 * @param root Absolute Git working directory
 * @param loader Module source evaluated by Node
 * @param path Repository-relative filename
 * @returns Serialized configuration
 */
function spawnConfig(root: string, loader: string, path: string): string {
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      loader,
      resolve(root, path),
      resolve(
        import.meta.dirname,
        '../index.' + import.meta.url.split('.').at(-1),
      ),
    ],
    {
      cwd: root,
      env: { ...process.env, OPENAI_API_KEY: undefined },
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
      encoding: 'utf8',
    },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr);
  }

  return result.output[3]!;
}

const workflow = `name: Code alignment
on: pull_request
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      # Use your repository's locked install command here.
      - run: npm ci --ignore-scripts
      - run: npx --no-install code-align check --base "$BASE_SHA" --format markdown >> "$GITHUB_STEP_SUMMARY"
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
`;
/**
 * Preflight both output names before writing settings and CI.
 * @param root Absolute Git working directory
 * @param choice Explicit replacement policy
 * @param force Whether to replace existing setup files
 * @returns Created filenames for the terminal
 */
export function initialize(
  root: string,
  choice: string,
  force: boolean,
): string {
  if (!['whole', 'partial'].includes(choice)) {
    throw new Problem('invalid-config', 'Choose whole or partial');
  }
  const hasManifest = existsSync(resolve(root, 'package.json'));
  const paths = git(root, 'ls-files', '-z').split('\0');
  const hasCode = paths.some(
    (p) => /\.[cm]?[jt]sx?$/.test(p) && p !== 'alignment.config.ts',
  );
  const files = [
    [
      'alignment.config.ts',
      `import { defineConfig } from 'code-align'

export default defineConfig({
  decisions: ['CONTRIBUTING.md', 'docs/decisions/**/*.md', 'docs/architecture/decisions/**/*.md'],
  replacement: '${choice}',
  sources: {
    file: true,
${hasManifest ? "    depends: true,\n    configuration: { include: ['**/package.json', '**/tsconfig.json'] },\n" : ''}${hasCode ? "    suffix: true,\n    tests: { include: ['**/*.{test,spec}.{js,jsx,ts,tsx}'] },\n    syntax: { include: ['**/*.{ts,tsx,js,jsx,mts,mjs,cts,cjs}', '!alignment.config.ts'] },\n    imports: { include: ['**/*.{ts,tsx,js,jsx,mts,mjs,cts,cjs}', '!alignment.config.ts'] },\n" : ''}  },
})
`,
    ],
    ['.github/workflows/code-align.yaml', workflow],
  ] as const;
  for (const [name] of files) {
    let location = resolve(root, name);
    while (location !== resolve(root)) {
      if (lstatSync(location, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new Problem(
          'invalid-config',
          'Refusing to write through a symbolic link: ' + name,
        );
      }
      location = dirname(location);
    }
    if (!force && existsSync(resolve(root, name))) {
      throw new Problem(
        'invalid-config',
        name + ' already exists. Use --force to replace it.',
      );
    }
  }
  for (const [name, body] of files) {
    const path = resolve(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body, { flag: force ? 'w' : 'wx' });
  }

  return files.map(([file]) => 'Created ' + file).join('\n');
}
