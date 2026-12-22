import {
  MAX_FRET,
  STANDARD_TUNING,
  getNoteAt,
  getPositionsForPitchClass,
  positionKey,
  type AccidentalPreference,
  type FretPosition,
  type PitchClass,
  type ResolvedNote,
} from '$lib/music';
import {
  resolveAccidentalForPrompt,
  type AccidentalFilter,
  type ActiveDrillMode,
  type AttemptEvent,
  type AttemptInputSource,
  type DrillPrompt,
} from '$lib/practice';
import {
  DEFAULT_CURRICULUM_TRACK,
  getTrackProgress,
  getUnlockedReviewPositions,
  syncStickyUnlocks,
} from './curriculum';
import {
  DISTRACTION_CUTOFF_MS,
  EWMA_MAX_RESPONSE_MS,
  NAME_NOTE_LATENCY_OFFSET_MS,
  getSpeedBudget,
  normalizeResponseMs,
} from './fsrs';
import {
  MASTERY_TIER_RANK,
  computeMedian,
  getCardFromState,
  getCardMasteryTier,
  getCellMastery,
  getLaggingDirection,
  getWeakPositions,
  isCardDue,
} from './mastery';
import {
  markChapterTestedOut,
  recordCompletedSession,
  recordProgressAttempt,
} from './state';
import {
  progressItemKey,
  type AccidentalExposure,
  type ChapterDefinition,
  type CompletedSessionResult,
  type CurriculumTrack,
  type GuidedSessionBlock,
  type GuidedSessionState,
  type MissedQueueEntry,
  type ProgressItemKey,
  type ProgressState,
  type SessionAttemptRecord,
  type SessionFocus,
  type SessionKind,
  type SessionLevelUp,
  type SessionSummary,
  type SweepQueueEntry,
} from './types';

export const DEFAULT_REVIEW_RATIO = 0.18;
export const TEST_OUT_PASS_ACCURACY = 0.8;
const DEFAULT_WEAK_SPOT_SESSION_LENGTH = 12;
const NATURAL_PITCH_CLASSES: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11];

export interface AdaptivePromptOption {
  readonly note: ResolvedNote;
  readonly key: string;
}

export interface SelectAdaptivePromptOptions {
  readonly mode: ActiveDrillMode;
  readonly candidatePositions: readonly FretPosition[];
  readonly reviewPositions?: readonly FretPosition[];
  readonly accidentalFilter: AccidentalFilter;
  readonly progress: ProgressState;
  readonly nowMs?: number;
  readonly previousKey?: string | null;
  readonly excludeKeys?: readonly string[];
  readonly missedQueue?: readonly MissedQueueEntry[];
  readonly lapsedCardKeys?: readonly ProgressItemKey[];
  readonly reviewRatio?: number;
  readonly id?: number;
  readonly random?: () => number;
}

export interface SelectAdaptivePromptResult {
  readonly prompt: DrillPrompt;
  readonly missedQueue: MissedQueueEntry[];
  readonly fromReview: boolean;
  readonly fromMissedQueue: boolean;
}

export interface OneNoteSweepOptions {
  readonly progress: ProgressState;
  readonly count: number;
  readonly nowMs?: number;
  readonly candidatePositions?: readonly FretPosition[];
  readonly random?: () => number;
}

export interface CreateGuidedSessionOptions {
  readonly kind: SessionKind;
  readonly chapter?: ChapterDefinition;
  readonly focus?: SessionFocus;
  readonly progress: ProgressState;
  readonly nowMs?: number;
  readonly random?: () => number;
  readonly track?: CurriculumTrack;
  readonly reviewRatio?: number;
}

function promptKeyFor(mode: ActiveDrillMode, note: ResolvedNote): string {
  if (mode === 'find-fret') {
    return `find:${note.position.stringNumber}:${note.pitchClass}`;
  }
  return `name:${positionKey(note.position)}`;
}

function dedupeCandidates(
  mode: ActiveDrillMode,
  positions: readonly FretPosition[],
): AdaptivePromptOption[] {
  const sorted = [...positions].sort((a, b) => {
    if (a.stringNumber !== b.stringNumber) {
      return b.stringNumber - a.stringNumber;
    }
    return a.fret - b.fret;
  });

  const byKey = new Map<string, AdaptivePromptOption>();
  for (const position of sorted) {
    const note = getNoteAt(position.stringNumber, position.fret);
    const key = promptKeyFor(mode, note);
    if (!byKey.has(key)) {
      byKey.set(key, { note, key });
    }
  }
  return Array.from(byKey.values());
}

