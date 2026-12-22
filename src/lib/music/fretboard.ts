import {
  midiToFrequency,
  midiToOctave,
  midiToPitchClass,
  type PitchClass,
} from './notes';

export type GuitarStringNumber = 6 | 5 | 4 | 3 | 2 | 1;

export interface GuitarStringSpec {
  readonly stringNumber: GuitarStringNumber;
  readonly openMidi: number;
  readonly gaugePx: number;
  /** Whether the string is wound (rendered with a winding texture). */
  readonly wound: boolean;
}

export interface FretPosition {
  readonly stringNumber: GuitarStringNumber;
  readonly fret: number;
}

export interface ResolvedNote {
  readonly position: FretPosition;
  readonly midi: number;
  readonly pitchClass: PitchClass;
  readonly octave: number;
  readonly frequencyHz: number;
}

export interface PositionsFilter {
  readonly minFret?: number;
  readonly maxFret?: number;
  readonly strings?: readonly GuitarStringNumber[];
  readonly tuning?: readonly GuitarStringSpec[];
}

export const MAX_FRET = 12;
export const HARD_MAX_FRET = 24;

/** Ordered left-to-right for the vertical chord-diagram fretboard (low E to high E). */
export const STANDARD_TUNING: readonly GuitarStringSpec[] = [
  { stringNumber: 6, openMidi: 40, gaugePx: 3.6, wound: true }, // E2
  { stringNumber: 5, openMidi: 45, gaugePx: 3.0, wound: true }, // A2
  { stringNumber: 4, openMidi: 50, gaugePx: 2.45, wound: true }, // D3
  { stringNumber: 3, openMidi: 55, gaugePx: 1.9, wound: false }, // G3
  { stringNumber: 2, openMidi: 59, gaugePx: 1.45, wound: false }, // B3
  { stringNumber: 1, openMidi: 64, gaugePx: 1.1, wound: false }, // E4
];

const FRET_ROW_TAPER_RATIO = 0.952;
/** Floor on the raw taper so long necks never collapse rows (only affects >17 frets). */
const FRET_ROW_MIN_RAW_WEIGHT = 0.45;

/**
 * Coerces a requested fret count to a renderable integer in 0..HARD_MAX_FRET.
 * Non-finite or non-integer input falls back to {@link MAX_FRET}.
 */
export function normalizeFretCount(maxFret: number): number {
  if (!Number.isInteger(maxFret)) {
    return MAX_FRET;
  }
  return Math.min(Math.max(maxFret, 0), HARD_MAX_FRET);
}

/**
 * Returns CSS grid row weights for frets 1..maxFret using a damped geometric
 * taper so higher frets sit progressively closer. Weights are normalized to a
 * mean of ~1 (rounded to 3 decimals, so the mean may drift by <0.001). Visual
 * taper only; callers must still enforce a minimum track size for tap targets.
 * Returns [] for non-integers, values < 1, or values > HARD_MAX_FRET.
 */
export function getFretRowWeights(maxFret: number): readonly number[] {
  if (!Number.isInteger(maxFret) || maxFret < 1 || maxFret > HARD_MAX_FRET) {
    return [];
  }
  const raw = Array.from({ length: maxFret }, (_, index) =>
    Math.max(Math.pow(FRET_ROW_TAPER_RATIO, index), FRET_ROW_MIN_RAW_WEIGHT),
  );
  const mean = raw.reduce((sum, value) => sum + value, 0) / maxFret;
  return raw.map((value) => Number((value / mean).toFixed(3)));
}

export const SINGLE_INLAY_FRETS: ReadonlySet<number> = new Set<number>([
  3, 5, 7, 9,
]);
export const DOUBLE_INLAY_FRETS: ReadonlySet<number> = new Set<number>([12]);

export function positionKey(position: FretPosition): string {
  return `${position.stringNumber}:${position.fret}`;
}

export function getNoteAt(
  stringNumber: GuitarStringNumber,
  fret: number,
  tuning: readonly GuitarStringSpec[] = STANDARD_TUNING,
): ResolvedNote {
  if (!Number.isInteger(fret) || fret < 0 || fret > HARD_MAX_FRET) {
    throw new RangeError(
      `Fret must be an integer between 0 and ${HARD_MAX_FRET}: ${fret}`,
    );
  }
  const normalizedFret = fret === 0 ? 0 : fret;

  const stringSpec = tuning.find((spec) => spec.stringNumber === stringNumber);
  if (!stringSpec) {
    throw new RangeError(`String ${stringNumber} not found in tuning`);
  }

  const midi = stringSpec.openMidi + normalizedFret;
  return {
    position: { stringNumber, fret: normalizedFret },
    midi,
    pitchClass: midiToPitchClass(midi),
    octave: midiToOctave(midi),
    frequencyHz: midiToFrequency(midi),
  };
}

