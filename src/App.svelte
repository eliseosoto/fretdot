<script lang="ts">
  import { onDestroy } from 'svelte';
  import { AudioPlayer } from '$lib/audio';
  import { getChapterCopy, type LocalePreference } from '$lib/i18n';
  import { APP_NAME, formatVersion } from '$lib/meta';
  import {
    MAX_FRET,
    findNearestAnchor,
    formatPitchClass,
    getNoteAt,
    positionKey,
    type AnchorHint,
    type FretPosition,
    type NotationSystem,
    type PitchClass,
  } from '$lib/music';
  import {
    INITIAL_SESSION_STATS,
    analyzeFindFretError,
    analyzeNameNoteError,
    evaluateFindFret,
    evaluateNameNote,
    findAnchorForHint,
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
    DEFAULT_CURRICULUM_TRACK,
    acknowledgeBlockTransition,
    advanceSessionPrompt,
    buildRecallSpeedCue,
    buildRollingRhythm,
    completeGuidedSession,
    createEmptyProgressState,
    createGuidedSession,
    evaluateCraftMilestones,
    getAllCellMasteries,
    getCardFromState,
    getCellMastery,
    getChapterById,
    getNeckMasterySummary,
    getTrackProgress,
    getWeakPositions,
    markLessonSeen,
    planDailyTuneUp,
    recordProgressAttempt,
    resolveDefaultSweepConfig,
    resolveSummaryPrimaryAction,
    revealSessionPrompt,
    submitSessionAttempt,
    syncStickyUnlocks,
    type ChapterDefinition,
    type GuidedSessionState,
    type HeatmapModeFilter,
    type HeatmapViewMode,
    type ProgressState,
    type SessionFocus,
    type SessionKind,
    type SessionOrderPreference,
    type SessionSummary,
    type SummaryPrimaryAction,
    type SweepDirection,
    type SweepPattern,
  } from '$lib/progress';
  import {
    clearPrefs,
    clearProgress,
    createDefaultPrefs,
    loadPrefs,
    loadProgressWithMeta,
    savePrefs,
    saveProgress,
  } from '$lib/storage';
  import AudioControls from './components/AudioControls.svelte';
  import Fretboard, {
    type FretMarker,
    type MarkerTone,
  } from './components/Fretboard.svelte';
  import HeatmapInspector from './components/HeatmapInspector.svelte';
  import LearnHub from './components/LearnHub.svelte';
  import MicroLessonCard from './components/MicroLessonCard.svelte';
  import NotePicker from './components/NotePicker.svelte';
  import NoteReadout from './components/NoteReadout.svelte';
  import PromptHeader from './components/PromptHeader.svelte';
  import SessionBanner from './components/SessionBanner.svelte';
  import SessionSummaryCard from './components/SessionSummaryCard.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import UpdateToast from './components/UpdateToast.svelte';
  import { i18n, setLocalePreference } from './state/i18n.svelte';
  import { pwaState } from './state/pwa.svelte';

  const AUTO_ADVANCE_MS = 850;
  type WorkspaceTab = 'free-play' | 'learn';
  type LearnScreen =
    | { readonly kind: 'hub' }
    | { readonly kind: 'lesson'; readonly chapter: ChapterDefinition }
    | { readonly kind: 'session' }
    | {
        readonly kind: 'summary';
        readonly summary: SessionSummary;
        readonly chapter: ChapterDefinition | null;
        readonly sweepPattern?: SweepPattern;
        readonly sweepDirection?: SweepDirection;
      };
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
  let learnScreen = $state.raw<LearnScreen>({ kind: 'hub' });
  let sessionFocus = $state<SessionFocus>('both');
  let sessionOrder = $state<SessionOrderPreference>('auto');
  let sweepPatternOverride = $state<SweepPattern | null>(null);
  let sweepDirectionOverride = $state<SweepDirection | null>(null);
  let heatmapFilter = $state<HeatmapViewMode>('combined');
  let selectedChapterId = $state<string | null>(null);
  let selectedHeatmapPosition = $state.raw<FretPosition | null>(null);
  let lessonSelectedPosition = $state.raw<FretPosition | null>(null);
  let summarySelectedPosition = $state.raw<FretPosition | null>(null);
  let progressClockMs = $state(Date.now());

  let mode = $state<DrillMode>('explore');
  let localePreference = $state<LocalePreference>(initialPrefs.locale);
  let notation = $state<NotationSystem>(initialPrefs.notation);
  let drillConfig = $state.raw<DrillConfig>(initialPrefs.drillConfig);
  const { state: rawInitialProgress, migrated: progressMigrated } =
    loadProgressWithMeta();
  const initialProgress = syncStickyUnlocks(rawInitialProgress, Date.now());
  if (progressMigrated || initialProgress !== rawInitialProgress) {
    saveProgress(initialProgress);
  }
  let progress = $state.raw<ProgressState>(initialProgress);
  let selectedPosition = $state.raw<FretPosition | null>(null);
  let activeEngineId = $state(initialPrefs.audioEngineId);
  let muted = $state(initialPrefs.muted);
  let settingsOpen = $state(false);

  let currentPrompt = $state.raw<DrillPrompt | null>(null);
  let promptStartedMs = 0;
  let nextPromptId = 1;
  let wrongAttemptCount = $state(0);
  let promptSolved = $state(false);
  let promptRevealed = $state(false);
  let feedback = $state.raw<DrillFeedback | null>(null);
  let drillCorrectPosition = $state.raw<FretPosition | null>(null);
  let drillWrongPosition = $state.raw<FretPosition | null>(null);
  let drillErrorBridge = $state.raw<FretPosition | null>(null);
  let drillHintAnchor = $state.raw<AnchorHint | null>(null);
  let drillAnchorPosition = $state.raw<FretPosition | null>(null);
  let correctPitchClass = $state<PitchClass | null>(null);
  let wrongPitchClasses = $state.raw<PitchClass[]>([]);
  let stats = $state.raw<SessionStats>(INITIAL_SESSION_STATS);
  /** Move focus to the question after clicking Next on a revealed prompt. */
  let freePlayFocusPrompt = $state(false);

  let guidedSession = $state.raw<GuidedSessionState | null>(null);
  let guidedBeforeProgress = $state.raw<ProgressState | null>(null);
  let guidedPromptStartedMs = 0;
  let guidedWrongAttemptCount = $state(0);
  let guidedPromptSolved = $state(false);
  let guidedPromptRevealed = $state(false);
  let guidedFeedback = $state.raw<DrillFeedback | null>(null);
  let guidedDrillCorrectPosition = $state.raw<FretPosition | null>(null);
  let guidedDrillWrongPosition = $state.raw<FretPosition | null>(null);
  let guidedErrorBridge = $state.raw<FretPosition | null>(null);
  let guidedHintAnchor = $state.raw<AnchorHint | null>(null);
  let guidedAnchorPosition = $state.raw<FretPosition | null>(null);
  let guidedCorrectPitchClass = $state<PitchClass | null>(null);
  let guidedWrongPitchClasses = $state.raw<PitchClass[]>([]);
  let guidedStats = $state.raw<SessionStats>(INITIAL_SESSION_STATS);
  /** Move focus to the prompt when it re-mounts after a block transition. */
  let guidedFocusPrompt = $state(false);
  /** Move focus to the hub heading when returning from a lesson/session/summary. */
  let hubFocusPending = $state(false);

  let advanceTimer: ReturnType<typeof setTimeout> | null = null;
  let guidedAdvanceTimer: ReturnType<typeof setTimeout> | null = null;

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

  function clearGuidedAdvanceTimer(): void {
    if (guidedAdvanceTimer !== null) {
      clearTimeout(guidedAdvanceTimer);
      guidedAdvanceTimer = null;
    }
  }

  let midnightTimer: ReturnType<typeof setTimeout> | null = null;

  function clearMidnightTimer(): void {
    if (midnightTimer !== null) {
      clearTimeout(midnightTimer);
      midnightTimer = null;
    }
  }

  function scheduleNextMidnightRefresh(): void {
    clearMidnightTimer();
    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1,
      0,
    );
    const delayMs = Math.max(1_000, nextMidnight.getTime() - now.getTime());
    midnightTimer = setTimeout(() => {
      midnightTimer = null;
      progressClockMs = Date.now();
      scheduleNextMidnightRefresh();
    }, delayMs);
  }

  function clearAllTimers(): void {
    clearAdvanceTimer();
    clearGuidedAdvanceTimer();
  }

  function handleVisibilityChange(): void {
    if (document.visibilityState !== 'visible') {
      return;
    }
    progressClockMs = Date.now();
    scheduleNextMidnightRefresh();
    if (settingsOpen) {
      return;
    }
    if (
      activeTab === 'free-play' &&
      mode !== 'explore' &&
      currentPrompt &&
      !promptSolved &&
      !promptRevealed
    ) {
      promptStartedMs = performance.now();
    } else if (
      activeTab === 'learn' &&
      learnScreen.kind === 'session' &&
      guidedSession &&
      !guidedSession.blockTransitionPending &&
      !guidedPromptSolved &&
      !guidedPromptRevealed
    ) {
      guidedPromptStartedMs = performance.now();
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    scheduleNextMidnightRefresh();
  }

  onDestroy(() => {
    clearAllTimers();
    clearMidnightTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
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
      : {
          min: drillConfig.minFret,
          max: drillConfig.maxFret,
        },
  );

  function buildBridgeMarker(
    position: FretPosition,
    prompt: DrillPrompt,
    pulseKey: number,
  ): FretMarker {
    if (prompt.mode === 'name-note') {
      return {
        position,
        label: '',
        tone: 'octave',
        ariaLabel: i18n.messages.learn.lessonRoles.octave,
        pressed: false,
        pulse: true,
        pulseKey,
      };
    }
    const label = formatPitchClass(
      prompt.note.pitchClass,
      notation,
      prompt.accidental,
    );
    return {
      position,
      label,
      tone: 'octave',
      ariaLabel: `${label}, ${i18n.messages.learn.lessonRoles.octave}`,
      pressed: false,
      pulse: true,
      pulseKey,
    };
  }

  function buildHintMarker(
    anchor: AnchorHint,
    prompt: DrillPrompt,
    pulseKey: number,
  ): FretMarker {
    if (anchor.relation === 'octave') {
      return buildBridgeMarker(anchor.position, prompt, pulseKey);
    }
    const anchorNote = getNoteAt(
      anchor.position.stringNumber,
      anchor.position.fret,
    );
    const anchorLabel = formatPitchClass(
      anchorNote.pitchClass,
      notation,
      'sharp',
    );
    return {
      position: anchor.position,
      label: anchorLabel,
      tone: 'preview',
      ariaLabel: `${anchorLabel}, ${i18n.messages.learn.lessonRoles.anchor}`,
      pressed: false,
      pulse: true,
      pulseKey,
    };
  }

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
      const wrongKey = drillWrongPosition
        ? positionKey(drillWrongPosition)
        : null;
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
      if (promptRevealed) {
        const targetKey = positionKey(currentPrompt.position);
        if (drillAnchorPosition) {
          const anchorKey = positionKey(drillAnchorPosition);
          if (anchorKey !== targetKey && anchorKey !== wrongKey) {
            const anchorNote = getNoteAt(
              drillAnchorPosition.stringNumber,
              drillAnchorPosition.fret,
            );
            const anchorLabel = formatPitchClass(
              anchorNote.pitchClass,
              notation,
              'sharp',
            );
            list.push({
              position: drillAnchorPosition,
              label: anchorLabel,
              tone: 'preview',
              ariaLabel: `${anchorLabel}, ${i18n.messages.learn.lessonRoles.anchor}`,
              pressed: false,
            });
          }
        }
        const targetLabel = formatPitchClass(
          currentPrompt.note.pitchClass,
          notation,
          currentPrompt.accidental,
        );
        list.push({
          position: currentPrompt.position,
          label: targetLabel,
          tone: 'accent',
          ariaLabel: targetLabel,
        });
      } else if (drillCorrectPosition) {
        list.push({
          position: drillCorrectPosition,
          label: formatPitchClass(
            currentPrompt.note.pitchClass,
            notation,
            currentPrompt.accidental,
          ),
          tone: 'correct',
        });
      } else {
        const bridgeKey = drillErrorBridge
          ? positionKey(drillErrorBridge)
          : null;
        if (drillErrorBridge && bridgeKey !== wrongKey) {
          list.push(
            buildBridgeMarker(
              drillErrorBridge,
              currentPrompt,
              wrongAttemptCount,
            ),
          );
        }
        if (drillHintAnchor) {
          const hintKey = positionKey(drillHintAnchor.position);
          if (hintKey !== wrongKey && hintKey !== bridgeKey) {
            list.push(
              buildHintMarker(
                drillHintAnchor,
                currentPrompt,
                wrongAttemptCount,
              ),
            );
          }
        }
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

    if (promptRevealed) {
      const list: FretMarker[] = [];
      if (
        drillAnchorPosition &&
        positionKey(drillAnchorPosition) !== positionKey(currentPrompt.position)
      ) {
        const anchorNote = getNoteAt(
          drillAnchorPosition.stringNumber,
          drillAnchorPosition.fret,
        );
        const anchorLabel = formatPitchClass(
          anchorNote.pitchClass,
          notation,
          'sharp',
        );
        list.push({
          position: drillAnchorPosition,
          label: anchorLabel,
          tone: 'preview',
          ariaLabel: `${anchorLabel}, ${i18n.messages.learn.lessonRoles.anchor}`,
          pressed: false,
        });
      }
      const targetLabel = formatPitchClass(
        currentPrompt.note.pitchClass,
        notation,
        currentPrompt.accidental,
      );
      list.push({
        position: currentPrompt.position,
        label: targetLabel,
        tone: 'accent',
        ariaLabel: targetLabel,
      });
      return list;
    }

    const list: FretMarker[] = [
      {
        position: currentPrompt.position,
        label: '?',
        tone: 'target',
      },
    ];
    const targetKey = positionKey(currentPrompt.position);
    const bridgeKey = drillErrorBridge ? positionKey(drillErrorBridge) : null;
    if (drillErrorBridge && bridgeKey !== targetKey) {
      list.push(
        buildBridgeMarker(drillErrorBridge, currentPrompt, wrongAttemptCount),
      );
    }
    if (drillHintAnchor) {
      const hintKey = positionKey(drillHintAnchor.position);
      if (hintKey !== targetKey && hintKey !== bridgeKey) {
        list.push(
          buildHintMarker(drillHintAnchor, currentPrompt, wrongAttemptCount),
        );
      }
    }
    return list;
  });

  const heatmapMasteryFilter = $derived<HeatmapModeFilter>(
    heatmapFilter === 'speed' ? 'combined' : heatmapFilter,
  );
  const combinedNeckSummary = $derived(
    getNeckMasterySummary(progress, 'combined', progressClockMs),
  );
  const heatmapCells = $derived(
    getAllCellMasteries(progress, heatmapMasteryFilter, progressClockMs),
  );
  const combinedHeatmapCells = $derived(
    getAllCellMasteries(progress, 'combined', progressClockMs),
  );
  const trackProgress = $derived(getTrackProgress(progress, progressClockMs));
  const tuneUpPlan = $derived(planDailyTuneUp(progress, progressClockMs));
  const rollingRhythm = $derived(buildRollingRhythm(progress, progressClockMs));
  const craftMilestones = $derived(
    evaluateCraftMilestones(progress, progressClockMs),
  );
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
          heatmapMasteryFilter,
          progressClockMs,
        )
      : null,
  );
  const hasProgress = $derived(
    Object.keys(progress.cards).length > 0 ||
      progress.unlockedChapterIds.length > 0 ||
      progress.testedOutChapterIds.length > 0 ||
      progress.seenLessonChapterIds.length > 0 ||
      progress.totalSessionsCompleted > 0 ||
      Object.keys(progress.dailyPractice ?? {}).length > 0,
  );

  const activeSessionChapter = $derived(
    guidedSession?.chapterId
      ? (getChapterById(guidedSession.chapterId) ?? null)
      : null,
  );
  const activeSessionChapterTitle = $derived(
    activeSessionChapter
      ? getChapterCopy(i18n.messages, activeSessionChapter.id).title
      : null,
  );
  const lessonSweepDefaults = $derived.by(() => {
    if (
      learnScreen.kind !== 'lesson' ||
      learnScreen.chapter.drillKind !== 'one-note-sweep'
    ) {
      return resolveDefaultSweepConfig('available');
    }
    const chapterId = learnScreen.chapter.id;
    const summary = trackProgress.find((item) => item.chapter.id === chapterId);
    return resolveDefaultSweepConfig(summary?.status ?? 'available');
  });
  const effectiveSweepPattern = $derived(
    sweepPatternOverride ?? lessonSweepDefaults.pattern,
  );
  const effectiveSweepDirection = $derived(
    sweepDirectionOverride ?? lessonSweepDefaults.direction,
  );
  const guidedActivePrompt = $derived(
    guidedSession && !guidedSession.blockTransitionPending
      ? guidedSession.currentPrompt
      : null,
  );
  const guidedHighlightedString = $derived(
    guidedActivePrompt?.position.stringNumber ?? null,
  );
  const guidedActiveStrings = $derived(
    guidedActivePrompt?.mode === 'find-fret'
      ? [guidedActivePrompt.position.stringNumber]
      : null,
  );
  const guidedMarkers = $derived.by<FretMarker[]>(() => {
    if (!guidedActivePrompt) {
      return [];
    }
    if (guidedActivePrompt.mode === 'find-fret') {
      const list: FretMarker[] = [];
      const wrongKey = guidedDrillWrongPosition
        ? positionKey(guidedDrillWrongPosition)
        : null;
      if (guidedDrillWrongPosition) {
        const wrongNote = getNoteAt(
          guidedDrillWrongPosition.stringNumber,
          guidedDrillWrongPosition.fret,
        );
        list.push({
          position: guidedDrillWrongPosition,
          label: formatPitchClass(
            wrongNote.pitchClass,
            notation,
            guidedActivePrompt.accidental,
          ),
          tone: 'wrong',
        });
      }
      if (guidedPromptRevealed) {
        const targetKey = positionKey(guidedActivePrompt.position);
        if (guidedAnchorPosition) {
          const anchorKey = positionKey(guidedAnchorPosition);
          if (anchorKey !== targetKey && anchorKey !== wrongKey) {
            const anchorNote = getNoteAt(
              guidedAnchorPosition.stringNumber,
              guidedAnchorPosition.fret,
            );
            const anchorLabel = formatPitchClass(
              anchorNote.pitchClass,
              notation,
              'sharp',
            );
            list.push({
              position: guidedAnchorPosition,
              label: anchorLabel,
              tone: 'preview',
              ariaLabel: `${anchorLabel}, ${i18n.messages.learn.lessonRoles.anchor}`,
              pressed: false,
            });
          }
        }
        const targetLabel = formatPitchClass(
          guidedActivePrompt.note.pitchClass,
          notation,
          guidedActivePrompt.accidental,
        );
        list.push({
          position: guidedActivePrompt.position,
          label: targetLabel,
          tone: 'accent',
          ariaLabel: targetLabel,
        });
      } else if (guidedDrillCorrectPosition) {
        list.push({
          position: guidedDrillCorrectPosition,
          label: formatPitchClass(
            guidedActivePrompt.note.pitchClass,
            notation,
            guidedActivePrompt.accidental,
          ),
          tone: 'correct',
        });
      } else {
        const bridgeKey = guidedErrorBridge
          ? positionKey(guidedErrorBridge)
          : null;
        if (guidedErrorBridge && bridgeKey !== wrongKey) {
          list.push(
            buildBridgeMarker(
              guidedErrorBridge,
              guidedActivePrompt,
              guidedWrongAttemptCount,
            ),
          );
        }
        if (guidedHintAnchor) {
          const hintKey = positionKey(guidedHintAnchor.position);
          if (hintKey !== wrongKey && hintKey !== bridgeKey) {
            list.push(
              buildHintMarker(
                guidedHintAnchor,
                guidedActivePrompt,
                guidedWrongAttemptCount,
              ),
            );
          }
        }
      }
      return list;
    }

    if (guidedPromptSolved) {
      return [
        {
          position: guidedActivePrompt.position,
          label: formatPitchClass(
            guidedActivePrompt.note.pitchClass,
            notation,
            guidedActivePrompt.accidental,
          ),
          tone: 'correct',
        },
      ];
    }

    if (guidedPromptRevealed) {
      const list: FretMarker[] = [];
      if (
        guidedAnchorPosition &&
        positionKey(guidedAnchorPosition) !==
          positionKey(guidedActivePrompt.position)
      ) {
        const anchorNote = getNoteAt(
          guidedAnchorPosition.stringNumber,
          guidedAnchorPosition.fret,
        );
        const anchorLabel = formatPitchClass(
          anchorNote.pitchClass,
          notation,
          'sharp',
        );
        list.push({
          position: guidedAnchorPosition,
          label: anchorLabel,
          tone: 'preview',
          ariaLabel: `${anchorLabel}, ${i18n.messages.learn.lessonRoles.anchor}`,
          pressed: false,
        });
      }
      const targetLabel = formatPitchClass(
        guidedActivePrompt.note.pitchClass,
        notation,
        guidedActivePrompt.accidental,
      );
      list.push({
        position: guidedActivePrompt.position,
        label: targetLabel,
        tone: 'accent',
        ariaLabel: targetLabel,
      });
      return list;
    }

    const list: FretMarker[] = [
      {
        position: guidedActivePrompt.position,
        label: '?',
        tone: 'target',
      },
    ];
    const targetKey = positionKey(guidedActivePrompt.position);
    const bridgeKey = guidedErrorBridge ? positionKey(guidedErrorBridge) : null;
    if (guidedErrorBridge && bridgeKey !== targetKey) {
      list.push(
        buildBridgeMarker(
          guidedErrorBridge,
          guidedActivePrompt,
          guidedWrongAttemptCount,
        ),
      );
    }
    if (guidedHintAnchor) {
      const hintKey = positionKey(guidedHintAnchor.position);
      if (hintKey !== targetKey && hintKey !== bridgeKey) {
        list.push(
          buildHintMarker(
            guidedHintAnchor,
            guidedActivePrompt,
            guidedWrongAttemptCount,
          ),
        );
      }
    }
    return list;
  });

  const lessonPreviewNote = $derived(
    lessonSelectedPosition
      ? getNoteAt(
          lessonSelectedPosition.stringNumber,
          lessonSelectedPosition.fret,
        )
      : null,
  );
  const lessonMarkers = $derived.by<FretMarker[]>(() => {
    if (learnScreen.kind !== 'lesson') {
      return [];
    }
    const list: FretMarker[] = [];
    const seen: string[] = [];
    for (const highlight of learnScreen.chapter.microLessonHighlights) {
      const key = positionKey(highlight.position);
      if (seen.includes(key)) {
        continue;
      }
      seen.push(key);
      const note = getNoteAt(
        highlight.position.stringNumber,
        highlight.position.fret,
      );
      const tone: MarkerTone =
        highlight.role === 'anchor'
          ? 'accent'
          : highlight.role === 'octave'
            ? 'octave'
            : 'target';
      const label = formatPitchClass(note.pitchClass, notation, 'sharp');
      list.push({
        position: highlight.position,
        label,
        tone,
        ariaLabel: `${label}, ${i18n.messages.learn.lessonRoles[highlight.role]}`,
        pressed: false,
      });
    }
    if (
      lessonSelectedPosition &&
      !seen.includes(positionKey(lessonSelectedPosition))
    ) {
      const note = getNoteAt(
        lessonSelectedPosition.stringNumber,
        lessonSelectedPosition.fret,
      );
      const label = formatPitchClass(note.pitchClass, notation, 'sharp');
      list.push({
        position: lessonSelectedPosition,
        label,
        tone: 'preview',
        ariaLabel: label,
      });
    }
    return list;
  });

  const summaryChapterTitle = $derived(
    learnScreen.kind === 'summary' &&
      learnScreen.summary.kind !== 'tune-up' &&
      learnScreen.chapter
      ? getChapterCopy(i18n.messages, learnScreen.chapter.id).title
      : null,
  );
  const summaryPrimaryAction = $derived<SummaryPrimaryAction>(
    learnScreen.kind === 'summary'
      ? resolveSummaryPrimaryAction({
          summary: learnScreen.summary,
          chapter: learnScreen.chapter,
          trackProgress,
          weakSpotCount: weakPositions.length,
          track: DEFAULT_CURRICULUM_TRACK,
        })
      : { kind: 'none' },
  );
  const summaryMarkers = $derived.by<FretMarker[]>(() => {
    if (learnScreen.kind !== 'summary') {
      return [];
    }
    const list: FretMarker[] = [];
    const seen: string[] = [];
    for (const item of learnScreen.summary.leveledUp) {
      const key = positionKey(item.position);
      if (seen.includes(key)) {
        continue;
      }
      seen.push(key);
      const note = getNoteAt(item.position.stringNumber, item.position.fret);
      const label = formatPitchClass(note.pitchClass, notation, 'sharp');
      list.push({
        position: item.position,
        label,
        tone: 'correct',
        ariaLabel: `${label}, ${i18n.messages.learn.summaryLeveledUpMarkerRole}`,
        pulse: true,
      });
    }
    return list;
  });

  function recordAttempt(event: AttemptEvent): void {
    if (!event.firstAttempt) {
      return;
    }
    const options = {
      mirrorOpenOctave:
        event.mode === 'find-fret' &&
        drillConfig.minFret === 0 &&
        drillConfig.maxFret >= MAX_FRET,
    };
    const recorded = recordProgressAttempt(progress, event, options);
    const next =
      recorded === progress
        ? progress
        : syncStickyUnlocks(recorded, event.timestampMs);
    if (guidedBeforeProgress) {
      // A paused guided session diffs against this baseline when it completes;
      // move it too so Free Play gains are not credited to the session summary.
      const recordedBefore = recordProgressAttempt(
        guidedBeforeProgress,
        event,
        options,
      );
      guidedBeforeProgress =
        recordedBefore === guidedBeforeProgress
          ? guidedBeforeProgress
          : syncStickyUnlocks(recordedBefore, event.timestampMs);
    }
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
    const prompt = generatePrompt(targetMode, drillConfig, {
      id: nextPromptId,
      previousKey: options.previousKey ?? null,
      getAccidentalExposure: (pos) =>
        getCardFromState(progress, 'find-fret', pos)?.accidentalExposure,
    });
    nextPromptId += 1;
    currentPrompt = prompt;
    promptStartedMs = performance.now();
    wrongAttemptCount = 0;
    promptSolved = false;
    promptRevealed = false;
    feedback = null;
    drillCorrectPosition = null;
    drillWrongPosition = null;
    drillErrorBridge = null;
    drillHintAnchor = null;
    drillAnchorPosition = null;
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

  function resetGuidedPromptUi(): void {
    guidedPromptStartedMs = performance.now();
    guidedWrongAttemptCount = 0;
    guidedPromptSolved = false;
    guidedPromptRevealed = false;
    guidedFeedback = null;
    guidedDrillCorrectPosition = null;
    guidedDrillWrongPosition = null;
    guidedErrorBridge = null;
    guidedHintAnchor = null;
    guidedAnchorPosition = null;
    guidedCorrectPitchClass = null;
    guidedWrongPitchClasses = [];
  }

  function startGuidedSession(options: {
    kind: SessionKind;
    chapter?: ChapterDefinition;
    focus: SessionFocus;
    orderPreference?: SessionOrderPreference;
    sweepPattern?: SweepPattern;
    sweepDirection?: SweepDirection;
  }): void {
    clearAllTimers();
    const nowMs = Date.now();
    const session = createGuidedSession({
      kind: options.kind,
      chapter: options.chapter,
      focus: options.focus,
      orderPreference: options.orderPreference ?? sessionOrder,
      ...(options.sweepPattern !== undefined
        ? { sweepPattern: options.sweepPattern }
        : {}),
      ...(options.sweepDirection !== undefined
        ? { sweepDirection: options.sweepDirection }
        : {}),
      progress,
      nowMs,
    });
    guidedBeforeProgress = progress;
    guidedSession = session;
    guidedStats = INITIAL_SESSION_STATS;
    guidedFocusPrompt = false;
    hubFocusPending = false;
    resetGuidedPromptUi();
    activeTab = 'learn';
    learnScreen = { kind: 'session' };
    progressClockMs = nowMs;

    if (session.currentPrompt?.mode === 'name-note') {
      audioPlayer.playFrequency(session.currentPrompt.note.frequencyHz);
    }
  }

  function advanceGuidedSession(): void {
    clearGuidedAdvanceTimer();
    if (!guidedSession || guidedSession.completed) {
      return;
    }
    const nowMs = Date.now();
    const sessionChapter = activeSessionChapter;
    const before = guidedBeforeProgress ?? progress;
    const previousMode = guidedSession.currentPrompt?.mode ?? null;
    const previousString =
      guidedSession.currentPrompt?.position.stringNumber ?? null;
    const previousSweepRound =
      guidedSession.activeSweepEntry?.roundIndex ?? null;
    const nextSession = advanceSessionPrompt(guidedSession, progress, {
      nowMs,
    });
    const wasRevealed = guidedPromptRevealed;
    resetGuidedPromptUi();

    if (nextSession.completed) {
      const completedSweepPattern =
        sessionChapter?.drillKind === 'one-note-sweep' &&
        sweepPatternOverride !== null
          ? sweepPatternOverride
          : undefined;
      const completedSweepDirection =
        sessionChapter?.drillKind === 'one-note-sweep' &&
        sweepDirectionOverride !== null
          ? sweepDirectionOverride
          : undefined;
      sweepPatternOverride = null;
      sweepDirectionOverride = null;
      const result = completeGuidedSession(
        nextSession,
        before,
        progress,
        nowMs,
      );
      const finalRoundClean =
        previousSweepRound !== null &&
        (() => {
          const roundAttempts = nextSession.attempts.filter(
            (attempt) => attempt.sweepRoundIndex === previousSweepRound,
          );
          return (
            roundAttempts.length >= 6 &&
            roundAttempts.every(
              (attempt) => attempt.correct && !attempt.revealed,
            )
          );
        })();
      if (result.summary.unlockedChapterIds.length > 0) {
        audioPlayer.playChordCue('chapter-unlock', 0.15);
      } else if ((result.summary.unlockedMilestoneIds?.length ?? 0) > 0) {
        audioPlayer.playChordCue('milestone', 0.15);
      } else if (finalRoundClean) {
        audioPlayer.playChordCue('clean-sweep', 0.15);
      }
      progress = result.progress;
      progressClockMs = nowMs;
      saveProgress(result.progress);
      guidedSession = null;
      guidedBeforeProgress = null;
      summarySelectedPosition = null;
      learnScreen = {
        kind: 'summary',
        summary: result.summary,
        chapter: sessionChapter,
        ...(completedSweepPattern !== undefined
          ? { sweepPattern: completedSweepPattern }
          : {}),
        ...(completedSweepDirection !== undefined
          ? { sweepDirection: completedSweepDirection }
          : {}),
      };
      return;
    }

    guidedSession = nextSession;
    const nextPromptIsNameNote =
      !nextSession.blockTransitionPending &&
      nextSession.currentPrompt?.mode === 'name-note';
    const modeChanged =
      previousMode !== null &&
      nextSession.currentPrompt !== null &&
      nextSession.currentPrompt.mode !== previousMode;
    const findStringChanged =
      previousMode === 'find-fret' &&
      nextSession.currentPrompt?.mode === 'find-fret' &&
      previousString !== null &&
      nextSession.currentPrompt.position.stringNumber !== previousString;
    if (
      !nextSession.blockTransitionPending &&
      (modeChanged ||
        findStringChanged ||
        wasRevealed ||
        (typeof document !== 'undefined' &&
          (document.activeElement === null ||
            document.activeElement === document.body)))
    ) {
      // The control that answered the prompt was disabled or re-rendered, or
      // interleaved mode switched between Fretboard and NotePicker, or a sweep
      // moved to another string (disabling the tapped button); keep keyboard
      // and screen-reader users anchored on the new prompt.
      guidedFocusPrompt = true;
    }
    if (nextPromptIsNameNote && nextSession.currentPrompt) {
      audioPlayer.playFrequency(nextSession.currentPrompt.note.frequencyHz);
    }
  }

  function scheduleGuidedAdvance(): void {
    clearGuidedAdvanceTimer();
    guidedAdvanceTimer = setTimeout(() => {
      guidedAdvanceTimer = null;
      if (
        activeTab === 'learn' &&
        learnScreen.kind === 'session' &&
        guidedSession &&
        !guidedSession.blockTransitionPending &&
        !settingsOpen
      ) {
        advanceGuidedSession();
      }
    }, AUTO_ADVANCE_MS);
  }

  function handleOpenSettings(): void {
    clearAllTimers();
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
      } else if (!promptRevealed) {
        promptStartedMs = performance.now();
      }
    } else if (
      activeTab === 'learn' &&
      learnScreen.kind === 'session' &&
      guidedSession &&
      !guidedSession.blockTransitionPending
    ) {
      if (guidedPromptSolved) {
        advanceGuidedSession();
      } else if (!guidedPromptRevealed) {
        guidedPromptStartedMs = performance.now();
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
      currentPrompt = null;
      wrongAttemptCount = 0;
      promptRevealed = false;
      freePlayFocusPrompt = false;
      drillErrorBridge = null;
      drillHintAnchor = null;
      drillAnchorPosition = null;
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
      position.fret < drillConfig.minFret ||
      position.fret > drillConfig.maxFret
    ) {
      return;
    }

    const tappedNote = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(tappedNote.frequencyHz);

    if (promptSolved || promptRevealed) {
      return;
    }

    const result = evaluateFindFret(currentPrompt, position, drillConfig);
    const isFirst = wrongAttemptCount === 0;
    const responseMs = Math.max(
      0,
      Math.round(performance.now() - promptStartedMs),
    );
    recordAttempt({
      promptId: currentPrompt.id,
      mode: 'find-fret',
      targetPosition: currentPrompt.position,
      targetPitchClass: currentPrompt.note.pitchClass,
      correct: result.correct,
      firstAttempt: isFirst,
      accidental:
        drillConfig.accidentals === 'all'
          ? currentPrompt.accidental
          : undefined,
      responseMs,
      timestampMs: Date.now(),
      tappedPosition: position,
    });

    if (result.correct) {
      promptSolved = true;
      drillWrongPosition = null;
      drillErrorBridge = null;
      drillHintAnchor = null;
      drillCorrectPosition = position;
      stats = updateSessionStats(stats, isFirst);
      feedback = {
        kind: 'find-correct',
        pitchClass: currentPrompt.note.pitchClass,
        accidental: currentPrompt.accidental,
        fret: position.fret,
        speedCue: isFirst ? buildRecallSpeedCue(responseMs, 'find-fret') : null,
      };
      scheduleAdvance('find-fret', currentPrompt.key);
    } else {
      wrongAttemptCount += 1;
      drillWrongPosition = position;
      const hint = analyzeFindFretError(currentPrompt, position, {
        minFret: drillConfig.minFret,
        maxFret: drillConfig.maxFret,
      });
      drillErrorBridge =
        hint && (hint.kind === 'octave-bridge' || hint.kind === 'gb-shift')
          ? hint.anchorPosition
          : null;
      feedback = {
        kind: 'find-wrong',
        pitchClass: tappedNote.pitchClass,
        accidental: currentPrompt.accidental,
        hint,
      };
    }
  }

  function handlePickNote(pitchClass: PitchClass): void {
    if (
      mode !== 'name-note' ||
      !currentPrompt ||
      currentPrompt.mode !== 'name-note' ||
      promptSolved ||
      promptRevealed
    ) {
      return;
    }

    const result = evaluateNameNote(currentPrompt, pitchClass);
    const isFirst = wrongAttemptCount === 0;
    const responseMs = Math.max(
      0,
      Math.round(performance.now() - promptStartedMs),
    );
    recordAttempt({
      promptId: currentPrompt.id,
      mode: 'name-note',
      targetPosition: currentPrompt.position,
      targetPitchClass: currentPrompt.note.pitchClass,
      correct: result.correct,
      firstAttempt: isFirst,
      responseMs,
      timestampMs: Date.now(),
      guessedPitchClass: pitchClass,
    });

    if (result.correct) {
      promptSolved = true;
      drillErrorBridge = null;
      drillHintAnchor = null;
      correctPitchClass = pitchClass;
      stats = updateSessionStats(stats, isFirst);
      audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
      feedback = {
        kind: 'name-correct',
        pitchClass,
        speedCue: isFirst ? buildRecallSpeedCue(responseMs, 'name-note') : null,
      };
      scheduleAdvance('name-note', currentPrompt.key);
    } else {
      wrongAttemptCount += 1;
      if (!wrongPitchClasses.includes(pitchClass)) {
        wrongPitchClasses = [...wrongPitchClasses, pitchClass];
      }
      const hint = analyzeNameNoteError(currentPrompt, pitchClass);
      drillErrorBridge =
        hint && (hint.kind === 'octave-bridge' || hint.kind === 'gb-shift')
          ? hint.anchorPosition
          : null;
      feedback = {
        kind: 'name-wrong',
        pitchClass,
        hint,
      };
    }
  }

  function handleShowAnchor(): void {
    if (
      !currentPrompt ||
      promptSolved ||
      promptRevealed ||
      wrongAttemptCount < 2 ||
      drillHintAnchor !== null
    ) {
      return;
    }
    const anchor = findAnchorForHint(currentPrompt, {
      bounds: {
        minFret: drillConfig.minFret,
        maxFret: drillConfig.maxFret,
      },
      existingBridge: drillErrorBridge,
    });
    if (!anchor) {
      return;
    }
    drillHintAnchor = anchor;
    if (
      drillWrongPosition &&
      positionKey(drillWrongPosition) === positionKey(anchor.position)
    ) {
      drillWrongPosition = null;
    }
    feedback = { kind: 'anchor-hint', anchor };
    freePlayFocusPrompt = true;
  }

  function handleReveal(): void {
    if (!currentPrompt || promptSolved || promptRevealed) {
      return;
    }
    audioPlayer.playFrequency(currentPrompt.note.frequencyHz);
    if (wrongAttemptCount === 0) {
      const responseMs = Math.max(
        0,
        Math.round(performance.now() - promptStartedMs),
      );
      const timestampMs = Date.now();
      if (currentPrompt.mode === 'find-fret') {
        recordAttempt({
          promptId: currentPrompt.id,
          mode: 'find-fret',
          targetPosition: currentPrompt.position,
          targetPitchClass: currentPrompt.note.pitchClass,
          correct: false,
          firstAttempt: true,
          revealed: true,
          accidental:
            drillConfig.accidentals === 'all'
              ? currentPrompt.accidental
              : undefined,
          responseMs,
          timestampMs,
          tappedPosition: currentPrompt.position,
        });
      } else {
        recordAttempt({
          promptId: currentPrompt.id,
          mode: 'name-note',
          targetPosition: currentPrompt.position,
          targetPitchClass: currentPrompt.note.pitchClass,
          correct: false,
          firstAttempt: true,
          revealed: true,
          responseMs,
          timestampMs,
          guessedPitchClass: currentPrompt.note.pitchClass,
        });
      }
    }
    const anchor = findNearestAnchor(currentPrompt.position, {
      minFret: drillConfig.minFret,
      maxFret: drillConfig.maxFret,
    });
    promptRevealed = true;
    drillErrorBridge = null;
    drillHintAnchor = null;
    drillAnchorPosition = anchor?.position ?? null;
    stats = updateSessionStats(stats, false);
    feedback =
      currentPrompt.mode === 'find-fret'
        ? {
            kind: 'find-revealed',
            pitchClass: currentPrompt.note.pitchClass,
            accidental: currentPrompt.accidental,
            fret: currentPrompt.position.fret,
            anchor,
          }
        : {
            kind: 'name-revealed',
            pitchClass: currentPrompt.note.pitchClass,
            anchor,
          };
  }

  function handleGuidedSelectFret(position: FretPosition): void {
    if (!guidedSession || !guidedActivePrompt) {
      return;
    }
    if (guidedActivePrompt.mode === 'name-note') {
      audioPlayer.playFrequency(guidedActivePrompt.note.frequencyHz);
      return;
    }
    if (position.stringNumber !== guidedActivePrompt.position.stringNumber) {
      return;
    }

    const tappedNote = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(tappedNote.frequencyHz);

    if (guidedPromptSolved || guidedPromptRevealed) {
      return;
    }

    const result = evaluateFindFret(guidedActivePrompt, position, {
      minFret: 0,
      maxFret: MAX_FRET,
    });
    const isFirst = guidedWrongAttemptCount === 0;
    const responseMs = Math.max(
      0,
      Math.round(performance.now() - guidedPromptStartedMs),
    );
    const nowMs = Date.now();
    const submitted = submitSessionAttempt(
      guidedSession,
      {
        promptId: guidedActivePrompt.id,
        mode: 'find-fret',
        targetPosition: guidedActivePrompt.position,
        targetPitchClass: guidedActivePrompt.note.pitchClass,
        correct: result.correct,
        firstAttempt: isFirst,
        accidental:
          guidedSession.accidentalFilter !== 'sharp' &&
          guidedSession.accidentalFilter !== 'flat'
            ? guidedActivePrompt.accidental
            : undefined,
        responseMs,
        timestampMs: nowMs,
        tappedPosition: position,
      },
      progress,
    );
    guidedSession = submitted.session;
    if (submitted.progress !== progress) {
      progress = submitted.progress;
      progressClockMs = nowMs;
      saveProgress(submitted.progress);
    }

    if (result.correct) {
      guidedPromptSolved = true;
      guidedDrillWrongPosition = null;
      guidedErrorBridge = null;
      guidedHintAnchor = null;
      guidedDrillCorrectPosition = position;
      guidedStats = updateSessionStats(guidedStats, isFirst);
      guidedFeedback = {
        kind: 'find-correct',
        pitchClass: guidedActivePrompt.note.pitchClass,
        accidental: guidedActivePrompt.accidental,
        fret: position.fret,
        speedCue: isFirst ? buildRecallSpeedCue(responseMs, 'find-fret') : null,
      };
      const isFinalPrompt =
        submitted.session.completedPrompts + 1 >=
        submitted.session.totalTargetPrompts;
      const sweepEntry = submitted.session.activeSweepEntry;
      if (
        !isFinalPrompt &&
        submitted.session.drillKind === 'one-note-sweep' &&
        !submitted.session.currentPromptIsReask &&
        sweepEntry != null
      ) {
        const roundIdx = sweepEntry.roundIndex;
        const roundHasMore = submitted.session.sweepQueue.some(
          (entry) => entry.roundIndex === roundIdx,
        );
        if (!roundHasMore) {
          const roundAttempts = submitted.session.attempts.filter(
            (attempt) => attempt.sweepRoundIndex === roundIdx,
          );
          if (
            roundAttempts.length >= 6 &&
            roundAttempts.every(
              (attempt) => attempt.correct && !attempt.revealed,
            )
          ) {
            audioPlayer.playChordCue('clean-sweep', 0.22);
          }
        }
      }
      scheduleGuidedAdvance();
    } else {
      guidedWrongAttemptCount += 1;
      guidedDrillWrongPosition = position;
      const hint = analyzeFindFretError(guidedActivePrompt, position, {
        minFret: 0,
        maxFret: MAX_FRET,
      });
      guidedErrorBridge =
        hint && (hint.kind === 'octave-bridge' || hint.kind === 'gb-shift')
          ? hint.anchorPosition
          : null;
      guidedFeedback = {
        kind: 'find-wrong',
        pitchClass: tappedNote.pitchClass,
        accidental: guidedActivePrompt.accidental,
        hint,
      };
    }
  }

  function handleGuidedPickNote(pitchClass: PitchClass): void {
    if (
      !guidedSession ||
      !guidedActivePrompt ||
      guidedActivePrompt.mode !== 'name-note' ||
      guidedPromptSolved ||
      guidedPromptRevealed
    ) {
      return;
    }

    const result = evaluateNameNote(guidedActivePrompt, pitchClass);
    const isFirst = guidedWrongAttemptCount === 0;
    const responseMs = Math.max(
      0,
      Math.round(performance.now() - guidedPromptStartedMs),
    );
    const nowMs = Date.now();
    const submitted = submitSessionAttempt(
      guidedSession,
      {
        promptId: guidedActivePrompt.id,
        mode: 'name-note',
        targetPosition: guidedActivePrompt.position,
        targetPitchClass: guidedActivePrompt.note.pitchClass,
        correct: result.correct,
        firstAttempt: isFirst,
        responseMs,
        timestampMs: nowMs,
        guessedPitchClass: pitchClass,
      },
      progress,
    );
    guidedSession = submitted.session;
    if (submitted.progress !== progress) {
      progress = submitted.progress;
      progressClockMs = nowMs;
      saveProgress(submitted.progress);
    }

    if (result.correct) {
      guidedPromptSolved = true;
      guidedErrorBridge = null;
      guidedHintAnchor = null;
      guidedCorrectPitchClass = pitchClass;
      guidedStats = updateSessionStats(guidedStats, isFirst);
      audioPlayer.playFrequency(guidedActivePrompt.note.frequencyHz);
      guidedFeedback = {
        kind: 'name-correct',
        pitchClass,
        speedCue: isFirst ? buildRecallSpeedCue(responseMs, 'name-note') : null,
      };
      scheduleGuidedAdvance();
    } else {
      guidedWrongAttemptCount += 1;
      if (!guidedWrongPitchClasses.includes(pitchClass)) {
        guidedWrongPitchClasses = [...guidedWrongPitchClasses, pitchClass];
      }
      const hint = analyzeNameNoteError(guidedActivePrompt, pitchClass);
      guidedErrorBridge =
        hint && (hint.kind === 'octave-bridge' || hint.kind === 'gb-shift')
          ? hint.anchorPosition
          : null;
      guidedFeedback = {
        kind: 'name-wrong',
        pitchClass,
        hint,
      };
    }
  }

  function handleGuidedShowAnchor(): void {
    if (
      !guidedSession ||
      !guidedActivePrompt ||
      guidedPromptSolved ||
      guidedPromptRevealed ||
      guidedWrongAttemptCount < 2 ||
      guidedHintAnchor !== null
    ) {
      return;
    }
    const anchor = findAnchorForHint(guidedActivePrompt, {
      bounds: { minFret: 0, maxFret: MAX_FRET },
      existingBridge: guidedErrorBridge,
    });
    if (!anchor) {
      return;
    }
    guidedHintAnchor = anchor;
    if (
      guidedDrillWrongPosition &&
      positionKey(guidedDrillWrongPosition) === positionKey(anchor.position)
    ) {
      guidedDrillWrongPosition = null;
    }
    guidedFeedback = { kind: 'anchor-hint', anchor };
    guidedFocusPrompt = true;
  }

  function handleGuidedReveal(): void {
    if (
      !guidedSession ||
      !guidedActivePrompt ||
      guidedPromptSolved ||
      guidedPromptRevealed
    ) {
      return;
    }
    audioPlayer.playFrequency(guidedActivePrompt.note.frequencyHz);
    const nowMs = Date.now();
    const revealed = revealSessionPrompt(guidedSession, progress, {
      responseMs: Math.max(
        0,
        Math.round(performance.now() - guidedPromptStartedMs),
      ),
      timestampMs: nowMs,
    });
    guidedSession = revealed.session;
    if (revealed.progress !== progress) {
      progress = revealed.progress;
      progressClockMs = nowMs;
      saveProgress(revealed.progress);
    }
    const anchor = findNearestAnchor(guidedActivePrompt.position);
    guidedPromptRevealed = true;
    guidedErrorBridge = null;
    guidedHintAnchor = null;
    guidedAnchorPosition = anchor?.position ?? null;
    guidedStats = updateSessionStats(guidedStats, false);
    guidedFeedback =
      guidedActivePrompt.mode === 'find-fret'
        ? {
            kind: 'find-revealed',
            pitchClass: guidedActivePrompt.note.pitchClass,
            accidental: guidedActivePrompt.accidental,
            fret: guidedActivePrompt.position.fret,
            anchor,
          }
        : {
            kind: 'name-revealed',
            pitchClass: guidedActivePrompt.note.pitchClass,
            anchor,
          };
  }

  function handleGuidedReplay(): void {
    if (guidedActivePrompt) {
      audioPlayer.playFrequency(guidedActivePrompt.note.frequencyHz);
    }
  }

  function handleGuidedSkip(): void {
    if (
      !guidedSession ||
      guidedSession.blockTransitionPending ||
      guidedSession.completed
    ) {
      return;
    }
    advanceGuidedSession();
  }

  function handleContinueBlockTransition(): void {
    if (!guidedSession || !guidedSession.blockTransitionPending) {
      return;
    }
    guidedSession = acknowledgeBlockTransition(guidedSession);
    guidedFocusPrompt = true;
    guidedPromptStartedMs = performance.now();
    if (guidedSession.currentPrompt?.mode === 'name-note') {
      audioPlayer.playFrequency(guidedSession.currentPrompt.note.frequencyHz);
    }
  }

  function handleExitGuidedSession(): void {
    if (
      guidedSession &&
      (guidedPromptSolved || guidedPromptRevealed) &&
      !guidedSession.blockTransitionPending &&
      guidedSession.completedPrompts + 1 >= guidedSession.totalTargetPrompts
    ) {
      // The final prompt is already answered; finish instead of discarding
      // the session (and a possibly passed test-out).
      advanceGuidedSession();
      return;
    }
    clearGuidedAdvanceTimer();
    guidedSession = null;
    guidedBeforeProgress = null;
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    hubFocusPending = true;
    learnScreen = { kind: 'hub' };
    progressClockMs = Date.now();
  }

  function handleSkip(): void {
    if (mode === 'explore' || !currentPrompt) {
      return;
    }
    const wasRevealed = promptRevealed;
    startPrompt(mode, {
      previousKey: currentPrompt.key,
      playOnStart: mode === 'name-note',
    });
    if (wasRevealed) {
      freePlayFocusPrompt = true;
    }
  }

  function handleClear(): void {
    const cleared = selectedPosition;
    const doc = globalThis.document;
    const readoutEl = doc?.querySelector('.readout');
    const focusInsideReadout = Boolean(
      readoutEl && doc?.activeElement && readoutEl.contains(doc.activeElement),
    );
    selectedPosition = null;
    if (focusInsideReadout) {
      const target =
        (cleared
          ? doc?.querySelector<HTMLButtonElement>(
              `button.cell[data-pos="${cleared.stringNumber}:${cleared.fret}"]:not(:disabled)`,
            )
          : null) ??
        doc?.querySelector<HTMLButtonElement>('button.cell:not(:disabled)');
      target?.focus();
    }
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
      if (learnScreen.kind === 'lesson' && lessonPreviewNote) {
        audioPlayer.playFrequency(lessonPreviewNote.frequencyHz);
      } else if (learnScreen.kind === 'summary' && summarySelectedPosition) {
        const note = getNoteAt(
          summarySelectedPosition.stringNumber,
          summarySelectedPosition.fret,
        );
        audioPlayer.playFrequency(note.frequencyHz);
      } else if (
        learnScreen.kind === 'session' &&
        guidedActivePrompt?.mode === 'name-note'
      ) {
        audioPlayer.playFrequency(guidedActivePrompt.note.frequencyHz);
      } else if (learnScreen.kind === 'hub' && selectedHeatmapPosition) {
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
    clearAllTimers();
    activeTab = nextTab;
    hubFocusPending = false;
    freePlayFocusPrompt = false;
    guidedFocusPrompt = false;
    if (nextTab === 'learn') {
      progressClockMs = Date.now();
      if (
        learnScreen.kind === 'session' &&
        guidedSession &&
        !guidedSession.blockTransitionPending
      ) {
        if (guidedPromptSolved) {
          advanceGuidedSession();
        } else if (!guidedPromptRevealed) {
          guidedPromptStartedMs = performance.now();
        }
      }
      return;
    }
    if (mode !== 'explore' && currentPrompt) {
      if (promptSolved) {
        startPrompt(mode, {
          previousKey: currentPrompt.key,
          playOnStart: mode === 'name-note',
        });
      } else if (!promptRevealed) {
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

  function handleSelectLessonFret(position: FretPosition): void {
    lessonSelectedPosition = position;
    const note = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(note.frequencyHz);
  }

  function handleSelectSummaryFret(position: FretPosition): void {
    summarySelectedPosition = position;
    const note = getNoteAt(position.stringNumber, position.fret);
    audioPlayer.playFrequency(note.frequencyHz);
  }

  function handleOpenLesson(chapter: ChapterDefinition): void {
    clearGuidedAdvanceTimer();
    guidedSession = null;
    guidedBeforeProgress = null;
    lessonSelectedPosition = null;
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    learnScreen = { kind: 'lesson', chapter };
  }

  function handlePracticeChapter(chapter: ChapterDefinition): void {
    if (!progress.seenLessonChapterIds.includes(chapter.id)) {
      handleOpenLesson(chapter);
      return;
    }
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    startGuidedSession({
      kind: 'chapter',
      chapter,
      focus: sessionFocus,
    });
  }

  function handleStartFromLesson(chapter: ChapterDefinition): void {
    const nowMs = Date.now();
    const updated = markLessonSeen(progress, chapter.id, nowMs);
    if (updated !== progress) {
      progress = updated;
      progressClockMs = nowMs;
      saveProgress(updated);
    }
    startGuidedSession({
      kind: 'chapter',
      chapter,
      focus: sessionFocus,
      ...(chapter.drillKind === 'one-note-sweep'
        ? {
            sweepPattern: effectiveSweepPattern,
            sweepDirection: effectiveSweepDirection,
          }
        : {}),
    });
  }

  function handleTestOutChapter(chapter: ChapterDefinition): void {
    startGuidedSession({
      kind: 'test-out',
      chapter,
      focus: 'both',
      // Only honor a non-default order preference when the toggle is visible.
      orderPreference: sessionFocus === 'both' ? sessionOrder : 'auto',
    });
  }

  function handleDrillWeakSpots(): void {
    if (weakPositions.length === 0) {
      return;
    }
    startGuidedSession({
      kind: 'weak-spots',
      focus: sessionFocus,
    });
  }

  function handleStartTuneUp(): void {
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    startGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      orderPreference: sessionFocus === 'both' ? sessionOrder : 'auto',
    });
  }

  function handleSummaryPrimaryAction(): void {
    if (learnScreen.kind !== 'summary') {
      return;
    }
    const action = summaryPrimaryAction;
    switch (action.kind) {
      case 'next-chapter':
        handlePracticeChapter(action.chapter);
        return;
      case 'retry-test-out':
        handleTestOutChapter(action.chapter);
        return;
      case 'tune-up':
        handleStartTuneUp();
        return;
      case 'practice-chapter': {
        const savedPattern = learnScreen.sweepPattern;
        const savedDirection = learnScreen.sweepDirection;
        sweepPatternOverride = savedPattern ?? null;
        sweepDirectionOverride = savedDirection ?? null;
        startGuidedSession({
          kind: 'chapter',
          chapter: action.chapter,
          focus: sessionFocus,
          ...(savedPattern !== undefined ? { sweepPattern: savedPattern } : {}),
          ...(savedDirection !== undefined
            ? { sweepDirection: savedDirection }
            : {}),
        });
        return;
      }
      case 'weak-spots':
        startGuidedSession({ kind: 'weak-spots', focus: sessionFocus });
        return;
      case 'none':
        handleBackToLearnHub();
        return;
    }
  }

  function handleBackToLearnHub(): void {
    clearGuidedAdvanceTimer();
    guidedSession = null;
    guidedBeforeProgress = null;
    lessonSelectedPosition = null;
    summarySelectedPosition = null;
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    hubFocusPending = true;
    learnScreen = { kind: 'hub' };
    progressClockMs = Date.now();
  }

  function handleResetProgress(): void {
    clearGuidedAdvanceTimer();
    clearProgress();
    progress = createEmptyProgressState();
    selectedHeatmapPosition = null;
    selectedChapterId = null;
    lessonSelectedPosition = null;
    summarySelectedPosition = null;
    sweepPatternOverride = null;
    sweepDirectionOverride = null;
    guidedSession = null;
    guidedBeforeProgress = null;
    learnScreen = { kind: 'hub' };
    progressClockMs = Date.now();
  }
</script>

<main
  class="workspace"
  data-view={activeTab}
  data-mobile-pane={activeTab === 'learn' && learnScreen.kind === 'hub'
    ? learnMobilePane
    : undefined}
  data-learn-screen={activeTab === 'learn' ? learnScreen.kind : undefined}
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
      {:else if currentPrompt}
        <PromptHeader
          prompt={currentPrompt}
          {notation}
          {stats}
          {feedback}
          {muted}
          solved={promptSolved}
          revealed={promptRevealed}
          showAnchorNudge={wrongAttemptCount >= 2 && drillHintAnchor === null}
          onPlayPrompt={mode === 'name-note' ? handleReplay : undefined}
          onShowAnchor={handleShowAnchor}
          onReveal={handleReveal}
          onSkip={handleSkip}
          focusOnMount={freePlayFocusPrompt}
          onFocused={() => (freePlayFocusPrompt = false)}
        />
        {#if mode === 'name-note'}
          <NotePicker
            {notation}
            {correctPitchClass}
            {wrongPitchClasses}
            revealedPitchClass={promptRevealed
              ? currentPrompt.note.pitchClass
              : null}
            disabled={promptSolved || promptRevealed}
            onPick={handlePickNote}
          />
        {/if}
      {/if}
    {:else if learnScreen.kind === 'hub'}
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
          {sessionFocus}
          {sessionOrder}
          {tuneUpPlan}
          {rollingRhythm}
          {craftMilestones}
          onStartTuneUp={handleStartTuneUp}
          onChangeSessionFocus={(next) => (sessionFocus = next)}
          onChangeSessionOrder={(next) => (sessionOrder = next)}
          onSelectChapterMap={handleSelectChapterMap}
          onOpenLesson={handleOpenLesson}
          onTestOutChapter={handleTestOutChapter}
          onPracticeChapter={handlePracticeChapter}
          onDrillWeakSpots={handleDrillWeakSpots}
          focusHeadingOnMount={hubFocusPending}
          onHeadingFocused={() => (hubFocusPending = false)}
        />
      </div>
    {:else if learnScreen.kind === 'lesson'}
      <div class="learn-scroll">
        <MicroLessonCard
          chapter={learnScreen.chapter}
          {notation}
          {sessionFocus}
          {sessionOrder}
          sweepPattern={effectiveSweepPattern}
          sweepDirection={effectiveSweepDirection}
          previewNote={lessonPreviewNote}
          onChangeFocus={(next) => (sessionFocus = next)}
          onChangeOrder={(next) => (sessionOrder = next)}
          onChangeSweepPattern={(next) => (sweepPatternOverride = next)}
          onChangeSweepDirection={(next) => (sweepDirectionOverride = next)}
          onStart={() =>
            learnScreen.kind === 'lesson' &&
            handleStartFromLesson(learnScreen.chapter)}
          onBack={handleBackToLearnHub}
        />
      </div>
    {:else if learnScreen.kind === 'session'}
      {#if guidedSession}
        <SessionBanner
          session={guidedSession}
          chapterTitle={activeSessionChapterTitle}
          {notation}
          {muted}
          onToggleMute={handleToggleMute}
          onExit={handleExitGuidedSession}
          onContinueBlock={handleContinueBlockTransition}
        />
        {#if guidedActivePrompt}
          <PromptHeader
            prompt={guidedActivePrompt}
            {notation}
            stats={guidedStats}
            feedback={guidedFeedback}
            {muted}
            solved={guidedPromptSolved}
            revealed={guidedPromptRevealed}
            showAnchorNudge={guidedWrongAttemptCount >= 2 &&
              guidedHintAnchor === null}
            onPlayPrompt={guidedActivePrompt.mode === 'name-note'
              ? handleGuidedReplay
              : undefined}
            onShowAnchor={handleGuidedShowAnchor}
            onReveal={handleGuidedReveal}
            onSkip={handleGuidedSkip}
            focusOnMount={guidedFocusPrompt}
            onFocused={() => (guidedFocusPrompt = false)}
          />
          {#if guidedActivePrompt.mode === 'name-note'}
            <NotePicker
              {notation}
              correctPitchClass={guidedCorrectPitchClass}
              wrongPitchClasses={guidedWrongPitchClasses}
              revealedPitchClass={guidedPromptRevealed
                ? guidedActivePrompt.note.pitchClass
                : null}
              disabled={guidedPromptSolved || guidedPromptRevealed}
              onPick={handleGuidedPickNote}
            />
          {/if}
        {/if}
      {/if}
    {:else if learnScreen.kind === 'summary'}
      <div class="learn-scroll">
        <SessionSummaryCard
          summary={learnScreen.summary}
          chapterTitle={summaryChapterTitle}
          primaryAction={summaryPrimaryAction}
          {notation}
          selectedPosition={summarySelectedPosition}
          onSelectPosition={handleSelectSummaryFret}
          onPrimaryAction={handleSummaryPrimaryAction}
          onBackToLearn={handleBackToLearnHub}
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
    {:else if learnScreen.kind === 'hub'}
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
        heatmapView={heatmapFilter}
        highlightedPositions={selectedChapter?.positions ?? null}
        selectedPosition={selectedHeatmapPosition}
        onSelect={handleSelectHeatmapFret}
      />
    {:else if learnScreen.kind === 'lesson'}
      <Fretboard markers={lessonMarkers} onSelect={handleSelectLessonFret} />
    {:else if learnScreen.kind === 'session'}
      <Fretboard
        markers={guidedMarkers}
        highlightedString={guidedHighlightedString}
        activeStrings={guidedActiveStrings}
        interactive={guidedActivePrompt !== null}
        onSelect={handleGuidedSelectFret}
      />
    {:else if learnScreen.kind === 'summary'}
      <Fretboard
        markers={summaryMarkers}
        heatmapCells={combinedHeatmapCells}
        highlightedPositions={learnScreen.summary.kind === 'tune-up'
          ? null
          : (learnScreen.chapter?.positions ?? null)}
        selectedPosition={summarySelectedPosition}
        onSelect={handleSelectSummaryFret}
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
    min-width: 0;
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
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem 0.25rem;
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

  @media (max-width: 51.999rem) {
    .workspace[data-view='learn'][data-learn-screen='lesson'],
    .workspace[data-view='learn'][data-learn-screen='summary'] {
      height: auto;
      max-height: none;
      min-height: 100dvh;
      overflow: visible;
    }

    .workspace[data-view='learn'][data-learn-screen='lesson'] .learn-scroll,
    .workspace[data-view='learn'][data-learn-screen='summary'] .learn-scroll {
      flex: none;
      overflow: visible;
    }

    .workspace[data-view='learn'][data-learn-screen='lesson'] .board-stage,
    .workspace[data-view='learn'][data-learn-screen='summary'] .board-stage {
      flex: none;
      height: 32rem;
    }
  }

  @media (max-height: 43rem), (max-width: 51.999rem) and (max-height: 48rem) {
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
      padding-block: var(--space-4);
    }

    .workspace[data-view='learn'] .board-stage {
      position: sticky;
      top: var(--space-4);
      height: min(calc(100dvh - 2rem), 42rem);
      min-height: 31rem;
    }
  }

  @media (max-width: 22.999rem) {
    .version-pill {
      display: none;
    }
  }

  @media (forced-colors: active) {
    .workspace-tab[aria-pressed='true'],
    .subtab-btn[aria-pressed='true'],
    .toggle-btn[aria-pressed='true'],
    .mode-btn[aria-pressed='true'],
    .settings-btn[aria-expanded='true'] {
      background: Highlight;
      color: HighlightText;
    }

    .settings-btn[aria-expanded='true'] {
      border-color: Highlight;
    }

    .due-dot {
      background: Highlight;
    }

    .workspace-tab[aria-pressed='true'] .due-dot {
      background: HighlightText;
    }

    .pill-success {
      border-color: Highlight;
    }

    .dot {
      background: CanvasText;
    }
  }
</style>
