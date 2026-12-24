<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { getChapterCopy } from '$lib/i18n';
  import {
    formatPitchClassBoth,
    type NotationSystem,
    type ResolvedNote,
  } from '$lib/music';
  import type {
    ChapterDefinition,
    MicroLessonHighlight,
    SessionFocus,
    SessionOrderPreference,
    SweepDirection,
    SweepPattern,
  } from '$lib/progress';
  import { i18n } from '../state/i18n.svelte';

  interface Props {
    chapter: ChapterDefinition;
    notation: NotationSystem;
    sessionFocus: SessionFocus;
    sessionOrder?: SessionOrderPreference;
    sweepPattern?: SweepPattern;
    sweepDirection?: SweepDirection;
    previewNote: ResolvedNote | null;
    onChangeFocus: (focus: SessionFocus) => void;
    onChangeOrder?: (order: SessionOrderPreference) => void;
    onChangeSweepPattern?: (pattern: SweepPattern) => void;
    onChangeSweepDirection?: (direction: SweepDirection) => void;
    onStart: () => void;
    onBack: () => void;
  }

  let {
    chapter,
    notation,
    sessionFocus,
    sessionOrder = 'auto',
    sweepPattern = 'one-note',
    sweepDirection = 'ascending',
    previewNote,
    onChangeFocus,
    onChangeOrder,
    onChangeSweepPattern,
    onChangeSweepDirection,
    onStart,
    onBack,
  }: Props = $props();

  const focusOnMount: Attachment<HTMLElement> = (el) => {
    el.focus();
  };

  const FOCUS_IDS: readonly SessionFocus[] = ['both', 'find-fret', 'name-note'];
  const ORDER_IDS: readonly SessionOrderPreference[] = [
    'auto',
    'blocked',
    'interleaved',
  ];
  const SWEEP_PATTERN_IDS: readonly SweepPattern[] = [
    'one-note',
    'circle-of-fourths',
    'anti-pattern',
  ];
  const SWEEP_DIRECTION_IDS: readonly SweepDirection[] = [
    'ascending',
    'descending',
    'shuffled',
  ];
  const ROLE_ORDER: readonly MicroLessonHighlight['role'][] = [
    'anchor',
    'octave',
    'target',
  ];

  const copy = $derived(getChapterCopy(i18n.messages, chapter.id));
  const presentRoles = $derived(
    ROLE_ORDER.filter((role) =>
      chapter.microLessonHighlights.some((item) => item.role === role),
    ),
  );
  const showSweepControls = $derived(
    chapter.drillKind === 'one-note-sweep' &&
      sessionFocus !== 'name-note' &&
      Boolean(onChangeSweepPattern && onChangeSweepDirection),
  );
  const showOrderControl = $derived(
    chapter.drillKind !== 'one-note-sweep' &&
      sessionFocus === 'both' &&
      Boolean(onChangeOrder),
  );
</script>

<section
  class="lesson-card"
  aria-label={i18n.messages.learn.lessonSectionLabel}
