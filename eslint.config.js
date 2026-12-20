import css from '@eslint/css';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import baselineJs from 'eslint-plugin-baseline-js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

export default defineConfig([
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'public/**',
    ],
  },
  {
    files: ['**/*.css'],
    language: 'css/css',
    plugins: { css },
    extends: ['css/recommended'],
    rules: {
      'css/no-invalid-properties': ['error', { allowUnknownVariables: true }],
      'css/use-baseline': ['error', { available: 'newly' }],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,svelte}'],
    extends: [
      js.configs.recommended,
      ...ts.configs.recommended,
      ...svelte.configs.recommended,
      prettier,
      ...svelte.configs.prettier,
    ],
  },
  {
    files: ['src/**/*.{js,ts,svelte}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        __APP_VERSION__: 'readonly',
        __BUILD_SHA__: 'readonly',
      },
    },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.vitest,
        __APP_VERSION__: 'readonly',
        __BUILD_SHA__: 'readonly',
      },
    },
  },
  {
    files: ['tests/components/**/*.ts', 'tests/setup.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: ['.svelte'],
        parser: ts.parser,
        svelteConfig,
      },
    },
  },
  {
    files: ['src/**/*.{js,ts,svelte}'],
    plugins: {
      'baseline-js': {
        meta: baselineJs.meta,
        rules: baselineJs.rules,
      },
    },
    rules: {
      'baseline-js/use-baseline': [
        'error',
        {
          available: 'newly',
          includeWebApis: { preset: 'type-aware' },
          includeJsBuiltins: { preset: 'type-aware' },
        },
      ],
    },
  },
]);
