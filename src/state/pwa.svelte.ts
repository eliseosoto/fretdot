import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_MIN_INTERVAL_MS = 60_000;

let needRefresh = $state(false);
let offlineReady = $state(
  typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller),
);
let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
let activeRegistration: ServiceWorkerRegistration | null = null;
let lastUpdateCheckMs = 0;
let initialized = false;
let cleanupListeners: (() => void) | null = null;

export const pwaState = {
  get needRefresh() {
    return needRefresh;
  },
  get offlineReady() {
    return offlineReady;
  },
};

function checkForUpdate(): void {
  if (
    !activeRegistration ||
    typeof activeRegistration.update !== 'function' ||
    activeRegistration.installing
  ) {
    return;
  }
  if (
    typeof document !== 'undefined' &&
    document.visibilityState !== 'visible'
  ) {
    return;
  }
  if (
    typeof navigator !== 'undefined' &&
    'onLine' in navigator &&
    !navigator.onLine
  ) {
    return;
  }
  const now = Date.now();
  if (now - lastUpdateCheckMs < UPDATE_CHECK_MIN_INTERVAL_MS) {
    return;
  }
  lastUpdateCheckMs = now;
  try {
    void Promise.resolve(activeRegistration.update()).catch(() => {});
  } catch {
    // Ignore transient update check errors.
  }
}

export function initPwa(): () => void {
  if (
    initialized ||
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return () => {};
  }
  initialized = true;
  lastUpdateCheckMs = Date.now();

  let disposed = false;

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (!disposed) {
        needRefresh = true;
      }
    },
    onOfflineReady() {
      if (!disposed) {
        offlineReady = true;
      }
    },
    onRegisteredSW(_swScriptUrl, registration) {
      if (disposed || !registration) {
        return;
      }
      activeRegistration = registration;
      if (registration.active) {
        offlineReady = true;
      }
    },
  });

  void navigator.serviceWorker.ready
    .then((registration) => {
      if (disposed) {
        return;
      }
      activeRegistration ??= registration;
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

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOnline);

  const teardown = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('online', handleOnline);
    activeRegistration = null;
    updateSW = undefined;
    lastUpdateCheckMs = 0;
    initialized = false;
    if (cleanupListeners === teardown) {
      cleanupListeners = null;
    }
  };
  cleanupListeners = teardown;
  return teardown;
}

export async function applyUpdate(): Promise<void> {
  if (updateSW) {
    await updateSW(true);
  } else if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function dismissUpdate(): void {
  needRefresh = false;
}
