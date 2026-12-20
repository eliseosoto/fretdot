import pitchWorkletUrl from './pitchWorklet?worker&url';
import type {
  PitchWorkletConfigMessage,
  PitchWorkletResultMessage,
} from './pitchWorklet';
import {
  YIN_WINDOW_SIZE,
  computeRms,
  detectPitchYin,
  sensitivityToRmsThreshold,
  type PitchDetection,
} from './yin';

export type MicErrorCode =
  'unsupported' | 'permission-denied' | 'no-device' | 'in-use' | 'failed';

export type MicStatus = 'idle' | 'starting' | 'listening' | 'error';

export interface MicFrame {
  readonly rms: number;
  readonly detection: PitchDetection | null;
  readonly nowMs: number;
}

export interface MicPitchInputOptions {
  readonly sensitivity?: number;
  readonly onFrame: (frame: MicFrame) => void;
  readonly onStatusChange: (
    status: MicStatus,
    errorCode: MicErrorCode | null,
  ) => void;
  readonly workletUrl?: string | null;
  readonly createContext?: () => AudioContext | null;
  readonly getUserMedia?: (
    constraints: MediaStreamConstraints,
  ) => Promise<MediaStream>;
}

const CAPTURE_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 1,
  },
};

export function classifyMicError(error: unknown): MicErrorCode {
  const name =
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
      ? error.name
      : '';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'permission-denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'no-device';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    default:
      return 'failed';
  }
}

function defaultCreateContext(): AudioContext | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    return null;
  }
  return new AudioContext();
}

function getDefaultUserMedia():
  ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | null {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return null;
  }
  return (constraints) => navigator.mediaDevices.getUserMedia(constraints);
}

function isWorkletResultMessage(
  data: unknown,
): data is PitchWorkletResultMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    data.type === 'pitch' &&
    'rms' in data &&
    typeof data.rms === 'number' &&
    'detection' in data
  );
}

/**
 * Coordinates raw guitar microphone capture via AudioWorklet + MessagePort
 * (no SharedArrayBuffer required) with an automatic AnalyserNode fallback.
 */
export class MicPitchInput {
  private readonly onFrame: (frame: MicFrame) => void;
  private readonly onStatusChange: (
    status: MicStatus,
    errorCode: MicErrorCode | null,
  ) => void;
  private readonly workletUrl: string | null;
  private readonly createContext: () => AudioContext | null;
  private readonly customGetUserMedia:
    ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | undefined;

  private rmsThreshold: number;
  private status: MicStatus = 'idle';
  private startGeneration = 0;

  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private rafId: number | null = null;

  private readonly fallbackBuffer = new Float32Array(YIN_WINDOW_SIZE);
  private readonly fallbackScratch = new Float32Array(
    Math.floor(YIN_WINDOW_SIZE / 2) + 1,
  );

  private readonly handleTrackEnded = (): void => {
    this.stop();
  };

  constructor(options: MicPitchInputOptions) {
    this.onFrame = options.onFrame;
    this.onStatusChange = options.onStatusChange;
    this.rmsThreshold = sensitivityToRmsThreshold(options.sensitivity ?? 0.55);
    this.workletUrl =
      options.workletUrl === undefined ? pitchWorkletUrl : options.workletUrl;
    this.createContext = options.createContext ?? defaultCreateContext;
    this.customGetUserMedia = options.getUserMedia;
  }

  getStatus(): MicStatus {
    return this.status;
  }

  setSensitivity(sensitivity: number): void {
    this.rmsThreshold = sensitivityToRmsThreshold(sensitivity);
    if (this.workletNode) {
      const msg: PitchWorkletConfigMessage = {
        type: 'config',
        rmsThreshold: this.rmsThreshold,
      };
      this.workletNode.port.postMessage(msg);
    }
  }

