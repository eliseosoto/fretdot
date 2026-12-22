import { storageKey } from '$lib/meta';
import {
  MAX_FRET,
  STANDARD_TUNING,
  getNoteAt,
  isAccidental,
  type GuitarStringNumber,
} from '$lib/music';
import type { ActiveDrillMode } from '$lib/practice';
import {
  DAILY_PRACTICE_MAX_COUNT,
  PROGRESS_SCHEMA_VERSION,
  RECENT_WINDOW_SIZE,
  createEmptyProgressState,
  migrateLegacyProgressChapters,
  parseLocalDateKey,
  progressItemKey,
  type AccidentalExposure,
  type CardProgress,
  type ProgressItemKey,
  type ProgressState,
} from '$lib/progress';
import type { StorageLike } from './prefs';

export const PROGRESS_STORAGE_KEY = storageKey('progress:v1');

const MIN_STORED_STABILITY = 0.05;
const MAX_STORED_STABILITY = 3_650;
const MIN_STORED_DIFFICULTY = 1;
const MAX_STORED_DIFFICULTY = 10;

const VALID_MODES = new Set<string>(['find-fret', 'name-note']);
const VALID_STRINGS = new Set<number>(
  STANDARD_TUNING.map((spec) => spec.stringNumber),
);

export interface ProgressStorageOptions {
  readonly storage?: StorageLike | null;
  readonly persistMigration?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function isActiveDrillMode(value: unknown): value is ActiveDrillMode {
  return typeof value === 'string' && VALID_MODES.has(value);
}

function isGuitarStringNumber(value: unknown): value is GuitarStringNumber {
  return typeof value === 'number' && VALID_STRINGS.has(value);
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue;
    }
    const trimmed = item.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeCard(raw: unknown): CardProgress | null {
  if (!isRecord(raw)) {
    return null;
  }

  const mode = ownProperty(raw, 'mode');
  if (!isActiveDrillMode(mode)) {
    return null;
  }

  const rawPos = ownProperty(raw, 'position');
  if (!isRecord(rawPos)) {
    return null;
  }
  const stringNumber = ownProperty(rawPos, 'stringNumber');
  const fret = ownProperty(rawPos, 'fret');
  if (
    !isGuitarStringNumber(stringNumber) ||
    typeof fret !== 'number' ||
    !Number.isInteger(fret) ||
    fret < 0 ||
    fret > MAX_FRET
  ) {
    return null;
  }

  const rawStability = ownProperty(raw, 'stabilityDays');
  const rawDifficulty = ownProperty(raw, 'difficulty');
  const rawLastReviewMs = ownProperty(raw, 'lastReviewMs');
  const rawReps = ownProperty(raw, 'reps');
  const rawLapses = ownProperty(raw, 'lapses');

  if (
    typeof rawStability !== 'number' ||
    !Number.isFinite(rawStability) ||
    typeof rawDifficulty !== 'number' ||
    !Number.isFinite(rawDifficulty) ||
    typeof rawLastReviewMs !== 'number' ||
    !Number.isFinite(rawLastReviewMs) ||
    rawLastReviewMs < 0 ||
    typeof rawReps !== 'number' ||
    !Number.isInteger(rawReps) ||
    rawReps < 0 ||
    typeof rawLapses !== 'number' ||
    !Number.isInteger(rawLapses) ||
    rawLapses < 0
  ) {
    return null;
  }

  const rawEwma = ownProperty(raw, 'ewmaResponseMs');
  const ewmaResponseMs =
    typeof rawEwma === 'number' && Number.isFinite(rawEwma) && rawEwma >= 0
      ? Math.round(rawEwma)
      : null;

  const rawOutcomes = ownProperty(raw, 'recentOutcomes');
  const recentOutcomes: boolean[] = Array.isArray(rawOutcomes)
    ? rawOutcomes
        .filter((item): item is boolean => typeof item === 'boolean')
        .slice(-RECENT_WINDOW_SIZE)
    : [];

  const position = { stringNumber, fret: fret === 0 ? 0 : fret };
  const key = progressItemKey(mode, position);

  let accidentalExposure: AccidentalExposure | undefined;
  const rawExposure = ownProperty(raw, 'accidentalExposure');
  if (
    mode === 'find-fret' &&
    isAccidental(getNoteAt(position.stringNumber, position.fret).pitchClass) &&
    isRecord(rawExposure)
  ) {
    const rawSharp = ownProperty(rawExposure, 'sharp');
    const rawFlat = ownProperty(rawExposure, 'flat');
    if (
      typeof rawSharp === 'number' &&
      Number.isInteger(rawSharp) &&
      rawSharp >= 0 &&
      typeof rawFlat === 'number' &&
      Number.isInteger(rawFlat) &&
      rawFlat >= 0 &&
      rawSharp + rawFlat > 0
    ) {
      accidentalExposure = { sharp: rawSharp, flat: rawFlat };
    }
  }

  const clampedLapses = Math.min(rawLapses, rawReps);
  const rawLastLapseMs = ownProperty(raw, 'lastLapseMs');
  const lastLapseMs =
    clampedLapses > 0 &&
    typeof rawLastLapseMs === 'number' &&
    Number.isFinite(rawLastLapseMs) &&
    rawLastLapseMs >= 0
      ? rawLastLapseMs
      : undefined;

  return {
    key,
    mode,
    position,
    stabilityDays: clamp(
      rawStability,
      MIN_STORED_STABILITY,
      MAX_STORED_STABILITY,
    ),
    difficulty: clamp(
      rawDifficulty,
      MIN_STORED_DIFFICULTY,
      MAX_STORED_DIFFICULTY,
    ),
    lastReviewMs: rawLastReviewMs,
    ...(lastLapseMs !== undefined ? { lastLapseMs } : {}),
    reps: rawReps,
    lapses: clampedLapses,
    ewmaResponseMs,
    recentOutcomes,
    ...(accidentalExposure ? { accidentalExposure } : {}),
  };
}

function normalizeDailyPractice(
  raw: unknown,
): Record<string, number> | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const result: Record<string, number> = {};
  let hasEntries = false;
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(raw, key) || !parseLocalDateKey(key)) {
      continue;
    }
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
      continue;
    }
    result[key] = Math.min(DAILY_PRACTICE_MAX_COUNT, Math.trunc(value));
    hasEntries = true;
  }
  return hasEntries ? result : undefined;
}

