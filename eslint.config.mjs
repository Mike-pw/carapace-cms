import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import { globalIgnores } from 'eslint/config';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      // The MCP tool handler shape genuinely needs `any` — each tool's args
      // are shaped by its own per-tool zod schema, resolved at runtime.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // public/ ships straight to the browser (copied verbatim into dist/ —
    // site/build.ts's copyDir(PUBLIC_DIR, DIST)), unlike everywhere else in
    // this repo, which runs under Node. packages/core/site/public/ is the
    // same idea, one level down — the package's own default search.js,
    // copied into dist/site/public at build time (see this package's own
    // package.json build script).
    files: ['public/**/*.js', 'packages/core/site/public/**/*.js'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  globalIgnores(['dist/**', '**/dist/**', 'content/**', '**/.wrangler/**']),
);
