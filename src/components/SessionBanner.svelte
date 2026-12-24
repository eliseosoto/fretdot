<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import {
    STANDARD_TUNING,
    formatPitchClass,
    type GuitarStringNumber,
    type NotationSystem,
  } from '$lib/music';
  import type { GuidedSessionState } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    session: GuidedSessionState;
    chapterTitle: string | null;
    notation: NotationSystem;
    muted: boolean;
    onToggleMute: () => void;
    onExit: () => void;
    onContinueBlock: () => void;
  }

  let {
    session,
    chapterTitle,
    notation,
    muted,
    onToggleMute,
    onExit,
    onContinueBlock,
  }: Props = $props();

  const focusOnMount: Attachment<HTMLElement> = (el) => {
    el.focus();
  };

  const activeBlock = $derived(session.blocks[session.currentBlockIndex]);
  const currentMode = $derived(
    session.order === 'interleaved'
      ? (session.currentPrompt?.mode ?? activeBlock?.mode)
      : activeBlock?.mode,
  );
  const modeLabel = $derived(
    currentMode ? i18n.messages.modes.labels[currentMode] : '',
  );
  const title = $derived.by(() => {
    if (session.kind === 'test-out') {
      return i18n.messages.learn.testOutSessionTitle(chapterTitle ?? '');
    }
    if (session.kind === 'tune-up') {
      return i18n.messages.learn.tuneUpSessionTitle;
    }
    if (session.kind === 'chapter') {
      return chapterTitle ?? '';
    }
    return i18n.messages.learn.weakSpotsSessionTitle;
  });
  const progressRatio = $derived(
    session.totalTargetPrompts > 0
      ? Math.min(
          100,
          (session.completedPrompts / session.totalTargetPrompts) * 100,
        )
      : 0,
  );
  const remainingCount = $derived(
    Math.max(0, session.totalTargetPrompts - session.completedPrompts),
  );
  const showSweepStrip = $derived(
    session.drillKind === 'one-note-sweep' &&
      session.currentPrompt?.mode === 'find-fret' &&
      !session.blockTransitionPending &&
      session.activeSweepEntry != null &&
      !session.currentPromptIsReask,
  );
  const sweepTargetLabel = $derived(
    session.currentPrompt
      ? formatPitchClass(
          session.currentPrompt.note.pitchClass,
          notation,
          session.currentPrompt.accidental,
        )
      : '',
  );
  const sweepDirectionLabel = $derived(
    i18n.messages.learn.sweepDirectionLabels[
      session.sweepDirection ?? 'ascending'
    ],
  );
  const sweepStripText = $derived.by(() => {
    if (session.sweepPattern === 'anti-pattern') {
      return i18n.messages.learn.sweepAntiPatternLabel(sweepDirectionLabel);
    }
    if (session.sweepPattern === 'circle-of-fourths') {
      return i18n.messages.learn.sweepFourthsLabel(
        sweepTargetLabel,
        sweepDirectionLabel,
      );
    }
    return i18n.messages.learn.sweepLabel(
      sweepTargetLabel,
      sweepDirectionLabel,
    );
  });

  function sweepStringState(
    stringNumber: GuitarStringNumber,
  ): 'active' | 'done' | 'pending' {
    const prompt = session.currentPrompt;
    if (!prompt) {
      return 'pending';
    }
    if (prompt.position.stringNumber === stringNumber) {
      return 'active';
    }
    const activeEntry = session.activeSweepEntry;
    if (!activeEntry) {
      return 'pending';
    }
    const stillQueuedInRound = session.sweepQueue.some(
      (entry) =>
        entry.roundIndex === activeEntry.roundIndex &&
        entry.position.stringNumber === stringNumber,
    );
    return stillQueuedInRound ? 'pending' : 'done';
  }

  const sweepStringOrder = $derived<readonly GuitarStringNumber[]>(
    session.activeSweepEntry?.stringOrder ??
      STANDARD_TUNING.map((spec) => spec.stringNumber),
  );
  const sweepStates = $derived(
    sweepStringOrder.map((stringNumber) => ({
      stringNumber,
      state: sweepStringState(stringNumber),
    })),
  );
  const sweepDoneCount = $derived(
    sweepStates.filter((item) => item.state === 'done').length,
  );
</script>

<section
  class="session-banner"
  aria-label={i18n.messages.learn.sessionSectionLabel}
