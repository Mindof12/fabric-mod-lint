import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    target: 'node18',
    outExtension: ({ format }) => ({ js: format === 'cjs' ? '.cjs' : '.js' }),
  },
  {
    // The CLI and the GitHub Action are self-contained bundles (no code splitting).
    entry: { cli: 'src/cli.ts', action: 'src/action.ts' },
    format: ['esm'],
    target: 'node18',
    splitting: false,
    clean: false,
  },
]);
