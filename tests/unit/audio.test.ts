import {
  AudioEngineRegistry,
  AudioPlayer,
  CLEAN_TONE_ID,
  KARPLUS_STRONG_ID,
  createDefaultAudioRegistry,
  synthesizeKarplusStrongSamples,
  type AudioEngine,
} from '$lib/audio';

function computeRms(samples: Float32Array, start: number, end: number): number {
  let sum = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    const s = samples[i] ?? 0;
    sum += s * s;
  }
  return Math.sqrt(sum / count);
}

/**
 * Estimates fundamental frequency in Hz via normalized autocorrelation over a
 * sustained slice of the synthesized waveform with parabolic lag refinement.
 */
function estimateFrequencyHz(
  samples: Float32Array,
  sampleRate: number,
  minHz = 70,
  maxHz = 750,
): number {
  const start = Math.floor(sampleRate * 0.05);
  const windowSize = Math.min(4096, Math.floor((samples.length - start) / 2));
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(windowSize - 2, Math.ceil(sampleRate / minHz));

  const corr = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag += 1) {
    let sum = 0;
    for (let i = 0; i < windowSize; i += 1) {
      sum += (samples[start + i] ?? 0) * (samples[start + i + lag] ?? 0);
    }
    corr[lag] = sum;
  }

  let bestLag = minLag;
  let bestVal = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const val = corr[lag] ?? 0;
    if (val > bestVal) {
      bestVal = val;
      bestLag = lag;
    }
  }

  const left = corr[bestLag - 1] ?? 0;
  const center = corr[bestLag] ?? 0;
  const right = corr[bestLag + 1] ?? 0;
  const denom = left - 2 * center + right;
  const refinedLag =
    Math.abs(denom) > 1e-12
      ? bestLag + (0.5 * (left - right)) / denom
      : bestLag;
  return sampleRate / refinedLag;
}

describe('audio/karplusStrong', () => {
  it('rejects non-positive frequency and sample rate', () => {
    expect(() => synthesizeKarplusStrongSamples(0, 44100)).toThrow(RangeError);
    expect(() => synthesizeKarplusStrongSamples(-110, 44100)).toThrow(
      RangeError,
    );
    expect(() => synthesizeKarplusStrongSamples(110, 0)).toThrow(RangeError);
  });

  it('produces finite, bounded, decaying samples deterministically with a seed', () => {
    const a = synthesizeKarplusStrongSamples(110, 44100, {
      durationSec: 1.0,
      seed: 42,
    });
    const b = synthesizeKarplusStrongSamples(110, 44100, {
      durationSec: 1.0,
      seed: 42,
    });

    expect(a.length).toBe(44100);
    expect(a).toEqual(b);

    let peak = 0;
    for (let i = 0; i < a.length; i += 1) {
      const sample = a[i] ?? 0;
      expect(Number.isFinite(sample)).toBe(true);
      peak = Math.max(peak, Math.abs(sample));
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1);

    const attackRms = computeRms(a, 0, Math.floor(44100 * 0.15));
    const tailRms = computeRms(a, Math.floor(44100 * 0.8), a.length);
    expect(tailRms).toBeLessThan(attackRms * 0.6);
  });

  it('tracks target pitch within 15 cents from E2 to E5', () => {
    const targets = [
      { label: 'E2', hz: 82.4069 },
      { label: 'A2', hz: 110.0 },
      { label: 'G3', hz: 195.9977 },
      { label: 'E5', hz: 659.2551 },
    ];

    for (const target of targets) {
      const samples = synthesizeKarplusStrongSamples(target.hz, 44100, {
        durationSec: 1.0,
        seed: 7,
      });
      const detectedHz = estimateFrequencyHz(samples, 44100);
      const centsError = Math.abs(1200 * Math.log2(detectedHz / target.hz));
      expect(
        centsError,
        `${target.label} detected ${detectedHz.toFixed(2)} Hz vs ${target.hz} Hz`,
      ).toBeLessThan(15);
    }
  });
});

describe('audio/registry and player', () => {
  function createMockContext(state: AudioContextState = 'running') {
    const start = vi.fn();
    const connect = vi.fn();
    const disconnect = vi.fn();
    const resume = vi.fn(() => Promise.resolve());
    const close = vi.fn(() => Promise.resolve());
    const mockGain = { gain: { value: 1 }, connect, disconnect };
    const mockSource = { buffer: null as AudioBuffer | null, connect, start };
    const ctx = {
      state,
      sampleRate: 44100,
      destination: {},
      resume,
      close,
      createGain: vi.fn(() => mockGain),
      createBuffer: vi.fn(() => ({})),
      createBufferSource: vi.fn(() => mockSource),
    } as unknown as AudioContext;
    return { ctx, resume, close, start };
  }

  it('registers default engines and supports custom engines', () => {
    const registry = createDefaultAudioRegistry();
    expect(registry.has(KARPLUS_STRONG_ID)).toBe(true);
    expect(registry.has(CLEAN_TONE_ID)).toBe(true);

    const custom: AudioEngine = {
      id: 'custom-synth',
      label: 'Custom Synth',
      shortLabel: 'Custom',
      description: 'Test engine',
      playNote: vi.fn(),
    };
    registry.register(custom);
    expect(registry.get('custom-synth')).toBe(custom);
  });

  it('routes playFrequency to the active engine, unlocks suspended contexts, and respects mute', () => {
    const registry = new AudioEngineRegistry();
    const pluckSpy = vi.fn();
    const toneSpy = vi.fn();

    registry.register({
      id: KARPLUS_STRONG_ID,
      label: 'Pluck',
      shortLabel: 'Pluck',
      description: 'Pluck',
      playNote: pluckSpy,
    });
    registry.register({
      id: CLEAN_TONE_ID,
      label: 'Tone',
      shortLabel: 'Tone',
      description: 'Tone',
      playNote: toneSpy,
    });

    const { ctx, resume, close, start } = createMockContext('suspended');
    const player = new AudioPlayer({ registry, createContext: () => ctx });

    expect(player.playFrequency(103.826)).toBe(true);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1); // iOS 1-frame silent unlock
    expect(pluckSpy).toHaveBeenCalledWith(
      ctx,
      expect.anything(),
      expect.objectContaining({ frequencyHz: 103.826 }),
    );

    player.setEngine(CLEAN_TONE_ID);
    expect(player.getEngineId()).toBe(CLEAN_TONE_ID);
    expect(player.playFrequency(329.63)).toBe(true);
    expect(toneSpy).toHaveBeenCalledTimes(1);

    player.setMuted(true);
    expect(player.playFrequency(440)).toBe(false);
    expect(toneSpy).toHaveBeenCalledTimes(1);

    expect(() => player.setEngine('missing-engine')).toThrow(RangeError);

    player.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('fails gracefully when AudioContext is unavailable', () => {
    const player = new AudioPlayer({ createContext: () => null });
    expect(player.playFrequency(440)).toBe(false);
  });
});
