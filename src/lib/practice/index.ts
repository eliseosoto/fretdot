export {
  DEFAULT_DRILL_CONFIG,
  INITIAL_SESSION_STATS,
  matchesAccidentalFilter,
  resolveAccidentalForPrompt,
  resolveCandidateNotes,
  resolveCandidatePositions,
  updateSessionStats,
} from './config';
export { evaluateFindFret, evaluateNameNote } from './evaluator';
export { generatePrompt, type GeneratePromptOptions } from './generator';
export {
  analyzeFindFretError,
  analyzeNameNoteError,
  findAnchorForHint,
  type HalfStepPair,
  type StructuralErrorHint,
} from './hints';
export type {
  AccidentalFilter,
  ActiveDrillMode,
  AttemptEvent,
  AttemptInputSource,
  DrillConfig,
  DrillEvaluation,
  DrillFeedback,
  DrillMode,
  DrillPrompt,
  FindFretAttemptEvent,
  FindFretEvaluation,
  FindFretPrompt,
  NameNoteAttemptEvent,
  NameNoteEvaluation,
  NameNotePrompt,
  RecallSpeedCue,
  RecallSpeedPace,
  SessionStats,
} from './types';