function cardSelectionWeight(
  progress: ProgressState,
  mode: ActiveDrillMode,
  position: FretPosition,
  nowMs: number,
  lapsedCardKeys: readonly ProgressItemKey[] = [],
): number {
  if (lapsedCardKeys.includes(progressItemKey(mode, position))) {
    return 1.0;
  }
  const card = getCardFromState(progress, mode, position);
  const oppositeMode: ActiveDrillMode =
    mode === 'find-fret' ? 'name-note' : 'find-fret';
  const oppositeRank =
    MASTERY_TIER_RANK[
      getCardMasteryTier(getCardFromState(progress, oppositeMode, position))
    ];
  if (!card || card.reps === 0) {
    return oppositeRank >= MASTERY_TIER_RANK.familiar ? 5.2 : 3.5;
  }
  if (card.recentOutcomes.at(-1) === false) {
    return 6.0;
  }
  const tier = getCardMasteryTier(card);
  if (tier === 'learning') {
    return oppositeRank >= MASTERY_TIER_RANK.fluent ? 5.4 : 5.0;
  }
  if (isCardDue(card, nowMs)) {
    return 4.5;
  }
  if (tier === 'familiar') {
    return 3.0;
  }
  if (tier === 'fluent') {
    return 1.5;
  }
  return 0.6;
}

function pickWeighted(
  options: readonly AdaptivePromptOption[],
  weights: readonly number[],
  random: () => number,
): AdaptivePromptOption {
  const first = options[0];
  if (!first) {
    throw new RangeError('pickWeighted received no options.');
  }
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (total <= 0) {
    const idx = Math.min(
      options.length - 1,
      Math.max(0, Math.floor(random() * options.length)),
    );
    return options[idx] ?? first;
  }
  let target = random() * total;
  for (let i = 0; i < options.length; i += 1) {
    target -= Math.max(0, weights[i] ?? 0);
    if (target < 0) {
      return options[i] ?? first;
    }
  }
  return options[options.length - 1] ?? first;
}

function buildPrompt(
  mode: ActiveDrillMode,
  option: AdaptivePromptOption,
  accidentalFilter: AccidentalFilter,
  id: number,
  random: () => number,
  options: {
    readonly accidentalOverride?: AccidentalPreference;
    readonly exposure?: AccidentalExposure;
  } = {},
): DrillPrompt {
  const accidental =
    options.accidentalOverride !== undefined
      ? options.accidentalOverride
      : resolveAccidentalForPrompt(
          option.note.pitchClass,
          accidentalFilter,
          random,
          mode === 'find-fret' ? options.exposure : undefined,
        );
  const base = {
    id,
    key: option.key,
    position: option.note.position,
    note: option.note,
    accidental,
  };
  return mode === 'find-fret'
    ? { ...base, mode: 'find-fret' }
    : { ...base, mode: 'name-note' };
}

export function selectAdaptivePrompt(
  options: SelectAdaptivePromptOptions,
): SelectAdaptivePromptResult {
  const {
    mode,
    candidatePositions,
    reviewPositions = [],
    accidentalFilter,
    progress,
    nowMs = Date.now(),
    previousKey = null,
    excludeKeys = [],
    lapsedCardKeys = [],
    reviewRatio = DEFAULT_REVIEW_RATIO,
    id = 1,
    random = Math.random,
  } = options;

  const baseCandidates = dedupeCandidates(mode, candidatePositions);
  if (baseCandidates.length === 0) {
    throw new RangeError('selectAdaptivePrompt received no candidates.');
  }

  const nextQueue = (options.missedQueue ?? []).map((entry) => ({ ...entry }));
  const waitingKeys = new Set(
    nextQueue.filter((entry) => entry.mode === mode).map((entry) => entry.key),
  );
  const reviewCandidates = dedupeCandidates(mode, reviewPositions).filter(
    (item) => item.key !== previousKey,
  );
  const reviewWithoutWaiting =
    waitingKeys.size > 0
      ? reviewCandidates.filter((item) => !waitingKeys.has(item.key))
      : reviewCandidates;
  const reviewPool =
    reviewWithoutWaiting.length > 0 ? reviewWithoutWaiting : reviewCandidates;

  let readyIdx = nextQueue.findIndex(
    (entry) =>
      entry.mode === mode && entry.countdown <= 0 && entry.key !== previousKey,
  );
  if (
    readyIdx < 0 &&
    baseCandidates.every((item) => item.key === previousKey) &&
    reviewPool.length === 0
  ) {
    readyIdx = nextQueue.findIndex(
      (entry) => entry.mode === mode && entry.countdown <= 0,
    );
  }
  if (readyIdx >= 0) {
    const [ready] = nextQueue.splice(readyIdx, 1);
    if (ready) {
      const note = getNoteAt(ready.position.stringNumber, ready.position.fret);
      return {
        prompt: buildPrompt(
          mode,
          { note, key: ready.key },
          accidentalFilter,
          id,
          random,
          { accidentalOverride: ready.accidental },
        ),
        missedQueue: nextQueue,
        fromReview: false,
        fromMissedQueue: true,
      };
    }
  }

  const useReview =
    reviewPool.length > 0 && reviewRatio > 0 && random() < reviewRatio;
  if (useReview) {
    const reviewWeights = reviewPool.map((item) =>
      cardSelectionWeight(
        progress,
        mode,
        item.note.position,
        nowMs,
        lapsedCardKeys,
      ),
    );
    const chosen = pickWeighted(reviewPool, reviewWeights, random);
    return {
      prompt: buildPrompt(mode, chosen, accidentalFilter, id, random, {
        exposure: getCardFromState(progress, 'find-fret', chosen.note.position)
          ?.accidentalExposure,
      }),
      missedQueue: nextQueue,
      fromReview: true,
      fromMissedQueue: false,
    };
  }

  const excluded = new Set(excludeKeys);
  const withoutExcluded =
    excluded.size > 0
      ? baseCandidates.filter((item) => !excluded.has(item.key))
      : baseCandidates;
  const freshPool =
    withoutExcluded.length > 0 ? withoutExcluded : baseCandidates;

  const withoutWaiting =
    waitingKeys.size > 0
      ? freshPool.filter((item) => !waitingKeys.has(item.key))
      : freshPool;
  const waitingPool = withoutWaiting.length > 0 ? withoutWaiting : freshPool;

  const withoutPrev =
    previousKey === null
      ? waitingPool
      : waitingPool.filter((item) => item.key !== previousKey);
  const pool = withoutPrev.length > 0 ? withoutPrev : waitingPool;

  const weights = pool.map((item) =>
    cardSelectionWeight(
      progress,
      mode,
      item.note.position,
      nowMs,
      lapsedCardKeys,
    ),
  );
  const chosen = pickWeighted(pool, weights, random);

  return {
    prompt: buildPrompt(mode, chosen, accidentalFilter, id, random, {
      exposure: getCardFromState(progress, 'find-fret', chosen.note.position)
        ?.accidentalExposure,
    }),
    missedQueue: nextQueue,
    fromReview: false,
    fromMissedQueue: false,
  };
}

