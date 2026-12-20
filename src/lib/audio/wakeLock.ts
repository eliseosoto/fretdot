export interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
  removeEventListener(type: 'release', listener: () => void): void;
}

export interface WakeLockNavigatorLike {
  readonly wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

export interface WakeLockDocumentLike {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface WakeLockManagerOptions {
  readonly nav?: WakeLockNavigatorLike;
  readonly doc?: WakeLockDocumentLike;
}

/**
 * Manages the Screen Wake Lock API while live microphone listening is active,
 * re-acquiring automatically when returning to the tab.
 */
export class WakeLockManager {
  private readonly nav: WakeLockNavigatorLike | undefined;
  private readonly doc: WakeLockDocumentLike | undefined;
  private sentinel: WakeLockSentinelLike | null = null;
  private desired = false;
  private listeningVisibility = false;

  private readonly handleRelease = (): void => {
    this.sentinel = null;
  };

  private readonly handleVisibilityChange = (): void => {
    if (this.desired && this.doc?.visibilityState === 'visible') {
      void this.requestSentinel();
    }
  };

  constructor(options: WakeLockManagerOptions = {}) {
    this.nav =
      options.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
    this.doc =
      options.doc ?? (typeof document !== 'undefined' ? document : undefined);
  }

  isActive(): boolean {
    return this.sentinel !== null && !this.sentinel.released;
  }

  async acquire(): Promise<boolean> {
    this.desired = true;
    if (this.doc && !this.listeningVisibility) {
      this.doc.addEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
      this.listeningVisibility = true;
    }
    return this.requestSentinel();
  }

  async release(): Promise<void> {
    this.desired = false;
    if (this.doc && this.listeningVisibility) {
      this.doc.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange,
      );
      this.listeningVisibility = false;
    }
    const active = this.sentinel;
    this.sentinel = null;
    if (active) {
      active.removeEventListener('release', this.handleRelease);
      try {
        await active.release();
      } catch {
        // Ignore release errors when the browser already dropped the lock.
      }
    }
  }

  private async requestSentinel(): Promise<boolean> {
    if (this.isActive()) {
      return true;
    }
    const wakeLock = this.nav?.wakeLock;
    if (!wakeLock) {
      return false;
    }
    try {
      const next = await wakeLock.request('screen');
      if (!this.desired) {
        try {
          await next.release();
        } catch {
          // Ignore release failure after race with stop().
        }
        return false;
      }
      next.addEventListener('release', this.handleRelease);
      this.sentinel = next;
      return true;
    } catch {
      return false;
    }
  }
}
