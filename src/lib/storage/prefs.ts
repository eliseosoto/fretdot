import { KARPLUS_STRONG_ID } from '$lib/audio';
import { isLocalePreference, type LocalePreference } from '$lib/i18n';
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
export const DEFAULT_MIC_SENSITIVITY = 0.55;
export const MIN_MIC_SENSITIVITY = 0.1;
export const MAX_MIC_SENSITIVITY = 1;

export interface UserPrefs {
  readonly locale: LocalePreference;
  readonly notation: NotationSystem;
  readonly drillConfig: DrillConfig;
  readonly audioEngineId: string;
  readonly muted: boolean;
  readonly micSensitivity: number;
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

const NOTATION_VALUES = [
  'english',
  'solfege',
] as const satisfies readonly NotationSystem[];
const ACCIDENTAL_VALUES = [
  'all',
  'natural',
  'sharp',
  'flat',
] as const satisfies readonly AccidentalFilter[];
const VALID_NOTATIONS = new Set<string>(NOTATION_VALUES);
const VALID_ACCIDENTALS = new Set<string>(ACCIDENTAL_VALUES);
const STRING_ORDER: readonly GuitarStringNumber[] = STANDARD_TUNING.map(
  (spec) => spec.stringNumber,
);
const VALID_STRINGS = new Set<number>(STRING_ORDER);

function isNotationSystem(value: unknown): value is NotationSystem {
  return typeof value === 'string' && VALID_NOTATIONS.has(value);
}

function isAccidentalFilter(value: unknown): value is AccidentalFilter {
  return typeof value === 'string' && VALID_ACCIDENTALS.has(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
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
    locale: 'auto',
    notation: 'english',
    drillConfig: {
      strings: [...DEFAULT_DRILL_CONFIG.strings],
      minFret: DEFAULT_DRILL_CONFIG.minFret,
      maxFret: DEFAULT_DRILL_CONFIG.maxFret,
      accidentals: DEFAULT_DRILL_CONFIG.accidentals,
    },
    audioEngineId: defaultEngineId,
    muted: false,
    micSensitivity: DEFAULT_MIC_SENSITIVITY,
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

  const strings = normalizeStrings(ownProperty(raw, 'strings'));
  const rawMin = normalizeFret(
    ownProperty(raw, 'minFret'),
    DEFAULT_DRILL_CONFIG.minFret,
  );
  const rawMax = normalizeFret(
    ownProperty(raw, 'maxFret'),
    DEFAULT_DRILL_CONFIG.maxFret,
  );
  const minFret = Math.min(rawMin, rawMax);
  const maxFret = Math.max(rawMin, rawMax);
  const rawAccidentals = ownProperty(raw, 'accidentals');
  const accidentals: AccidentalFilter = isAccidentalFilter(rawAccidentals)
    ? rawAccidentals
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

  const rawLocale = ownProperty(raw, 'locale');
  const locale: LocalePreference = isLocalePreference(rawLocale)
    ? rawLocale
    : defaults.locale;

  const rawNotation = ownProperty(raw, 'notation');
  const notation: NotationSystem = isNotationSystem(rawNotation)
    ? rawNotation
    : defaults.notation;

  const drillConfig = normalizeDrillConfig(ownProperty(raw, 'drillConfig'));

  let audioEngineId = defaults.audioEngineId;
  const rawEngineId = ownProperty(raw, 'audioEngineId');
  if (typeof rawEngineId === 'string') {
    const trimmed = rawEngineId.trim();
    if (
      trimmed.length > 0 &&
      (!options.validEngineIds || options.validEngineIds.includes(trimmed))
    ) {
      audioEngineId = trimmed;
    }
  }

  const rawMuted = ownProperty(raw, 'muted');
  const muted = typeof rawMuted === 'boolean' ? rawMuted : defaults.muted;

  const rawSensitivity = ownProperty(raw, 'micSensitivity');
  const micSensitivity =
    typeof rawSensitivity === 'number' && Number.isFinite(rawSensitivity)
      ? Math.round(
          Math.min(
            MAX_MIC_SENSITIVITY,
            Math.max(MIN_MIC_SENSITIVITY, rawSensitivity),
          ) * 100,
        ) / 100
      : defaults.micSensitivity;

  return {
    locale,
    notation,
    drillConfig,
    audioEngineId,
    muted,
    micSensitivity,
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
