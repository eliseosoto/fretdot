<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { AudioEngineInfo } from '$lib/audio';
  import {
    MAX_FRET,
    STANDARD_TUNING,
    type GuitarStringNumber,
    type NotationSystem,
  } from '$lib/music';
  import {
    resolveCandidateNotes,
    type AccidentalFilter,
    type DrillConfig,
  } from '$lib/practice';

  interface Props {
    open: boolean;
    notation: NotationSystem;
    drillConfig: DrillConfig;
    engines: readonly AudioEngineInfo[];
    activeEngineId: string;
    muted: boolean;
    versionLabel: string;
    buildSha: string;
    onClose: () => void;
    onChangeNotation: (notation: NotationSystem) => void;
    onChangeDrillConfig: (config: DrillConfig) => void;
    onSelectEngine: (id: string) => void;
    onToggleMute: () => void;
    onResetDefaults: () => void;
  }

  let {
    open,
    notation,
    drillConfig,
    engines,
    activeEngineId,
    muted,
    versionLabel,
    buildSha,
    onClose,
    onChangeNotation,
    onChangeDrillConfig,
    onSelectEngine,
    onToggleMute,
    onResetDefaults,
  }: Props = $props();

  const FRET_OPTIONS = Array.from({ length: MAX_FRET + 1 }, (_, i) => i);
  const ACCIDENTAL_OPTIONS: readonly {
    readonly id: AccidentalFilter;
    readonly label: string;
  }[] = [
    { id: 'all', label: 'All' },
    { id: 'natural', label: 'Natural' },
    { id: 'sharp', label: 'Sharp #' },
    { id: 'flat', label: 'Flat ♭' },
  ];

  let rangeNotice = $state<string | null>(null);
  let pointerDownOutside = false;

  const syncDialog: Attachment<HTMLDialogElement> = (el) => {
    if (open) {
      if (typeof el.showModal === 'function') {
        if (!el.open) {
          el.showModal();
        }
      } else {
        el.setAttribute('open', '');
      }
    } else if (typeof el.close === 'function') {
      if (el.open) {
        el.close();
      }
    } else {
      el.removeAttribute('open');
    }
  };

  const unmountClose: Attachment<HTMLDialogElement> = (el) => {
    return () => {
      if (el.open && typeof el.close === 'function') {
        el.close();
      }
    };
  };

  function isPointOutsideDialog(
    el: HTMLDialogElement,
    event: PointerEvent,
  ): boolean {
    const rect = el.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }

  function supportsNativeClosedBy(): boolean {
    return (
      typeof HTMLDialogElement !== 'undefined' &&
      'closedBy' in HTMLDialogElement.prototype
    );
  }

  function applyDrillConfig(next: DrillConfig): void {
    if (resolveCandidateNotes(next).length === 0) {
      rangeNotice = 'No natural notes in that range — showing All.';
      onChangeDrillConfig({ ...next, accidentals: 'all' });
      return;
    }
    rangeNotice = null;
    onChangeDrillConfig(next);
  }

  function handleToggleString(stringNumber: GuitarStringNumber): void {
    const exists = drillConfig.strings.includes(stringNumber);
    if (exists && drillConfig.strings.length <= 1) {
      return;
    }
    const nextStrings = STANDARD_TUNING.map((spec) => spec.stringNumber).filter(
      (num) =>
        num === stringNumber ? !exists : drillConfig.strings.includes(num),
    );
    applyDrillConfig({ ...drillConfig, strings: nextStrings });
  }

  function handleMinFretChange(event: Event): void {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    const minFret = Math.max(0, Math.min(MAX_FRET, Math.trunc(value)));
    const maxFret = Math.max(minFret, drillConfig.maxFret);
    applyDrillConfig({ ...drillConfig, minFret, maxFret });
  }

  function handleMaxFretChange(event: Event): void {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    const maxFret = Math.max(0, Math.min(MAX_FRET, Math.trunc(value)));
    const minFret = Math.min(drillConfig.minFret, maxFret);
    applyDrillConfig({ ...drillConfig, minFret, maxFret });
  }

  function handleSelectAccidentals(accidentals: AccidentalFilter): void {
    applyDrillConfig({ ...drillConfig, accidentals });
  }

  function handleClose(): void {
    rangeNotice = null;
    onClose();
  }

  function handlePointerDown(event: PointerEvent): void {
    if (supportsNativeClosedBy()) {
      pointerDownOutside = false;
      return;
    }
    const el = event.currentTarget as HTMLDialogElement;
    pointerDownOutside = event.target === el && isPointOutsideDialog(el, event);
  }

  function handlePointerUp(event: PointerEvent): void {
    if (!pointerDownOutside || supportsNativeClosedBy()) {
      pointerDownOutside = false;
      return;
    }
    pointerDownOutside = false;
    const el = event.currentTarget as HTMLDialogElement;
    if (event.target === el && isPointOutsideDialog(el, event)) {
      handleClose();
    }
  }

  function handleDialogClose(): void {
    rangeNotice = null;
    if (open) {
      onClose();
    }
  }

  function handleDialogCancel(event: Event): void {
    event.preventDefault();
    handleClose();
  }

  function handleReset(): void {
    rangeNotice = null;
    onResetDefaults();
  }
