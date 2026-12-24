import {
  MAX_FRET,
  STANDARD_TUNING,
  positionKey,
  type FretPosition,
} from '$lib/music';
import type { ActiveDrillMode } from '$lib/practice';
import {
  MS_PER_DAY,
  NAME_NOTE_LATENCY_OFFSET_MS,
  RECENT_WINDOW_SIZE,
  computeRetrievability,
} from './fsrs';
import {
  progressItemKey,
  type CardProgress,
  type CellMastery,
  type HeatmapModeFilter,
  type MasteryTier,
  type NeckMasterySummary,
  type ProgressState,
} from './types';

export const DUE_RETRIEVABILITY_THRESHOLD = 0.85;
export const FAMILIAR_MIN_REPS = 2;
export const FAMILIAR_MIN_ACCURACY = 0.8;
export const FLUENT_MIN_REPS = 3;
export const FLUENT_MIN_ACCURACY = 0.8;
export const FLUENT_MAX_RESPONSE_MS = 2_500;
export const FLUENT_MIN_STABILITY_DAYS = 3;
export const MASTERED_MIN_REPS = 5;
export const MASTERED_MIN_ACCURACY = 0.85;
export const MASTERED_MAX_RESPONSE_MS = 1_800;
export const MASTERED_MIN_STABILITY_DAYS = 14;

export const MASTERY_TIER_RANK: Readonly<Record<MasteryTier, number>> = {
  unseen: 0,
  learning: 1,
  familiar: 2,
  fluent: 3,
  mastered: 4,
};

export interface WeakPositionsOptions {
  readonly filter?: HeatmapModeFilter;
  readonly nowMs?: number;
  readonly limit?: number;
  readonly allowedPositions?: readonly FretPosition[];
}

export function getRecentAccuracy(
  card: CardProgress | undefined,
): number | null {
  if (!card || card.recentOutcomes.length === 0) {
    return null;
  }
  let hits = 0;
  for (const ok of card.recentOutcomes) {
    if (ok) {
      hits += 1;
    }
  }
  return hits / card.recentOutcomes.length;
}

export function getCardRetrievability(
  card: CardProgress | undefined,
  nowMs: number,
): number {
  if (!card || card.reps === 0) {
    return 0;
  }
  const elapsedDays = Math.max(0, (nowMs - card.lastReviewMs) / MS_PER_DAY);
  return computeRetrievability(elapsedDays, card.stabilityDays);
}

export function isCardDue(
  card: CardProgress | undefined,
  nowMs: number,
): boolean {
  if (!card || card.reps === 0) {
    return false;
  }
  if (card.recentOutcomes.at(-1) === false) {
    return true;
  }
  return getCardRetrievability(card, nowMs) < DUE_RETRIEVABILITY_THRESHOLD;
}

export function getCardMasteryTier(
  card: CardProgress | undefined,
): MasteryTier {
  if (!card || card.reps === 0) {
    return 'unseen';
  }
  const accuracy = getRecentAccuracy(card) ?? 0;
  const ewma = card.ewmaResponseMs;
  const modeOffset =
    card.mode === 'name-note' ? NAME_NOTE_LATENCY_OFFSET_MS : 0;

  if (
    card.reps >= MASTERED_MIN_REPS &&
    accuracy >= MASTERED_MIN_ACCURACY &&
    ewma !== null &&
    ewma <= MASTERED_MAX_RESPONSE_MS + modeOffset &&
    card.stabilityDays >= MASTERED_MIN_STABILITY_DAYS
  ) {
    return 'mastered';
  }

  if (
    card.reps >= FLUENT_MIN_REPS &&
    accuracy >= FLUENT_MIN_ACCURACY &&
    ewma !== null &&
    ewma <= FLUENT_MAX_RESPONSE_MS + modeOffset &&
    card.stabilityDays >= FLUENT_MIN_STABILITY_DAYS
  ) {
    return 'fluent';
  }

  if (card.reps >= FAMILIAR_MIN_REPS && accuracy >= FAMILIAR_MIN_ACCURACY) {
    return 'familiar';
  }

  return 'learning';
}

export function minMasteryTier(a: MasteryTier, b: MasteryTier): MasteryTier {
  return MASTERY_TIER_RANK[a] <= MASTERY_TIER_RANK[b] ? a : b;
}

export function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? low;
  return Math.round((low + high) / 2);
}

export function getCardFromState(
  state: ProgressState,
  mode: 'find-fret' | 'name-note',
  position: FretPosition,
): CardProgress | undefined {
  const key = progressItemKey(mode, position);
  return Object.hasOwn(state.cards, key) ? state.cards[key] : undefined;
}

function isCleanPracticedCard(card: CardProgress | undefined): boolean {
  if (!card || card.reps === 0 || card.recentOutcomes.length === 0) {
    return false;
  }
  if (!card.recentOutcomes.every(Boolean)) {
    return false;
  }
  return card.lapses === 0 || card.recentOutcomes.length >= RECENT_WINDOW_SIZE;
}

