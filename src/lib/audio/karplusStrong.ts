import type { AudioEngine, PlayNoteOptions } from './types';

export const KARPLUS_STRONG_ID = 'karplus-strong';

const MAX_CACHED_BUFFERS = 96;
const DEFAULT_BRIGHTNESS = 0.78;
const DEFAULT_PICK_POSITION = 0.22;
const DEFAULT_GAIN = 0.9;
const PEAK_TARGET = 0.85;

export interface KarplusStrongOptions {
  readonly durationSec?: number;
  readonly brightness?: number;
  readonly pickPosition?: number;
  readonly seed?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function defaultDurationForFrequency(frequencyHz: number): number {
  return clamp(
    2.2 - Math.log2(Math.max(frequencyHz, 80) / 80) * 0.28,
    1.15,
    2.2,
  );
}

/**
 * Pure Karplus-Strong plucked-string synthesizer.
 * Accounts for the 0.5-sample group delay of the two-point averaging loop filter
 * and uses linear interpolation for accurate pitch across the guitar neck.
 */
export function synthesizeKarplusStrongSamples(
  frequencyHz: number,
  sampleRate: number,
  options: KarplusStrongOptions = {},
): Float32Array<ArrayBuffer> {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) {
    throw new RangeError(
      `Frequency must be a positive finite number: ${frequencyHz}`,
    );
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(
      `Sample rate must be a positive finite number: ${sampleRate}`,
    );
  }

  const durationSec =
    options.durationSec ?? defaultDurationForFrequency(frequencyHz);
  const brightness = clamp(
    options.brightness ?? DEFAULT_BRIGHTNESS,
    0.15,
    0.98,
  );
  const pickPosition = clamp(
    options.pickPosition ?? DEFAULT_PICK_POSITION,
    0.05,
    0.45,
  );
  const random =
    options.seed !== undefined ? createMulberry32(options.seed) : Math.random;

  const totalSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const exactPeriod = sampleRate / frequencyHz;
  // Two-point averaging filter introduces ~0.5 sample phase delay.
  const effectivePeriod = Math.max(2, exactPeriod - 0.5);
  const delayInt = Math.floor(effectivePeriod);
  const frac = effectivePeriod - delayInt;
  const ringLength = delayInt + 2;

  // Step 1: White noise excitation shaped by brightness 1-pole lowpass.
  const rawNoise = new Float32Array(ringLength);
  let lpPrev = 0;
  for (let i = 0; i < ringLength; i += 1) {
    const white = random() * 2 - 1;
    lpPrev = lpPrev + brightness * (white - lpPrev);
    rawNoise[i] = lpPrev;
  }

  // Step 2: Soft pick-position comb filter for warm plucked-string resonance.
  const ring = new Float32Array(ringLength);
  const pickOffset = Math.max(1, Math.round(effectivePeriod * pickPosition));
  let mean = 0;
  for (let i = 0; i < ringLength; i += 1) {
    const sample = rawNoise[i] ?? 0;
    const delayed = rawNoise[(i + pickOffset) % ringLength] ?? 0;
    const value = sample - 0.45 * delayed;
    ring[i] = value;
    mean += value;
  }
  mean /= ringLength;
  for (let i = 0; i < ringLength; i += 1) {
    ring[i] = (ring[i] ?? 0) - mean;
  }

  // Step 3: Fractional-delay feedback loop with natural frequency-scaled decay.
  const pitchRatio = clamp(Math.log2(Math.max(frequencyHz, 80) / 80) / 3, 0, 1);
  const decay = 0.9972 - pitchRatio * 0.0022;
  const output = new Float32Array(totalSamples);
  let writeIdx = 0;
  let prevSample = 0;
  let peak = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    let readIdx = writeIdx - delayInt;
    if (readIdx < 0) {
      readIdx += ringLength;
    }
    let nextIdx = readIdx - 1;
    if (nextIdx < 0) {
      nextIdx += ringLength;
    }

    const s0 = ring[readIdx] ?? 0;
    const s1 = ring[nextIdx] ?? 0;
    const delayedSample = s0 + frac * (s1 - s0);
    const filtered = decay * (0.5 * (delayedSample + prevSample));
    prevSample = delayedSample;

    ring[writeIdx] = filtered;
    output[i] = delayedSample;

    const abs = Math.abs(delayedSample);
    if (abs > peak) {
      peak = abs;
    }

    writeIdx += 1;
    if (writeIdx >= ringLength) {
      writeIdx = 0;
    }
  }

  // Step 4: Normalize peak and apply smooth short fade-in / fade-out envelopes.
  const scale = peak > 1e-6 ? PEAK_TARGET / peak : 0;
  const fadeInSamples = Math.min(
    Math.round(sampleRate * 0.004),
    Math.floor(totalSamples / 4),
  );
  const fadeOutSamples = Math.min(
    Math.round(sampleRate * 0.035),
    Math.floor(totalSamples / 2),
  );

  for (let i = 0; i < totalSamples; i += 1) {
    let env = 1;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      env = i / fadeInSamples;
    } else if (fadeOutSamples > 0 && i >= totalSamples - fadeOutSamples) {
      env = (totalSamples - 1 - i) / fadeOutSamples;
    }
    output[i] = (output[i] ?? 0) * scale * env;
  }

  return output;
}

export class KarplusStrongEngine implements AudioEngine {
  readonly id = KARPLUS_STRONG_ID;
  readonly label = 'Karplus-Strong Pluck';
  readonly shortLabel = 'Pluck';
  readonly description =
    'Physical-modeling plucked guitar string (0 KB assets)';

  private readonly cache = new Map<string, AudioBuffer>();

  playNote(
    ctx: BaseAudioContext,
    destination: AudioNode,
    options: PlayNoteOptions,
  ): void {
    const buffer = this.getOrCreateBuffer(ctx, options);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gainNode = ctx.createGain();
    gainNode.gain.value = options.gain ?? DEFAULT_GAIN;

    source.connect(gainNode);
    gainNode.connect(destination);

    source.onended = () => {
      source.disconnect();
      gainNode.disconnect();
    };
    const offsetSec =
      typeof options.startOffsetSec === 'number' &&
      Number.isFinite(options.startOffsetSec) &&
      options.startOffsetSec > 0
        ? options.startOffsetSec
        : 0;
    source.start(ctx.currentTime + offsetSec);
  }

  dispose(): void {
    this.cache.clear();
  }

  private getOrCreateBuffer(
    ctx: BaseAudioContext,
    options: PlayNoteOptions,
  ): AudioBuffer {
    const brightness = clamp(
      options.brightness ?? DEFAULT_BRIGHTNESS,
      0.15,
      0.98,
    );
    const durationKey =
      options.durationSec !== undefined
        ? Math.round(options.durationSec * 100)
        : 'auto';
    const key = `${ctx.sampleRate}:${Math.round(options.frequencyHz * 100)}:${durationKey}:${Math.round(brightness * 100)}`;

    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }

    const samples = synthesizeKarplusStrongSamples(
      options.frequencyHz,
      ctx.sampleRate,
      {
        durationSec: options.durationSec,
        brightness,
      },
    );
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);

    if (this.cache.size >= MAX_CACHED_BUFFERS) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, buffer);
    return buffer;
  }
}
