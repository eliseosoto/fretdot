import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { resetI18n } from '../src/state/i18n.svelte';

afterEach(() => {
  // Safety net: a test that forgets its own `finally` must not leak fake
  // timers or Math.random / performance.now stubs into later tests.
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetI18n();
});
