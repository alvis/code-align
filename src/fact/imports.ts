import { existsSync, realpathSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, relative, resolve } from 'node:path';

import * as syntax from '@typescript/native/ast';
import {
  API,
  ModuleKind,
  ModuleResolutionKind,
} from '@typescript/native/async';

import { Problem } from '../rule/index';

import type {
  Program,
  ModuleResolver,
  CompilerOptions,
} from '@typescript/native/async';

import type { At } from '#rule/types';

import type { Packages } from './depends';
import type { Add } from './files';

/**
 * Walk up to the repository root looking for a compiler configuration.
 * @param root Absolute Git working directory
 * @param file Absolute importer path
 * @returns Nearest configuration path or an empty string
 */
function config(root: string, file: string): string {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    for (const name of ['tsconfig.json', 'jsconfig.json']) {
      const path = resolve(dir, name);
      if (existsSync(path)) {
        return path;
      }
    }
    if (dir === root) {
      return '';
    }
  }
}

/**
 * Inspect the declaration containing a module specifier.
 * @param node Syntax containing the module reference
 * @returns Whether the reference uses only explicit type syntax
 */
function typeOnly(node: syntax.Node): boolean | undefined {
  if (syntax.isImportDeclaration(node)) {
    const clause = node.importClause;
    const bindings = clause?.namedBindings;

    return (
      clause?.phaseModifier === syntax.SyntaxKind.TypeKeyword ||
      (!clause?.name &&
        bindings &&
        syntax.isNamedImports(bindings) &&
        bindings.elements.length > 0 &&
        bindings.elements.every((e) => e.isTypeOnly))
    );
  }
  if (syntax.isExportDeclaration(node)) {
    const clause = node.exportClause;

    return (
      node.isTypeOnly ||
      (clause &&
        syntax.isNamedExports(clause) &&
        clause.elements.length > 0 &&
        clause.elements.every((e) => e.isTypeOnly))
    );
  }

  return (
    syntax.isImportTypeNode(node) ||
    syntax.isLiteralTypeNode(node) ||
    (syntax.isExternalModuleReference(node) &&
      syntax.isImportEqualsDeclaration(node.parent) &&
      node.parent.isTypeOnly)
  );
}

