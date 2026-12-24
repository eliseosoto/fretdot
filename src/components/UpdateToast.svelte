<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { i18n } from '../state/i18n.svelte';
  import { applyUpdate, dismissUpdate, pwaState } from '../state/pwa.svelte';

  interface Props {
    modalOpen?: boolean;
  }

  let { modalOpen = false }: Props = $props();

  const visible = $derived(pwaState.needRefresh && !modalOpen);

  let announced = false;
  let toastEl: HTMLDivElement | null = null;
  let previousFocus: HTMLElement | null = null;

  const syncAnnouncement: Attachment<HTMLDivElement> = (el) => {
    const needRefresh = pwaState.needRefresh;
    const isVisible = visible;
    if (!needRefresh) {
      announced = false;
      el.textContent = '';
      return;
    }
    if (isVisible && !announced) {
      announced = true;
      el.textContent = untrack(() => i18n.messages.updateToast.message);
    }
  };

  const syncPopover: Attachment<HTMLDivElement> = (el) => {
    const isVisible = visible;
    try {
      const isOpen =
        typeof el.matches === 'function' && el.matches(':popover-open');
      if (isVisible) {
        if (typeof el.showPopover === 'function' && !isOpen) {
          el.showPopover();
        }
      } else if (typeof el.hidePopover === 'function' && isOpen) {
        el.hidePopover();
      }
    } catch {
      // Fallback safely in environments without Popover API support (e.g., jsdom).
    }
  };

  const cleanupPopover: Attachment<HTMLDivElement> = (el) => {
    toastEl = el;
    el.addEventListener('focusin', handleToastFocusIn);
    el.addEventListener('keydown', handleToastKeydown);
    return () => {
      el.removeEventListener('focusin', handleToastFocusIn);
      el.removeEventListener('keydown', handleToastKeydown);
      if (toastEl === el) {
        toastEl = null;
      }
      try {
        if (
          typeof el.matches === 'function' &&
          el.matches(':popover-open') &&
          typeof el.hidePopover === 'function'
        ) {
          el.hidePopover();
        }
      } catch {
        // Ignore teardown errors when Popover API is unavailable.
      }
    };
  };

  function handleToastFocusIn(event: FocusEvent): void {
    if (
      event.relatedTarget instanceof HTMLElement &&
      !(toastEl && toastEl.contains(event.relatedTarget))
    ) {
      previousFocus = event.relatedTarget;
    }
  }

  function handleDismiss(): void {
    const doc = globalThis.document;
    const focusInsideToast = Boolean(
      toastEl && doc?.activeElement && toastEl.contains(doc.activeElement),
    );
    const restoreTarget = previousFocus;
    previousFocus = null;
    dismissUpdate();
    if (!focusInsideToast) {
      return;
    }
    if (
      restoreTarget &&
      restoreTarget.isConnected &&
      !(toastEl && toastEl.contains(restoreTarget))
    ) {
      restoreTarget.focus();
      return;
    }
    const fallback = doc?.querySelector<HTMLElement>(
      'main button:not(:disabled), h1',
    );
    if (fallback) {
      if (fallback.tagName === 'H1' && fallback.tabIndex < 0) {
        fallback.tabIndex = -1;
      }
      fallback.focus();
    }
  }

  function handleToastKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && visible) {
      event.preventDefault();
      handleDismiss();
    }
  }
</script>

<div
  {@attach syncAnnouncement}
  class="sr-only"
  role="status"
  aria-live="polite"
  aria-atomic="true"
  data-update-status
></div>

<div
  {@attach syncPopover}
  {@attach cleanupPopover}
  popover="manual"
  class="toast"
  role="region"
  aria-label={i18n.messages.updateToast.regionLabel}
  inert={!visible}
  data-open={visible}
>
  <p class="message">{i18n.messages.updateToast.message}</p>
  <div class="actions">
    <button type="button" class="btn-primary" onclick={applyUpdate}>
      {i18n.messages.updateToast.reload}
    </button>
    <button type="button" class="btn-ghost" onclick={handleDismiss}>
      {i18n.messages.updateToast.dismiss}
    </button>
  </div>
</div>

<style>
  .toast {
    display: none;
    position: fixed;
    inset: auto var(--space-4) max(var(--space-4), env(safe-area-inset-bottom));
    margin: 0 auto;
    width: min(calc(100% - 2 * var(--space-4)), 26rem);
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--color-surface-elevated);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-toast);
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    opacity: 0;
    transform: translateY(0.75rem);
    transition:
      opacity 180ms ease,
      transform 180ms ease,
      display 180ms allow-discrete;
  }

  .toast:popover-open,
  .toast[data-open='true'] {
    display: flex;
    opacity: 1;
    transform: translateY(0);
  }

  @starting-style {
    .toast:popover-open,
    .toast[data-open='true'] {
      opacity: 0;
      transform: translateY(0.75rem);
    }
  }

  .message {
    flex: 1 1 10rem;
    min-width: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  button {
    border-radius: var(--radius-sm);
    padding: 0.4rem 0.75rem;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
    border: 1px solid transparent;
    transition: background-color 140ms ease;
  }

  .btn-primary {
    background: var(--color-accent);
    color: var(--color-accent-ink);

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  .btn-ghost {
    background: transparent;
    color: var(--color-text-muted);
    border-color: var(--color-border);

    &:hover {
      background: var(--color-surface);
      color: var(--color-text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .toast {
      transform: none;
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .toast {
      border: 2px solid CanvasText;
    }

    .btn-primary {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }

    .btn-ghost {
      border-color: ButtonText;
    }
  }
</style>
