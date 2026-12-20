<script lang="ts">
  import type { MicErrorCode, MicStatus, PitchDetection } from '$lib/audio';
  import { formatPitchClassBoth, type NotationSystem } from '$lib/music';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    status: MicStatus;
    errorCode: MicErrorCode | null;
    detection: PitchDetection | null;
    holdProgress: number;
    rms: number;
    gated: boolean;
    notation: NotationSystem;
    showUnisonHint: boolean;
    onStop: () => void;
    onRetry: () => void;
  }

  let {
    status,
    errorCode,
    detection,
    holdProgress,
    rms,
    gated,
    notation,
    showUnisonHint,
    onStop,
    onRetry,
  }: Props = $props();

  const noteLabel = $derived(
    detection ? formatPitchClassBoth(detection.pitchClass, notation) : null,
  );

  const centsTone = $derived.by<'in-tune' | 'close' | 'off'>(() => {
    if (!detection) {
      return 'off';
    }
    const abs = Math.abs(detection.cents);
    if (abs <= 12) {
      return 'in-tune';
    }
    return abs <= 35 ? 'close' : 'off';
  });

  const centsText = $derived.by<string | null>(() => {
    if (!detection) {
      return null;
    }
    if (Math.abs(detection.cents) <= 5) {
      return i18n.messages.mic.inTune;
    }
    return detection.cents < 0
      ? i18n.messages.mic.centsFlat(detection.cents)
      : i18n.messages.mic.centsSharp(detection.cents);
  });

  const markerPercent = $derived.by<number>(() => {
    if (!detection) {
      return 50;
    }
    const clamped = Math.max(-50, Math.min(50, detection.cents));
    return 50 + clamped;
  });

  const levelScale = $derived(Math.max(0.08, Math.min(1, rms * 10)));

  const errorMessage = $derived(
    i18n.messages.mic.errors[errorCode ?? 'failed'],
  );
</script>

