import esm from '@presetter/preset-esm';
import node from '@presetter/preset-node';
import strict from '@presetter/preset-strict';

import { preset } from 'presetter';

export default preset('code-align', {
  extends: [esm, node, strict],
  // Presetter ignores index files and type folders by default. Measure all source files.
  override: {
    assets: {
      'vitest.config.ts': {
        default: {
          test: {
            coverage: { exclude: { 0: 'lib/**', 1: 'node_modules/**' } },
          },
        },
      },
    },
  },
  assets: { '.npmignore': ['!/logo.svg', '/lib/*.tsbuildinfo'] },
});
