import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/cli.ts'],
    format: ['esm'],
    target: 'node20',
    clean: true,
    minify: false,
    splitting: false,
    shims: false,
    banner: { js: '#!/usr/bin/env node' },
  },
  {
    entry: { 'mcp-server': 'src/mcp/entry.ts' },
    format: ['esm'],
    target: 'node20',
    clean: false,
    minify: false,
    splitting: false,
    shims: false,
    noExternal: [/.*/],
    banner: {
      js: "import { createRequire as __mmCreateRequire } from 'node:module'; const require = __mmCreateRequire(import.meta.url);",
    },
  },
]);
