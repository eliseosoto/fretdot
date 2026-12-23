import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_MIN_INTERVAL_MS = 60_000;
const PERIODIC_UPDATE_INTERVAL_MS = 60 * 60 * 1_000;
const WAITING_ACTIVATION_TIMEOUT_MS = 1_500;

const isOnline = () => globalThis.navigator?.onLine !== false;
const isVisible = () =>
  (globalThis.document?.visibilityState ?? 'visible') === 'visible';
const isControlled = () =>
  Boolean(globalThis.navigator?.serviceWorker?.controller);
const defaultReload = () => {
  globalThis.window?.location.reload();
};

let needRefresh = $state(false);
let offlineReady = $state(isControlled());
let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
let activeRegistration: ServiceWorkerRegistration | null = null;
let lastUpdateCheckMs = 0;
let updateCheckInFlight = false;
let applyingUpdate = false;
let initialized = false;
let generation = 0;
let reloadHandler: () => void = defaultReload;

export const pwaState = {
  get needRefresh() {
    return needRefresh;
  },
  get offlineReady() {
    return offlineReady;
  },
};

function waitForWorkerActivation(worker: ServiceWorker): Promise<void> {
  if (worker.state === 'activated' || worker.state === 'redundant') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const finish = () => {
      worker.removeEventListener('statechange', handleStateChange);
      clearTimeout(timeoutId);
      resolve();
    };
    const handleStateChange = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        finish();
      }
    };
    const timeoutId = setTimeout(finish, WAITING_ACTIVATION_TIMEOUT_MS);
    worker.addEventListener('statechange', handleStateChange);
  });
}

function checkForUpdate(): void {
  const registration = activeRegistration;
  if (!registration || typeof registration.update !== 'function') {
    return;
  }
  if (
    updateCheckInFlight ||
    needRefresh ||
    registration.installing ||
    registration.waiting
  ) {
    return;
  }
  if (!isVisible() || !isOnline()) {
    return;
  }
  const now = Date.now();
  if (now - lastUpdateCheckMs < UPDATE_CHECK_MIN_INTERVAL_MS) {
    return;
  }
  const previousCheckMs = lastUpdateCheckMs;
  const runGeneration = generation;
  lastUpdateCheckMs = now;
  updateCheckInFlight = true;

  try {
    void Promise.resolve(registration.update())
      .catch(() => {
        if (generation === runGeneration) {
          lastUpdateCheckMs = previousCheckMs;
        }
      })
      .finally(() => {
        if (generation === runGeneration) {
          updateCheckInFlight = false;
        }
      });
  } catch {
    lastUpdateCheckMs = previousCheckMs;
    updateCheckInFlight = false;
  }
}

export function initPwa(options?: { reload?: () => void }): () => void {
  if (
    initialized ||
    !globalThis.window ||
    !globalThis.navigator?.serviceWorker
  ) {
    return () => {};
  }
  initialized = true;
  generation += 1;
  const initGeneration = generation;
  let disposed = false;

  needRefresh = false;
  offlineReady = isControlled();
  reloadHandler = options?.reload ?? defaultReload;
  lastUpdateCheckMs = isOnline() ? Date.now() : 0;

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (generation === initGeneration) {
        needRefresh = true;
      }
    },
    onOfflineReady() {
      if (generation === initGeneration) {
        offlineReady = true;
      }
    },
    onRegisteredSW(_swScriptUrl, registration) {
      if (generation !== initGeneration || !registration) {
        return;
      }
      // Keep onRegisteredSW authoritative for update() so checks never run
      // without Workbox listeners attached.
      activeRegistration = registration;
      if (registration.active) {
        offlineReady = true;
      }
    },
  });

  void navigator.serviceWorker.ready
    .then((registration) => {
      if (generation !== initGeneration || !registration) {
        return;
      }
      if (registration.active) {
        offlineReady = true;
      }
    })
    .catch(() => {});

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      checkForUpdate();
    }
  };
  const handleOnline = () => {
    checkForUpdate();
  };
  const handlePageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      checkForUpdate();
    }
  };
  const intervalId = window.setInterval(
    checkForUpdate,
    PERIODIC_UPDATE_INTERVAL_MS,
  );

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOnline);
  window.addEventListener('pageshow', handlePageShow);

  const teardown = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    generation += 1;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('pageshow', handlePageShow);
    window.clearInterval(intervalId);
    activeRegistration = null;
    updateSW = undefined;
    lastUpdateCheckMs = 0;
    updateCheckInFlight = false;
    applyingUpdate = false;
    needRefresh = false;
    offlineReady = false;
    reloadHandler = defaultReload;
    initialized = false;
  };

  import.meta.hot?.dispose(() => {
    teardown();
  });

  return teardown;
}

export async function applyUpdate(): Promise<void> {
  if (applyingUpdate) {
    return;
  }
  if (!updateSW) {
    reloadHandler();
    return;
  }
  applyingUpdate = true;
  const runGeneration = generation;
  const waiting = activeRegistration?.waiting ?? null;
  const controlled = isControlled();

  try {
    await updateSW(true);
    if (generation !== runGeneration) {
      return;
    }
    if (activeRegistration && (!waiting || !controlled)) {
      if (
        waiting &&
        waiting.state !== 'activated' &&
        waiting.state !== 'redundant'
      ) {
        await waitForWorkerActivation(waiting);
      }
      if (generation === runGeneration) {
        reloadHandler();
      }
    }
  } finally {
    if (generation === runGeneration) {
      applyingUpdate = false;
    }
  }
}

export function dismissUpdate(): void {
  needRefresh = false;
}