</script>

<dialog
  {@attach syncDialog}
  {@attach unmountClose}
  class="settings-dialog"
  aria-labelledby="settings-title"
  closedby="any"
  onpointerdown={handlePointerDown}
  onpointerup={handlePointerUp}
  onclose={handleDialogClose}
  oncancel={handleDialogCancel}
>
  <div class="dialog-shell">
    <header class="dialog-header">
      <h2 id="settings-title">Settings</h2>
      <button
        type="button"
        class="icon-btn"
        aria-label="Close settings"
        onclick={handleClose}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </header>

    <div class="dialog-body">
      <section class="section" aria-labelledby="settings-notation-label">
        <div class="section-head">
          <h3 id="settings-notation-label">Notation</h3>
        </div>
        <div class="segmented" role="group" aria-label="Notation system">
          <button
            type="button"
            class="seg-btn"
            aria-pressed={notation === 'english'}
            onclick={() => onChangeNotation('english')}
          >
            EN (C, D, E)
          </button>
          <button
            type="button"
            class="seg-btn"
            aria-pressed={notation === 'solfege'}
            onclick={() => onChangeNotation('solfege')}
          >
            Solfège (Do, Re, Mi)
          </button>
        </div>
      </section>

      <section class="section" aria-labelledby="settings-strings-label">
        <div class="section-head">
          <h3 id="settings-strings-label">Active strings</h3>
          <span class="meta-hint">Drills only · min 1</span>
        </div>
        {#snippet stringToggle(
          stringNumber: GuitarStringNumber,
          isSelected: boolean,
          isOnlySelected: boolean,
        )}
          <button
            type="button"
            class="string-btn"
            aria-pressed={isSelected}
            aria-label={`String ${stringNumber}`}
            disabled={isOnlySelected}
            onclick={() => handleToggleString(stringNumber)}
          >
            {stringNumber}
          </button>
        {/snippet}
        <div class="strings-row" role="group" aria-label="Active drill strings">
          {#each STANDARD_TUNING as spec (spec.stringNumber)}
            {@render stringToggle(
              spec.stringNumber,
              drillConfig.strings.includes(spec.stringNumber),
              drillConfig.strings.length === 1 &&
                drillConfig.strings.includes(spec.stringNumber),
            )}
          {/each}
        </div>
      </section>

      <section class="section" aria-labelledby="settings-frets-label">
        <div class="section-head">
          <h3 id="settings-frets-label">Fret range</h3>
          <span class="meta-pill">
            {drillConfig.minFret}–{drillConfig.maxFret}
          </span>
        </div>
        <div class="range-grid">
          <label class="field">
            <span class="field-label">From fret</span>
            <select
              class="select"
              value={drillConfig.minFret}
              onchange={handleMinFretChange}
            >
              {#each FRET_OPTIONS as fret (fret)}
                <option value={fret}>
                  {fret === 0 ? '0 (Open)' : `Fret ${fret}`}
                </option>
              {/each}
            </select>
          </label>
          <label class="field">
            <span class="field-label">To fret</span>
            <select
              class="select"
              value={drillConfig.maxFret}
              onchange={handleMaxFretChange}
            >
              {#each FRET_OPTIONS as fret (fret)}
                <option value={fret}>
                  {fret === 0 ? '0 (Open)' : `Fret ${fret}`}
                </option>
              {/each}
            </select>
          </label>
        </div>
      </section>

      <section class="section" aria-labelledby="settings-accidentals-label">
        <div class="section-head">
          <h3 id="settings-accidentals-label">Accidentals</h3>
        </div>
        <div
          class="accidentals-grid"
          role="group"
          aria-label="Accidentals filter"
        >
          {#each ACCIDENTAL_OPTIONS as option (option.id)}
            <button
              type="button"
              class="seg-btn"
              aria-pressed={drillConfig.accidentals === option.id}
              onclick={() => handleSelectAccidentals(option.id)}
            >
              {option.label}
            </button>
          {/each}
        </div>
        {#if rangeNotice}
          <p class="notice" role="status">{rangeNotice}</p>
        {/if}
      </section>

      <section class="section" aria-labelledby="settings-audio-label">
        <div class="section-head">
          <h3 id="settings-audio-label">Audio engine</h3>
          <button
            type="button"
            class="mute-pill"
            aria-pressed={muted}
            onclick={onToggleMute}
          >
            {muted ? 'Muted' : 'Sound on'}
          </button>
        </div>
        <div class="engine-list" role="group" aria-label="Choose audio engine">
          {#each engines as engine (engine.id)}
            <button
              type="button"
              class="engine-card"
              aria-pressed={engine.id === activeEngineId}
              onclick={() => onSelectEngine(engine.id)}
            >
              <span class="engine-title">{engine.label}</span>
              <span class="engine-desc">{engine.description}</span>
            </button>
          {/each}
        </div>
      </section>
    </div>

    <footer class="dialog-footer">
      <div class="about">
        <span class="about-label">Build</span>
        <span class="about-value selectable">
          {versionLabel} · {buildSha}
        </span>
      </div>
      <button type="button" class="reset-btn" onclick={handleReset}>
        Reset defaults
      </button>
    </footer>
  </div>
</dialog>

<style>
  .settings-dialog {
    padding: 0;
    margin: auto;
    width: min(calc(100% - 1.5rem), 26rem);
    max-height: min(calc(100dvh - 2rem), 42rem);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface-elevated);
    color: var(--color-text);
    box-shadow: var(--shadow-toast);
    overflow: hidden;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    opacity: 0;
    transform: translateY(0.75rem) scale(0.98);
    transition:
      opacity 180ms ease,
      transform 180ms ease,
      display 180ms allow-discrete;
  }

  .settings-dialog::backdrop {
    background: oklch(8% 0.01 260 / 0%);
    backdrop-filter: blur(0px);
    transition:
      background-color 180ms ease,
      backdrop-filter 180ms ease,
      display 180ms allow-discrete;
  }

  .settings-dialog[open] {
    display: flex;
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .settings-dialog[open]::backdrop {
    background: oklch(8% 0.01 260 / 68%);
    backdrop-filter: blur(4px);
  }

  @starting-style {
    .settings-dialog[open] {
      opacity: 0;
      transform: translateY(0.75rem) scale(0.98);
    }

    .settings-dialog[open]::backdrop {
      background: oklch(8% 0.01 260 / 0%);
      backdrop-filter: blur(0px);
    }
  }

  .dialog-shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    flex: 1;
    min-height: 0;
  }

  .dialog-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-4) var(--space-4) var(--space-3);
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  h2 {
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .icon-btn {
    width: 2rem;
    height: 2rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    color: var(--color-text-muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      border-color 140ms ease;

    &:hover {
      color: var(--color-text);
      border-color: var(--color-border);
    }
  }

  .dialog-body {
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    overflow-y: auto;
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  h3 {
    font-size: 0.8rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
  }

  .meta-hint {
    font-size: 0.72rem;
    color: var(--color-text-subtle);
  }

  .meta-pill {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 30%);
    border-radius: var(--radius-pill);
    padding: 0.1rem 0.48rem;
    line-height: 1.25;
  }

  .segmented {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.2rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .accidentals-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.2rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .seg-btn {
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.76rem;
    font-weight: 600;
    line-height: 1.2;
    padding: 0.46rem 0.35rem;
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

  .strings-row {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .string-btn {
    height: 2.35rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-family: var(--font-mono);
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-accent-soft);
      border-color: oklch(from var(--color-accent) l c h / 55%);
      color: var(--color-accent-strong);
    }

    &:disabled {
      cursor: default;
      opacity: 0.92;
    }

    &:not([aria-pressed='true']):hover {
      border-color: var(--color-border);
      color: var(--color-text);
    }
  }

  .range-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .field-label {
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-text-subtle);
  }

  .select {
    width: 100%;
    height: 2.25rem;
    padding-inline: 0.6rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-text);
    font-family: var(--font-sans);
    font-size: 0.82rem;
    font-weight: 500;
    color-scheme: dark;
  }

  .notice {
    font-size: 0.76rem;
    line-height: 1.35;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 30%);
    border-radius: var(--radius-sm);
    padding: 0.4rem 0.6rem;
  }

  .mute-pill {
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.22rem 0.58rem;
    cursor: pointer;
    touch-action: manipulation;

    &[aria-pressed='true'] {
      background: var(--color-danger-soft);
      border-color: oklch(from var(--color-danger) l c h / 35%);
      color: var(--color-danger-strong);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
      border-color: var(--color-border);
    }
  }

  .engine-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .engine-card {
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    padding: 0.6rem 0.75rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      border-color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-accent-soft);
      border-color: oklch(from var(--color-accent) l c h / 55%);
    }

    &:not([aria-pressed='true']):hover {
      border-color: var(--color-border);
    }
  }

  .engine-title {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .engine-desc {
    font-size: 0.75rem;
    line-height: 1.35;
    color: var(--color-text-muted);
  }

  .dialog-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4) var(--space-4);
    border-top: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .about {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .about-label {
    font-size: 0.72rem;
    color: var(--color-text-subtle);
  }

  .about-value {
    font-family: var(--font-mono);
    font-size: 0.74rem;
    color: var(--color-text-muted);
  }

  .selectable {
    -webkit-user-select: text;
    user-select: text;
  }

  .reset-btn {
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.4rem 0.72rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease;

    &:hover {
      background: var(--color-surface);
      color: var(--color-text);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .settings-dialog {
      transform: none;
      transition: none;
    }

    .settings-dialog::backdrop {
      transition: none;
    }
  }
</style>
