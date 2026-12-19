<script lang="ts">
  import { applyUpdate, dismissUpdate, pwaState } from '../state/pwa.svelte';
</script>

{#if pwaState.needRefresh}
  <div class="toast" role="status" aria-live="polite">
    <p class="message">New version available</p>
    <div class="actions">
      <button type="button" class="btn-primary" onclick={applyUpdate}>
        Reload
      </button>
      <button type="button" class="btn-ghost" onclick={dismissUpdate}>
        Dismiss
      </button>
    </div>
  </div>
{/if}

<style>
  .toast {
    position: fixed;
    inset-inline: var(--space-4);
    inset-block-end: max(var(--space-4), env(safe-area-inset-bottom));
    max-width: 26rem;
    margin-inline: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--color-surface-elevated);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-toast);
    z-index: 50;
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
</style>
