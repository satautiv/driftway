// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Folders under src/ and who may import what (SPEC → Architecture rules). */
const BROWSER_ONLY = ['./src/render', './src/ui', './src/platform', './src/game', './src/main.ts'];

/** Bare package specifiers the engine may use. Everything else is banned there. */
const ENGINE_PACKAGES_REGEX = '^(?!zod(?:/|$))[^./]';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'coverage/',
      'android/',
      'node_modules/',
      'playwright-report/',
      'test-results/',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // Engine first, so engine files are type-checked without the DOM lib.
        project: [
          './tsconfig.engine.json',
          './tsconfig.gen.json',
          './tsconfig.tooling.json',
          './tsconfig.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ alwaysTryTypes: true })],
    },
  },
  { files: ['**/*.js'], ...tseslint.configs.disableTypeChecked },
  {
    files: ['*.config.{js,ts}', 'src/gen/**', 'tests/**', 'e2e/**'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**'],
    ignores: ['src/gen/**', 'src/engine/**'],
    languageOptions: { globals: globals.browser },
  },

  // ── Architecture boundaries ─────────────────────────────────────────────
  {
    files: ['src/**/*.ts'],
    rules: {
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './src/engine',
              from: ['./src/gen', './src/data', ...BROWSER_ONLY],
              message: 'src/engine is pure: it may import only src/engine and zod.',
            },
            {
              target: ['./src/render', './src/ui'],
              from: './src/engine',
              message:
                'render/ui must not touch engine internals; use snapshot/intent types from src/game/types.ts.',
            },
            {
              target: ['./src/render', './src/ui'],
              from: './src/game',
              except: ['./types.ts'],
              message: 'render/ui may import only src/game/types.ts from the game layer.',
            },
            {
              target: './src/gen',
              from: BROWSER_ONLY,
              message: 'src/gen is Node-only: it may import engine and data, nothing browser-side.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: ENGINE_PACKAGES_REGEX,
              message:
                'src/engine may use no third-party packages except zod (no three, no @capacitor/*, no node:*).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/gen/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['three', 'three/*', '@capacitor/*', '@capacitor-community/*'],
              message: 'src/gen is Node-only.',
            },
          ],
        },
      ],
    },
  },

  prettier,
);