export function createOneNoteSweepPrompts(
  options: OneNoteSweepOptions,
): SweepQueueEntry[] {
  const {
    progress,
    count,
    nowMs = Date.now(),
    candidatePositions,
    random = Math.random,
  } = options;
  if (count <= 0) {
    return [];
  }

  const allowedSet = candidatePositions
    ? new Set(candidatePositions.map((pos) => positionKey(pos)))
    : null;

  const scoredPitchClasses = NATURAL_PITCH_CLASSES.map((pc) => {
    const positions = getPositionsForPitchClass(pc, {
      minFret: 0,
      maxFret: 11,
    }).filter((pos) => !allowedSet || allowedSet.has(positionKey(pos)));
    let totalWeight = 0;
    for (const pos of positions) {
      totalWeight += cardSelectionWeight(progress, 'find-fret', pos, nowMs);
    }
    const tieBreaker = random() * 0.01;
    return { pc, score: totalWeight + tieBreaker };
  });
  scoredPitchClasses.sort((a, b) => b.score - a.score);

  const queue: SweepQueueEntry[] = [];
  let pcIndex = 0;

  while (queue.length < count) {
    const current = scoredPitchClasses[pcIndex % scoredPitchClasses.length];
    if (!current) {
      break;
    }
    pcIndex += 1;

    for (const spec of STANDARD_TUNING) {
      if (queue.length >= count) {
        break;
      }
      const matches = getPositionsForPitchClass(current.pc, {
        strings: [spec.stringNumber],
        minFret: 0,
        maxFret: 12,
      });
      const firstMatch = matches.find(
        (pos) => !allowedSet || allowedSet.has(positionKey(pos)),
      );
      if (firstMatch) {
        const note = getNoteAt(firstMatch.stringNumber, firstMatch.fret);
        queue.push({
          key: promptKeyFor('find-fret', note),
          pitchClass: current.pc,
          position: firstMatch,
        });
      }
    }

    if (pcIndex > scoredPitchClasses.length * 4 && queue.length === 0) {
      break;
    }
  }

  return queue;
}

function buildBlocks(
  focus: SessionFocus,
  totalLength: number,
): GuidedSessionBlock[] {
  if (focus === 'find-fret' || focus === 'name-note') {
    return [{ mode: focus, targetCount: totalLength, completedCount: 0 }];
  }
  const findCount = Math.ceil(totalLength / 2);
  const nameCount = Math.floor(totalLength / 2);
  const blocks: GuidedSessionBlock[] = [];
  if (findCount > 0) {
    blocks.push({
      mode: 'find-fret',
      targetCount: findCount,
      completedCount: 0,
    });
  }
  if (nameCount > 0) {
    blocks.push({
      mode: 'name-note',
      targetCount: nameCount,
      completedCount: 0,
    });
  }
  return blocks;
}

