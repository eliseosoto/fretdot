import { KARPLUS_STRONG_ID } from '$lib/audio';
import { storageKey } from '$lib/meta';
import {
  MAX_FRET,
  STANDARD_TUNING,
  type GuitarStringNumber,
  type NotationSystem,
} from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  resolveCandidateNotes,
  type AccidentalFilter,
  type DrillConfig,
} from '$lib/practice';

export const PREFS_STORAGE_KEY = storageKey('prefs:v1');

export interface UserPrefs {
  readonly notation: NotationSystem;
  readonly drillConfig: DrillConfig;
  readonly audioEngineId: string;
  readonly muted: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface NormalizePrefsOptions {
  readonly validEngineIds?: readonly string[];
  readonly defaultEngineId?: string;
}

export interface PrefsStorageOptions extends NormalizePrefsOptions {
  readonly storage?: StorageLike | null;
}

const VALID_NOTATIONS = new Set<string>(['english', 'solfege']);
const VALID_ACCIDENTALS = new Set<string>(['all', 'natural', 'sharp', 'flat']);
const STRING_ORDER: readonly GuitarStringNumber[] = STANDARD_TUNING.map(
  (spec) => spec.stringNumber,
);
const VALID_STRINGS = new Set<number>(STRING_ORDER);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

export function createDefaultPrefs(
  defaultEngineId: string = KARPLUS_STRONG_ID,
): UserPrefs {
  return {
    notation: 'english',
    drillConfig: {
      strings: [...DEFAULT_DRILL_CONFIG.strings],
      minFret: DEFAULT_DRILL_CONFIG.minFret,
      maxFret: DEFAULT_DRILL_CONFIG.maxFret,
      accidentals: DEFAULT_DRILL_CONFIG.accidentals,
    },
    audioEngineId: defaultEngineId,
    muted: false,
  };
}

function normalizeFret(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(MAX_FRET, Math.trunc(value)));
}

function normalizeStrings(raw: unknown): GuitarStringNumber[] {
  if (!Array.isArray(raw)) {
    return [...STRING_ORDER];
  }
  const selected = new Set<number>();
  for (const item of raw) {
    if (typeof item === 'number' && VALID_STRINGS.has(item)) {
      selected.add(item);
    }
  }
  const ordered = STRING_ORDER.filter((stringNumber) =>
    selected.has(stringNumber),
  );
  return ordered.length > 0 ? ordered : [...STRING_ORDER];
}

export function normalizeDrillConfig(raw: unknown): DrillConfig {
  if (!isRecord(raw)) {
    return createDefaultPrefs().drillConfig;
  }

  const strings = normalizeStrings(raw.strings);
  const rawMin = normalizeFret(raw.minFret, DEFAULT_DRILL_CONFIG.minFret);
  const rawMax = normalizeFret(raw.maxFret, DEFAULT_DRILL_CONFIG.maxFret);
  const minFret = Math.min(rawMin, rawMax);
  const maxFret = Math.max(rawMin, rawMax);
  const accidentals: AccidentalFilter =
    typeof raw.accidentals === 'string' &&
    VALID_ACCIDENTALS.has(raw.accidentals)
      ? (raw.accidentals as AccidentalFilter)
      : DEFAULT_DRILL_CONFIG.accidentals;

  const candidate: DrillConfig = { strings, minFret, maxFret, accidentals };
  if (resolveCandidateNotes(candidate).length === 0) {
    return { ...candidate, accidentals: 'all' };
  }
  return candidate;
}

export function normalizePrefs(
  raw: unknown,
  options: NormalizePrefsOptions = {},
): UserPrefs {
  const defaultEngineId = options.defaultEngineId ?? KARPLUS_STRONG_ID;
  const defaults = createDefaultPrefs(defaultEngineId);
  if (!isRecord(raw)) {
    return defaults;
  }

  const notation: NotationSystem =
    typeof raw.notation === 'string' && VALID_NOTATIONS.has(raw.notation)
      ? (raw.notation as NotationSystem)
      : defaults.notation;

  const drillConfig = normalizeDrillConfig(raw.drillConfig);

  let audioEngineId = defaults.audioEngineId;
  if (typeof raw.audioEngineId === 'string' && raw.audioEngineId.length > 0) {
    if (
      !options.validEngineIds ||
      options.validEngineIds.includes(raw.audioEngineId)
    ) {
      audioEngineId = raw.audioEngineId;
    }
  }

  const muted = typeof raw.muted === 'boolean' ? raw.muted : defaults.muted;

  return {
    notation,
    drillConfig,
    audioEngineId,
    muted,
  };
}

export function loadPrefs(options: PrefsStorageOptions = {}): UserPrefs {
  const defaultEngineId = options.defaultEngineId ?? KARPLUS_STRONG_ID;
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  if (!storage) {
    return createDefaultPrefs(defaultEngineId);
  }

  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return createDefaultPrefs(defaultEngineId);
    }
    const parsed: unknown = JSON.parse(raw);
    return normalizePrefs(parsed, {
      validEngineIds: options.validEngineIds,
      defaultEngineId,
    });
  } catch {
    return createDefaultPrefs(defaultEngineId);
  }
}

export function savePrefs(
  prefs: UserPrefs,
  storage?: StorageLike | null,
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }

  try {
    target.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export function clearPrefs(storage?: StorageLike | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }

  try {
    target.removeItem(PREFS_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
