import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { resetI18n } from '../src/state/i18n.svelte';

afterEach(() => {
  window.localStorage.clear();
  resetI18n();
});
