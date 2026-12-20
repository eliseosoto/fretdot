import {
  YIN_WINDOW_SIZE,
  computeRms,
  detectPitchYin,
  sensitivityToRmsThreshold,
  synthesizeKarplusStrongSamples,
} from '$lib/audio';
import { frequencyToMidi, midiToFrequency } from '$lib/music';

const SAMPLE_RATE = 44_100;

function makeSine(
  hz: number,
  length = YIN_WINDOW_SIZE,
  sampleRate = SAMPLE_RATE,
  amplitude = 0.5,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate);
  }
  return buf;
}

function makeGuitarHarmonic(
  hz: number,
  length = YIN_WINDOW_SIZE,
  sampleRate = SAMPLE_RATE,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const phase = (2 * Math.PI * hz * i) / sampleRate;
    buf[i] =
      0.35 *
      (Math.sin(phase) +
        0.8 * Math.sin(phase * 2 + 0.2) +
        0.5 * Math.sin(phase * 3 + 0.5) +
        0.3 * Math.sin(phase * 4 + 0.1));
  }
  return buf;
}

function centsBetween(detectedHz: number, expectedHz: number): number {
  return (frequencyToMidi(detectedHz) - frequencyToMidi(expectedHz)) * 100;
}

describe('audio/yin', () => {
  it('detects pure sine waves across guitar range E2..E5 within ±5 cents', () => {
    const midis = [40, 45, 50, 55, 59, 64, 52, 57, 62, 67, 71, 76];
    for (const midi of midis) {
      const expectedHz = midiToFrequency(midi);
      const result = detectPitchYin(makeSine(expectedHz), SAMPLE_RATE);
      expect(result, `MIDI ${midi}`).not.toBeNull();
      expect(result?.nearestMidi).toBe(midi);
      expect(
        Math.abs(centsBetween(result!.frequencyHz, expectedHz)),
      ).toBeLessThanOrEqual(5);
    }
  });

  it('tracks harmonic-rich guitar waveforms without octave errors', () => {
    const openMidis = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
    for (const midi of openMidis) {
      const expectedHz = midiToFrequency(midi);
      const result = detectPitchYin(
        makeGuitarHarmonic(expectedHz),
        SAMPLE_RATE,
      );
      expect(result, `Harmonic MIDI ${midi}`).not.toBeNull();
      expect(result?.nearestMidi).toBe(midi);
      expect(Math.abs(result!.cents)).toBeLessThanOrEqual(6);
    }
  });

  it('locks onto synthesized Karplus-Strong plucked strings after attack', () => {
    const openMidis = [40, 45, 50, 55, 59, 64];
    for (const midi of openMidis) {
      const hz = midiToFrequency(midi);
      const full = synthesizeKarplusStrongSamples(hz, SAMPLE_RATE, {
        durationSec: 1.0,
        seed: 42 + midi,
      });
      // Skip initial 150 ms pick transient.
      const start = Math.floor(SAMPLE_RATE * 0.15);
      const window = full.subarray(start, start + YIN_WINDOW_SIZE);
      const result = detectPitchYin(window, SAMPLE_RATE);
      expect(result, `Pluck MIDI ${midi}`).not.toBeNull();
      expect(result?.nearestMidi).toBe(midi);
    }
  });

  it('reports cents sign and magnitude accurately for sharp and flat notes', () => {
    const a2 = 110;
    const sharpHz = a2 * 2 ** (22 / 1200);
    const flatHz = a2 * 2 ** (-18 / 1200);

    const sharp = detectPitchYin(makeSine(sharpHz), SAMPLE_RATE);
    const flat = detectPitchYin(makeSine(flatHz), SAMPLE_RATE);

    expect(sharp?.nearestMidi).toBe(45);
    expect(sharp!.cents).toBeGreaterThanOrEqual(19);
    expect(sharp!.cents).toBeLessThanOrEqual(25);

    expect(flat?.nearestMidi).toBe(45);
    expect(flat!.cents).toBeLessThanOrEqual(-15);
    expect(flat!.cents).toBeGreaterThanOrEqual(-21);
  });

  it('rejects silence, DC-offset silence, and deterministic noise', () => {
    const silence = new Float32Array(YIN_WINDOW_SIZE);
    expect(detectPitchYin(silence, SAMPLE_RATE)).toBeNull();

    const dcOffset = new Float32Array(YIN_WINDOW_SIZE).fill(0.45);
    expect(computeRms(dcOffset)).toBeCloseTo(0, 6);
    expect(detectPitchYin(dcOffset, SAMPLE_RATE)).toBeNull();

    // Deterministic LCG white noise.
    let state = 1234567;
    const noise = new Float32Array(YIN_WINDOW_SIZE);
    for (let i = 0; i < noise.length; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      noise[i] = (state / 4294967296) * 0.6 - 0.3;
    }
    expect(detectPitchYin(noise, SAMPLE_RATE)).toBeNull();
  });

  it('maps sensitivity monotonically to RMS gate and rejects quiet signals below threshold', () => {
    const low = sensitivityToRmsThreshold(0.1);
    const mid = sensitivityToRmsThreshold(0.55);
    const high = sensitivityToRmsThreshold(1.0);

    expect(low).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(high);

    const quiet = makeSine(110, YIN_WINDOW_SIZE, SAMPLE_RATE, 0.01); // RMS ~0.007
    expect(
      detectPitchYin(quiet, SAMPLE_RATE, { rmsThreshold: low }),
    ).toBeNull();
    expect(
      detectPitchYin(quiet, SAMPLE_RATE, { rmsThreshold: high }),
    ).not.toBeNull();
  });
});