function resolveWeakSpotPositions(
  progress: ProgressState,
  nowMs: number,
  track: CurriculumTrack,
): {
  readonly positions: FretPosition[];
  readonly weakPositions: FretPosition[];
} {
  const weak = getWeakPositions(progress, { nowMs, limit: 12 }).map(
    (cell) => cell.position,
  );
  if (weak.length >= 4) {
    return { positions: weak, weakPositions: weak };
  }

  const seen = new Set(weak.map((pos) => positionKey(pos)));
  const combined = [...weak];
  const summaries = getTrackProgress(progress, nowMs, track);
  for (const summary of summaries) {
    if (!summary.unlocked) {
      continue;
    }
    for (const position of summary.chapter.positions) {
      const key = positionKey(position);
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(position);
      }
    }
  }
  return { positions: combined, weakPositions: weak };
}

export function createGuidedSession(
  options: CreateGuidedSessionOptions,
): GuidedSessionState {
  const {
    kind,
    chapter,
    focus = 'both',
    progress,
    nowMs = Date.now(),
    random = Math.random,
    track = DEFAULT_CURRICULUM_TRACK,
  } = options;

  let candidatePositions: readonly FretPosition[];
  let weakPositionsForTilt: readonly FretPosition[] = [];
  let reviewPositions: readonly FretPosition[] = [];
  let accidentalFilter: AccidentalFilter = 'all';
  let drillKind: GuidedSessionState['drillKind'] = 'standard';
  let totalTargetPrompts: number;
  let reviewRatio: number;
  let chapterId: string | null = null;
  let trackId = track.id;

  if (kind === 'chapter' || kind === 'test-out') {
    if (!chapter) {
      throw new Error(`Session kind "${kind}" requires a chapter.`);
    }
    chapterId = chapter.id;
    trackId = chapter.trackId;
    candidatePositions = chapter.positions;
    accidentalFilter = chapter.accidentalFilter;
    drillKind = kind === 'chapter' ? chapter.drillKind : 'standard';
    totalTargetPrompts =
      kind === 'test-out'
        ? chapter.testOutLength
        : chapter.defaultSessionLength;
    reviewRatio =
      kind === 'test-out' ? 0 : (options.reviewRatio ?? DEFAULT_REVIEW_RATIO);
    if (kind === 'chapter') {
      reviewPositions = getUnlockedReviewPositions(
        progress,
        chapter,
        nowMs,
        track,
      );
    }
  } else {
    const resolvedWeak = resolveWeakSpotPositions(progress, nowMs, track);
    candidatePositions = resolvedWeak.positions;
    weakPositionsForTilt = resolvedWeak.weakPositions;
    totalTargetPrompts = DEFAULT_WEAK_SPOT_SESSION_LENGTH;
    reviewRatio = 0;
  }

  let blocks = buildBlocks(focus, totalTargetPrompts);
  if (
    kind === 'weak-spots' &&
    focus === 'both' &&
    totalTargetPrompts > 1 &&
    weakPositionsForTilt.length > 0
  ) {
    let nameLagging = 0;
    let findLagging = 0;
    for (const pos of weakPositionsForTilt) {
      const lagging = getLaggingDirection(
        getCellMastery(progress, pos, 'combined', nowMs),
      );
      if (lagging === 'name-note') {
        nameLagging += 1;
      } else if (lagging === 'find-fret') {
        findLagging += 1;
      }
    }
    const minTilt = Math.max(1, Math.ceil(weakPositionsForTilt.length / 3));
    const primaryCount = Math.round((totalTargetPrompts * 2) / 3);
    const secondaryCount = totalTargetPrompts - primaryCount;
    if (nameLagging > findLagging && nameLagging >= minTilt) {
      blocks = [
        { mode: 'name-note', targetCount: primaryCount, completedCount: 0 },
        ...(secondaryCount > 0
          ? [
              {
                mode: 'find-fret' as const,
                targetCount: secondaryCount,
                completedCount: 0,
              },
            ]
          : []),
      ];
    } else if (findLagging > nameLagging && findLagging >= minTilt) {
      blocks = [
        { mode: 'find-fret', targetCount: primaryCount, completedCount: 0 },
        ...(secondaryCount > 0
          ? [
              {
                mode: 'name-note' as const,
                targetCount: secondaryCount,
                completedCount: 0,
              },
            ]
          : []),
      ];
    }
  }
  const firstBlock = blocks[0];
  if (!firstBlock) {
    throw new Error('Session produced no blocks.');
  }

  let sweepQueue: SweepQueueEntry[] = [];
  let currentPrompt: DrillPrompt;
  let missedQueue: MissedQueueEntry[] = [];

  if (drillKind === 'one-note-sweep' && firstBlock.mode === 'find-fret') {
    sweepQueue = createOneNoteSweepPrompts({
      progress,
      count: firstBlock.targetCount,
      nowMs,
      candidatePositions,
      random,
    });
    const [firstEntry, ...rest] = sweepQueue;
    if (firstEntry) {
      sweepQueue = rest;
      const note = getNoteAt(
        firstEntry.position.stringNumber,
        firstEntry.position.fret,
      );
      currentPrompt = buildPrompt(
        'find-fret',
        { note, key: firstEntry.key },
        accidentalFilter,
        1,
        random,
        {
          exposure: getCardFromState(progress, 'find-fret', note.position)
            ?.accidentalExposure,
        },
      );
    } else {
      const selected = selectAdaptivePrompt({
        mode: firstBlock.mode,
        candidatePositions,
        reviewPositions,
        accidentalFilter,
        progress,
        nowMs,
        reviewRatio,
        id: 1,
        random,
      });
      currentPrompt = selected.prompt;
      missedQueue = selected.missedQueue;
    }
  } else {
    const selected = selectAdaptivePrompt({
      mode: firstBlock.mode,
      candidatePositions,
      reviewPositions,
      accidentalFilter,
      progress,
      nowMs,
      reviewRatio,
      id: 1,
      random,
    });
    currentPrompt = selected.prompt;
    missedQueue = selected.missedQueue;
  }

  return {
    kind,
    trackId,
    chapterId,
    focus,
    drillKind,
    candidatePositions,
    reviewPositions,
    accidentalFilter,
    blocks,
    currentBlockIndex: 0,
    blockTransitionPending: false,
    completed: false,
    nextPromptId: 2,
    currentPrompt,
    currentPromptAnswered: false,
    currentPromptIsReask: false,
    lapsedCardKeys: [],
    missedQueue,
    sweepQueue,
    attempts: [],
    reviewRatio,
    totalTargetPrompts,
    completedPrompts: 0,
    startedAtMs: nowMs,
  };
}

