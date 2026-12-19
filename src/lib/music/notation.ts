import type { GuitarStringNumber } from './fretboard';
import {
  isAccidental,
  midiToOctave,
  midiToPitchClass,
  type AccidentalPreference,
  type NotationSystem,
  type PitchClass,
} from './notes';

type ChromaticNames = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

const ENGLISH_SHARP: ChromaticNames = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

const ENGLISH_FLAT: ChromaticNames = [
  'C',
  'D♭',
  'D',
  'E♭',
  'E',
  'F',
  'G♭',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
];

const SOLFEGE_SHARP: ChromaticNames = [
  'Do',
  'Do#',
  'Re',
  'Re#',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Sol#',
  'La',
  'La#',
  'Si',
];

const SOLFEGE_FLAT: ChromaticNames = [
  'Do',
  'Re♭',
  'Re',
  'Mi♭',
  'Mi',
  'Fa',
  'Sol♭',
  'Sol',
  'La♭',
  'La',
  'Si♭',
  'Si',
];

const STRING_ORDINALS: Readonly<Record<GuitarStringNumber, string>> = {
  6: '6th',
  5: '5th',
  4: '4th',
  3: '3rd',
  2: '2nd',
  1: '1st',
};

export interface FormatMidiOptions {
  readonly accidental?: AccidentalPreference;
  readonly includeOctave?: boolean;
  readonly showBothEnharmonics?: boolean;
}

function getChromaticTable(
  notation: NotationSystem,
  accidental: AccidentalPreference,
): ChromaticNames {
  if (notation === 'solfege') {
    return accidental === 'flat' ? SOLFEGE_FLAT : SOLFEGE_SHARP;
  }
  return accidental === 'flat' ? ENGLISH_FLAT : ENGLISH_SHARP;
}

export function formatPitchClass(
  pc: PitchClass,
  notation: NotationSystem,
  accidental: AccidentalPreference = 'sharp',
): string {
  return getChromaticTable(notation, accidental)[pc];
}

export function formatPitchClassBoth(
  pc: PitchClass,
  notation: NotationSystem,
): string {
  const sharp = formatPitchClass(pc, notation, 'sharp');
  if (!isAccidental(pc)) {
    return sharp;
  }
  const flat = formatPitchClass(pc, notation, 'flat');
  return `${sharp} / ${flat}`;
}

export function formatMidiNote(
  midi: number,
  notation: NotationSystem,
  options: FormatMidiOptions = {},
): string {
  const {
    accidental = 'sharp',
    includeOctave = false,
    showBothEnharmonics = false,
  } = options;
  const pc = midiToPitchClass(midi);
  const name = showBothEnharmonics
    ? formatPitchClassBoth(pc, notation)
    : formatPitchClass(pc, notation, accidental);
  if (!includeOctave) {
    return name;
  }
  return `${name}${midiToOctave(midi)}`;
}

export function formatStringOrdinal(stringNumber: GuitarStringNumber): string {
  return STRING_ORDINALS[stringNumber];
}

export function formatFrequency(hz: number): string {
  return `${hz.toFixed(1)} Hz`;
}
