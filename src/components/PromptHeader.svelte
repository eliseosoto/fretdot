<script lang="ts">
  import {
    formatPitchClass,
    formatStringOrdinal,
    type NotationSystem,
  } from '$lib/music';
  import type { DrillPrompt, SessionStats } from '$lib/practice';

  export type FeedbackTone = 'neutral' | 'correct' | 'wrong';

  interface Props {
    prompt: DrillPrompt;
    notation: NotationSystem;
    stats: SessionStats;
    feedbackText: string | null;
    feedbackTone: FeedbackTone;
    muted?: boolean;
    onPlayPrompt?: () => void;
    onSkip: () => void;
  }

  let {
    prompt,
    notation,
    stats,
    feedbackText,
    feedbackTone,
    muted = false,
    onPlayPrompt,
    onSkip,
  }: Props = $props();

  const targetNoteLabel = $derived(
    formatPitchClass(prompt.note.pitchClass, notation, prompt.accidental),
  );

  const stringLabel = $derived(
    `${formatStringOrdinal(prompt.position.stringNumber)} string`,
  );

  const fretLabel = $derived(
    prompt.position.fret === 0 ? 'Open' : `Fret ${prompt.position.fret}`,
  );
</script>

<section
  class="prompt-card"
  data-tone={feedbackTone}
  aria-label="Practice prompt"
>
  <div class="prompt-main">
    <div class="question-row" aria-live="polite" aria-atomic="true">
      {#if prompt.mode === 'find-fret'}
        <p class="question">
          Find
          <strong class="target-pill">{targetNoteLabel}</strong>
          on the <span class="emphasis">{stringLabel}</span>
        </p>
      {:else}
        <p class="question">
          Name note:
          <span class="emphasis">{stringLabel} · {fretLabel}</span>
        </p>
      {/if}
    </div>

    <div class="meta-row">
      <p class="feedback" aria-live="polite" data-tone={feedbackTone}>
        {#if feedbackText}
          {feedbackText}
        {:else if prompt.mode === 'find-fret'}
          Tap the fret or open string below
        {:else}
          Pick the matching note name
        {/if}
      </p>

      <div class="stats" aria-label="Session score">
        <span class="stat-pill">{stats.firstTryCorrect}/{stats.completed}</span>
        {#if stats.streak >= 2}
          <span class="stat-pill stat-streak">×{stats.streak}</span>
        {/if}
      </div>
    </div>
  </div>

  <div class="prompt-actions">
    {#if prompt.mode === 'name-note' && onPlayPrompt}
      <button
        type="button"
        class="action-btn play-btn"
        aria-label="Play target note"
        disabled={muted}
        onclick={onPlayPrompt}
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
    {/if}
    <button type="button" class="action-btn" onclick={onSkip}>Skip</button>
  </div>
</section>

<style>
  .prompt-card {
    min-height: 3.9rem;
    padding: 0.55rem var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    transition: border-color 160ms ease;

    &[data-tone='correct'] {
      border-color: oklch(from var(--color-success) l c h / 55%);
    }

    &[data-tone='wrong'] {
      border-color: oklch(from var(--color-danger) l c h / 55%);
    }
  }

  .prompt-main {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .question {
    font-size: 0.94rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--color-text);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .target-pill {
    display: inline-grid;
    place-items: center;
    min-width: 2rem;
    padding: 0.08rem 0.45rem;
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 42%);
    color: var(--color-accent-strong);
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .emphasis {
    color: var(--color-accent-strong);
    font-weight: 700;
  }

  .meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .feedback {
    font-size: 0.76rem;
    line-height: 1.2;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    &[data-tone='correct'] {
      color: var(--color-success);
      font-weight: 600;
    }

    &[data-tone='wrong'] {
      color: var(--color-danger);
      font-weight: 600;
    }
  }

  .stats {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .stat-pill {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 500;
    color: var(--color-text-muted);
    background: var(--color-surface-elevated);
    border: 1px solid var(--color-border-subtle);
    border-radius: var(--radius-pill);
    padding: 0.1rem 0.42rem;
    line-height: 1.2;
  }

  .stat-streak {
    color: var(--color-accent-strong);
    border-color: oklch(from var(--color-accent) l c h / 35%);
    background: var(--color-accent-soft);
  }

  .prompt-actions {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .action-btn {
    padding: 0.34rem 0.58rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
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

  .play-btn {
    display: grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    padding: 0;
    color: var(--color-accent-strong);
    border-color: oklch(from var(--color-accent) l c h / 35%);
    background: var(--color-accent-soft);

    &:hover:not(:disabled) {
      background: oklch(from var(--color-accent) l c h / 26%);
      color: var(--color-accent-strong);
    }
  }
</style>
