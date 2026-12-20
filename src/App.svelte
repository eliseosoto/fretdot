<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    AudioPlayer,
    MicPitchInput,
    PitchStabilizer,
    WakeLockManager,
    type MicErrorCode,
    type MicFrame,
    type MicStatus,
    type PitchDetection,
  } from '$lib/audio';
  import type { LocalePreference } from '$lib/i18n';
  import { APP_NAME, formatVersion } from '$lib/meta';
  import {
    MAX_FRET,
    formatPitchClass,
    getNoteAt,
    getPositionsForMidi,
    type FretPosition,
    type NotationSystem,
    type PitchClass,
  } from '$lib/music';
  import {
    INITIAL_SESSION_STATS,
    evaluateFindFret,
    evaluateNameNote,
    generatePrompt,
    updateSessionStats,
    type ActiveDrillMode,
    type AttemptEvent,
    type DrillConfig,
    type DrillFeedback,
    type DrillMode,
    type DrillPrompt,
    type SessionStats,
  } from '$lib/practice';
  import {
    clearPrefs,
    createDefaultPrefs,
    loadPrefs,
    savePrefs,
  } from '$lib/storage';
  import AudioControls from './components/AudioControls.svelte';
  import Fretboard, { type FretMarker } from './components/Fretboard.svelte';
  import MicPanel from './components/MicPanel.svelte';
  import NotePicker from './components/NotePicker.svelte';
  import NoteReadout from './components/NoteReadout.svelte';
  import PromptHeader from './components/PromptHeader.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import UpdateToast from './components/UpdateToast.svelte';
  import { i18n, setLocalePreference } from './state/i18n.svelte';
  import { pwaState } from './state/pwa.svelte';

  const AUTO_ADVANCE_MS = 850;
  const SELF_SOUND_GATE_MS = 700;
  const MIC_WRONG_COOLDOWN_MS = 750;
  const MODE_IDS: readonly DrillMode[] = ['explore', 'find-fret', 'name-note'];

  const versionLabel = formatVersion(__APP_VERSION__);
  const audioPlayer = new AudioPlayer();
  const engines = audioPlayer.listEngines();
  const defaultEngineId = audioPlayer.getEngineId();
  const validEngineIds = engines.map((engine) => engine.id);
  const initialPrefs = loadPrefs({ validEngineIds, defaultEngineId });

  setLocalePreference(initialPrefs.locale);
  audioPlayer.setEngine(initialPrefs.audioEngineId);
  audioPlayer.setMuted(initialPrefs.muted);

  let mode = $state<DrillMode>('explore');
  let localePreference = $state<LocalePreference>(initialPrefs.locale);
  let notation = $state<NotationSystem>(initialPrefs.notation);
  let drillConfig = $state.raw<DrillConfig>(initialPrefs.drillConfig);
  let selectedPosition = $state.raw<FretPosition | null>(null);
  let activeEngineId = $state(initialPrefs.audioEngineId);
  let muted = $state(initialPrefs.muted);
  let micSensitivity = $state(initialPrefs.micSensitivity);
  let settingsOpen = $state(false);

  let currentPrompt = $state.raw<DrillPrompt | null>(null);
  let promptStartedMs = 0;
  let nextPromptId = 1;
  let hadWrongAttempt = $state(false);
  let promptSolved = $state(false);
  let feedback = $state.raw<DrillFeedback | null>(null);
  let drillCorrectPosition = $state.raw<FretPosition | null>(null);
  let drillWrongPosition = $state.raw<FretPosition | null>(null);
  let correctPitchClass = $state<PitchClass | null>(null);
  let wrongPitchClasses = $state.raw<PitchClass[]>([]);
  let stats = $state.raw<SessionStats>(INITIAL_SESSION_STATS);

  let micStatus = $state<MicStatus>('idle');
  let micErrorCode = $state<MicErrorCode | null>(null);
  let micDetection = $state.raw<PitchDetection | null>(null);
  let micHoldProgress = $state(0);
  let micRms = $state(0);
  let micGated = $state(false);
  let lastMicWrongMidi: number | null = null;
  let lastMicWrongMs = 0;

  let advanceTimer: ReturnType<typeof setTimeout> | null = null;

  const pitchStabilizer = new PitchStabilizer();
  const wakeLock = new WakeLockManager();
  const micInput = new MicPitchInput({
    sensitivity: initialPrefs.micSensitivity,
    onFrame: handleMicFrame,
    onStatusChange: handleMicStatusChange,
  });

  const micActive = $derived(
    micStatus === 'starting' || micStatus === 'listening',
  );
  const micDisabled = $derived(mode === 'name-note');

  function persistPrefs(): void {
    savePrefs({
      locale: localePreference,
      notation,
      drillConfig,
      audioEngineId: activeEngineId,
      muted,
      micSensitivity,
    });
  }

  function clearAdvanceTimer(): void {
    if (advanceTimer !== null) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
  }

  function playAudioFrequency(frequencyHz: number): void {
    const played = audioPlayer.playFrequency(frequencyHz);
    if (played && micActive) {
      pitchStabilizer.muteUntil(performance.now() + SELF_SOUND_GATE_MS);
    }
  }

  onDestroy(() => {
    clearAdvanceTimer();
    micInput.dispose();
    void wakeLock.release();
    audioPlayer.dispose();
  });

  const selectedNote = $derived(
    selectedPosition
      ? getNoteAt(selectedPosition.stringNumber, selectedPosition.fret)
      : null,
  );

  const highlightedString = $derived.by(() => {
    if (mode === 'explore') {
      return selectedNote?.position.stringNumber ?? null;
    }
    return currentPrompt?.position.stringNumber ?? null;
  });

  const activeStrings = $derived.by(() => {
    if (mode === 'find-fret' && currentPrompt) {
      return [currentPrompt.position.stringNumber];
    }
    return null;
  });

  const activeFretRange = $derived(
    mode === 'explore'
      ? null
      : { min: drillConfig.minFret, max: drillConfig.maxFret },
  );

  const markers = $derived.by<FretMarker[]>(() => {
    if (mode === 'explore') {
      if (micStatus === 'listening' && micDetection) {
        const label = formatPitchClass(
          micDetection.pitchClass,
          notation,
          'sharp',
        );
        return getPositionsForMidi(micDetection.nearestMidi, {
          minFret: 0,
          maxFret: MAX_FRET,
        }).map((position) => ({
          position,
          label,
          tone: 'accent' as const,
        }));
      }
      return selectedNote
        ? [
            {
              position: selectedNote.position,
              label: formatPitchClass(
                selectedNote.pitchClass,
                notation,
                'sharp',
              ),
              tone: 'accent',
            },
          ]
        : [];
    }

    if (!currentPrompt) {
      return [];
    }

    if (mode === 'find-fret') {
      const list: FretMarker[] = [];
      if (drillWrongPosition) {
        const wrongNote = getNoteAt(
          drillWrongPosition.stringNumber,
          drillWrongPosition.fret,
        );
        list.push({
          position: drillWrongPosition,
          label: formatPitchClass(
            wrongNote.pitchClass,
            notation,
            currentPrompt.accidental,
          ),
          tone: 'wrong',
        });
      }
      if (drillCorrectPosition) {
        list.push({
          position: drillCorrectPosition,
          label: formatPitchClass(
            currentPrompt.note.pitchClass,
            notation,
            currentPrompt.accidental,
          ),
          tone: 'correct',
        });
      }
      return list;
    }

    // name-note mode
    if (promptSolved) {
      return [
        {
          position: currentPrompt.position,
          label: formatPitchClass(
            currentPrompt.note.pitchClass,
            notation,
            currentPrompt.accidental,
          ),
          tone: 'correct',
        },
      ];
    }

    return [
      {
        position: currentPrompt.position,
        label: '?',
        tone: 'target',
      },
    ];
  });

  function recordAttempt(event: AttemptEvent): void {
    // Future seam for persistent history, heatmaps, and spaced repetition.
    void event;
  }

  function handleMicStatusChange(
    status: MicStatus,
    errorCode: MicErrorCode | null,
  ): void {
    micStatus = status;
    micErrorCode = errorCode;
    if (status === 'listening') {
      void wakeLock.acquire();
      return;
    }
    if (status === 'idle' || status === 'error') {
      micDetection = null;
      micHoldProgress = 0;
      micRms = 0;
      micGated = false;
      lastMicWrongMidi = null;
      pitchStabilizer.reset();
      void wakeLock.release();
    }
  }

  function handleMicFrame(frame: MicFrame): void {
    const stabilized = pitchStabilizer.update(frame.detection, frame.nowMs);
    micRms = stabilized.gated ? 0 : frame.rms;
    micGated = stabilized.gated;
    micHoldProgress = stabilized.holdProgress;
    micDetection = stabilized.gated ? null : stabilized.detection;

    if (
      mode !== 'find-fret' ||
      settingsOpen ||
      !currentPrompt ||
      currentPrompt.mode !== 'find-fret' ||
      promptSolved ||
      !stabilized.committed
    ) {
      return;
    }

    const heard = stabilized.committed;
    const isFirst = !hadWrongAttempt;
    if (heard.nearestMidi === currentPrompt.note.midi) {
      lastMicWrongMidi = null;
      promptSolved = true;
      drillWrongPosition = null;
      drillCorrectPosition = currentPrompt.position;
      stats = updateSessionStats(stats, isFirst);
      recordAttempt({
        promptId: currentPrompt.id,
        mode: 'find-fret',
        targetPosition: currentPrompt.position,
        targetPitchClass: currentPrompt.note.pitchClass,
        correct: true,
        firstAttempt: isFirst,
        responseMs: Math.max(
          0,
          Math.round(performance.now() - promptStartedMs),
        ),
        timestampMs: Date.now(),
        tappedPosition: currentPrompt.position,
      });
      feedback = {
        kind: 'find-correct',
        pitchClass: currentPrompt.note.pitchClass,
        accidental: currentPrompt.accidental,
        fret: currentPrompt.position.fret,
      };
      scheduleAdvance('find-fret', currentPrompt.key);
    } else if (
      lastMicWrongMidi !== heard.nearestMidi ||
      frame.nowMs - lastMicWrongMs >= MIC_WRONG_COOLDOWN_MS
    ) {
      lastMicWrongMidi = heard.nearestMidi;
      lastMicWrongMs = frame.nowMs;
      hadWrongAttempt = true;
      recordAttempt({
        promptId: currentPrompt.id,
        mode: 'find-fret',
        targetPosition: currentPrompt.position,
        targetPitchClass: currentPrompt.note.pitchClass,
        correct: false,
        firstAttempt: isFirst,
        responseMs: Math.max(
          0,
          Math.round(performance.now() - promptStartedMs),
        ),
        timestampMs: Date.now(),
        tappedPosition: currentPrompt.position,
      });
      feedback = {
        kind: 'mic-wrong',
        pitchClass: heard.pitchClass,
        octave: heard.octave,
      };
    }
  }

  function startMic(): void {
    if (micDisabled) {
      return;
    }
    pitchStabilizer.reset();
    lastMicWrongMidi = null;
    void micInput.start();
  }

  function stopMic(): void {
    micInput.stop();
  }

  function handleToggleMic(): void {
    if (micActive) {
      stopMic();
    } else {
      startMic();
    }
  }

  function startPrompt(
    targetMode: ActiveDrillMode,
    options: { previousKey?: string | null; playOnStart?: boolean } = {},
  ): void {
    clearAdvanceTimer();
    const prompt = generatePrompt(targetMode, drillConfig, {
      id: nextPromptId,
      previousKey: options.previousKey ?? null,
    });
    nextPromptId += 1;
    currentPrompt = prompt;
    promptStartedMs = performance.now();
    hadWrongAttempt = false;
    promptSolved = false;
    feedback = null;
    drillCorrectPosition = null;
    drillWrongPosition = null;
    correctPitchClass = null;
    wrongPitchClasses = [];
    lastMicWrongMidi = null;
    pitchStabilizer.reset();

    if (targetMode === 'name-note' && options.playOnStart) {
      playAudioFrequency(prompt.note.frequencyHz);
    }
  }

  function scheduleAdvance(targetMode: ActiveDrillMode, key: string): void {
    clearAdvanceTimer();
    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      if (mode === targetMode && !settingsOpen) {
        startPrompt(targetMode, { previousKey: key, playOnStart: true });
      }
    }, AUTO_ADVANCE_MS);
  }

  function handleOpenSettings(): void {
    clearAdvanceTimer();
    pitchStabilizer.reset();
    lastMicWrongMidi = null;
    settingsOpen = true;
  }

  function handleCloseSettings(): void {
    settingsOpen = false;
    pitchStabilizer.reset();
    lastMicWrongMidi = null;
    if (mode !== 'explore' && currentPrompt && promptSolved) {
      startPrompt(mode, {
        previousKey: currentPrompt.key,
        playOnStart: mode === 'name-note',
      });
    }
  }

  function handleSelectMode(nextMode: DrillMode): void {
    if (mode === nextMode) {
      return;
    }
    clearAdvanceTimer();
    mode = nextMode;
    pitchStabilizer.reset();
    lastMicWrongMidi = null;
    if (nextMode === 'name-note' && micStatus !== 'idle') {
      stopMic();
    }
    if (nextMode === 'explore') {
      currentPrompt = null;
      feedback = null;
      return;
    }
    startPrompt(nextMode, { playOnStart: nextMode === 'name-note' });
  }

  function handleSelectFret(position: FretPosition): void {
    if (mode === 'explore') {
      selectedPosition = position;
      if (micActive) {
        micDetection = null;
        pitchStabilizer.reset();
      }
      const note = getNoteAt(position.stringNumber, position.fret);
      playAudioFrequency(note.frequencyHz);
      return;
    }

    if (!currentPrompt) {
      return;
    }

    if (mode === 'name-note') {
      playAudioFrequency(currentPrompt.note.frequencyHz);
      return;
    }

    if (currentPrompt.mode !== 'find-fret') {
      return;
    }

    if (
      position.stringNumber !== currentPrompt.position.stringNumber ||
      position.fret < drillConfig.minFret ||
      position.fret > drillConfig.maxFret
    ) {
      return;
    }

    const tappedNote = getNoteAt(position.stringNumber, position.fret);
    playAudioFrequency(tappedNote.frequencyHz);

    if (promptSolved) {
      return;
    }

    const result = evaluateFindFret(currentPrompt, position, drillConfig);
    const isFirst = !hadWrongAttempt;
    recordAttempt({
      promptId: currentPrompt.id,
      mode: 'find-fret',
      targetPosition: currentPrompt.position,
      targetPitchClass: currentPrompt.note.pitchClass,
      correct: result.correct,
      firstAttempt: isFirst,
      responseMs: Math.max(0, Math.round(performance.now() - promptStartedMs)),
      timestampMs: Date.now(),
      tappedPosition: position,
    });

    if (result.correct) {
      promptSolved = true;
      drillWrongPosition = null;
      drillCorrectPosition = position;
      stats = updateSessionStats(stats, isFirst);
      feedback = {
        kind: 'find-correct',
        pitchClass: currentPrompt.note.pitchClass,
        accidental: currentPrompt.accidental,
        fret: position.fret,
      };
      scheduleAdvance('find-fret', currentPrompt.key);
    } else {
      hadWrongAttempt = true;
      drillWrongPosition = position;
      feedback = {
        kind: 'find-wrong',
        pitchClass: tappedNote.pitchClass,
        accidental: currentPrompt.accidental,
      };
    }
  }

  function handlePickNote(pitchClass: PitchClass): void {
    if (
      mode !== 'name-note' ||
      !currentPrompt ||
      currentPrompt.mode !== 'name-note' ||
      promptSolved
    ) {
      return;
    }

    const result = evaluateNameNote(currentPrompt, pitchClass);
    const isFirst = !hadWrongAttempt;
    recordAttempt({
      promptId: currentPrompt.id,
      mode: 'name-note',
      targetPosition: currentPrompt.position,
      targetPitchClass: currentPrompt.note.pitchClass,
      correct: result.correct,
      firstAttempt: isFirst,
      responseMs: Math.max(0, Math.round(performance.now() - promptStartedMs)),
      timestampMs: Date.now(),
      guessedPitchClass: pitchClass,
    });

    if (result.correct) {
      promptSolved = true;
      correctPitchClass = pitchClass;
      stats = updateSessionStats(stats, isFirst);
      playAudioFrequency(currentPrompt.note.frequencyHz);
      feedback = {
        kind: 'name-correct',
        pitchClass,
      };
      scheduleAdvance('name-note', currentPrompt.key);
    } else {
      hadWrongAttempt = true;
      if (!wrongPitchClasses.includes(pitchClass)) {
        wrongPitchClasses = [...wrongPitchClasses, pitchClass];
      }
      feedback = {
        kind: 'name-wrong',
        pitchClass,
      };
    }
  }

  function handleSkip(): void {
    if (mode === 'explore' || !currentPrompt) {
      return;
    }
    startPrompt(mode, {
      previousKey: currentPrompt.key,
      playOnStart: mode === 'name-note',
    });
  }

  function handleClear(): void {
    selectedPosition = null;
    micDetection = null;
  }

  function handleReplay(): void {
    if (mode === 'explore' && selectedNote) {
      playAudioFrequency(selectedNote.frequencyHz);
    } else if (currentPrompt) {
      playAudioFrequency(currentPrompt.note.frequencyHz);
    }
  }

  function handleChangeLocale(nextLocale: LocalePreference): void {
    if (localePreference === nextLocale) {
      return;
    }
    localePreference = nextLocale;
    setLocalePreference(nextLocale);
    persistPrefs();
  }

  function handleChangeNotation(nextNotation: NotationSystem): void {
    if (notation === nextNotation) {
      return;
    }
    notation = nextNotation;
    persistPrefs();
  }

  function handleChangeDrillConfig(nextConfig: DrillConfig): void {
    drillConfig = nextConfig;
    persistPrefs();
    if (mode !== 'explore') {
      startPrompt(mode, { playOnStart: mode === 'name-note' });
    }
  }

  function handleSelectEngine(id: string): void {
    audioPlayer.setEngine(id);
    activeEngineId = id;
    persistPrefs();
    if (muted) {
      return;
    }
    if (mode === 'explore' && selectedNote) {
      playAudioFrequency(selectedNote.frequencyHz);
    } else if (mode === 'name-note' && currentPrompt) {
      playAudioFrequency(currentPrompt.note.frequencyHz);
    }
  }

  function handleToggleMute(): void {
    muted = !muted;
    audioPlayer.setMuted(muted);
    persistPrefs();
  }

  function handleChangeMicSensitivity(value: number): void {
    const rounded = Math.round(Math.min(1, Math.max(0.1, value)) * 100) / 100;
    micSensitivity = rounded;
    micInput.setSensitivity(rounded);
    persistPrefs();
  }

  function handleResetDefaults(): void {
    const defaults = createDefaultPrefs(defaultEngineId);
    localePreference = defaults.locale;
    setLocalePreference(defaults.locale);
    notation = defaults.notation;
    drillConfig = defaults.drillConfig;
    activeEngineId = defaults.audioEngineId;
    muted = defaults.muted;
    micSensitivity = defaults.micSensitivity;
    micInput.setSensitivity(defaults.micSensitivity);
    audioPlayer.setEngine(defaults.audioEngineId);
    audioPlayer.setMuted(defaults.muted);
    clearPrefs();
    if (mode !== 'explore') {
      startPrompt(mode, { playOnStart: mode === 'name-note' });
    }
  }