export function getPositionsForPitchClass(
  pc: PitchClass,
  options: PositionsFilter = {},
): FretPosition[] {
  const {
    minFret = 0,
    maxFret = MAX_FRET,
    strings,
    tuning = STANDARD_TUNING,
  } = options;

  const allowedStrings = strings ? new Set(strings) : null;
  const positions: FretPosition[] = [];

  for (const spec of tuning) {
    if (allowedStrings && !allowedStrings.has(spec.stringNumber)) {
      continue;
    }
    for (let fret = minFret; fret <= maxFret; fret += 1) {
      if (midiToPitchClass(spec.openMidi + fret) === pc) {
        positions.push({ stringNumber: spec.stringNumber, fret });
      }
    }
  }

  return positions;
}

export interface AnchorHint {
  readonly position: FretPosition;
  readonly relation: 'fret-landmark' | 'octave';
}

const LANDMARK_FRETS_DEFAULT: readonly number[] = [0, 5, 7, MAX_FRET];
/** String 2 skips fret 7 (F# accidental), matching Chapter 1's natural landmarks. */
const LANDMARK_FRETS_STRING_2: readonly number[] = [0, 5, MAX_FRET];

const OCTAVE_BRIDGE_BY_STRING: Readonly<
  Record<
    GuitarStringNumber,
    { readonly stringNumber: GuitarStringNumber; readonly fretOffset: number }
  >
> = {
  1: { stringNumber: 3, fretOffset: -3 },
  2: { stringNumber: 4, fretOffset: -3 },
  3: { stringNumber: 5, fretOffset: -2 },
  4: { stringNumber: 6, fretOffset: -2 },
  5: { stringNumber: 3, fretOffset: 2 },
  6: { stringNumber: 4, fretOffset: 2 },
};

/**
 * Finds the nearest natural fret landmark on the same string, or an octave
 * bridge when the position itself is already a landmark (0, 5, 7, or 12).
 * When `bounds` is provided, non-landmark lookups prefer landmarks inside
 * `[minFret, maxFret]` before falling back to the full neck.
 */
export function findNearestAnchor(
  position: FretPosition,
  bounds?: { readonly minFret?: number; readonly maxFret?: number },
): AnchorHint | null {
  const { stringNumber, fret } = position;
  if (!Number.isInteger(fret) || fret < 0 || fret > MAX_FRET) {
    return null;
  }

  const landmarks =
    stringNumber === 2 ? LANDMARK_FRETS_STRING_2 : LANDMARK_FRETS_DEFAULT;

  if (!landmarks.includes(fret)) {
    let candidates = landmarks;
    if (bounds) {
      const min = Math.max(0, Math.min(MAX_FRET, bounds.minFret ?? 0));
      const max = Math.max(min, Math.min(MAX_FRET, bounds.maxFret ?? MAX_FRET));
      const inRange = landmarks.filter((f) => f >= min && f <= max);
      if (inRange.length > 0) {
        candidates = inRange;
      }
    }
    let bestFret = candidates[0] ?? 0;
    let bestDistance = Math.abs(fret - bestFret);
    for (const candidate of candidates.slice(1)) {
      const distance = Math.abs(fret - candidate);
      // Strictly less breaks ties toward the lower fret.
      if (distance < bestDistance) {
        bestFret = candidate;
        bestDistance = distance;
      }
    }
    return {
      position: { stringNumber, fret: bestFret },
      relation: 'fret-landmark',
    };
  }

  if (fret === 0) {
    return {
      position: { stringNumber, fret: MAX_FRET },
      relation: 'octave',
    };
  }
  if (fret === MAX_FRET) {
    return {
      position: { stringNumber, fret: 0 },
      relation: 'octave',
    };
  }

  const bridge = OCTAVE_BRIDGE_BY_STRING[stringNumber];
  const anchorFret = fret + bridge.fretOffset;
  if (anchorFret < 0 || anchorFret > MAX_FRET) {
    return null;
  }
  return {
    position: { stringNumber: bridge.stringNumber, fret: anchorFret },
    relation: 'octave',
  };
}

export interface LowerOctaveBridge {
  readonly position: FretPosition;
  readonly kind: 'octave-bridge' | 'gb-shift';
}

/**
 * Returns the lower-string octave reference position for strings 4, 3, and 2:
 * strings 4→6 and 3→5 drop 2 frets (`octave-bridge`), while string 2→4 drops
 * 3 frets across the G–B tuning shift (`gb-shift`).
 */
export function findLowerOctaveBridge(
  position: FretPosition,
): LowerOctaveBridge | null {
  const { stringNumber, fret } = position;
  if (!Number.isInteger(fret) || fret < 0 || fret > MAX_FRET) {
    return null;
  }
  if (stringNumber === 4 && fret >= 2) {
    return {
      position: { stringNumber: 6, fret: fret - 2 },
      kind: 'octave-bridge',
    };
  }
  if (stringNumber === 3 && fret >= 2) {
    return {
      position: { stringNumber: 5, fret: fret - 2 },
      kind: 'octave-bridge',
    };
  }
  if (stringNumber === 2 && fret >= 3) {
    return {
      position: { stringNumber: 4, fret: fret - 3 },
      kind: 'gb-shift',
    };
  }
  return null;
}
