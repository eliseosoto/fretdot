import { registerSW } from 'virtual:pwa-register';

let needRefresh = $state(false);
let offlineReady = $state(
  typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller),
);
let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
let initialized = false;

export const pwaState = {
  get needRefresh() {
    return needRefresh;
  },
  get offlineReady() {
    return offlineReady;
  },
};

export function initPwa(): void {
  if (
    initialized ||
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return;
  }
  initialized = true;

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh = true;
    },
    onOfflineReady() {
      offlineReady = true;
    },
  });

  void navigator.serviceWorker.ready
    .then((registration) => {
      if (registration.active) {
        offlineReady = true;
      }
    })
    .catch(() => {});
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
