<script lang="ts">
  import { AudioPlayer } from '$lib/audio';
  import { APP_NAME, formatVersion } from '$lib/meta';
  import {
    formatPitchClass,
    getNoteAt,
    type FretPosition,
    type NotationSystem,
  } from '$lib/music';
  import AudioControls from './components/AudioControls.svelte';
  import Fretboard, { type FretMarker } from './components/Fretboard.svelte';
  import NoteReadout from './components/NoteReadout.svelte';
  import UpdateToast from './components/UpdateToast.svelte';

  const versionLabel = formatVersion(__APP_VERSION__);
  const audioPlayer = new AudioPlayer();
  const engines = audioPlayer.listEngines();

  let notation = $state<NotationSystem>('english');
  let selectedPosition = $state<FretPosition | null>(null);
  let activeEngineId = $state(audioPlayer.getEngineId());
  let muted = $state(audioPlayer.isMuted());

  $effect(() => () => {
    audioPlayer.dispose();
  });

  const selectedNote = $derived(
    selectedPosition
      ? getNoteAt(selectedPosition.stringNumber, selectedPosition.fret)
      : null,
  );

  const markers = $derived<FretMarker[]>(
    selectedNote
      ? [
          {
            position: selectedNote.position,
            label: formatPitchClass(selectedNote.pitchClass, notation, 'sharp'),
            tone: 'accent',
          },
        ]
      : [],
  );

  function handleSelect(position: FretPosition): void {
    selectedPosition = position;
    const note = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(note.frequencyHz);
  }

  function handleClear(): void {
    selectedPosition = null;
  }

  function handleReplay(): void {
    if (selectedNote) {
      audioPlayer.playFrequency(selectedNote.frequencyHz);
    }
  }

  function handleSelectEngine(id: string): void {
    audioPlayer.setEngine(id);
    activeEngineId = id;
    if (selectedNote && !muted) {
      audioPlayer.playFrequency(selectedNote.frequencyHz);
    }
  }

  function handleToggleMute(): void {
    muted = !muted;
    audioPlayer.setMuted(muted);
  }
</script>

<main class="workspace">
  <aside class="panel">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="28" height="28" fill="none">
            <rect width="64" height="64" rx="16" fill="#181b22" />
            <rect
              x="14"
              y="9"
              width="36"
              height="46"
              rx="4"
              fill="#222631"
              stroke="#363d4e"
              stroke-width="1.5"
            />
            <rect
              x="14"
              y="12"
              width="36"
              height="3"
              fill="#cbd5e1"
              opacity="0.9"
            />
            <line
              x1="14"
              y1="25"
              x2="50"
              y2="25"
              stroke="#475569"
              stroke-width="1.5"
            />
            <line
              x1="14"
              y1="37"
              x2="50"
              y2="37"
              stroke="#475569"
              stroke-width="1.5"
            />
            <line
              x1="14"
              y1="49"
              x2="50"
              y2="49"
              stroke="#475569"
              stroke-width="1.5"
            />
            <line
              x1="23"
              y1="9"
              x2="23"
              y2="55"
              stroke="#94a3b8"
              stroke-width="1.75"
            />
            <line
              x1="32"
              y1="9"
              x2="32"
              y2="55"
              stroke="#94a3b8"
              stroke-width="1.4"
            />
            <line
              x1="41"
              y1="9"
              x2="41"
              y2="55"
              stroke="#cbd5e1"
              stroke-width="1.1"
            />
            <circle cx="32" cy="31" r="8" fill="#f59e0b" opacity="0.24" />
            <circle cx="32" cy="31" r="5" fill="#f59e0b" />
          </svg>
        </span>
        <div class="brand-text">
          <h1>{APP_NAME}</h1>
          <span class="version-pill">{versionLabel}</span>
        </div>
      </div>

      <div class="notation-toggle" role="group" aria-label="Notation system">
        <button
          type="button"
          class="toggle-btn"
          aria-pressed={notation === 'english'}
          onclick={() => (notation = 'english')}
        >
          EN
        </button>
        <button
          type="button"
          class="toggle-btn"
          aria-pressed={notation === 'solfege'}
          onclick={() => (notation = 'solfege')}
        >
          Solfège
        </button>
      </div>
    </header>

    <div class="desktop-intro">
      <p class="tagline">Learn every note on the guitar fretboard</p>
      <ul class="status-pills" aria-label="App status">
        <li class="pill pill-success">
          <span class="dot" aria-hidden="true"></span>
          Offline-ready PWA
        </li>
        <li class="pill">Standard tuning · 0–12</li>
      </ul>
    </div>

    <AudioControls
      {engines}
      {activeEngineId}
      {muted}
      onSelectEngine={handleSelectEngine}
      onToggleMute={handleToggleMute}
    />

    <NoteReadout
      {selectedNote}
      {notation}
      {muted}
      onReplay={selectedNote ? handleReplay : undefined}
      onClear={selectedNote ? handleClear : undefined}
    />
  </aside>

  <section class="board-stage" aria-label="Interactive fretboard">
    <Fretboard
      {markers}
      highlightedString={selectedNote?.position.stringNumber ?? null}
      onSelect={handleSelect}
    />
  </section>
</main>

<UpdateToast />

<style>
  .workspace {
    width: 100%;
    max-width: 28rem;
    height: 100dvh;
    max-height: 100dvh;
    overflow: hidden;
    margin-inline: auto;
    padding: max(0.6rem, env(safe-area-inset-top)) var(--space-3)
      max(0.6rem, env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    flex-shrink: 0;
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }

  .brand-mark {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 0.5rem;
    box-shadow: 0 6px 18px -8px oklch(78% 0.165 75 / 40%);
  }

  .brand-text {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  h1 {
    font-size: 1.25rem;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: var(--color-text);
  }

  .version-pill {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 500;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(78% 0.165 75 / 32%);
    border-radius: var(--radius-pill);
    padding: 0.16rem 0.48rem;
    line-height: 1.1;
  }

  .notation-toggle {
    display: inline-flex;
    padding: 0.18rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .toggle-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.42rem 0.7rem;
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

  .desktop-intro {
    display: none;
  }

  .board-stage {
    flex: 1;
    min-height: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
  }

  @media (min-width: 52rem) {
    .workspace {
      max-width: 56rem;
      padding: var(--space-6);
      display: grid;
      grid-template-columns: 20rem minmax(0, 26rem);
      justify-content: center;
      align-items: stretch;
      gap: var(--space-8);
    }

    .panel {
      justify-content: center;
      gap: var(--space-4);
    }

    .topbar {
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-4);
    }

    h1 {
      font-size: 1.85rem;
    }

    .desktop-intro {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .tagline {
      font-size: 0.98rem;
      line-height: 1.5;
      color: var(--color-text-muted);
    }

    .status-pills {
      list-style: none;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .pill {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.3rem 0.65rem;
      border-radius: var(--radius-pill);
      background: var(--color-surface);
      border: 1px solid var(--color-border-subtle);
      color: var(--color-text-muted);
      font-size: 0.78rem;
      font-weight: 600;
    }

    .pill-success {
      background: var(--color-success-soft);
      border-color: oklch(76% 0.15 150 / 32%);
      color: var(--color-success);
    }

    .dot {
      width: 0.42rem;
      height: 0.42rem;
      border-radius: 50%;
      background: currentColor;
    }

    .board-stage {
      height: 100%;
    }
  }
</style>