>
  <div class="banner-top">
    <div class="banner-meta">
      <h2
        class="banner-title"
        tabindex="-1"
        data-focus-target
        {@attach focusOnMount}
      >
        {title}
      </h2>
      <p class="banner-sub">
        <span>
          {#if session.order === 'interleaved'}
            {i18n.messages.learn.interleavedLabel(modeLabel)}
          {:else if session.blocks.length > 1}
            {i18n.messages.learn.blockLabel(
              session.currentBlockIndex + 1,
              session.blocks.length,
              modeLabel,
            )}
          {:else}
            {modeLabel}
          {/if}
        </span>
        {#if session.kind === 'test-out'}
          <span class="threshold-hint">
            · {i18n.messages.learn.testOutThresholdHint}
          </span>
        {/if}
      </p>
    </div>

    <div class="banner-actions">
      <span class="progress-pill">
        <span aria-hidden="true">
          {i18n.messages.learn.promptProgress(
            session.completedPrompts,
            session.totalTargetPrompts,
          )}
        </span>
        <span class="sr-only">
          {i18n.messages.learn.promptProgressLabel(
            session.completedPrompts,
            session.totalTargetPrompts,
          )}
        </span>
      </span>
      <button
        type="button"
        class="mute-btn"
        aria-label={muted
          ? i18n.messages.audio.unmuteSound
          : i18n.messages.audio.muteSound}
        aria-pressed={muted}
        onclick={onToggleMute}
      >
        {#if muted}
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        {:else}
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          </svg>
        {/if}
      </button>
      <button
        type="button"
        class="exit-btn"
        aria-label={i18n.messages.learn.sessionExitLabel}
        onclick={onExit}
      >
        {i18n.messages.learn.sessionExit}
      </button>
    </div>
  </div>

  <div class="progress-track" aria-hidden="true">
    <span class="progress-fill" style:width={`${progressRatio}%`}></span>
  </div>

  {#if showSweepStrip}
    <div class="sweep-strip">
      <span class="sweep-label">
        {sweepStripText}
        <span class="sr-only">
          · {i18n.messages.learn.sweepProgressLabel(
            sweepDoneCount,
            sweepStates.length,
          )}
        </span>
      </span>
      <ol class="sweep-dots" aria-hidden="true">
        {#each sweepStates as item (item.stringNumber)}
          <li class="sweep-dot" data-state={item.state}>
            {item.stringNumber}
          </li>
        {/each}
      </ol>
    </div>
  {/if}

  {#if session.blockTransitionPending}
    <div class="transition-card">
      <div class="transition-copy" id="block-transition-copy">
        <p class="transition-title">
          {i18n.messages.learn.blockTransitionTitle(session.currentBlockIndex)}
        </p>
        <p class="transition-sub">
          {i18n.messages.learn.blockTransitionNext(modeLabel)} · {i18n.messages.learn.blockTransitionCount(
            remainingCount,
          )}
        </p>
      </div>
      <button
        {@attach focusOnMount}
        type="button"
        class="continue-btn"
        aria-describedby="block-transition-copy"
        onclick={onContinueBlock}
      >
        {i18n.messages.learn.blockTransitionContinue}
      </button>
    </div>
  {/if}
</section>

<style>
  .session-banner {
    display: flex;
    flex-direction: column;
    gap: 0.36rem;
    padding: 0.48rem 0.65rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .banner-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    min-width: 0;
  }

  .banner-meta {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
  }

  .banner-title {
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--color-text);
    line-height: 1.2;
    text-wrap: balance;
  }

  .banner-sub {
    font-size: 0.68rem;
    color: var(--color-text-muted);
    line-height: 1.25;
  }

  .threshold-hint {
    color: var(--color-accent-strong);
  }

  .banner-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .progress-pill {
    font-family: var(--font-mono);
    font-size: 0.66rem;
    font-weight: 600;
    color: var(--color-text);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
    border-radius: var(--radius-pill);
    padding: 0.16rem 0.42rem;
    line-height: 1.2;
  }

  .mute-btn {
    width: 1.65rem;
    height: 1.65rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-bg);
    color: var(--color-text-muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: manipulation;

    &[aria-pressed='true'] {
      color: var(--color-danger-strong);
      border-color: oklch(from var(--color-danger) l c h / 40%);
      background: var(--color-danger-soft);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
      border-color: var(--color-border);
    }
  }

  .exit-btn {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1;
    min-block-size: 1.65rem;
    padding: 0.34rem 0.56rem;
    cursor: pointer;
    touch-action: manipulation;

    &:hover {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }
  }

  .progress-track {
    height: 0.24rem;
    border-radius: var(--radius-pill);
    background: var(--color-bg);
    overflow: hidden;
  }

  .progress-fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--color-accent);
    transition: width 180ms ease;
  }

  .sweep-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.45rem;
    padding-top: 0.08rem;
  }

  .sweep-label {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-accent-strong);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sweep-dots {
    list-style: none;
    margin: 0;
    padding: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    flex-shrink: 0;
  }

  .sweep-dot {
    width: 1.12rem;
    height: 1.12rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-family: var(--font-mono);
    font-size: 0.6rem;
    font-weight: 600;
    border: 1px solid var(--color-border-subtle);
    background: var(--color-bg);
    color: var(--color-text-subtle);

    &[data-state='active'] {
      border-color: var(--color-accent);
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }

    &[data-state='done'] {
      border-color: oklch(from var(--color-tier-mastered) l c h / 50%);
      background: var(--color-tier-mastered-soft);
      color: var(--color-tier-mastered);
    }
  }

  .transition-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.52rem 0.62rem;
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
  }

  .transition-copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .transition-title {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--color-text);
  }

  .transition-sub {
    font-size: 0.7rem;
    color: var(--color-accent-strong);
  }

  .continue-btn {
    flex-shrink: 0;
    border: 1px solid oklch(from var(--color-accent) l c h / 50%);
    border-radius: var(--radius-sm);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-size: 0.74rem;
    font-weight: 700;
    line-height: 1;
    padding: 0.44rem 0.74rem;
    cursor: pointer;
    touch-action: manipulation;

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  @media (forced-colors: active) {
    .mute-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    .progress-track {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .progress-fill {
      background: Highlight;
    }

    .sweep-dot[data-state='active'] {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    .sweep-dot[data-state='done'] {
      border: 2px solid Highlight;
      color: CanvasText;
    }

    .transition-card {
      border: 2px solid Highlight;
    }

    .continue-btn {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }
  }
</style>