function cardKeysForAttempt(
  mode: ActiveDrillMode,
  position: FretPosition,
  mirrorOpenOctave: boolean,
): ProgressItemKey[] {
  const keys: ProgressItemKey[] = [progressItemKey(mode, position)];
  if (mirrorOpenOctave) {
    if (position.fret === 0) {
      keys.push(
        progressItemKey(mode, {
          stringNumber: position.stringNumber,
          fret: MAX_FRET,
        }),
      );
    } else if (position.fret === MAX_FRET) {
      keys.push(
        progressItemKey(mode, {
          stringNumber: position.stringNumber,
          fret: 0,
        }),
      );
    }
  }
  return keys;
}

export function submitSessionAttempt(
  session: GuidedSessionState,
  event: AttemptEvent,
  progress: ProgressState,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): { session: GuidedSessionState; progress: ProgressState } {
  if (
    session.completed ||
    session.blockTransitionPending ||
    !session.currentPrompt ||
    session.currentPromptAnswered ||
    event.promptId !== session.currentPrompt.id ||
    event.mode !== session.currentPrompt.mode
  ) {
    return { session, progress };
  }

  if (
    event.firstAttempt &&
    session.attempts.some((attempt) => attempt.promptId === event.promptId)
  ) {
    return { session, progress };
  }

  // Guided Find accepts any matching fret on the target string (0..MAX_FRET),
  // so an open-string or 12th-fret answer always counts for its octave twin.
  // Mirroring only when both frets are candidates mis-credits weak-spot
  // sessions, which can contain fret 12 without fret 0 (or vice versa).
  const mirrorsOpen = event.mode === 'find-fret';
  const primaryPosition =
    event.mode === 'find-fret' && event.correct
      ? event.tappedPosition
      : event.targetPosition;
  const attemptKeys = cardKeysForAttempt(
    event.mode,
    primaryPosition,
    mirrorsOpen,
  );
  const isInSessionLapsed =
    session.currentPromptIsReask ||
    attemptKeys.some((key) => session.lapsedCardKeys.includes(key));

  if (!event.firstAttempt) {
    return {
      session: {
        ...session,
        currentPromptAnswered: event.correct
          ? true
          : session.currentPromptAnswered,
      },
      progress,
    };
  }

  // In-session missed re-asks are scaffold-only retrieval practice: never let
  // them clear the lapse's isDue flag, bump reps, or grow stability.
  let nextProgress: ProgressState;
  if (isInSessionLapsed) {
    nextProgress = progress;
  } else {
    // Pre-sync before a miss so legacy/imported states never re-lock an
    // already-satisfied chapter on the first lapse.
    const baseProgress = event.correct
      ? progress
      : syncStickyUnlocks(progress, event.timestampMs, track);
    nextProgress = syncStickyUnlocks(
      recordProgressAttempt(baseProgress, event, {
        mirrorOpenOctave: mirrorsOpen,
      }),
      event.timestampMs,
      track,
    );
  }

  const record: SessionAttemptRecord = {
    promptId: event.promptId,
    promptKey: session.currentPrompt.key,
    mode: event.mode,
    position: event.targetPosition,
    pitchClass: event.targetPitchClass,
    correct: event.correct,
    responseMs: event.responseMs,
    inputSource: event.inputSource ?? 'touch',
    ...(event.revealed ? { revealed: true } : {}),
  };

  let nextLapsedCardKeys = session.lapsedCardKeys;
  let nextQueue = session.missedQueue;
  if (!event.correct) {
    const missingKeys = attemptKeys.filter(
      (key) => !session.lapsedCardKeys.includes(key),
    );
    if (missingKeys.length > 0) {
      nextLapsedCardKeys = [...session.lapsedCardKeys, ...missingKeys];
    }
    if (session.kind !== 'test-out') {
      const distinctCount = dedupeCandidates(
        event.mode,
        session.candidatePositions,
      ).length;
      const countdown = distinctCount <= 2 ? 1 : 2;
      const alreadyQueued = session.missedQueue.some(
        (entry) =>
          entry.mode === event.mode && entry.key === session.currentPrompt?.key,
      );
      if (!alreadyQueued) {
        nextQueue = [
          ...session.missedQueue,
          {
            mode: event.mode,
            key: session.currentPrompt.key,
            position: event.targetPosition,
            countdown,
            accidental: session.currentPrompt.accidental,
          },
        ];
      }
    }
  }

  return {
    session: {
      ...session,
      attempts: [...session.attempts, record],
      lapsedCardKeys: nextLapsedCardKeys,
      missedQueue: nextQueue,
      currentPromptAnswered: event.correct,
    },
    progress: nextProgress,
  };
}

