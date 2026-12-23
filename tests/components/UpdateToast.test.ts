import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';

const mocks = vi.hoisted(() => ({
  onNeedRefresh: undefined as (() => void) | undefined,
  updateSW: vi.fn(() => Promise.resolve()),
}));

vi.mock('virtual:pwa-register', () => ({
  registerSW: (opts: { onNeedRefresh?: () => void }) => {
    mocks.onNeedRefresh = opts.onNeedRefresh;
    return mocks.updateSW;
  },
}));

import UpdateToast from '../../src/components/UpdateToast.svelte';
import { setLocalePreference } from '../../src/state/i18n.svelte';
import { dismissUpdate, initPwa } from '../../src/state/pwa.svelte';

describe('UpdateToast', () => {
  beforeEach(() => {
    mocks.updateSW.mockClear();
    dismissUpdate();
  });

  it('renders a closed, inert manual popover and empty live region when no update waits', () => {
    render(UpdateToast);
    const toast = screen.getByRole('region', { hidden: true });
    expect(toast).toHaveAttribute('aria-label', 'New version available');
    expect(toast).toHaveAttribute('popover', 'manual');
    expect(toast).toHaveAttribute('data-open', 'false');
    // Svelte 5 sets the DOM `inert` property directly; jsdom does not reflect it to an attribute.
    expect(toast.inert).toBe(true);

    const status = screen.getByRole('status');
    expect(status).not.toHaveAttribute('inert');
    expect(Boolean(status.inert)).toBe(false);
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-atomic', 'true');
    expect(status).toHaveTextContent('');
  });

  it('renders localized es-MX copy and announces when an update arrives', async () => {
    const origDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker',
    );
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve({ active: null }) },
    });
    const cleanup = initPwa();

    try {
      setLocalePreference('es-MX');
      render(UpdateToast);
      const toast = screen.getByRole('region', { hidden: true });
      expect(toast).toHaveAttribute('aria-label', 'Nueva versión disponible');
      expect(toast).toHaveTextContent('Nueva versión disponible');
      expect(
        screen.getByRole('button', { name: 'Recargar', hidden: true }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Descartar', hidden: true }),
      ).toBeInTheDocument();

      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('');

      mocks.onNeedRefresh?.();
      await tick();
      expect(status).toHaveTextContent('Nueva versión disponible');
    } finally {
      cleanup();
      if (origDescriptor) {
        Object.defineProperty(navigator, 'serviceWorker', origDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'serviceWorker');
      }
    }
  });

  it('opens on update, defers while modalOpen is true, calls updateSW on Reload, and dismisses cleanly', async () => {
    const origDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker',
    );
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: null, ready: Promise.resolve({ active: null }) },
    });
    const cleanup = initPwa();

    try {
      const { rerender } = render(UpdateToast, { modalOpen: true });

      mocks.onNeedRefresh?.();
      await tick();

      const toast = screen.getByRole('region', { hidden: true });
      expect(toast).toHaveAttribute('aria-label', 'New version available');
      const status = screen.getByRole('status');
      // Deferred while modal Settings dialog is open.
      expect(toast).toHaveAttribute('data-open', 'false');
      expect(toast.inert).toBe(true);
      expect(status).toHaveTextContent('');

      await rerender({ modalOpen: false });
      expect(toast).toHaveAttribute('data-open', 'true');
      expect(toast.inert).toBe(false);
      expect(status).toHaveTextContent('New version available');

      // jsdom applies [popover]:not(:popover-open) { display: none } without implementing showPopover() or loading component CSS.
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reload', hidden: true }),
      );
      expect(mocks.updateSW).toHaveBeenCalledWith(true);

      await fireEvent.click(
        screen.getByRole('button', { name: 'Dismiss', hidden: true }),
      );
      expect(toast).toHaveAttribute('data-open', 'false');
      expect(toast.inert).toBe(true);
      expect(status).toHaveTextContent('');
    } finally {
      cleanup();
      if (origDescriptor) {
        Object.defineProperty(navigator, 'serviceWorker', origDescriptor);
      } else {
        Reflect.deleteProperty(navigator, 'serviceWorker');
      }
    }
  });
});
