import { expect, it } from 'vitest';

import { readDocument } from '#document/index';
import { evaluate } from '#engine/index';

const closed = 'The allowed subfolders are a closed set: `icons/`, `photos/`.';
const context = '`assets/` is organized by medium. ';

it('keeps original qualifiers in review and checks only the tracked folder consequences', () => {
  const lines = [
    'No checkout holds a `.cache/` folder, no tool writes to it.',
    'Walk `web/views/` and flag any folder named `draft` (or any other temporary name).',
    context + closed,
  ];
  const { entries, unchecked } = readDocument('guide.md', lines.join('\n\n'));
  expect(entries.map((e) => e.quoteLines)).toEqual([[1], [3], [5]]);
  expect(unchecked).toEqual([lines[0], lines[1], context.trim(), closed]);
  const files = [
    'web/.cache/data',
    '.cache/image',
    'web/views/home/draft/index.ts',
    'web/views/draft/README',
    'web/views/draft',
    'assets/raw/img',
    'assets/photos/2024/1.jpg',
    'assets/icons/icon',
    'assets/README',
  ];
  const { violations } = evaluate(
    entries.map((e) => e.rule!),
    files.map((f) => ['file', f]),
    false,
  );
  expect(violations.map((v) => v.facts[0]![1]).sort()).toEqual([
    '.cache/image',
    'assets/raw/img',
    'web/views/draft/README',
    'web/views/home/draft/index.ts',
  ]);
});

it('leaves ambiguous scopes, conditional bans and unsafe paths to the reviewer', () => {
  const text = [
    'No repository contains a `draft/` folder except when local.',
    'No checkout holds a `../data/` folder.',
    'Walk `src/` and flag any folder named `..`.',
    'Walk `//web/` and flag any folder named `raw`.',
    context + closed,
    '`art/` is organized by subject. ' + closed,
    context + closed.replace('icons', '**'),
    '`../web/` is organized by topic. ' + closed.replace('icons', 'drawings'),
    closed.replace('icons', 'images'),
    '~~~md\nNo project contains a `draft/` folder.\n~~~',
  ];
  expect(readDocument('guide.md', text.join('\n\n')).entries).toEqual([]);
});
