import type {
  AccidentalPreference,
  FretPosition,
  GuitarStringNumber,
  PitchClass,
} from '$lib/music';
import type {
  AccidentalFilter,
  ActiveDrillMode,
  AttemptInputSource,
  DrillPrompt,
} from '$lib/practice';

export const PROGRESS_SCHEMA_VERSION = 1 as const;

export type MasteryTier =
  'unseen' | 'learning' | 'familiar' | 'fluent' | 'mastered';

/** 1 = Again, 2 = Hard, 3 = Good, 4 = Easy. */
export type FsrsRating = 1 | 2 | 3 | 4;

export type ProgressItemKey =
  `${ActiveDrillMode}:${GuitarStringNumber}:${number}`;

export type HeatmapModeFilter = 'combined' | ActiveDrillMode;

export type HeatmapViewMode = HeatmapModeFilter | 'speed';

export type SpeedBand = 'none' | 'crisp' | 'steady' | 'hesitant' | 'slow';

export type SessionFocus = 'both' | ActiveDrillMode;

export type SessionKind = 'chapter' | 'weak-spots' | 'test-out' | 'tune-up';

export type CraftMilestoneId =
  | 'open-anchors'
  | 'bass-sub-1500'
  | 'b-string-fluent'
  | 'enharmonic-bilingual'
  | 'full-neck-naturals'
  | 'full-neck-sub-2s';

export type ChapterStatus =
  'locked' | 'available' | 'familiar' | 'fluent' | 'mastered';

export type ChapterDrillKind = 'standard' | 'one-note-sweep';

export type SessionOrder = 'blocked' | 'interleaved';

export type SessionOrderPreference = 'auto' | SessionOrder;

export type SweepDirection = 'ascending' | 'descending' | 'shuffled';

export type SweepPattern = 'one-note' | 'circle-of-fourths' | 'anti-pattern';

export interface DailyPracticeDot {
  readonly dateKey: string;
  readonly count: number;
  readonly level: 0 | 1 | 2 | 3;
  readonly isToday: boolean;
}

export interface RollingRhythmSummary {
  readonly days: readonly DailyPracticeDot[];
  readonly activeDaysLast7: number;
  readonly activeDaysLast28: number;
  readonly practicedToday: boolean;
}

export interface CraftMilestoneProgress {
  readonly id: CraftMilestoneId;
  readonly earned: boolean;
  readonly current: number;
  readonly total: number;
}

export interface TuneUpPlan {
  readonly totalPrompts: number;
  readonly dueCount: number;
  readonly chapterCount: number;
  readonly sweepCount: number;
  readonly activeChapter: ChapterDefinition | null;
  readonly duePositions: readonly FretPosition[];
  readonly sweepAccidentalFilter: AccidentalFilter;
  readonly sweepPattern: SweepPattern;
  readonly sweepDirection: SweepDirection;
  readonly pathComplete: boolean;
}

export interface AccidentalExposure {
  readonly sharp: number;
  readonly flat: number;
}

export interface CardProgress {
  readonly key: ProgressItemKey;
  readonly mode: ActiveDrillMode;
  readonly position: FretPosition;
  readonly stabilityDays: number;
  readonly difficulty: number;
  readonly lastReviewMs: number;
  readonly lastLapseMs?: number;
  readonly reps: number;
  readonly lapses: number;
  readonly ewmaResponseMs: number | null;
  readonly recentOutcomes: readonly boolean[];
  readonly accidentalExposure?: AccidentalExposure;
}

export interface ProgressState {
  readonly version: typeof PROGRESS_SCHEMA_VERSION;
  readonly cards: Readonly<Record<ProgressItemKey, CardProgress>>;
  readonly unlockedChapterIds: readonly string[];
  readonly testedOutChapterIds: readonly string[];
  readonly seenLessonChapterIds: readonly string[];
  readonly totalSessionsCompleted: number;
  readonly updatedAtMs: number;
  readonly dailyPractice?: Readonly<Record<string, number>>;
}

export interface RecordAttemptOptions {
  /** Mirror open (fret 0) and octave (fret 12) on find-fret prompts. */
  readonly mirrorOpenOctave?: boolean;
}

export interface CellMastery {
  readonly position: FretPosition;
  readonly tier: MasteryTier;
  readonly isDue: boolean;
  readonly findTier: MasteryTier;
  readonly nameTier: MasteryTier;
  readonly accuracy: number | null;
  readonly ewmaResponseMs: number | null;
  readonly reps: number;
}

export interface NeckMasterySummary {
  readonly unseen: number;
  readonly learning: number;
  readonly familiar: number;
  readonly fluent: number;
  readonly mastered: number;
  readonly dueCount: number;
  readonly practicedCount: number;
  readonly totalCells: number;
  readonly overallAccuracy: number | null;
  readonly medianResponseMs: number | null;
}

export interface MicroLessonHighlight {
  readonly position: FretPosition;
  readonly role: 'anchor' | 'target' | 'octave';
}

