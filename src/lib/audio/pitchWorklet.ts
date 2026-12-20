import {
  YIN_HOP_SIZE,
  YIN_WINDOW_SIZE,
  computeRms,
  detectPitchYin,
  sensitivityToRmsThreshold,
  type PitchDetection,
} from './yin';

declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>,
  ): boolean;
}

declare function registerProcessor(
  name: string,
  processorCtor: new () => AudioWorkletProcessor,
): void;

declare const sampleRate: number;

export interface PitchWorkletConfigMessage {
  readonly type: 'config';
  readonly rmsThreshold: number;
}

export interface PitchWorkletResultMessage {
  readonly type: 'pitch';
  readonly rms: number;
  readonly detection: PitchDetection | null;
}

class FretdotPitchProcessor extends AudioWorkletProcessor {
  private readonly ringBuffer = new Float32Array(YIN_WINDOW_SIZE);
  private readonly analysisBuffer = new Float32Array(YIN_WINDOW_SIZE);
  private readonly scratch = new Float32Array(
    Math.floor(YIN_WINDOW_SIZE / 2) + 1,
  );
  private ringWriteIndex = 0;
  private filledSamples = 0;
  private hopCounter = 0;
  private rmsThreshold = sensitivityToRmsThreshold(0.55);

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (
        typeof data === 'object' &&
        data !== null &&
        'type' in data &&
        data.type === 'config' &&
        'rmsThreshold' in data &&
        typeof data.rmsThreshold === 'number' &&
        Number.isFinite(data.rmsThreshold)
      ) {
        this.rmsThreshold = Math.max(0, data.rmsThreshold);
      }
    };
  }

  override process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    for (let i = 0; i < channel.length; i += 1) {
      this.ringBuffer[this.ringWriteIndex] = channel[i] ?? 0;
      this.ringWriteIndex = (this.ringWriteIndex + 1) % YIN_WINDOW_SIZE;
      if (this.filledSamples < YIN_WINDOW_SIZE) {
        this.filledSamples += 1;
      }
      this.hopCounter += 1;

      if (
        this.filledSamples === YIN_WINDOW_SIZE &&
        this.hopCounter >= YIN_HOP_SIZE
      ) {
        this.hopCounter = 0;
        for (let j = 0; j < YIN_WINDOW_SIZE; j += 1) {
          this.analysisBuffer[j] =
            this.ringBuffer[(this.ringWriteIndex + j) % YIN_WINDOW_SIZE] ?? 0;
        }
        const rms = computeRms(this.analysisBuffer);
        const detection = detectPitchYin(this.analysisBuffer, sampleRate, {
          rmsThreshold: this.rmsThreshold,
          scratch: this.scratch,
        });
        const message: PitchWorkletResultMessage = {
          type: 'pitch',
          rms,
          detection,
        };
        this.port.postMessage(message);
      }
    }

    return true;
  }
}

registerProcessor('fretdot-pitch-processor', FretdotPitchProcessor);