type Unseen = { at: At; expression: string };
interface Observer {
  packages: Packages;
  add: Add;
}
interface Project extends Observer {
  root: string;
  program: Program;
  resolver: ModuleResolver;
  options: CompilerOptions;
  unseen: Unseen[];
}
interface Reference {
  spec: string;
  line: number;
  path: string;
  kind: string;
  local: boolean;
}
const isLocal = (spec: string, pkg: string, ctx: Project): boolean => {
  return (
    spec.startsWith('.') ||
    spec.startsWith('/') ||
    spec.startsWith('#') ||
    ctx.packages.folders.has(pkg) ||
    Object.keys(ctx.options.paths ?? {}).some(
      (p) =>
        p === spec || (p.includes('*') && spec.startsWith(p.split('*', 1)[0]!)),
    )
  );
};
const resolved = (fileName: string, ref: Reference, ctx: Project): void => {
  const { spec, path, line, kind, local } = ref;
  const { root, add } = ctx;
  const target = relative(root, realpathSync(fileName));
  if (target.startsWith('../') || target.split('/').includes('node_modules')) {
    if (local) {
      throw new Problem(
        'unresolved-import',
        'Local import escapes repository: ' + spec,
        { path, line },
      );
    }
    add(['reference', path, spec, kind], path, line);

    return;
  }
  if (kind === 'value' && /\.d\.[cm]?ts$/.test(target)) {
    throw new Problem('unresolved-import', 'No implementation for ' + spec, {
      path,
      line,
    });
  }
  add(['imports', path, target], path, line);
  add(['reference', path, target, kind], path, line);
};
const inspect = async (
  n: syntax.StringLiteralLikeNode,
  where: { path: string; line: number; file: string },
  ctx: Project,
): Promise<void> => {
  const { path, line, file } = where;
  const { program, resolver, packages, add } = ctx;
  const spec = n.text;

  const pkg = spec
    .split('/')
    .slice(0, spec.startsWith('@') ? 2 : 1)
    .join('/');
  const kind = typeOnly(n.parent) ? 'type' : 'value';
  const external = (): void => add(['reference', path, spec, kind], path, line);
  if (isBuiltin(spec)) {
    external();

    return;
  }
  const local = isLocal(spec, pkg, ctx);
  const found =
    (await program.getResolvedModuleFromModuleSpecifier(n)) ??
    (await resolver.resolveModuleName(spec, dirname(file), ModuleKind.ESNext))
      .resolvedModule;
  if (!found) {
    if (!local && packages.external.has(pkg)) {
      external();

      return;
    }
    throw new Problem('unresolved-import', 'Cannot resolve ' + spec, {
      path,
      line,
    });
  }

  resolved(found.resolvedFileName, { spec, path, line, kind, local }, ctx);
};
const scanFile = async (file: string, ctx: Project): Promise<void> => {
  const { root, unseen, program } = ctx;
  const source = await program.getSourceFile(file);
  if (!source) {
    throw new Error('Cannot read ' + file);
  }
  const path = relative(root, file);
  const lineOf = (n: syntax.Node): number =>
    source.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const refs = new Map<number, syntax.StringLiteralLikeNode>();
  for (const n of source.imports) {
    if (syntax.isStringLiteralLikeNode(n)) {
      refs.set(n.pos, n);
    }
  }
  function visit(node: syntax.Node): void {
    if (
      syntax.isCallExpression(node) &&
      (node.expression.kind === syntax.SyntaxKind.ImportKeyword ||
        (syntax.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    ) {
      const arg = node.arguments[0];
      if (arg && syntax.isStringLiteralLikeNode(arg)) {
        refs.set(arg.pos, arg);
      } else {
        unseen.push({
          at: { path, line: lineOf(node) },
          expression: node.getText(),
        });
      }
    }
    node.forEachChild(visit);
  }
  visit(source);
  await Promise.all(
    [...refs.values()].map(async (n) =>
      inspect(n, { file, path, line: lineOf(n) }, ctx),
    ),
  );
};
const groupFiles = (root: string, paths: string[]): Map<string, string[]> => {
  const groups = new Map<string, string[]>();
  for (const path of paths) {
    const file = resolve(root, path);
    const project = config(root, file);
    if (!groups.has(project)) {
      groups.set(project, []);
    }
    groups.get(project)!.push(file);
  }
  if (paths.length === 0) {
    throw new Problem('invalid-config', 'No files matched the import scope');
  }

  return groups;
};
/**
 * Group files by compiler project and resolve literal imports.
 * @param root Absolute Git working directory
 * @param paths Tracked importers selected by configuration
 * @param observer Package inventory and callback for resolved edges
 * @returns Computed references that require manual review
 */
export async function collectImports(
  root: string,
  paths: string[],
  observer: Observer,
): Promise<Unseen[]> {
  const { packages, add } = observer;
  const unseen: Array<{ at: At; expression: string }> = [];
  const groups = groupFiles(root, paths);
  const api = new API();
  try {
    for (const [project, files] of groups) {
      const parsed = project ? await api.parseConfigFile(project) : undefined;
      if (parsed?.errors.length) {
        throw new Error(project + ' ' + parsed.errors[0]!.text);
      }
      const options = {
        ...parsed?.options,
        allowJs: true,
        noLib: true,
        types: [],
        module: parsed?.options.module ?? ModuleKind.ESNext,
        moduleResolution:
          parsed?.options.moduleResolution ?? ModuleResolutionKind.Bundler,
      };
      const program = await api.createProgram(files, options, {
        projectReferences: parsed?.projectReferences,
      });
      const resolver = await api.createModuleResolver(options);
      const errors = await program.getSyntacticDiagnostics(files);
      if (errors.length > 0) {
        throw new Error(errors[0]!.fileName + ' ' + errors[0]!.text);
      }
      await Promise.all(
        files.map(async (file) => {
          await scanFile(file, {
            root,
            unseen,
            program,
            resolver,
            options,
            packages,
            add,
          });
        }),
      );
      await resolver.dispose();
      await program.dispose();
    }
  } finally {
    await api.close();
  }

  return unseen;
}
