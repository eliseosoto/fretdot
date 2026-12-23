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
  loadProgressWithMeta,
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
    state = markChapterTestedOut(state, 'open-octaves', 600);
    state = markLessonSeen(state, 'string-6-naturals', 700);
    state = recordCompletedSession(state, 800);

    expect(saveProgress(state, storage)).toBe(true);
    const loaded = loadProgress({ storage });
    expect(loaded).toEqual(state);

    expect(clearProgress(storage)).toBe(true);
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
    expect(loadProgress({ storage })).toEqual(createEmptyProgressState());
  });

  it('normalizes partial/corrupted payloads while keeping valid cards and migrating legacy chapter IDs', () => {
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
      unlockedChapterIds: ['string-6-naturals', 'strings-2-1-naturals'],
      testedOutChapterIds: [' open-landmarks ', '', 'open-landmarks', 42],
      seenLessonChapterIds: ['strings-2-1-naturals', 'string-6-naturals'],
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
    expect(normalized.testedOutChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(normalized.unlockedChapterIds).toEqual([
      'string-6-naturals',
      'string-1-mirror',
      'string-2-naturals',
      'fret-landmarks',
    ]);
    expect(normalized.seenLessonChapterIds).toEqual([
      'string-1-mirror',
      'string-2-naturals',
      'string-6-naturals',
    ]);
    expect(normalized.totalSessionsCompleted).toBe(0);
  });

  it('exports and imports progress JSON with version checks', () => {
    const state = markLessonSeen(
      createEmptyProgressState(42),
      'open-octaves',
      99,
    );
    const json = exportProgressJson(state);
    expect(importProgressJson(json)).toEqual(state);
    const legacyJson = JSON.stringify({
      ...state,
      cards: {
        'find-fret:6:5': {
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 5 },
          stabilityDays: 3,
          difficulty: 5,
          lastReviewMs: 1_000,
          reps: 2,
          lapses: 0,
          ewmaResponseMs: 1_100,
          recentOutcomes: [true, true],
        },
      },
      unlockedChapterIds: [
        'open-landmarks',
        'string-6-naturals',
        'strings-2-1-naturals',
      ],
      seenLessonChapterIds: ['open-landmarks'],
      testedOutChapterIds: ['strings-2-1-naturals'],
      totalSessionsCompleted: 4,
    });
    const migratedImport = importProgressJson(legacyJson);
    expect(migratedImport?.cards['find-fret:6:5']).toBeTruthy();
    expect(migratedImport?.totalSessionsCompleted).toBe(4);
    expect(migratedImport?.unlockedChapterIds).toEqual([
      'fret-landmarks',
      'string-6-naturals',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    expect(migratedImport?.unlockedChapterIds).not.toContain('open-octaves');
    expect(migratedImport?.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(migratedImport?.testedOutChapterIds).toEqual([
      'string-1-mirror',
      'string-2-naturals',
    ]);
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
      unlockedChapterIds: ['fret-landmarks', 'string-6-naturals'],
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
    // string-6-naturals unlocked without test-out bridges its new fret-landmarks prerequisite.
    expect(sanitizedUnlocks.unlockedChapterIds).toEqual([
      'string-6-naturals',
      'fret-landmarks',
    ]);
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

  it('persists legacy chapter migrations only when persistMigration is true', () => {
    const storage = createMemoryStorage();
    const setItemSpy = vi.spyOn(storage, 'setItem');
    const legacyPayload = JSON.stringify({
      version: PROGRESS_SCHEMA_VERSION,
      cards: {},
      unlockedChapterIds: ['open-landmarks', 'strings-2-1-naturals'],
      testedOutChapterIds: ['open-landmarks'],
      seenLessonChapterIds: ['open-landmarks', 'strings-2-1-naturals'],
      totalSessionsCompleted: 1,
      updatedAtMs: 1_000,
    });
    storage.setItem(PROGRESS_STORAGE_KEY, legacyPayload);
    setItemSpy.mockClear();

    const readOnly = loadProgress({ storage });
    expect(readOnly.testedOutChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(readOnly.unlockedChapterIds).toEqual([
      'fret-landmarks',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    expect(readOnly.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    expect(setItemSpy).not.toHaveBeenCalled();

    const migrated = loadProgress({ storage, persistMigration: true });
    expect(migrated).toEqual(readOnly);
    expect(setItemSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}')).toEqual(
      migrated,
    );

    setItemSpy.mockClear();
    const secondLoad = loadProgress({ storage, persistMigration: true });
    expect(secondLoad).toEqual(migrated);
    expect(setItemSpy).not.toHaveBeenCalled();

    const emptyStorage = createMemoryStorage();
    const emptySetSpy = vi.spyOn(emptyStorage, 'setItem');
    loadProgress({ storage: emptyStorage, persistMigration: true });
    expect(emptySetSpy).not.toHaveBeenCalled();

    const corruptStorage = createMemoryStorage();
    corruptStorage.setItem(PROGRESS_STORAGE_KEY, '{invalid json');
    const corruptSetSpy = vi.spyOn(corruptStorage, 'setItem');
    expect(
      loadProgressWithMeta({ storage: corruptStorage, persistMigration: true }),
    ).toMatchObject({ migrated: false });
    expect(corruptSetSpy).not.toHaveBeenCalled();

    const metaLegacy = createMemoryStorage();
    metaLegacy.setItem(PROGRESS_STORAGE_KEY, legacyPayload);
    expect(loadProgressWithMeta({ storage: metaLegacy }).migrated).toBe(true);

    const newFreePlay = createMemoryStorage();
    newFreePlay.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({
        version: PROGRESS_SCHEMA_VERSION,
        cards: {},
        unlockedChapterIds: ['string-6-naturals', 'string-1-mirror'],
        testedOutChapterIds: [],
        seenLessonChapterIds: [],
        totalSessionsCompleted: 1,
        updatedAtMs: 1_000,
      }),
    );
    const fpSetSpy = vi.spyOn(newFreePlay, 'setItem');
    expect(
      loadProgressWithMeta({ storage: newFreePlay, persistMigration: true })
        .migrated,
    ).toBe(false);
    expect(fpSetSpy).not.toHaveBeenCalled();
  });

  it('round-trips dailyPractice counts, clamps extremes, and strips invalid keys', () => {
    const storage = createMemoryStorage();
    const state = {
      ...createEmptyProgressState(100),
      dailyPractice: { '2026-12-20': 14, '2026-12-21': 6 },
    };
    expect(saveProgress(state, storage)).toBe(true);
    expect(loadProgress({ storage }).dailyPractice).toEqual({
      '2026-12-20': 14,
      '2026-12-21': 6,
    });

    const normalized = normalizeProgress({
      version: PROGRESS_SCHEMA_VERSION,
      cards: {},
      dailyPractice: {
        '2026-12-22': 50_000,
        '2026-12-21': 3.9,
        'not-a-date': 4,
        '2026-02-30': 2,
        '2026-12-19': 0,
        '2026-12-18': -5,
        '2026-12-17': Number.NaN,
      },
    });
    expect(normalized.dailyPractice).toEqual({
      '2026-12-22': 10_000,
      '2026-12-21': 3,
    });

    expect(
      normalizeProgress({
        version: PROGRESS_SCHEMA_VERSION,
        cards: {},
        dailyPractice: {},
      }).dailyPractice,
    ).toBeUndefined();
    expect(
      normalizeProgress({
        version: PROGRESS_SCHEMA_VERSION,
        cards: {},
        dailyPractice: {
          bad: 5,
          '2026-12-19': 0,
          '2026-12-18': '5',
          '2026-12-17': Number.POSITIVE_INFINITY,
          '2026-12-16': 0.9,
        },
      }).dailyPractice,
    ).toBeUndefined();
    for (const nonRecord of [null, [], 42]) {
      expect(
        normalizeProgress({
          version: PROGRESS_SCHEMA_VERSION,
          cards: {},
          dailyPractice: nonRecord,
        }).dailyPractice,
      ).toBeUndefined();
    }

    const exported = exportProgressJson(state);
    expect(importProgressJson(exported)?.dailyPractice).toEqual({
      '2026-12-20': 14,
      '2026-12-21': 6,
    });
  });
});