/**
 * Reveals the current prompt cleanly: records an honest FSRS lapse if the
 * learner has not already attempted this prompt, and marks it answered so the
 * learner advances manually after studying the answer and anchor.
 */
export function revealSessionPrompt(
  session: GuidedSessionState,
  progress: ProgressState,
  options: {
    readonly responseMs: number;
    readonly timestampMs: number;
    readonly inputSource?: AttemptInputSource;
    readonly track?: CurriculumTrack;
  },
): { session: GuidedSessionState; progress: ProgressState } {
  const prompt = session.currentPrompt;
  if (
    session.completed ||
    session.blockTransitionPending ||
    !prompt ||
    session.currentPromptAnswered
  ) {
    return { session, progress };
  }
  if (session.attempts.some((attempt) => attempt.promptId === prompt.id)) {
    return {
      session: { ...session, currentPromptAnswered: true },
      progress,
    };
  }

  const event: AttemptEvent =
    prompt.mode === 'find-fret'
      ? {
          promptId: prompt.id,
          mode: 'find-fret',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: false,
          firstAttempt: true,
          responseMs: options.responseMs,
          timestampMs: options.timestampMs,
          inputSource: options.inputSource,
          revealed: true,
          accidental:
            session.accidentalFilter === 'all' ? prompt.accidental : undefined,
          tappedPosition: prompt.position,
        }
      : {
          promptId: prompt.id,
          mode: 'name-note',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: false,
          firstAttempt: true,
          responseMs: options.responseMs,
          timestampMs: options.timestampMs,
          inputSource: options.inputSource,
          revealed: true,
          guessedPitchClass: prompt.note.pitchClass,
        };

  const submitted = submitSessionAttempt(
    session,
    event,
    progress,
    options.track,
  );
  return {
    session: { ...submitted.session, currentPromptAnswered: true },
    progress: submitted.progress,
  };
}

