import { collectImports } from '../lib/fact/imports.js';
import { tracked } from '../lib/fact/files.js';
import { packages } from '../lib/fact/depends.js';

const root = process.cwd();
const ignore = () => {};
const files = tracked(root, ignore).filter(
  (path) => path.startsWith('src/engine/') && /\.[cm]?[jt]sx?$/.test(path),
);
const reference = [];
const unseen = await collectImports(root, files, {
  packages: packages(root, true, ignore),
  add: ([name, ...values], path, line) => {
    if (name === 'reference') reference.push({ values, path, line });
  },
});
if (unseen.length) throw new Error('Cannot classify computed engine imports');
console.log(JSON.stringify({ schemaVersion: 1, relations: { reference } }));
