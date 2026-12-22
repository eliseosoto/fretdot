import {
  MAX_FRET,
  STANDARD_TUNING,
  getNoteAt,
  isAccidental,
  isNatural,
  type AccidentalPreference,
  type FretPosition,
  type PitchClass,
  type ResolvedNote,
} from '$lib/music';
import type { AccidentalFilter, DrillConfig, SessionStats } from './types';

export const DEFAULT_DRILL_CONFIG: DrillConfig = {
  strings: STANDARD_TUNING.map((spec) => spec.stringNumber),
  minFret: 0,
  maxFret: MAX_FRET,
  accidentals: 'all',
};

export const INITIAL_SESSION_STATS: SessionStats = {
  completed: 0,
  firstTryCorrect: 0,
  streak: 0,
  bestStreak: 0,
};

export function matchesAccidentalFilter(
  pc: PitchClass,
  filter: AccidentalFilter,
): boolean {
  if (filter === 'natural') {
    return isNatural(pc);
  }
  return true;
}

export function resolveCandidateNotes(config: DrillConfig): ResolvedNote[] {
  const minFret = Math.max(0, Math.min(config.minFret, MAX_FRET));
  const maxFret = Math.max(minFret, Math.min(config.maxFret, MAX_FRET));
  const allowedStrings = new Set(config.strings);
  const candidates: ResolvedNote[] = [];

  for (const spec of STANDARD_TUNING) {
    if (!allowedStrings.has(spec.stringNumber)) {
      continue;
    }
    for (let fret = minFret; fret <= maxFret; fret += 1) {
      const note = getNoteAt(spec.stringNumber, fret);
      if (matchesAccidentalFilter(note.pitchClass, config.accidentals)) {
        candidates.push(note);
      }
    }
  }

  return candidates;
}

export function resolveCandidatePositions(config: DrillConfig): FretPosition[] {
  return resolveCandidateNotes(config).map((note) => note.position);
}

export function resolveAccidentalForPrompt(
  pc: PitchClass,
  filter: AccidentalFilter,
  random: () => number = Math.random,
  exposure?: { readonly sharp: number; readonly flat: number },
): AccidentalPreference {
  if (!isAccidental(pc)) {
    return 'sharp';
  }
  if (filter === 'flat') {
    return 'flat';
  }
  if (filter === 'sharp') {
    return 'sharp';
  }
  if (exposure) {
    if (exposure.sharp < exposure.flat) {
      return 'sharp';
    }
    if (exposure.flat < exposure.sharp) {
      return 'flat';
    }
  }
  return random() < 0.5 ? 'sharp' : 'flat';
}

export function updateSessionStats(
  stats: SessionStats,
  firstTryCorrect: boolean,
): SessionStats {
  const streak = firstTryCorrect ? stats.streak + 1 : 0;
  return {
    completed: stats.completed + 1,
    firstTryCorrect: stats.firstTryCorrect + (firstTryCorrect ? 1 : 0),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
  };
}
