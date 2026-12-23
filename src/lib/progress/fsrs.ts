import {
  getNoteAt,
  isAccidental,
  type AccidentalPreference,
  type FretPosition,
} from '$lib/music';
import type {
  ActiveDrillMode,
  AttemptInputSource,
  RecallSpeedCue,
} from '$lib/practice';
import {
  progressItemKey,
  type AccidentalExposure,
  type CardProgress,
  type FsrsRating,
} from './types';

export const MS_PER_DAY = 86_400_000;
export const DISTRACTION_CUTOFF_MS = 15_000;
export const EWMA_MAX_RESPONSE_MS = 10_000;
export const EWMA_ALPHA = 0.35;
export const RECENT_WINDOW_SIZE = 6;
export const TOUCH_EASY_MS = 1_800;
export const TOUCH_GOOD_MS = 3_500;
export const NAME_NOTE_LATENCY_OFFSET_MS = 400;
export const MIC_LATENCY_OFFSET_MS = 500;

export interface SpeedBudget {
  readonly easyMs: number;
  readonly goodMs: number;
}

const SAME_DAY_THRESHOLD_DAYS = 0.5;
const MIN_STABILITY_DAYS = 0.15;
const MAX_STABILITY_DAYS = 365;

/** Conservative initial stability (days) per rating [Again, Hard, Good, Easy]. */
const INITIAL_STABILITY_DAYS: Readonly<Record<FsrsRating, number>> = {
  1: 0.25,
  2: 0.75,
  3: 2.0,
  4: 5.0,
};

/** Standard FSRS-5 default DSR parameters (w4..w16). */
const W_D0 = 7.1949;
const W_D_EXP = 0.5345;
const W_D_DELTA = 1.4604;
const W_D_REVERT = 0.0046;
const W_S_RECALL_EXP = 1.54575;
const W_S_RECALL_D = 0.1192;
const W_S_RECALL_R = 1.01925;
const W_S_LAPSE_BASE = 1.9395;
const W_S_LAPSE_D = 0.11;
const W_S_LAPSE_S = 0.29605;
const W_S_LAPSE_R = 2.2698;
const W_HARD_PENALTY = 0.2315;
const W_EASY_BONUS = 2.9898;

export interface AttemptGrade {
  readonly rating: FsrsRating;
  readonly distracted: boolean;
}

