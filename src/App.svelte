<script lang="ts">
  import { onDestroy } from 'svelte';
  import { AudioPlayer } from '$lib/audio';
  import type { LocalePreference } from '$lib/i18n';
  import { APP_NAME, formatVersion } from '$lib/meta';
  import {
    MAX_FRET,
    STANDARD_TUNING,
    formatPitchClass,
    getNoteAt,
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
    createEmptyProgressState,
    getAllCellMasteries,
    getCellMastery,
    getChapterById,
    getNeckMasterySummary,
    getTrackProgress,
    getWeakPositions,
    recordProgressAttempt,
    type ChapterDefinition,
    type HeatmapModeFilter,
    type ProgressState,
  } from '$lib/progress';
  import {
    clearPrefs,
    clearProgress,
    createDefaultPrefs,
    loadPrefs,
    loadProgress,
    savePrefs,
    saveProgress,
  } from '$lib/storage';
  import AudioControls from './components/AudioControls.svelte';
  import Fretboard, { type FretMarker } from './components/Fretboard.svelte';
  import HeatmapInspector from './components/HeatmapInspector.svelte';
  import LearnHub from './components/LearnHub.svelte';
  import NotePicker from './components/NotePicker.svelte';
  import NoteReadout from './components/NoteReadout.svelte';
  import PromptHeader from './components/PromptHeader.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import UpdateToast from './components/UpdateToast.svelte';
  import { getChapterCopy } from '$lib/i18n';
  import { i18n, setLocalePreference } from './state/i18n.svelte';
  import { pwaState } from './state/pwa.svelte';

  const AUTO_ADVANCE_MS = 850;
  type WorkspaceTab = 'free-play' | 'learn';
  interface PracticeFocus {
    readonly kind: 'chapter' | 'weak-spots';
    readonly chapterId?: string;
    readonly positions: readonly FretPosition[];
    readonly accidentalFilter: DrillConfig['accidentals'];
  }
  const ALL_STRINGS = STANDARD_TUNING.map((spec) => spec.stringNumber);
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

  let activeTab = $state<WorkspaceTab>('free-play');
  let learnMobilePane = $state<'path' | 'heatmap'>('path');
  let heatmapFilter = $state<HeatmapModeFilter>('combined');
  let selectedChapterId = $state<string | null>(null);
  let selectedHeatmapPosition = $state.raw<FretPosition | null>(null);
  let progressClockMs = $state(Date.now());
  let practiceFocus = $state.raw<PracticeFocus | null>(null);

  let mode = $state<DrillMode>('explore');
  let localePreference = $state<LocalePreference>(initialPrefs.locale);
  let notation = $state<NotationSystem>(initialPrefs.notation);
  let drillConfig = $state.raw<DrillConfig>(initialPrefs.drillConfig);
  let progress = $state.raw<ProgressState>(loadProgress());
  let selectedPosition = $state.raw<FretPosition | null>(null);
  let activeEngineId = $state(initialPrefs.audioEngineId);
  let muted = $state(initialPrefs.muted);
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

  let advanceTimer: ReturnType<typeof setTimeout> | null = null;

  function persistPrefs(): void {
    savePrefs({
      locale: localePreference,
      notation,
      drillConfig,
      audioEngineId: activeEngineId,
      muted,
    });
  }

  function clearAdvanceTimer(): void {
    if (advanceTimer !== null) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
  }

  function handleVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      progressClockMs = Date.now();
      if (
        activeTab === 'free-play' &&
        mode !== 'explore' &&
        currentPrompt &&
        !promptSolved &&
        !settingsOpen
      ) {
        promptStartedMs = performance.now();
      }
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  onDestroy(() => {
    clearAdvanceTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    audioPlayer.dispose();
  });

  const effectiveDrillConfig = $derived<DrillConfig>(
    practiceFocus
      ? {
          strings: ALL_STRINGS,
          minFret: 0,
          maxFret: MAX_FRET,
          accidentals: practiceFocus.accidentalFilter,
        }
      : drillConfig,
  );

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
      : {
          min: effectiveDrillConfig.minFret,
          max: effectiveDrillConfig.maxFret,
        },
  );

  const markers = $derived.by<FretMarker[]>(() => {
    if (mode === 'explore') {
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

  const combinedNeckSummary = $derived(
    getNeckMasterySummary(progress, 'combined', progressClockMs),
  );
  const heatmapCells = $derived(
    getAllCellMasteries(progress, heatmapFilter, progressClockMs),
  );
  const trackProgress = $derived(getTrackProgress(progress, progressClockMs));
  const weakPositions = $derived(
    getWeakPositions(progress, { nowMs: progressClockMs, limit: 12 }),
  );
  const selectedChapter = $derived(
    selectedChapterId ? (getChapterById(selectedChapterId) ?? null) : null,
  );
  const selectedChapterTitle = $derived(
    selectedChapter
      ? getChapterCopy(i18n.messages, selectedChapter.id).title
      : null,
  );
  const selectedHeatmapCell = $derived(
    selectedHeatmapPosition
      ? getCellMastery(
          progress,
          selectedHeatmapPosition,
          heatmapFilter,
          progressClockMs,
        )
      : null,
  );
  const hasProgress = $derived(
    Object.keys(progress.cards).length > 0 ||
      progress.testedOutChapterIds.length > 0 ||
      progress.seenLessonChapterIds.length > 0 ||
      progress.totalSessionsCompleted > 0,
  );

  function recordAttempt(event: AttemptEvent): void {
    if (!event.firstAttempt) {
      return;
    }
    const next = recordProgressAttempt(progress, event, {
      mirrorOpenOctave:
        event.mode === 'find-fret' &&
        effectiveDrillConfig.minFret === 0 &&
        effectiveDrillConfig.maxFret >= MAX_FRET,
    });
    if (next !== progress) {
      progress = next;
      progressClockMs = event.timestampMs;
      saveProgress(next);
    }
  }

  function startPrompt(
    targetMode: ActiveDrillMode,
    options: { previousKey?: string | null; playOnStart?: boolean } = {},
  ): void {
    clearAdvanceTimer();
    const prompt = generatePrompt(targetMode, effectiveDrillConfig, {
      id: nextPromptId,
      previousKey: options.previousKey ?? null,
      allowedPositions: practiceFocus?.positions,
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

    if (targetMode === 'name-note' && options.playOnStart) {
      audioPlayer.playFrequency(prompt.note.frequencyHz);
    }
  }

  function scheduleAdvance(targetMode: ActiveDrillMode, key: string): void {
    clearAdvanceTimer();
    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      if (activeTab === 'free-play' && mode === targetMode && !settingsOpen) {
        startPrompt(targetMode, { previousKey: key, playOnStart: true });
      }
    }, AUTO_ADVANCE_MS);
  }

  function handleOpenSettings(): void {
    clearAdvanceTimer();
    settingsOpen = true;
  }

  function handleCloseSettings(): void {
    settingsOpen = false;
    if (activeTab === 'free-play' && mode !== 'explore' && currentPrompt) {
      if (promptSolved) {
        startPrompt(mode, {
          previousKey: currentPrompt.key,
          playOnStart: mode === 'name-note',
        });
      } else {
        promptStartedMs = performance.now();
      }
    }
  }

  function handleSelectMode(nextMode: DrillMode): void {
    if (mode === nextMode) {
      return;
    }
    clearAdvanceTimer();
    mode = nextMode;
    if (nextMode === 'explore') {
      practiceFocus = null;
      currentPrompt = null;
      feedback = null;
      return;
    }
    startPrompt(nextMode, { playOnStart: nextMode === 'name-note' });
  }

  function handleSelectFret(position: FretPosition): void {
    if (mode === 'explore') {
      selectedPosition = position;
      const note = getNoteAt(position.stringNumber, position.fret);
      audioPlayer.playFrequency(note.frequencyHz);
      return;
    }

    if (!currentPrompt) {
      return;
    }

    if (mode === 'name-note') {
      audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
      return;
    }

    if (currentPrompt.mode !== 'find-fret') {
      return;
    }

    if (
      position.stringNumber !== currentPrompt.position.stringNumber ||
      position.fret < effectiveDrillConfig.minFret ||
      position.fret > effectiveDrillConfig.maxFret
    ) {
      return;
    }

    const tappedNote = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(tappedNote.frequencyHz);

    if (promptSolved) {
      return;
    }

    const result = evaluateFindFret(
      currentPrompt,
      position,
      effectiveDrillConfig,
    );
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
      audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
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
  }

  function handleReplay(): void {
    if (mode === 'explore' && selectedNote) {
      audioPlayer.playFrequency(selectedNote.frequencyHz);
    } else if (currentPrompt) {
      audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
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
    practiceFocus = null;
    drillConfig = nextConfig;
    persistPrefs();
    if (mode !== 'explore') {
      startPrompt(mode, {
        playOnStart: activeTab === 'free-play' && mode === 'name-note',
      });
    }
  }

  function handleSelectEngine(id: string): void {
    audioPlayer.setEngine(id);
    activeEngineId = id;
    persistPrefs();
    if (muted) {
      return;
    }
    if (activeTab === 'learn') {
      if (selectedHeatmapPosition) {
        const note = getNoteAt(
          selectedHeatmapPosition.stringNumber,
          selectedHeatmapPosition.fret,
        );
        audioPlayer.playFrequency(note.frequencyHz);
      }
      return;
    }
    if (mode === 'explore' && selectedNote) {
      audioPlayer.playFrequency(selectedNote.frequencyHz);
    } else if (mode === 'name-note' && currentPrompt) {
      audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
    }
  }

  function handleToggleMute(): void {
    muted = !muted;
    audioPlayer.setMuted(muted);
    persistPrefs();
  }

  function handleResetDefaults(): void {
    const defaults = createDefaultPrefs(defaultEngineId);
    practiceFocus = null;
    localePreference = defaults.locale;
    setLocalePreference(defaults.locale);
    notation = defaults.notation;
    drillConfig = defaults.drillConfig;
    activeEngineId = defaults.audioEngineId;
    muted = defaults.muted;
    audioPlayer.setEngine(defaults.audioEngineId);
    audioPlayer.setMuted(defaults.muted);
    clearPrefs();
    if (mode !== 'explore') {
      startPrompt(mode, {
        playOnStart: activeTab === 'free-play' && mode === 'name-note',
      });
    }
  }

  function handleSelectTab(nextTab: WorkspaceTab): void {
    if (activeTab === nextTab) {
      return;
    }
    clearAdvanceTimer();
    activeTab = nextTab;
    if (nextTab === 'learn') {
      progressClockMs = Date.now();
      return;
    }
    if (mode !== 'explore' && currentPrompt) {
      if (promptSolved) {
        startPrompt(mode, {
          previousKey: currentPrompt.key,
          playOnStart: mode === 'name-note',
        });
      } else {
        promptStartedMs = performance.now();
      }
    }
  }

  function handleSelectChapterMap(chapterId: string | null): void {
    selectedChapterId = chapterId;
    if (chapterId !== null) {
      learnMobilePane = 'heatmap';
    }
  }

  function handleSelectHeatmapFret(position: FretPosition): void {
    selectedHeatmapPosition = position;
    const note = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(note.frequencyHz);
  }

  function handlePracticeChapter(chapter: ChapterDefinition): void {
    practiceFocus = {
      kind: 'chapter',
      chapterId: chapter.id,
      positions: chapter.positions,
      accidentalFilter: chapter.accidentalFilter,
    };
    clearAdvanceTimer();
    activeTab = 'free-play';
    mode = 'find-fret';
    startPrompt('find-fret', { playOnStart: false });
  }

  function handleDrillWeakSpots(): void {
    if (weakPositions.length === 0) {
      return;
    }
    const targetMode: ActiveDrillMode = weakPositions.every(
      (cell) => cell.findTier === 'mastered' && cell.nameTier !== 'mastered',
    )
      ? 'name-note'
      : 'find-fret';
    practiceFocus = {
      kind: 'weak-spots',
      positions: weakPositions.map((cell) => cell.position),
      accidentalFilter: 'all',
    };
    clearAdvanceTimer();
    activeTab = 'free-play';
    mode = targetMode;
    startPrompt(targetMode, { playOnStart: targetMode === 'name-note' });
  }

  function handleClearPracticeFocus(): void {
    practiceFocus = null;
    if (mode !== 'explore') {
      startPrompt(mode, {
        playOnStart: activeTab === 'free-play' && mode === 'name-note',
      });
    }
  }

  function handleResetProgress(): void {
    const hadFocus = practiceFocus !== null;
    clearProgress();
    progress = createEmptyProgressState();
    selectedHeatmapPosition = null;
    selectedChapterId = null;
    practiceFocus = null;
    progressClockMs = Date.now();
    if (hadFocus && mode !== 'explore') {
      startPrompt(mode, {
        playOnStart: activeTab === 'free-play' && mode === 'name-note',
      });
    }
  }
</script>

<main
  class="workspace"
  data-view={activeTab}
  data-mobile-pane={activeTab === 'learn' ? learnMobilePane : undefined}
>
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
          class="settings-btn"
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

    <div
      class="workspace-tabs"
      role="group"
      aria-label={i18n.messages.nav.groupLabel}
    >
      <button
        type="button"
        class="workspace-tab"
        aria-pressed={activeTab === 'learn'}
        aria-describedby={combinedNeckSummary.dueCount > 0
          ? 'learn-due-desc'
          : undefined}
        title={combinedNeckSummary.dueCount > 0
          ? i18n.messages.nav.dueBadgeLabel(combinedNeckSummary.dueCount)
          : undefined}
        onclick={() => handleSelectTab('learn')}
      >
        <span>{i18n.messages.nav.learn}</span>
        {#if combinedNeckSummary.dueCount > 0}
          <span class="due-dot" aria-hidden="true"></span>
        {/if}
      </button>
      <button
        type="button"
        class="workspace-tab"
        aria-pressed={activeTab === 'free-play'}
        onclick={() => handleSelectTab('free-play')}
      >
        {i18n.messages.nav.freePlay}
      </button>
    </div>
    {#if combinedNeckSummary.dueCount > 0}
      <span id="learn-due-desc" class="sr-only">
        {i18n.messages.nav.dueBadgeLabel(combinedNeckSummary.dueCount)}
      </span>
    {/if}

    {#if activeTab === 'free-play'}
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
              mode === 'explore' ? 0 : effectiveDrillConfig.minFret,
              mode === 'explore' ? MAX_FRET : effectiveDrillConfig.maxFret,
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
      {:else if currentPrompt}
        {#if practiceFocus}
          <div class="focus-bar">
            <span class="focus-label">
              {practiceFocus.kind === 'chapter' && practiceFocus.chapterId
                ? i18n.messages.prompt.focusChapter(
                    getChapterCopy(i18n.messages, practiceFocus.chapterId)
                      .title,
                  )
                : i18n.messages.prompt.focusWeakSpots(
                    practiceFocus.positions.length,
                  )}
            </span>
            <button
              type="button"
              class="focus-clear-btn"
              aria-label={i18n.messages.prompt.clearFocusLabel}
              onclick={handleClearPracticeFocus}
            >
              {i18n.messages.prompt.clearFocus}
            </button>
          </div>
        {/if}
        <PromptHeader
          prompt={currentPrompt}
          {notation}
          {stats}
          {feedback}
          {muted}
          onPlayPrompt={mode === 'name-note' ? handleReplay : undefined}
          onSkip={handleSkip}
        />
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
    {:else}
      <div
        class="learn-subtabs"
        role="group"
        aria-label={i18n.messages.learn.subnavLabel}
      >
        <button
          type="button"
          class="subtab-btn"
          aria-pressed={learnMobilePane === 'path'}
          onclick={() => (learnMobilePane = 'path')}
        >
          {i18n.messages.learn.tabPath}
        </button>
        <button
          type="button"
          class="subtab-btn"
          aria-pressed={learnMobilePane === 'heatmap'}
          onclick={() => (learnMobilePane = 'heatmap')}
        >
          {i18n.messages.learn.tabHeatmap}
        </button>
      </div>

      <div class="learn-scroll">
        <LearnHub
          neckSummary={combinedNeckSummary}
          chapters={trackProgress}
          weakSpotCount={weakPositions.length}
          {selectedChapterId}
          onSelectChapterMap={handleSelectChapterMap}
          onPracticeChapter={handlePracticeChapter}
          onDrillWeakSpots={handleDrillWeakSpots}
        />
      </div>
    {/if}
  </div>

  <section
    class="board-stage"
    aria-label={i18n.messages.fretboard.sectionLabel}
  >
    {#if activeTab === 'free-play'}
      <Fretboard
        {markers}
        {highlightedString}
        {activeStrings}
        {activeFretRange}
        onSelect={handleSelectFret}
      />
    {:else}
      <HeatmapInspector
        filter={heatmapFilter}
        selectedCell={selectedHeatmapCell}
        {notation}
        scopedChapterTitle={selectedChapterTitle}
        onChangeFilter={(next) => (heatmapFilter = next)}
        onClearChapterScope={() => (selectedChapterId = null)}
      />
      <Fretboard
        {heatmapCells}
        highlightedPositions={selectedChapter?.positions ?? null}
        selectedPosition={selectedHeatmapPosition}
        onSelect={handleSelectHeatmapFret}
      />
    {/if}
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
  {versionLabel}
  buildSha={__BUILD_SHA__}
  practicedCount={combinedNeckSummary.practicedCount}
  totalCells={combinedNeckSummary.totalCells}
  {hasProgress}
  onClose={handleCloseSettings}
  onChangeLocale={handleChangeLocale}
  onChangeNotation={handleChangeNotation}
  onChangeDrillConfig={handleChangeDrillConfig}
  onSelectEngine={handleSelectEngine}
  onToggleMute={handleToggleMute}
  onResetDefaults={handleResetDefaults}
  onResetProgress={handleResetProgress}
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
    gap: 0.35rem;
    flex-shrink: 0;
  }

  .settings-btn {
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

    &:hover {
      color: var(--color-text);
      border-color: var(--color-border);
    }

    &[aria-expanded='true'] {
      background: var(--color-accent-soft);
      border-color: oklch(from var(--color-accent) l c h / 45%);
      color: var(--color-accent-strong);
    }
  }

  .workspace-tabs,
  .learn-subtabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.2rem;
    padding: 0.14rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .workspace-tab,
  .subtab-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.34rem 0.55rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-surface-elevated);
      color: var(--color-text);
      box-shadow: 0 1px 3px oklch(0% 0 0 / 35%);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
    }
  }

  .due-dot {
    width: 0.38rem;
    height: 0.38rem;
    border-radius: 50%;
    background: var(--color-accent-strong);
    flex-shrink: 0;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  .focus-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.3rem 0.58rem;
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 38%);
    min-width: 0;
  }

  .focus-label {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-accent-strong);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .focus-clear-btn {
    flex-shrink: 0;
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    color: var(--color-text);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.24rem 0.52rem;
    cursor: pointer;
    touch-action: manipulation;

    &:hover {
      border-color: var(--color-accent);
      color: var(--color-accent-strong);
    }
  }

  .learn-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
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
    gap: 0.36rem;
  }

  .workspace[data-view='learn'][data-mobile-pane='path'] .panel {
    flex: 1;
    min-height: 0;
  }

  .workspace[data-view='learn'][data-mobile-pane='path'] .board-stage {
    display: none;
  }

  .workspace[data-view='learn'][data-mobile-pane='heatmap'] .learn-scroll {
    display: none;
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

    .workspace[data-view='learn'] .learn-subtabs {
      display: none;
    }

    .workspace[data-view='learn'][data-mobile-pane='path'] .board-stage {
      display: flex;
    }

    .workspace[data-view='learn'][data-mobile-pane='heatmap'] .learn-scroll {
      display: block;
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

    .workspace[data-view='learn'] {
      grid-template-columns: 23rem minmax(0, 26rem);
    }

    .panel {
      justify-content: center;
      gap: var(--space-4);
      min-height: 0;
    }

    .workspace[data-view='learn'] .panel {
      justify-content: flex-start;
      gap: 0.75rem;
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

    .workspace-tabs {
      align-self: flex-start;
      min-width: 12.5rem;
    }

    .learn-subtabs {
      display: none;
    }

    .workspace[data-view='learn'][data-mobile-pane='heatmap'] .learn-scroll {
      display: block;
    }

    .learn-scroll {
      padding-inline-end: 0.25rem;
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
      gap: 0.5rem;
    }

    .workspace[data-view='learn'][data-mobile-pane='path'] .board-stage {
      display: flex;
    }
  }

  @media (min-width: 52rem) and (max-height: 43rem) {
    .workspace[data-view='learn'] {
      align-items: start;
    }

    .workspace[data-view='learn'] .board-stage {
      position: sticky;
      top: var(--space-4);
      height: min(calc(100dvh - 2rem), 42rem);
      min-height: 31rem;
    }
  }
</style>
