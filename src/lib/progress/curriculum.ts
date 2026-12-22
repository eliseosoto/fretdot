import {
  MAX_FRET,
  STANDARD_TUNING,
  getNoteAt,
  isAccidental,
  isNatural,
  positionKey,
  type FretPosition,
  type GuitarStringNumber,
} from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  resolveCandidateNotes,
  type AccidentalFilter,
  type DrillConfig,
} from '$lib/practice';
import {
  MASTERY_TIER_RANK,
  computeMedian,
  getCardFromState,
  getCellMastery,
} from './mastery';
import type {
  ChapterDefinition,
  ChapterProgressSummary,
  ChapterStatus,
  CurriculumTrack,
  MicroLessonHighlight,
  ProgressState,
} from './types';

export const DEFAULT_TRACK_ID = 'fretboard-path';
export const CHAPTER_UNLOCK_RATIO = 0.8;
export const CHAPTER_FLUENT_RATIO = 0.8;
export const CHAPTER_MASTERED_RATIO = 0.85;

export const DEFAULT_CHAPTER_IDS = [
  'open-landmarks',
  'string-6-naturals',
  'string-5-naturals',
  'string-4-octaves',
  'string-3-octaves',
  'strings-2-1-naturals',
  'full-neck-naturals',
  'bass-accidentals',
  'full-chromatic',
] as const;

export type DefaultChapterId = (typeof DEFAULT_CHAPTER_IDS)[number];

function positionsForStrings(
  strings: readonly GuitarStringNumber[],
  predicate: (stringNumber: GuitarStringNumber, fret: number) => boolean,
): FretPosition[] {
  const positions: FretPosition[] = [];
  for (const spec of STANDARD_TUNING) {
    if (!strings.includes(spec.stringNumber)) {
      continue;
    }
    for (let fret = 0; fret <= MAX_FRET; fret += 1) {
      if (predicate(spec.stringNumber, fret)) {
        positions.push({ stringNumber: spec.stringNumber, fret });
      }
    }
  }
  return positions;
}

const ALL_STRINGS: readonly GuitarStringNumber[] = STANDARD_TUNING.map(
  (spec) => spec.stringNumber,
);

const OPEN_LANDMARKS_POSITIONS = positionsForStrings(
  ALL_STRINGS,
  (stringNumber, fret) => {
    if (fret === 0 || fret === 5 || fret === MAX_FRET) {
      return true;
    }
    // Exclude string 2 fret 7 (F# accidental) so Chapter 1 stays strictly natural.
    return fret === 7 && stringNumber !== 2;
  },
);

const OPEN_LANDMARKS_HIGHLIGHTS: readonly MicroLessonHighlight[] =
  ALL_STRINGS.flatMap((stringNumber): MicroLessonHighlight[] => [
    { position: { stringNumber, fret: 5 }, role: 'anchor' },
    { position: { stringNumber, fret: MAX_FRET }, role: 'octave' },
  ]);

const NATURAL_POSITIONS = (
  strings: readonly GuitarStringNumber[],
): FretPosition[] =>
  positionsForStrings(strings, (stringNumber, fret) =>
    isNatural(getNoteAt(stringNumber, fret).pitchClass),
  );