export interface ChapterDefinition {
  readonly id: string;
  readonly trackId: string;
  readonly order: number;
  readonly positions: readonly FretPosition[];
  readonly accidentalFilter: AccidentalFilter;
  readonly drillKind: ChapterDrillKind;
  readonly prerequisites: readonly string[];
  readonly microLessonHighlights: readonly MicroLessonHighlight[];
  readonly defaultSessionLength: number;
  readonly testOutLength: number;
}

export interface CurriculumTrack {
  readonly id: string;
  readonly chapters: readonly ChapterDefinition[];
}

export interface ChapterProgressSummary {
  readonly chapter: ChapterDefinition;
  readonly status: ChapterStatus;
  readonly unlocked: boolean;
  readonly testedOut: boolean;
  readonly lessonSeen: boolean;
  readonly totalPositions: number;
  readonly learningCount: number;
  readonly familiarCount: number;
  readonly fluentCount: number;
  readonly masteredCount: number;
  readonly dueCount: number;
  readonly accuracy: number | null;
  readonly medianResponseMs: number | null;
}

export interface GuidedSessionBlock {
  readonly mode: ActiveDrillMode;
  readonly targetCount: number;
  readonly completedCount: number;
}

export interface MissedQueueEntry {
  readonly mode: ActiveDrillMode;
  readonly key: string;
  readonly position: FretPosition;
  readonly countdown: number;
  readonly accidental?: AccidentalPreference;
}

export interface SweepQueueEntry {
  readonly key: string;
  readonly pitchClass: PitchClass;
  readonly position: FretPosition;
  readonly roundIndex: number;
  readonly stringOrder: readonly GuitarStringNumber[];
}

export interface SessionAttemptRecord {
  readonly promptId: number;
  readonly promptKey: string;
  readonly mode: ActiveDrillMode;
  readonly position: FretPosition;
  readonly pitchClass: PitchClass;
  readonly correct: boolean;
  readonly responseMs: number;
  readonly inputSource: AttemptInputSource;
  readonly revealed?: boolean;
  readonly sweepRoundIndex?: number;
  readonly inSessionLapsed?: boolean;
}

export interface GuidedSessionState {
  readonly kind: SessionKind;
  readonly trackId: string;
  readonly chapterId: string | null;
  readonly focus: SessionFocus;
  readonly order?: SessionOrder;
  readonly modeSchedule?: readonly ActiveDrillMode[];
  readonly drillKind: ChapterDrillKind;
  readonly sweepDirection?: SweepDirection;
  readonly sweepPattern?: SweepPattern;
  readonly activeSweepEntry?: SweepQueueEntry | null;
  readonly candidatePositions: readonly FretPosition[];
  readonly reviewPositions: readonly FretPosition[];
  readonly accidentalFilter: AccidentalFilter;
  readonly sweepAccidentalFilter?: AccidentalFilter;
  readonly blocks: readonly GuidedSessionBlock[];
  readonly currentBlockIndex: number;
  readonly blockTransitionPending: boolean;
  readonly completed: boolean;
  readonly nextPromptId: number;
  readonly currentPrompt: DrillPrompt | null;
  readonly currentPromptAnswered: boolean;
  readonly currentPromptIsReask: boolean;
  readonly lapsedCardKeys: readonly ProgressItemKey[];
  readonly missedQueue: readonly MissedQueueEntry[];
  readonly sweepQueue: readonly SweepQueueEntry[];
  readonly attempts: readonly SessionAttemptRecord[];
  readonly reviewRatio: number;
  readonly totalTargetPrompts: number;
  readonly completedPrompts: number;
  readonly startedAtMs: number;
}

export interface SessionLevelUp {
  readonly mode: ActiveDrillMode;
  readonly position: FretPosition;
  readonly fromTier: MasteryTier;
  readonly toTier: MasteryTier;
}

export interface SessionChapterProgress {
  readonly chapterId: string;
  readonly totalPositions: number;
  readonly unlockTarget: number;
  readonly beforeFamiliarCount: number;
  readonly familiarCount: number;
  readonly learningCount: number;
  readonly fluentCount: number;
  readonly masteredCount: number;
  readonly nextChapterId: string | null;
  readonly beforeNextChapterUnlocked: boolean;
  readonly nextChapterUnlocked: boolean;
}

export interface SessionSummary {
  readonly kind: SessionKind;
  readonly chapterId: string | null;
  readonly totalPrompts: number;
  readonly firstTryCorrect: number;
  readonly accuracy: number;
  readonly medianResponseMs: number | null;
  readonly medianSpeedDeltaMs?: number | null;
  readonly leveledUp: readonly SessionLevelUp[];
  readonly weakestPositions: readonly FretPosition[];
  readonly testOutPassed: boolean | null;
  readonly unlockedChapterIds: readonly string[];
  readonly unlockedMilestoneIds?: readonly CraftMilestoneId[];
  readonly cleanSweepRounds?: number;
  readonly chapterProgress?: SessionChapterProgress;
}

export interface CompletedSessionResult {
  readonly progress: ProgressState;
  readonly summary: SessionSummary;
}

export function progressItemKey(
  mode: ActiveDrillMode,
  position: FretPosition,
): ProgressItemKey {
  return `${mode}:${position.stringNumber}:${position.fret}`;
}
