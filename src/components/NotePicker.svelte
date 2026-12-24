<script lang="ts">
  import {
    formatPitchClassBoth,
    isAccidental,
    type NotationSystem,
    type PitchClass,
  } from '$lib/music';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    notation: NotationSystem;
    correctPitchClass?: PitchClass | null;
    wrongPitchClasses?: readonly PitchClass[];
    revealedPitchClass?: PitchClass | null;
    disabled?: boolean;
    onPick: (pitchClass: PitchClass) => void;
  }

  let {
    notation,
    correctPitchClass = null,
    wrongPitchClasses = [],
    revealedPitchClass = null,
    disabled = false,
    onPick,
  }: Props = $props();

  const PITCH_CLASSES: readonly PitchClass[] = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
  ];

  const wrongSet = $derived(new Set(wrongPitchClasses));

  function stateFor(pc: PitchClass): 'correct' | 'wrong' | 'revealed' | 'idle' {
    if (correctPitchClass === pc) {
      return 'correct';
    }
    if (revealedPitchClass === pc) {
      return 'revealed';
    }
    if (wrongSet.has(pc)) {
      return 'wrong';
    }
    return 'idle';
  }
</script>

{#snippet noteKey(
  pc: PitchClass,
  state: 'correct' | 'wrong' | 'revealed' | 'idle',
)}
  <button
    type="button"
    class="note-key"
    data-accidental={isAccidental(pc)}
    data-state={state}
    disabled={disabled || state === 'wrong'}
    onclick={() => onPick(pc)}
  >
    {formatPitchClassBoth(pc, notation)}
  </button>
{/snippet}

<div class="picker" role="group" aria-label={i18n.messages.picker.groupLabel}>
  {#each PITCH_CLASSES as pc (pc)}
    {@render noteKey(pc, stateFor(pc))}
  {/each}
</div>

<style>
  .picker {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.32rem;
  }

  .note-key {
    min-height: 2.25rem;
    padding: 0.25rem 0.2rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-surface-elevated);
    color: var(--color-text);
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.02em;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 120ms ease,
      border-color 120ms ease,
      color 120ms ease,
      opacity 120ms ease;

    &[data-accidental='true'] {
      background: var(--color-surface);
      border-color: var(--color-border-subtle);
      color: var(--color-text-muted);
      font-size: 0.72rem;
      font-weight: 600;
    }

    &:hover:not(:disabled) {
      border-color: oklch(from var(--color-accent) l c h / 55%);
      color: var(--color-accent-strong);
    }

    &:active:not(:disabled) {
      background: var(--color-accent-soft);
    }

    &[data-state='correct'] {
      background: var(--color-success-soft);
      border-color: oklch(from var(--color-success) l c h / 70%);
      color: var(--color-success);
    }

    &[data-state='revealed'] {
      background: var(--color-accent-soft);
      border-color: oklch(from var(--color-accent) l c h / 70%);
      color: var(--color-accent-strong);
    }

    &[data-state='wrong'] {
      background: var(--color-danger-soft);
      border-color: oklch(from var(--color-danger) l c h / 60%);
      color: var(--color-danger-strong);
      opacity: 0.75;
    }

    &:disabled:not([data-state='wrong']):not([data-state='correct']):not(
        [data-state='revealed']
      ) {
      opacity: 0.55;
      cursor: default;
    }
  }

  @media (forced-colors: active) {
    .note-key[data-state='correct'] {
      background: Highlight;
      color: HighlightText;
      border: 2px solid Highlight;
      opacity: 1;
    }

    .note-key[data-state='revealed'] {
      background: ButtonFace;
      color: ButtonText;
      border: 2px solid Highlight;
      opacity: 1;
    }

    .note-key[data-state='wrong'] {
      border-style: dashed;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .note-key:disabled:not([data-state='wrong']):not(
        [data-state='correct']
      ):not([data-state='revealed']) {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
</style>
