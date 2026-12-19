<script lang="ts">
  import {
    formatFrequency,
    formatPitchClassBoth,
    formatStringOrdinal,
    type NotationSystem,
    type ResolvedNote,
  } from '$lib/music';

  interface Props {
    selectedNote: ResolvedNote | null;
    notation: NotationSystem;
    onClear?: () => void;
  }

  let { selectedNote, notation, onClear }: Props = $props();

  const noteTitle = $derived(
    selectedNote
      ? formatPitchClassBoth(selectedNote.pitchClass, notation)
      : null,
  );

  const positionDetail = $derived.by(() => {
    if (!selectedNote) {
      return null;
    }
    const stringLabel = `${formatStringOrdinal(selectedNote.position.stringNumber)} string`;
    const fretLabel =
      selectedNote.position.fret === 0
        ? 'Open'
        : `Fret ${selectedNote.position.fret}`;
    return `${stringLabel} · ${fretLabel}`;
  });
</script>

<section class="readout" aria-live="polite" aria-label="Selected note">
  {#if selectedNote && noteTitle && positionDetail}
    <div class="readout-main">
      <div class="note-line">
        <span class="note-name">{noteTitle}</span>
        <span class="meta-pill">
          Octave {selectedNote.octave} · {formatFrequency(
            selectedNote.frequencyHz,
          )}
        </span>
      </div>
      <p class="position-line">{positionDetail}</p>
    </div>
    {#if onClear}
      <button
        type="button"
        class="clear-btn"
        aria-label="Clear selected note"
        onclick={onClear}
      >
        Clear
      </button>
    {/if}
  {:else}
    <div class="readout-main">
      <p class="placeholder-title">Tap any open string or fret</p>
      <p class="position-line">Standard tuning · Frets 0–12</p>
    </div>
  {/if}
</section>

<style>
  .readout {
    min-height: 4.25rem;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .readout-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .note-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
  }

  .note-name {
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--color-accent-strong);
  }

  .meta-pill {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .placeholder-title {
    font-size: 0.95rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--color-text);
  }

  .position-line {
    font-size: 0.8125rem;
    line-height: 1.25;
    color: var(--color-text-muted);
  }

  .clear-btn {
    flex-shrink: 0;
    padding: 0.3rem 0.65rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }
  }
</style>
