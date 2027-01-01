// Offline research probe. Never execute fragments or emit an enforceable rule.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectSyntax } from '../../lib/fact/syntax.js';

// Offsets in each tuple after dropping the relation and source filename.
// Keep selected structural labels, never the spelling of a local symbol.
const labels = new Map(Object.entries({
  assertion: 0, importSyntax: 0, declares: 0, sourceLanguage: 0,
  lowerInitial: 0, exportSyntax: 2, requiredParameter: 2, returnAnnotation: 1,
  parameterSyntax: 1, classField: 2, callContext: 0, importGroup: 1, precedes: 1,
}));

function snippets(source) {
  const cases = [];
  const fences = /^```(?:typescript|ts|tsx|javascript|js)\s*\n(.*?)^```/gims;
  for (const [, block] of source.matchAll(fences)) {
    const chunks = block.split(/^\s*\/\/\s*(❌|✅|\b(?:BAD|GOOD|BEFORE|AFTER|WRONG|CORRECT)\b).*?\n/gim);
    for (let i = 1; i < chunks.length; i += 2) {
      const code = chunks[i + 1].trim();
      if (code && code.length <= 4200) {
        cases.push({ bad: ['❌', 'bad', 'before', 'wrong'].includes(chunks[i].toLowerCase()), code });
      }
    }
  }
  return cases;
}

async function probe(source) {
  const samples = snippets(source);
  if (!samples.some(s => s.bad) || !samples.some(s => !s.bad)) {
    return { samples: samples.length, skipped: 'need both labels' };
  }
  const root = mkdtempSync(join(tmpdir(), 'code-align-contrast-'));
  try {
    const files = new Map(samples.map(({ code }, i) => {
      const path = 'example-' + i + '.tsx';
      writeFileSync(join(root, path), code);
      return [path, new Set()];
    }));
    await collectSyntax(root, [...files.keys()], ([relation, path, ...args]) => {
      const offset = labels.get(relation);
      const key = offset === undefined ? relation : relation + '=' + args[offset];
      files.get(path).add(key);
    });
    const rows = [...files.values()];
    const first = rows[samples.findIndex(s => s.bad)];
    const candidates = [...first].filter(feature =>
      rows.every((row, i) => row.has(feature) === samples[i].bad)
    ).sort();
    return { samples: samples.length, candidates };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const inputs = process.argv.slice(2);
if (!inputs.length) inputs.push(new URL('example.md', import.meta.url));
for (const input of inputs) console.log(JSON.stringify(await probe(readFileSync(input, 'utf8'))));
