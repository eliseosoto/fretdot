import type { CLEAN_TONE_ID, KARPLUS_STRONG_ID } from '$lib/audio';
import type { GuitarStringNumber } from '$lib/music';
import type { AccidentalFilter, DrillMode } from '$lib/practice';
import type {
  ChapterStatus,
  CraftMilestoneId,
  DefaultChapterId,
  HeatmapViewMode,
  MasteryTier,
  MicroLessonHighlight,
  SessionFocus,
  SessionOrderPreference,
  SpeedBand,
  SweepDirection,
  SweepPattern,
} from '$lib/progress';

export const SUPPORTED_LOCALES = ['en-US', 'es-MX'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_PREFERENCES = ['auto', ...SUPPORTED_LOCALES] as const;
export type LocalePreference = (typeof LOCALE_PREFERENCES)[number];

export const DEFAULT_LOCALE: SupportedLocale = 'en-US';

export const LOCALE_AUTONYMS: Readonly<Record<SupportedLocale, string>> = {
  'en-US': 'English',
  'es-MX': 'Español (MX)',
};

export const LOCALE_FULL_AUTONYMS: Readonly<Record<SupportedLocale, string>> = {
  'en-US': 'English (US)',
  'es-MX': 'Español (MX)',
};

export type BuiltinAudioEngineId =
  typeof KARPLUS_STRONG_ID | typeof CLEAN_TONE_ID;

export type PromptPart =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'note'; readonly value: string }
  | { readonly kind: 'emphasis'; readonly value: string };

