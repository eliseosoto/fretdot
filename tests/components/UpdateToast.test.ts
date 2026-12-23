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

function mockServiceWorker() {
  const origDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'serviceWorker',
  );
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller: null, ready: Promise.resolve({ active: null }) },
  });
  return () => {
    if (origDescriptor) {
      Object.defineProperty(navigator, 'serviceWorker', origDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  };
}

describe('UpdateToast', () => {
  beforeEach(() => {
    mocks.updateSW.mockClear();
    setLocalePreference('en-US');
    dismissUpdate();
  });

  it('renders a closed, inert manual popover and empty live region when no update waits', () => {
    render(UpdateToast);
    const toast = screen.getByRole('region', { hidden: true });
    expect(toast).toHaveAttribute('aria-label', 'App update');
    expect(toast).toHaveAttribute('popover', 'manual');
    expect(toast).toHaveAttribute('data-open', 'false');
    // Svelte 5 sets the DOM `inert` property directly; jsdom does not reflect it to an attribute.
    expect(toast.inert).toBe(true);

    const status = screen.getByRole('status');
    expect(status).not.toHaveAttribute('inert');
    expect(Boolean(status.inert)).toBe(false);
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-atomic', 'true');
    expect(status).toHaveAttribute('data-update-status');
    expect(status).toHaveTextContent('');
  });

  it('renders localized es-MX copy, opens on refresh, and announces once', async () => {
    const restoreSw = mockServiceWorker();
    const cleanup = initPwa();

    try {
      setLocalePreference('es-MX');
      render(UpdateToast);
      const toast = screen.getByRole('region', { hidden: true });
      expect(toast).toHaveAttribute('aria-label', 'Actualización de la app');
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
      expect(toast).toHaveAttribute('data-open', 'true');
      expect(toast.inert).toBe(false);
      expect(status).toHaveTextContent('Nueva versión disponible');
    } finally {
      cleanup();
      restoreSw();
    }
  });

  it('defers while modalOpen is true, avoids re-announcing on modal or locale changes, and restores focus on Dismiss/Escape', async () => {
    const restoreSw = mockServiceWorker();
    const cleanup = initPwa();
    const anchor = document.createElement('button');
    anchor.textContent = 'Trigger';
    document.body.appendChild(anchor);
    anchor.focus();

    try {
      const { rerender } = render(UpdateToast, { modalOpen: true });

      mocks.onNeedRefresh?.();
      await tick();

      const toast = screen.getByRole('region', { hidden: true });
      const status = screen.getByRole('status');
      expect(toast).toHaveAttribute('data-open', 'false');
      expect(toast.inert).toBe(true);
      expect(status).toHaveTextContent('');

      await rerender({ modalOpen: false });
      expect(toast).toHaveAttribute('data-open', 'true');
      expect(toast.inert).toBe(false);
      expect(status).toHaveTextContent('New version available');

      // Re-opening and closing Settings must not clear or re-announce the same update.
      let mutations = 0;
      const observer = new MutationObserver(() => {
        mutations += 1;
      });
      observer.observe(status, { childList: true, characterData: true });
      try {
        await rerender({ modalOpen: true });
        expect(toast).toHaveAttribute('data-open', 'false');
        expect(status).toHaveTextContent('New version available');

        await rerender({ modalOpen: false });
        expect(toast).toHaveAttribute('data-open', 'true');
        expect(status).toHaveTextContent('New version available');

        // Switching locale while visible must not spuriously re-announce.
        setLocalePreference('es-MX');
        await tick();
        expect(toast).toHaveTextContent('Nueva versión disponible');
        expect(status).toHaveTextContent('New version available');
        expect(mutations).toBe(0);
      } finally {
        observer.disconnect();
      }
      setLocalePreference('en-US');
      await tick();

      // Reload invokes updateSW(true).
      await fireEvent.click(
        screen.getByRole('button', { name: 'Reload', hidden: true }),
      );
      expect(mocks.updateSW).toHaveBeenCalledWith(true);

      // Focus entering from anchor and clicking Dismiss restores focus to anchor and clears status.
      const dismissBtn = screen.getByRole('button', {
        name: 'Dismiss',
        hidden: true,
      });
      await fireEvent.focusIn(dismissBtn, { relatedTarget: anchor });
      dismissBtn.focus();
      await fireEvent.click(dismissBtn);
      expect(toast).toHaveAttribute('data-open', 'false');
      expect(toast.inert).toBe(true);
      expect(status).toHaveTextContent('');
      expect(anchor).toHaveFocus();

      // A new refresh cycle announces again and Escape dismisses + restores focus.
      mocks.onNeedRefresh?.();
      await tick();
      expect(status).toHaveTextContent('New version available');
      await fireEvent.focusIn(dismissBtn, { relatedTarget: anchor });
      dismissBtn.focus();
      await fireEvent.keyDown(dismissBtn, { key: 'Escape' });
      await tick();
      expect(toast).toHaveAttribute('data-open', 'false');
      expect(status).toHaveTextContent('');
      expect(anchor).toHaveFocus();
    } finally {
      anchor.remove();
      cleanup();
      restoreSw();
    }
  });

  it('calls Popover API showPopover/hidePopover and hides on unmount', async () => {
    const restoreSw = mockServiceWorker();
    const cleanup = initPwa();
    let open = false;
    const origMatches = HTMLElement.prototype.matches;
    const showPopover = vi.fn(() => {
      open = true;
    });
    const hidePopover = vi.fn(() => {
      open = false;
    });

    Object.defineProperty(HTMLElement.prototype, 'matches', {
      configurable: true,
      value: function (this: HTMLElement, selector: string) {
        if (selector === ':popover-open') {
          return open;
        }
        return origMatches.call(this, selector);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      configurable: true,
      value: showPopover,
    });
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      configurable: true,
      value: hidePopover,
    });

    try {
      const { rerender, unmount } = render(UpdateToast, { modalOpen: false });
      mocks.onNeedRefresh?.();
      await tick();
      expect(showPopover).toHaveBeenCalledTimes(1);

      await rerender({ modalOpen: true });
      expect(hidePopover).toHaveBeenCalledTimes(1);

      await rerender({ modalOpen: false });
      expect(showPopover).toHaveBeenCalledTimes(2);

      unmount();
      expect(hidePopover).toHaveBeenCalledTimes(2);
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'matches', {
        configurable: true,
        value: origMatches,
      });
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
      cleanup();
      restoreSw();
    }
  });
});