>
  <div class="lesson-head">
    <span class="order-pill">
      {i18n.messages.learn.chapterOrder(chapter.order)}
    </span>
    <div class="lesson-titles">
      <h2 tabindex="-1" data-focus-target {@attach focusOnMount}>
        {copy.title}
      </h2>
      <p class="subtitle">{copy.subtitle}</p>
    </div>
  </div>

  <p class="takeaway">{copy.takeaway}</p>

  {#if presentRoles.length > 0}
    <ul
      class="role-legend"
      aria-label={i18n.messages.learn.lessonHighlightLegendLabel}
    >
      {#each presentRoles as role (role)}
        <li class="role-item">
          <span class="role-dot" data-role={role} aria-hidden="true"></span>
          <span>{i18n.messages.learn.lessonRoles[role]}</span>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="preview-chip" aria-live="polite">
    {#if previewNote}
      <span class="preview-note">
        {formatPitchClassBoth(previewNote.pitchClass, notation)}
      </span>
      <span class="preview-pos">
        {i18n.messages.readout.positionDetail(
          previewNote.position.stringNumber,
          previewNote.position.fret,
        )}
      </span>
    {:else}
      <span class="preview-hint">
        {i18n.messages.learn.lessonInteractiveHint}
      </span>
    {/if}
  </div>

  <div class="lesson-controls">
    <div
      class="focus-toggle"
      role="group"
      aria-label={i18n.messages.learn.sessionFocusGroupLabel}
    >
      {#each FOCUS_IDS as focusId (focusId)}
        <button
          type="button"
          class="focus-btn"
          aria-pressed={sessionFocus === focusId}
          onclick={() => onChangeFocus(focusId)}
        >
          {i18n.messages.learn.sessionFocusLabels[focusId]}
        </button>
      {/each}
    </div>

    {#if showOrderControl && onChangeOrder}
      <div
        class="focus-toggle"
        role="group"
        aria-label={i18n.messages.learn.sessionOrderGroupLabel}
      >
        {#each ORDER_IDS as orderId (orderId)}
          <button
            type="button"
            class="focus-btn"
            aria-pressed={sessionOrder === orderId}
            onclick={() => onChangeOrder(orderId)}
          >
            {i18n.messages.learn.sessionOrderLabels[orderId]}
          </button>
        {/each}
      </div>
    {/if}

    {#if showSweepControls && onChangeSweepPattern && onChangeSweepDirection}
      <div
        class="focus-toggle"
        role="group"
        aria-label={i18n.messages.learn.sweepPatternGroupLabel}
      >
        {#each SWEEP_PATTERN_IDS as patternId (patternId)}
          <button
            type="button"
            class="focus-btn"
            aria-pressed={sweepPattern === patternId}
            onclick={() => onChangeSweepPattern(patternId)}
          >
            {i18n.messages.learn.sweepPatternLabels[patternId]}
          </button>
        {/each}
      </div>
      <div
        class="focus-toggle"
        role="group"
        aria-label={i18n.messages.learn.sweepDirectionGroupLabel}
      >
        {#each SWEEP_DIRECTION_IDS as directionId (directionId)}
          <button
            type="button"
            class="focus-btn"
            aria-pressed={sweepDirection === directionId}
            onclick={() => onChangeSweepDirection(directionId)}
          >
            {i18n.messages.learn.sweepDirectionLabels[directionId]}
          </button>
        {/each}
      </div>
    {/if}

    <div class="action-row">
      <button type="button" class="back-btn" onclick={onBack}>
        {i18n.messages.learn.backToPath}
      </button>
      <button type="button" class="start-btn" onclick={onStart}>
        {i18n.messages.learn.startSession}
      </button>
    </div>
  </div>
</section>

<style>
  .lesson-card {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding: 0.85rem;
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-subtle);
    box-shadow: var(--shadow-card);
  }

  .lesson-head {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    min-width: 0;
  }

  .order-pill {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    border: 1px solid oklch(from var(--color-accent) l c h / 38%);
    border-radius: var(--radius-sm);
    padding: 0.18rem 0.4rem;
    line-height: 1.2;
    flex-shrink: 0;
  }

  .lesson-titles {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  h2 {
    font-size: 0.98rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--color-text);
  }

  .subtitle {
    font-size: 0.76rem;
    color: var(--color-text-muted);
    line-height: 1.3;
  }

  .takeaway {
    font-size: 0.82rem;
    line-height: 1.48;
    color: var(--color-text);
  }

  .role-legend {
    list-style: none;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.75rem;
    font-size: 0.72rem;
    color: var(--color-text-muted);
  }

  .role-item {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .role-dot {
    width: 0.58rem;
    height: 0.58rem;
    border-radius: 50%;
    flex-shrink: 0;

    &[data-role='anchor'] {
      background: var(--color-accent);
    }

    &[data-role='octave'] {
      background: var(--color-tier-fluent);
    }

    &[data-role='target'] {
      background: var(--color-text);
    }
  }

  .preview-chip {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 2.2rem;
    padding: 0.42rem 0.65rem;
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
  }

  .preview-note {
    font-size: 0.88rem;
    font-weight: 700;
    color: var(--color-accent-strong);
  }

  .preview-pos {
    font-size: 0.74rem;
    color: var(--color-text-muted);
  }

  .preview-hint {
    font-size: 0.74rem;
    color: var(--color-text-subtle);
  }

  .lesson-controls {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .focus-toggle {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.2rem;
    padding: 0.16rem;
    border-radius: var(--radius-pill);
    background: var(--color-bg);
    border: 1px solid var(--color-border-subtle);
  }

  .focus-btn {
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-text-muted);
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1.15;
    min-block-size: 1.75rem;
    padding: 0.36rem 0.5rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      color 140ms ease;

    &[aria-pressed='true'] {
      background: var(--color-accent);
      color: var(--color-accent-ink);
    }

    &:not([aria-pressed='true']):hover {
      color: var(--color-text);
    }
  }

  .action-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .back-btn,
  .start-btn {
    border-radius: var(--radius-sm);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.1;
    padding: 0.52rem 0.85rem;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }

  .back-btn {
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);

    &:hover {
      background: var(--color-surface-elevated);
      color: var(--color-text);
    }
  }

  .start-btn {
    flex: 1;
    border: 1px solid oklch(from var(--color-accent) l c h / 45%);
    background: var(--color-accent);
    color: var(--color-accent-ink);

    &:hover {
      background: var(--color-accent-strong);
    }
  }

  @media (forced-colors: active) {
    .focus-btn[aria-pressed='true'] {
      background: Highlight;
      color: HighlightText;
    }

    .role-dot {
      background: Canvas;
      border: 1.5px solid CanvasText;

      &[data-role='anchor'] {
        border: 2px solid Highlight;
      }

      &[data-role='octave'] {
        border: 2px dotted Highlight;
      }
    }

    .start-btn {
      border: 2px solid Highlight;
      background: ButtonFace;
      color: ButtonText;
    }
  }
</style>
