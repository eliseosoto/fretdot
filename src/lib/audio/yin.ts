import {
  frequencyToMidi,
  midiToOctave,
  midiToPitchClass,
  type PitchClass,
} from '../music/notes';

export const YIN_WINDOW_SIZE = 2048;
export const YIN_HOP_SIZE = 512;
export const GUITAR_MIN_HZ = 70;
export const GUITAR_MAX_HZ = 750;
export const DEFAULT_YIN_THRESHOLD = 0.15;

const MIN_WINDOW_LENGTH = 256;
const MIN_RMS_THRESHOLD = 0.004;
const MAX_RMS_THRESHOLD = 0.06;

export interface YinOptions {
  readonly minFrequencyHz?: number;
  readonly maxFrequencyHz?: number;
  readonly threshold?: number;
  readonly rmsThreshold?: number;
  readonly scratch?: Float32Array;
}

export interface PitchDetection {
  readonly frequencyHz: number;
  readonly clarity: number;
  readonly rms: number;
  readonly midiFloat: number;
  readonly nearestMidi: number;
  readonly pitchClass: PitchClass;
  readonly octave: number;
  readonly cents: number;
}

/**
 * Maps a user-facing [0, 1] sensitivity slider logarithmically to an RMS gate.
 * Higher sensitivity lowers the RMS floor so quieter acoustic notes pass.
 */
export function sensitivityToRmsThreshold(sensitivity: number): number {
  const clamped = Number.isFinite(sensitivity)
    ? Math.min(1, Math.max(0, sensitivity))
    : 0.55;
  return (
    MAX_RMS_THRESHOLD * Math.pow(MIN_RMS_THRESHOLD / MAX_RMS_THRESHOLD, clamped)
  );
}

/** Computes mean-centered RMS so microphone DC bias cannot trip the gate. */
export function computeRms(samples: Float32Array): number {
  const len = samples.length;
  if (len === 0) {
    return 0;
  }
  let mean = 0;
  for (let i = 0; i < len; i += 1) {
    mean += samples[i] ?? 0;
  }
  mean /= len;

  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const centered = (samples[i] ?? 0) - mean;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / len);
}

/**
 * Monophonic YIN fundamental pitch detector tuned for standard guitar range.
 * Uses CMNDF thresholding, local-minimum search, and parabolic interpolation.
 */
export function detectPitchYin(
  samples: Float32Array,
  sampleRate: number,
  options: YinOptions = {},
): PitchDetection | null {
  if (
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    samples.length < MIN_WINDOW_LENGTH
  ) {
    return null;
  }

  const minFrequencyHz = options.minFrequencyHz ?? GUITAR_MIN_HZ;
  const maxFrequencyHz = options.maxFrequencyHz ?? GUITAR_MAX_HZ;
  const threshold = options.threshold ?? DEFAULT_YIN_THRESHOLD;
  const rmsThreshold = options.rmsThreshold ?? sensitivityToRmsThreshold(0.55);

  const len = samples.length;
  let mean = 0;
  for (let i = 0; i < len; i += 1) {
    mean += samples[i] ?? 0;
  }
  mean /= len;

  let sumSq = 0;
  for (let i = 0; i < len; i += 1) {
    const centered = (samples[i] ?? 0) - mean;
    sumSq += centered * centered;
  }
  const rms = Math.sqrt(sumSq / len);
  if (rms < rmsThreshold) {
    return null;
  }

  const halfSize = Math.floor(len / 2);
  const minLag = Math.max(2, Math.floor(sampleRate / maxFrequencyHz));
  const maxLag = Math.min(halfSize - 1, Math.ceil(sampleRate / minFrequencyHz));
  if (minLag >= maxLag) {
    return null;
  }

  const cmndf =
    options.scratch && options.scratch.length >= maxLag + 1
      ? options.scratch
      : new Float32Array(maxLag + 1);
  cmndf[0] = 1;

  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau += 1) {
    let diffSum = 0;
    for (let j = 0; j < halfSize; j += 1) {
      const delta = (samples[j] ?? 0) - (samples[j + tau] ?? 0);
      diffSum += delta * delta;
    }
    runningSum += diffSum;
    cmndf[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  let tauEstimate = -1;
  for (let tau = minLag; tau <= maxLag; tau += 1) {
    const value = cmndf[tau] ?? 1;
    if (value < threshold) {
      let bestTau = tau;
      while (
        bestTau + 1 <= maxLag &&
        (cmndf[bestTau + 1] ?? 1) < (cmndf[bestTau] ?? 1)
      ) {
        bestTau += 1;
      }
      tauEstimate = bestTau;
      break;
    }
  }

  if (tauEstimate < 0) {
    return null;
  }

  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxLag) {
    const s0 = cmndf[tauEstimate - 1] ?? 1;
    const s1 = cmndf[tauEstimate] ?? 1;
    const s2 = cmndf[tauEstimate + 1] ?? 1;
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) {
      const offset = (s2 - s0) / denom;
      if (Number.isFinite(offset) && Math.abs(offset) < 1) {
        betterTau = tauEstimate + offset;
      }
    }
  }

  if (betterTau <= 0) {
    return null;
  }

  const frequencyHz = sampleRate / betterTau;
  if (frequencyHz < minFrequencyHz || frequencyHz > maxFrequencyHz) {
    return null;
  }

  const midiFloat = frequencyToMidi(frequencyHz);
  const nearestMidi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - nearestMidi) * 100);
  const clarity = Math.max(0, Math.min(1, 1 - (cmndf[tauEstimate] ?? 1)));

  return {
    frequencyHz,
    clarity,
    rms,
    midiFloat,
    nearestMidi,
    pitchClass: midiToPitchClass(nearestMidi),
    octave: midiToOctave(nearestMidi),
    cents,
  };
}
