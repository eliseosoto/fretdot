export interface PlayNoteOptions {
  readonly frequencyHz: number;
  readonly durationSec?: number;
  readonly gain?: number;
  readonly brightness?: number;
  readonly startOffsetSec?: number;
}

export interface AudioEngineInfo {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface AudioEngine extends AudioEngineInfo {
  playNote(
    ctx: BaseAudioContext,
    destination: AudioNode,
    options: PlayNoteOptions,
  ): void;
  dispose?(): void;
}