  async start(): Promise<boolean> {
    if (this.status === 'starting' || this.status === 'listening') {
      return this.status === 'listening';
    }

    const requestMedia = this.customGetUserMedia ?? getDefaultUserMedia();
    if (!requestMedia) {
      this.setStatus('error', 'unsupported');
      return false;
    }

    const generation = ++this.startGeneration;
    this.setStatus('starting', null);

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await requestMedia(CAPTURE_CONSTRAINTS);
      if (generation !== this.startGeneration) {
        this.stopTracks(acquiredStream);
        return false;
      }

      const ctx = this.createContext();
      if (!ctx) {
        this.stopTracks(acquiredStream);
        this.setStatus('error', 'unsupported');
        return false;
      }

      this.stream = acquiredStream;
      this.context = ctx;
      for (const track of acquiredStream.getAudioTracks()) {
        track.addEventListener('ended', this.handleTrackEnded);
      }

      if (ctx.state !== 'running') {
        await ctx.resume().catch(() => {});
      }
      if (generation !== this.startGeneration) {
        this.teardownResources();
        return false;
      }

      const source = ctx.createMediaStreamSource(acquiredStream);
      this.sourceNode = source;

      const attachedWorklet = await this.tryAttachWorklet(
        ctx,
        source,
        generation,
      );
      if (generation !== this.startGeneration) {
        this.teardownResources();
        return false;
      }

      if (!attachedWorklet) {
        this.attachAnalyserFallback(ctx, source);
      }

      this.setStatus('listening', null);
      return true;
    } catch (error) {
      if (acquiredStream && this.stream !== acquiredStream) {
        this.stopTracks(acquiredStream);
      }
      this.teardownResources();
      if (generation === this.startGeneration) {
        this.setStatus('error', classifyMicError(error));
      }
      return false;
    }
  }

  stop(): void {
    this.startGeneration += 1;
    this.teardownResources();
    if (this.status !== 'idle') {
      this.setStatus('idle', null);
    }
  }

  dispose(): void {
    this.stop();
  }

  private async tryAttachWorklet(
    ctx: AudioContext,
    source: MediaStreamAudioSourceNode,
    generation: number,
  ): Promise<boolean> {
    if (
      !this.workletUrl ||
      !ctx.audioWorklet ||
      typeof ctx.audioWorklet.addModule !== 'function' ||
      typeof AudioWorkletNode === 'undefined'
    ) {
      return false;
    }

    let node: AudioWorkletNode | null = null;
    let silentGain: GainNode | null = null;
    try {
      await ctx.audioWorklet.addModule(this.workletUrl);
      if (generation !== this.startGeneration) {
        return false;
      }

      node = new AudioWorkletNode(ctx, 'fretdot-pitch-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      node.port.onmessage = (event: MessageEvent<unknown>) => {
        if (!isWorkletResultMessage(event.data)) {
          return;
        }
        this.onFrame({
          rms: event.data.rms,
          detection: event.data.detection,
          nowMs: performance.now(),
        });
      };

      const config: PitchWorkletConfigMessage = {
        type: 'config',
        rmsThreshold: this.rmsThreshold,
      };
      node.port.postMessage(config);

      source.connect(node);
      node.connect(silentGain);
      silentGain.connect(ctx.destination);

      this.workletNode = node;
      this.silentGainNode = silentGain;
      return true;
    } catch {
      if (node) {
        node.port.onmessage = null;
        node.disconnect();
      }
      silentGain?.disconnect();
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect errors during fallback setup.
      }
      return false;
    }
  }

  private attachAnalyserFallback(
    ctx: AudioContext,
    source: MediaStreamAudioSourceNode,
  ): void {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = YIN_WINDOW_SIZE;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);
    this.analyserNode = analyser;

    const tick = (): void => {
      if (!this.analyserNode || !this.context) {
        return;
      }
      this.analyserNode.getFloatTimeDomainData(this.fallbackBuffer);
      const rms = computeRms(this.fallbackBuffer);
      const detection = detectPitchYin(
        this.fallbackBuffer,
        this.context.sampleRate,
        {
          rmsThreshold: this.rmsThreshold,
          scratch: this.fallbackScratch,
        },
      );
      this.onFrame({
        rms,
        detection,
        nowMs: performance.now(),
      });
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopTracks(stream: MediaStream): void {
    for (const track of stream.getAudioTracks()) {
      track.removeEventListener('ended', this.handleTrackEnded);
      track.stop();
    }
  }

  private teardownResources(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    this.silentGainNode?.disconnect();
    this.silentGainNode = null;
    this.analyserNode?.disconnect();
    this.analyserNode = null;
    this.sourceNode?.disconnect();
    this.sourceNode = null;

    if (this.stream) {
      this.stopTracks(this.stream);
      this.stream = null;
    }

    const ctx = this.context;
    this.context = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  }

  private setStatus(status: MicStatus, errorCode: MicErrorCode | null): void {
    this.status = status;
    this.onStatusChange(status, errorCode);
  }
}
