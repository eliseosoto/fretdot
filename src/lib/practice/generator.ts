import { positionKey } from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  resolveAccidentalForPrompt,
  resolveCandidateNotes,
} from './config';
import type { ActiveDrillMode, DrillConfig, DrillPrompt } from './types';

export interface GeneratePromptOptions {
  readonly id?: number;
  readonly previousKey?: string | null;
  readonly random?: () => number;
}

function promptKeyFor(
  mode: ActiveDrillMode,
  stringNumber: number,
  fret: number,
  pitchClass: number,
): string {
  // In find-fret mode, open (0) and fret 12 share the same prompt on a string.
  if (mode === 'find-fret') {
    return `find:${stringNumber}:${pitchClass}`;
  }
  return `name:${positionKey({ stringNumber: stringNumber as 6, fret })}`;
}

export function generatePrompt(
  mode: ActiveDrillMode,
  config: DrillConfig = DEFAULT_DRILL_CONFIG,
  options: GeneratePromptOptions = {},
): DrillPrompt {
  const random = options.random ?? Math.random;
  const candidates = resolveCandidateNotes(config);
  if (candidates.length === 0) {
    throw new RangeError('DrillConfig produced no candidate positions.');
  }

  const keyed = candidates.map((note) => ({
    note,
    key: promptKeyFor(
      mode,
      note.position.stringNumber,
      note.position.fret,
      note.pitchClass,
    ),
  }));

  const previousKey = options.previousKey ?? null;
  const filtered =
    previousKey === null
      ? keyed
      : keyed.filter((entry) => entry.key !== previousKey);
  const pool = filtered.length > 0 ? filtered : keyed;

  const index = Math.min(
    pool.length - 1,
    Math.max(0, Math.floor(random() * pool.length)),
  );
  const chosen = pool[index];
  if (!chosen) {
    throw new Error('Failed to select a prompt candidate.');
  }

  const accidental = resolveAccidentalForPrompt(
    chosen.note.pitchClass,
    config.accidentals,
    random,
  );

  return {
    id: options.id ?? 1,
    mode,
    key: chosen.key,
    position: chosen.note.position,
    note: chosen.note,
    accidental,
  };
}
