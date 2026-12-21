<script lang="ts">
  import {
    DOUBLE_INLAY_FRETS,
    MAX_FRET,
    SINGLE_INLAY_FRETS,
    STANDARD_TUNING,
    positionKey,
    type FretPosition,
    type GuitarStringNumber,
  } from '$lib/music';
  import type { CellMastery } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  export type MarkerTone =
    'accent' | 'target' | 'correct' | 'wrong' | 'octave' | 'preview';

  export interface FretMarker {
    readonly position: FretPosition;
    readonly label?: string;
    readonly tone: MarkerTone;
    /** Extra screen-reader context appended to the cell label (e.g. note and role). */
    readonly ariaLabel?: string;
    /** Whether the marker represents a pressed/selected state. Defaults to true. */
    readonly pressed?: boolean;
  }

  export interface FretRange {
    readonly min: number;
    readonly max: number;
  }

  interface Props {
    markers?: readonly FretMarker[];
    highlightedString?: GuitarStringNumber | null;
    activeStrings?: readonly GuitarStringNumber[] | null;
    activeFretRange?: FretRange | null;
    heatmapCells?: readonly CellMastery[] | null;
    highlightedPositions?: readonly FretPosition[] | null;
    selectedPosition?: FretPosition | null;
    maxFret?: number;
    interactive?: boolean;
    onSelect?: (position: FretPosition) => void;
  }

  let {
    markers = [],
    highlightedString = null,
    activeStrings = null,
    activeFretRange = null,
    heatmapCells = null,
    highlightedPositions = null,
    selectedPosition = null,
    maxFret = MAX_FRET,
    interactive = true,
    onSelect,
  }: Props = $props();

  const activeStringSet = $derived(
    activeStrings ? new Set(activeStrings) : null,
  );

  const heatmapMap = $derived(
    heatmapCells
      ? new Map(heatmapCells.map((cell) => [positionKey(cell.position), cell]))
      : null,
  );

  const highlightedSet = $derived(
    highlightedPositions
      ? new Set(highlightedPositions.map((pos) => positionKey(pos)))
      : null,
  );

  function isStringEnabled(stringNumber: GuitarStringNumber): boolean {
    if (!interactive) {
      return false;
    }
    return activeStringSet ? activeStringSet.has(stringNumber) : true;
  }

  function isFretOutOfRange(fret: number): boolean {
    if (!activeFretRange) {
      return false;
    }
    return fret < activeFretRange.min || fret > activeFretRange.max;
  }

  function isCellInteractive(
    stringNumber: GuitarStringNumber,
    fret: number,
  ): boolean {
    return isStringEnabled(stringNumber) && !isFretOutOfRange(fret);
  }

  const frets = $derived(
    Array.from({ length: maxFret }, (_, index) => index + 1),
  );

  const markerMap = $derived(
    new Map(markers.map((marker) => [positionKey(marker.position), marker])),
  );

  function getMarker(
    stringNumber: GuitarStringNumber,
    fret: number,
  ): FretMarker | undefined {
    return markerMap.get(positionKey({ stringNumber, fret }));
  }

  function getHeatmapCell(
    stringNumber: GuitarStringNumber,
    fret: number,
  ): CellMastery | undefined {
    return heatmapMap?.get(positionKey({ stringNumber, fret }));
  }

  function isPositionDimmed(
    stringNumber: GuitarStringNumber,
    fret: number,
  ): boolean {
    return (
      highlightedSet !== null &&
      !highlightedSet.has(positionKey({ stringNumber, fret }))
    );
  }

  function isPositionSelected(
    stringNumber: GuitarStringNumber,
    fret: number,
  ): boolean {
    return (
      selectedPosition !== null &&
      selectedPosition.stringNumber === stringNumber &&
      selectedPosition.fret === fret
    );
  }

  function isLandmarkFret(fret: number): boolean {
    return SINGLE_INLAY_FRETS.has(fret) || DOUBLE_INLAY_FRETS.has(fret);
  }

  function cellLabel(
    stringNumber: GuitarStringNumber,
    fret: number,
    heatCell: CellMastery | undefined,
  ): string {
    if (heatCell) {
      const tierLabel = i18n.messages.learn.tierLabels[heatCell.tier];
      return i18n.messages.fretboard.heatmapCellLabel(
        stringNumber,
        fret,
        tierLabel,
        heatCell.isDue,
      );
    }
    return i18n.messages.fretboard.cellLabel(stringNumber, fret);
  }

  let neckEl = $state<HTMLDivElement | null>(null);
  let focusedPos = $state<FretPosition>({ stringNumber: 6, fret: 0 });

  const rovingTarget = $derived.by<FretPosition | null>(() => {
    if (!interactive) {
      return null;
    }
    if (isCellInteractive(focusedPos.stringNumber, focusedPos.fret)) {
      return focusedPos;
    }
    for (const spec of STANDARD_TUNING) {
      for (let fret = 0; fret <= maxFret; fret += 1) {
        if (isCellInteractive(spec.stringNumber, fret)) {
          return { stringNumber: spec.stringNumber, fret };
        }
      }
    }
    return null;
  });

  function focusCell(position: FretPosition): void {
    focusedPos = position;
    neckEl
      ?.querySelector<HTMLButtonElement>(
        `button[data-pos="${position.stringNumber}:${position.fret}"]`,
      )
      ?.focus();
  }

  function handleCellKeydown(
    event: KeyboardEvent,
    stringNumber: GuitarStringNumber,
    fret: number,
  ): void {
    const stringIndex = STANDARD_TUNING.findIndex(
      (spec) => spec.stringNumber === stringNumber,
    );
    if (stringIndex < 0) {
      return;
    }

    let next: FretPosition | null = null;
    if (event.key === 'ArrowUp') {
      for (let candidate = fret - 1; candidate >= 0; candidate -= 1) {
        if (isCellInteractive(stringNumber, candidate)) {
          next = { stringNumber, fret: candidate };
          break;
        }
      }
    } else if (event.key === 'ArrowDown') {
      for (let candidate = fret + 1; candidate <= maxFret; candidate += 1) {
        if (isCellInteractive(stringNumber, candidate)) {
          next = { stringNumber, fret: candidate };
          break;
        }
      }
    } else if (event.key === 'ArrowLeft') {
      for (let idx = stringIndex - 1; idx >= 0; idx -= 1) {
        const spec = STANDARD_TUNING[idx];
        if (spec && isCellInteractive(spec.stringNumber, fret)) {
          next = { stringNumber: spec.stringNumber, fret };
          break;
        }
      }
    } else if (event.key === 'ArrowRight') {
      for (let idx = stringIndex + 1; idx < STANDARD_TUNING.length; idx += 1) {
        const spec = STANDARD_TUNING[idx];
        if (spec && isCellInteractive(spec.stringNumber, fret)) {
          next = { stringNumber: spec.stringNumber, fret };
          break;
        }
      }
    } else if (event.key === 'Home') {
      for (let candidate = 0; candidate <= maxFret; candidate += 1) {
        if (isCellInteractive(stringNumber, candidate)) {
          next = { stringNumber, fret: candidate };
          break;
        }
      }
    } else if (event.key === 'End') {
      for (let candidate = maxFret; candidate >= 0; candidate -= 1) {
        if (isCellInteractive(stringNumber, candidate)) {
          next = { stringNumber, fret: candidate };
          break;
        }
      }
    }

    if (next) {
      event.preventDefault();
      focusCell(next);
    }
  }

  function handleSelect(stringNumber: GuitarStringNumber, fret: number): void {
    if (!isCellInteractive(stringNumber, fret)) {
      return;
    }
    focusedPos = { stringNumber, fret };
    onSelect?.({ stringNumber, fret });
  }