function normalizeProgressWithMeta(raw: unknown): {
  state: ProgressState;
  migrated: boolean;
} {
  if (!isRecord(raw)) {
    return { state: createEmptyProgressState(), migrated: false };
  }

  const cards: Record<ProgressItemKey, CardProgress> = {};
  const rawCards = ownProperty(raw, 'cards');
  if (isRecord(rawCards)) {
    for (const key of Object.keys(rawCards)) {
      const normalized = normalizeCard(rawCards[key]);
      if (normalized) {
        cards[normalized.key] = normalized;
      }
    }
  }

  const unlockedChapterIds = normalizeStringList(
    ownProperty(raw, 'unlockedChapterIds'),
  );
  const testedOutChapterIds = normalizeStringList(
    ownProperty(raw, 'testedOutChapterIds'),
  );
  const seenLessonChapterIds = normalizeStringList(
    ownProperty(raw, 'seenLessonChapterIds'),
  );

  const rawSessions = ownProperty(raw, 'totalSessionsCompleted');
  const totalSessionsCompleted =
    typeof rawSessions === 'number' &&
    Number.isInteger(rawSessions) &&
    rawSessions >= 0
      ? rawSessions
      : 0;

  const rawUpdatedAtMs = ownProperty(raw, 'updatedAtMs');
  const updatedAtMs =
    typeof rawUpdatedAtMs === 'number' &&
    Number.isFinite(rawUpdatedAtMs) &&
    rawUpdatedAtMs >= 0
      ? rawUpdatedAtMs
      : 0;

  const dailyPractice = normalizeDailyPractice(
    ownProperty(raw, 'dailyPractice'),
  );

  const base: ProgressState = {
    version: PROGRESS_SCHEMA_VERSION,
    cards,
    unlockedChapterIds,
    testedOutChapterIds,
    seenLessonChapterIds,
    totalSessionsCompleted,
    updatedAtMs,
    ...(dailyPractice ? { dailyPractice } : {}),
  };
  const state = migrateLegacyProgressChapters(base);
  return { state, migrated: state !== base };
}

export function normalizeProgress(raw: unknown): ProgressState {
  return normalizeProgressWithMeta(raw).state;
}

export interface LoadProgressResult {
  readonly state: ProgressState;
  readonly migrated: boolean;
}

export function loadProgressWithMeta(
  options: ProgressStorageOptions = {},
): LoadProgressResult {
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  if (!storage) {
    return { state: createEmptyProgressState(), migrated: false };
  }

  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return { state: createEmptyProgressState(), migrated: false };
    }
    const parsed: unknown = JSON.parse(raw);
    const { state, migrated } = normalizeProgressWithMeta(parsed);
    if (options.persistMigration && migrated) {
      saveProgress(state, storage);
    }
    return { state, migrated };
  } catch {
    return { state: createEmptyProgressState(), migrated: false };
  }
}

export function loadProgress(
  options: ProgressStorageOptions = {},
): ProgressState {
  return loadProgressWithMeta(options).state;
}

export function saveProgress(
  state: ProgressState,
  storage?: StorageLike | null,
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }

  try {
    target.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress(storage?: StorageLike | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }

  try {
    target.removeItem(PROGRESS_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function exportProgressJson(state: ProgressState): string {
  return JSON.stringify(state, null, 2);
}

export function importProgressJson(json: string): ProgressState | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) {
      return null;
    }
    if (ownProperty(parsed, 'version') !== PROGRESS_SCHEMA_VERSION) {
      return null;
    }
    if (!isRecord(ownProperty(parsed, 'cards'))) {
      return null;
    }
    return normalizeProgress(parsed);
  } catch {
    return null;
  }
}
