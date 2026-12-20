import {
  MAX_FRET,
  getNoteAt,
  type FretPosition,
  type PitchClass,
} from '$lib/music';
import type { DrillConfig, DrillEvaluation, DrillPrompt } from './types';

/**
 * Evaluates a tap in "Find the fret" mode.
 * Any fret within the configured fret bounds on the prompted string matching
 * the target pitch class is accepted (so open string 0 and fret 12 both satisfy
 * an octave-agnostic prompt when both are in range).
 */
export function evaluateFindFret(
  prompt: DrillPrompt,
  tappedPosition: FretPosition,
  config?: Pick<DrillConfig, 'minFret' | 'maxFret'>,
): DrillEvaluation {
  const minFret = config ? Math.max(0, Math.min(config.minFret, MAX_FRET)) : 0;
  const maxFret = config
    ? Math.max(minFret, Math.min(config.maxFret, MAX_FRET))
    : MAX_FRET;
  const inRange =
    tappedPosition.fret >= minFret && tappedPosition.fret <= maxFret;
  const tappedNote = getNoteAt(
    tappedPosition.stringNumber,
    tappedPosition.fret,
  );
  const correct =
    tappedPosition.stringNumber === prompt.position.stringNumber &&
    inRange &&
    tappedNote.pitchClass === prompt.note.pitchClass;

  return {
    correct,
    expectedPitchClass: prompt.note.pitchClass,
    tappedNote,
  };
}

/**
 * Evaluates a chromatic button guess in "Name the note" mode.
 */
export function evaluateNameNote(
  prompt: DrillPrompt,
  guessedPitchClass: PitchClass,
): DrillEvaluation {
  return {
    correct: guessedPitchClass === prompt.note.pitchClass,
    expectedPitchClass: prompt.note.pitchClass,
    guessedPitchClass,
  };
}
