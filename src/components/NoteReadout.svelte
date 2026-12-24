<script lang="ts">
  import {
    MAX_FRET,
    formatPitchClassBoth,
    type NotationSystem,
    type ResolvedNote,
  } from '$lib/music';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    selectedNote: ResolvedNote | null;
    notation: NotationSystem;
    muted?: boolean;
    onReplay?: () => void;
    onClear?: () => void;
  }

  let {
    selectedNote,
    notation,
    muted = false,
    onReplay,
    onClear,
  }: Props = $props();

  const noteTitle = $derived(
    selectedNote
      ? formatPitchClassBoth(selectedNote.pitchClass, notation)
      : null,
  );

  const positionDetail = $derived(
    selectedNote
      ? i18n.messages.readout.positionDetail(
          selectedNote.position.stringNumber,
          selectedNote.position.fret,
        )
      : null,
  );
</script>

<section class="readout" aria-label={i18n.messages.readout.sectionLabel}>
  <div class="readout-main" aria-live="polite" aria-atomic="true">
    {#if selectedNote && noteTitle && positionDetail}
      <div class="note-line">
        <span class="note-name">{noteTitle}</span>
        <span class="meta-pill">
          {i18n.messages.readout.octaveAndFrequency(
            selectedNote.octave,
            selectedNote.frequencyHz,
          )}
        </span>
      </div>
      <p class="position-line">{positionDetail}</p>
    {:else}
      <p class="placeholder-title">{i18n.messages.readout.emptyTitle}</p>
      <p class="position-line">
        {i18n.messages.readout.emptySubtitle(0, MAX_FRET)}
      </p>
    {/if}
  </div>
  {#if selectedNote && noteTitle && positionDetail}
    <div class="readout-actions">
      {#if onReplay}
        <button
          type="button"
          class="action-btn replay-btn"
          aria-label={i18n.messages.readout.replayLabel}
          disabled={muted}
          onclick={onReplay}
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 5v14l11-7z" />
          </svg>
        </button>
      {/if}
      {#if onClear}
        <button
          type="button"
          class="action-btn"
          aria-label={i18n.messages.readout.clearLabel}
          onclick={onClear}
        >
          {i18n.messages.readout.clear}
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .readout {
    min-height: 3.9rem;
    padding: 0.6rem var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .readout-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
  }

  .note-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
  }

  .note-name {
    font-size: 1.3rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--color-accent-strong);
  }

  .meta-pill {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .placeholder-title {
    font-size: 0.92rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--color-text);
  }

  .position-line {
    font-size: 0.78rem;
    line-height: 1.25;
    color: var(--color-text-muted);
  }

  .readout-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .action-btn {
    padding: 0.32rem 0.62rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;

    &:hover:not(:disabled) {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }

  .replay-btn {
    display: grid;
    place-items: center;
    width: 1.95rem;
    height: 1.95rem;
    padding: 0;
    color: var(--color-accent-strong);
    border-color: oklch(from var(--color-accent) l c h / 35%);
    background: var(--color-accent-soft);

    &:hover:not(:disabled) {
      background: oklch(from var(--color-accent) l c h / 26%);
      color: var(--color-accent-strong);
    }
  }

  @media (forced-colors: active) {
    .action-btn:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }
</style>
