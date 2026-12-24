<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import {
    formatPitchClassBoth,
    getNoteAt,
    type NotationSystem,
  } from '$lib/music';
  import {
    getLaggingDirection,
    getSpeedBand,
    type CellMastery,
    type HeatmapViewMode,
    type MasteryTier,
    type SpeedBand,
  } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    filter: HeatmapViewMode;
    selectedCell: CellMastery | null;
    notation: NotationSystem;
    scopedChapterTitle: string | null;
    onChangeFilter: (filter: HeatmapViewMode) => void;
    onClearChapterScope: () => void;
  }

  let {
    filter,
    selectedCell,
    notation,
    scopedChapterTitle,
    onChangeFilter,
    onClearChapterScope,
  }: Props = $props();

  const FILTER_IDS: readonly HeatmapViewMode[] = [
    'combined',
    'find-fret',
    'name-note',
    'speed',
  ];
  const TIER_ORDER: readonly MasteryTier[] = [
    'unseen',
    'learning',
    'familiar',
    'fluent',
    'mastered',
  ];
  const SPEED_ORDER: readonly SpeedBand[] = [
    'none',
    'crisp',
    'steady',
    'hesitant',
    'slow',
  ];

  const selectedNote = $derived(
    selectedCell
      ? getNoteAt(
          selectedCell.position.stringNumber,
          selectedCell.position.fret,
        )
      : null,
  );
  const selectedSpeedBand = $derived(
    selectedCell ? getSpeedBand(selectedCell.ewmaResponseMs) : 'none',
  );
  const laggingDirection = $derived(
    filter === 'combined' && selectedCell
      ? getLaggingDirection(selectedCell)
      : null,
  );

  let filterGroupEl: HTMLDivElement | null = null;
  let liveRegionEl: HTMLDivElement | null = null;
  let initializedAnnouncement = false;
  let lastSelectionKey: string | null = null;
  let lastFilter: HeatmapViewMode | null = null;

  const bindFilterGroup: Attachment<HTMLDivElement> = (el) => {
    filterGroupEl = el;
    return () => {
      if (filterGroupEl === el) {
        filterGroupEl = null;
      }
    };
  };

  const bindLiveRegion: Attachment<HTMLDivElement> = (el) => {
    liveRegionEl = el;
    return () => {
      if (liveRegionEl === el) {
        liveRegionEl = null;
      }
    };
  };

  function buildCellAnnouncement(
    cell: CellMastery,
    currentFilter: HeatmapViewMode,
  ): string {
    const note = getNoteAt(cell.position.stringNumber, cell.position.fret);
    const speedBand = getSpeedBand(cell.ewmaResponseMs);
    const lagging =
      currentFilter === 'combined' ? getLaggingDirection(cell) : null;
    const parts: string[] = [
      formatPitchClassBoth(note.pitchClass, notation),
      i18n.messages.readout.positionDetail(
        cell.position.stringNumber,
        cell.position.fret,
      ),
    ];

    if (currentFilter === 'speed') {
      parts.push(i18n.messages.learn.speedBandLabels[speedBand]);
      if (cell.ewmaResponseMs !== null) {
        parts.push(i18n.messages.learn.seconds(cell.ewmaResponseMs));
      }
    }

    parts.push(i18n.messages.learn.tierLabels[cell.tier]);
    if (cell.isDue) {
      parts.push(i18n.messages.learn.dueBadge);
    }
    if (lagging) {
      parts.push(
        i18n.messages.learn.inspectorNeedsDirection(
          i18n.messages.modes.labels[lagging],
        ),
      );
    }
    parts.push(
      `${i18n.messages.learn.inspectorFindLabel}: ${i18n.messages.learn.tierLabels[cell.findTier]}`,
    );
    parts.push(
      `${i18n.messages.learn.inspectorNameLabel}: ${i18n.messages.learn.tierLabels[cell.nameTier]}`,
    );
    if (cell.accuracy !== null) {
      parts.push(
        `${i18n.messages.learn.accuracyLabel}: ${i18n.messages.learn.percent(cell.accuracy)}`,
      );
    }
    if (cell.ewmaResponseMs !== null && currentFilter !== 'speed') {
      parts.push(
        `${i18n.messages.learn.speedLabel}: ${i18n.messages.learn.seconds(cell.ewmaResponseMs)}`,
      );
    }
    if (cell.reps > 0) {
      parts.push(i18n.messages.learn.inspectorReps(cell.reps));
    }
    return parts.join(', ');
  }

  const syncInspectorAnnouncement: Attachment<HTMLDivElement> = (el) => {
    const cell = selectedCell;
    const currentFilter = filter;
    const selectionKey = cell
      ? `${cell.position.stringNumber}:${cell.position.fret}`
      : null;

    if (!initializedAnnouncement) {
      initializedAnnouncement = true;
      lastSelectionKey = selectionKey;
      lastFilter = currentFilter;
      el.textContent = '';
      return;
    }

    const selectionChanged = selectionKey !== lastSelectionKey;
    const filterChanged = currentFilter !== lastFilter;
    lastSelectionKey = selectionKey;
    lastFilter = currentFilter;

    if (!selectionChanged && !filterChanged) {
      return;
    }

    if (cell) {
      el.textContent = untrack(() =>
        buildCellAnnouncement(cell, currentFilter),
      );
    } else if (selectionChanged) {
      el.textContent = '';
    }
  };

  function handleClearScope(): void {
    const activeFilterBtn =
      filterGroupEl?.querySelector<HTMLButtonElement>(
        "button[aria-pressed='true']",
      ) ?? filterGroupEl?.querySelector<HTMLButtonElement>('button');
    if (liveRegionEl) {
      liveRegionEl.textContent = i18n.messages.learn.inspectorScopeCleared;
    }
    onClearChapterScope();
    activeFilterBtn?.focus();
  }
