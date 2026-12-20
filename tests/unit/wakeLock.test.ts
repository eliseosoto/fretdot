import {
  WakeLockManager,
  type WakeLockDocumentLike,
  type WakeLockSentinelLike,
} from '$lib/audio';

function createMockSentinel(): WakeLockSentinelLike & {
  released: boolean;
  triggerRelease(): void;
} {
  let released = false;
  const listeners = new Set<() => void>();
  return {
    get released() {
      return released;
    },
    release: vi.fn(async () => {
      released = true;
    }),
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    triggerRelease() {
      released = true;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

function createMockDocument(): WakeLockDocumentLike & {
  visibilityState: DocumentVisibilityState;
  emitVisibilityChange(): void;
} {
  const listeners = new Set<() => void>();
  return {
    visibilityState: 'visible',
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    emitVisibilityChange() {
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

describe('audio/wakeLock', () => {
  it('acquires, re-acquires on visibilitychange, and releases cleanly', async () => {
    const first = createMockSentinel();
    const second = createMockSentinel();
    const request = vi
      .fn<() => Promise<WakeLockSentinelLike>>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const doc = createMockDocument();
    const manager = new WakeLockManager({
      nav: { wakeLock: { request } },
      doc,
    });

    expect(await manager.acquire()).toBe(true);
    expect(manager.isActive()).toBe(true);

    // Browser drops lock while tab is hidden, then user returns.
    first.triggerRelease();
    expect(manager.isActive()).toBe(false);
    doc.visibilityState = 'visible';
    doc.emitVisibilityChange();
    await Promise.resolve();
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
    expect(manager.isActive()).toBe(true);

    await manager.release();
    expect(second.release).toHaveBeenCalledOnce();
    expect(manager.isActive()).toBe(false);
  });

  it('no-ops safely when Wake Lock is unsupported or rejected', async () => {
    const unsupported = new WakeLockManager({
      nav: {},
      doc: createMockDocument(),
    });
    expect(await unsupported.acquire()).toBe(false);
    await unsupported.release();

    const rejected = new WakeLockManager({
      nav: {
        wakeLock: {
          request: vi.fn(async () => {
            throw new Error('Battery saver');
          }),
        },
      },
      doc: createMockDocument(),
    });
    expect(await rejected.acquire()).toBe(false);
    expect(rejected.isActive()).toBe(false);
  });
});
