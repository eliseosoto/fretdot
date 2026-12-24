<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { getChapterCopy } from '$lib/i18n';
  import {
    getChapterUnlockTarget,
    type ChapterDefinition,
    type ChapterProgressSummary,
    type CraftMilestoneProgress,
    type NeckMasterySummary,
    type RollingRhythmSummary,
    type SessionFocus,
    type SessionOrderPreference,
    type TuneUpPlan,
  } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    neckSummary: NeckMasterySummary;
    chapters: readonly ChapterProgressSummary[];
    weakSpotCount: number;
    selectedChapterId: string | null;
    sessionFocus: SessionFocus;
    sessionOrder?: SessionOrderPreference;
    tuneUpPlan?: TuneUpPlan | null;
    rollingRhythm?: RollingRhythmSummary | null;
    craftMilestones?: readonly CraftMilestoneProgress[];
    onStartTuneUp?: () => void;
    onChangeSessionFocus: (focus: SessionFocus) => void;
    onChangeSessionOrder?: (order: SessionOrderPreference) => void;
    onSelectChapterMap: (chapterId: string | null) => void;
    onOpenLesson: (chapter: ChapterDefinition) => void;
    onTestOutChapter: (chapter: ChapterDefinition) => void;
    onPracticeChapter: (chapter: ChapterDefinition) => void;
    onDrillWeakSpots: () => void;
    /** Focus the top hub heading on mount (when returning to the hub). */
    focusHeadingOnMount?: boolean;
    onHeadingFocused?: () => void;
  }

  let {
    neckSummary,
    chapters,
    weakSpotCount,
    selectedChapterId,
    sessionFocus,
    sessionOrder = 'auto',
    tuneUpPlan = null,
    rollingRhythm = null,
    craftMilestones = [],
    onStartTuneUp,
    onChangeSessionFocus,
    onChangeSessionOrder,
    onSelectChapterMap,
    onOpenLesson,
    onTestOutChapter,
    onPracticeChapter,
    onDrillWeakSpots,
    focusHeadingOnMount = false,
    onHeadingFocused,
  }: Props = $props();

  const focusHeading: Attachment<HTMLElement> = (el) => {
    el.focus();
    onHeadingFocused?.();
  };

  const FOCUS_IDS: readonly SessionFocus[] = ['both', 'find-fret', 'name-note'];
  const ORDER_IDS: readonly SessionOrderPreference[] = [
    'auto',
    'blocked',
    'interleaved',
  ];

  function chapterCopy(chapterId: string) {
    return getChapterCopy(i18n.messages, chapterId);
  }

  function ratioPercent(count: number, total: number): string {
    if (total <= 0) {
      return '0%';
    }
    return `${Math.max(0, Math.min(100, (count / total) * 100))}%`;
  }

  function hasLockedDependentChapter(chapterId: string): boolean {
    return chapters.some(
      (entry) =>
        !entry.unlocked && entry.chapter.prerequisites.includes(chapterId),
    );
  }

  const chapterCards = $derived(
    chapters.map((item) => {
      const showUnlockTick =
        item.unlocked &&
        item.status === 'available' &&
        hasLockedDependentChapter(item.chapter.id);
      let progressHint: string | null = null;
      if (
        item.unlocked &&
        item.status === 'available' &&
        (item.learningCount > 0 || item.familiarCount > 0)
      ) {
        const parts: string[] = [];
        if (item.familiarCount === 0 && item.learningCount > 0) {
          parts.push(
            i18n.messages.learn.chapterStartedCount(item.learningCount),
          );
        } else if (item.learningCount > 0) {
          parts.push(
            i18n.messages.learn.chapterLearningCount(item.learningCount),
          );
        }
        if (showUnlockTick) {
          const remaining = Math.max(
            0,
            getChapterUnlockTarget(item.totalPositions) - item.familiarCount,
          );
          if (remaining > 0) {
            parts.push(i18n.messages.learn.chapterUnlockRemaining(remaining));
          }
        }
        progressHint = parts.length > 0 ? parts.join(' · ') : null;
      }
      return { item, showUnlockTick, progressHint };
    }),
  );

  function handleToggleMap(chapterId: string): void {
    onSelectChapterMap(selectedChapterId === chapterId ? null : chapterId);
  }

  const tuneUpParts = $derived.by<string[]>(() => {
    if (!tuneUpPlan) {
      return [];
    }
    const parts: string[] = [];
    if (tuneUpPlan.dueCount > 0) {
      parts.push(i18n.messages.learn.tuneUpDuePart(tuneUpPlan.dueCount));
    }
    if (tuneUpPlan.sweepCount > 0) {
      parts.push(i18n.messages.learn.tuneUpSweepPart(tuneUpPlan.sweepCount));
    }
    if (tuneUpPlan.chapterCount > 0) {
      if (tuneUpPlan.activeChapter) {
        parts.push(
          i18n.messages.learn.tuneUpChapterPart(
            tuneUpPlan.chapterCount,
            chapterCopy(tuneUpPlan.activeChapter.id).title,
          ),
        );
      } else {
        parts.push(
          i18n.messages.learn.tuneUpMaintenancePart(tuneUpPlan.chapterCount),
        );
      }
    }
    return parts;
  });

  const earnedMilestoneCount = $derived(
    craftMilestones.filter((item) => item.earned).length,
  );
