import {
  PROGRESS_SCHEMA_VERSION,
  createEmptyProgressState,
  markChapterTestedOut,
  markLessonSeen,
  recordCompletedSession,
  recordProgressAttempt,
} from '$lib/progress';
import {
  PROGRESS_STORAGE_KEY,
  clearProgress,
  exportProgressJson,
  importProgressJson,
  loadProgress,
  normalizeProgress,
  saveProgress,
  type StorageLike,
} from '$lib/storage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('progress storage persistence', () => {
  it('round-trips saved progress and clears cleanly', () => {
    const storage = createMemoryStorage();
    let state = createEmptyProgressState(100);
    state = recordProgressAttempt(state, {
      promptId: 1,
      mode: 'find-fret',
      targetPosition: { stringNumber: 6, fret: 3 },
      targetPitchClass: 7,
      correct: true,
      firstAttempt: true,
      responseMs: 1_200,
      timestampMs: 500,
      tappedPosition: { stringNumber: 6, fret: 3 },
    });
    state = markChapterTestedOut(state, 'open-landmarks', 600);
    state = markLessonSeen(state, 'string-6-naturals', 700);
    state = recordCompletedSession(state, 800);

    expect(saveProgress(state, storage)).toBe(true);
    const loaded = loadProgress({ storage });
    expect(loaded).toEqual(state);

    expect(clearProgress(storage)).toBe(true);
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
    expect(loadProgress({ storage })).toEqual(createEmptyProgressState());
  });

  it('normalizes partial/corrupted payloads while keeping valid cards', () => {
    const storage = createMemoryStorage();
    storage.setItem(PROGRESS_STORAGE_KEY, '{not valid json');
    expect(loadProgress({ storage })).toEqual(createEmptyProgressState());

    const normalized = normalizeProgress({
      version: PROGRESS_SCHEMA_VERSION,
      cards: {
        'find-fret:6:3': {
          key: 'wrong-key',
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 3 },
          stabilityDays: 99_999,
          difficulty: 0,
          lastReviewMs: 1_000,
          reps: 2,
          lapses: 0,
          ewmaResponseMs: 1_234.4,
          recentOutcomes: [true, 'bad', false, true, true, true, true, false],
        },
        badCard: {
          mode: 'invalid',
          position: { stringNumber: 9, fret: 99 },
        },
      },
      testedOutChapterIds: [' open-landmarks ', '', 'open-landmarks', 42],
      seenLessonChapterIds: ['string-6-naturals'],
      totalSessionsCompleted: -5,
      updatedAtMs: 500,
    });

    expect(Object.keys(normalized.cards)).toEqual(['find-fret:6:3']);
    const card = normalized.cards['find-fret:6:3']!;
    expect(card.key).toBe('find-fret:6:3');
    expect(card.stabilityDays).toBe(3_650);
    expect(card.difficulty).toBe(1);
    expect(card.ewmaResponseMs).toBe(1_234);
    expect(card.recentOutcomes).toEqual([false, true, true, true, true, false]);
    expect(normalized.testedOutChapterIds).toEqual(['open-landmarks']);
    expect(normalized.totalSessionsCompleted).toBe(0);
  });

  it('exports and imports progress JSON with version checks', () => {
    const state = markLessonSeen(
      createEmptyProgressState(42),
      'open-landmarks',
      99,
    );
    const json = exportProgressJson(state);
    expect(importProgressJson(json)).toEqual(state);
    expect(importProgressJson('not json')).toBeNull();
    expect(importProgressJson('[]')).toBeNull();
    expect(
      importProgressJson(JSON.stringify({ ...state, version: 999 })),
    ).toBeNull();
    expect(importProgressJson('{"version":1}')).toBeNull();

    const clamped = normalizeProgress({
      version: PROGRESS_SCHEMA_VERSION,
      cards: {
        'find-fret:6:3': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 3 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          reps: 2,
          lapses: 9,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true, false],
        },
        'find-fret:5:3': {
          mode: 'find-fret',
          position: { stringNumber: 5, fret: 3 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: -50,
          reps: 2,
          lapses: 0,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true, true],
        },
      },
    });
    expect(clamped.cards['find-fret:6:3']?.lapses).toBe(2);
    expect(clamped.cards['find-fret:5:3']).toBeUndefined();
  });

  it('round-trips unlockedChapterIds and accidentalExposure and normalizes legacy payloads', () => {
    const storage = createMemoryStorage();
    let state = recordProgressAttempt(createEmptyProgressState(100), {
      promptId: 1,
      mode: 'find-fret',
      targetPosition: { stringNumber: 6, fret: 4 }, // G# / Ab
      targetPitchClass: 8,
      correct: true,
      firstAttempt: true,
      accidental: 'flat',
      responseMs: 1_200,
      timestampMs: 500,
      tappedPosition: { stringNumber: 6, fret: 4 },
    });
    state = {
      ...state,
      unlockedChapterIds: ['string-6-naturals'],
    };

    expect(saveProgress(state, storage)).toBe(true);
    expect(loadProgress({ storage })).toEqual(state);

    // Legacy v1 payloads missing unlockedChapterIds / accidentalExposure normalize cleanly.
    const legacy = normalizeProgress({
      version: PROGRESS_SCHEMA_VERSION,
      cards: {
        'find-fret:6:4': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 4 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true],
          accidentalExposure: { sharp: 0, flat: 0 }, // stripped (zero total)
        },
        'find-fret:6:3': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 3 }, // natural -> stripped
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true],
          accidentalExposure: { sharp: 2, flat: 1 },
        },
      },
      testedOutChapterIds: [],
    });
    expect(legacy.unlockedChapterIds).toEqual([]);
    expect(legacy.cards['find-fret:6:4']?.accidentalExposure).toBeUndefined();
    expect(legacy.cards['find-fret:6:3']?.accidentalExposure).toBeUndefined();

    const sanitizedUnlocks = normalizeProgress({
      version: PROGRESS_SCHEMA_VERSION,
      unlockedChapterIds: [' string-6-naturals ', '', 'string-6-naturals', 12],
      cards: {
        'name-note:6:4': {
          mode: 'name-note',
          position: { stringNumber: 6, fret: 4 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          lastLapseMs: 900,
          reps: 2,
          lapses: 1,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true, false],
          accidentalExposure: { sharp: 2, flat: 1 },
        },
        'find-fret:6:1': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 1 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          lastLapseMs: 900,
          reps: 2,
          lapses: 0, // stripped when lapses === 0
          ewmaResponseMs: 1_200,
          recentOutcomes: [true, true],
          accidentalExposure: { sharp: -1, flat: 2 },
        },
        'find-fret:6:6': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 6 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          lastLapseMs: -10, // stripped when negative
          reps: 1,
          lapses: 1,
          ewmaResponseMs: null,
          recentOutcomes: [false],
          accidentalExposure: { sharp: 1.5, flat: 0 },
        },
        'find-fret:6:8': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 8 },
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 1_000,
          lastLapseMs: Number.NaN, // stripped when NaN
          reps: 1,
          lapses: 1,
          ewmaResponseMs: null,
          recentOutcomes: [false],
          accidentalExposure: { sharp: '2', flat: 1 },
        },
      },
    });
    expect(sanitizedUnlocks.unlockedChapterIds).toEqual(['string-6-naturals']);
    expect(sanitizedUnlocks.cards['name-note:6:4']?.lastLapseMs).toBe(900);
    expect(
      sanitizedUnlocks.cards['name-note:6:4']?.accidentalExposure,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:1']?.lastLapseMs,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:1']?.accidentalExposure,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:6']?.lastLapseMs,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:6']?.accidentalExposure,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:8']?.lastLapseMs,
    ).toBeUndefined();
    expect(
      sanitizedUnlocks.cards['find-fret:6:8']?.accidentalExposure,
    ).toBeUndefined();
  });
});
