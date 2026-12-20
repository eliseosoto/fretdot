import { globSync, readFileSync } from 'node:fs';
import css from '@eslint/css';
import { Linter } from 'eslint';

const linter = new Linter({ configType: 'flat' });
/** @type {import('eslint').Linter.Config[]} */
const config = [
  {
    ...css.configs.recommended,
    files: ['**/*.css'],
    language: 'css/css',
    plugins: { css },
    rules: {
      ...css.configs.recommended.rules,
      'css/no-invalid-properties': ['error', { allowUnknownVariables: true }],
      // Safari 27.3 shipped unprefixed `user-select` on 2026-12-14 (Baseline 2026 Newly Available);
      // @eslint/css@2.0.1 bundles an earlier datasetSnapshot that still flags it.
      'css/use-baseline': [
        'error',
        { available: 'newly', allowProperties: ['user-select'] },
      ],
    },
  },
];

const files = globSync('src/**/*.svelte').sort();
/** @type {string[]} */
const errors = [];

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
  for (const match of source.matchAll(styleRegex)) {
    const body = match[1] ?? '';
    const openTagEnd = match.index + match[0].indexOf('>') + 1;
    const lineOffset = source.slice(0, openTagEnd).split('\n').length - 1;

    const messages = linter.verify(body, config, `${file}.css`);
    for (const msg of messages) {
      const line = msg.line + lineOffset;
      const rule = msg.ruleId ?? 'css/error';
      errors.push(`${file}:${line}:${msg.column} [${rule}] ${msg.message}`);
    }

    // @eslint/css does not inspect property names inside `transition:` shorthands.
    const transitionRegex = /transition\s*:[^;{}]*\boverlay\b/g;
    for (const tMatch of body.matchAll(transitionRegex)) {
      const relLine = body.slice(0, tMatch.index).split('\n').length;
      const line = lineOffset + relLine;
      errors.push(
        `${file}:${line}:1 [baseline/no-overlay-transition] 'overlay' in transition shorthand is Limited availability (no Firefox/Safari support).`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}

console.log(`Linted <style> blocks in ${files.length} Svelte files cleanly.`);
