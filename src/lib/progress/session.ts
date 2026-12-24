import {
  MAX_FRET,
  STANDARD_TUNING,
  getNoteAt,
  getPositionsForPitchClass,
  positionKey,
  type AccidentalPreference,
  type FretPosition,
  type GuitarStringNumber,
  type PitchClass,
  type ResolvedNote,
} from '$lib/music';
import {
  matchesAccidentalFilter,
  resolveAccidentalForPrompt,
  type AccidentalFilter,
  type ActiveDrillMode,
  type AttemptEvent,
  type AttemptInputSource,
  type DrillPrompt,
} from '$lib/practice';
import {
  DEFAULT_CURRICULUM_TRACK,
  getChapterProgress,
  getChapterUnlockTarget,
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
import { evaluateCraftMilestones } from './gamification';
import {
  MASTERY_TIER_RANK,
  computeMedian,
  getAllCellMasteries,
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
  type ChapterDrillKind,
  type ChapterStatus,
  type CompletedSessionResult,
  type CurriculumTrack,
  type GuidedSessionBlock,
  type GuidedSessionState,
  type MissedQueueEntry,
  type ProgressItemKey,
  type ProgressState,
  type SessionAttemptRecord,
  type SessionChapterProgress,
  type SessionFocus,
  type SessionKind,
  type SessionLevelUp,
  type SessionOrder,
  type SessionOrderPreference,
  type SessionSummary,
  type SweepDirection,
  type SweepPattern,
  type SweepQueueEntry,
  type TuneUpPlan,
} from './types';

export const DEFAULT_REVIEW_RATIO = 0.18;
export const TEST_OUT_PASS_ACCURACY = 0.8;
const DEFAULT_WEAK_SPOT_SESSION_LENGTH = 12;
const NATURAL_PITCH_CLASSES: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11];
const ALL_PITCH_CLASSES: readonly PitchClass[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
];
export const CIRCLE_OF_FOURTHS: readonly PitchClass[] = [
  0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2, 7,
];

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
  readonly excludePositionKey?: string | null;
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
  readonly direction?: SweepDirection;
  readonly pattern?: SweepPattern;
  readonly accidentalFilter?: AccidentalFilter;
  readonly startPitchClass?: PitchClass;
  readonly random?: () => number;
}

