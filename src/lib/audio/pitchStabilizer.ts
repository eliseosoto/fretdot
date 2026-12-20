import type { PitchDetection } from './yin';

export interface PitchStabilizerOptions {
  readonly holdMs?: number;
  readonly maxCents?: number;
  readonly minClarity?: number;
  readonly dropoutGraceMs?: number;
  readonly releaseMs?: number;
}

export interface StabilizerFrame {
  readonly detection: PitchDetection | null;
  readonly candidateMidi: number | null;
  readonly holdProgress: number;
  readonly committed: PitchDetection | null;
  readonly gated: boolean;
}

const DEFAULT_HOLD_MS = 200;
const DEFAULT_MAX_CENTS = 35;
const DEFAULT_MIN_CLARITY = 0.82;
const DEFAULT_DROPOUT_GRACE_MS = 70;
const DEFAULT_RELEASE_MS = 160;

/**
 * Clock-injected hold/stability filter that requires a steady in-tune note
 * before committing, suppresses self-playback echo, and re-arms after silence.
 */
export class PitchStabilizer {
  private readonly holdMs: number;
  private readonly maxCents: number;
  private readonly minClarity: number;
  private readonly dropoutGraceMs: number;
  private readonly releaseMs: number;

  private mutedUntilMs = 0;
  private candidateMidi: number | null = null;
  private holdStartMs = 0;
  private lastSeenMs = -1;
  private holdProgress = 0;
  private lastCommittedMidi: number | null = null;

  constructor(options: PitchStabilizerOptions = {}) {
    this.holdMs = options.holdMs ?? DEFAULT_HOLD_MS;
    this.maxCents = options.maxCents ?? DEFAULT_MAX_CENTS;
    this.minClarity = options.minClarity ?? DEFAULT_MIN_CLARITY;
    this.dropoutGraceMs = options.dropoutGraceMs ?? DEFAULT_DROPOUT_GRACE_MS;
    this.releaseMs = options.releaseMs ?? DEFAULT_RELEASE_MS;
  }

  muteUntil(timestampMs: number): void {
    this.mutedUntilMs = Math.max(this.mutedUntilMs, timestampMs);
    this.reset();
  }

  reset(): void {
    this.candidateMidi = null;
    this.holdStartMs = 0;
    this.lastSeenMs = -1;
    this.holdProgress = 0;
    this.lastCommittedMidi = null;
  }

  update(detection: PitchDetection | null, nowMs: number): StabilizerFrame {
    if (nowMs < this.mutedUntilMs) {
      return {
        detection: null,
        candidateMidi: null,
        holdProgress: 0,
        committed: null,
        gated: true,
      };
    }

    const isStableSample =
      detection !== null &&
      Math.abs(detection.cents) <= this.maxCents &&
      detection.clarity >= this.minClarity;

    if (!isStableSample) {
      if (
        this.candidateMidi !== null &&
        this.lastSeenMs >= 0 &&
        nowMs - this.lastSeenMs < this.dropoutGraceMs
      ) {
        return {
          detection,
          candidateMidi: this.candidateMidi,
          holdProgress: this.holdProgress,
          committed: null,
          gated: false,
        };
      }

      this.candidateMidi = null;
      this.holdProgress = 0;
      if (
        this.lastCommittedMidi !== null &&
        this.lastSeenMs >= 0 &&
        nowMs - this.lastSeenMs >= this.releaseMs
      ) {
        this.lastCommittedMidi = null;
      }

      return {
        detection,
        candidateMidi: null,
        holdProgress: 0,
        committed: null,
        gated: false,
      };
    }

    if (this.candidateMidi === detection.nearestMidi) {
      this.lastSeenMs = nowMs;
      this.holdProgress = Math.max(
        0,
        Math.min(1, (nowMs - this.holdStartMs) / this.holdMs),
      );
      if (
        nowMs - this.holdStartMs >= this.holdMs &&
        this.lastCommittedMidi !== detection.nearestMidi
      ) {
        this.lastCommittedMidi = detection.nearestMidi;
        return {
          detection,
          candidateMidi: this.candidateMidi,
          holdProgress: 1,
          committed: detection,
          gated: false,
        };
      }
      return {
        detection,
        candidateMidi: this.candidateMidi,
        holdProgress: this.holdProgress,
        committed: null,
        gated: false,
      };
    }

    this.candidateMidi = detection.nearestMidi;
    this.holdStartMs = nowMs;
    this.lastSeenMs = nowMs;
    this.holdProgress = 0;
    if (this.lastCommittedMidi !== detection.nearestMidi) {
      this.lastCommittedMidi = null;
    }

    return {
      detection,
      candidateMidi: this.candidateMidi,
      holdProgress: 0,
      committed: null,
      gated: false,
    };
  }
}