export interface AudioEngineMessages {
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface ChapterMessages {
  readonly title: string;
  readonly subtitle: string;
  readonly takeaway: string;
}

export interface MessageCatalog {
  readonly meta: {
    readonly description: string;
  };
  readonly topbar: {
    readonly notationGroupLabel: string;
    readonly notationEnglish: string;
    readonly notationSolfege: string;
    readonly settingsLabel: string;
  };
  readonly nav: {
    readonly groupLabel: string;
    readonly learn: string;
    readonly freePlay: string;
    readonly dueBadgeLabel: (count: number) => string;
  };
  readonly intro: {
    readonly tagline: string;
    readonly statusLabel: string;
    readonly offlineReady: string;
    readonly tuningRange: (minFret: number, maxFret: number) => string;
  };
  readonly modes: {
    readonly groupLabel: string;
    readonly labels: Readonly<Record<DrillMode, string>>;
  };
  readonly audio: {
    readonly groupLabel: string;
    readonly muteSound: string;
    readonly unmuteSound: string;
    readonly muted: string;
    readonly sound: string;
    readonly engines: Readonly<
      Record<BuiltinAudioEngineId, AudioEngineMessages>
    >;
  };
  readonly readout: {
    readonly sectionLabel: string;
    readonly octaveAndFrequency: (octave: number, hz: number) => string;
    readonly positionDetail: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly replayLabel: string;
    readonly clearLabel: string;
    readonly clear: string;
    readonly emptyTitle: string;
    readonly emptySubtitle: (minFret: number, maxFret: number) => string;
  };
  readonly prompt: {
    readonly sectionLabel: string;
    readonly findFretParts: (
      noteLabel: string,
      stringNumber: GuitarStringNumber,
    ) => readonly PromptPart[];
    readonly nameNoteParts: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => readonly PromptPart[];
    readonly findHint: string;
    readonly nameHint: string;
    readonly feedbackFindCorrect: (noteLabel: string, fret: number) => string;
    readonly feedbackFindWrong: (noteLabel: string) => string;
    readonly feedbackFindWrongWithHint: (
      noteLabel: string,
      hint: string,
    ) => string;
    readonly feedbackFindRevealed: (
      noteLabel: string,
      fret: number,
      anchorHint: string | null,
    ) => string;
    readonly feedbackNameCorrect: (noteLabel: string) => string;
    readonly feedbackNameWrong: (noteLabel: string) => string;
    readonly feedbackNameWrongWithHint: (
      noteLabel: string,
      hint: string,
    ) => string;
    readonly feedbackNameRevealed: (
      noteLabel: string,
      anchorHint: string | null,
    ) => string;
    readonly speedSeconds: (ms: number) => string;
    readonly speedInstant: string;
    readonly errorHalfStepHint: (
      lowerNote: string,
      upperNote: string,
    ) => string;
    readonly errorOctaveBridgeHint: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly errorGbShiftHint: (
      lowerStringNote: string,
      upperStringNote: string,
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly showAnchor: string;
    readonly anchorNudgeFret: (noteLabel: string, fret: number) => string;
    readonly anchorNudgeOctave: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly feedbackAnchorHint: (anchorLabel: string) => string;
    readonly anchorFretHint: (noteLabel: string, fret: number) => string;
    readonly anchorOctaveHint: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly scoreLabel: string;
    readonly scoreRatio: (correct: number, completed: number) => string;
    readonly streak: (count: number) => string;
    readonly playTargetLabel: string;
    readonly reveal: string;
    readonly revealLabel: string;
    readonly next: string;
    readonly skip: string;
  };
  readonly picker: {
    readonly groupLabel: string;
  };
  readonly fretboard: {
    readonly sectionLabel: string;
    readonly groupLabel: string;
    readonly cellLabel: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly heatmapCellLabel: (
      stringNumber: GuitarStringNumber,
      fret: number,
      tierLabel: string,
      isDue: boolean,
    ) => string;
    readonly speedCellLabel: (
      stringNumber: GuitarStringNumber,
      fret: number,
      speedLabel: string,
      secondsLabel: string | null,
      isDue: boolean,
    ) => string;
    readonly markerRoles: {
      readonly wrong: string;
      readonly target: string;
    };
  };
  readonly learn: {
    readonly subnavLabel: string;
    readonly tabPath: string;
    readonly tabHeatmap: string;
    readonly summaryTitle: string;
    readonly practicedRatio: (practiced: number, total: number) => string;
    readonly masteredLabel: string;
    readonly dueLabel: string;
    readonly accuracyLabel: string;
    readonly speedLabel: string;
    readonly noDataDash: string;
    readonly percent: (ratio: number) => string;
    readonly seconds: (ms: number) => string;
    readonly integer: (value: number) => string;
    readonly tuneUpTitle: string;
    readonly tuneUpDurationBadge: string;
    readonly tuneUpStart: string;
    readonly tuneUpSessionTitle: string;
    readonly tuneUpSummaryTitle: string;
    readonly tuneUpAgain: string;
    readonly tuneUpDuePart: (count: number) => string;
    readonly tuneUpSweepPart: (count: number) => string;
    readonly tuneUpChapterPart: (count: number, title: string) => string;
    readonly tuneUpMaintenancePart: (count: number) => string;
    readonly tuneUpPromptsCount: (count: number) => string;
    readonly rhythmTitle: string;
    readonly rhythmWeekSummary: (count: number) => string;
    readonly rhythmMonthSummary: (count: number) => string;
    readonly rhythmGridLabel: (practicedToday: boolean) => string;
    readonly milestonesTitle: string;
    readonly milestoneEarnedLabel: string;
    readonly milestonesEarnedRatio: (earned: number, total: number) => string;
    readonly milestones: Readonly<
      Record<
        CraftMilestoneId,
        { readonly title: string; readonly subtitle: string }
      >
    >;
    readonly drillWeakSpots: string;
    readonly drillWeakSpotsCount: (count: number) => string;
    readonly noWeakSpotsHint: string;
    readonly chaptersTitle: string;
    readonly sessionFocusGroupLabel: string;
    readonly sessionFocusLabels: Readonly<Record<SessionFocus, string>>;
    readonly sessionOrderGroupLabel: string;
    readonly sessionOrderLabels: Readonly<
      Record<SessionOrderPreference, string>
    >;
    readonly chapterOrder: (order: number) => string;
    readonly chapterStatusLabels: Readonly<Record<ChapterStatus, string>>;
    readonly chapterProgressRatio: (familiar: number, total: number) => string;
    readonly inspectOnMap: string;
    readonly showingOnMap: string;
    readonly openLesson: string;
    readonly testOut: string;
    readonly practiceChapter: string;
    readonly lockedHint: string;
    readonly heatmapModeGroupLabel: string;
    readonly heatmapModeLabels: Readonly<Record<HeatmapViewMode, string>>;
    readonly clearChapterFilterLabel: string;
    readonly inspectorScopeCleared: string;
    readonly legendLabel: string;
    readonly tierLabels: Readonly<Record<MasteryTier, string>>;
    readonly speedLegendLabel: string;
    readonly speedBandLabels: Readonly<Record<SpeedBand, string>>;
    readonly speedBandShortLabels: Readonly<Record<SpeedBand, string>>;
    readonly dueBadge: string;
    readonly inspectorSectionLabel: string;
    readonly inspectorEmptyTitle: string;
    readonly inspectorEmptySubtitle: string;
    readonly inspectorFindLabel: string;
    readonly inspectorNameLabel: string;
    readonly inspectorNeedsDirection: (modeLabel: string) => string;
    readonly inspectorReps: (count: number) => string;
    readonly lessonSectionLabel: string;
    readonly lessonHighlightLegendLabel: string;
    readonly lessonRoles: Readonly<
      Record<MicroLessonHighlight['role'], string>
    >;
    readonly lessonInteractiveHint: string;
    readonly startSession: string;
    readonly backToPath: string;
    readonly sessionSectionLabel: string;
    readonly sessionExit: string;
    readonly sessionExitLabel: string;
    readonly weakSpotsSessionTitle: string;
    readonly testOutSessionTitle: (chapterTitle: string) => string;
    readonly testOutThresholdHint: string;
    readonly blockLabel: (
      current: number,
      total: number,
      modeLabel: string,
    ) => string;
    readonly interleavedLabel: (modeLabel: string) => string;
    readonly promptProgress: (completed: number, total: number) => string;
    readonly promptProgressLabel: (completed: number, total: number) => string;
    readonly sweepPatternGroupLabel: string;
    readonly sweepPatternLabels: Readonly<Record<SweepPattern, string>>;
    readonly sweepDirectionGroupLabel: string;
    readonly sweepDirectionLabels: Readonly<Record<SweepDirection, string>>;
    readonly sweepLabel: (noteLabel: string, directionLabel?: string) => string;
    readonly sweepFourthsLabel: (
      noteLabel: string,
      directionLabel: string,
    ) => string;
    readonly sweepAntiPatternLabel: (directionLabel: string) => string;
    readonly sweepProgressLabel: (done: number, total: number) => string;
    readonly blockTransitionTitle: (completedBlock: number) => string;
    readonly blockTransitionNext: (modeLabel: string) => string;
    readonly blockTransitionCount: (count: number) => string;
    readonly blockTransitionContinue: string;
    readonly summarySectionLabel: string;
    readonly summaryCompleteTitle: string;
    readonly summaryWeakSpotsTitle: string;
    readonly summaryTestOutPassedTitle: string;
    readonly summaryTestOutFailedTitle: string;
    readonly summaryTestOutPassedBadge: string;
    readonly summaryTestOutFailedBadge: string;
    readonly summaryScoreLabel: string;
    readonly summarySpeedFaster: (ms: number) => string;
    readonly summarySpeedSlower: (ms: number) => string;
    readonly summaryNeckDiffHint: string;
    readonly summaryLevelUpRowLabel: (
      noteLabel: string,
      positionLabel: string,
      modeLabel: string,
      fromTierLabel: string,
      toTierLabel: string,
    ) => string;
    readonly summaryLeveledUpMarkerRole: string;
    readonly summaryMilestonesTitle: string;
    readonly summaryUnlockedTitle: string;
    readonly summaryLevelUpsTitle: string;
    readonly summaryWeakestTitle: string;
    readonly summaryNextChapter: (title: string) => string;
    readonly summaryPracticeAgain: string;
    readonly summaryRetryTestOut: string;
    readonly summaryBackToLearn: string;
    readonly chapterStartedCount: (count: number) => string;
    readonly chapterLearningCount: (count: number) => string;
    readonly chapterUnlockRemaining: (remaining: number) => string;
    readonly summaryChapterProgressTitle: string;
    readonly summaryChapterFamiliarDelta: (
      before: number,
      after: number,
      total: number,
    ) => string;
    readonly summaryChapterFamiliarRatio: (
      familiar: number,
      total: number,
    ) => string;
    readonly summaryChapterUnlockGoal: (
      remaining: number,
      nextChapterTitle: string,
    ) => string;
    readonly summaryChapterGoalReached: string;
    readonly chapters: Readonly<Record<DefaultChapterId, ChapterMessages>>;
  };
  readonly settings: {
    readonly title: string;
    readonly closeLabel: string;
    readonly language: string;
    readonly languageGroupLabel: string;
    readonly languageAuto: string;
    readonly notation: string;
    readonly notationGroupLabel: string;
    readonly notationEnglish: string;
    readonly notationSolfege: string;
    readonly activeStrings: string;
    readonly activeStringsHint: string;
    readonly activeStringsGroupLabel: string;
    readonly stringButtonLabel: (stringNumber: GuitarStringNumber) => string;
    readonly fretRange: string;
    readonly fretRangePill: (minFret: number, maxFret: number) => string;
    readonly fromFret: string;
    readonly toFret: string;
    readonly fretOption: (fret: number) => string;
    readonly accidentals: string;
    readonly accidentalsGroupLabel: string;
    readonly accidentalLabels: Readonly<Record<AccidentalFilter, string>>;
    readonly noNaturalNotesNotice: string;
    readonly audioEngine: string;
    readonly soundOn: string;
    readonly muted: string;
    readonly chooseAudioEngineLabel: string;
    readonly progressTitle: string;
    readonly progressSummary: (practiced: number, total: number) => string;
    readonly progressEmpty: string;
    readonly resetProgress: string;
    readonly resetProgressConfirmPrompt: string;
    readonly resetProgressConfirm: string;
    readonly resetProgressCancel: string;
    readonly buildLabel: string;
    readonly resetDefaults: string;
  };
  readonly updateToast: {
    readonly regionLabel: string;
    readonly message: string;
    readonly reload: string;
    readonly dismiss: string;
  };
}
