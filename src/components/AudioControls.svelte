<script lang="ts">
  import type { AudioEngineInfo } from '$lib/audio';
  import { getAudioEngineCopy } from '$lib/i18n';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    engines: readonly AudioEngineInfo[];
    activeEngineId: string;
    muted: boolean;
    onSelectEngine: (id: string) => void;
    onToggleMute: () => void;
  }

  let { engines, activeEngineId, muted, onSelectEngine, onToggleMute }: Props =
    $props();

  function engineCopy(engine: AudioEngineInfo) {
    return getAudioEngineCopy(i18n.messages, engine);
  }
</script>

<div class="audio-controls">
  <div
    class="segmented"
    role="group"
    aria-label={i18n.messages.audio.groupLabel}
  >
    {#each engines as engine (engine.id)}
      <button
        type="button"
        class="seg-btn"
        aria-pressed={engine.id === activeEngineId}
        title={engineCopy(engine).description}
        onclick={() => onSelectEngine(engine.id)}
      >
        {engineCopy(engine).shortLabel}
      </button>
    {/each}
  </div>

  <button
    type="button"
    class="mute-btn"
    aria-pressed={muted}
    aria-label={muted
      ? i18n.messages.audio.unmuteSound
      : i18n.messages.audio.muteSound}
    onclick={onToggleMute}
  >
    {#if muted}
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <line x1="23" y1="9" x2="17" y2="15" />
        <line x1="17" y1="9" x2="23" y2="15" />
      </svg>
      <span class="mute-label">{i18n.messages.audio.muted}</span>
    {:else}
      <svg
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      <span class="mute-label">{i18n.messages.audio.sound}</span>
    {/if}
  </button>
</div>

<style>
  .audio-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
  }

  .segmented {
    display: inline-flex;
    padding: 0.16rem;
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
  }

  .seg-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.38rem 0.48rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-surface-elevated);
      color: var(--color-accent-strong);
      box-shadow: 0 1px 2px oklch(0% 0 0 / 35%);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
    }
  }

  .mute-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-width: 1.95rem;
    min-height: 1.95rem;
    padding: 0.34rem 0.5rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-border-subtle);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-size: 0.76rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease,
      border-color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-danger-soft);
      border-color: oklch(from var(--color-danger) l c h / 35%);
      color: var(--color-danger-strong);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
      border-color: var(--color-border);
    }
  }

  .mute-label {
    display: none;
  }

  @media (max-width: 22.999rem) {
    .audio-controls {
      flex: 1 0 auto;
    }
  }

  @media (min-width: 52rem) {
    .seg-btn {
      padding: 0.38rem 0.62rem;
    }

    .mute-btn {
      padding: 0.36rem 0.68rem;
    }

    .mute-label {
      display: inline;
    }
  }

  @media (forced-colors: active) {
    .seg-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
      outline: 1px solid Highlight;
    }

    .mute-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
  }
</style>