</script>

<div class="learn-hub">
  {#if tuneUpPlan && onStartTuneUp}
    <section class="tuneup-card" aria-label={i18n.messages.learn.tuneUpTitle}>
      <div class="tuneup-top">
        <div class="tuneup-heading">
          <h2
            tabindex="-1"
            data-focus-target
            {@attach focusHeadingOnMount && focusHeading}
          >
            {i18n.messages.learn.tuneUpTitle}
          </h2>
          <span class="duration-badge">
            {i18n.messages.learn.tuneUpDurationBadge}
          </span>
        </div>
        <span class="tuneup-count">
          {i18n.messages.learn.tuneUpPromptsCount(tuneUpPlan.totalPrompts)}
        </span>
      </div>
      {#if tuneUpParts.length > 0}
        <p class="tuneup-summary">{tuneUpParts.join(' · ')}</p>
      {/if}
      <button type="button" class="tuneup-btn" onclick={onStartTuneUp}>
        {i18n.messages.learn.tuneUpStart}
      </button>
    </section>
  {/if}

  <section class="summary-card" aria-label={i18n.messages.learn.summaryTitle}>
    <div class="summary-head">
      <h2
        tabindex="-1"
        data-focus-target
        {@attach focusHeadingOnMount &&
          !(tuneUpPlan && onStartTuneUp) &&
          focusHeading}
      >
        {i18n.messages.learn.summaryTitle}
      </h2>
      <span class="ratio-pill">
        {i18n.messages.learn.practicedRatio(
          neckSummary.practicedCount,
          neckSummary.totalCells,
        )}
      </span>
    </div>

    <div class="tier-bar" aria-hidden="true">
      {#if neckSummary.mastered > 0}
        <span
          class="tier-seg"
          data-tier="mastered"
          style:flex-grow={neckSummary.mastered}
        ></span>
      {/if}
      {#if neckSummary.fluent > 0}
        <span
          class="tier-seg"
          data-tier="fluent"
          style:flex-grow={neckSummary.fluent}
        ></span>
      {/if}
      {#if neckSummary.familiar > 0}
        <span
          class="tier-seg"
          data-tier="familiar"
          style:flex-grow={neckSummary.familiar}
        ></span>
      {/if}
      {#if neckSummary.learning > 0}
        <span
          class="tier-seg"
          data-tier="learning"
          style:flex-grow={neckSummary.learning}
        ></span>
      {/if}
      {#if neckSummary.unseen > 0}
        <span
          class="tier-seg"
          data-tier="unseen"
          style:flex-grow={neckSummary.unseen}
        ></span>
      {/if}
    </div>

    <div class="stats-grid">
      <div class="stat">
        <span class="stat-value">
          {i18n.messages.learn.integer(neckSummary.mastered)}
        </span>
        <span class="stat-label">{i18n.messages.learn.masteredLabel}</span>
      </div>
      <div class="stat">
        <span class="stat-value" data-due={neckSummary.dueCount > 0}>
          {i18n.messages.learn.integer(neckSummary.dueCount)}
        </span>
        <span class="stat-label">{i18n.messages.learn.dueLabel}</span>
      </div>
      <div class="stat">
        <span class="stat-value">
          {neckSummary.overallAccuracy !== null
            ? i18n.messages.learn.percent(neckSummary.overallAccuracy)
            : i18n.messages.learn.noDataDash}
        </span>
        <span class="stat-label">{i18n.messages.learn.accuracyLabel}</span>
      </div>
      <div class="stat">
        <span class="stat-value">
          {neckSummary.medianResponseMs !== null
            ? i18n.messages.learn.seconds(neckSummary.medianResponseMs)
            : i18n.messages.learn.noDataDash}
        </span>
        <span class="stat-label">{i18n.messages.learn.speedLabel}</span>
      </div>
    </div>

    <div class="weak-row">
      <button
        type="button"
        class="weak-btn"
        disabled={weakSpotCount === 0}
        onclick={onDrillWeakSpots}
      >
        {weakSpotCount > 0
          ? i18n.messages.learn.drillWeakSpotsCount(weakSpotCount)
          : i18n.messages.learn.drillWeakSpots}
      </button>
      {#if weakSpotCount === 0}
        <p class="weak-hint">{i18n.messages.learn.noWeakSpotsHint}</p>
      {/if}
    </div>
  </section>

  <section
    class="chapters-section"
    aria-label={i18n.messages.learn.chaptersTitle}
  >
    <div class="chapters-head">
      <h2>{i18n.messages.learn.chaptersTitle}</h2>
      <div class="chapters-controls">
        <div
          class="focus-toggle"
          role="group"
          aria-label={i18n.messages.learn.sessionFocusGroupLabel}
        >
          {#each FOCUS_IDS as focusId (focusId)}
            <button
              type="button"
              class="focus-btn"
              aria-pressed={sessionFocus === focusId}
              onclick={() => onChangeSessionFocus(focusId)}
            >
              {i18n.messages.learn.sessionFocusLabels[focusId]}
            </button>
          {/each}
        </div>
        {#if sessionFocus === 'both' && onChangeSessionOrder}
          <div
            class="focus-toggle"
            role="group"
            aria-label={i18n.messages.learn.sessionOrderGroupLabel}
          >
            {#each ORDER_IDS as orderId (orderId)}
              <button
                type="button"
                class="focus-btn"
                aria-pressed={sessionOrder === orderId}
                onclick={() => onChangeSessionOrder(orderId)}
              >
                {i18n.messages.learn.sessionOrderLabels[orderId]}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>

    <ol class="chapter-list">
      {#each chapterCards as { item, showUnlockTick, progressHint } (item.chapter.id)}
        <li
          class="chapter-card"
          data-status={item.status}
          data-selected={selectedChapterId === item.chapter.id}
        >
          <div class="chapter-top">
            <span class="order-pill">
              {i18n.messages.learn.chapterOrder(item.chapter.order)}
            </span>
            <div class="chapter-info">
              <h3 id={`chapter-title-${item.chapter.id}`}>
                {chapterCopy(item.chapter.id).title}
              </h3>
              <p class="chapter-sub">{chapterCopy(item.chapter.id).subtitle}</p>
            </div>
            <span class="status-badge" data-status={item.status}>
              {i18n.messages.learn.chapterStatusLabels[item.status]}
            </span>
          </div>

          <div class="chapter-meter-row">
            <div class="meter-track" aria-hidden="true">
              {#if item.learningCount > 0}
                <span
                  class="meter-fill meter-learning"
                  style:width={ratioPercent(
                    item.familiarCount + item.learningCount,
                    item.totalPositions,
                  )}
                ></span>
              {/if}
              {#if item.familiarCount > 0}
                <span
                  class="meter-fill meter-familiar"
                  style:width={ratioPercent(
                    item.familiarCount,
                    item.totalPositions,
                  )}
                ></span>
              {/if}
              {#if item.fluentCount > 0}
                <span
                  class="meter-fill meter-fluent"
                  style:width={ratioPercent(
                    item.fluentCount,
                    item.totalPositions,
                  )}
                ></span>
              {/if}
              {#if item.masteredCount > 0}
                <span
                  class="meter-fill meter-mastered"
                  style:width={ratioPercent(
                    item.masteredCount,
                    item.totalPositions,
                  )}
                ></span>
              {/if}
              {#if showUnlockTick}
                <span class="meter-tick"></span>
              {/if}
            </div>
            <span class="meter-ratio">
              {i18n.messages.learn.chapterProgressRatio(
                item.familiarCount,
                item.totalPositions,
              )}
            </span>
          </div>

          {#if progressHint}
            <p class="chapter-progress-hint">{progressHint}</p>
          {/if}

          <div class="chapter-footer">
            <div class="chapter-meta">
              {#if item.accuracy !== null}
                <span>{i18n.messages.learn.percent(item.accuracy)}</span>
              {/if}
              {#if item.medianResponseMs !== null}
                <span>
                  {i18n.messages.learn.seconds(item.medianResponseMs)}
                </span>
              {/if}
              {#if !item.unlocked}
                <span
                  class="locked-note"
                  id={`chapter-locked-${item.chapter.id}`}
                >
                  {i18n.messages.learn.lockedHint}
                </span>
              {/if}
            </div>

            <div class="chapter-actions">
              <button
                type="button"
                class="action-btn map-btn"
                aria-describedby={`chapter-title-${item.chapter.id}`}
                aria-pressed={selectedChapterId === item.chapter.id}
                onclick={() => handleToggleMap(item.chapter.id)}
              >
                {selectedChapterId === item.chapter.id
                  ? i18n.messages.learn.showingOnMap
                  : i18n.messages.learn.inspectOnMap}
              </button>
              {#if item.unlocked}
                <button
                  type="button"
                  class="action-btn lesson-btn"
                  aria-describedby={`chapter-title-${item.chapter.id}`}
                  onclick={() => onOpenLesson(item.chapter)}
                >
                  {i18n.messages.learn.openLesson}
                </button>
                <button
                  type="button"
                  class="action-btn practice-btn"
                  aria-describedby={`chapter-title-${item.chapter.id}`}
                  onclick={() => onPracticeChapter(item.chapter)}
                >
                  {i18n.messages.learn.practiceChapter}
                </button>
              {:else}
                <button
                  type="button"
                  class="action-btn testout-btn"
                  aria-describedby={`chapter-title-${item.chapter.id} chapter-locked-${item.chapter.id}`}
                  onclick={() => onTestOutChapter(item.chapter)}
                >
                  {i18n.messages.learn.testOut}
                </button>
              {/if}
            </div>
          </div>
        </li>
      {/each}
    </ol>
  </section>

  {#if rollingRhythm}
    <section class="rhythm-card" aria-label={i18n.messages.learn.rhythmTitle}>
      <div class="rhythm-head">
        <h2>{i18n.messages.learn.rhythmTitle}</h2>
        <span class="rhythm-meta">
          {i18n.messages.learn.rhythmWeekSummary(rollingRhythm.activeDaysLast7)} ·
          {i18n.messages.learn.rhythmMonthSummary(
            rollingRhythm.activeDaysLast28,
          )}
        </span>
      </div>
      <div
        class="rhythm-grid"
        role="img"
        aria-label={i18n.messages.learn.rhythmGridLabel(
          rollingRhythm.practicedToday,
        )}
      >
        {#each rollingRhythm.days as dot (dot.dateKey)}
          <span
            class="rhythm-dot"
            data-level={dot.level}
            data-today={dot.isToday}
          ></span>
        {/each}
      </div>
    </section>
  {/if}

  {#if craftMilestones.length > 0}
    <section
      class="milestones-card"
      aria-label={i18n.messages.learn.milestonesTitle}
    >
      <div class="milestones-head">
        <h2>{i18n.messages.learn.milestonesTitle}</h2>
        <span class="ratio-pill">
          {i18n.messages.learn.milestonesEarnedRatio(
            earnedMilestoneCount,
            craftMilestones.length,
          )}
        </span>
      </div>
      <ul class="milestones-grid">
        {#each craftMilestones as item (item.id)}
          <li class="milestone-item" data-earned={item.earned}>
            <div class="milestone-top">
              <span class="milestone-dot" aria-hidden="true"></span>
              <span class="milestone-title">
                {i18n.messages.learn.milestones[item.id].title}
              </span>
              <span class="milestone-ratio">
                {i18n.messages.learn.chapterProgressRatio(
                  item.current,
                  item.total,
                )}
              </span>
            </div>
            <p class="milestone-sub">
              {i18n.messages.learn.milestones[item.id].subtitle}
              {#if item.earned}
                <span class="sr-only">
                  · {i18n.messages.learn.milestoneEarnedLabel}
                </span>
              {/if}
            </p>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .learn-hub {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding-bottom: 0.5rem;
  }

  .summary-card {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.7rem 0.8rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .summary-head,
  .chapters-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  h2 {
    font-size: 0.78rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
  }

  .ratio-pill {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-text);
    background: var(--color-surface-elevated);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    padding: 0.14rem 0.48rem;
  }

  .tier-bar {
    display: flex;
    height: 0.44rem;
    border-radius: var(--radius-pill);
    overflow: hidden;
    background: oklch(26% 0.014 260);
    gap: 1px;
  }

  .tier-seg {
    height: 100%;
    min-width: 0;

    &[data-tier='mastered'] {
      background: var(--color-tier-mastered);
    }

    &[data-tier='fluent'] {
      background: var(--color-tier-fluent);
    }

    &[data-tier='familiar'] {
      background: var(--color-tier-familiar);
    }

    &[data-tier='learning'] {
      background: var(--color-tier-learning);
    }

    &[data-tier='unseen'] {
      background: oklch(28% 0.014 260);
    }
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    padding: 0.34rem 0.4rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
    min-width: 0;
  }

  .stat-value {
    font-family: var(--font-mono);
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--color-text);
    line-height: 1.2;

    &[data-due='true'] {
      color: var(--color-accent-strong);
    }
  }

  .stat-label {
    font-size: 0.64rem;
    color: var(--color-text-subtle);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .weak-row {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .weak-btn {
    width: 100%;
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.48rem 0.75rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      border-color 140ms ease;

    &:hover:not(:disabled) {
      background: oklch(from var(--color-accent) l c h / 24%);
      border-color: var(--color-accent);
    }

    &:disabled {
      cursor: default;
      opacity: 0.55;
      border-color: var(--color-border-subtle);
      background: var(--color-surface-elevated);
      color: var(--color-text-subtle);
    }
  }

  .weak-hint {
    font-size: 0.68rem;
    color: var(--color-text-subtle);
    text-align: center;
  }

  .chapters-section {
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }

  .chapter-list {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }

  .chapter-card {
    display: flex;
    flex-direction: column;
    gap: 0.36rem;
    padding: 0.58rem 0.68rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    transition: border-color 140ms ease;

    &[data-status='locked'] {
      background: var(--color-surface-muted);
      border-color: var(--color-border);
      border-style: dashed;
    }

    &[data-selected='true'] {
      border-color: oklch(from var(--color-accent) l c h / 65%);
    }
  }

  .chapter-card[data-status='locked'] h3 {
    color: var(--color-text-muted);
  }

  .chapter-card[data-status='locked'] .meter-track {
    border: 1px solid var(--color-border-subtle);
  }

  .chapter-top {
    display: flex;
    align-items: flex-start;
    gap: 0.48rem;
    min-width: 0;
  }

  .order-pill {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-text-muted);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
    border-radius: var(--radius-sm);
    padding: 0.16rem 0.34rem;
    line-height: 1.2;
    flex-shrink: 0;
  }

  .chapter-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  h3 {
    font-size: 0.84rem;
    font-weight: 600;
    color: var(--color-text);
    line-height: 1.2;
  }

  .chapter-sub {
    font-size: 0.7rem;
    color: var(--color-text-muted);
    line-height: 1.25;
  }

  .status-badge {
    font-size: 0.64rem;
    font-weight: 600;
    line-height: 1.2;
    padding: 0.14rem 0.42rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border);
    background: var(--color-surface-elevated);
    color: var(--color-text-subtle);
    flex-shrink: 0;

    &[data-status='available'] {
      border-color: oklch(from var(--color-accent) l c h / 45%);
      background: var(--color-accent-soft);
      color: var(--color-accent-strong);
    }

    &[data-status='familiar'] {
      border-color: oklch(from var(--color-tier-familiar) l c h / 45%);
      background: var(--color-tier-familiar-soft);
      color: var(--color-tier-familiar);
    }

    &[data-status='fluent'] {
      border-color: oklch(from var(--color-tier-fluent) l c h / 45%);
      background: var(--color-tier-fluent-soft);
      color: var(--color-tier-fluent);
    }

    &[data-status='mastered'] {
      border-color: oklch(from var(--color-tier-mastered) l c h / 45%);
      background: var(--color-tier-mastered-soft);
      color: var(--color-tier-mastered);
    }
  }

  .chapter-meter-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .meter-track {
    position: relative;
    flex: 1;
    height: 0.3rem;
    border-radius: var(--radius-pill);
    background: var(--color-bg);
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

  .meter-ratio {
    font-family: var(--font-mono);
    font-size: 0.66rem;
    color: var(--color-text-muted);
    flex-shrink: 0;
  }

  .chapter-progress-hint {
    font-size: 0.66rem;
    color: var(--color-text-subtle);
    line-height: 1.25;
  }

  .chapter-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .chapter-meta {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-family: var(--font-mono);
    font-size: 0.66rem;
    color: var(--color-text-muted);
    min-width: 0;
  }

  .locked-note {
    font-family: var(--font-sans);
    font-size: 0.66rem;
    color: var(--color-text-subtle);
  }

  .chapter-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    margin-inline-start: auto;
  }

  .action-btn {
    border-radius: var(--radius-sm);
    font-size: 0.7rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.34rem 0.56rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }

  .map-btn {
    border: 1px solid var(--color-border-subtle);
    background: var(--color-bg);
    color: var(--color-text-muted);

    &[aria-pressed='true'] {
      border-color: oklch(from var(--color-accent) l c h / 55%);
      background: var(--color-accent-soft);
      color: var(--color-accent-strong);
    }

    &:hover:not([aria-pressed='true']) {
      border-color: var(--color-border);
      color: var(--color-text);
    }
  }

  .lesson-btn {
    border: 1px solid var(--color-border);
    background: var(--color-surface-elevated);
    color: var(--color-text-muted);

    &:hover {
      border-color: var(--color-text-muted);
      color: var(--color-text);
    }
  }

  .testout-btn {
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);

    &:hover {
      border-color: var(--color-accent);
      background: oklch(from var(--color-accent) l c h / 24%);
    }
  }

  .practice-btn {
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    background: var(--color-accent);
    color: var(--color-accent-ink);

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  .chapters-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.32rem;
  }

  .focus-toggle {
    display: inline-flex;
    padding: 0.12rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .focus-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.66rem;
    font-weight: 600;
    line-height: 1;
    min-block-size: 1.5rem;
    padding: 0.3rem 0.55rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
    }
  }

  .tuneup-card,
  .rhythm-card,
  .milestones-card {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.65rem 0.78rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .tuneup-card {
    border-color: oklch(from var(--color-accent) l c h / 42%);
    background: linear-gradient(
      155deg,
      oklch(from var(--color-accent) l c h / 12%),
      var(--color-surface) 62%
    );
  }

  .tuneup-top,
  .rhythm-head,
  .milestones-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.45rem;
  }

  .tuneup-heading {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .duration-badge {
    font-family: var(--font-mono);
    font-size: 0.64rem;
    font-weight: 600;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 38%);
    border-radius: var(--radius-pill);
    padding: 0.1rem 0.42rem;
    line-height: 1.2;
  }

  .tuneup-count,
  .rhythm-meta {
    font-family: var(--font-mono);
    font-size: 0.66rem;
    color: var(--color-text-muted);
  }

  .tuneup-summary {
    font-size: 0.72rem;
    color: var(--color-text-muted);
    line-height: 1.3;
  }

  .tuneup-btn {
    width: 100%;
    border: 1px solid oklch(from var(--color-accent) l c h / 50%);
    border-radius: var(--radius-sm);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 1.1;
    padding: 0.56rem 0.85rem;
    cursor: pointer;
    touch-action: manipulation;
    transition: background-color 140ms ease;

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  .rhythm-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.3rem;
  }

  .rhythm-dot {
    height: 0.52rem;
    border-radius: 3px;
    background: var(--color-bg);
    border: 1px solid oklch(55% 0.016 260);

    &[data-level='1'] {
      background: oklch(from var(--color-tier-mastered) l c h / 54%);
      border-color: oklch(from var(--color-tier-mastered) l c h / 72%);
    }

    &[data-level='2'] {
      background: oklch(from var(--color-tier-mastered) l c h / 76%);
      border-color: oklch(from var(--color-tier-mastered) l c h / 86%);
    }

    &[data-level='3'] {
      background: var(--color-tier-mastered);
      border-color: oklch(92% 0.06 155 / 80%);
    }

    &[data-today='true'] {
      outline: 1.5px solid var(--color-accent-strong);
      outline-offset: 1px;
    }
  }

  .milestones-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.36rem;
  }

  .milestone-item {
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    padding: 0.42rem 0.5rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
    min-width: 0;

    &[data-earned='true'] {
      border-color: oklch(from var(--color-tier-mastered) l c h / 48%);
      background: oklch(from var(--color-tier-mastered) l c h / 10%);
    }
  }

  .milestone-top {
    display: flex;
    align-items: flex-start;
    gap: 0.3rem;
    min-width: 0;
  }

  .milestone-dot {
    width: 0.48rem;
    height: 0.48rem;
    margin-top: 0.16rem;
    border-radius: 50%;
    flex-shrink: 0;
    background: transparent;
    border: 1.5px solid oklch(55% 0.016 260);
  }

  .milestone-item[data-earned='true'] .milestone-dot {
    background: var(--color-tier-mastered);
    border-color: var(--color-tier-mastered);
  }

  .milestone-title {
    flex: 1;
    min-width: 0;
    font-size: 0.68rem;
    font-weight: 700;
    color: var(--color-text);
    line-height: 1.15;
  }

  .milestone-ratio {
    flex-shrink: 0;
    font-family: var(--font-mono);
    font-size: 0.6rem;
    color: var(--color-text-muted);
  }

  .milestone-sub {
    font-size: 0.62rem;
    color: var(--color-text-subtle);
    line-height: 1.2;
  }

  @media (max-width: 23.999rem) {
    .stats-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (forced-colors: active) {
    .tuneup-card {
      border: 1.5px solid Highlight;
    }

    .rhythm-dot {
      background: Canvas;
      border: 1px solid CanvasText;

      &[data-level='1'],
      &[data-level='2'],
      &[data-level='3'] {
        background: Highlight;
        border-color: Highlight;
      }

      &[data-today='true'] {
        outline: 2px solid CanvasText;
      }
    }

    .milestone-item[data-earned='true'] {
      border: 1.5px solid Highlight;
    }

    .milestone-item[data-earned='true'] .milestone-dot {
      background: Highlight;
      border-color: Highlight;
    }

    .focus-btn[aria-pressed='true'],
    .map-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
    }

    .map-btn[aria-pressed='true'] {
      border-color: Highlight;
    }

    .chapter-card[data-status='locked'] {
      border: 1px dashed CanvasText;
    }

    .chapter-card[data-selected='true'] {
      border-width: 2px;
      border-color: Highlight;
    }

    .tier-bar,
    .meter-track {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .tier-seg[data-tier='mastered'],
    .tier-seg[data-tier='fluent'],
    .meter-familiar,
    .meter-fluent,
    .meter-mastered {
      background: Highlight;
    }

    .tier-seg[data-tier='familiar'],
    .tier-seg[data-tier='learning'] {
      background: CanvasText;
    }

    .meter-learning {
      background: GrayText;
    }

    .meter-tick {
      width: 4px;
      margin-inline-start: -2px;
      background: CanvasText;
      border-inline: 1px solid Canvas;
      box-shadow: none;
      opacity: 1;
    }

    .tier-seg[data-tier='unseen'] {
      background: Canvas;
    }

    .tuneup-btn,
    .practice-btn,
    .testout-btn,
    .weak-btn {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }

    .weak-btn:disabled {
      opacity: 1;
      border: 1px solid GrayText;
      color: GrayText;
    }
  }
</style>
