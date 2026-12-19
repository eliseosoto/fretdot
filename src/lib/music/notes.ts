export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type AccidentalPreference = 'sharp' | 'flat';

export type NotationSystem = 'english' | 'solfege';

export const A4_MIDI = 69;
export const A4_HZ = 440;

const ACCIDENTAL_PITCH_CLASSES = new Set<PitchClass>([1, 3, 6, 8, 10]);

export function midiToPitchClass(midi: number): PitchClass {
  return (((Math.trunc(midi) % 12) + 12) % 12) as PitchClass;
}

export function midiToOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

export function midiToFrequency(midi: number): number {
  return A4_HZ * 2 ** ((midi - A4_MIDI) / 12);
}

export function frequencyToMidi(hz: number): number {
  if (!Number.isFinite(hz) || hz <= 0) {
    throw new RangeError(`Frequency must be a positive finite number: ${hz}`);
  }
  return A4_MIDI + 12 * Math.log2(hz / A4_HZ);
}

export function isAccidental(pc: PitchClass): boolean {
  return ACCIDENTAL_PITCH_CLASSES.has(pc);
}

export function isNatural(pc: PitchClass): boolean {
  return !isAccidental(pc);
}