export interface CreateGuidedSessionOptions {
  readonly kind: SessionKind;
  readonly chapter?: ChapterDefinition;
  readonly focus?: SessionFocus;
  readonly orderPreference?: SessionOrderPreference;
  readonly sweepDirection?: SweepDirection;
  readonly sweepPattern?: SweepPattern;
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
    if (oppositeRank >= MASTERY_TIER_RANK.familiar) {
      return 5.6;
    }
    if (oppositeRank >= MASTERY_TIER_RANK.learning) {
      return 5.0;
    }
    return 4.2;
  }
  if (card.recentOutcomes.at(-1) === false) {
    return 6.0;
  }
  const tier = getCardMasteryTier(card);
  if (tier === 'learning') {
    if (card.lapses > 0) {
      return 5.2;
    }
    if (isCardDue(card, nowMs)) {
      return 4.8;
    }
    return oppositeRank >= MASTERY_TIER_RANK.fluent ? 4.4 : 3.8;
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

function filterLeastSeenCandidates(
  candidates: readonly AdaptivePromptOption[],
  excludeKeys: readonly string[],
): readonly AdaptivePromptOption[] {
  if (candidates.length <= 1 || excludeKeys.length === 0) {
    return candidates;
  }
  const counts = new Map<string, number>();
  for (const key of excludeKeys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let minCount = Infinity;
  for (const item of candidates) {
    const count = counts.get(item.key) ?? 0;
    if (count < minCount) {
      minCount = count;
    }
  }
  const filtered = candidates.filter(
    (item) => (counts.get(item.key) ?? 0) === minCount,
  );
  return filtered.length > 0 ? filtered : candidates;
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
    excludePositionKey = null,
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

  const matchesExcluded = (position: FretPosition): boolean => {
    if (excludePositionKey === null) {
      return false;
    }
    if (positionKey(position) === excludePositionKey) {
      return true;
    }
    if (position.fret === 0 || position.fret === 12) {
      return (
        positionKey({
          stringNumber: position.stringNumber,
          fret: position.fret === 0 ? 12 : 0,
        }) === excludePositionKey
      );
    }
    return false;
  };

  const nextQueue = (options.missedQueue ?? []).map((entry) => ({ ...entry }));
  const waitingKeys = new Set(
    nextQueue.filter((entry) => entry.mode === mode).map((entry) => entry.key),
  );
  const reviewBase = dedupeCandidates(mode, reviewPositions).filter(
    (item) => item.key !== previousKey,
  );
  const reviewWithoutPos =
    excludePositionKey === null
      ? reviewBase
      : reviewBase.filter((item) => !matchesExcluded(item.note.position));
  const reviewCandidates =
    reviewWithoutPos.length > 0 ? reviewWithoutPos : reviewBase;
  const reviewWithoutWaiting =
    waitingKeys.size > 0
      ? reviewCandidates.filter((item) => !waitingKeys.has(item.key))
      : reviewCandidates;
  const reviewPool =
    reviewWithoutWaiting.length > 0 ? reviewWithoutWaiting : reviewCandidates;

  const hasNonExcludedCandidate =
    reviewPool.some((item) => !matchesExcluded(item.note.position)) ||
    baseCandidates.some(
      (item) =>
        item.key !== previousKey && !matchesExcluded(item.note.position),
    );

  let readyIdx = nextQueue.findIndex(
    (entry) =>
      entry.mode === mode &&
      entry.countdown <= 0 &&
      entry.key !== previousKey &&
      !matchesExcluded(entry.position),
  );
  if (readyIdx < 0 && !hasNonExcludedCandidate) {
    readyIdx = nextQueue.findIndex(
      (entry) =>
        entry.mode === mode &&
        entry.countdown <= 0 &&
        entry.key !== previousKey,
    );
  }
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
    const reviewSelectionPool = filterLeastSeenCandidates(
      reviewPool,
      excludeKeys,
    );
    const reviewWeights = reviewSelectionPool.map((item) =>
      cardSelectionWeight(
        progress,
        mode,
        item.note.position,
        nowMs,
        lapsedCardKeys,
      ),
    );
    const chosen = pickWeighted(reviewSelectionPool, reviewWeights, random);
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

  const withoutWaiting =
    waitingKeys.size > 0
      ? baseCandidates.filter((item) => !waitingKeys.has(item.key))
      : baseCandidates;
  const waitingPool =
    withoutWaiting.length > 0 ? withoutWaiting : baseCandidates;

  const withoutPrev =
    previousKey === null
      ? waitingPool
      : waitingPool.filter((item) => item.key !== previousKey);
  const prevFiltered = withoutPrev.length > 0 ? withoutPrev : waitingPool;

  const withoutPos =
    excludePositionKey === null
      ? prevFiltered
      : prevFiltered.filter((item) => !matchesExcluded(item.note.position));
  const posFiltered = withoutPos.length > 0 ? withoutPos : prevFiltered;

  const pool = filterLeastSeenCandidates(posFiltered, excludeKeys);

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

export function resolveDefaultSweepConfig(status: ChapterStatus): {
  readonly pattern: SweepPattern;
  readonly direction: SweepDirection;
} {
  if (status === 'fluent' || status === 'mastered') {
    return { pattern: 'anti-pattern', direction: 'shuffled' };
  }
  if (status === 'familiar') {
    return { pattern: 'circle-of-fourths', direction: 'descending' };
  }
  return { pattern: 'one-note', direction: 'ascending' };
}

function buildSweepStringOrder(
  direction: SweepDirection,
  random: () => number,
): GuitarStringNumber[] {
  const base = STANDARD_TUNING.map((spec) => spec.stringNumber);
  if (direction === 'ascending') {
    return base;
  }
  if (direction === 'descending') {
    return [...base].reverse();
  }
  const shuffled = [...base];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const safeJ = Math.min(i, Math.max(0, j));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[safeJ]!;
    shuffled[safeJ] = tmp;
  }
  return shuffled;
}

function pickSweepPosition(
  stringNumber: GuitarStringNumber,
  pc: PitchClass,
  allowedSet: ReadonlySet<string> | null,
  progress: ProgressState,
  nowMs: number,
  random: () => number,
): FretPosition | null {
  const matches = getPositionsForPitchClass(pc, {
    strings: [stringNumber],
    minFret: 0,
    maxFret: MAX_FRET,
  }).filter((pos) => !allowedSet || allowedSet.has(positionKey(pos)));
  if (matches.length === 0) {
    return null;
  }
  if (matches.length === 1) {
    return matches[0]!;
  }
  // When both fret 0 and fret 12 are eligible, favor the weaker card; on a tie, flip fairly.
  const first = matches[0]!;
  const second = matches[1]!;
  const w0 = cardSelectionWeight(progress, 'find-fret', first, nowMs);
  const w1 = cardSelectionWeight(progress, 'find-fret', second, nowMs);
  if (Math.abs(w0 - w1) <= 1e-6) {
    return random() >= 0.5 ? second : first;
  }
  return w1 > w0 ? second : first;
}

function scorePitchClassForSweep(
  pc: PitchClass,
  allowedSet: ReadonlySet<string> | null,
  progress: ProgressState,
  nowMs: number,
): number {
  let totalWeight = 0;
  for (const spec of STANDARD_TUNING) {
    const matches = getPositionsForPitchClass(pc, {
      strings: [spec.stringNumber],
      minFret: 0,
      maxFret: MAX_FRET,
    }).filter((pos) => !allowedSet || allowedSet.has(positionKey(pos)));
    if (matches.length === 0) {
      continue;
    }
    let stringMax = 0;
    for (const pos of matches) {
      stringMax = Math.max(
        stringMax,
        cardSelectionWeight(progress, 'find-fret', pos, nowMs),
      );
    }
    totalWeight += stringMax;
  }
  return totalWeight;
}

function filterEligiblePitchClasses(
  baseList: readonly PitchClass[],
  accidentalFilter: AccidentalFilter,
  allowedSet: ReadonlySet<string> | null,
): PitchClass[] {
  return baseList.filter((pc) => {
    if (!matchesAccidentalFilter(pc, accidentalFilter)) {
      return false;
    }
    const positions = getPositionsForPitchClass(pc, {
      minFret: 0,
      maxFret: MAX_FRET,
    });
    return positions.some(
      (pos) => !allowedSet || allowedSet.has(positionKey(pos)),
    );
  });
}

function pickWeightedPitchClass(
  candidates: readonly PitchClass[],
  weights: readonly number[],
  random: () => number,
): PitchClass {
  const first = candidates[0]!;
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
  if (total <= 0) {
    const idx = Math.min(
      candidates.length - 1,
      Math.max(0, Math.floor(random() * candidates.length)),
    );
    return candidates[idx] ?? first;
  }
  let target = random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    target -= Math.max(0, weights[i] ?? 0);
    if (target < 0) {
      return candidates[i] ?? first;
    }
  }
  return candidates[candidates.length - 1] ?? first;
}

export function createOneNoteSweepPrompts(
  options: OneNoteSweepOptions,
): SweepQueueEntry[] {
  const {
    progress,
    count,
    nowMs = Date.now(),
    candidatePositions,
    direction = 'ascending',
    pattern = 'one-note',
    accidentalFilter = 'natural',
    startPitchClass,
    random = Math.random,
  } = options;
  if (count <= 0) {
    return [];
  }

  const allowedSet = candidatePositions
    ? new Set(candidatePositions.map((pos) => positionKey(pos)))
    : null;

  const eligibleBase =
    pattern === 'circle-of-fourths'
      ? CIRCLE_OF_FOURTHS
      : accidentalFilter === 'natural'
        ? NATURAL_PITCH_CLASSES
        : ALL_PITCH_CLASSES;
  const eligiblePcs = filterEligiblePitchClasses(
    eligibleBase,
    accidentalFilter,
    allowedSet,
  );
  if (eligiblePcs.length === 0) {
    return [];
  }

  const queue: SweepQueueEntry[] = [];
  let roundIndex = 0;

  if (pattern === 'anti-pattern') {
    let prevRoundLastPc: PitchClass | null = null;
    while (queue.length < count) {
      const roundOrder = buildSweepStringOrder(direction, random);
      const usedInRound = new Set<PitchClass>();
      const roundEntries: {
        key: string;
        pitchClass: PitchClass;
        position: FretPosition;
      }[] = [];

      for (const stringNumber of roundOrder) {
        if (queue.length + roundEntries.length >= count) {
          break;
        }
        const onString = eligiblePcs.filter((pc) =>
          getPositionsForPitchClass(pc, {
            strings: [stringNumber],
            minFret: 0,
            maxFret: MAX_FRET,
          }).some((pos) => !allowedSet || allowedSet.has(positionKey(pos))),
        );
        if (onString.length === 0) {
          continue;
        }
        const unused = onString.filter((pc) => !usedInRound.has(pc));
        const basePool = unused.length > 0 ? unused : onString;
        const lastPc =
          roundEntries.length > 0
            ? roundEntries[roundEntries.length - 1]!.pitchClass
            : prevRoundLastPc;
        const avoidRepeat =
          lastPc !== null ? basePool.filter((pc) => pc !== lastPc) : basePool;
        const pool = avoidRepeat.length > 0 ? avoidRepeat : basePool;

        const weights = pool.map((pc) => {
          const matches = getPositionsForPitchClass(pc, {
            strings: [stringNumber],
            minFret: 0,
            maxFret: MAX_FRET,
          }).filter((pos) => !allowedSet || allowedSet.has(positionKey(pos)));
          let maxW = 0;
          for (const pos of matches) {
            maxW = Math.max(
              maxW,
              cardSelectionWeight(progress, 'find-fret', pos, nowMs),
            );
          }
          return maxW;
        });
        const chosenPc = pickWeightedPitchClass(pool, weights, random);
        const pos = pickSweepPosition(
          stringNumber,
          chosenPc,
          allowedSet,
          progress,
          nowMs,
          random,
        );
        if (!pos) {
          continue;
        }
        usedInRound.add(chosenPc);
        const note = getNoteAt(pos.stringNumber, pos.fret);
        roundEntries.push({
          key: promptKeyFor('find-fret', note),
          pitchClass: chosenPc,
          position: pos,
        });
      }

      if (roundEntries.length === 0) {
        break;
      }
      const actualOrder = roundEntries.map(
        (entry) => entry.position.stringNumber,
      );
      for (const entry of roundEntries) {
        queue.push({
          ...entry,
          roundIndex,
          stringOrder: actualOrder,
        });
      }
      prevRoundLastPc = roundEntries[roundEntries.length - 1]!.pitchClass;
      roundIndex += 1;
    }
    return queue;
  }

  let orderedPcs: PitchClass[];
  if (pattern === 'circle-of-fourths') {
    let startIdx = 0;
    if (startPitchClass !== undefined) {
      const explicitIdx = eligiblePcs.indexOf(startPitchClass);
      if (explicitIdx >= 0) {
        startIdx = explicitIdx;
      }
    } else {
      let bestScore = -1;
      for (let i = 0; i < eligiblePcs.length; i += 1) {
        const score = scorePitchClassForSweep(
          eligiblePcs[i]!,
          allowedSet,
          progress,
          nowMs,
        );
        // Strictly greater (with epsilon for float summation drift) preserves
        // Circle-of-Fourths order (C first) on ties.
        if (score > bestScore + 1e-6) {
          bestScore = score;
          startIdx = i;
        }
      }
    }
    orderedPcs = eligiblePcs.map(
      (_, idx) => eligiblePcs[(startIdx + idx) % eligiblePcs.length]!,
    );
  } else {
    const scored = eligiblePcs.map((pc) => ({
      pc,
      score:
        scorePitchClassForSweep(pc, allowedSet, progress, nowMs) +
        random() * 0.01,
    }));
    scored.sort((a, b) => b.score - a.score);
    orderedPcs = scored.map((entry) => entry.pc);
  }

  while (queue.length < count) {
    const pc = orderedPcs[roundIndex % orderedPcs.length]!;
    const roundOrder = buildSweepStringOrder(direction, random);
    const roundEntries: {
      key: string;
      pitchClass: PitchClass;
      position: FretPosition;
    }[] = [];

    for (const stringNumber of roundOrder) {
      if (queue.length + roundEntries.length >= count) {
        break;
      }
      const pos = pickSweepPosition(
        stringNumber,
        pc,
        allowedSet,
        progress,
        nowMs,
        random,
      );
      if (!pos) {
        continue;
      }
      const note = getNoteAt(pos.stringNumber, pos.fret);
      roundEntries.push({
        key: promptKeyFor('find-fret', note),
        pitchClass: pc,
        position: pos,
      });
    }

    if (roundEntries.length === 0) {
      if (roundIndex > orderedPcs.length * 2) {
        break;
      }
      roundIndex += 1;
      continue;
    }

    const actualOrder = roundEntries.map(
      (entry) => entry.position.stringNumber,
    );
    for (const entry of roundEntries) {
      queue.push({
        ...entry,
        roundIndex,
        stringOrder: actualOrder,
      });
    }
    roundIndex += 1;
  }

  return queue;
}

export function resolveSessionOrder(options: {
  readonly kind: SessionKind;
  readonly focus: SessionFocus;
  readonly drillKind: ChapterDrillKind;
  readonly chapterStatus?: ChapterStatus;
  readonly orderPreference?: SessionOrderPreference;
}): SessionOrder {
  const {
    kind,
    focus,
    drillKind,
    chapterStatus,
    orderPreference = 'auto',
  } = options;
  if (focus !== 'both' || drillKind === 'one-note-sweep') {
    return 'blocked';
  }
  if (orderPreference === 'blocked' || orderPreference === 'interleaved') {
    return orderPreference;
  }
  if (kind === 'weak-spots' || kind === 'test-out') {
    return 'interleaved';
  }
  return chapterStatus === 'familiar' ||
    chapterStatus === 'fluent' ||
    chapterStatus === 'mastered'
    ? 'interleaved'
    : 'blocked';
}

function buildInterleavedSchedule(
  findCount: number,
  nameCount: number,
  primaryMode: ActiveDrillMode,
  random: () => number,
): ActiveDrillMode[] {
  const remaining: Record<ActiveDrillMode, number> = {
    'find-fret': findCount,
    'name-note': nameCount,
  };
  const total = findCount + nameCount;
  const schedule: ActiveDrillMode[] = [];
  let lastMode: ActiveDrillMode | null = null;
  let runLength = 0;

  for (let i = 0; i < total; i += 1) {
    let next: ActiveDrillMode;
    if (lastMode === null) {
      const fallback: ActiveDrillMode =
        primaryMode === 'find-fret' ? 'name-note' : 'find-fret';
      next = remaining[primaryMode] > 0 ? primaryMode : fallback;
    } else {
      const other: ActiveDrillMode =
        lastMode === 'find-fret' ? 'name-note' : 'find-fret';
      if (remaining[other] <= 0) {
        next = lastMode;
      } else if (remaining[lastMode] <= 0) {
        next = other;
      } else if (runLength >= 2) {
        next = other;
      } else {
        const majority: ActiveDrillMode =
          remaining['find-fret'] >= remaining['name-note']
            ? 'find-fret'
            : 'name-note';
        const minority: ActiveDrillMode =
          majority === 'find-fret' ? 'name-note' : 'find-fret';
        const totalRemaining = remaining['find-fret'] + remaining['name-note'];
        if (remaining[minority] * 3 < totalRemaining) {
          next = majority;
        } else {
          next = random() < 0.65 ? other : lastMode;
        }
      }
    }

    schedule.push(next);
    remaining[next] -= 1;
    if (next === lastMode) {
      runLength += 1;
    } else {
      lastMode = next;
      runLength = 1;
    }
  }

  return schedule;
}

function buildBlocks(
  focus: SessionFocus,
  totalLength: number,
  drillKind: ChapterDrillKind = 'standard',
): GuidedSessionBlock[] {
  if (focus === 'find-fret' || focus === 'name-note') {
    return [{ mode: focus, targetCount: totalLength, completedCount: 0 }];
  }
  if (drillKind === 'one-note-sweep' && totalLength >= 14) {
    const findCount = Math.min(
      totalLength - 2,
      Math.max(12, Math.floor((totalLength * 2) / 3 / 6) * 6),
    );
    const nameCount = totalLength - findCount;
    return [
      { mode: 'find-fret', targetCount: findCount, completedCount: 0 },
      ...(nameCount > 0
        ? [
            {
              mode: 'name-note' as const,
              targetCount: nameCount,
              completedCount: 0,
            },
          ]
        : []),
    ];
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

export function planDailyTuneUp(
  progress: ProgressState,
  nowMs = Date.now(),
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): TuneUpPlan {
  const trackProgress = getTrackProgress(progress, nowMs, track);

  const dueSet = new Set(
    getAllCellMasteries(progress, 'combined', nowMs)
      .filter((cell) => cell.isDue)
      .map((cell) => positionKey(cell.position)),
  );
  const duePositions = getWeakPositions(progress, {
    filter: 'combined',
    nowMs,
    limit: 78,
  })
    .filter((cell) => dueSet.has(positionKey(cell.position)))
    .slice(0, 12)
    .map((cell) => cell.position);

  const activeEntry =
    trackProgress.find(
      (item) => item.unlocked && item.status === 'available',
    ) ??
    trackProgress.find((item) => item.unlocked && item.status !== 'mastered') ??
    null;
  const pathComplete = activeEntry === null;
  const activeChapter = activeEntry?.chapter ?? null;

  const fullNeckUnlocked = trackProgress.some(
    (item) => item.chapter.id === 'full-neck-naturals' && item.unlocked,
  );
  const includeSweep = pathComplete || fullNeckUnlocked;

  if (!includeSweep) {
    const totalPrompts = 12;
    const dueCount = Math.min(duePositions.length, 4);
    const defaultSweep = resolveDefaultSweepConfig('available');
    return {
      totalPrompts,
      dueCount,
      chapterCount: totalPrompts - dueCount,
      sweepCount: 0,
      activeChapter,
      duePositions,
      sweepAccidentalFilter: 'natural',
      sweepPattern: defaultSweep.pattern,
      sweepDirection: defaultSweep.direction,
      pathComplete: false,
    };
  }

  if (pathComplete) {
    const totalPrompts = 16;
    const sweepCount = 6;
    const dueCount = Math.min(duePositions.length, 6);
    return {
      totalPrompts,
      dueCount,
      chapterCount: totalPrompts - sweepCount - dueCount,
      sweepCount,
      activeChapter: null,
      duePositions,
      sweepAccidentalFilter: 'all',
      sweepPattern: 'anti-pattern',
      sweepDirection: 'shuffled',
      pathComplete: true,
    };
  }

  const totalPrompts = 16;
  const sweepCount = 6;
  const dueCount = Math.min(duePositions.length, 5);
  const ch9Status =
    trackProgress.find((item) => item.chapter.id === 'full-neck-naturals')
      ?.status ?? 'available';
  const accidentalsUnlocked = trackProgress.some(
    (item) => item.chapter.accidentalFilter === 'all' && item.unlocked,
  );
  const sweepCfg = resolveDefaultSweepConfig(ch9Status);
  return {
    totalPrompts,
    dueCount,
    chapterCount: totalPrompts - sweepCount - dueCount,
    sweepCount,
    activeChapter,
    duePositions,
    sweepAccidentalFilter: accidentalsUnlocked ? 'all' : 'natural',
    sweepPattern: sweepCfg.pattern,
    sweepDirection: sweepCfg.direction,
    pathComplete: false,
  };
}

export function createGuidedSession(
  options: CreateGuidedSessionOptions,
): GuidedSessionState {
  const {
    kind,
    chapter,
    focus = 'both',
    orderPreference = 'auto',
    sweepDirection,
    sweepPattern,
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
  let chapterStatus: ChapterStatus | undefined;
  let trackId = track.id;
  let tuneUpPlan: TuneUpPlan | null = null;

  if (kind === 'chapter' || kind === 'test-out') {
    if (!chapter) {
      throw new Error(`Session kind "${kind}" requires a chapter.`);
    }
    chapterId = chapter.id;
    trackId = chapter.trackId;
    candidatePositions = chapter.positions;
    accidentalFilter = chapter.accidentalFilter;
    drillKind = kind === 'chapter' ? chapter.drillKind : 'standard';
    chapterStatus = getChapterProgress(progress, chapter, nowMs, track).status;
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
  } else if (kind === 'tune-up') {
    tuneUpPlan = planDailyTuneUp(progress, nowMs, track);
    chapterId = tuneUpPlan.activeChapter?.id ?? null;
    trackId = track.id;
    const fallbackPositions = resolveWeakSpotPositions(
      progress,
      nowMs,
      track,
    ).positions;
    candidatePositions =
      tuneUpPlan.activeChapter?.positions ??
      (tuneUpPlan.pathComplete
        ? (track.chapters.find((c) => c.id === 'full-chromatic')?.positions ??
          fallbackPositions)
        : fallbackPositions.length > 0
          ? fallbackPositions
          : (track.chapters[0]?.positions ?? []));
    accidentalFilter = tuneUpPlan.activeChapter?.accidentalFilter ?? 'all';
    totalTargetPrompts = tuneUpPlan.totalPrompts;
    reviewPositions = tuneUpPlan.duePositions;
    chapterStatus = tuneUpPlan.activeChapter
      ? getChapterProgress(progress, tuneUpPlan.activeChapter, nowMs, track)
          .status
      : 'available';
    const includeSweep = tuneUpPlan.sweepCount > 0 && focus === 'both';
    drillKind = includeSweep ? 'one-note-sweep' : 'standard';
    const nonSweepCount = Math.max(
      1,
      totalTargetPrompts - (includeSweep ? tuneUpPlan.sweepCount : 0),
    );
    reviewRatio =
      tuneUpPlan.dueCount > 0
        ? Math.min(0.6, tuneUpPlan.dueCount / nonSweepCount)
        : 0;
  } else {
    const resolvedWeak = resolveWeakSpotPositions(progress, nowMs, track);
    candidatePositions = resolvedWeak.positions;
    weakPositionsForTilt = resolvedWeak.weakPositions;
    totalTargetPrompts = DEFAULT_WEAK_SPOT_SESSION_LENGTH;
    reviewRatio = 0;
  }

  let blocks = buildBlocks(focus, totalTargetPrompts, drillKind);
  if (
    kind === 'tune-up' &&
    drillKind === 'one-note-sweep' &&
    focus === 'both'
  ) {
    const findTarget = Math.max(tuneUpPlan?.sweepCount ?? 6, 10);
    const nameTarget = Math.max(0, totalTargetPrompts - findTarget);
    blocks = [
      { mode: 'find-fret', targetCount: findTarget, completedCount: 0 },
      ...(nameTarget > 0
        ? [
            {
              mode: 'name-note' as const,
              targetCount: nameTarget,
              completedCount: 0,
            },
          ]
        : []),
    ];
  }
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

  const order = resolveSessionOrder({
    kind,
    focus,
    drillKind,
    chapterStatus,
    orderPreference,
  });

  let modeSchedule: ActiveDrillMode[] | undefined;
  if (order === 'interleaved') {
    const findCount =
      blocks.find((b) => b.mode === 'find-fret')?.targetCount ?? 0;
    const nameCount =
      blocks.find((b) => b.mode === 'name-note')?.targetCount ?? 0;
    const primaryMode = blocks[0]?.mode ?? 'find-fret';
    modeSchedule = buildInterleavedSchedule(
      findCount,
      nameCount,
      primaryMode,
      random,
    );
    blocks = [
      {
        mode: modeSchedule[0] ?? primaryMode,
        targetCount: totalTargetPrompts,
        completedCount: 0,
      },
    ];
  }

  const firstBlock = blocks[0];
  if (!firstBlock) {
    throw new Error('Session produced no blocks.');
  }

  const defaultSweep = tuneUpPlan
    ? {
        direction: tuneUpPlan.sweepDirection,
        pattern: tuneUpPlan.sweepPattern,
      }
    : resolveDefaultSweepConfig(chapterStatus ?? 'available');
  const resolvedSweepDirection = sweepDirection ?? defaultSweep.direction;
  const resolvedSweepPattern = sweepPattern ?? defaultSweep.pattern;

  let sweepQueue: SweepQueueEntry[] = [];
  let activeSweepEntry: SweepQueueEntry | null = null;
  let currentPrompt: DrillPrompt;
  let missedQueue: MissedQueueEntry[] = [];

  if (drillKind === 'one-note-sweep' && firstBlock.mode === 'find-fret') {
    const tuneUpSweep =
      kind === 'tune-up' && tuneUpPlan !== null ? tuneUpPlan : null;
    const sweepAccidental = tuneUpSweep
      ? tuneUpSweep.sweepAccidentalFilter
      : accidentalFilter;
    sweepQueue = createOneNoteSweepPrompts({
      progress,
      count: tuneUpSweep ? tuneUpSweep.sweepCount : firstBlock.targetCount,
      nowMs,
      ...(tuneUpSweep ? {} : { candidatePositions }),
      direction: resolvedSweepDirection,
      pattern: resolvedSweepPattern,
      accidentalFilter: sweepAccidental,
      random,
    });
    const [firstEntry, ...rest] = sweepQueue;
    if (firstEntry) {
      sweepQueue = rest;
      activeSweepEntry = firstEntry;
      const note = getNoteAt(
        firstEntry.position.stringNumber,
        firstEntry.position.fret,
      );
      currentPrompt = buildPrompt(
        'find-fret',
        { note, key: firstEntry.key },
        sweepAccidental,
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

  const savedSweepAccidentalFilter =
    drillKind === 'one-note-sweep'
      ? kind === 'tune-up' && tuneUpPlan !== null
        ? tuneUpPlan.sweepAccidentalFilter
        : accidentalFilter
      : undefined;

  return {
    kind,
    trackId,
    chapterId,
    focus,
    order,
    ...(modeSchedule ? { modeSchedule } : {}),
    drillKind,
    ...(drillKind === 'one-note-sweep'
      ? {
          sweepDirection: resolvedSweepDirection,
          sweepPattern: resolvedSweepPattern,
          sweepAccidentalFilter: savedSweepAccidentalFilter,
          activeSweepEntry,
        }
      : {}),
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
    ...(session.drillKind === 'one-note-sweep' &&
    !session.currentPromptIsReask &&
    session.activeSweepEntry != null
      ? { sweepRoundIndex: session.activeSweepEntry.roundIndex }
      : {}),
    ...(isInSessionLapsed ? { inSessionLapsed: true } : {}),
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
            session.accidentalFilter !== 'sharp' &&
            session.accidentalFilter !== 'flat'
              ? prompt.accidental
              : undefined,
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
        ...(session.drillKind === 'one-note-sweep'
          ? { activeSweepEntry: null }
          : {}),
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
      ...(session.drillKind === 'one-note-sweep'
        ? { activeSweepEntry: null }
        : {}),
    };
  }

  const isInterleaved =
    session.order === 'interleaved' &&
    session.modeSchedule !== undefined &&
    session.modeSchedule.length > 0;
  const nextMode = isInterleaved
    ? (session.modeSchedule![completedPrompts] ?? activeBlock.mode)
    : activeBlock.mode;
  const syncedBlocks = isInterleaved
    ? blocks.map((block, index) =>
        index === session.currentBlockIndex
          ? { ...block, mode: nextMode }
          : block,
      )
    : blocks;
  const excludePositionKey =
    isInterleaved &&
    session.currentPrompt &&
    session.currentPrompt.mode !== nextMode
      ? positionKey(session.currentPrompt.position)
      : null;

  const decrementedQueue = session.missedQueue.map((entry) => ({
    ...entry,
    countdown: entry.countdown - 1,
  }));

  const readyMissedIdx = decrementedQueue.findIndex(
    (entry) =>
      entry.mode === nextMode &&
      entry.countdown <= 0 &&
      entry.key !== previousKey,
  );

  if (
    !isInterleaved &&
    session.drillKind === 'one-note-sweep' &&
    nextMode === 'find-fret' &&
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
        blocks: syncedBlocks,
        completedPrompts,
        blockTransitionPending: false,
        nextPromptId: session.nextPromptId + 1,
        currentPrompt: buildPrompt(
          'find-fret',
          { note, key: nextEntry.key },
          session.sweepAccidentalFilter ?? session.accidentalFilter,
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
        activeSweepEntry: nextEntry,
      };
    }
  }

  const excludeKeys =
    session.kind === 'test-out'
      ? session.attempts
          .filter((attempt) => attempt.mode === nextMode)
          .map((attempt) => attempt.promptKey)
      : session.attempts
          .filter(
            (attempt) =>
              attempt.mode === nextMode && attempt.correct && !attempt.revealed,
          )
          .map((attempt) => attempt.promptKey);

  const selected = selectAdaptivePrompt({
    mode: nextMode,
    candidatePositions: session.candidatePositions,
    reviewPositions: session.reviewPositions,
    accidentalFilter: session.accidentalFilter,
    progress,
    nowMs,
    previousKey,
    excludePositionKey,
    excludeKeys,
    missedQueue: decrementedQueue,
    lapsedCardKeys: session.lapsedCardKeys,
    reviewRatio: session.reviewRatio,
    id: session.nextPromptId,
    random,
  });

  return {
    ...session,
    blocks: syncedBlocks,
    completedPrompts,
    blockTransitionPending: false,
    nextPromptId: session.nextPromptId + 1,
    currentPrompt: selected.prompt,
    currentPromptAnswered: false,
    currentPromptIsReask: selected.fromMissedQueue,
    missedQueue: selected.missedQueue,
    ...(session.drillKind === 'one-note-sweep'
      ? { activeSweepEntry: null }
      : {}),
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

  const lapsedDuringSession = new Set<string>();
  const sessionSamplesByCard = new Map<
    string,
    {
      mode: ActiveDrillMode;
      position: FretPosition;
      samples: number[];
    }
  >();
  for (const attempt of session.attempts) {
    const key = `${attempt.mode}:${positionKey(attempt.position)}`;
    if (!attempt.correct) {
      lapsedDuringSession.add(key);
      continue;
    }
    if (attempt.inSessionLapsed || lapsedDuringSession.has(key)) {
      continue;
    }
    const sample = validResponseMs(attempt);
    if (sample === null) {
      continue;
    }
    const existing = sessionSamplesByCard.get(key);
    if (existing) {
      existing.samples.push(sample);
    } else {
      sessionSamplesByCard.set(key, {
        mode: attempt.mode,
        position: attempt.position,
        samples: [sample],
      });
    }
  }
  const pairedDeltas: number[] = [];
  for (const entry of sessionSamplesByCard.values()) {
    const priorCard = getCardFromState(
      beforeProgress,
      entry.mode,
      entry.position,
    );
    if (priorCard && priorCard.ewmaResponseMs !== null) {
      const cardMedian = computeMedian(entry.samples);
      if (cardMedian !== null) {
        pairedDeltas.push(Math.round(cardMedian - priorCard.ewmaResponseMs));
      }
    }
  }
  const medianSpeedDeltaMs = computeMedian(pairedDeltas);

  const beforeMilestones = evaluateCraftMilestones(
    beforeProgress,
    nowMs,
    track,
  );
  const afterMilestones = evaluateCraftMilestones(afterProgress, nowMs, track);
  const unlockedMilestoneIds = afterMilestones
    .filter(
      (after, idx) => after.earned && !(beforeMilestones[idx]?.earned ?? false),
    )
    .map((item) => item.id);

  let cleanSweepRounds = 0;
  if (session.drillKind === 'one-note-sweep') {
    const byRound = new Map<number, { count: number; allCorrect: boolean }>();
    for (const attempt of session.attempts) {
      if (attempt.sweepRoundIndex === undefined) {
        continue;
      }
      const entry = byRound.get(attempt.sweepRoundIndex) ?? {
        count: 0,
        allCorrect: true,
      };
      byRound.set(attempt.sweepRoundIndex, {
        count: entry.count + 1,
        allCorrect: entry.allCorrect && attempt.correct,
      });
    }
    for (const entry of byRound.values()) {
      if (entry.count >= 6 && entry.allCorrect) {
        cleanSweepRounds += 1;
      }
    }
  }

  const beforeChapter =
    session.chapterId !== null
      ? (beforeTrack.find((item) => item.chapter.id === session.chapterId) ??
        null)
      : null;
  const afterChapter =
    session.chapterId !== null
      ? (afterTrack.find((item) => item.chapter.id === session.chapterId) ??
        null)
      : null;
  const beforeNextEntry =
    session.chapterId !== null
      ? (beforeTrack.find((item) =>
          item.chapter.prerequisites.includes(session.chapterId!),
        ) ?? null)
      : null;
  const nextEntry =
    session.chapterId !== null
      ? (afterTrack.find((item) =>
          item.chapter.prerequisites.includes(session.chapterId!),
        ) ?? null)
      : null;
  const omitChapterProgress =
    (session.kind === 'test-out' && !testOutPassed) ||
    (session.kind === 'tune-up' &&
      beforeChapter !== null &&
      afterChapter !== null &&
      beforeChapter.familiarCount === afterChapter.familiarCount &&
      beforeChapter.learningCount === afterChapter.learningCount &&
      (beforeNextEntry === null || beforeNextEntry.unlocked));
  const chapterProgress: SessionChapterProgress | undefined =
    beforeChapter && afterChapter && !omitChapterProgress
      ? {
          chapterId: afterChapter.chapter.id,
          totalPositions: afterChapter.totalPositions,
          unlockTarget: getChapterUnlockTarget(afterChapter.totalPositions),
          beforeFamiliarCount: beforeChapter.familiarCount,
          familiarCount: afterChapter.familiarCount,
          learningCount: afterChapter.learningCount,
          fluentCount: afterChapter.fluentCount,
          masteredCount: afterChapter.masteredCount,
          nextChapterId: nextEntry?.chapter.id ?? null,
          beforeNextChapterUnlocked: beforeNextEntry?.unlocked ?? false,
          nextChapterUnlocked: nextEntry?.unlocked ?? false,
        }
      : undefined;

  return {
    kind: session.kind,
    chapterId: session.chapterId,
    totalPrompts,
    firstTryCorrect,
    accuracy,
    medianResponseMs,
    medianSpeedDeltaMs,
    leveledUp,
    weakestPositions,
    testOutPassed,
    unlockedChapterIds,
    ...(unlockedMilestoneIds.length > 0 ? { unlockedMilestoneIds } : {}),
    ...(cleanSweepRounds > 0 ? { cleanSweepRounds } : {}),
    ...(chapterProgress ? { chapterProgress } : {}),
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
