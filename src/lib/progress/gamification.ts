import { positionKey, type FretPosition } from '$lib/music';
import { DEFAULT_CURRICULUM_TRACK, getChapterById } from './curriculum';
import { MASTERY_TIER_RANK, getCardFromState, getCellMastery } from './mastery';
import type {
  CraftMilestoneId,
  CraftMilestoneProgress,
  CurriculumTrack,
  DailyPracticeDot,
  ProgressState,
  RollingRhythmSummary,
  SpeedBand,
} from './types';

export const SPEED_CRISP_MAX_MS = 1_300;
export const SPEED_STEADY_MAX_MS = 2_000;
export const SPEED_HESITANT_MAX_MS = 2_500;
export const DAILY_PRACTICE_RETENTION_DAYS = 90;
export const DAILY_PRACTICE_MAX_COUNT = 10_000;
export const BASS_SUB_1500_MS = 1_500;
export const FULL_NECK_SUB_2S_MS = 2_000;

export const CRAFT_MILESTONE_IDS: readonly CraftMilestoneId[] = [
  'open-anchors',
  'bass-sub-1500',
  'b-string-fluent',
  'enharmonic-bilingual',
  'full-neck-naturals',
  'full-neck-sub-2s',
];

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getSpeedBand(ewmaResponseMs: number | null): SpeedBand {
  if (ewmaResponseMs === null || !Number.isFinite(ewmaResponseMs)) {
    return 'none';
  }
  if (ewmaResponseMs < SPEED_CRISP_MAX_MS) {
    return 'crisp';
  }
  if (ewmaResponseMs <= SPEED_STEADY_MAX_MS) {
    return 'steady';
  }
  if (ewmaResponseMs <= SPEED_HESITANT_MAX_MS) {
    return 'hesitant';
  }
  return 'slow';
}

export function toLocalDateKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date | null {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function dayNumberLocal(date: Date): number {
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000,
  );
}

export function recordDailyPractice(
  current: Readonly<Record<string, number>> | undefined,
  timestampMs: number,
  delta = 1,
): Readonly<Record<string, number>> | undefined {
  if (
    !Number.isFinite(timestampMs) ||
    timestampMs <= 0 ||
    !Number.isFinite(delta) ||
    delta <= 0
  ) {
    return current;
  }
  const todayKey = toLocalDateKey(timestampMs);
  const todayDate = parseLocalDateKey(todayKey);
  if (!todayDate) {
    return current;
  }
  const todayNum = dayNumberLocal(todayDate);
  const next: Record<string, number> = {};

  if (current) {
    for (const key of Object.keys(current)) {
      if (!Object.hasOwn(current, key)) {
        continue;
      }
      const parsed = parseLocalDateKey(key);
      const value = current[key];
      if (!parsed || typeof value !== 'number' || !Number.isFinite(value)) {
        continue;
      }
      const ageDays = todayNum - dayNumberLocal(parsed);
      if (ageDays >= 0 && ageDays <= DAILY_PRACTICE_RETENTION_DAYS - 1) {
        const clamped = Math.min(
          DAILY_PRACTICE_MAX_COUNT,
          Math.max(1, Math.trunc(value)),
        );
        next[key] = clamped;
      } else if (ageDays < 0) {
        // Keep slightly future-dated keys intact rather than silently discarding.
        next[key] = Math.min(
          DAILY_PRACTICE_MAX_COUNT,
          Math.max(1, Math.trunc(value)),
        );
      }
    }
  }

  const prev = Object.hasOwn(next, todayKey) ? (next[todayKey] ?? 0) : 0;
  next[todayKey] = Math.min(
    DAILY_PRACTICE_MAX_COUNT,
    prev + Math.max(1, Math.trunc(delta)),
  );
  return next;
}

function dailyPracticeLevel(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) {
    return 0;
  }
  if (count < 10) {
    return 1;
  }
  if (count < 25) {
    return 2;
  }
  return 3;
}