const DEFAULT_CHAPTERS: readonly ChapterDefinition[] = [
  {
    id: 'open-landmarks',
    trackId: DEFAULT_TRACK_ID,
    order: 1,
    positions: OPEN_LANDMARKS_POSITIONS,
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: [],
    microLessonHighlights: OPEN_LANDMARKS_HIGHLIGHTS,
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'string-6-naturals',
    trackId: DEFAULT_TRACK_ID,
    order: 2,
    positions: NATURAL_POSITIONS([6]),
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: ['open-landmarks'],
    microLessonHighlights: [
      { position: { stringNumber: 6, fret: 0 }, role: 'anchor' },
      { position: { stringNumber: 6, fret: 1 }, role: 'target' },
      { position: { stringNumber: 6, fret: 7 }, role: 'anchor' },
      { position: { stringNumber: 6, fret: 8 }, role: 'target' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'string-5-naturals',
    trackId: DEFAULT_TRACK_ID,
    order: 3,
    positions: NATURAL_POSITIONS([5]),
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: ['string-6-naturals'],
    microLessonHighlights: [
      { position: { stringNumber: 5, fret: 2 }, role: 'anchor' },
      { position: { stringNumber: 5, fret: 3 }, role: 'target' },
      { position: { stringNumber: 5, fret: 7 }, role: 'anchor' },
      { position: { stringNumber: 5, fret: 8 }, role: 'target' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'string-4-octaves',
    trackId: DEFAULT_TRACK_ID,
    order: 4,
    positions: NATURAL_POSITIONS([4]),
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: ['string-5-naturals'],
    microLessonHighlights: [
      { position: { stringNumber: 6, fret: 3 }, role: 'anchor' },
      { position: { stringNumber: 4, fret: 5 }, role: 'octave' },
      { position: { stringNumber: 6, fret: 5 }, role: 'anchor' },
      { position: { stringNumber: 4, fret: 7 }, role: 'octave' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'string-3-octaves',
    trackId: DEFAULT_TRACK_ID,
    order: 5,
    positions: NATURAL_POSITIONS([3]),
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: ['string-4-octaves'],
    microLessonHighlights: [
      { position: { stringNumber: 5, fret: 3 }, role: 'anchor' },
      { position: { stringNumber: 3, fret: 5 }, role: 'octave' },
      { position: { stringNumber: 5, fret: 5 }, role: 'anchor' },
      { position: { stringNumber: 3, fret: 7 }, role: 'octave' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'strings-2-1-naturals',
    trackId: DEFAULT_TRACK_ID,
    order: 6,
    positions: NATURAL_POSITIONS([2, 1]),
    accidentalFilter: 'natural',
    drillKind: 'standard',
    prerequisites: ['string-3-octaves'],
    microLessonHighlights: [
      { position: { stringNumber: 4, fret: 7 }, role: 'anchor' },
      { position: { stringNumber: 2, fret: 10 }, role: 'octave' },
      { position: { stringNumber: 6, fret: 3 }, role: 'anchor' },
      { position: { stringNumber: 1, fret: 3 }, role: 'octave' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'full-neck-naturals',
    trackId: DEFAULT_TRACK_ID,
    order: 7,
    positions: NATURAL_POSITIONS(ALL_STRINGS),
    accidentalFilter: 'natural',
    drillKind: 'one-note-sweep',
    prerequisites: ['strings-2-1-naturals'],
    microLessonHighlights: [
      { position: { stringNumber: 6, fret: 8 }, role: 'target' },
      { position: { stringNumber: 5, fret: 3 }, role: 'target' },
      { position: { stringNumber: 4, fret: 10 }, role: 'target' },
      { position: { stringNumber: 3, fret: 5 }, role: 'target' },
      { position: { stringNumber: 2, fret: 1 }, role: 'target' },
      { position: { stringNumber: 1, fret: 8 }, role: 'target' },
    ],
    defaultSessionLength: 12,
    testOutLength: 10,
  },
  {
    id: 'bass-accidentals',
    trackId: DEFAULT_TRACK_ID,
    order: 8,
    positions: positionsForStrings([6, 5, 4], (stringNumber, fret) =>
      isAccidental(getNoteAt(stringNumber, fret).pitchClass),
    ),
    accidentalFilter: 'all',
    drillKind: 'standard',
    prerequisites: ['full-neck-naturals'],
    microLessonHighlights: [
      { position: { stringNumber: 6, fret: 2 }, role: 'target' },
      { position: { stringNumber: 5, fret: 9 }, role: 'target' },
      { position: { stringNumber: 4, fret: 4 }, role: 'target' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
  {
    id: 'full-chromatic',
    trackId: DEFAULT_TRACK_ID,
    order: 9,
    positions: positionsForStrings(ALL_STRINGS, () => true),
    accidentalFilter: 'all',
    drillKind: 'standard',
    prerequisites: ['bass-accidentals'],
    microLessonHighlights: [
      { position: { stringNumber: 6, fret: 0 }, role: 'anchor' },
      { position: { stringNumber: 6, fret: 5 }, role: 'anchor' },
      { position: { stringNumber: 6, fret: 7 }, role: 'anchor' },
      { position: { stringNumber: 6, fret: 12 }, role: 'octave' },
      { position: { stringNumber: 1, fret: 0 }, role: 'anchor' },
      { position: { stringNumber: 1, fret: 5 }, role: 'anchor' },
      { position: { stringNumber: 1, fret: 7 }, role: 'anchor' },
      { position: { stringNumber: 1, fret: 12 }, role: 'octave' },
    ],
    defaultSessionLength: 16,
    testOutLength: 10,
  },
];

export const DEFAULT_CURRICULUM_TRACK: CurriculumTrack = {
  id: DEFAULT_TRACK_ID,
  chapters: DEFAULT_CHAPTERS,
};

export function getChapterById(
  chapterId: string,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): ChapterDefinition | undefined {
  return track.chapters.find((chapter) => chapter.id === chapterId);
}

interface ChapterMetrics {
  readonly familiarCount: number;
  readonly fluentCount: number;
  readonly masteredCount: number;
  readonly dueCount: number;
  readonly accuracy: number | null;
  readonly medianResponseMs: number | null;
}

interface TrackEvalCaches {
  readonly metrics: Map<string, ChapterMetrics>;
  readonly satisfied: Map<string, boolean>;
  readonly unlocked: Map<string, boolean>;
}

function createTrackEvalCaches(): TrackEvalCaches {
  return {
    metrics: new Map(),
    satisfied: new Map(),
    unlocked: new Map(),
  };
}

function getChapterFamiliarMetrics(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  caches: TrackEvalCaches,
): ChapterMetrics {
  const cached = caches.metrics.get(chapter.id);
  if (cached) {
    return cached;
  }

  let familiarCount = 0;
  let fluentCount = 0;
  let masteredCount = 0;
  let dueCount = 0;
  let outcomeHits = 0;
  let outcomeTotal = 0;
  const responseSamples: number[] = [];

  for (const position of chapter.positions) {
    const cell = getCellMastery(state, position, 'combined', nowMs);
    const rank = MASTERY_TIER_RANK[cell.tier];
    if (rank >= MASTERY_TIER_RANK.familiar) {
      familiarCount += 1;
    }
    if (rank >= MASTERY_TIER_RANK.fluent) {
      fluentCount += 1;
    }
    if (rank >= MASTERY_TIER_RANK.mastered) {
      masteredCount += 1;
    }
    if (cell.isDue) {
      dueCount += 1;
    }
    if (cell.ewmaResponseMs !== null) {
      responseSamples.push(cell.ewmaResponseMs);
    }

    const findCard = getCardFromState(state, 'find-fret', position);
    const nameCard = getCardFromState(state, 'name-note', position);
    if (findCard) {
      outcomeTotal += findCard.recentOutcomes.length;
      outcomeHits += findCard.recentOutcomes.filter(Boolean).length;
    }
    if (nameCard) {
      outcomeTotal += nameCard.recentOutcomes.length;
      outcomeHits += nameCard.recentOutcomes.filter(Boolean).length;
    }
  }

  const metrics: ChapterMetrics = {
    familiarCount,
    fluentCount,
    masteredCount,
    dueCount,
    accuracy: outcomeTotal === 0 ? null : outcomeHits / outcomeTotal,
    medianResponseMs: computeMedian(responseSamples),
  };
  caches.metrics.set(chapter.id, metrics);
  return metrics;
}

function isChapterSatisfied(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  caches: TrackEvalCaches,
): boolean {
  const cached = caches.satisfied.get(chapter.id);
  if (cached !== undefined) {
    return cached;
  }
  const testedOut = state.testedOutChapterIds.includes(chapter.id);
  const metrics = getChapterFamiliarMetrics(state, chapter, nowMs, caches);
  const ratio =
    chapter.positions.length === 0
      ? 1
      : metrics.familiarCount / chapter.positions.length;
  const satisfied = testedOut || ratio >= CHAPTER_UNLOCK_RATIO;
  caches.satisfied.set(chapter.id, satisfied);
  return satisfied;
}

function isChapterUnlocked(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  track: CurriculumTrack,
  caches: TrackEvalCaches,
  visiting: Set<string> = new Set(),
): boolean {
  const cached = caches.unlocked.get(chapter.id);
  if (cached !== undefined) {
    return cached;
  }
  if (visiting.has(chapter.id)) {
    return false;
  }

  if (
    chapter.prerequisites.length === 0 ||
    state.unlockedChapterIds.includes(chapter.id) ||
    isChapterSatisfied(state, chapter, nowMs, caches)
  ) {
    caches.unlocked.set(chapter.id, true);
    return true;
  }

  visiting.add(chapter.id);
  const unlocked = chapter.prerequisites.every((prereqId) => {
    const prereq = getChapterById(prereqId, track);
    if (!prereq) {
      return true;
    }
    return (
      isChapterUnlocked(state, prereq, nowMs, track, caches, visiting) &&
      isChapterSatisfied(state, prereq, nowMs, caches)
    );
  });
  visiting.delete(chapter.id);
  caches.unlocked.set(chapter.id, unlocked);
  return unlocked;
}

function buildChapterProgress(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  track: CurriculumTrack,
  caches: TrackEvalCaches,
): ChapterProgressSummary {
  const totalPositions = chapter.positions.length;
  const metrics = getChapterFamiliarMetrics(state, chapter, nowMs, caches);
  const unlocked = isChapterUnlocked(state, chapter, nowMs, track, caches);
  const testedOut = state.testedOutChapterIds.includes(chapter.id);
  const lessonSeen = state.seenLessonChapterIds.includes(chapter.id);
  const familiarRatio =
    totalPositions === 0 ? 0 : metrics.familiarCount / totalPositions;
  const fluentRatio =
    totalPositions === 0 ? 0 : metrics.fluentCount / totalPositions;
  const masteredRatio =
    totalPositions === 0 ? 0 : metrics.masteredCount / totalPositions;

  let status: ChapterStatus;
  if (!unlocked) {
    status = 'locked';
  } else if (masteredRatio >= CHAPTER_MASTERED_RATIO) {
    status = 'mastered';
  } else if (fluentRatio >= CHAPTER_FLUENT_RATIO) {
    status = 'fluent';
  } else if (testedOut || familiarRatio >= CHAPTER_UNLOCK_RATIO) {
    status = 'familiar';
  } else {
    status = 'available';
  }

  return {
    chapter,
    status,
    unlocked,
    testedOut,
    lessonSeen,
    totalPositions,
    familiarCount: metrics.familiarCount,
    fluentCount: metrics.fluentCount,
    masteredCount: metrics.masteredCount,
    dueCount: metrics.dueCount,
    accuracy: metrics.accuracy,
    medianResponseMs: metrics.medianResponseMs,
  };
}

export function getChapterProgress(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): ChapterProgressSummary {
  return buildChapterProgress(
    state,
    chapter,
    nowMs,
    track,
    createTrackEvalCaches(),
  );
}

export function getTrackProgress(
  state: ProgressState,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): ChapterProgressSummary[] {
  const caches = createTrackEvalCaches();
  return track.chapters.map((chapter) =>
    buildChapterProgress(state, chapter, nowMs, track, caches),
  );
}

/**
 * Persists any newly earned chapter unlocks (with prerequisites) so future
 * FSRS decay or accuracy dips never re-lock a chapter the learner unlocked.
 */
export function syncStickyUnlocks(
  state: ProgressState,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): ProgressState {
  const summaries = getTrackProgress(state, nowMs, track);
  const newlyUnlocked: string[] = [];
  for (const summary of summaries) {
    if (
      summary.unlocked &&
      summary.chapter.prerequisites.length > 0 &&
      !state.unlockedChapterIds.includes(summary.chapter.id)
    ) {
      newlyUnlocked.push(summary.chapter.id);
    }
  }
  if (newlyUnlocked.length === 0) {
    return state;
  }
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0;
  return {
    ...state,
    unlockedChapterIds: [...state.unlockedChapterIds, ...newlyUnlocked],
    updatedAtMs: Math.max(state.updatedAtMs, safeNow),
  };
}

export function getUnlockedReviewPositions(
  state: ProgressState,
  chapter: ChapterDefinition,
  nowMs: number,
  track: CurriculumTrack = DEFAULT_CURRICULUM_TRACK,
): FretPosition[] {
  const caches = createTrackEvalCaches();
  const currentKeys = new Set(chapter.positions.map((pos) => positionKey(pos)));
  const seen = new Set<string>();
  const review: FretPosition[] = [];

  for (const candidate of track.chapters) {
    if (candidate.order >= chapter.order) {
      continue;
    }
    if (!isChapterUnlocked(state, candidate, nowMs, track, caches)) {
      continue;
    }
    for (const position of candidate.positions) {
      const key = positionKey(position);
      if (!currentKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        review.push(position);
      }
    }
  }

  return review;
}

export function positionListMirrorsOpenOctave(
  positions: readonly FretPosition[],
  stringNumber: GuitarStringNumber,
): boolean {
  let hasOpen = false;
  let hasOctave = false;
  for (const pos of positions) {
    if (pos.stringNumber !== stringNumber) {
      continue;
    }
    if (pos.fret === 0) {
      hasOpen = true;
    } else if (pos.fret === MAX_FRET) {
      hasOctave = true;
    }
    if (hasOpen && hasOctave) {
      return true;
    }
  }
  return false;
}

export function chapterMirrorsOpenOctave(
  chapter: ChapterDefinition,
  stringNumber: GuitarStringNumber,
): boolean {
  return positionListMirrorsOpenOctave(chapter.positions, stringNumber);
}

export function buildDrillConfigFromPositions(
  positions: readonly FretPosition[],
  accidentalFilter: AccidentalFilter = 'all',
): DrillConfig {
  if (positions.length === 0) {
    return {
      strings: [...DEFAULT_DRILL_CONFIG.strings],
      minFret: DEFAULT_DRILL_CONFIG.minFret,
      maxFret: DEFAULT_DRILL_CONFIG.maxFret,
      accidentals: DEFAULT_DRILL_CONFIG.accidentals,
    };
  }

  const selectedStrings = new Set<GuitarStringNumber>();
  let minFret = MAX_FRET;
  let maxFret = 0;

  for (const pos of positions) {
    selectedStrings.add(pos.stringNumber);
    const clampedFret = Math.max(0, Math.min(MAX_FRET, Math.trunc(pos.fret)));
    if (clampedFret < minFret) {
      minFret = clampedFret;
    }
    if (clampedFret > maxFret) {
      maxFret = clampedFret;
    }
  }

  const strings = ALL_STRINGS.filter((stringNumber) =>
    selectedStrings.has(stringNumber),
  );
  const candidate: DrillConfig = {
    strings: strings.length > 0 ? strings : [...DEFAULT_DRILL_CONFIG.strings],
    minFret: Math.min(minFret, maxFret),
    maxFret: Math.max(minFret, maxFret),
    accidentals: accidentalFilter,
  };

  if (resolveCandidateNotes(candidate).length === 0) {
    return { ...candidate, accidentals: 'all' };
  }
  return candidate;
}
