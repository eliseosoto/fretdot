import type { AudioEngine, PlayNoteOptions } from './types';

export const CLEAN_TONE_ID = 'clean-tone';

const DEFAULT_DURATION_SEC = 1.1;
const DEFAULT_GAIN = 0.5;
const ATTACK_SEC = 0.008;
const MIN_EXPONENTIAL_GAIN = 0.0008;

export class CleanToneEngine implements AudioEngine {
  readonly id = CLEAN_TONE_ID;
  readonly label = 'Clean Reference Tone';
  readonly shortLabel = 'Tone';
  readonly description = 'Warm dual-harmonic synthesizer reference tone';

  playNote(
    ctx: BaseAudioContext,
    destination: AudioNode,
    options: PlayNoteOptions,
  ): void {
    const offsetSec =
      typeof options.startOffsetSec === 'number' &&
      Number.isFinite(options.startOffsetSec) &&
      options.startOffsetSec > 0
        ? options.startOffsetSec
        : 0;
    const now = ctx.currentTime + offsetSec;
    const durationSec =
      typeof options.durationSec === 'number' &&
      Number.isFinite(options.durationSec)
        ? Math.max(ATTACK_SEC + 0.02, options.durationSec)
        : DEFAULT_DURATION_SEC;
    const peakGain = Math.max(
      MIN_EXPONENTIAL_GAIN * 2,
      options.gain ?? DEFAULT_GAIN,
    );

    const fundamental = ctx.createOscillator();
    fundamental.type = 'triangle';
    fundamental.frequency.setValueAtTime(options.frequencyHz, now);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(options.frequencyHz * 2, now);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.22, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      Math.min(options.frequencyHz * 4, 4200),
      now,
    );
    filter.Q.setValueAtTime(0.7, now);

    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    // Supported since Chrome 14 / Firefox 25 / Safari 6; flagged in BCD due to partial_implementation notes.
    // eslint-disable-next-line baseline-js/use-baseline
    envelope.gain.linearRampToValueAtTime(peakGain, now + ATTACK_SEC);
    // eslint-disable-next-line baseline-js/use-baseline
    envelope.gain.exponentialRampToValueAtTime(
      MIN_EXPONENTIAL_GAIN,
      now + durationSec,
    );

    fundamental.connect(filter);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(envelope);
    envelope.connect(destination);

    fundamental.onended = () => {
      fundamental.disconnect();
      harmonic.disconnect();
      harmonicGain.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };

    const stopTime = now + durationSec + 0.02;
    fundamental.start(now);
    harmonic.start(now);
    fundamental.stop(stopTime);
    harmonic.stop(stopTime);
  }
}