export interface UpdateCardInput {
  readonly correct: boolean;
  readonly responseMs: number;
  readonly timestampMs: number;
  readonly inputSource?: AttemptInputSource;
  readonly accidental?: AccidentalPreference;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function initialDifficulty(rating: FsrsRating): number {
  return clamp(W_D0 - Math.exp(W_D_EXP * (rating - 1)) + 1, 1, 10);
}

function nextDifficulty(current: number, rating: FsrsRating): number {
  const deltaD = -W_D_DELTA * (rating - 3);
  const damping = deltaD > 0 ? (10 - current) / 9 : (current - 1) / 9;
  const damped = current + deltaD * damping;
  const meanReverted =
    W_D_REVERT * initialDifficulty(4) + (1 - W_D_REVERT) * damped;
  return clamp(meanReverted, 1, 10);
}

export function normalizeResponseMs(
  responseMs: number,
  inputSource: AttemptInputSource = 'touch',
): number {
  if (!Number.isFinite(responseMs) || responseMs <= 0) {
    return 0;
  }
  if (inputSource === 'mic') {
    return Math.max(0, responseMs - MIC_LATENCY_OFFSET_MS);
  }
  return responseMs;
}

export function getSpeedBudget(
  mode: ActiveDrillMode = 'find-fret',
  inputSource: AttemptInputSource = 'touch',
): SpeedBudget {
  const modeOffset = mode === 'name-note' ? NAME_NOTE_LATENCY_OFFSET_MS : 0;
  const inputOffset = inputSource === 'mic' ? MIC_LATENCY_OFFSET_MS : 0;
  return {
    easyMs: TOUCH_EASY_MS + modeOffset + inputOffset,
    goodMs: TOUCH_GOOD_MS + modeOffset + inputOffset,
  };
}

export function gradeAttempt(
  correct: boolean,
  responseMs: number,
  inputSource: AttemptInputSource = 'touch',
  mode: ActiveDrillMode = 'find-fret',
): AttemptGrade {
  if (!correct) {
    return { rating: 1, distracted: false };
  }
  if (!Number.isFinite(responseMs) || responseMs > DISTRACTION_CUTOFF_MS) {
    return { rating: 3, distracted: true };
  }
  const budget = getSpeedBudget(mode, inputSource);
  const safeResponseMs = Math.max(0, responseMs);
  if (safeResponseMs <= budget.easyMs) {
    return { rating: 4, distracted: false };
  }
  if (safeResponseMs <= budget.goodMs) {
    return { rating: 3, distracted: false };
  }
  return { rating: 2, distracted: false };
}

export function buildRecallSpeedCue(
  responseMs: number,
  mode: ActiveDrillMode,
  inputSource: AttemptInputSource = 'touch',
): RecallSpeedCue | null {
  const { rating, distracted } = gradeAttempt(
    true,
    responseMs,
    inputSource,
    mode,
  );
  if (distracted) {
    return null;
  }
  const pace = rating === 4 ? 'instant' : rating === 3 ? 'steady' : 'slow';
  return {
    responseMs: Math.round(normalizeResponseMs(responseMs, inputSource)),
    pace,
  };
}

/** FSRS-5 power forgetting curve: returns exactly 0.9 at elapsed === stability. */
export function computeRetrievability(
  elapsedDays: number,
  stabilityDays: number,
): number {
  if (!Number.isFinite(stabilityDays) || stabilityDays <= 0) {
    return 0;
  }
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) {
    return 1;
  }
  return Math.pow(1 + (19 / 81) * (elapsedDays / stabilityDays), -0.5);
}

function nextSameDayStability(stability: number, rating: FsrsRating): number {
  if (rating === 1) {
    return Math.max(MIN_STABILITY_DAYS, Math.min(stability * 0.5, 4.0));
  }
  if (rating === 2) {
    return Math.max(0.25, stability);
  }
  if (rating === 3) {
    return Math.min(stability * 1.15, Math.max(stability, 3.5));
  }
  return Math.min(stability * 1.25, Math.max(stability, 6.0));
}

function nextCrossDayStability(
  stability: number,
  difficulty: number,
  retrievability: number,
  rating: FsrsRating,
): number {
  if (rating === 1) {
    const postLapse =
      W_S_LAPSE_BASE *
      Math.pow(difficulty, -W_S_LAPSE_D) *
      (Math.pow(stability + 1, W_S_LAPSE_S) - 1) *
      Math.exp(W_S_LAPSE_R * (1 - retrievability));
    return clamp(postLapse, MIN_STABILITY_DAYS, stability);
  }

  const hardPenalty = rating === 2 ? W_HARD_PENALTY : 1;
  const easyBonus = rating === 4 ? W_EASY_BONUS : 1;
  const growth =
    Math.exp(W_S_RECALL_EXP) *
    (11 - difficulty) *
    Math.pow(stability, -W_S_RECALL_D) *
    (Math.exp(W_S_RECALL_R * (1 - retrievability)) - 1) *
    hardPenalty *
    easyBonus;
  return clamp(stability * (1 + growth), stability, MAX_STABILITY_DAYS);
}

