import type {
  AccidentalPreference,
  AnchorHint,
  FretPosition,
  GuitarStringNumber,
  PitchClass,
  ResolvedNote,
} from '$lib/music';
import type { StructuralErrorHint } from './hints';

export type ActiveDrillMode = 'find-fret' | 'name-note';
export type DrillMode = 'explore' | ActiveDrillMode;

export type AccidentalFilter = 'all' | 'natural' | 'sharp' | 'flat';

export interface DrillConfig {
  readonly strings: readonly GuitarStringNumber[];
  readonly minFret: number;
  readonly maxFret: number;
  readonly accidentals: AccidentalFilter;
}

interface BaseDrillPrompt {
  readonly id: number;
  readonly key: string;
  readonly position: FretPosition;
  readonly note: ResolvedNote;
  readonly accidental: AccidentalPreference;
}

export interface FindFretPrompt extends BaseDrillPrompt {
  readonly mode: 'find-fret';
}

export interface NameNotePrompt extends BaseDrillPrompt {
  readonly mode: 'name-note';
}

export type DrillPrompt = FindFretPrompt | NameNotePrompt;

export interface FindFretEvaluation {
  readonly mode: 'find-fret';
  readonly correct: boolean;
  readonly expectedPitchClass: PitchClass;
  readonly tappedNote: ResolvedNote;
}

export interface NameNoteEvaluation {
  readonly mode: 'name-note';
  readonly correct: boolean;
  readonly expectedPitchClass: PitchClass;
  readonly guessedPitchClass: PitchClass;
}

export type DrillEvaluation = FindFretEvaluation | NameNoteEvaluation;

export type AttemptInputSource = 'touch' | 'mic';

interface BaseAttemptEvent {
  readonly promptId: number;
  readonly targetPosition: FretPosition;
  readonly targetPitchClass: PitchClass;
  readonly correct: boolean;
  readonly firstAttempt: boolean;
  readonly responseMs: number;
  readonly timestampMs: number;
  readonly inputSource?: AttemptInputSource;
  readonly revealed?: boolean;
}

export interface FindFretAttemptEvent extends BaseAttemptEvent {
  readonly mode: 'find-fret';
  readonly tappedPosition: FretPosition;
  readonly accidental?: AccidentalPreference;
}

export interface NameNoteAttemptEvent extends BaseAttemptEvent {
  readonly mode: 'name-note';
  readonly guessedPitchClass: PitchClass;
}

export type AttemptEvent = FindFretAttemptEvent | NameNoteAttemptEvent;

export type RecallSpeedPace = 'instant' | 'steady' | 'slow';

export interface RecallSpeedCue {
  readonly responseMs: number;
  readonly pace: RecallSpeedPace;
}

export type DrillFeedback =
  | {
      readonly kind: 'find-correct';
      readonly pitchClass: PitchClass;
      readonly accidental: AccidentalPreference;
      readonly fret: number;
      readonly speedCue?: RecallSpeedCue | null;
    }
  | {
      readonly kind: 'find-wrong';
      readonly pitchClass: PitchClass;
      readonly accidental: AccidentalPreference;
      readonly hint?: StructuralErrorHint | null;
    }
  | {
      readonly kind: 'find-revealed';
      readonly pitchClass: PitchClass;
      readonly accidental: AccidentalPreference;
      readonly fret: number;
      readonly anchor: AnchorHint | null;
    }
  | {
      readonly kind: 'name-correct';
      readonly pitchClass: PitchClass;
      readonly speedCue?: RecallSpeedCue | null;
    }
  | {
      readonly kind: 'name-wrong';
      readonly pitchClass: PitchClass;
      readonly hint?: StructuralErrorHint | null;
    }
  | {
      readonly kind: 'name-revealed';
      readonly pitchClass: PitchClass;
      readonly anchor: AnchorHint | null;
    }
  | {
      readonly kind: 'anchor-hint';
      readonly anchor: AnchorHint;
    };

export interface SessionStats {
  readonly completed: number;
  readonly firstTryCorrect: number;
  readonly streak: number;
  readonly bestStreak: number;
}