export function getCellMastery(
  state: ProgressState,
  position: FretPosition,
  filter: HeatmapModeFilter,
  nowMs: number,
): CellMastery {
  const findCard = getCardFromState(state, 'find-fret', position);
  const nameCard = getCardFromState(state, 'name-note', position);
  const findTier = getCardMasteryTier(findCard);
  const nameTier = getCardMasteryTier(nameCard);

  if (filter === 'find-fret') {
    return {
      position,
      tier: findTier,
      isDue: isCardDue(findCard, nowMs),
      findTier,
      nameTier,
      accuracy: getRecentAccuracy(findCard),
      ewmaResponseMs: findCard?.ewmaResponseMs ?? null,
      reps: findCard?.reps ?? 0,
    };
  }

  if (filter === 'name-note') {
    return {
      position,
      tier: nameTier,
      isDue: isCardDue(nameCard, nowMs),
      findTier,
      nameTier,
      accuracy: getRecentAccuracy(nameCard),
      ewmaResponseMs: nameCard?.ewmaResponseMs ?? null,
      reps: nameCard?.reps ?? 0,
    };
  }

  let tier: MasteryTier;
  if (findTier === 'unseen' && nameTier === 'unseen') {
    tier = 'unseen';
  } else if (findTier !== 'unseen' && nameTier !== 'unseen') {
    const findRank = MASTERY_TIER_RANK[findTier];
    const nameRank = MASTERY_TIER_RANK[nameTier];
    if (findRank === nameRank) {
      tier =
        findTier === 'learning' &&
        isCleanPracticedCard(findCard) &&
        isCleanPracticedCard(nameCard)
          ? 'familiar'
          : findTier;
    } else {
      const weakerTier = findRank < nameRank ? findTier : nameTier;
      const strongerTier = findRank > nameRank ? findTier : nameTier;
      const weakerCard = findRank < nameRank ? findCard : nameCard;
      if (
        weakerCard !== undefined &&
        weakerCard.reps < FLUENT_MIN_REPS &&
        isCleanPracticedCard(weakerCard)
      ) {
        tier = minMasteryTier(strongerTier, 'fluent');
      } else {
        tier = weakerTier;
      }
    }
  } else {
    const practicedTier = findTier !== 'unseen' ? findTier : nameTier;
    tier = minMasteryTier(practicedTier, 'fluent');
  }

  const outcomes: boolean[] = [];
  if (findCard) {
    outcomes.push(...findCard.recentOutcomes);
  }
  if (nameCard) {
    outcomes.push(...nameCard.recentOutcomes);
  }
  const accuracy =
    outcomes.length === 0
      ? null
      : outcomes.filter(Boolean).length / outcomes.length;

  const ewmaValues: number[] = [];
  if (findCard && findCard.ewmaResponseMs !== null) {
    ewmaValues.push(findCard.ewmaResponseMs);
  }
  if (nameCard && nameCard.ewmaResponseMs !== null) {
    ewmaValues.push(nameCard.ewmaResponseMs);
  }
  const ewmaResponseMs =
    ewmaValues.length === 0
      ? null
      : Math.round(
          ewmaValues.reduce((sum, value) => sum + value, 0) / ewmaValues.length,
        );

  return {
    position,
    tier,
    isDue: isCardDue(findCard, nowMs) || isCardDue(nameCard, nowMs),
    findTier,
    nameTier,
    accuracy,
    ewmaResponseMs,
    reps: (findCard?.reps ?? 0) + (nameCard?.reps ?? 0),
  };
}

export function getAllCellMasteries(
  state: ProgressState,
  filter: HeatmapModeFilter,
  nowMs: number,
): CellMastery[] {
  const cells: CellMastery[] = [];
  for (const spec of STANDARD_TUNING) {
    for (let fret = 0; fret <= MAX_FRET; fret += 1) {
      cells.push(
        getCellMastery(
          state,
          { stringNumber: spec.stringNumber, fret },
          filter,
          nowMs,
        ),
      );
    }
  }
  return cells;
}

