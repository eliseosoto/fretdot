<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { getChapterCopy } from '$lib/i18n';
  import {
    formatPitchClassBoth,
    getNoteAt,
    type FretPosition,
    type NotationSystem,
  } from '$lib/music';
  import type { SessionSummary, SummaryPrimaryAction } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    summary: SessionSummary;
    chapterTitle: string | null;
    primaryAction: SummaryPrimaryAction;
    notation: NotationSystem;
    selectedPosition: FretPosition | null;
    onSelectPosition: (position: FretPosition) => void;
    onPrimaryAction: () => void;
    onBackToLearn: () => void;
  }

  let {
    summary,
    chapterTitle,
    primaryAction,
    notation,
    selectedPosition,
    onSelectPosition,
    onPrimaryAction,
    onBackToLearn,
  }: Props = $props();

  const heading = $derived.by(() => {
    if (summary.kind === 'test-out') {
      return summary.testOutPassed
        ? i18n.messages.learn.summaryTestOutPassedTitle
        : i18n.messages.learn.summaryTestOutFailedTitle;
    }
    if (summary.kind === 'tune-up') {
      return i18n.messages.learn.tuneUpSummaryTitle;
    }
    if (summary.kind === 'weak-spots') {
      return i18n.messages.learn.summaryWeakSpotsTitle;
    }
    return i18n.messages.learn.summaryCompleteTitle;
  });

  const focusOnMount: Attachment<HTMLElement> = (el) => {
    el.focus();
  };

  const primaryLabel = $derived.by<string | null>(() => {
    switch (primaryAction.kind) {
      case 'next-chapter':
        return i18n.messages.learn.summaryNextChapter(
          getChapterCopy(i18n.messages, primaryAction.chapter.id).title,
        );
      case 'retry-test-out':
        return i18n.messages.learn.summaryRetryTestOut;
      case 'tune-up':
        return i18n.messages.learn.tuneUpAgain;
      case 'practice-chapter':
      case 'weak-spots':
        return i18n.messages.learn.summaryPracticeAgain;
      case 'none':
        return null;
    }
  });

  const visibleLevelUps = $derived(summary.leveledUp.slice(0, 6));
  const speedDeltaMs = $derived(
    summary.medianSpeedDeltaMs != null &&
      Math.abs(summary.medianSpeedDeltaMs) >= 50
      ? summary.medianSpeedDeltaMs
      : null,
  );
  const unlockedMilestones = $derived(summary.unlockedMilestoneIds ?? []);
  const chapterProgress = $derived(summary.chapterProgress ?? null);
  const showUnlockGoal = $derived(
    chapterProgress !== null &&
      summary.kind !== 'test-out' &&
      chapterProgress.nextChapterId !== null &&
      !chapterProgress.beforeNextChapterUnlocked,
  );
  const chapterProgressHeading = $derived.by<string>(() => {
    if (!chapterProgress) {
      return i18n.messages.learn.summaryChapterProgressTitle;
    }
    if (chapterTitle === null) {
      return `${i18n.messages.learn.summaryChapterProgressTitle} · ${getChapterCopy(i18n.messages, chapterProgress.chapterId).title}`;
    }
    return i18n.messages.learn.summaryChapterProgressTitle;
  });
  const chapterProgressRatioText = $derived.by<string | null>(() => {
    if (!chapterProgress) {
      return null;
    }
    if (chapterProgress.familiarCount > chapterProgress.beforeFamiliarCount) {
      return i18n.messages.learn.summaryChapterFamiliarDelta(
        chapterProgress.beforeFamiliarCount,
        chapterProgress.familiarCount,
        chapterProgress.totalPositions,
      );
    }
    return i18n.messages.learn.summaryChapterFamiliarRatio(
      chapterProgress.familiarCount,
      chapterProgress.totalPositions,
    );
  });
  const chapterProgressCaption = $derived.by<string | null>(() => {
    if (!chapterProgress) {
      return null;
    }
    const parts: string[] = [];
    if (
      chapterProgress.familiarCount === 0 &&
      chapterProgress.beforeFamiliarCount === 0 &&
      chapterProgress.learningCount > 0
    ) {
      parts.push(
        i18n.messages.learn.chapterStartedCount(chapterProgress.learningCount),
      );
    } else if (chapterProgress.learningCount > 0) {
      parts.push(
        i18n.messages.learn.chapterLearningCount(chapterProgress.learningCount),
      );
    }
    if (showUnlockGoal && chapterProgress.nextChapterId !== null) {
      const remaining = Math.max(
        0,
        chapterProgress.unlockTarget - chapterProgress.familiarCount,
      );
      if (chapterProgress.nextChapterUnlocked || remaining === 0) {
        parts.push(i18n.messages.learn.summaryChapterGoalReached);
      } else {
        const nextTitle = getChapterCopy(
          i18n.messages,
          chapterProgress.nextChapterId,
        ).title;
        parts.push(
          i18n.messages.learn.summaryChapterUnlockGoal(remaining, nextTitle),
        );
      }
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  });

  function ratioPercent(count: number, total: number): string {
    if (total <= 0) {
      return '0%';
    }
    return `${Math.max(0, Math.min(100, (count / total) * 100))}%`;
  }

  function isSelected(pos: FretPosition): boolean {
    return (
      selectedPosition !== null &&
      selectedPosition.stringNumber === pos.stringNumber &&
      selectedPosition.fret === pos.fret
    );
  }

  function formatPosNote(pos: FretPosition): string {
    const note = getNoteAt(pos.stringNumber, pos.fret);
    return formatPitchClassBoth(note.pitchClass, notation);
  }
</script>

<section
  class="summary-card"
  aria-label={i18n.messages.learn.summarySectionLabel}
>
  <div class="summary-head">
    <div class="head-titles">
      <h2 tabindex="-1" data-focus-target {@attach focusOnMount}>
        {heading}
      </h2>
      {#if chapterTitle}
        <p class="chapter-sub">{chapterTitle}</p>
      {/if}
    </div>
    {#if summary.kind === 'test-out'}
      <span class="result-badge" data-passed={summary.testOutPassed === true}>
        {summary.testOutPassed
          ? i18n.messages.learn.summaryTestOutPassedBadge
          : i18n.messages.learn.summaryTestOutFailedBadge}
      </span>
    {/if}
  </div>

  <div class="stats-grid">
    <div class="stat">
      <span class="stat-value">
        {i18n.messages.learn.promptProgress(
          summary.firstTryCorrect,
          summary.totalPrompts,
        )}
      </span>
      <span class="stat-label">{i18n.messages.learn.summaryScoreLabel}</span>
    </div>
    <div class="stat">
      <span class="stat-value">
        {i18n.messages.learn.percent(summary.accuracy)}
      </span>
      <span class="stat-label">{i18n.messages.learn.accuracyLabel}</span>
    </div>
    <div class="stat">
      <span class="stat-value">
        {summary.medianResponseMs !== null
          ? i18n.messages.learn.seconds(summary.medianResponseMs)
          : i18n.messages.learn.noDataDash}
      </span>
      <span class="stat-label">{i18n.messages.learn.speedLabel}</span>
      {#if speedDeltaMs !== null}
        <span class="speed-delta" data-faster={speedDeltaMs < 0}>
          {speedDeltaMs < 0
            ? i18n.messages.learn.summarySpeedFaster(-speedDeltaMs)
            : i18n.messages.learn.summarySpeedSlower(speedDeltaMs)}
        </span>
      {/if}
    </div>
  </div>

  {#if summary.unlockedChapterIds.length > 0}
    <div class="unlocked-banner">
      <h3 class="group-title">{i18n.messages.learn.summaryUnlockedTitle}</h3>
      <p class="unlocked-names">
        {summary.unlockedChapterIds
          .map((id) => getChapterCopy(i18n.messages, id).title)
          .join(' · ')}
      </p>
    </div>
  {/if}

  {#if unlockedMilestones.length > 0}
    <div class="milestone-banner">
      <h3 class="group-title">{i18n.messages.learn.summaryMilestonesTitle}</h3>
      <p class="milestone-names">
        {unlockedMilestones
          .map((id) => i18n.messages.learn.milestones[id].title)
          .join(' · ')}
      </p>
    </div>
  {/if}

  {#if chapterProgress}
    <div class="chapter-progress-box">
      <div class="chapter-progress-head">
        <h3 class="group-title">
          {chapterProgressHeading}
        </h3>
        {#if chapterProgressRatioText}
          <span class="chapter-progress-ratio">{chapterProgressRatioText}</span>
        {/if}
      </div>
      <div class="summary-meter-track" aria-hidden="true">
        {#if chapterProgress.learningCount > 0}
          <span
            class="meter-fill meter-learning"
            style:width={ratioPercent(
              chapterProgress.familiarCount + chapterProgress.learningCount,
              chapterProgress.totalPositions,
            )}
          ></span>
        {/if}
        {#if chapterProgress.familiarCount > 0}
          <span
            class="meter-fill meter-familiar"
            style:width={ratioPercent(
              chapterProgress.familiarCount,
              chapterProgress.totalPositions,
            )}
          ></span>
        {/if}
        {#if chapterProgress.fluentCount > 0}
          <span
            class="meter-fill meter-fluent"
            style:width={ratioPercent(
              chapterProgress.fluentCount,
              chapterProgress.totalPositions,
            )}
          ></span>
        {/if}
        {#if chapterProgress.masteredCount > 0}
          <span
            class="meter-fill meter-mastered"
            style:width={ratioPercent(
              chapterProgress.masteredCount,
              chapterProgress.totalPositions,
            )}
          ></span>
        {/if}
        {#if showUnlockGoal}
          <span class="meter-tick"></span>
        {/if}
      </div>
      {#if chapterProgressCaption}
        <p class="chapter-progress-caption">{chapterProgressCaption}</p>
      {/if}
    </div>
  {/if}

  {#if visibleLevelUps.length > 0}
    <div class="summary-group">
      <h3 class="group-title">{i18n.messages.learn.summaryLevelUpsTitle}</h3>
      <p class="diff-hint">{i18n.messages.learn.summaryNeckDiffHint}</p>
      <ul class="levelup-list">
        {#each visibleLevelUps as item (`${item.mode}:${item.position.stringNumber}:${item.position.fret}`)}
          <li>
            <button
              type="button"
              class="levelup-row"
              aria-label={i18n.messages.learn.summaryLevelUpRowLabel(
                formatPosNote(item.position),
                i18n.messages.readout.positionDetail(
                  item.position.stringNumber,
                  item.position.fret,
                ),
                i18n.messages.modes.labels[item.mode],
                i18n.messages.learn.tierLabels[item.fromTier],
                i18n.messages.learn.tierLabels[item.toTier],
              )}
              aria-pressed={isSelected(item.position)}
              onclick={() => onSelectPosition(item.position)}
            >
              <span class="levelup-note">{formatPosNote(item.position)}</span>
              <span class="levelup-meta">
                {i18n.messages.readout.positionDetail(
                  item.position.stringNumber,
                  item.position.fret,
                )} · {i18n.messages.modes.labels[item.mode]}
              </span>
              <span class="levelup-tiers">
                {i18n.messages.learn.tierLabels[item.fromTier]} → {i18n.messages
                  .learn.tierLabels[item.toTier]}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if summary.weakestPositions.length > 0}
    <div class="summary-group">
      <h3 class="group-title">{i18n.messages.learn.summaryWeakestTitle}</h3>
      <div class="weak-chips">
        {#each summary.weakestPositions as pos (`${pos.stringNumber}:${pos.fret}`)}
          <button
            type="button"
            class="weak-chip"
            aria-label={`${formatPosNote(pos)}, ${i18n.messages.readout.positionDetail(pos.stringNumber, pos.fret)}`}
            aria-pressed={isSelected(pos)}
            onclick={() => onSelectPosition(pos)}
          >
            <span class="chip-note">{formatPosNote(pos)}</span>
            <span class="chip-pos">
              {pos.stringNumber}:{pos.fret}
            </span>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <div class="action-row">
    <button type="button" class="secondary-btn" onclick={onBackToLearn}>
      {i18n.messages.learn.summaryBackToLearn}
    </button>
    {#if primaryLabel}
      <button type="button" class="primary-btn" onclick={onPrimaryAction}>
        {primaryLabel}
      </button>
    {/if}
  </div>
</section>

<style>
  .summary-card {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.88rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
  }

  .summary-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .head-titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  h2 {
    font-size: 1rem;
    font-weight: 700;
    color: var(--color-text);
    line-height: 1.2;
  }

  .chapter-sub {
    font-size: 0.76rem;
    color: var(--color-text-muted);
  }

  .result-badge {
    flex-shrink: 0;
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.18rem 0.5rem;
    border-radius: var(--radius-pill);
    border: 1px solid oklch(from var(--color-danger) l c h / 45%);
    background: var(--color-danger-soft);
    color: var(--color-danger-strong);

    &[data-passed='true'] {
      border-color: oklch(from var(--color-success) l c h / 45%);
      background: var(--color-success-soft);
      color: var(--color-success);
    }
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4rem;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    padding: 0.46rem 0.52rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
  }

  .stat-value {
    font-family: var(--font-mono);
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--color-text);
    line-height: 1.2;
  }

  .stat-label {
    font-size: 0.66rem;
    color: var(--color-text-subtle);
  }

  .speed-delta {
    font-family: var(--font-mono);
    font-size: 0.6rem;
    font-weight: 600;
    color: var(--color-text-muted);
    line-height: 1.15;

    &[data-faster='true'] {
      color: var(--color-success);
    }
  }

  .unlocked-banner {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    padding: 0.52rem 0.68rem;
    border-radius: var(--radius-sm);
    background: var(--color-success-soft);
    border: 1px solid oklch(from var(--color-success) l c h / 40%);
  }

  .unlocked-names {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-success);
  }

  .milestone-banner {
    display: flex;
    flex-direction: column;
    gap: 0.16rem;
    padding: 0.52rem 0.68rem;
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
  }

  .milestone-names {
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-accent-strong);
  }

  .summary-group {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
  }

  .group-title {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
  }

  .diff-hint {
    font-size: 0.68rem;
    color: var(--color-text-subtle);
    line-height: 1.25;
  }

  .levelup-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .levelup-row {
    width: 100%;
    text-align: start;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.2rem 0.5rem;
    padding: 0.34rem 0.52rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
    font-size: 0.72rem;
    color: var(--color-text);
    cursor: pointer;
    touch-action: manipulation;

    &[aria-pressed='true'] {
      border-color: var(--color-success);
      background: var(--color-success-soft);
    }

    &:hover:not([aria-pressed='true']) {
      border-color: var(--color-text-muted);
    }
  }

  .levelup-note {
    font-weight: 700;
    color: var(--color-text);
  }

  .levelup-meta {
    color: var(--color-text-subtle);
    flex: 1;
    min-width: 0;
  }

  .levelup-row[aria-pressed='true'] .levelup-meta {
    color: var(--color-text-muted);
  }

  .levelup-tiers {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-tier-mastered);
  }

  .weak-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .weak-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.32rem 0.56rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-text);
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;

    &[aria-pressed='true'] {
      border-color: var(--color-accent);
      background: var(--color-accent-soft);
      color: var(--color-accent-strong);
    }

    &:hover:not([aria-pressed='true']) {
      border-color: var(--color-text-muted);
    }
  }

  .chip-pos {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--color-text-muted);
  }

  .action-row {
    display: flex;
    align-items: stretch;
    gap: 0.45rem;
    padding-top: 0.1rem;
  }

  .secondary-btn,
  .primary-btn {
    border-radius: var(--radius-sm);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.1;
    padding: 0.52rem 0.82rem;
    cursor: pointer;
    touch-action: manipulation;
  }

  .secondary-btn {
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);

    &:hover {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }
  }

  .primary-btn {
    flex: 1;
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    text-wrap: balance;

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  .chapter-progress-box {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    padding: 0.52rem 0.68rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
  }

  .chapter-progress-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
  }

  .chapter-progress-ratio {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .summary-meter-track {
    position: relative;
    height: 0.36rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    overflow: hidden;
  }

  .meter-fill {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    border-radius: var(--radius-pill);
  }

  .meter-learning {
    background: var(--color-tier-learning);
  }

  .meter-familiar {
    background: var(--color-tier-familiar);
  }

  .meter-fluent {
    background: var(--color-tier-fluent);
  }

  .meter-mastered {
    background: var(--color-tier-mastered);
  }

  .meter-tick {
    position: absolute;
    inset-inline-start: 80%;
    margin-inline-start: -1px;
    inset-block: 0;
    width: 2px;
    background: var(--color-text);
    box-shadow: 0 0 0 1px var(--color-bg);
    opacity: 0.9;
    pointer-events: none;
  }

  .chapter-progress-caption {
    font-size: 0.68rem;
    color: var(--color-text-muted);
    line-height: 1.25;
  }

  @media (forced-colors: active) {
    .levelup-row[aria-pressed='true'],
    .weak-chip[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    .levelup-row[aria-pressed='true'] .levelup-note,
    .levelup-row[aria-pressed='true'] .levelup-meta,
    .levelup-row[aria-pressed='true'] .levelup-tiers,
    .weak-chip[aria-pressed='true'] .chip-pos {
      color: HighlightText;
    }

    .milestone-banner,
    .unlocked-banner {
      border: 1.5px solid Highlight;
    }

    .summary-meter-track {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .meter-learning {
      background: GrayText;
    }

    .meter-familiar,
    .meter-fluent,
    .meter-mastered {
      background: Highlight;
    }

    .meter-tick {
      width: 4px;
      margin-inline-start: -2px;
      background: CanvasText;
      border-inline: 1px solid Canvas;
      box-shadow: none;
      opacity: 1;
    }

    .primary-btn {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }
  }
</style>
