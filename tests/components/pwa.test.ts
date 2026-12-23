import type { RegisterSWOptions } from 'vite-plugin-pwa/types';

const mocks = vi.hoisted(() => ({
  options: undefined as RegisterSWOptions | undefined,
  updateSW: vi.fn(() => Promise.resolve()),
}));

vi.mock('virtual:pwa-register', () => ({
  registerSW: (opts: RegisterSWOptions) => {
    mocks.options = opts;
    return mocks.updateSW;
  },
}));

import { initPwa } from '../../src/state/pwa.svelte';

function makeRegistration(overrides: Partial<ServiceWorkerRegistration> = {}) {
  return {
    active: { state: 'activated' } as ServiceWorker,
    installing: null,
    update: vi.fn(() => Promise.resolve()),
    ...overrides,
  } as unknown as ServiceWorkerRegistration;
}

describe('initPwa update checks', () => {
  let cleanup: (() => void) | undefined;
  let origServiceWorker: PropertyDescriptor | undefined;
  let origVisibilityState: PropertyDescriptor | undefined;
  let origOnLine: PropertyDescriptor | undefined;

  const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: state,
    });
  };

  const setOnLine = (value: boolean) => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value,
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T00:00:00Z'));
    mocks.options = undefined;
    mocks.updateSW.mockClear();
    origServiceWorker = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker',
    );
    origVisibilityState = Object.getOwnPropertyDescriptor(
      document,
      'visibilityState',
    );
    origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    setVisibility('visible');
    setOnLine(true);
  });

  afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    if (origServiceWorker) {
      Object.defineProperty(navigator, 'serviceWorker', origServiceWorker);
    } else {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
    if (origVisibilityState) {
      Object.defineProperty(document, 'visibilityState', origVisibilityState);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }
    if (origOnLine) {
      Object.defineProperty(navigator, 'onLine', origOnLine);
    } else {
      Reflect.deleteProperty(navigator, 'onLine');
    }
    vi.useRealTimers();
  });

  it('calls registration.update() on visibilitychange after cooldown and throttles rapid checks', () => {
    const registration = makeRegistration();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(registration) },
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    // Within 60s cooldown right after init.
    vi.advanceTimersByTime(59_999);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    // At 60s cooldown, update runs once.
    vi.advanceTimersByTime(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);

    // Rapid second visibilitychange is throttled.
    vi.advanceTimersByTime(10_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('skips update checks when hidden, offline, or already installing', () => {
    const registration = makeRegistration();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(registration) },
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);
    vi.advanceTimersByTime(120_000);

    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    setVisibility('visible');
    setOnLine(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    setOnLine(true);
    Object.defineProperty(registration, 'installing', {
      configurable: true,
      value: { state: 'installing' },
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();
  });

  it('calls registration.update() on online event after cooldown while visible', () => {
    const registration = makeRegistration();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(registration) },
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('swallows rejected and synchronously throwing update() calls', async () => {
    const rejecting = makeRegistration({
      update: vi.fn(() => Promise.reject(new Error('offline'))),
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(rejecting) },
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', rejecting);
    vi.advanceTimersByTime(60_000);
    expect(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    ).not.toThrow();
    await Promise.resolve();
    expect(rejecting.update).toHaveBeenCalledTimes(1);
    cleanup();
    cleanup = undefined;

    const throwing = makeRegistration({
      update: vi.fn(() => {
        throw new Error('sync failure');
      }),
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(throwing) },
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', throwing);
    vi.advanceTimersByTime(60_000);
    expect(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    ).not.toThrow();
    expect(throwing.update).toHaveBeenCalledTimes(1);
  });

  it('uses registration resolved via navigator.serviceWorker.ready when onRegisteredSW is not called', async () => {
    const registration = makeRegistration();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve(registration) },
    });

    cleanup = initPwa();
    await Promise.resolve();

    vi.advanceTimersByTime(60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});
