import { getNoteAt, type FretPosition, type PitchClass } from '$lib/music';
import type { DrillEvaluation, DrillPrompt } from './types';

/**
 * Evaluates a tap in "Find the fret" mode.
 * Any fret on the prompted string matching the target pitch class is accepted
 * (so open string 0 and fret 12 both satisfy an octave-agnostic prompt).
 */
export function evaluateFindFret(
  prompt: DrillPrompt,
  tappedPosition: FretPosition,
): DrillEvaluation {
  const tappedNote = getNoteAt(
    tappedPosition.stringNumber,
    tappedPosition.fret,
  );
  const correct =
    tappedPosition.stringNumber === prompt.position.stringNumber &&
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