export function advanceSessionPrompt(
  session: GuidedSessionState,
  progress: ProgressState,
  options: { nowMs?: number; random?: () => number } = {},
): GuidedSessionState {
  if (session.completed) {
    return session;
  }

  const nowMs = options.nowMs ?? Date.now();
  const random = options.random ?? Math.random;
  const activeBlock = session.blocks[session.currentBlockIndex];
  if (!activeBlock) {
    return { ...session, completed: true, currentPrompt: null };
  }

  const updatedBlock: GuidedSessionBlock = {
    ...activeBlock,
    completedCount: activeBlock.completedCount + 1,
  };
  const blocks = session.blocks.map((block, index) =>
    index === session.currentBlockIndex ? updatedBlock : block,
  );
  const completedPrompts = session.completedPrompts + 1;
  const previousKey = session.currentPrompt?.key ?? null;

  const blockFinished = updatedBlock.completedCount >= updatedBlock.targetCount;
  if (blockFinished) {
    const nextBlockIndex = session.currentBlockIndex + 1;
    const nextBlock = blocks[nextBlockIndex];
    if (!nextBlock) {
      return {
        ...session,
        blocks,
        completedPrompts,
        completed: true,
        blockTransitionPending: false,
        currentPrompt: null,
        currentPromptAnswered: false,
        currentPromptIsReask: false,
        missedQueue: [],
        sweepQueue: [],
      };
    }

    const selected = selectAdaptivePrompt({
      mode: nextBlock.mode,
      candidatePositions: session.candidatePositions,
      reviewPositions: session.reviewPositions,
      accidentalFilter: session.accidentalFilter,
      progress,
      nowMs,
      previousKey: null,
      lapsedCardKeys: session.lapsedCardKeys,
      reviewRatio: session.reviewRatio,
      id: session.nextPromptId,
      random,
    });

    return {
      ...session,
      blocks,
      currentBlockIndex: nextBlockIndex,
      blockTransitionPending: true,
      completedPrompts,
      nextPromptId: session.nextPromptId + 1,
      currentPrompt: selected.prompt,
      currentPromptAnswered: false,
      currentPromptIsReask: false,
      missedQueue: [],
      sweepQueue: [],
    };
  }

  const decrementedQueue = session.missedQueue.map((entry) => ({
    ...entry,
    countdown: entry.countdown - 1,
  }));

  const readyMissedIdx = decrementedQueue.findIndex(
    (entry) =>
      entry.mode === activeBlock.mode &&
      entry.countdown <= 0 &&
      entry.key !== previousKey,
  );

  if (
    session.drillKind === 'one-note-sweep' &&
    activeBlock.mode === 'find-fret' &&
    readyMissedIdx < 0 &&
    session.sweepQueue.length > 0
  ) {
    const [nextEntry, ...remainingSweep] = session.sweepQueue;
    if (nextEntry) {
      const note = getNoteAt(
        nextEntry.position.stringNumber,
        nextEntry.position.fret,
      );
      return {
        ...session,
        blocks,
        completedPrompts,
        blockTransitionPending: false,
        nextPromptId: session.nextPromptId + 1,
        currentPrompt: buildPrompt(
          'find-fret',
          { note, key: nextEntry.key },
          session.accidentalFilter,
          session.nextPromptId,
          random,
          {
            exposure: getCardFromState(progress, 'find-fret', note.position)
              ?.accidentalExposure,
          },
        ),
        currentPromptAnswered: false,
        currentPromptIsReask: false,
        missedQueue: decrementedQueue,
        sweepQueue: remainingSweep,
      };
    }
  }

  const excludeKeys =
    session.kind === 'test-out'
      ? session.attempts
          .filter((attempt) => attempt.mode === activeBlock.mode)
          .map((attempt) => attempt.promptKey)
      : [];

  const selected = selectAdaptivePrompt({
    mode: activeBlock.mode,
    candidatePositions: session.candidatePositions,
    reviewPositions: session.reviewPositions,
    accidentalFilter: session.accidentalFilter,
    progress,
    nowMs,
    previousKey,
    excludeKeys,
    missedQueue: decrementedQueue,
    lapsedCardKeys: session.lapsedCardKeys,
    reviewRatio: session.reviewRatio,
    id: session.nextPromptId,
    random,
  });

  return {
    ...session,
    blocks,
    completedPrompts,
    blockTransitionPending: false,
    nextPromptId: session.nextPromptId + 1,
    currentPrompt: selected.prompt,
    currentPromptAnswered: false,
    currentPromptIsReask: selected.fromMissedQueue,
    missedQueue: selected.missedQueue,
  };
}

export function acknowledgeBlockTransition(
  session: GuidedSessionState,
): GuidedSessionState {
  if (!session.blockTransitionPending) {
    return session;
  }
  return { ...session, blockTransitionPending: false };
}

function evaluateTestOutPassed(
  session: GuidedSessionState,
  firstTryCorrect: number,
): boolean | null {
  if (session.kind !== 'test-out') {
    return null;
  }
  return (
    session.completed &&
    session.totalTargetPrompts > 0 &&
    firstTryCorrect / session.totalTargetPrompts >= TEST_OUT_PASS_ACCURACY
  );
}