</script>

<main class="workspace">
  <div class="panel">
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

      <div class="topbar-actions">
        <div
          class="notation-toggle"
          role="group"
          aria-label={i18n.messages.topbar.notationGroupLabel}
        >
          <button
            type="button"
            class="toggle-btn"
            aria-pressed={notation === 'english'}
            onclick={() => handleChangeNotation('english')}
          >
            {i18n.messages.topbar.notationEnglish}
          </button>
          <button
            type="button"
            class="toggle-btn"
            aria-pressed={notation === 'solfege'}
            onclick={() => handleChangeNotation('solfege')}
          >
            {i18n.messages.topbar.notationSolfege}
          </button>
        </div>

        <button
          type="button"
          class="icon-btn mic-btn"
          data-listening={micStatus === 'listening'}
          aria-pressed={micActive}
          disabled={micDisabled}
          aria-label={micDisabled
            ? i18n.messages.topbar.micUnavailableInNameMode
            : micActive
              ? i18n.messages.topbar.micStopLabel
              : i18n.messages.topbar.micStartLabel}
          title={micDisabled
            ? i18n.messages.topbar.micUnavailableInNameMode
            : micActive
              ? i18n.messages.topbar.micStopLabel
              : i18n.messages.topbar.micStartLabel}
          onclick={handleToggleMic}
        >
          <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="22" />
          </svg>
        </button>

        <button
          type="button"
          class="icon-btn settings-btn"
          aria-label={i18n.messages.topbar.settingsLabel}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          onclick={handleOpenSettings}
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
        </button>
      </div>
    </header>

    <div class="desktop-intro">
      <p class="tagline">{i18n.messages.intro.tagline}</p>
      <ul class="status-pills" aria-label={i18n.messages.intro.statusLabel}>
        {#if pwaState.offlineReady}
          <li class="pill pill-success">
            <span class="dot" aria-hidden="true"></span>
            {i18n.messages.intro.offlineReady}
          </li>
        {/if}
        <li class="pill">
          {i18n.messages.intro.tuningRange(
            mode === 'explore' ? 0 : drillConfig.minFret,
            mode === 'explore' ? MAX_FRET : drillConfig.maxFret,
          )}
        </li>
      </ul>
    </div>

    <div class="controls-row">
      <div
        class="mode-toggle"
        role="group"
        aria-label={i18n.messages.modes.groupLabel}
      >
        {#each MODE_IDS as id (id)}
          <button
            type="button"
            class="mode-btn"
            aria-pressed={mode === id}
            onclick={() => handleSelectMode(id)}
          >
            {i18n.messages.modes.labels[id]}
          </button>
        {/each}
      </div>

      <AudioControls
        {engines}
        {activeEngineId}
        {muted}
        onSelectEngine={handleSelectEngine}
        onToggleMute={handleToggleMute}
      />
    </div>

    {#if mode === 'explore'}
      <NoteReadout
        {selectedNote}
        {notation}
        {muted}
        onReplay={selectedNote ? handleReplay : undefined}
        onClear={selectedNote ? handleClear : undefined}
      />
      {#if micStatus !== 'idle'}
        <MicPanel
          status={micStatus}
          errorCode={micErrorCode}
          detection={micDetection}
          holdProgress={micHoldProgress}
          rms={micRms}
          gated={micGated}
          {notation}
          showUnisonHint={false}
          onStop={stopMic}
          onRetry={startMic}
        />
      {/if}
    {:else if currentPrompt}
      <PromptHeader
        prompt={currentPrompt}
        {notation}
        {stats}
        {feedback}
        {muted}
        onPlayPrompt={mode === 'name-note' ? handleReplay : undefined}
        onSkip={handleSkip}
      />
      {#if mode === 'find-fret' && micStatus !== 'idle'}
        <MicPanel
          status={micStatus}
          errorCode={micErrorCode}
          detection={micDetection}
          holdProgress={micHoldProgress}
          rms={micRms}
          gated={micGated}
          {notation}
          showUnisonHint={true}
          onStop={stopMic}
          onRetry={startMic}
        />
      {/if}
      {#if mode === 'name-note'}
        <NotePicker
          {notation}
          {correctPitchClass}
          {wrongPitchClasses}
          disabled={promptSolved}
          onPick={handlePickNote}
        />
      {/if}
    {/if}
  </div>

  <section
    class="board-stage"
    aria-label={i18n.messages.fretboard.sectionLabel}
  >
    <Fretboard
      {markers}
      {highlightedString}
      {activeStrings}
      {activeFretRange}
      onSelect={handleSelectFret}
    />
  </section>
</main>

<SettingsDialog
  open={settingsOpen}
  {localePreference}
  {notation}
  {drillConfig}
  {engines}
  {activeEngineId}
  {muted}
  {micSensitivity}
  {versionLabel}
  buildSha={__BUILD_SHA__}
  onClose={handleCloseSettings}
  onChangeLocale={handleChangeLocale}
  onChangeNotation={handleChangeNotation}
  onChangeDrillConfig={handleChangeDrillConfig}
  onSelectEngine={handleSelectEngine}
  onToggleMute={handleToggleMute}
  onChangeMicSensitivity={handleChangeMicSensitivity}
  onResetDefaults={handleResetDefaults}
/>

<UpdateToast modalOpen={settingsOpen} />

<style>
  .workspace {
    width: 100%;
    max-width: 28rem;
    height: 100dvh;
    max-height: 100dvh;
    overflow: hidden;
    margin-inline: auto;
    padding: max(0.5rem, env(safe-area-inset-top))
      max(var(--space-3), env(safe-area-inset-right))
      max(0.5rem, env(safe-area-inset-bottom))
      max(var(--space-3), env(safe-area-inset-left));
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .brand-mark {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 0.5rem;
    box-shadow: 0 6px 18px -8px oklch(from var(--color-accent) l c h / 40%);
  }

  .brand-text {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  h1 {
    font-size: 1.2rem;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: var(--color-text);
  }

  .version-pill {
    font-family: var(--font-mono);
    font-size: 0.66rem;
    font-weight: 500;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 32%);
    border-radius: var(--radius-pill);
    padding: 0.14rem 0.45rem;
    line-height: 1.1;
  }

  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .icon-btn {
    width: 1.95rem;
    height: 1.95rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    color: var(--color-text-muted);
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: manipulation;
    flex-shrink: 0;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      border-color 140ms ease;

    &:hover:not(:disabled) {
      color: var(--color-text);
      border-color: var(--color-border);
    }

    &:disabled {
      opacity: 0.38;
      cursor: default;
    }
  }

  .settings-btn[aria-expanded='true'] {
    background: var(--color-accent-soft);
    border-color: oklch(from var(--color-accent) l c h / 45%);
    color: var(--color-accent-strong);
  }

  .mic-btn {
    &[aria-pressed='true'] {
      background: var(--color-success-soft);
      border-color: oklch(from var(--color-success) l c h / 50%);
      color: var(--color-success);
    }

    &[data-listening='true'] {
      box-shadow: 0 0 0 3px oklch(from var(--color-success) l c h / 22%);
      animation: topbar-mic-pulse 1.8s ease-in-out infinite;
    }
  }

  @keyframes topbar-mic-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 2px oklch(from var(--color-success) l c h / 22%);
    }
    50% {
      box-shadow: 0 0 0 4px oklch(from var(--color-success) l c h / 10%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mic-btn[data-listening='true'] {
      animation: none;
    }
  }

  .notation-toggle,
  .mode-toggle {
    display: inline-flex;
    padding: 0.16rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .toggle-btn,
  .mode-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.38rem 0.48rem;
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

  .toggle-btn {
    padding: 0.38rem 0.54rem;
  }

  .controls-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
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

  @media (max-height: 43rem) {
    .workspace {
      height: auto;
      max-height: none;
      min-height: 100dvh;
      overflow: visible;
    }

    .board-stage {
      min-height: 31rem;
    }
  }

  @media (min-width: 36rem) and (max-width: 51.999rem) and (max-height: 34rem) {
    .workspace {
      max-width: 50rem;
      display: grid;
      grid-template-columns: minmax(15rem, 1fr) minmax(15rem, 22rem);
      align-items: start;
      gap: var(--space-4);
    }
  }

  @media (min-width: 52rem) {
    .workspace {
      max-width: 58rem;
      padding: var(--space-6);
      display: grid;
      grid-template-columns: 22rem minmax(0, 26rem);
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
      gap: var(--space-3);
    }

    h1 {
      font-size: 1.85rem;
    }

    .toggle-btn,
    .mode-btn {
      padding: 0.38rem 0.62rem;
    }

    .controls-row {
      flex-direction: column;
      align-items: stretch;
      gap: var(--space-3);
    }

    .mode-toggle {
      align-self: flex-start;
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
      border-color: oklch(from var(--color-success) l c h / 32%);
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