export function updateCardProgress(
  existing: CardProgress | undefined,
  mode: ActiveDrillMode,
  position: FretPosition,
  input: UpdateCardInput,
): CardProgress {
  const inputSource = input.inputSource ?? 'touch';
  const safeTimestampMs =
    Number.isFinite(input.timestampMs) && input.timestampMs >= 0
      ? input.timestampMs
      : (existing?.lastReviewMs ?? 0);
  const { rating, distracted } = gradeAttempt(
    input.correct,
    input.responseMs,
    inputSource,
    mode,
  );
  const key = progressItemKey(mode, position);

  let stabilityDays: number;
  let difficulty: number;
  let reps: number;
  let lapses: number;

  if (!existing || existing.reps === 0) {
    stabilityDays = INITIAL_STABILITY_DAYS[rating];
    difficulty = initialDifficulty(rating);
    reps = 1;
    lapses = rating === 1 ? 1 : 0;
  } else {
    const elapsedDays = Math.max(
      0,
      (safeTimestampMs - existing.lastReviewMs) / MS_PER_DAY,
    );
    const lapsedSameDay =
      rating > 1 &&
      (existing.lastLapseMs !== undefined
        ? Math.max(0, (safeTimestampMs - existing.lastLapseMs) / MS_PER_DAY) <
          SAME_DAY_THRESHOLD_DAYS
        : existing.recentOutcomes.at(-1) === false);
    if (elapsedDays < SAME_DAY_THRESHOLD_DAYS && lapsedSameDay) {
      stabilityDays = existing.stabilityDays;
      difficulty = existing.difficulty;
    } else if (elapsedDays < SAME_DAY_THRESHOLD_DAYS) {
      difficulty = nextDifficulty(existing.difficulty, rating);
      stabilityDays = nextSameDayStability(existing.stabilityDays, rating);
    } else {
      difficulty = nextDifficulty(existing.difficulty, rating);
      const retrievability = computeRetrievability(
        elapsedDays,
        existing.stabilityDays,
      );
      stabilityDays = nextCrossDayStability(
        existing.stabilityDays,
        existing.difficulty,
        retrievability,
        rating,
      );
    }
    reps = existing.reps + 1;
    lapses = existing.lapses + (rating === 1 ? 1 : 0);
  }

  let ewmaResponseMs = existing?.ewmaResponseMs ?? null;
  if (input.correct && !distracted) {
    const clampedMs = Math.min(
      normalizeResponseMs(input.responseMs, inputSource),
      EWMA_MAX_RESPONSE_MS,
    );
    ewmaResponseMs =
      ewmaResponseMs === null
        ? Math.round(clampedMs)
        : Math.round(
            EWMA_ALPHA * clampedMs + (1 - EWMA_ALPHA) * ewmaResponseMs,
          );
  }

  const recentOutcomes = [
    ...(existing?.recentOutcomes ?? []),
    input.correct,
  ].slice(-RECENT_WINDOW_SIZE);

  let accidentalExposure: AccidentalExposure | undefined;
  if (
    mode === 'find-fret' &&
    isAccidental(getNoteAt(position.stringNumber, position.fret).pitchClass)
  ) {
    if (
      input.correct &&
      (input.accidental === 'sharp' || input.accidental === 'flat')
    ) {
      const prev = existing?.accidentalExposure ?? { sharp: 0, flat: 0 };
      accidentalExposure = {
        sharp: prev.sharp + (input.accidental === 'sharp' ? 1 : 0),
        flat: prev.flat + (input.accidental === 'flat' ? 1 : 0),
      };
    } else if (existing?.accidentalExposure) {
      accidentalExposure = existing.accidentalExposure;
    }
  }

  const lastLapseMs = rating === 1 ? safeTimestampMs : existing?.lastLapseMs;

  const card: CardProgress = {
    key,
    mode,
    position: {
      stringNumber: position.stringNumber,
      fret: position.fret,
    },
    stabilityDays,
    difficulty,
    lastReviewMs: safeTimestampMs,
    ...(lastLapseMs !== undefined ? { lastLapseMs } : {}),
    reps,
    lapses,
    ewmaResponseMs,
    recentOutcomes,
    ...(accidentalExposure ? { accidentalExposure } : {}),
  };
  return card;
}