export function summarizeSession(
  session: GuidedSessionState,
  beforeProgress: ProgressState,
  afterProgress: ProgressState,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): SessionSummary {
  const totalPrompts = session.completed
    ? session.totalTargetPrompts
    : session.attempts.length;
  const firstTryCorrect = session.attempts.filter((a) => a.correct).length;
  const accuracy = totalPrompts === 0 ? 0 : firstTryCorrect / totalPrompts;

  const validResponseMs = (attempt: SessionAttemptRecord): number | null => {
    if (
      !Number.isFinite(attempt.responseMs) ||
      attempt.responseMs > DISTRACTION_CUTOFF_MS
    ) {
      return null;
    }
    return Math.min(
      normalizeResponseMs(attempt.responseMs, attempt.inputSource),
      EWMA_MAX_RESPONSE_MS,
    );
  };

  const responseSamples: number[] = [];
  for (const attempt of session.attempts) {
    if (!attempt.correct) {
      continue;
    }
    const sample = validResponseMs(attempt);
    if (sample !== null) {
      responseSamples.push(sample);
    }
  }
  const medianResponseMs = computeMedian(responseSamples);

  const levelUpSeen = new Set<string>();
  const leveledUp: SessionLevelUp[] = [];
  for (const attempt of session.attempts) {
    const key = `${attempt.mode}:${positionKey(attempt.position)}`;
    if (levelUpSeen.has(key)) {
      continue;
    }
    levelUpSeen.add(key);
    const fromTier = getCardMasteryTier(
      getCardFromState(beforeProgress, attempt.mode, attempt.position),
    );
    const toTier = getCardMasteryTier(
      getCardFromState(afterProgress, attempt.mode, attempt.position),
    );
    if (MASTERY_TIER_RANK[toTier] > MASTERY_TIER_RANK[fromTier]) {
      leveledUp.push({
        mode: attempt.mode,
        position: attempt.position,
        fromTier,
        toTier,
      });
    }
  }

  const weakScoreByKey = new Map<
    string,
    {
      position: FretPosition;
      misses: number;
      slowestCalibratedMs: number;
      hadSlowRecall: boolean;
    }
  >();
  for (const attempt of session.attempts) {
    const key = positionKey(attempt.position);
    const existing = weakScoreByKey.get(key) ?? {
      position: attempt.position,
      misses: 0,
      slowestCalibratedMs: 0,
      hadSlowRecall: false,
    };
    const sample = validResponseMs(attempt);
    // validResponseMs already subtracted MIC_LATENCY_OFFSET_MS, so compare
    // against the 'touch' Easy budget to avoid forgiving mic latency twice.
    const isSlow =
      sample !== null && sample > getSpeedBudget(attempt.mode, 'touch').easyMs;
    const calibratedSample =
      sample === null
        ? null
        : Math.max(
            0,
            sample -
              (attempt.mode === 'name-note' ? NAME_NOTE_LATENCY_OFFSET_MS : 0),
          );
    weakScoreByKey.set(key, {
      position: attempt.position,
      misses: existing.misses + (attempt.correct ? 0 : 1),
      slowestCalibratedMs:
        calibratedSample === null
          ? existing.slowestCalibratedMs
          : Math.max(existing.slowestCalibratedMs, calibratedSample),
      hadSlowRecall: existing.hadSlowRecall || isSlow,
    });
  }
  const weakestPositions = Array.from(weakScoreByKey.values())
    .filter((entry) => entry.misses > 0 || entry.hadSlowRecall)
    .sort((a, b) => {
      if (b.misses !== a.misses) {
        return b.misses - a.misses;
      }
      return b.slowestCalibratedMs - a.slowestCalibratedMs;
    })
    .slice(0, 3)
    .map((entry) => entry.position);

  const testOutPassed = evaluateTestOutPassed(session, firstTryCorrect);

  const beforeTrack = getTrackProgress(beforeProgress, nowMs, track);
  const afterTrack = getTrackProgress(afterProgress, nowMs, track);
  const unlockedChapterIds: string[] = [];
  for (let i = 0; i < afterTrack.length; i += 1) {
    const before = beforeTrack[i];
    const after = afterTrack[i];
    if (before && after && !before.unlocked && after.unlocked) {
      unlockedChapterIds.push(after.chapter.id);
    }
  }

  return {
    kind: session.kind,
    chapterId: session.chapterId,
    totalPrompts,
    firstTryCorrect,
    accuracy,
    medianResponseMs,
    leveledUp,
    weakestPositions,
    testOutPassed,
    unlockedChapterIds,
  };
}

export function completeGuidedSession(
  session: GuidedSessionState,
  beforeProgress: ProgressState,
  afterProgress: ProgressState,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): CompletedSessionResult {
  const firstTryCorrect = session.attempts.filter((a) => a.correct).length;
  const testOutPassed = evaluateTestOutPassed(session, firstTryCorrect);

  let nextProgress = session.completed
    ? recordCompletedSession(afterProgress, nowMs)
    : afterProgress;

  if (testOutPassed && session.chapterId) {
    nextProgress = markChapterTestedOut(nextProgress, session.chapterId, nowMs);
  }
  nextProgress = syncStickyUnlocks(nextProgress, nowMs, track);

  const summary = summarizeSession(
    session,
    beforeProgress,
    nextProgress,
    nowMs,
    track,
  );
  return { progress: nextProgress, summary };
}
