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
const HARD_MAX_FRET = 24;

/** Ordered left-to-right for the vertical chord-diagram fretboard (low E to high E). */
export const STANDARD_TUNING: readonly GuitarStringSpec[] = [
  { stringNumber: 6, openMidi: 40, gaugePx: 3.6 }, // E2
  { stringNumber: 5, openMidi: 45, gaugePx: 3.0 }, // A2
  { stringNumber: 4, openMidi: 50, gaugePx: 2.45 }, // D3
  { stringNumber: 3, openMidi: 55, gaugePx: 1.9 }, // G3
  { stringNumber: 2, openMidi: 59, gaugePx: 1.45 }, // B3
  { stringNumber: 1, openMidi: 64, gaugePx: 1.1 }, // E4
];

const FRET_ROW_TAPER_RATIO = 0.952;

/**
 * Returns normalized CSS grid row weights for frets 1..maxFret using a damped
 * geometric taper so higher frets sit progressively closer while staying tappable.
 */
export function getFretRowWeights(maxFret: number): readonly number[] {
  if (!Number.isInteger(maxFret) || maxFret < 1) {
    return [];
  }
  const raw = Array.from({ length: maxFret }, (_, index) =>
    Math.pow(FRET_ROW_TAPER_RATIO, index),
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
