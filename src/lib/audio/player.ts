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

export type MusicalCueKind = 'chapter-unlock' | 'clean-sweep' | 'milestone';

interface MusicalCueNote {
  readonly frequencyHz: number;
  readonly startOffsetSec: number;
  readonly durationSec: number;
  readonly gain: number;
  readonly brightness: number;
}

// Gentle, warm acoustic-guitar-inspired cues scheduled purely via Web Audio clock (no timers).
const MUSICAL_CUES: Readonly<
  Record<MusicalCueKind, readonly MusicalCueNote[]>
> = {
  // Soft G major add9 open-string-like upward arpeggio (G3, D4, A4, B4).
  'chapter-unlock': [
    {
      frequencyHz: 196.0,
      startOffsetSec: 0,
      durationSec: 1.0,
      gain: 0.24,
      brightness: 0.58,
    },
    {
      frequencyHz: 293.66,
      startOffsetSec: 0.085,
      durationSec: 1.0,
      gain: 0.22,
      brightness: 0.62,
    },
    {
      frequencyHz: 440.0,
      startOffsetSec: 0.17,
      durationSec: 1.1,
      gain: 0.21,
      brightness: 0.68,
    },
    {
      frequencyHz: 493.88,
      startOffsetSec: 0.26,
      durationSec: 1.25,
      gain: 0.23,
      brightness: 0.72,
    },
  ],
  // Subtle 12th-fret natural harmonic chime (E5, B5).
  'clean-sweep': [
    {
      frequencyHz: 659.25,
      startOffsetSec: 0,
      durationSec: 0.85,
      gain: 0.18,
      brightness: 0.82,
    },
    {
      frequencyHz: 987.77,
      startOffsetSec: 0.09,
      durationSec: 0.95,
      gain: 0.15,
      brightness: 0.86,
    },
  ],
  // Warm Dsus2 / Em11 shimmer for earned craft milestones (D4, A4, E5).
  milestone: [
    {
      frequencyHz: 293.66,
      startOffsetSec: 0,
      durationSec: 1.05,
      gain: 0.22,
      brightness: 0.65,
    },
    {
      frequencyHz: 440.0,
      startOffsetSec: 0.095,
      durationSec: 1.15,
      gain: 0.22,
      brightness: 0.72,
    },
    {
      frequencyHz: 659.25,
      startOffsetSec: 0.19,
      durationSec: 1.35,
      gain: 0.2,
      brightness: 0.78,
    },
  ],
};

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
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : MASTER_GAIN;
    }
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
        this.masterGain.gain.value = this.muted ? 0 : MASTER_GAIN;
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

  playChordCue(cue: MusicalCueKind, leadOffsetSec = 0): boolean {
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

    const lead =
      Number.isFinite(leadOffsetSec) && leadOffsetSec > 0 ? leadOffsetSec : 0;
    const notes = MUSICAL_CUES[cue];
    for (const note of notes) {
      engine.playNote(ctx, this.masterGain, {
        ...note,
        startOffsetSec: note.startOffsetSec + lead,
      });
    }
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
