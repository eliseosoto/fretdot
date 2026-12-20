import { KARPLUS_STRONG_ID } from './karplusStrong';
import {
  createDefaultAudioRegistry,
  type AudioEngineRegistry,
} from './registry';
import type { AudioEngineInfo, PlayNoteOptions } from './types';

const MASTER_GAIN = 0.72;

export interface AudioPlayerOptions {
  readonly registry?: AudioEngineRegistry;
  readonly defaultEngineId?: string;
  readonly createContext?: () => AudioContext | null;
}

function defaultCreateContext(): AudioContext | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return null;
  }
  return new AudioContext();
}

export class AudioPlayer {
  private readonly registry: AudioEngineRegistry;
  private readonly createContext: () => AudioContext | null;
  private activeEngineId: string;
  private muted = false;
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private iosUnlocked = false;

  constructor(options: AudioPlayerOptions = {}) {
    this.registry = options.registry ?? createDefaultAudioRegistry();
    this.createContext = options.createContext ?? defaultCreateContext;

    const preferredId = options.defaultEngineId ?? KARPLUS_STRONG_ID;
    const fallbackId = this.registry.list()[0]?.id;
    const resolvedId = this.registry.has(preferredId)
      ? preferredId
      : fallbackId;
    if (!resolvedId) {
      throw new Error('AudioEngineRegistry must contain at least one engine.');
    }
    this.activeEngineId = resolvedId;
  }

  listEngines(): readonly AudioEngineInfo[] {
    return this.registry.list();
  }

  getEngineId(): string {
    return this.activeEngineId;
  }

  setEngine(id: string): void {
    if (!this.registry.has(id)) {
      throw new RangeError(`Unknown audio engine: ${id}`);
    }
    this.activeEngineId = id;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  unlock(): AudioContext | null {
    if (this.context && this.context.state === 'closed') {
      this.masterGain?.disconnect();
      this.limiter?.disconnect();
      this.context = null;
      this.masterGain = null;
      this.limiter = null;
      this.iosUnlocked = false;
    }

    if (!this.context) {
      try {
        this.context = this.createContext();
      } catch {
        return null;
      }
      if (this.context) {
        this.masterGain = this.context.createGain();
        this.masterGain.gain.value = MASTER_GAIN;
        if (typeof this.context.createDynamicsCompressor === 'function') {
          const limiter = this.context.createDynamicsCompressor();
          limiter.threshold.value = -3;
          limiter.knee.value = 6;
          limiter.ratio.value = 12;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.1;
          this.masterGain.connect(limiter);
          limiter.connect(this.context.destination);
          this.limiter = limiter;
        } else {
          this.masterGain.connect(this.context.destination);
          this.limiter = null;
        }
      }
    }

    const ctx = this.context;
    if (!ctx) {
      return null;
    }

    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }

    // Play a single silent frame once so iOS Safari unlocks Web Audio inside the gesture.
    if (!this.iosUnlocked) {
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const source = ctx.createBufferSource();
        source.buffer = silent;
        source.onended = () => {
          source.disconnect();
        };
        source.connect(ctx.destination);
        source.start(0);
        this.iosUnlocked = true;
      } catch {
        // Retry on the next user gesture if silent unlock fails.
      }
    }

    return ctx;
  }

  playFrequency(
    frequencyHz: number,
    options: Omit<PlayNoteOptions, 'frequencyHz'> = {},
  ): boolean {
    if (this.muted) {
      return false;
    }
    const engine = this.registry.get(this.activeEngineId);
    if (!engine) {
      return false;
    }
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) {
      return false;
    }

    engine.playNote(ctx, this.masterGain, { frequencyHz, ...options });
    return true;
  }

  dispose(): void {
    this.registry.disposeAll();
    this.masterGain?.disconnect();
    this.masterGain = null;
    this.limiter?.disconnect();
    this.limiter = null;
    const ctx = this.context;
    this.context = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
    this.iosUnlocked = false;
  }
}