</script>

<div
  class="fretboard"
  data-heatmap={heatmapCells !== null}
  style:--fret-count={maxFret}
  role="group"
  aria-label={i18n.messages.fretboard.groupLabel}
>
  <div class="header-spacer" aria-hidden="true"></div>
  <div class="string-headers" aria-hidden="true">
    {#each STANDARD_TUNING as spec (spec.stringNumber)}
      <span
        class="string-header"
        data-highlighted={highlightedString === spec.stringNumber}
      >
        {spec.stringNumber}
      </span>
    {/each}
  </div>

  <div class="rail" aria-hidden="true">
    <span class="fret-num open-num" data-out-of-range={isFretOutOfRange(0)}>
      0
    </span>
    <span class="rail-nut-gap"></span>
    {#each frets as fret (fret)}
      <span
        class="fret-num"
        data-landmark={isLandmarkFret(fret)}
        data-out-of-range={isFretOutOfRange(fret)}
      >
        {fret}
      </span>
    {/each}
  </div>

  <div class="neck" bind:this={neckEl}>
    <div class="strings-layer" aria-hidden="true">
      {#each STANDARD_TUNING as spec, index (spec.stringNumber)}
        <span
          class="string-line"
          data-wound={spec.stringNumber >= 4}
          data-highlighted={highlightedString === spec.stringNumber}
          data-inactive={activeStringSet !== null &&
            !activeStringSet.has(spec.stringNumber)}
          style:left={`${((index + 0.5) / STANDARD_TUNING.length) * 100}%`}
          style:width={`${spec.gaugePx}px`}
        ></span>
      {/each}
    </div>

    {#snippet fretCell(
      stringNumber: GuitarStringNumber,
      fret: number,
      marker: FretMarker | undefined,
      heatCell: CellMastery | undefined,
    )}
      <button
        type="button"
        class={fret === 0 ? 'cell open-cell' : 'cell'}
        data-pos={`${stringNumber}:${fret}`}
        data-tier={heatCell?.tier}
        data-due={heatCell ? heatCell.isDue : undefined}
        data-selected={heatCell
          ? isPositionSelected(stringNumber, fret)
          : undefined}
        data-dimmed={heatCell
          ? isPositionDimmed(stringNumber, fret)
          : undefined}
        aria-label={marker?.ariaLabel
          ? `${cellLabel(stringNumber, fret, heatCell)}, ${marker.ariaLabel}`
          : cellLabel(stringNumber, fret, heatCell)}
        aria-pressed={heatCell
          ? isPositionSelected(stringNumber, fret)
          : marker
            ? (marker.pressed ?? true)
            : false}
        disabled={!isCellInteractive(stringNumber, fret)}
        tabindex={rovingTarget &&
        rovingTarget.stringNumber === stringNumber &&
        rovingTarget.fret === fret
          ? 0
          : -1}
        data-inactive={activeStringSet !== null &&
          !activeStringSet.has(stringNumber)}
        onfocus={() => (focusedPos = { stringNumber, fret })}
        onkeydown={(event) => handleCellKeydown(event, stringNumber, fret)}
        onclick={() => handleSelect(stringNumber, fret)}
      >
        {#if marker}
          <span class="marker" data-tone={marker.tone}>
            {marker.label ?? ''}
          </span>
        {:else if heatCell}
          <span
            class="heat-dot"
            data-tier={heatCell.tier}
            data-due={heatCell.isDue}
            data-open={fret === 0}
            aria-hidden="true"
          ></span>
        {:else if fret === 0}
          <span class="open-ring" aria-hidden="true"></span>
        {/if}
      </button>
    {/snippet}

    <div class="open-row" data-out-of-range={isFretOutOfRange(0)}>
      {#each STANDARD_TUNING as spec (spec.stringNumber)}
        {@render fretCell(
          spec.stringNumber,
          0,
          getMarker(spec.stringNumber, 0),
          getHeatmapCell(spec.stringNumber, 0),
        )}
      {/each}
    </div>

    <div class="nut" aria-hidden="true"></div>

    {#each frets as fret (fret)}
      <div class="fret-row" data-out-of-range={isFretOutOfRange(fret)}>
        {#if SINGLE_INLAY_FRETS.has(fret)}
          <span class="inlay" style:left="50%" aria-hidden="true"></span>
        {:else if DOUBLE_INLAY_FRETS.has(fret)}
          <span class="inlay" style:left="33.3333%" aria-hidden="true"></span>
          <span class="inlay" style:left="66.6667%" aria-hidden="true"></span>
        {/if}

        {#each STANDARD_TUNING as spec (spec.stringNumber)}
          {@render fretCell(
            spec.stringNumber,
            fret,
            getMarker(spec.stringNumber, fret),
            getHeatmapCell(spec.stringNumber, fret),
          )}
        {/each}
      </div>
    {/each}
  </div>
</div>

<style>
  .fretboard {
    --nut-height: 6px;
    --fret-rows: minmax(0, 0.88fr) var(--nut-height)
      repeat(var(--fret-count), minmax(0, 1fr));
    width: 100%;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.5rem minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    column-gap: 0.35rem;
    row-gap: 0.25rem;
  }

  .string-headers {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    align-items: center;
    padding-inline: 1px;
  }

  .string-header {
    text-align: center;
    font-family: var(--font-mono);
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-text-subtle);
    line-height: 1;
    padding-block: 0.15rem;

    &[data-highlighted='true'] {
      color: var(--color-accent-strong);
    }
  }

  .rail {
    display: grid;
    grid-template-rows: var(--fret-rows);
    border-block: 1px solid transparent;
    min-height: 0;
  }

  .fret-num {
    display: grid;
    place-items: center end;
    padding-inline-end: 0.25rem;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--color-text-subtle);
    line-height: 1;

    &[data-landmark='true'] {
      color: var(--color-text-muted);
      font-weight: 600;
    }

    &[data-out-of-range='true'] {
      opacity: 0.3;
    }
  }

  .open-num {
    opacity: 0.8;
  }

  .neck {
    position: relative;
    container-type: inline-size;
    display: grid;
    grid-template-rows: var(--fret-rows);
    min-height: 0;
    border-radius: 0.75rem;
    background: linear-gradient(
      90deg,
      oklch(22% 0.015 255) 0%,
      var(--color-fretboard-bg) 18%,
      var(--color-fretboard-bg) 82%,
      oklch(19% 0.014 255) 100%
    );
    border: 1px solid var(--color-fretboard-edge);
    box-shadow:
      0 16px 36px -24px oklch(0% 0 0 / 85%),
      0 1px 0 oklch(100% 0 0 / 4%) inset;
    overflow: hidden;
  }

  .strings-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 1;
  }

  .string-line {
    position: absolute;
    inset-block: 0;
    transform: translateX(-50%);
    background: linear-gradient(
      90deg,
      oklch(100% 0 0 / 28%),
      var(--color-string-plain) 45%,
      oklch(0% 0 0 / 35%)
    );
    opacity: 0.78;

    &[data-wound='true'] {
      background: linear-gradient(
        90deg,
        oklch(92% 0.04 75 / 45%),
        var(--color-string-wound) 48%,
        oklch(0% 0 0 / 40%)
      );
      opacity: 0.85;
    }

    &[data-highlighted='true'] {
      background: var(--color-accent);
      opacity: 0.95;
      box-shadow: 0 0 8px oklch(from var(--color-accent) l c h / 65%);
    }

    &[data-inactive='true'] {
      opacity: 0.28;
    }
  }

  .open-row {
    position: relative;
    z-index: 3;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    min-height: 0;
    background: oklch(17% 0.014 260 / 80%);
  }

  .nut {
    position: relative;
    z-index: 2;
    background: linear-gradient(
      180deg,
      oklch(92% 0.02 85) 0%,
      var(--color-nut) 55%,
      oklch(68% 0.02 80) 100%
    );
    box-shadow: 0 2px 4px oklch(0% 0 0 / 55%);
  }

  .open-row[data-out-of-range='true']::after,
  .fret-row[data-out-of-range='true']::after {
    content: '';
    position: absolute;
    inset: 0;
    background: oklch(12% 0.012 260 / 50%);
    pointer-events: none;
    z-index: 4;
  }

  .fret-row {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    min-height: 0;
    border-bottom: 2px solid var(--color-fret-wire);

    &:last-child {
      border-bottom: 0;
    }
  }

  .inlay {
    position: absolute;
    top: 50%;
    width: clamp(0.6rem, 3.1cqi, 0.85rem);
    aspect-ratio: 1;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    background: radial-gradient(
      circle at 35% 35%,
      oklch(92% 0.01 85 / 35%),
      var(--color-inlay)
    );
    pointer-events: none;
    z-index: 0;
  }

  .cell {
    position: relative;
    z-index: 3;
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      outline-offset: -3px;
      border-radius: 0.35rem;
    }

    &:not(:disabled):hover::before {
      content: '';
      position: absolute;
      width: clamp(1.6rem, 8.5cqi, 2.2rem);
      aspect-ratio: 1;
      border-radius: 50%;
      background: oklch(100% 0 0 / 8%);
      pointer-events: none;
    }

    &:not(:disabled):active::before {
      content: '';
      position: absolute;
      width: clamp(1.6rem, 8.5cqi, 2.2rem);
      aspect-ratio: 1;
      border-radius: 50%;
      background: oklch(from var(--color-accent) l c h / 20%);
      pointer-events: none;
    }
  }

  .open-ring {
    width: clamp(1.05rem, 5.2cqi, 1.35rem);
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1.75px solid oklch(78% 0.015 250 / 55%);
    background: oklch(18% 0.014 260 / 85%);
  }

  .cell[data-inactive='true'] .open-ring {
    opacity: 0.28;
  }

  .marker {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    min-width: clamp(1.7rem, 9.2cqi, 2.15rem);
    height: clamp(1.7rem, 9.2cqi, 2.15rem);
    padding-inline: 0.28rem;
    border-radius: var(--radius-pill);
    font-family: var(--font-sans);
    font-size: clamp(0.68rem, 3.2cqi, 0.82rem);
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    letter-spacing: -0.02em;
    box-shadow: 0 3px 10px oklch(0% 0 0 / 55%);

    &[data-tone='accent'] {
      background: var(--color-accent);
      color: var(--color-accent-ink);
      box-shadow:
        0 0 0 3px oklch(from var(--color-accent) l c h / 24%),
        0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-tone='target'] {
      background: var(--color-text);
      color: var(--color-bg);
      box-shadow:
        0 0 0 3px oklch(from var(--color-text) l c h / 22%),
        0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-tone='correct'] {
      background: var(--color-success);
      color: oklch(16% 0.02 150);
      box-shadow:
        0 0 0 3px oklch(from var(--color-success) l c h / 26%),
        0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-tone='wrong'] {
      background: var(--color-danger);
      color: oklch(16% 0.02 25);
      box-shadow:
        0 0 0 3px oklch(from var(--color-danger) l c h / 28%),
        0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-tone='octave'] {
      background: var(--color-tier-fluent);
      color: oklch(16% 0.02 215);
      box-shadow:
        0 0 0 3px oklch(from var(--color-tier-fluent) l c h / 26%),
        0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-tone='preview'] {
      background: var(--color-surface-elevated);
      color: var(--color-text);
      border: 1.5px solid var(--color-accent);
      box-shadow: 0 3px 10px oklch(0% 0 0 / 55%);
    }
  }

  .heat-dot {
    position: relative;
    z-index: 1;
    width: clamp(1rem, 5.2cqi, 1.42rem);
    aspect-ratio: 1;
    border-radius: 50%;
    transition:
      transform 120ms ease,
      opacity 120ms ease;

    &[data-tier='unseen'] {
      width: clamp(0.72rem, 3.6cqi, 0.96rem);
      background: oklch(26% 0.014 260 / 88%);
      border: 1.5px solid oklch(48% 0.016 260 / 58%);
    }

    &[data-tier='unseen'][data-open='true'] {
      width: clamp(0.95rem, 4.6cqi, 1.24rem);
      background: oklch(18% 0.014 260 / 88%);
      border: 1.75px solid oklch(72% 0.015 250 / 52%);
    }

    &[data-tier='learning'] {
      background: var(--color-tier-learning);
      border: 1.5px solid oklch(86% 0.08 28 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-tier='familiar'] {
      background: var(--color-tier-familiar);
      border: 1.5px solid oklch(92% 0.07 78 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-tier='fluent'] {
      background: var(--color-tier-fluent);
      border: 1.5px solid oklch(92% 0.06 215 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-tier='mastered'] {
      background: var(--color-tier-mastered);
      border: 1.5px solid oklch(94% 0.06 155 / 82%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-due='true'] {
      outline: 2px dashed var(--color-accent-strong);
      outline-offset: 2px;
    }
  }

  .cell[data-dimmed='true'] .heat-dot {
    opacity: 0.22;
  }

  .cell[data-selected='true'] .heat-dot {
    opacity: 1;
    transform: scale(1.16);
    box-shadow:
      0 0 0 2px var(--color-bg),
      0 0 0 4px var(--color-text);
  }

  .cell[data-selected='true'] .heat-dot[data-due='true'] {
    outline-offset: 5px;
  }
</style>
