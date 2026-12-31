<script lang="ts">
  import {
    DOUBLE_INLAY_FRETS,
    MAX_FRET,
    SINGLE_INLAY_FRETS,
    STANDARD_TUNING,
    getFretRowWeights,
    normalizeFretCount,
    positionKey,
    type FretPosition,
    type GuitarStringNumber,
  } from '$lib/music';
  import {
    getSpeedBand,
    type CellMastery,
    type HeatmapViewMode,
    type SpeedBand,
  } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  export type MarkerTone =
    | 'accent'
    | 'target'
    | 'correct'
    | 'wrong'
    | 'revealed'
    | 'octave'
    | 'preview';

  export interface FretMarker {
    readonly position: FretPosition;
    readonly label?: string;
    readonly tone: MarkerTone;
    /** Extra screen-reader context appended to the cell label (e.g. note and role). */
    readonly ariaLabel?: string;
    /** Whether the marker represents a pressed/selected state. Defaults to true. */
    readonly pressed?: boolean;
    /** Gently pulse the marker to draw attention to an error bridge or anchor. */
    readonly pulse?: boolean;
    /** Incrementing key that restarts the pulse animation when the marker is reused. */
    readonly pulseKey?: number;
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
    heatmapView?: HeatmapViewMode;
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
    heatmapView = 'combined',
    highlightedPositions = null,
    selectedPosition = null,
    maxFret: requestedMaxFret = MAX_FRET,
    interactive = true,
    onSelect,
  }: Props = $props();

  /** Single source of truth for rendered rows and grid tracks. */
  const maxFret = $derived(normalizeFretCount(requestedMaxFret));

  const activeStringSet = $derived(
    activeStrings ? new Set(activeStrings) : null,
  );

  const activeBandIndex = $derived.by<number | null>(() => {
    if (!activeStrings || activeStrings.length !== 1) {
      return null;
    }
    const idx = STANDARD_TUNING.findIndex(
      (spec) => spec.stringNumber === activeStrings[0],
    );
    return idx >= 0 ? idx : null;
  });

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

  // The fr weights give the visual taper; the 1.5rem floor keeps every fret a
  // >=24px tap target (WCAG 2.5.8) even on short viewports.
  const fretTracks = $derived(
    getFretRowWeights(maxFret)
      .map((weight) => `minmax(var(--fret-min-track), ${weight}fr)`)
      .join(' '),
  );

  // Nut slots derived from the tuning so positions/gauges never drift from the strings.
  const nutSlots = $derived(
    `linear-gradient(90deg, ${STANDARD_TUNING.map((spec, index) => {
      const center = `${(((index + 0.5) / STANDARD_TUNING.length) * 100).toFixed(3)}%`;
      const half = `${(spec.gaugePx / 2).toFixed(2)}px`;
      return [
        `transparent calc(${center} - ${half})`,
        `var(--nut-slot-color) calc(${center} - ${half})`,
        `var(--nut-slot-color) calc(${center} + ${half})`,
        `transparent calc(${center} + ${half})`,
      ].join(', ');
    }).join(', ')})`,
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

  function cellSpeedBand(heatCell: CellMastery | undefined): SpeedBand {
    if (!heatCell || heatmapView !== 'speed') {
      return 'none';
    }
    return getSpeedBand(heatCell.ewmaResponseMs);
  }

  function cellLabel(
    stringNumber: GuitarStringNumber,
    fret: number,
    heatCell: CellMastery | undefined,
  ): string {
    if (heatCell) {
      if (heatmapView === 'speed') {
        const band = getSpeedBand(heatCell.ewmaResponseMs);
        const speedLabel = i18n.messages.learn.speedBandLabels[band];
        const secondsLabel =
          heatCell.ewmaResponseMs !== null
            ? i18n.messages.learn.seconds(heatCell.ewmaResponseMs)
            : null;
        return i18n.messages.fretboard.speedCellLabel(
          stringNumber,
          fret,
          speedLabel,
          secondsLabel,
          heatCell.isDue,
        );
      }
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
  style:--fret-tracks={fretTracks}
  role="group"
  aria-label={i18n.messages.fretboard.groupLabel}
>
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

  <div class="headstock-cap" aria-hidden="true"></div>

  <div class="rail" aria-hidden="true">
    <span class="fret-num open-num" data-out-of-range={isFretOutOfRange(0)}>
      0
    </span>
    <span class="track-spacer"></span>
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
    {#if activeBandIndex !== null}
      <div
        class="active-string-band"
        data-string={STANDARD_TUNING[activeBandIndex]?.stringNumber}
        style:left={`calc(${(activeBandIndex / STANDARD_TUNING.length) * 100}% + 2px)`}
        aria-hidden="true"
      ></div>
    {/if}

    <div class="strings-layer" aria-hidden="true">
      {#each STANDARD_TUNING as spec, index (spec.stringNumber)}
        <span
          class="string-line"
          data-wound={spec.wound}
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
        data-speed={heatmapView === 'speed' && heatCell
          ? cellSpeedBand(heatCell)
          : undefined}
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
          {#key marker.pulseKey ?? 0}
            <span
              class="marker"
              data-tone={marker.tone}
              data-pulse={marker.pulse ? 'true' : undefined}
            >
              {#if marker.tone === 'wrong'}
                <svg
                  class="marker-cross"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <path d="M3 3l6 6M9 3l-6 6" />
                </svg>
              {:else}
                {marker.label ?? ''}
              {/if}
            </span>
          {/key}
        {:else if heatCell}
          <span
            class="heat-dot"
            data-tier={heatmapView === 'speed' ? undefined : heatCell.tier}
            data-speed={heatmapView === 'speed'
              ? cellSpeedBand(heatCell)
              : undefined}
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

    <div class="nut" style:--nut-slots={nutSlots} aria-hidden="true"></div>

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

        <span class="fret-wire" aria-hidden="true"></span>
      </div>
    {/each}
  </div>

  <div class="side-rail" aria-hidden="true">
    <!-- Track spacers for the open row and nut, keeping ticks aligned with fret rows. -->
    <span class="track-spacer"></span>
    <span class="track-spacer"></span>
    {#each frets as fret (fret)}
      <span class="side-slot" data-out-of-range={isFretOutOfRange(fret)}>
        {#if SINGLE_INLAY_FRETS.has(fret)}
          <span class="side-tick"></span>
        {:else if DOUBLE_INLAY_FRETS.has(fret)}
          <span class="side-tick"></span>
          <span class="side-tick"></span>
        {/if}
      </span>
    {/each}
  </div>

  <div class="body-edge" aria-hidden="true"></div>
</div>

<style>
  .fretboard {
    --nut-height: 7px;
    --nut-slot-color: oklch(28% 0.02 50 / 85%);
    --neck-max-width: 17.5rem;
    /* Minimum fret-row height: 1.5rem keeps every cell a >=24px target. */
    --fret-min-track: 1.5rem;
    /* Open row is intentionally a bit shorter than the (normalized ~1fr) frets. */
    --fret-rows: minmax(var(--fret-min-track), 0.92fr) var(--nut-height)
      var(--fret-tracks);
    flex: 1;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: 1.5rem minmax(0, var(--neck-max-width)) 0.85rem;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    justify-content: center;
    column-gap: 0.3rem;
    row-gap: 0;
  }

  .string-headers {
    grid-column: 2;
    grid-row: 1;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    align-items: center;
    padding-inline: 2px;
    padding-bottom: 0.22rem;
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

  .headstock-cap {
    grid-column: 2;
    grid-row: 2;
    height: 1.05rem;
    background: linear-gradient(
      180deg,
      oklch(14% 0.012 65) 0%,
      oklch(17% 0.014 65) 100%
    );
    border-inline: 2px solid var(--color-fretboard-edge);
    border-top: 1px solid oklch(52% 0.02 75 / 45%);
    border-radius: 0.65rem 0.65rem 0 0;
    pointer-events: none;
  }

  .rail {
    grid-column: 1;
    grid-row: 3;
    display: grid;
    grid-template-rows: var(--fret-rows);
    min-height: 0;
  }

  .side-rail {
    grid-column: 3;
    grid-row: 3;
    display: grid;
    grid-template-rows: var(--fret-rows);
    min-height: 0;
    pointer-events: none;
  }

  .side-slot {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.24rem;

    &[data-out-of-range='true'] {
      opacity: 0.25;
    }
  }

  .side-tick {
    width: 0.42rem;
    height: 0.16rem;
    border-radius: var(--radius-pill);
    background: oklch(78% 0.02 78 / 68%);
  }

  .body-edge {
    grid-column: 2;
    grid-row: 4;
    margin-inline: -0.4rem;
    height: 0.9rem;
    overflow: hidden;
    position: relative;
    pointer-events: none;

    &::before {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 0;
      height: 2.3rem;
      border-radius: 50% 50% 0 0 / 100% 100% 0 0;
      border-top: 1px solid oklch(54% 0.02 75 / 42%);
      background: radial-gradient(
        ellipse 62% 85% at 50% 100%,
        oklch(12% 0.012 60 / 95%) 0%,
        oklch(20% 0.015 68 / 84%) 68%,
        transparent 100%
      );
    }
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
    grid-column: 2;
    grid-row: 3;
    position: relative;
    isolation: isolate;
    container-type: inline-size;
    display: grid;
    grid-template-rows: var(--fret-rows);
    min-height: 0;
    border-inline: 2px solid var(--color-fretboard-edge);
    border-radius: 0 0 0.45rem 0.45rem;
    background:
      linear-gradient(
        90deg,
        oklch(12% 0.012 60 / 60%) 0%,
        oklch(24% 0.018 70 / 95%) 34%,
        oklch(27% 0.02 72 / 98%) 50%,
        oklch(23% 0.018 70 / 95%) 66%,
        oklch(11% 0.012 60 / 68%) 100%
      ),
      linear-gradient(
        180deg,
        var(--color-fretboard-bg) 0%,
        oklch(17% 0.014 62) 100%
      );
    box-shadow:
      0 18px 34px -18px oklch(0% 0 0 / 88%),
      -1px 0 0 oklch(100% 0 0 / 12%) inset,
      1px 0 0 oklch(100% 0 0 / 8%) inset;
    overflow: hidden;
  }

  .strings-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 2;
  }

  .active-string-band {
    position: absolute;
    inset-block: 0;
    width: calc(100% / 6 - 4px);
    pointer-events: none;
    z-index: 1;
    background: linear-gradient(
      180deg,
      oklch(from var(--color-accent) l c h / 9%) 0%,
      oklch(from var(--color-accent) l c h / 6%) 100%
    );
    border-inline: 1px solid oklch(from var(--color-accent) l c h / 18%);
  }

  .string-line {
    --wound-tex: repeating-linear-gradient(
      12deg,
      oklch(100% 0.03 75 / 34%) 0px,
      oklch(100% 0.03 75 / 34%) 1px,
      oklch(18% 0.03 45 / 38%) 1px,
      oklch(18% 0.03 45 / 38%) 2.5px
    );
    --accent-cylinder: linear-gradient(
      90deg,
      oklch(from var(--color-accent) calc(l + 0.14) c h) 0%,
      var(--color-accent) 42%,
      oklch(from var(--color-accent) calc(l - 0.3) c h) 100%
    );
    --wound-accent: var(--wound-tex), var(--accent-cylinder);
    position: absolute;
    inset-block: 0;
    transform: translateX(-50%);
    background: linear-gradient(
      90deg,
      oklch(97% 0.01 250 / 92%) 0%,
      var(--color-string-plain) 38%,
      oklch(42% 0.015 250) 100%
    );
    box-shadow:
      2px 0 3px oklch(0% 0 0 / 55%),
      3px 0 7px oklch(0% 0 0 / 30%);
    opacity: 0.92;

    &[data-wound='true'] {
      background:
        var(--wound-tex),
        linear-gradient(
          90deg,
          oklch(92% 0.05 76) 0%,
          var(--color-string-wound) 46%,
          oklch(34% 0.04 52) 100%
        );
      opacity: 0.95;
    }

    &[data-highlighted='true'] {
      background: var(--accent-cylinder);
      opacity: 1;
      box-shadow:
        0 0 9px oklch(from var(--color-accent) l c h / 78%),
        2px 0 4px oklch(0% 0 0 / 48%);
    }

    &[data-wound='true'][data-highlighted='true'] {
      background: var(--wound-accent);
    }

    &[data-inactive='true'] {
      opacity: 0.28;
      box-shadow: 1px 0 2px oklch(0% 0 0 / 28%);
    }
  }

  .open-row {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    min-height: 0;
    background: linear-gradient(
      180deg,
      oklch(13% 0.012 65 / 90%) 0%,
      oklch(16% 0.014 65 / 96%) 100%
    );
  }

  .nut {
    position: relative;
    z-index: 1;
    border-radius: 2px;
    background:
      var(--nut-slots, none),
      linear-gradient(
        180deg,
        oklch(96% 0.024 88) 0%,
        var(--color-nut) 52%,
        oklch(68% 0.03 75) 100%
      );
    box-shadow:
      0 4px 7px -1px oklch(0% 0 0 / 72%),
      0 -2px 5px oklch(0% 0 0 / 55%),
      0 1px 0 oklch(100% 0 0 / 45%) inset;
  }

  .open-row[data-out-of-range='true']::after,
  .fret-row[data-out-of-range='true']::after {
    content: '';
    position: absolute;
    inset: 0;
    background: oklch(10% 0.012 60 / 55%);
    pointer-events: none;
    z-index: 4;
  }

  .fret-row {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    min-height: 0;
  }

  /* Sits fully inside its row (at the bottom edge) so out-of-range dimming
     never splits a wire, and the last wire closes the neck. */
  .fret-wire {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3.5px;
    pointer-events: none;
    z-index: 1;
    background: linear-gradient(
      180deg,
      oklch(44% 0.012 70) 0%,
      oklch(92% 0.01 80) 35%,
      var(--color-fret-wire) 65%,
      oklch(26% 0.012 65) 100%
    );
    box-shadow:
      0 3px 4px -1px oklch(0% 0 0 / 68%),
      0 -1px 1px oklch(0% 0 0 / 32%);
  }

  .inlay {
    position: absolute;
    top: 50%;
    width: clamp(0.58rem, 3.2cqi, 0.8rem);
    aspect-ratio: 1;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    background: radial-gradient(
      circle at 32% 28%,
      oklch(90% 0.01 82 / 62%) 0%,
      var(--color-inlay) 62%,
      oklch(46% 0.015 70 / 42%) 100%
    );
    box-shadow: 0 0 0 1px oklch(0% 0 0 / 52%);
    pointer-events: none;
    z-index: 0;
  }

  /* Decorative inlays must not compete with heat-map data dots. */
  .fretboard[data-heatmap='true'] .inlay {
    opacity: 0.4;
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

    &:has(.marker) {
      z-index: 5;
    }

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      outline-offset: -3px;
      border-radius: 0.35rem;
      /* Dark halo either side of the inset ring so it stays distinct from
         bright fret wires and strings. */
      box-shadow: inset 0 0 0 5px oklch(0% 0 0 / 60%);
    }

    &:not(:disabled):hover::before {
      content: '';
      position: absolute;
      width: clamp(1.5rem, 8.2cqi, 2.1rem);
      aspect-ratio: 1;
      border-radius: 50%;
      background: oklch(100% 0 0 / 14%);
      pointer-events: none;
    }

    &:not(:disabled):active::before {
      content: '';
      position: absolute;
      width: clamp(1.5rem, 8.2cqi, 2.1rem);
      aspect-ratio: 1;
      border-radius: 50%;
      background: oklch(from var(--color-accent) l c h / 20%);
      pointer-events: none;
    }
  }

  .open-ring {
    width: clamp(1rem, 5cqi, 1.3rem);
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1.6px solid oklch(86% 0.02 80 / 62%);
    background: oklch(14% 0.014 65 / 84%);
  }

  .cell[data-inactive='true'] .open-ring {
    opacity: 0.28;
  }

  .marker {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    min-width: clamp(1.5rem, 8.8cqi, 2.05rem);
    height: clamp(1.5rem, 8.8cqi, 2.05rem);
    padding-inline: 0.26rem;
    border-radius: var(--radius-pill);
    font-family: var(--font-sans);
    font-size: clamp(0.66rem, 3.1cqi, 0.8rem);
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
      width: clamp(1.38rem, 7.6cqi, 1.85rem);
      min-width: clamp(1.38rem, 7.6cqi, 1.85rem);
      height: clamp(1.38rem, 7.6cqi, 1.85rem);
      padding-inline: 0;
      border-radius: 50%;
      background: oklch(23% 0.045 25);
      color: var(--color-danger-strong);
      border: 1.5px solid var(--color-danger);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 50%);
    }

    &[data-tone='revealed'] {
      background: var(--color-bg);
      color: var(--color-accent-strong);
      border: 2.5px solid var(--color-accent);
      box-shadow:
        0 0 0 3px oklch(from var(--color-accent) l c h / 26%),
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
      border: 1.5px dashed oklch(from var(--color-accent) l c h / 82%);
      box-shadow: 0 3px 10px oklch(0% 0 0 / 55%);
    }

    &[data-pulse='true'] {
      animation: marker-pulse 700ms ease-out 2;
    }
  }

  .marker-cross {
    width: clamp(0.62rem, 3.6cqi, 0.84rem);
    height: clamp(0.62rem, 3.6cqi, 0.84rem);
    display: block;
  }

  @keyframes marker-pulse {
    0%,
    100% {
      transform: scale(1);
    }

    45% {
      transform: scale(1.14);
    }
  }

  .heat-dot {
    position: relative;
    z-index: 1;
    width: clamp(0.92rem, 5cqi, 1.35rem);
    aspect-ratio: 1;
    border-radius: 50%;
    transition:
      transform 120ms ease,
      opacity 120ms ease;

    &[data-tier='unseen'] {
      width: clamp(0.66rem, 3.4cqi, 0.9rem);
      background: oklch(22% 0.012 65 / 88%);
      border: 1.5px solid oklch(66% 0.018 75 / 85%);
    }

    &[data-tier='unseen'][data-open='true'] {
      width: clamp(0.9rem, 4.4cqi, 1.18rem);
      background: oklch(16% 0.012 65 / 88%);
      border: 1.75px solid oklch(74% 0.016 78 / 70%);
    }

    &[data-tier='learning'] {
      background: var(--color-tier-learning);
      border: 1.5px solid
        oklch(from var(--color-tier-learning) 86% 0.07 h / 78%);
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

    &[data-speed='none'] {
      width: clamp(0.66rem, 3.4cqi, 0.9rem);
      background: oklch(22% 0.012 65 / 88%);
      border: 1.5px solid oklch(66% 0.018 75 / 85%);
      box-shadow: none;
    }

    &[data-speed='none'][data-open='true'] {
      width: clamp(0.9rem, 4.4cqi, 1.18rem);
      background: oklch(16% 0.012 65 / 88%);
      border: 1.75px solid oklch(74% 0.016 78 / 70%);
    }

    &[data-speed='crisp'] {
      width: clamp(0.92rem, 5cqi, 1.35rem);
      background: var(--color-speed-crisp);
      border: 1.5px solid oklch(94% 0.06 160 / 82%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-speed='steady'] {
      width: clamp(0.92rem, 5cqi, 1.35rem);
      background: var(--color-speed-steady);
      border: 1.5px solid oklch(92% 0.06 215 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-speed='hesitant'] {
      width: clamp(0.92rem, 5cqi, 1.35rem);
      background: var(--color-speed-hesitant);
      border: 1.5px solid oklch(92% 0.07 80 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-speed='slow'] {
      width: clamp(0.92rem, 5cqi, 1.35rem);
      background: var(--color-speed-slow);
      border: 1.5px solid oklch(86% 0.08 28 / 78%);
      box-shadow: 0 2px 8px oklch(0% 0 0 / 48%);
    }

    &[data-due='true'] {
      outline: 2px dashed var(--color-accent-strong);
      outline-offset: 2px;
    }
  }

  .cell[data-dimmed='true'] .heat-dot {
    opacity: 0.45;
  }

  .cell[data-selected='true'] .heat-dot {
    opacity: 1;
    transform: scale(1.16);
    box-shadow:
      0 0 0 2px oklch(12% 0.012 60),
      0 0 0 4px var(--color-text);
  }

  .cell[data-selected='true'] .heat-dot[data-due='true'] {
    outline-offset: 3px;
  }

  .cell[data-selected='true'] .marker {
    box-shadow:
      0 0 0 2px oklch(12% 0.012 60),
      0 0 0 4px var(--color-text),
      0 3px 10px oklch(0% 0 0 / 55%);
  }

  .cell[data-due='true'] .marker[data-tone='correct'] {
    outline: 2px dashed var(--color-accent-strong);
    outline-offset: 2px;
  }

  .cell[data-selected='true'][data-due='true'] .marker[data-tone='correct'] {
    outline-offset: 5px;
  }

  @media (min-width: 52rem) {
    .fretboard {
      --neck-max-width: 21rem;
    }

    .headstock-cap {
      height: 1.3rem;
    }
  }

  /* Short viewports: give the height back to the fret rows. */
  @media (max-height: 43rem) {
    .headstock-cap {
      height: 0.55rem;
    }

    .body-edge {
      height: 0.5rem;
    }
  }

  /* Windows High Contrast etc.: gradients and shadows are dropped, so redraw
     the essential structure with system colors. */
  @media (forced-colors: active) {
    .string-line,
    .fret-wire,
    .nut {
      background: CanvasText;
      box-shadow: none;
    }

    .string-line[data-highlighted='true'],
    .string-line[data-wound='true'][data-highlighted='true'] {
      background: Highlight;
    }

    .inlay,
    .side-tick {
      background: GrayText;
    }

    .marker {
      background: Canvas;
      color: CanvasText;
      border: 1.5px solid CanvasText;
    }

    .marker[data-tone='accent'] {
      border: 2px solid Highlight;
      outline: 1px solid Highlight;
    }

    .marker[data-tone='correct'] {
      background: Highlight;
      color: HighlightText;
      border: 2px solid Highlight;
    }

    .cell[data-due='true'] .marker[data-tone='correct'] {
      outline: 2px dashed Highlight;
      outline-offset: 2px;
    }

    .marker[data-tone='octave'] {
      border: 2px dotted Highlight;
    }

    .marker[data-tone='preview'] {
      border-style: dashed;
    }

    .cell[data-selected='true'] .marker {
      outline: 2.5px solid Highlight;
      outline-offset: 2px;
    }

    .cell[data-selected='true'][data-due='true'] .marker[data-tone='correct'] {
      outline: 3px dashed Highlight;
      outline-offset: 4px;
    }

    .heat-dot {
      background: Canvas;
      border: 1.5px solid CanvasText;
      box-shadow: none;

      &[data-tier='mastered'],
      &[data-speed='crisp'] {
        background: Highlight;
        border-color: Highlight;
      }

      &[data-tier='fluent'],
      &[data-speed='steady'] {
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

      &[data-due='true'] {
        outline: 2px dashed Highlight;
      }
    }

    .cell[data-selected='true'] .heat-dot {
      outline: 2.5px solid Highlight;
      outline-offset: 2px;
    }

    .cell[data-selected='true'] .heat-dot[data-due='true'] {
      outline: 3px dashed Highlight;
      outline-offset: 3px;
    }

    .string-header[data-highlighted='true'] {
      color: Highlight;
    }

    .open-row[data-out-of-range='true']::after,
    .fret-row[data-out-of-range='true']::after {
      background: transparent;
    }

    .fret-num[data-out-of-range='true'] {
      color: GrayText;
      opacity: 1;
    }

    .side-slot[data-out-of-range='true'] {
      opacity: 1;
    }

    .active-string-band {
      width: calc(100% / 6 - 2px);
      transform: translateX(-1px);
      background: transparent;
      border-inline: 1px dashed Highlight;
    }

    .marker[data-tone='revealed'] {
      background: Canvas;
      color: CanvasText;
      border: 3px double Highlight;
    }

    .marker[data-tone='wrong'] {
      background: Canvas;
      color: CanvasText;
      border: 2px dashed CanvasText;
    }

    .cell[data-dimmed='true'] .heat-dot {
      opacity: 1;
      background: Canvas;
      border-color: GrayText;
    }
  }
</style>
