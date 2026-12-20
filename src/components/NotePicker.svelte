<script lang="ts">
  import {
    formatPitchClassBoth,
    isAccidental,
    type NotationSystem,
    type PitchClass,
  } from '$lib/music';

  interface Props {
    notation: NotationSystem;
    correctPitchClass?: PitchClass | null;
    wrongPitchClasses?: readonly PitchClass[];
    disabled?: boolean;
    onPick: (pitchClass: PitchClass) => void;
  }

  let {
    notation,
    correctPitchClass = null,
    wrongPitchClasses = [],
    disabled = false,
    onPick,
  }: Props = $props();

  const PITCH_CLASSES: readonly PitchClass[] = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
  ];

  const wrongSet = $derived(new Set(wrongPitchClasses));

  function stateFor(pc: PitchClass): 'correct' | 'wrong' | 'idle' {
    if (correctPitchClass === pc) {
      return 'correct';
    }
    if (wrongSet.has(pc)) {
      return 'wrong';
    }
    return 'idle';
  }
</script>

{#snippet noteKey(pc: PitchClass, state: 'correct' | 'wrong' | 'idle')}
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

<div class="picker" role="group" aria-label="Choose note name">
  {#each PITCH_CLASSES as pc (pc)}
    {@render noteKey(pc, stateFor(pc))}
  {/each}
</div>

<style>
  .picker {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.32rem;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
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
      border-color: oklch(78% 0.165 75 / 55%);
      color: var(--color-accent-strong);
    }

    &:active:not(:disabled) {
      background: var(--color-accent-soft);
    }

    &[data-state='correct'] {
      background: var(--color-success-soft);
      border-color: oklch(76% 0.15 150 / 70%);
      color: var(--color-success);
    }

    &[data-state='wrong'] {
      background: var(--color-danger-soft);
      border-color: oklch(68% 0.19 25 / 60%);
      color: var(--color-danger-strong);
      opacity: 0.75;
    }

    &:disabled:not([data-state='wrong']):not([data-state='correct']) {
      opacity: 0.55;
      cursor: default;
    }
  }
</style>