export function getNeckMasterySummary(
  state: ProgressState,
  filter: HeatmapModeFilter,
  nowMs: number,
): NeckMasterySummary {
  const cells = getAllCellMasteries(state, filter, nowMs);
  let unseen = 0;
  let learning = 0;
  let familiar = 0;
  let fluent = 0;
  let mastered = 0;
  let dueCount = 0;
  let practicedCount = 0;
  const responseSamples: number[] = [];
  let outcomeHits = 0;
  let outcomeTotal = 0;

  for (const cell of cells) {
    if (cell.tier === 'unseen') {
      unseen += 1;
    } else if (cell.tier === 'learning') {
      learning += 1;
    } else if (cell.tier === 'familiar') {
      familiar += 1;
    } else if (cell.tier === 'fluent') {
      fluent += 1;
    } else {
      mastered += 1;
    }

    if (cell.isDue) {
      dueCount += 1;
    }
    if (cell.reps > 0) {
      practicedCount += 1;
    }
    if (cell.ewmaResponseMs !== null) {
      responseSamples.push(cell.ewmaResponseMs);
    }

    if (filter === 'find-fret' || filter === 'name-note') {
      const card = getCardFromState(state, filter, cell.position);
      if (card) {
        outcomeTotal += card.recentOutcomes.length;
        outcomeHits += card.recentOutcomes.filter(Boolean).length;
      }
    } else {
      const findCard = getCardFromState(state, 'find-fret', cell.position);
      const nameCard = getCardFromState(state, 'name-note', cell.position);
      if (findCard) {
        outcomeTotal += findCard.recentOutcomes.length;
        outcomeHits += findCard.recentOutcomes.filter(Boolean).length;
      }
      if (nameCard) {
        outcomeTotal += nameCard.recentOutcomes.length;
        outcomeHits += nameCard.recentOutcomes.filter(Boolean).length;
      }
    }
  }

  return {
    unseen,
    learning,
    familiar,
    fluent,
    mastered,
    dueCount,
    practicedCount,
    totalCells: cells.length,
    overallAccuracy: outcomeTotal === 0 ? null : outcomeHits / outcomeTotal,
    medianResponseMs: computeMedian(responseSamples),
  };
}

/**
 * Returns the skill direction lagging by at least two mastery tiers, if any.
 */
export function getLaggingDirection(
  cell: Pick<CellMastery, 'findTier' | 'nameTier'>,
): ActiveDrillMode | null {
  const findRank = MASTERY_TIER_RANK[cell.findTier];
  const nameRank = MASTERY_TIER_RANK[cell.nameTier];
  if (findRank - nameRank >= 2) {
    return 'name-note';
  }
  if (nameRank - findRank >= 2) {
    return 'find-fret';
  }
  return null;
}

export function calibratedEwmaResponseMs(
  cell: CellMastery,
  filter: HeatmapModeFilter,
  state: ProgressState,
): number | null {
  if (filter === 'find-fret') {
    return cell.ewmaResponseMs;
  }
  if (filter === 'name-note') {
    return cell.ewmaResponseMs === null
      ? null
      : Math.max(0, cell.ewmaResponseMs - NAME_NOTE_LATENCY_OFFSET_MS);
  }
  const findCard = getCardFromState(state, 'find-fret', cell.position);
  const nameCard = getCardFromState(state, 'name-note', cell.position);
  const samples: number[] = [];
  if (findCard && findCard.ewmaResponseMs !== null) {
    samples.push(findCard.ewmaResponseMs);
  }
  if (nameCard && nameCard.ewmaResponseMs !== null) {
    samples.push(
      Math.max(0, nameCard.ewmaResponseMs - NAME_NOTE_LATENCY_OFFSET_MS),
    );
  }
  if (samples.length === 0) {
    return null;
  }
  return samples.reduce((sum, value) => sum + value, 0) / samples.length;
}

function weaknessScore(
  cell: CellMastery,
  filter: HeatmapModeFilter,
  state: ProgressState,
): number {
  const tierPenalty = (4 - MASTERY_TIER_RANK[cell.tier]) * 20;
  const duePenalty = cell.isDue ? 25 : 0;
  const accuracyPenalty = cell.accuracy === null ? 0 : (1 - cell.accuracy) * 35;
  const calibratedSpeed = calibratedEwmaResponseMs(cell, filter, state);
  const speedPenalty =
    calibratedSpeed === null ? 0 : Math.min(20, calibratedSpeed / 300);
  const imbalanceBonus =
    filter === 'combined' && getLaggingDirection(cell) !== null ? 15 : 0;
  return (
    tierPenalty + duePenalty + accuracyPenalty + speedPenalty + imbalanceBonus
  );
}

export function getWeakPositions(
  state: ProgressState,
  options: WeakPositionsOptions = {},
): CellMastery[] {
  const filter = options.filter ?? 'combined';
  const nowMs = options.nowMs ?? Date.now();
  const limit = options.limit ?? 12;
  const allowedSet = options.allowedPositions
    ? new Set(options.allowedPositions.map((pos) => positionKey(pos)))
    : null;

  const cells = getAllCellMasteries(state, filter, nowMs).filter((cell) => {
    if (allowedSet && !allowedSet.has(positionKey(cell.position))) {
      return false;
    }
    return cell.reps > 0 && (cell.tier !== 'mastered' || cell.isDue);
  });

  cells.sort((a, b) => {
    const scoreDiff =
      weaknessScore(b, filter, state) - weaknessScore(a, filter, state);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    if (a.position.stringNumber !== b.position.stringNumber) {
      return b.position.stringNumber - a.position.stringNumber;
    }
    return a.position.fret - b.position.fret;
  });

  return limit >= 0 ? cells.slice(0, limit) : cells;
}
