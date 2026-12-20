import type {
  AccidentalPreference,
  FretPosition,
  GuitarStringNumber,
  PitchClass,
  ResolvedNote,
} from '$lib/music';

export type ActiveDrillMode = 'find-fret' | 'name-note';
export type DrillMode = 'explore' | ActiveDrillMode;

export type AccidentalFilter = 'all' | 'natural' | 'sharp' | 'flat';

export interface DrillConfig {
  readonly strings: readonly GuitarStringNumber[];
  readonly minFret: number;
  readonly maxFret: number;
  readonly accidentals: AccidentalFilter;
}

export interface DrillPrompt {
  readonly id: number;
  readonly mode: ActiveDrillMode;
  readonly key: string;
  readonly position: FretPosition;
  readonly note: ResolvedNote;
  readonly accidental: AccidentalPreference;
}

export interface DrillEvaluation {
  readonly correct: boolean;
  readonly expectedPitchClass: PitchClass;
  readonly tappedNote?: ResolvedNote;
  readonly guessedPitchClass?: PitchClass;
}

export interface AttemptEvent {
  readonly promptId: number;
  readonly mode: ActiveDrillMode;
  readonly targetPosition: FretPosition;
  readonly targetPitchClass: PitchClass;
  readonly correct: boolean;
  readonly firstAttempt: boolean;
  readonly responseMs: number;
  readonly timestampMs: number;
  readonly tappedPosition?: FretPosition;
  readonly guessedPitchClass?: PitchClass;
}

export interface SessionStats {
  readonly completed: number;
  readonly firstTryCorrect: number;
  readonly streak: number;
  readonly bestStreak: number;
}