export function buildRollingRhythm(
  state: ProgressState,
  nowMs: number,
  dayCount = 28,
): RollingRhythmSummary {
  const safeDays = Math.max(7, Math.trunc(dayCount));
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  const anchor = new Date(safeNow);
  const daily = state.dailyPractice;
  const days: DailyPracticeDot[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() - offset,
      12,
      0,
      0,
      0,
    );
    const dateKey = toLocalDateKey(cursor.getTime());
    const rawCount =
      daily && Object.hasOwn(daily, dateKey) ? (daily[dateKey] ?? 0) : 0;
    const count =
      typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > 0
        ? Math.trunc(rawCount)
        : 0;
    days.push({
      dateKey,
      count,
      level: dailyPracticeLevel(count),
      isToday: offset === 0,
    });
  }

  const activeDaysLast7 = days.slice(-7).filter((dot) => dot.count > 0).length;
  const activeDaysLast28 = days.filter((dot) => dot.count > 0).length;
  const practicedToday = (days.at(-1)?.count ?? 0) > 0;

  return {
    days,
    activeDaysLast7,
    activeDaysLast28,
    practicedToday,
  };
}

function collectChapterPositions(
  chapterIds: readonly string[],
  track: CurriculumTrack,
): FretPosition[] {
  const seen = new Set<string>();
  const positions: FretPosition[] = [];
  for (const id of chapterIds) {
    const chapter = getChapterById(id, track);
    if (!chapter) {
      continue;
    }
    for (const pos of chapter.positions) {
      const key = positionKey(pos);
      if (!seen.has(key)) {
        seen.add(key);
        positions.push(pos);
      }
    }
  }
  return positions;
}

export function evaluateCraftMilestones(
  state: ProgressState,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): CraftMilestoneProgress[] {
  const countMatching = (
    positions: readonly FretPosition[],
    predicate: (pos: FretPosition) => boolean,
  ): { current: number; total: number } => {
    let current = 0;
    for (const pos of positions) {
      if (predicate(pos)) {
        current += 1;
      }
    }
    return { current, total: positions.length };
  };

  const makeEntry = (
    id: CraftMilestoneId,
    positions: readonly FretPosition[],
    predicate: (pos: FretPosition) => boolean,
  ): CraftMilestoneProgress => {
    const { current, total } = countMatching(positions, predicate);
    return { id, current, total, earned: total > 0 && current >= total };
  };

  const openAnchors = collectChapterPositions(
    ['open-octaves', 'fret-landmarks'],
    track,
  );
  const bassStrings = collectChapterPositions(
    ['string-6-naturals', 'string-5-naturals', 'string-4-octaves'],
    track,
  );
  const bString = collectChapterPositions(['string-2-naturals'], track);
  const bassAccidentals = collectChapterPositions(['bass-accidentals'], track);
  const fullNeckNaturals = collectChapterPositions(
    ['full-neck-naturals'],
    track,
  );
  const fullChromatic = collectChapterPositions(['full-chromatic'], track);

  return [
    makeEntry('open-anchors', openAnchors, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      return MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.familiar;
    }),
    makeEntry('bass-sub-1500', bassStrings, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      return (
        MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.familiar &&
        cell.ewmaResponseMs !== null &&
        cell.ewmaResponseMs <= BASS_SUB_1500_MS
      );
    }),
    makeEntry('b-string-fluent', bString, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      return MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.fluent;
    }),
    makeEntry('enharmonic-bilingual', bassAccidentals, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      const findCard = getCardFromState(state, 'find-fret', pos);
      const exp = findCard?.accidentalExposure;
      return (
        MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.familiar &&
        exp !== undefined &&
        exp.sharp >= 1 &&
        exp.flat >= 1
      );
    }),
    makeEntry('full-neck-naturals', fullNeckNaturals, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      return MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.fluent;
    }),
    makeEntry('full-neck-sub-2s', fullChromatic, (pos) => {
      const cell = getCellMastery(state, pos, 'combined', nowMs);
      return (
        MASTERY_TIER_RANK[cell.tier] >= MASTERY_TIER_RANK.familiar &&
        cell.ewmaResponseMs !== null &&
        cell.ewmaResponseMs <= FULL_NECK_SUB_2S_MS
      );
    }),
  ];
}
