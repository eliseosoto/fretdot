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

import {
  applyUpdate,
  dismissUpdate,
  initPwa,
  pwaState,
} from '../../src/state/pwa.svelte';

function makeWorker(initialState: ServiceWorkerState = 'installed') {
  const listeners = new Set<() => void>();
  const worker = {
    state: initialState,
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'statechange') {
        listeners.add(listener);
      }
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'statechange') {
        listeners.delete(listener);
      }
    }),
    setState(next: ServiceWorkerState) {
      worker.state = next;
      for (const listener of Array.from(listeners)) {
        listener();
      }
    },
    listenerCount: () => listeners.size,
  };
  return worker;
}

function makeRegistration(overrides: Partial<ServiceWorkerRegistration> = {}) {
  return {
    active: { state: 'activated' } as ServiceWorker,
    installing: null,
    waiting: null,
    update: vi.fn(() => Promise.resolve()),
    ...overrides,
  } as unknown as ServiceWorkerRegistration;
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('initPwa update lifecycle', () => {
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

  const setServiceWorker = (value: {
    controller: ServiceWorker | null;
    ready: Promise<ServiceWorkerRegistration | undefined>;
  }) => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value,
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T00:00:00Z'));
    mocks.options = undefined;
    mocks.updateSW.mockReset();
    mocks.updateSW.mockImplementation(() => Promise.resolve());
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

  it('calls registration.update() after 60s cooldown, throttles rapid checks, and allows subsequent checks', async () => {
    const registration = makeRegistration();
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    vi.advanceTimersByTime(59_999);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    vi.advanceTimersByTime(59_999);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it('skips update() when hidden, offline, installing, waiting, or needRefresh is already true', () => {
    const registration = makeRegistration();
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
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
      value: makeWorker('installing'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    Object.defineProperty(registration, 'installing', {
      configurable: true,
      value: null,
    });
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: makeWorker('installed'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: null,
    });
    mocks.options?.onNeedRefresh?.();
    expect(pwaState.needRefresh).toBe(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).not.toHaveBeenCalled();

    dismissUpdate();
    expect(pwaState.needRefresh).toBe(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('checks immediately on online after offline launch only when visible', () => {
    const registration = makeRegistration();
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });
    setOnLine(false);

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    vi.advanceTimersByTime(5_000);
    setOnLine(true);
    setVisibility('hidden');
    window.dispatchEvent(new Event('online'));
    expect(registration.update).not.toHaveBeenCalled();

    setVisibility('visible');
    window.dispatchEvent(new Event('online'));
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('prevents overlapping in-flight checks and restores cooldown after rejected or throwing update()', async () => {
    const first = deferred<void>();
    const updateMock = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => {
        throw new Error('sync fail');
      })
      .mockImplementationOnce(() => Promise.resolve());
    const registration = makeRegistration({
      update: updateMock as unknown as ServiceWorkerRegistration['update'],
    });
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);
    vi.advanceTimersByTime(60_000);

    // First call stays in-flight; concurrent online event does not overlap.
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    expect(updateMock).toHaveBeenCalledTimes(1);

    // Rejection restores cooldown so immediate online retry runs.
    first.reject(new Error('network blip'));
    await Promise.resolve();
    await Promise.resolve();

    // Second call throws synchronously, also restoring cooldown.
    expect(() => window.dispatchEvent(new Event('online'))).not.toThrow();
    expect(updateMock).toHaveBeenCalledTimes(2);

    // Immediate retry succeeds cleanly.
    window.dispatchEvent(new Event('online'));
    expect(updateMock).toHaveBeenCalledTimes(3);
  });

  it('triggers checks on persisted pageshow and 60-minute periodic interval', async () => {
    const registration = makeRegistration();
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });

    cleanup = initPwa();
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    vi.advanceTimersByTime(60_000);
    window.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: false }),
    );
    expect(registration.update).not.toHaveBeenCalled();

    window.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true }),
    );
    expect(registration.update).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    vi.advanceTimersByTime(60 * 60 * 1_000);
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it('keeps onRegisteredSW authoritative for update() while hydrating offlineReady from ready', async () => {
    const readyRegistration = makeRegistration();
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(readyRegistration),
    });

    cleanup = initPwa();
    expect(pwaState.offlineReady).toBe(false);
    await Promise.resolve();
    expect(pwaState.offlineReady).toBe(true);

    vi.advanceTimersByTime(60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(readyRegistration.update).not.toHaveBeenCalled();

    // Undefined and rejected ready resolutions are handled safely.
    cleanup();
    cleanup = undefined;
    expect(pwaState.offlineReady).toBe(false);

    setServiceWorker({ controller: null, ready: Promise.resolve(undefined) });
    cleanup = initPwa();
    await Promise.resolve();
    expect(pwaState.offlineReady).toBe(false);
    cleanup();
    cleanup = undefined;

    setServiceWorker({
      controller: null,
      ready: Promise.reject(new Error('sw unavailable')),
    });
    cleanup = initPwa();
    await Promise.resolve();
    expect(pwaState.offlineReady).toBe(false);
  });

  it('handles applyUpdate() for returning visits, first visits, waiting workers, and pre-init calls', async () => {
    // Before initPwa(), falls back to window reload (no active updateSW).
    const origReload = vi.fn();
    const registration = makeRegistration();

    // 1. Returning visit (controller + waiting): lets Workbox reload via updateSW.
    const waitingControlled = makeWorker('installed');
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: waitingControlled,
    });
    setServiceWorker({
      controller: makeWorker('activated') as unknown as ServiceWorker,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    await applyUpdate();
    expect(mocks.updateSW).toHaveBeenCalledWith(true);
    expect(origReload).not.toHaveBeenCalled();
    cleanup();
    cleanup = undefined;

    // 2. First visit, external update already activated (controller: null, waiting: null).
    mocks.updateSW.mockClear();
    origReload.mockClear();
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: null,
    });
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    await applyUpdate();
    expect(mocks.updateSW).toHaveBeenCalledWith(true);
    expect(origReload).toHaveBeenCalledTimes(1);
    cleanup();
    cleanup = undefined;

    // 3. First visit with waiting worker: waits for statechange to activated, then reloads.
    mocks.updateSW.mockClear();
    origReload.mockClear();
    const waitingFirst = makeWorker('installed');
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: waitingFirst,
    });
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    const firstApply = applyUpdate();
    await Promise.resolve();
    expect(mocks.updateSW).toHaveBeenCalledWith(true);
    expect(origReload).not.toHaveBeenCalled();
    waitingFirst.setState('activated');
    await firstApply;
    expect(waitingFirst.listenerCount()).toBe(0);
    expect(origReload).toHaveBeenCalledTimes(1);
    cleanup();
    cleanup = undefined;

    // 4. First visit with stuck waiting worker: falls back to reload after 1.5s timeout.
    mocks.updateSW.mockClear();
    origReload.mockClear();
    const stuckWaiting = makeWorker('installed');
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: stuckWaiting,
    });
    setServiceWorker({
      controller: null,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    const stuckApply = applyUpdate();
    await Promise.resolve();
    expect(origReload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    await stuckApply;
    expect(stuckWaiting.listenerCount()).toBe(0);
    expect(origReload).toHaveBeenCalledTimes(1);
    cleanup();
    cleanup = undefined;

    // 5. Controlled visit where waiting is already null (activated externally): reloads directly.
    mocks.updateSW.mockClear();
    origReload.mockClear();
    Object.defineProperty(registration, 'waiting', {
      configurable: true,
      value: null,
    });
    setServiceWorker({
      controller: makeWorker('activated') as unknown as ServiceWorker,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    await applyUpdate();
    expect(mocks.updateSW).toHaveBeenCalledWith(true);
    expect(origReload).toHaveBeenCalledTimes(1);
    cleanup();
    cleanup = undefined;

    // 6. Concurrent applyUpdate() calls do not double-invoke updateSW.
    const slowUpdate = deferred<void>();
    mocks.updateSW.mockReset();
    mocks.updateSW.mockImplementation(() => slowUpdate.promise);
    origReload.mockClear();
    setServiceWorker({
      controller: makeWorker('activated') as unknown as ServiceWorker,
      ready: Promise.resolve(registration),
    });
    cleanup = initPwa({ reload: origReload });
    mocks.options?.onRegisteredSW?.('/sw.js', registration);

    const p1 = applyUpdate();
    const p2 = applyUpdate();
    expect(mocks.updateSW).toHaveBeenCalledTimes(1);
    slowUpdate.resolve();
    await Promise.all([p1, p2]);
    expect(origReload).toHaveBeenCalledTimes(1);
  });

  it('guards double initPwa(), removes listeners/intervals on teardown(), resets state, and ignores late callbacks', async () => {
    const readyDeferred = deferred<ServiceWorkerRegistration>();
    const registration = makeRegistration();
    setServiceWorker({
      controller: makeWorker('activated') as unknown as ServiceWorker,
      ready: readyDeferred.promise,
    });

    cleanup = initPwa();
    const capturedOptions = mocks.options;
    capturedOptions?.onRegisteredSW?.('/sw.js', registration);
    capturedOptions?.onNeedRefresh?.();
    expect(pwaState.offlineReady).toBe(true);
    expect(pwaState.needRefresh).toBe(true);

    // Second call returns a no-op that does not tear down the active registration.
    const secondCleanup = initPwa();
    secondCleanup();
    expect(pwaState.needRefresh).toBe(true);
    expect(pwaState.offlineReady).toBe(true);

    dismissUpdate();
    cleanup();
    cleanup = undefined;
    expect(pwaState.needRefresh).toBe(false);
    expect(pwaState.offlineReady).toBe(false);

    // Listeners and periodic interval are removed.
    vi.advanceTimersByTime(2 * 60 * 60 * 1_000);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true }),
    );
    expect(registration.update).not.toHaveBeenCalled();

    // Late callbacks and ready promise after teardown are ignored.
    capturedOptions?.onNeedRefresh?.();
    capturedOptions?.onOfflineReady?.();
    capturedOptions?.onRegisteredSW?.('/sw.js', registration);
    readyDeferred.resolve(registration);
    await Promise.resolve();
    expect(pwaState.needRefresh).toBe(false);
    expect(pwaState.offlineReady).toBe(false);
  });

  it('falls back to window.location.reload when applyUpdate() runs before initPwa()', async () => {
    // Capture jsdom Location reload safely via spying on initPwa's options path is not available pre-init,
    // so verify it completes cleanly when no serviceWorker exists (non-registering initPwa).
    const origLocation = window.location;
    const reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...origLocation, reload: reloadSpy },
    });
    try {
      await applyUpdate();
      expect(reloadSpy).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: origLocation,
      });
    }
  });
});
