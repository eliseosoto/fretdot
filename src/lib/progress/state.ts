import { MAX_FRET, type FretPosition } from '$lib/music';
import type { AttemptEvent } from '$lib/practice';
import { updateCardProgress } from './fsrs';
import { recordDailyPractice } from './gamification';
import {
  PROGRESS_SCHEMA_VERSION,
  progressItemKey,
  type CardProgress,
  type ProgressItemKey,
  type ProgressState,
  type RecordAttemptOptions,
} from './types';

export function createEmptyProgressState(nowMs = 0): ProgressState {
  return {
    version: PROGRESS_SCHEMA_VERSION,
    cards: {},
    unlockedChapterIds: [],
    testedOutChapterIds: [],
    seenLessonChapterIds: [],
    totalSessionsCompleted: 0,
    updatedAtMs: nowMs,
  };
}

function nextUpdatedAt(currentMs: number, candidateMs: number): number {
  return Number.isFinite(candidateMs) && candidateMs >= 0
    ? Math.max(currentMs, candidateMs)
    : currentMs;
}

function resolveAttemptPositions(
  event: AttemptEvent,
  options: RecordAttemptOptions,
): FretPosition[] {
  if (event.mode === 'name-note') {
    return [event.targetPosition];
  }

  const primary = event.correct ? event.tappedPosition : event.targetPosition;
  const positions: FretPosition[] = [primary];

  if (options.mirrorOpenOctave) {
    if (primary.fret === 0) {
      positions.push({ stringNumber: primary.stringNumber, fret: MAX_FRET });
    } else if (primary.fret === MAX_FRET) {
      positions.push({ stringNumber: primary.stringNumber, fret: 0 });
    }
  }

  const seen = new Set<ProgressItemKey>();
  const unique: FretPosition[] = [];
  for (const position of positions) {
    const key = progressItemKey(event.mode, position);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(position);
    }
  }
  return unique;
}

export function recordProgressAttempt(
  state: ProgressState,
  event: AttemptEvent,
  options: RecordAttemptOptions = {},
): ProgressState {
  if (!event.firstAttempt) {
    return state;
  }

  const positions = resolveAttemptPositions(event, options);
  const nextCards: Record<ProgressItemKey, CardProgress> = { ...state.cards };

  for (const position of positions) {
    const key = progressItemKey(event.mode, position);
    nextCards[key] = updateCardProgress(nextCards[key], event.mode, position, {
      correct: event.correct,
      responseMs: event.responseMs,
      timestampMs: event.timestampMs,
      inputSource: event.inputSource,
      accidental: event.mode === 'find-fret' ? event.accidental : undefined,
    });
  }

  const nextDaily = recordDailyPractice(
    state.dailyPractice,
    event.timestampMs,
    1,
  );

  return {
    ...state,
    cards: nextCards,
    ...(nextDaily ? { dailyPractice: nextDaily } : {}),
    updatedAtMs: nextUpdatedAt(state.updatedAtMs, event.timestampMs),
  };
}

export function markChapterTestedOut(
  state: ProgressState,
  chapterId: string,
  nowMs: number,
): ProgressState {
  if (state.testedOutChapterIds.includes(chapterId)) {
    return state;
  }
  return {
    ...state,
    testedOutChapterIds: [...state.testedOutChapterIds, chapterId],
    updatedAtMs: nextUpdatedAt(state.updatedAtMs, nowMs),
  };
}

export function markLessonSeen(
  state: ProgressState,
  chapterId: string,
  nowMs: number,
): ProgressState {
  if (state.seenLessonChapterIds.includes(chapterId)) {
    return state;
  }
  return {
    ...state,
    seenLessonChapterIds: [...state.seenLessonChapterIds, chapterId],
    updatedAtMs: nextUpdatedAt(state.updatedAtMs, nowMs),
  };
}

export function recordCompletedSession(
  state: ProgressState,
  nowMs: number,
): ProgressState {
  return {
    ...state,
    totalSessionsCompleted: state.totalSessionsCompleted + 1,
    updatedAtMs: nextUpdatedAt(state.updatedAtMs, nowMs),
  };
}