{#if status === 'error'}
  <div class="mic-card mic-error" role="alert">
    <p class="error-text">{errorMessage}</p>
    <div class="mic-actions">
      <button type="button" class="action-btn retry-btn" onclick={onRetry}>
        {i18n.messages.mic.retry}
      </button>
      <button type="button" class="action-btn" onclick={onStop}>
        {i18n.messages.mic.stop}
      </button>
    </div>
  </div>
{:else}
  <section class="mic-card" aria-label={i18n.messages.mic.regionLabel}>
    <div class="mic-top">
      <div class="mic-reading" aria-live="polite" aria-atomic="true">
        <span
          class="live-dot"
          data-active={status === 'listening' && !gated}
          style:transform={status === 'listening' && !gated
            ? `scale(${0.92 + levelScale * 0.25})`
            : undefined}
          aria-hidden="true"
        ></span>

        {#if status === 'starting'}
          <span class="idle-text">{i18n.messages.mic.starting}</span>
        {:else if gated}
          <span class="idle-text">{i18n.messages.mic.pausedForAudio}</span>
        {:else if detection && noteLabel}
          <span class="note-pill">{noteLabel}</span>
          <span class="octave-pill">
            {i18n.messages.mic.octaveLabel(detection.octave)}
          </span>
          {#if centsText}
            <span class="cents-pill" data-tone={centsTone}>{centsText}</span>
          {/if}
        {:else}
          <span class="idle-text">{i18n.messages.mic.listeningEmpty}</span>
        {/if}
      </div>

      <button type="button" class="action-btn" onclick={onStop}>
        {i18n.messages.mic.stop}
      </button>
    </div>

    {#if status === 'listening'}
      <div class="meter-track" aria-hidden="true">
        <span class="center-tick"></span>
        {#if detection && !gated}
          <span
            class="meter-dot"
            data-tone={centsTone}
            style:left={`${markerPercent}%`}
          ></span>
        {/if}
      </div>

      {#if showUnisonHint || holdProgress > 0}
        <div class="mic-footer">
          {#if holdProgress > 0}
            <div class="hold-track" aria-hidden="true">
              <span
                class="hold-fill"
                style:transform={`scaleX(${Math.max(0, Math.min(1, holdProgress))})`}
              ></span>
            </div>
          {/if}
          {#if showUnisonHint}
            <p class="unison-hint">{i18n.messages.mic.unisonHint}</p>
          {/if}
        </div>
      {/if}
    {/if}
  </section>
{/if}

<style>
  .mic-card {
    padding: 0.48rem var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .mic-error {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    background: var(--color-danger-soft);
    border-color: oklch(from var(--color-danger) l c h / 45%);
  }

  .error-text {
    min-width: 0;
    font-size: 0.76rem;
    line-height: 1.3;
    font-weight: 500;
    color: var(--color-danger-strong);
  }

  .mic-actions {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-shrink: 0;
  }

  .mic-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    min-height: 1.65rem;
  }

  .mic-reading {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: nowrap;
    overflow: hidden;
  }

  .live-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--color-text-subtle);
    opacity: 0.75;

    &[data-active='true'] {
      background: var(--color-success);
      box-shadow: 0 0 0 4px oklch(from var(--color-success) l c h / 22%);
      animation: mic-pulse 1.6s ease-in-out infinite;
    }
  }

  @keyframes mic-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.55;
    }
  }

  .idle-text {
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .note-pill {
    font-size: 0.92rem;
    font-weight: 700;
    line-height: 1.1;
    color: var(--color-accent-strong);
    white-space: nowrap;
  }

  .octave-pill,
  .cents-pill {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.2;
    padding: 0.1rem 0.4rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface-elevated);
    color: var(--color-text-muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .cents-pill {
    &[data-tone='in-tune'] {
      background: var(--color-success-soft);
      border-color: oklch(from var(--color-success) l c h / 45%);
      color: var(--color-success);
    }

    &[data-tone='close'] {
      background: var(--color-accent-soft);
      border-color: oklch(from var(--color-accent) l c h / 42%);
      color: var(--color-accent-strong);
    }
  }

  .meter-track {
    position: relative;
    height: 0.42rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface-elevated);
    border: 1px solid var(--color-border-subtle);
  }

  .center-tick {
    position: absolute;
    left: 50%;
    top: -1px;
    bottom: -1px;
    width: 2px;
    transform: translateX(-50%);
    background: oklch(from var(--color-text-muted) l c h / 65%);
    border-radius: var(--radius-pill);
  }

  .meter-dot {
    position: absolute;
    top: 50%;
    width: 0.62rem;
    height: 0.62rem;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    background: var(--color-text-muted);
    box-shadow: 0 1px 4px oklch(0% 0 0 / 55%);
    transition:
      left 80ms linear,
      background-color 120ms ease;

    &[data-tone='in-tune'] {
      background: var(--color-success);
    }

    &[data-tone='close'] {
      background: var(--color-accent);
    }
  }

  .mic-footer {
    display: flex;
    flex-direction: column;
    gap: 0.24rem;
  }

  .hold-track {
    height: 2px;
    border-radius: var(--radius-pill);
    background: var(--color-surface-elevated);
    overflow: hidden;
  }

  .hold-fill {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--color-success);
    transform-origin: left center;
    transition: transform 80ms linear;
  }

  .unison-hint {
    font-size: 0.68rem;
    line-height: 1.25;
    color: var(--color-text-subtle);
  }

  .action-btn {
    padding: 0.28rem 0.54rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
    flex-shrink: 0;

    &:hover {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }
  }

  .retry-btn {
    color: var(--color-danger-strong);
    border-color: oklch(from var(--color-danger) l c h / 45%);
  }

  @media (prefers-reduced-motion: reduce) {
    .live-dot[data-active='true'] {
      animation: none;
    }

    .meter-dot,
    .hold-fill {
      transition: none;
    }
  }
</style>
