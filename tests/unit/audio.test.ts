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
    let nonFiniteCount = 0;
    for (let i = 0; i < a.length; i += 1) {
      const sample = a[i] ?? 0;
      if (!Number.isFinite(sample)) {
        nonFiniteCount += 1;
      }
      peak = Math.max(peak, Math.abs(sample));
    }
    expect(nonFiniteCount).toBe(0);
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

  it('caches buffers across repeated notes (including clamped brightness) and clears cache on dispose', async () => {
    const { KarplusStrongEngine } = await import('$lib/audio');
    const engine = new KarplusStrongEngine();
    const createBuffer = vi.fn(() => ({ copyToChannel: vi.fn() }));
    const makeSource = () => ({
      buffer: null as AudioBuffer | null,
      onended: null as (() => void) | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
    });
    const ctx = {
      currentTime: 0,
      sampleRate: 44100,
      createBuffer,
      createBufferSource: vi.fn(makeSource),
      createGain: vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
    } as unknown as BaseAudioContext;
    const dest = {} as AudioNode;

    engine.playNote(ctx, dest, { frequencyHz: 110, brightness: 1.5 });
    engine.playNote(ctx, dest, { frequencyHz: 110, brightness: 0.98 });
    expect(createBuffer).toHaveBeenCalledTimes(1);

    engine.dispose();
    engine.playNote(ctx, dest, { frequencyHz: 110, brightness: 0.98 });
    expect(createBuffer).toHaveBeenCalledTimes(2);
  });

  it('wires CleanToneEngine oscillators, filter, envelope, and disconnects on ended', async () => {
    const { CleanToneEngine } = await import('$lib/audio');
    const engine = new CleanToneEngine();
    const oscDisconnects: ReturnType<typeof vi.fn>[] = [];
    const oscs: Array<{
      type: string;
      frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
      connect: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      onended: (() => void) | null;
    }> = [];
    const makeOsc = () => {
      const disconnect = vi.fn();
      oscDisconnects.push(disconnect);
      const osc = {
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect,
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as (() => void) | null,
      };
      oscs.push(osc);
      return osc;
    };
    const gainDisconnect = vi.fn();
    const filterDisconnect = vi.fn();
    const ctx = {
      currentTime: 0,
      createOscillator: vi.fn(makeOsc),
      createGain: vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: gainDisconnect,
      })),
      createBiquadFilter: vi.fn(() => ({
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        Q: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: filterDisconnect,
      })),
    } as unknown as BaseAudioContext;

    engine.playNote(ctx, {} as AudioNode, { frequencyHz: 220 });
    expect(oscs).toHaveLength(2);
    expect(oscs[0]?.start).toHaveBeenCalledWith(0);
    expect(oscs[1]?.start).toHaveBeenCalledWith(0);

    oscs[0]?.onended?.();
    expect(oscDisconnects[0]).toHaveBeenCalledTimes(1);
    expect(oscDisconnects[1]).toHaveBeenCalledTimes(1);
    expect(filterDisconnect).toHaveBeenCalledTimes(1);
    expect(gainDisconnect).toHaveBeenCalledTimes(2);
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
    return { ctx, mockGain, resume, close, start };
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

  it('resumes interrupted contexts, swallows rejected resume/close, recreates closed contexts, and connects a limiter', async () => {
    const connectGain = vi.fn();
    const disconnectGain = vi.fn();
    const connectLimiter = vi.fn();
    const disconnectLimiter = vi.fn();
    const limiter = {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
      attack: { value: 0 },
      release: { value: 0 },
      connect: connectLimiter,
      disconnect: disconnectLimiter,
    };
    const resume = vi.fn(() => Promise.reject(new Error('gesture required')));
    const close = vi.fn(() => Promise.reject(new Error('already closed')));
    const source = {
      buffer: null as AudioBuffer | null,
      onended: null as (() => void) | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
    };

    let currentState: AudioContextState = 'interrupted' as AudioContextState;
    const createdContexts: AudioContext[] = [];
    const makeCtx = () => {
      const ctx = {
        get state() {
          return currentState;
        },
        sampleRate: 44100,
        destination: {},
        resume,
        close,
        createGain: vi.fn(() => ({
          gain: { value: 1 },
          connect: connectGain,
          disconnect: disconnectGain,
        })),
        createDynamicsCompressor: vi.fn(() => limiter),
        createBuffer: vi.fn(() => ({ copyToChannel: vi.fn() })),
        createBufferSource: vi.fn(() => source),
      } as unknown as AudioContext;
      createdContexts.push(ctx);
      return ctx;
    };

    const player = new AudioPlayer({ createContext: makeCtx });
    expect(player.playFrequency(220)).toBe(true);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(connectGain).toHaveBeenCalledWith(limiter);
    expect(connectLimiter).toHaveBeenCalled();

    // Closed context is recreated on the next play call.
    currentState = 'closed';
    expect(player.playFrequency(440)).toBe(true);
    expect(createdContexts).toHaveLength(2);
    expect(disconnectGain).toHaveBeenCalled();
    expect(disconnectLimiter).toHaveBeenCalled();

    // dispose swallows rejected close() without unhandled rejections.
    currentState = 'running';
    player.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it('schedules startOffsetSec cleanly on both engines, clamps invalid values, and plays all 3 musical cues', async () => {
    const { KarplusStrongEngine, CleanToneEngine } = await import('$lib/audio');
    const ks = new KarplusStrongEngine();
    const ksStart = vi.fn();
    const ksCtx = {
      currentTime: 2.0,
      sampleRate: 44100,
      createBuffer: vi.fn(() => ({ copyToChannel: vi.fn() })),
      createBufferSource: vi.fn(() => ({
        buffer: null,
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: ksStart,
      })),
      createGain: vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
    } as unknown as BaseAudioContext;
    ks.playNote(ksCtx, {} as AudioNode, {
      frequencyHz: 220,
      startOffsetSec: 0.25,
    });
    expect(ksStart).toHaveBeenLastCalledWith(2.25);

    for (const invalid of [-0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      ks.playNote(ksCtx, {} as AudioNode, {
        frequencyHz: 220,
        startOffsetSec: invalid,
      });
      expect(ksStart).toHaveBeenLastCalledWith(2.0);
    }

    const tone = new CleanToneEngine();
    const toneStarts: number[] = [];
    const toneStops: number[] = [];
    const envExpRamps: number[] = [];
    const toneCtx = {
      currentTime: 1.0,
      createOscillator: vi.fn(() => ({
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: (t: number) => toneStarts.push(t),
        stop: (t: number) => toneStops.push(t),
        onended: null,
      })),
      createGain: vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: (_v: number, t: number) =>
            envExpRamps.push(t),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createBiquadFilter: vi.fn(() => ({
        type: '',
        frequency: { setValueAtTime: vi.fn() },
        Q: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
    } as unknown as BaseAudioContext;
    tone.playNote(toneCtx, {} as AudioNode, {
      frequencyHz: 440,
      startOffsetSec: 0.15,
      durationSec: 0.001, // clamped to ATTACK_SEC (0.008) + 0.02 = 0.028
    });
    expect(toneStarts).toEqual([1.15, 1.15]);
    expect(envExpRamps[0]).toBeCloseTo(1.178, 5);
    expect(toneStops[0]).toBeCloseTo(1.198, 5);

    toneStarts.length = 0;
    envExpRamps.length = 0;
    tone.playNote(toneCtx, {} as AudioNode, {
      frequencyHz: 440,
      startOffsetSec: Number.NaN,
      durationSec: Number.NaN,
    });
    expect(toneStarts).toEqual([1.0, 1.0]);
    expect(envExpRamps[0]).toBeCloseTo(2.1, 5);

    const playSpy = vi.fn();
    const registry = new AudioEngineRegistry();
    registry.register({
      id: KARPLUS_STRONG_ID,
      label: 'Pluck',
      shortLabel: 'Pluck',
      description: 'Pluck',
      playNote: playSpy,
    });
    const { ctx } = createMockContext('running');
    const player = new AudioPlayer({ registry, createContext: () => ctx });

    expect(player.playChordCue('chapter-unlock')).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(4);
    expect(
      playSpy.mock.calls.map(
        (c) => (c[2] as { startOffsetSec: number }).startOffsetSec,
      ),
    ).toEqual([0, 0.085, 0.17, 0.26]);

    playSpy.mockClear();
    expect(player.playChordCue('clean-sweep', 0.2)).toBe(true);
    const offsetCalls = playSpy.mock.calls.map(
      (c) => (c[2] as { startOffsetSec: number }).startOffsetSec,
    );
    expect(offsetCalls).toHaveLength(2);
    expect(offsetCalls[0]).toBeCloseTo(0.2, 5);
    expect(offsetCalls[1]).toBeCloseTo(0.29, 5);

    playSpy.mockClear();
    expect(player.playChordCue('milestone', Number.NaN)).toBe(true);
    expect(
      playSpy.mock.calls.map(
        (c) => (c[2] as { startOffsetSec: number }).startOffsetSec,
      ),
    ).toEqual([0, 0.095, 0.19]);

    player.setMuted(true);
    playSpy.mockClear();
    expect(player.playChordCue('chapter-unlock')).toBe(false);
    expect(playSpy).not.toHaveBeenCalled();

    const noCtxPlayer = new AudioPlayer({ createContext: () => null });
    expect(noCtxPlayer.playChordCue('milestone')).toBe(false);
  });

  it('zeroes masterGain immediately on setMuted(true), restores on unmute, and initializes muted context at 0', () => {
    const { ctx, mockGain } = createMockContext('running');
    const player = new AudioPlayer({ createContext: () => ctx });
    player.unlock();
    expect(mockGain.gain.value).toBeCloseTo(0.72, 5);

    player.setMuted(true);
    expect(mockGain.gain.value).toBe(0);

    player.setMuted(false);
    expect(mockGain.gain.value).toBeCloseTo(0.72, 5);

    const mutedMock = createMockContext('running');
    const mutedPlayer = new AudioPlayer({
      createContext: () => mutedMock.ctx,
    });
    mutedPlayer.setMuted(true);
    mutedPlayer.unlock();
    expect(mutedMock.mockGain.gain.value).toBe(0);
  });
});
