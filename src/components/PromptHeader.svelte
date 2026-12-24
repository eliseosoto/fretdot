<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import {
    formatPitchClass,
    formatPitchClassBoth,
    getNoteAt,
    type AnchorHint,
    type NotationSystem,
  } from '$lib/music';
  import type {
    DrillFeedback,
    DrillPrompt,
    RecallSpeedCue,
    SessionStats,
    StructuralErrorHint,
  } from '$lib/practice';
  import { i18n } from '../state/i18n.svelte';

  export type FeedbackTone =
    'neutral' | 'correct' | 'wrong' | 'hint' | 'revealed';

  interface Props {
    prompt: DrillPrompt;
    notation: NotationSystem;
    stats: SessionStats;
    feedback: DrillFeedback | null;
    muted?: boolean;
    solved?: boolean;
    revealed?: boolean;
    showAnchorNudge?: boolean;
    onPlayPrompt?: () => void;
    onShowAnchor?: () => void;
    onReveal?: () => void;
    onSkip: () => void;
    /** When true, move focus to the question (e.g. after a screen change). */
    focusOnMount?: boolean;
    onFocused?: () => void;
  }

  let {
    prompt,
    notation,
    stats,
    feedback,
    muted = false,
    solved = false,
    revealed = false,
    showAnchorNudge = false,
    onPlayPrompt,
    onShowAnchor,
    onReveal,
    onSkip,
    focusOnMount = false,
    onFocused,
  }: Props = $props();

  const focusQuestion: Attachment<HTMLElement> = (el) => {
    el.focus();
    onFocused?.();
  };

  const focusNext: Attachment<HTMLElement> = (el) => {
    el.focus();
  };

  const feedbackId = $props.id();

  const targetNoteLabel = $derived(
    formatPitchClass(prompt.note.pitchClass, notation, prompt.accidental),
  );

  const questionParts = $derived(
    prompt.mode === 'find-fret'
      ? i18n.messages.prompt.findFretParts(
          targetNoteLabel,
          prompt.position.stringNumber,
        )
      : i18n.messages.prompt.nameNoteParts(
          prompt.position.stringNumber,
          prompt.position.fret,
        ),
  );

  const feedbackTone = $derived.by<FeedbackTone>(() => {
    if (!feedback) {
      return 'neutral';
    }
    switch (feedback.kind) {
      case 'find-correct':
      case 'name-correct':
        return 'correct';
      case 'find-revealed':
      case 'name-revealed':
        return 'revealed';
      case 'anchor-hint':
        return 'hint';
      case 'find-wrong':
      case 'name-wrong':
        return 'wrong';
    }
  });

  const speedCue = $derived.by<RecallSpeedCue | null>(() => {
    if (
      feedback &&
      (feedback.kind === 'find-correct' || feedback.kind === 'name-correct')
    ) {
      return feedback.speedCue ?? null;
    }
    return null;
  });

  function formatAnchorHint(anchor: AnchorHint | null): string | null {
    if (!anchor) {
      return null;
    }
    if (anchor.relation === 'fret-landmark') {
      const note = getNoteAt(
        anchor.position.stringNumber,
        anchor.position.fret,
      );
      const label = formatPitchClass(note.pitchClass, notation, 'sharp');
      return i18n.messages.prompt.anchorFretHint(label, anchor.position.fret);
    }
    return i18n.messages.prompt.anchorOctaveHint(
      anchor.position.stringNumber,
      anchor.position.fret,
    );
  }

  function formatAnchorNudge(anchor: AnchorHint): string {
    if (anchor.relation === 'fret-landmark') {
      const note = getNoteAt(
        anchor.position.stringNumber,
        anchor.position.fret,
      );
      const label = formatPitchClass(note.pitchClass, notation, 'sharp');
      return i18n.messages.prompt.anchorNudgeFret(label, anchor.position.fret);
    }
    return i18n.messages.prompt.anchorNudgeOctave(
      anchor.position.stringNumber,
      anchor.position.fret,
    );
  }

  function formatStructuralHint(
    hint: StructuralErrorHint | null | undefined,
  ): string | null {
    if (!hint) {
      return null;
    }
    if (hint.kind === 'half-step') {
      const [lowerPc, upperPc] =
        hint.pair === 'E-F' ? ([4, 5] as const) : ([11, 0] as const);
      return i18n.messages.prompt.errorHalfStepHint(
        formatPitchClass(lowerPc, notation, 'sharp'),
        formatPitchClass(upperPc, notation, 'sharp'),
      );
    }
    if (hint.kind === 'octave-bridge') {
      return i18n.messages.prompt.errorOctaveBridgeHint(
        hint.anchorPosition.stringNumber,
        hint.anchorPosition.fret,
      );
    }
    return i18n.messages.prompt.errorGbShiftHint(
      formatPitchClass(7, notation, 'sharp'),
      formatPitchClass(11, notation, 'sharp'),
      hint.anchorPosition.stringNumber,
      hint.anchorPosition.fret,
    );
  }

  const feedbackText = $derived.by<string | null>(() => {
    if (!feedback) {
      return null;
    }
    switch (feedback.kind) {
      case 'find-correct':
        return i18n.messages.prompt.feedbackFindCorrect(
          formatPitchClass(feedback.pitchClass, notation, feedback.accidental),
          feedback.fret,
        );
      case 'find-wrong': {
        const noteLabel = formatPitchClass(
          feedback.pitchClass,
          notation,
          feedback.accidental,
        );
        const hintText = formatStructuralHint(feedback.hint);
        return hintText
          ? i18n.messages.prompt.feedbackFindWrongWithHint(noteLabel, hintText)
          : i18n.messages.prompt.feedbackFindWrong(noteLabel);
      }
      case 'find-revealed':
        return i18n.messages.prompt.feedbackFindRevealed(
          formatPitchClass(feedback.pitchClass, notation, feedback.accidental),
          feedback.fret,
          formatAnchorHint(feedback.anchor),
        );
      case 'name-correct':
        return i18n.messages.prompt.feedbackNameCorrect(
          formatPitchClassBoth(feedback.pitchClass, notation),
        );
      case 'name-wrong': {
        const noteLabel = formatPitchClassBoth(feedback.pitchClass, notation);
        const hintText = formatStructuralHint(feedback.hint);
        return hintText
          ? i18n.messages.prompt.feedbackNameWrongWithHint(noteLabel, hintText)
          : i18n.messages.prompt.feedbackNameWrong(noteLabel);
      }
      case 'name-revealed':
        return i18n.messages.prompt.feedbackNameRevealed(
          formatPitchClassBoth(feedback.pitchClass, notation),
          formatAnchorHint(feedback.anchor),
        );
      case 'anchor-hint':
        return i18n.messages.prompt.feedbackAnchorHint(
          formatAnchorNudge(feedback.anchor),
        );
    }
  });