</script>

<div class="inspector-stack">
  <div class="inspector-controls">
    <div
      {@attach bindFilterGroup}
      class="filter-toggle"
      role="group"
      aria-label={i18n.messages.learn.heatmapModeGroupLabel}
    >
      {#each FILTER_IDS as id (id)}
        <button
          type="button"
          class="filter-btn"
          aria-pressed={filter === id}
          onclick={() => onChangeFilter(id)}
        >
          {i18n.messages.learn.heatmapModeLabels[id]}
        </button>
      {/each}
    </div>

    {#if scopedChapterTitle}
      <button
        type="button"
        class="scope-pill"
        aria-label={i18n.messages.learn.clearChapterFilterLabel}
        onclick={handleClearScope}
      >
        <span class="scope-text">{scopedChapterTitle}</span>
        <span class="scope-x" aria-hidden="true">×</span>
      </button>
    {/if}
  </div>

  {#if filter === 'speed'}
    <ul class="legend" aria-label={i18n.messages.learn.speedLegendLabel}>
      {#each SPEED_ORDER as band (band)}
        <li class="legend-item">
          <span class="swatch" data-speed={band} aria-hidden="true"></span>
          <span>{i18n.messages.learn.speedBandShortLabels[band]}</span>
        </li>
      {/each}
      <li class="legend-item">
        <span class="swatch swatch-due" aria-hidden="true"></span>
        <span>{i18n.messages.learn.dueBadge}</span>
      </li>
    </ul>
  {:else}
    <ul class="legend" aria-label={i18n.messages.learn.legendLabel}>
      {#each TIER_ORDER as tier (tier)}
        <li class="legend-item">
          <span class="swatch" data-tier={tier} aria-hidden="true"></span>
          <span>{i18n.messages.learn.tierLabels[tier]}</span>
        </li>
      {/each}
      <li class="legend-item">
        <span class="swatch swatch-due" aria-hidden="true"></span>
        <span>{i18n.messages.learn.dueBadge}</span>
      </li>
    </ul>
  {/if}

  <section
    class="detail-card"
    aria-label={i18n.messages.learn.inspectorSectionLabel}
  >
    {#if selectedCell && selectedNote}
      <div class="detail-top">
        <div class="detail-primary">
          <span class="note-name">
            {formatPitchClassBoth(selectedNote.pitchClass, notation)}
          </span>
          <span class="position-label">
            {i18n.messages.readout.positionDetail(
              selectedCell.position.stringNumber,
              selectedCell.position.fret,
            )}
          </span>
        </div>

        <div class="detail-badges">
          {#if filter === 'speed'}
            <span class="speed-pill" data-speed={selectedSpeedBand}>
              {i18n.messages.learn.speedBandShortLabels[selectedSpeedBand]}
            </span>
          {/if}
          <span class="tier-pill" data-tier={selectedCell.tier}>
            {i18n.messages.learn.tierLabels[selectedCell.tier]}
          </span>
          {#if selectedCell.isDue}
            <span class="due-pill">{i18n.messages.learn.dueBadge}</span>
          {/if}
          {#if laggingDirection}
            <span class="imbalance-pill">
              {i18n.messages.learn.inspectorNeedsDirection(
                i18n.messages.modes.labels[laggingDirection],
              )}
            </span>
          {/if}
        </div>
      </div>

      <div class="detail-metrics">
        <span class="metric" data-lagging={laggingDirection === 'find-fret'}>
          {i18n.messages.learn.inspectorFindLabel}:
          <strong>
            {i18n.messages.learn.tierLabels[selectedCell.findTier]}
          </strong>
        </span>
        <span class="metric" data-lagging={laggingDirection === 'name-note'}>
          {i18n.messages.learn.inspectorNameLabel}:
          <strong>
            {i18n.messages.learn.tierLabels[selectedCell.nameTier]}
          </strong>
        </span>
        <span class="metric mono">
          {selectedCell.accuracy !== null
            ? i18n.messages.learn.percent(selectedCell.accuracy)
            : i18n.messages.learn.noDataDash}
        </span>
        <span class="metric mono">
          {selectedCell.ewmaResponseMs !== null
            ? i18n.messages.learn.seconds(selectedCell.ewmaResponseMs)
            : i18n.messages.learn.noDataDash}
        </span>
        {#if selectedCell.reps > 0}
          <span class="metric reps">
            {i18n.messages.learn.inspectorReps(selectedCell.reps)}
          </span>
        {/if}
      </div>
    {:else}
      <p class="empty-title">{i18n.messages.learn.inspectorEmptyTitle}</p>
      <p class="empty-subtitle">{i18n.messages.learn.inspectorEmptySubtitle}</p>
    {/if}
  </section>

  <div
    {@attach bindLiveRegion}
    {@attach syncInspectorAnnouncement}
    class="sr-only"
    aria-live="polite"
    aria-atomic="true"
    data-inspector-status
  ></div>
</div>

<style>
  .inspector-stack {
    display: flex;
    flex-direction: column;
    gap: 0.34rem;
    flex-shrink: 0;
  }

  .inspector-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    min-width: 0;
  }

  .filter-toggle {
    display: inline-flex;
    flex-wrap: wrap;
    padding: 0.14rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
    max-width: 100%;
  }

  .filter-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.1;
    min-block-size: 1.5rem;
    padding: 0.32rem 0.48rem;
    cursor: pointer;
    touch-action: manipulation;
    white-space: nowrap;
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

  @media (min-width: 30rem) {
    .filter-btn {
      font-size: 0.72rem;
      padding: 0.34rem 0.56rem;
    }
  }

  .scope-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    min-width: 0;
    max-width: 11.5rem;
    padding: 0.28rem 0.52rem;
    border-radius: var(--radius-pill);
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);
    font-size: 0.68rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
  }

  .scope-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .scope-x {
    flex-shrink: 0;
    font-size: 0.8rem;
    line-height: 1;
  }

  .legend {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem 0.58rem;
    font-size: 0.66rem;
    color: var(--color-text-subtle);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
  }

  .swatch {
    width: 0.56rem;
    height: 0.56rem;
    border-radius: 50%;
    flex-shrink: 0;

    &[data-tier='unseen'],
    &[data-speed='none'] {
      background: oklch(26% 0.014 260);
      border: 1px solid oklch(55% 0.016 260);
    }

    &[data-tier='learning'] {
      background: var(--color-tier-learning);
    }

    &[data-tier='familiar'] {
      background: var(--color-tier-familiar);
    }

    &[data-tier='fluent'] {
      background: var(--color-tier-fluent);
    }

    &[data-tier='mastered'] {
      background: var(--color-tier-mastered);
    }

    &[data-speed='crisp'] {
      background: var(--color-speed-crisp);
    }

    &[data-speed='steady'] {
      background: var(--color-speed-steady);
    }

    &[data-speed='hesitant'] {
      background: var(--color-speed-hesitant);
    }

    &[data-speed='slow'] {
      background: var(--color-speed-slow);
    }
  }

  .swatch-due {
    background: transparent;
    border: 1.5px dashed var(--color-accent-strong);
  }

  .detail-card {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.22rem;
    min-height: 3.35rem;
    padding: 0.45rem 0.68rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .detail-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .detail-primary {
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    min-width: 0;
  }

  .note-name {
    font-size: 0.94rem;
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
  }

  .position-label {
    font-size: 0.72rem;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .detail-badges {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
    max-width: 100%;
  }

  .tier-pill,
  .speed-pill,
  .due-pill,
  .imbalance-pill {
    font-size: 0.64rem;
    font-weight: 600;
    line-height: 1.2;
    padding: 0.14rem 0.42rem;
    border-radius: var(--radius-pill);
    white-space: nowrap;
  }

  .tier-pill,
  .speed-pill {
    background: var(--color-surface-elevated);
    color: var(--color-text-muted);
    border: 1px solid var(--color-border);
  }

  .tier-pill {
    &[data-tier='learning'] {
      background: var(--color-tier-learning-soft);
      border-color: oklch(from var(--color-tier-learning) l c h / 45%);
      color: var(--color-tier-learning-text);
    }

    &[data-tier='familiar'] {
      background: var(--color-tier-familiar-soft);
      border-color: oklch(from var(--color-tier-familiar) l c h / 45%);
      color: var(--color-tier-familiar);
    }

    &[data-tier='fluent'] {
      background: var(--color-tier-fluent-soft);
      border-color: oklch(from var(--color-tier-fluent) l c h / 45%);
      color: var(--color-tier-fluent);
    }

    &[data-tier='mastered'] {
      background: var(--color-tier-mastered-soft);
      border-color: oklch(from var(--color-tier-mastered) l c h / 45%);
      color: var(--color-tier-mastered);
    }
  }

  .speed-pill {
    font-family: var(--font-mono);

    &[data-speed='crisp'] {
      background: var(--color-speed-crisp-soft);
      border-color: oklch(from var(--color-speed-crisp) l c h / 45%);
      color: var(--color-speed-crisp);
    }

    &[data-speed='steady'] {
      background: var(--color-speed-steady-soft);
      border-color: oklch(from var(--color-speed-steady) l c h / 45%);
      color: var(--color-speed-steady);
    }

    &[data-speed='hesitant'] {
      background: var(--color-speed-hesitant-soft);
      border-color: oklch(from var(--color-speed-hesitant) l c h / 45%);
      color: var(--color-speed-hesitant);
    }

    &[data-speed='slow'] {
      background: var(--color-speed-slow-soft);
      border-color: oklch(from var(--color-speed-slow) l c h / 45%);
      color: var(--color-speed-slow-text);
    }
  }

  .due-pill {
    background: var(--color-accent-soft);
    border: 1px dashed oklch(from var(--color-accent-strong) l c h / 70%);
    color: var(--color-accent-strong);
  }

  .imbalance-pill {
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    color: var(--color-accent-strong);
  }

  .detail-metrics {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.58rem;
    font-size: 0.68rem;
    color: var(--color-text-muted);
  }

  .metric strong {
    font-weight: 600;
    color: var(--color-text);
  }

  .metric[data-lagging='true'] strong {
    color: var(--color-accent-strong);
  }

  .mono {
    font-family: var(--font-mono);
    color: var(--color-text);
  }

  .reps {
    color: var(--color-text-subtle);
  }

  .empty-title {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--color-text);
    line-height: 1.25;
  }

  .empty-subtitle {
    font-size: 0.72rem;
    color: var(--color-text-muted);
    line-height: 1.25;
  }

  @media (forced-colors: active) {
    .filter-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
    }

    .scope-pill {
      border: 1px solid Highlight;
    }

    .swatch {
      background: Canvas;
      border: 1.5px solid CanvasText;

      &[data-tier='mastered'],
      &[data-speed='crisp'] {
        background: Highlight;
        border-color: Highlight;
      }

      &[data-tier='fluent'],
      &[data-speed='steady'] {
        width: 0.72rem;
        height: 0.72rem;
        border-width: 3px;
        border-style: double;
      }

      &[data-tier='familiar'],
      &[data-speed='hesitant'] {
        border-style: dashed;
      }

      &[data-tier='learning'],
      &[data-speed='slow'] {
        border-style: dotted;
      }
    }

    .swatch-due {
      border: 1.5px dashed Highlight;
    }

    .speed-pill,
    .tier-pill,
    .imbalance-pill {
      border: 1px solid CanvasText;
    }

    .due-pill {
      border: 1px dashed Highlight;
    }
  }
</style>
