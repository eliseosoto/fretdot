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
    if (!this.context) {
      this.context = this.createContext();
      if (this.context) {
        this.masterGain = this.context.createGain();
        this.masterGain.gain.value = MASTER_GAIN;
        this.masterGain.connect(this.context.destination);
      }
    }

    const ctx = this.context;
    if (!ctx) {
      return null;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    // Play a single silent frame once so iOS Safari unlocks Web Audio inside the gesture.
    if (!this.iosUnlocked) {
      this.iosUnlocked = true;
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = silent;
      source.connect(ctx.destination);
      source.start(0);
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
    if (this.context) {
      void this.context.close();
      this.context = null;
    }
    this.iosUnlocked = false;
  }
}
