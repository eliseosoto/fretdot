import {
  STANDARD_TUNING,
  getNoteAt,
  getPositionsForPitchClass,
  positionKey,
  type FretPosition,
  type PitchClass,
  type ResolvedNote,
} from '$lib/music';
import {
  resolveAccidentalForPrompt,
  type AccidentalFilter,
  type ActiveDrillMode,
  type AttemptEvent,
  type DrillPrompt,
} from '$lib/practice';
import {
  DEFAULT_CURRICULUM_TRACK,
  getTrackProgress,
  getUnlockedReviewPositions,
} from './curriculum';
import {
  DISTRACTION_CUTOFF_MS,
  EWMA_MAX_RESPONSE_MS,
  TOUCH_EASY_MS,
  normalizeResponseMs,
} from './fsrs';
import {
  MASTERY_TIER_RANK,
  computeMedian,
  getCardFromState,
  getCardMasteryTier,
  getWeakPositions,
  isCardDue,
} from './mastery';
import {
  markChapterTestedOut,
  recordCompletedSession,
  recordProgressAttempt,
} from './state';
import type {
  ChapterDefinition,
  CompletedSessionResult,
  CurriculumTrack,
  GuidedSessionBlock,
  GuidedSessionState,
  MissedQueueEntry,
  ProgressState,
  SessionAttemptRecord,
  SessionFocus,
  SessionKind,
  SessionLevelUp,
  SessionSummary,
  SweepQueueEntry,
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
  readonly reviewRatio?: number;
  readonly id?: number;
  readonly random?: () => number;
}

export interface SelectAdaptivePromptResult {
  readonly prompt: DrillPrompt;
  readonly missedQueue: MissedQueueEntry[];
  readonly fromReview: boolean;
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
): number {
  const card = getCardFromState(progress, mode, position);
  if (!card || card.reps === 0) {
    return 3.5;
  }
  if (card.recentOutcomes.at(-1) === false) {
    return 6.0;
  }
  const tier = getCardMasteryTier(card);
  if (tier === 'learning') {
    return 5.0;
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
): DrillPrompt {
  const accidental = resolveAccidentalForPrompt(
    option.note.pitchClass,
    accidentalFilter,
    random,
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
    reviewRatio = DEFAULT_REVIEW_RATIO,
    id = 1,
    random = Math.random,
  } = options;

  const baseCandidates = dedupeCandidates(mode, candidatePositions);
  if (baseCandidates.length === 0) {
    throw new RangeError('selectAdaptivePrompt received no candidates.');
  }

  const nextQueue = (options.missedQueue ?? []).map((entry) => ({ ...entry }));
  const readyIdx = nextQueue.findIndex(
    (entry) =>
      entry.mode === mode && entry.countdown <= 0 && entry.key !== previousKey,
  );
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
        ),
        missedQueue: nextQueue,
        fromReview: false,
      };
    }
  }

  const reviewPool = dedupeCandidates(mode, reviewPositions).filter(
    (item) => item.key !== previousKey,
  );
  const useReview =
    reviewPool.length > 0 && reviewRatio > 0 && random() < reviewRatio;
  if (useReview) {
    const reviewWeights = reviewPool.map((item) =>
      cardSelectionWeight(progress, mode, item.note.position, nowMs),
    );
    const chosen = pickWeighted(reviewPool, reviewWeights, random);
    return {
      prompt: buildPrompt(mode, chosen, accidentalFilter, id, random),
      missedQueue: nextQueue,
      fromReview: true,
    };
  }

  const excluded = new Set(excludeKeys);
  const withoutExcluded =
    excluded.size > 0
      ? baseCandidates.filter((item) => !excluded.has(item.key))
      : baseCandidates;
  const freshPool =
    withoutExcluded.length > 0 ? withoutExcluded : baseCandidates;

  const withoutPrev =
    previousKey === null
      ? freshPool
      : freshPool.filter((item) => item.key !== previousKey);
  const pool = withoutPrev.length > 0 ? withoutPrev : freshPool;

  const weights = pool.map((item) =>
    cardSelectionWeight(progress, mode, item.note.position, nowMs),
  );
  const chosen = pickWeighted(pool, weights, random);

  return {
    prompt: buildPrompt(mode, chosen, accidentalFilter, id, random),
    missedQueue: nextQueue,
    fromReview: false,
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
): FretPosition[] {
  const weak = getWeakPositions(progress, { nowMs, limit: 12 }).map(
    (cell) => cell.position,
  );
  if (weak.length >= 4) {
    return weak;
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
  return combined;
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
    candidatePositions = resolveWeakSpotPositions(progress, nowMs, track);
    totalTargetPrompts = DEFAULT_WEAK_SPOT_SESSION_LENGTH;
    reviewRatio = 0;
  }

  const blocks = buildBlocks(focus, totalTargetPrompts);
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
    missedQueue,
    sweepQueue,
    attempts: [],
    reviewRatio,
    totalTargetPrompts,
    completedPrompts: 0,
    startedAtMs: nowMs,
  };
}

export function submitSessionAttempt(
  session: GuidedSessionState,
  event: AttemptEvent,
  progress: ProgressState,
): { session: GuidedSessionState; progress: ProgressState } {
  if (
    session.completed ||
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

  const nextProgress = recordProgressAttempt(progress, event, {
    mirrorOpenOctave: mirrorsOpen,
  });

  if (!event.firstAttempt) {
    return {
      session: {
        ...session,
        currentPromptAnswered: event.correct
          ? true
          : session.currentPromptAnswered,
      },
      progress: nextProgress,
    };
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
  };

  let nextQueue = session.missedQueue;
  if (!event.correct && session.kind !== 'test-out') {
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
        },
      ];
    }
  }

  return {
    session: {
      ...session,
      attempts: [...session.attempts, record],
      missedQueue: nextQueue,
      currentPromptAnswered: event.correct,
    },
    progress: nextProgress,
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
        ),
        currentPromptAnswered: false,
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
    { position: FretPosition; misses: number; slowestMs: number }
  >();
  for (const attempt of session.attempts) {
    const key = positionKey(attempt.position);
    const existing = weakScoreByKey.get(key) ?? {
      position: attempt.position,
      misses: 0,
      slowestMs: 0,
    };
    const sample = validResponseMs(attempt);
    weakScoreByKey.set(key, {
      position: attempt.position,
      misses: existing.misses + (attempt.correct ? 0 : 1),
      slowestMs:
        sample === null
          ? existing.slowestMs
          : Math.max(existing.slowestMs, sample),
    });
  }
  const weakestPositions = Array.from(weakScoreByKey.values())
    .filter((entry) => entry.misses > 0 || entry.slowestMs > TOUCH_EASY_MS)
    .sort((a, b) => {
      if (b.misses !== a.misses) {
        return b.misses - a.misses;
      }
      return b.slowestMs - a.slowestMs;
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

  const summary = summarizeSession(
    session,
    beforeProgress,
    nextProgress,
    nowMs,
    track,
  );
  return { progress: nextProgress, summary };
}
