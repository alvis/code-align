import { defineConfig } from './src/index';

export default defineConfig({
  decisions: ['docs/architecture/decisions/**/*.md'],
  replacement: 'whole',
  sources: {
    file: true,
    imports: { include: ['src/**/*.ts'] },
    command: {
      argv: ['node', 'scripts/references.mjs'],
      relations: { reference: 3 },
    },
  },
});