</script>

<section
  class="prompt-card"
  data-tone={feedbackTone}
  aria-label={i18n.messages.prompt.sectionLabel}
>
  <div
    class="question-row"
    aria-live="polite"
    aria-atomic="true"
    aria-describedby={feedbackTone === 'hint' ? feedbackId : undefined}
    tabindex="-1"
    data-focus-target
    {@attach focusOnMount && focusQuestion}
  >
    <p class="question">
      {#each questionParts as part, index (index)}
        {index > 0 ? ' ' : ''}{#if part.kind === 'note'}<strong
            class="target-pill"
          >
            {part.value}
          </strong>{:else if part.kind === 'emphasis'}<span class="emphasis">
            {part.value}
          </span>{:else}{part.value}{/if}
      {/each}
    </p>
  </div>

  <div class="meta-row">
    <div class="feedback-group">
      <p
        id={feedbackId}
        class="feedback"
        aria-live={revealed || feedbackTone === 'hint' ? 'off' : 'polite'}
        aria-atomic="true"
        data-tone={feedbackTone}
      >
        {#if feedbackText}
          {feedbackText}
          {#if speedCue}
            <span class="latency-cue" data-pace={speedCue.pace}>
              · {i18n.messages.prompt.speedSeconds(speedCue.responseMs)}
              {#if speedCue.pace === 'instant'}
                <span class="instant-badge">
                  {i18n.messages.prompt.speedInstant}
                </span>
              {/if}
            </span>
          {/if}
        {:else if prompt.mode === 'find-fret'}
          {i18n.messages.prompt.findHint}
        {:else}
          {i18n.messages.prompt.nameHint}
        {/if}
      </p>
      {#if showAnchorNudge && onShowAnchor && !solved && !revealed}
        <button type="button" class="anchor-nudge-btn" onclick={onShowAnchor}>
          {i18n.messages.prompt.showAnchor}
        </button>
      {/if}
    </div>

    <div class="stats" aria-label={i18n.messages.prompt.scoreLabel}>
      <span class="stat-pill">
        {i18n.messages.prompt.scoreRatio(
          stats.firstTryCorrect,
          stats.completed,
        )}
      </span>
      {#if stats.streak >= 2}
        <span class="stat-pill stat-streak">
          {i18n.messages.prompt.streak(stats.streak)}
        </span>
      {/if}
    </div>
  </div>

  <div class="prompt-actions">
    {#if prompt.mode === 'name-note' && onPlayPrompt}
      <button
        type="button"
        class="action-btn play-btn"
        aria-label={i18n.messages.prompt.playTargetLabel}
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
    {#if revealed}
      <button
        type="button"
        class="action-btn next-btn"
        aria-describedby={feedbackId}
        {@attach focusNext}
        onclick={onSkip}
      >
        {i18n.messages.prompt.next}
      </button>
    {:else if onReveal}
      <div class="action-stack">
        <button
          type="button"
          class="action-btn stack-btn reveal-btn"
          aria-label={i18n.messages.prompt.revealLabel}
          disabled={solved}
          onclick={onReveal}
        >
          {i18n.messages.prompt.reveal}
        </button>
        <button type="button" class="action-btn stack-btn" onclick={onSkip}>
          {i18n.messages.prompt.skip}
        </button>
      </div>
    {:else}
      <button type="button" class="action-btn" onclick={onSkip}>
        {i18n.messages.prompt.skip}
      </button>
    {/if}
  </div>
</section>

<style>
  .prompt-card {
    min-height: 3.9rem;
    padding: 0.42rem var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--space-2);
    row-gap: 0.25rem;
    transition: border-color 160ms ease;

    &[data-tone='correct'] {
      border-color: oklch(from var(--color-success) l c h / 55%);
    }

    &[data-tone='wrong'] {
      border-color: oklch(from var(--color-danger) l c h / 55%);
    }

    &[data-tone='hint'] {
      border-color: oklch(from var(--color-accent) l c h / 45%);
    }

    &[data-tone='revealed'] {
      border-color: oklch(from var(--color-accent) l c h / 55%);
    }

    &:is(
      [data-tone='correct'],
      [data-tone='wrong'],
      [data-tone='hint'],
      [data-tone='revealed']
    ) {
      & .prompt-actions {
        grid-row: 1;
      }

      & .action-stack {
        flex-direction: row;
      }

      & .meta-row {
        grid-column: 1 / -1;
        align-items: flex-start;
      }
    }
  }

  .question-row {
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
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
    grid-column: 1;
    grid-row: 2;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .feedback-group {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.22rem 0.45rem;
  }

  .feedback {
    min-width: 0;
    font-size: 0.76rem;
    line-height: 1.2;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    &[data-tone='correct'] {
      color: var(--color-success);
      font-weight: 600;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
    }

    &[data-tone='wrong'] {
      color: var(--color-danger);
      font-weight: 600;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
    }

    &[data-tone='hint'] {
      color: var(--color-accent-strong);
      font-weight: 600;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
    }

    &[data-tone='revealed'] {
      color: var(--color-accent-strong);
      font-weight: 600;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
    }
  }

  .latency-cue {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--color-text-muted);

    &[data-pace='instant'] {
      color: var(--color-success);
    }
  }

  .instant-badge {
    display: inline-block;
    margin-inline-start: 0.25rem;
    padding: 0.04rem 0.36rem;
    border-radius: var(--radius-pill);
    background: var(--color-success-soft);
    border: 1px solid oklch(from var(--color-success) l c h / 42%);
    color: var(--color-success);
    font-family: var(--font-sans);
    font-size: 0.64rem;
    font-weight: 600;
    vertical-align: baseline;
  }

  .anchor-nudge-btn {
    min-block-size: 1.5rem;
    padding: 0.16rem 0.48rem;
    border-radius: var(--radius-sm);
    border: 1px solid oklch(from var(--color-accent) l c h / 55%);
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.1;
    cursor: pointer;
    touch-action: manipulation;
    white-space: nowrap;

    &:hover {
      background: oklch(from var(--color-accent) l c h / 26%);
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
    grid-column: 2;
    grid-row: 1 / span 2;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .action-stack {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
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

  .stack-btn {
    min-block-size: 1.5rem;
    padding: 0.22rem 0.52rem;
    font-size: 0.7rem;
  }

  .reveal-btn {
    color: var(--color-text);
  }

  .next-btn {
    min-block-size: 1.9rem;
    border-color: oklch(from var(--color-accent) l c h / 50%);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 700;

    &:hover:not(:disabled) {
      background: var(--color-accent-strong);
      color: var(--color-accent-ink);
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

  @media (forced-colors: active) {
    .instant-badge {
      border: 1px solid Highlight;
    }

    .anchor-nudge-btn {
      border: 1px solid Highlight;
      color: ButtonText;
      background: ButtonFace;
    }

    .next-btn {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }

    .action-btn:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
  }
</style>
