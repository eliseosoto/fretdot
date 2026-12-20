<script lang="ts">
  import { applyUpdate, dismissUpdate, pwaState } from '../state/pwa.svelte';

  let toastEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const el = toastEl;
    if (!el) {
      return;
    }

    try {
      const isOpen =
        typeof el.matches === 'function' && el.matches(':popover-open');
      if (pwaState.needRefresh) {
        if (typeof el.showPopover === 'function' && !isOpen) {
          el.showPopover();
        }
      } else if (typeof el.hidePopover === 'function' && isOpen) {
        el.hidePopover();
      }
    } catch {
      // Fallback safely in environments without Popover API support (e.g., jsdom).
    }
  });
</script>

<div
  bind:this={toastEl}
  popover="manual"
  class="toast"
  role="status"
  aria-live="polite"
  data-open={pwaState.needRefresh}
>
  {#if pwaState.needRefresh}
    <p class="message">New version available</p>
    <div class="actions">
      <button type="button" class="btn-primary" onclick={applyUpdate}>
        Reload
      </button>
      <button type="button" class="btn-ghost" onclick={dismissUpdate}>
        Dismiss
      </button>
    </div>
  {/if}
</div>

<style>
  .toast {
    position: fixed;
    inset: auto var(--space-4) max(var(--space-4), env(safe-area-inset-bottom));
    margin: 0 auto;
    width: min(calc(100% - 2 * var(--space-4)), 26rem);
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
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
      display 180ms allow-discrete,
      overlay 180ms allow-discrete;
  }

  .toast:popover-open {
    display: flex;
    opacity: 1;
    transform: translateY(0);
  }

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
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  button {
    border-radius: var(--radius-sm);
    padding: 0.4rem 0.75rem;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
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
</style>
