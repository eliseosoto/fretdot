import { positionKey, type ResolvedNote } from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  resolveAccidentalForPrompt,
  resolveCandidateNotes,
} from './config';
import type {
  ActiveDrillMode,
  DrillConfig,
  DrillPrompt,
  FindFretPrompt,
  NameNotePrompt,
} from './types';

export interface GeneratePromptOptions {
  readonly id?: number;
  readonly previousKey?: string | null;
  readonly random?: () => number;
}

function promptKeyFor(mode: ActiveDrillMode, note: ResolvedNote): string {
  // In find-fret mode, open (0) and fret 12 share the same prompt on a string.
  if (mode === 'find-fret') {
    return `find:${note.position.stringNumber}:${note.pitchClass}`;
  }
  return `name:${positionKey(note.position)}`;
}

export function generatePrompt(
  mode: 'find-fret',
  config?: DrillConfig,
  options?: GeneratePromptOptions,
): FindFretPrompt;
export function generatePrompt(
  mode: 'name-note',
  config?: DrillConfig,
  options?: GeneratePromptOptions,
): NameNotePrompt;
export function generatePrompt(
  mode: ActiveDrillMode,
  config?: DrillConfig,
  options?: GeneratePromptOptions,
): DrillPrompt;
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

  const keyedById = new Map<string, { note: ResolvedNote; key: string }>();
  for (const note of candidates) {
    const key = promptKeyFor(mode, note);
    if (!keyedById.has(key)) {
      keyedById.set(key, { note, key });
    }
  }
  const keyed = Array.from(keyedById.values());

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

  const base = {
    id: options.id ?? 1,
    key: chosen.key,
    position: chosen.note.position,
    note: chosen.note,
    accidental,
  };
  return mode === 'find-fret'
    ? { ...base, mode: 'find-fret' }
    : { ...base, mode: 'name-note' };
}
