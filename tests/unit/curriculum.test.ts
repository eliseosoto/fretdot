import {
  MAX_FRET,
  getNoteAt,
  isAccidental,
  isNatural,
  type FretPosition,
} from '$lib/music';
import {
  DEFAULT_CHAPTER_IDS,
  DEFAULT_CURRICULUM_TRACK,
  LEGACY_CHAPTER_ID_MAP,
  MS_PER_DAY,
  buildDrillConfigFromPositions,
  createEmptyProgressState,
  getCardMasteryTier,
  getCellMastery,
  getChapterById,
  getChapterProgress,
  getChapterUnlockTarget,
  getLaggingDirection,
  getNeckMasterySummary,
  getTrackProgress,
  getWeakPositions,
  markChapterTestedOut,
  migrateLegacyProgressChapters,
  progressItemKey,
  recordProgressAttempt,
  syncStickyUnlocks,
  type CardProgress,
  type ProgressState,
} from '$lib/progress';

function makeCard(
  mode: 'find-fret' | 'name-note',
  position: FretPosition,
  overrides: Partial<CardProgress> = {},
): CardProgress {
  const key = progressItemKey(mode, position);
  return {
    key,
    mode,
    position,
    stabilityDays: 1,
    difficulty: 5,
    lastReviewMs: 0,
    reps: 2,
    lapses: 0,
    ewmaResponseMs: 3_000,
    recentOutcomes: [true, true],
    ...overrides,
  };
}

function withCards(cards: readonly CardProgress[]): ProgressState {
  const record: Record<string, CardProgress> = {};
  for (const card of cards) {
    record[card.key] = card;
  }
  return {
    ...createEmptyProgressState(),
    cards: record,
  };
}

describe('curriculum invariants, mastery tiers, and unlocks', () => {
  it('defines 11 valid chapters with strictly natural Ch 1-9 and accurate sizes', () => {
    const { chapters } = DEFAULT_CURRICULUM_TRACK;
    expect(chapters).toHaveLength(11);
    const ids = new Set(chapters.map((chapter) => chapter.id));
    expect(ids.size).toBe(11);

    for (const chapter of chapters) {
      for (const pos of chapter.positions) {
        expect(pos.stringNumber).toBeGreaterThanOrEqual(1);
        expect(pos.stringNumber).toBeLessThanOrEqual(6);
        expect(pos.fret).toBeGreaterThanOrEqual(0);
        expect(pos.fret).toBeLessThanOrEqual(MAX_FRET);
      }
    }

    const ch1 = getChapterById('open-octaves')!;
    expect(ch1.positions).toHaveLength(12);
    expect(ch1.defaultSessionLength).toBe(12);
    expect(ch1.positions.every((p) => p.fret === 0 || p.fret === 12)).toBe(
      true,
    );

    const ch2 = getChapterById('fret-landmarks')!;
    expect(ch2.positions).toHaveLength(11);
    expect(
      ch2.positions.some((p) => p.stringNumber === 2 && p.fret === 7),
    ).toBe(false);
    expect(ch2.positions.every((p) => p.fret === 5 || p.fret === 7)).toBe(true);

    expect(getChapterById('string-6-naturals')!.positions).toHaveLength(8);
    const mirror = getChapterById('string-1-mirror')!;
    expect(mirror.positions).toHaveLength(8);
    expect(mirror.defaultSessionLength).toBe(12);
    expect(getChapterById('string-5-naturals')!.positions).toHaveLength(8);
    expect(getChapterById('string-4-octaves')!.positions).toHaveLength(8);
    expect(getChapterById('string-3-octaves')!.positions).toHaveLength(8);
    expect(getChapterById('string-2-naturals')!.positions).toHaveLength(8);
    expect(getChapterById('full-neck-naturals')!.positions).toHaveLength(48);

    expect(chapters.map((ch) => ch.prerequisites)).toEqual([
      [],
      ['open-octaves'],
      ['fret-landmarks'],
      ['string-6-naturals'],
      ['string-1-mirror'],
      ['string-5-naturals'],
      ['string-4-octaves'],
      ['string-3-octaves'],
      ['string-2-naturals'],
      ['full-neck-naturals'],
      ['bass-accidentals'],
    ]);

    for (let order = 1; order <= 9; order += 1) {
      const ch = chapters[order - 1]!;
      expect(ch.order).toBe(order);
      for (const pos of ch.positions) {
        expect(
          isNatural(getNoteAt(pos.stringNumber, pos.fret).pitchClass),
        ).toBe(true);
      }
    }

    const ch10 = getChapterById('bass-accidentals')!;
    expect(ch10.positions).toHaveLength(15);
    for (const pos of ch10.positions) {
      expect(
        isAccidental(getNoteAt(pos.stringNumber, pos.fret).pitchClass),
      ).toBe(true);
    }

    const ch11 = getChapterById('full-chromatic')!;
    expect(ch11.positions).toHaveLength(78);
  });

  it('derives mastery tiers distinguishing accurate-slow (familiar) from fast-stable (fluent/mastered)', () => {
    const pos = { stringNumber: 6 as const, fret: 3 };
    expect(getCardMasteryTier(undefined)).toBe('unseen');
    expect(
      getCardMasteryTier(
        makeCard('find-fret', pos, { reps: 1, recentOutcomes: [true] }),
      ),
    ).toBe('learning');

    // Accurate but slow -> familiar (unlocks next chapter without faking fluency).
    const slowAccurate = makeCard('find-fret', pos, {
      reps: 6,
      stabilityDays: 20,
      ewmaResponseMs: 3_400,
      recentOutcomes: [true, true, true, true, true, true],
    });
    expect(getCardMasteryTier(slowAccurate)).toBe('familiar');

    const fluentCard = makeCard('find-fret', pos, {
      reps: 3,
      stabilityDays: 4,
      ewmaResponseMs: 2_200,
      recentOutcomes: [true, true, true],
    });
    expect(getCardMasteryTier(fluentCard)).toBe('fluent');

    const masteredCard = makeCard('find-fret', pos, {
      reps: 5,
      stabilityDays: 16,
      ewmaResponseMs: 1_500,
      recentOutcomes: [true, true, true, true, true],
    });
    expect(getCardMasteryTier(masteredCard)).toBe('mastered');
  });

  it('caps single-mode combined mastery at fluent and requires both modes for mastered', () => {
    const pos = { stringNumber: 6 as const, fret: 5 };
    const findMastered = makeCard('find-fret', pos, {
      reps: 6,
      stabilityDays: 20,
      ewmaResponseMs: 1_200,
      recentOutcomes: [true, true, true, true, true, true],
    });
    const onlyFind = withCards([findMastered]);
    const singleCell = getCellMastery(onlyFind, pos, 'combined', 0);
    expect(singleCell.findTier).toBe('mastered');
    expect(singleCell.nameTier).toBe('unseen');
    expect(singleCell.tier).toBe('fluent');

    const nameMastered = makeCard('name-note', pos, {
      reps: 5,
      stabilityDays: 15,
      ewmaResponseMs: 1_400,
      recentOutcomes: [true, true, true, true, true],
    });
    const bothMastered = withCards([findMastered, nameMastered]);
    expect(getCellMastery(bothMastered, pos, 'combined', 0).tier).toBe(
      'mastered',
    );
  });

  it('unlocks Chapter 2 via slow-accurate familiarity or via test-out, and isolates B string from high E', () => {
    const ch1 = getChapterById('open-octaves')!;
    const ch2 = getChapterById('fret-landmarks')!;
    const highE = getChapterById('string-1-mirror')!;
    const bString = getChapterById('string-2-naturals')!;
    const sweeps = getChapterById('full-neck-naturals')!;

    const emptyTrack = getTrackProgress(createEmptyProgressState(), 0);
    expect(emptyTrack[0]?.unlocked).toBe(true);
    expect(emptyTrack[1]?.unlocked).toBe(false);
    expect(emptyTrack[1]?.status).toBe('locked');

    // Slow but accurate on all Chapter 1 positions -> familiar -> unlocks Ch 2.
    const slowCards: CardProgress[] = ch1.positions.map((pos) =>
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 1,
        ewmaResponseMs: 4_000,
        recentOutcomes: [true, true],
      }),
    );
    const familiarState = withCards(slowCards);
    const ch1Summary = getChapterProgress(familiarState, ch1, 0);
    const ch2Summary = getChapterProgress(familiarState, ch2, 0);
    expect(ch1Summary.status).toBe('familiar');
    expect(ch2Summary.unlocked).toBe(true);
    expect(ch2Summary.status).toBe('available');

    // Test-out bypass also unlocks Ch 2 from empty progress.
    const testedOut = markChapterTestedOut(
      createEmptyProgressState(),
      ch1.id,
      1_000,
    );
    expect(getChapterProgress(testedOut, ch2, 1_000).unlocked).toBe(true);

    // High E mastery alone cannot satisfy the dedicated B-string chapter or unlock Chapter 9 sweeps.
    const highEOnly = withCards(
      highE.positions.map((pos) =>
        makeCard('find-fret', pos, {
          reps: 4,
          stabilityDays: 8,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true, true, true, true],
        }),
      ),
    );
    expect(getChapterProgress(highEOnly, highE, 0).status).toBe('fluent');
    expect(getChapterProgress(highEOnly, bString, 0).familiarCount).toBe(0);
    expect(getChapterProgress(highEOnly, sweeps, 0).unlocked).toBe(false);
  });

  it('ranks weak/due positions and summarizes neck mastery', () => {
    let state = createEmptyProgressState();
    state = recordProgressAttempt(state, {
      promptId: 1,
      mode: 'find-fret',
      targetPosition: { stringNumber: 6, fret: 3 },
      targetPitchClass: 7,
      correct: false,
      firstAttempt: true,
      responseMs: 2_500,
      timestampMs: 0,
      tappedPosition: { stringNumber: 6, fret: 4 },
    });
    state = recordProgressAttempt(state, {
      promptId: 2,
      mode: 'find-fret',
      targetPosition: { stringNumber: 5, fret: 3 },
      targetPitchClass: 0,
      correct: true,
      firstAttempt: true,
      responseMs: 1_000,
      timestampMs: 0,
      tappedPosition: { stringNumber: 5, fret: 3 },
    });

    const summary = getNeckMasterySummary(state, 'combined', 20 * MS_PER_DAY);
    expect(summary.totalCells).toBe(78);
    expect(summary.practicedCount).toBe(2);
    expect(summary.unseen).toBe(76);
    expect(summary.dueCount).toBe(2);
    expect(summary.overallAccuracy).toBeCloseTo(0.5, 5);

    const weak = getWeakPositions(state, { nowMs: 0, limit: 2 });
    expect(weak[0]?.position).toEqual({ stringNumber: 6, fret: 3 });
  });

  it('uses an 18-prompt default session for Chapter 9 sweeps and prevents locked islands', () => {
    const ch1 = getChapterById('open-octaves')!;
    const ch3 = getChapterById('string-6-naturals')!;
    const ch4 = getChapterById('string-1-mirror')!;
    const ch5 = getChapterById('string-5-naturals')!;
    const ch9 = getChapterById('full-neck-naturals')!;
    expect(ch9.defaultSessionLength).toBe(18);

    // Testing out of locked Chapter 4 marks Ch 4 unlocked & familiar and unlocks Ch 5 (no island).
    const skipToCh4 = markChapterTestedOut(
      createEmptyProgressState(),
      ch4.id,
      1_000,
    );
    const ch4Summary = getChapterProgress(skipToCh4, ch4, 1_000);
    const ch5Summary = getChapterProgress(skipToCh4, ch5, 1_000);
    expect(ch4Summary.unlocked).toBe(true);
    expect(ch4Summary.status).toBe('familiar');
    expect(ch5Summary.unlocked).toBe(true);

    // Becoming familiar with Ch 3 via Free Play without finishing Ch 1 unlocks Ch 3 and Ch 4.
    const ch3Cards: CardProgress[] = ch3.positions.map((pos) =>
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 1,
        ewmaResponseMs: 3_500,
        recentOutcomes: [true, true],
      }),
    );
    const freePlayCh3 = withCards(ch3Cards);
    expect(getChapterProgress(freePlayCh3, ch1, 0).status).toBe('available');
    expect(getChapterProgress(freePlayCh3, ch3, 0).unlocked).toBe(true);
    expect(getChapterProgress(freePlayCh3, ch3, 0).status).toBe('familiar');
    expect(getChapterProgress(freePlayCh3, ch4, 0).unlocked).toBe(true);
  });

  it('keeps DEFAULT_CHAPTER_IDS aligned with track and builds valid DrillConfigs from positions', () => {
    expect(DEFAULT_CHAPTER_IDS).toHaveLength(11);
    expect(DEFAULT_CURRICULUM_TRACK.chapters.map((c) => c.id)).toEqual([
      ...DEFAULT_CHAPTER_IDS,
    ]);
    expect(LEGACY_CHAPTER_ID_MAP).toEqual({
      'open-landmarks': ['open-octaves', 'fret-landmarks'],
      'strings-2-1-naturals': ['string-1-mirror', 'string-2-naturals'],
    });

    const empty = buildDrillConfigFromPositions([], 'natural');
    expect(empty.strings).toEqual([6, 5, 4, 3, 2, 1]);
    expect(empty.minFret).toBe(0);
    expect(empty.maxFret).toBe(12);
    expect(empty.accidentals).toBe('all');

    const ch3 = getChapterById('string-6-naturals')!;
    expect(
      buildDrillConfigFromPositions(ch3.positions, ch3.accidentalFilter),
    ).toEqual({
      strings: [6],
      minFret: 0,
      maxFret: 12,
      accidentals: 'natural',
    });

    // Accidental-only position relaxes natural filter to all so drills never yield empty pools.
    expect(
      buildDrillConfigFromPositions([{ stringNumber: 6, fret: 4 }], 'natural'),
    ).toEqual({
      strings: [6],
      minFret: 4,
      maxFret: 4,
      accidentals: 'all',
    });
  });

  it('migrates legacy chapter IDs idempotently and preserves pre-split progression unlocks', () => {
    const clean = createEmptyProgressState(100);
    expect(migrateLegacyProgressChapters(clean)).toBe(clean);

    const legacy: ProgressState = {
      ...createEmptyProgressState(500),
      cards: {
        [progressItemKey('find-fret', { stringNumber: 6, fret: 5 })]: makeCard(
          'find-fret',
          { stringNumber: 6, fret: 5 },
        ),
      },
      unlockedChapterIds: [
        'open-landmarks',
        'string-6-naturals',
        'string-5-naturals',
        'strings-2-1-naturals',
      ],
      testedOutChapterIds: ['open-landmarks'],
      seenLessonChapterIds: ['open-landmarks', 'strings-2-1-naturals'],
    };

    const migrated = migrateLegacyProgressChapters(legacy);
    expect(migrated.cards).toBe(legacy.cards);
    expect(migrated.testedOutChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(migrated.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    expect(migrated.unlockedChapterIds).toEqual([
      'fret-landmarks',
      'string-6-naturals',
      'string-5-naturals',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    // Idempotent on second call (same object reference).
    expect(migrateLegacyProgressChapters(migrated)).toBe(migrated);

    // Pre-split progression without legacy strings-2-1-naturals still bridges fret-landmarks & string-1-mirror.
    const bridged = migrateLegacyProgressChapters({
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['string-6-naturals', 'string-5-naturals'],
    });
    expect(bridged.unlockedChapterIds).toContain('fret-landmarks');
    expect(bridged.unlockedChapterIds).toContain('string-1-mirror');
    expect(bridged.unlockedChapterIds).not.toContain('open-octaves');

    // Direct test-out of string-6-naturals does NOT auto-unlock skipped fret-landmarks.
    const directTestOut = migrateLegacyProgressChapters({
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['string-6-naturals'],
      testedOutChapterIds: ['string-6-naturals'],
    });
    expect(directTestOut.unlockedChapterIds).toEqual(['string-6-naturals']);

    // New 11-chapter Free Play mastery of string-6-naturals (which unlocks string-1-mirror
    // in the same pass) must NOT spuriously bridge fret-landmarks on reload/2nd sync.
    const freePlayCh3State: ProgressState = {
      ...createEmptyProgressState(20),
      unlockedChapterIds: ['string-6-naturals', 'string-1-mirror'],
      totalSessionsCompleted: 2,
      updatedAtMs: 12_345,
    };
    expect(migrateLegacyProgressChapters(freePlayCh3State)).toBe(
      freePlayCh3State,
    );
    expect(syncStickyUnlocks(freePlayCh3State, 20_000)).toBe(freePlayCh3State);

    // Free Play mastery of string-5-naturals alone must NOT bridge string-1-mirror.
    const freePlayCh5Only: ProgressState = {
      ...createEmptyProgressState(20),
      unlockedChapterIds: ['string-5-naturals'],
    };
    expect(migrateLegacyProgressChapters(freePlayCh5Only)).toBe(
      freePlayCh5Only,
    );
    expect(syncStickyUnlocks(freePlayCh5Only, 20_000)).toBe(freePlayCh5Only);

    // Direct test-out of string-5-naturals does NOT bridge string-1-mirror.
    const directCh5TestOut = migrateLegacyProgressChapters({
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['string-6-naturals', 'string-5-naturals'],
      testedOutChapterIds: ['string-5-naturals'],
    });
    expect(directCh5TestOut.unlockedChapterIds).toContain('fret-landmarks');
    expect(directCh5TestOut.unlockedChapterIds).not.toContain(
      'string-1-mirror',
    );

    // Legacy ID present (strings-2-1-naturals) still bridges fret-landmarks even with string-1-mirror.
    const legacyStrings21 = migrateLegacyProgressChapters({
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['string-6-naturals', 'strings-2-1-naturals'],
      totalSessionsCompleted: 4,
      updatedAtMs: 9_999,
    });
    expect(legacyStrings21.unlockedChapterIds).toContain('fret-landmarks');
    expect(legacyStrings21.unlockedChapterIds).toContain('string-1-mirror');
    expect(legacyStrings21.unlockedChapterIds).toContain('string-2-naturals');
    expect(legacyStrings21.totalSessionsCompleted).toBe(4);
    expect(legacyStrings21.updatedAtMs).toBe(9_999);

    // Mixed legacy + new duplicates deduplicate cleanly.
    const mixedDupes = migrateLegacyProgressChapters({
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['open-landmarks', 'fret-landmarks'],
      seenLessonChapterIds: [
        'open-landmarks',
        'open-octaves',
        'fret-landmarks',
      ],
    });
    expect(mixedDupes.unlockedChapterIds).toEqual(['fret-landmarks']);
    expect(mixedDupes.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);

    // syncStickyUnlocks migrates default-track legacy state idempotently.
    const syncedLegacy = syncStickyUnlocks(legacy, 1_000);
    expect(syncedLegacy.testedOutChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(syncStickyUnlocks(syncedLegacy, 2_000)).toBe(syncedLegacy);

    // syncStickyUnlocks on a non-default custom track must NOT inject default chapter IDs.
    const customTrack = {
      id: 'custom-track',
      chapters: [
        {
          ...getChapterById('string-6-naturals')!,
          trackId: 'custom-track',
          prerequisites: [],
        },
      ],
    };
    const customState: ProgressState = {
      ...createEmptyProgressState(10),
      unlockedChapterIds: ['string-6-naturals'],
    };
    expect(syncStickyUnlocks(customState, 20, customTrack)).toBe(customState);
  });

  it('keeps unlocked chapters unlocked after prerequisite lapses (sticky unlocks)', () => {
    const ch1 = getChapterById('open-octaves')!;
    const ch2 = getChapterById('fret-landmarks')!;
    const ch3 = getChapterById('string-6-naturals')!;

    const empty = createEmptyProgressState();
    expect(syncStickyUnlocks(empty, 1_000)).toBe(empty);

    // Make Ch 1 familiar -> syncStickyUnlocks records only Ch 2 (never Ch 1).
    const familiarCards: CardProgress[] = ch1.positions.map((pos) =>
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 5,
        ewmaResponseMs: 3_000,
        recentOutcomes: [true, true],
      }),
    );
    const unlocked = syncStickyUnlocks(withCards(familiarCards), 1_000);
    expect(unlocked.unlockedChapterIds).toEqual([ch2.id]);
    expect(syncStickyUnlocks(unlocked, 2_000)).toBe(unlocked);

    // Lapse enough Ch 1 positions to drop Ch 1 below 80%.
    let lapsed = unlocked;
    for (const pos of ch1.positions.slice(0, 8)) {
      lapsed = recordProgressAttempt(lapsed, {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: pos,
        targetPitchClass: getNoteAt(pos.stringNumber, pos.fret).pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 2_000,
        timestampMs: 2_000,
        tappedPosition: pos,
      });
    }
    expect(getChapterProgress(lapsed, ch1, 2_000).status).not.toBe('familiar');
    expect(getChapterProgress(lapsed, ch2, 2_000).unlocked).toBe(true);

    // Becoming familiar with Ch 2 still unlocks Ch 3.
    const ch2Cards: CardProgress[] = ch2.positions.map((pos) =>
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 5,
        ewmaResponseMs: 3_000,
        recentOutcomes: [true, true],
      }),
    );
    const withCh2 = syncStickyUnlocks(
      {
        ...lapsed,
        cards: {
          ...lapsed.cards,
          ...Object.fromEntries(ch2Cards.map((c) => [c.key, c])),
        },
      },
      3_000,
    );
    expect(getChapterProgress(withCh2, ch3, 3_000).unlocked).toBe(true);
  });

  it('detects directional imbalance boundaries and applies boost only in combined filter', () => {
    // Exact 2-tier gap boundaries trigger; 1-tier gaps return null.
    expect(
      getLaggingDirection({ findTier: 'familiar', nameTier: 'unseen' }),
    ).toBe('name-note');
    expect(
      getLaggingDirection({ findTier: 'fluent', nameTier: 'learning' }),
    ).toBe('name-note');
    expect(
      getLaggingDirection({ findTier: 'learning', nameTier: 'fluent' }),
    ).toBe('find-fret');
    expect(
      getLaggingDirection({ findTier: 'unseen', nameTier: 'familiar' }),
    ).toBe('find-fret');
    expect(
      getLaggingDirection({ findTier: 'learning', nameTier: 'unseen' }),
    ).toBeNull();
    expect(
      getLaggingDirection({ findTier: 'familiar', nameTier: 'learning' }),
    ).toBeNull();

    const imbalancedPos = { stringNumber: 6 as const, fret: 3 };
    const balancedPos = { stringNumber: 5 as const, fret: 3 };
    const state = withCards([
      makeCard('find-fret', imbalancedPos, {
        reps: 5,
        stabilityDays: 20,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true, true],
      }),
      makeCard('find-fret', balancedPos, {
        reps: 4,
        stabilityDays: 10,
        ewmaResponseMs: 2_300,
        recentOutcomes: [true, true, true, true],
      }),
      makeCard('name-note', balancedPos, {
        reps: 4,
        stabilityDays: 10,
        ewmaResponseMs: 2_300,
        recentOutcomes: [true, true, true, true],
      }),
    ]);

    const imbalancedCell = getCellMastery(state, imbalancedPos, 'combined', 0);
    const balancedCell = getCellMastery(state, balancedPos, 'combined', 0);
    expect(imbalancedCell.tier).toBe('fluent');
    expect(balancedCell.tier).toBe('fluent');
    expect(getLaggingDirection(imbalancedCell)).toBe('name-note');
    expect(getLaggingDirection(balancedCell)).toBeNull();

    // Imbalanced cell outranks the slower balanced fluent cell via the +15 combined bonus.
    const weakCombined = getWeakPositions(state, { nowMs: 0, limit: 2 });
    expect(weakCombined.map((cell) => cell.position)).toEqual([
      imbalancedPos,
      balancedPos,
    ]);

    // In find-fret filter (no combined bonus), imbalancedPos is mastered and not due,
    // so only balancedPos (fluent) appears as weak.
    const weakFind = getWeakPositions(state, {
      filter: 'find-fret',
      nowMs: 0,
      limit: 2,
    });
    expect(weakFind.map((cell) => cell.position)).toEqual([balancedPos]);
  });

  it('applies mode-calibrated speed caps in getCardMasteryTier for name-note cards', () => {
    const pos = { stringNumber: 6 as const, fret: 5 };
    const base = {
      reps: 5,
      stabilityDays: 20,
      recentOutcomes: [true, true, true, true, true],
    };

    expect(
      getCardMasteryTier(
        makeCard('name-note', pos, { ...base, ewmaResponseMs: 2_200 }),
      ),
    ).toBe('mastered');
    expect(
      getCardMasteryTier(
        makeCard('name-note', pos, { ...base, ewmaResponseMs: 2_201 }),
      ),
    ).toBe('fluent');
    expect(
      getCardMasteryTier(
        makeCard('find-fret', pos, { ...base, ewmaResponseMs: 2_100 }),
      ),
    ).toBe('fluent');
    expect(
      getCardMasteryTier(
        makeCard('name-note', pos, { ...base, ewmaResponseMs: 2_900 }),
      ),
    ).toBe('fluent');
    expect(
      getCardMasteryTier(
        makeCard('name-note', pos, { ...base, ewmaResponseMs: 2_901 }),
      ),
    ).toBe('familiar');
    expect(
      getCardMasteryTier(
        makeCard('find-fret', pos, { ...base, ewmaResponseMs: 2_700 }),
      ),
    ).toBe('familiar');

    // Under combined filter, weaknessScore calibrates name-note speed by -400ms
    // so a slower-relative find-fret cell (2100ms) outranks an Instant name-note cell (2200ms).
    const findPos = { stringNumber: 6 as const, fret: 3 };
    const namePos = { stringNumber: 5 as const, fret: 3 };
    const state = withCards([
      makeCard('find-fret', findPos, {
        reps: 3,
        stabilityDays: 5,
        ewmaResponseMs: 2_100,
        recentOutcomes: [true, true, true],
      }),
      makeCard('name-note', namePos, {
        reps: 3,
        stabilityDays: 5,
        ewmaResponseMs: 2_200,
        recentOutcomes: [true, true, true],
      }),
    ]);
    expect(
      getWeakPositions(state, { filter: 'combined', nowMs: 0, limit: 2 }).map(
        (cell) => cell.position,
      ),
    ).toEqual([findPos, namePos]);
  });

  it('keeps combined mastery monotonic on clean second-direction recalls, fast-tracks 1+1 clean pairs, and drops on lapses', () => {
    const pos = { stringNumber: 5 as const, fret: 0 };

    // Clean 1x Find + clean 1x Name -> combined 'familiar'.
    const cleanPair = withCards([
      makeCard('find-fret', pos, {
        reps: 1,
        lapses: 0,
        ewmaResponseMs: 1_400,
        recentOutcomes: [true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 0,
        ewmaResponseMs: 1_900,
        recentOutcomes: [true],
      }),
    ]);
    expect(getCellMastery(cleanPair, pos, 'combined', 0).tier).toBe('familiar');

    // Clean 1x Find + lapsed 1x Name -> stays 'learning'.
    const lapsedPair = withCards([
      makeCard('find-fret', pos, {
        reps: 1,
        lapses: 0,
        ewmaResponseMs: 1_400,
        recentOutcomes: [true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 1,
        ewmaResponseMs: 2_500,
        recentOutcomes: [false],
      }),
    ]);
    expect(getCellMastery(lapsedPair, pos, 'combined', 0).tier).toBe(
      'learning',
    );

    // Find familiar/fluent/mastered + clean Name learning -> never demotes (caps at fluent).
    const findMasteredCleanName = withCards([
      makeCard('find-fret', pos, {
        reps: 5,
        stabilityDays: 20,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true, true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 0,
        ewmaResponseMs: 1_900,
        recentOutcomes: [true],
      }),
    ]);
    expect(getCellMastery(findMasteredCleanName, pos, 'combined', 0).tier).toBe(
      'fluent',
    );

    // Find familiar + lapsed Name -> honestly drops to weakerTier ('learning').
    const findFamiliarLapsedName = withCards([
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 6,
        ewmaResponseMs: 1_395,
        recentOutcomes: [true, true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 1,
        ewmaResponseMs: 2_500,
        recentOutcomes: [false],
      }),
    ]);
    expect(
      getCellMastery(findFamiliarLapsedName, pos, 'combined', 0).tier,
    ).toBe('learning');

    // Replay the reported 12-prompt Ch 1 session: 5 familiar, 5 learning, 2 unseen.
    const reportedState = withCards([
      makeCard(
        'find-fret',
        { stringNumber: 5, fret: 0 },
        {
          reps: 2,
          stabilityDays: 6,
          ewmaResponseMs: 1_395,
          recentOutcomes: [true, true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 5, fret: 12 },
        {
          reps: 2,
          stabilityDays: 6,
          ewmaResponseMs: 1_395,
          recentOutcomes: [true, true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 3, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_190,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 3, fret: 12 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_190,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 4, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_150,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 4, fret: 12 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_150,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 6, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 944,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 6, fret: 12 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 944,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 1, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_492,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'find-fret',
        { stringNumber: 1, fret: 12 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_492,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'name-note',
        { stringNumber: 1, fret: 12 },
        {
          reps: 2,
          stabilityDays: 2.5,
          ewmaResponseMs: 2_171,
          recentOutcomes: [true, true],
        },
      ),
      makeCard(
        'name-note',
        { stringNumber: 5, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_908,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'name-note',
        { stringNumber: 5, fret: 12 },
        {
          reps: 1,
          stabilityDays: 2,
          ewmaResponseMs: 2_283,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'name-note',
        { stringNumber: 6, fret: 0 },
        {
          reps: 1,
          stabilityDays: 5,
          ewmaResponseMs: 1_929,
          recentOutcomes: [true],
        },
      ),
      makeCard(
        'name-note',
        { stringNumber: 3, fret: 12 },
        {
          reps: 1,
          stabilityDays: 2,
          ewmaResponseMs: 2_606,
          recentOutcomes: [true],
        },
      ),
    ]);
    const ch1 = getChapterById('open-octaves')!;
    const summary = getChapterProgress(reportedState, ch1, 0);
    expect(summary.familiarCount).toBe(5);
    expect(summary.learningCount).toBe(5);
    expect(getChapterUnlockTarget(12)).toBe(10);
    expect(getChapterUnlockTarget(11)).toBe(9);
    expect(getChapterUnlockTarget(8)).toBe(7);
  });

  it('keeps combined mastery symmetric, blocks slow 3+-rep cards from faking fluent, and allows lapse recovery after a full clean window', () => {
    const pos = { stringNumber: 5 as const, fret: 0 };

    // Symmetry: find lapsed + name clean vs find clean + name lapsed.
    const findLapsedNameClean = withCards([
      makeCard('find-fret', pos, {
        reps: 1,
        lapses: 1,
        ewmaResponseMs: 2_000,
        recentOutcomes: [false],
      }),
      makeCard('name-note', pos, {
        reps: 2,
        lapses: 0,
        ewmaResponseMs: 1_900,
        recentOutcomes: [true, true],
      }),
    ]);
    const findCleanNameLapsed = withCards([
      makeCard('find-fret', pos, {
        reps: 2,
        lapses: 0,
        ewmaResponseMs: 1_400,
        recentOutcomes: [true, true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 1,
        ewmaResponseMs: 2_000,
        recentOutcomes: [false],
      }),
    ]);
    expect(getCellMastery(findLapsedNameClean, pos, 'combined', 0).tier).toBe(
      'learning',
    );
    expect(getCellMastery(findCleanNameLapsed, pos, 'combined', 0).tier).toBe(
      'learning',
    );

    // Slow 10-rep familiar card + mastered opposite stays 'familiar' (cannot fake 'fluent').
    const slowFamiliarWithMastered = withCards([
      makeCard('find-fret', pos, {
        reps: 10,
        lapses: 0,
        stabilityDays: 20,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true, true, true],
      }),
      makeCard('name-note', pos, {
        reps: 10,
        lapses: 0,
        stabilityDays: 15,
        ewmaResponseMs: 8_000,
        recentOutcomes: [true, true, true, true, true, true],
      }),
    ]);
    expect(
      getCellMastery(slowFamiliarWithMastered, pos, 'combined', 0).tier,
    ).toBe('familiar');

    // Historical lapse recovered by full clean 6-rep window behaves like zero-lapse card.
    const recoveredWithMastered = withCards([
      makeCard('find-fret', pos, {
        reps: 10,
        lapses: 0,
        stabilityDays: 20,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true, true, true],
      }),
      makeCard('name-note', pos, {
        reps: 11,
        lapses: 1,
        stabilityDays: 2.8,
        ewmaResponseMs: 2_200,
        recentOutcomes: [true, true, true, true, true, true],
      }),
    ]);
    // 11 reps >= FLUENT_MIN_REPS, so it reflects its honest weakerTier ('familiar'),
    // not permanently lower than a clean 10-rep slow familiar card.
    expect(getCellMastery(recoveredWithMastered, pos, 'combined', 0).tier).toBe(
      'familiar',
    );

    // Recovered learning pair with full clean 6-rep window (lapses > 0) matches clean 1+1 behavior.
    const recoveredLearningPair = withCards([
      makeCard('find-fret', pos, {
        reps: 7,
        lapses: 1,
        stabilityDays: 1.5,
        ewmaResponseMs: 4_000,
        recentOutcomes: [true, true, true, true, true, true],
      }),
      makeCard('name-note', pos, {
        reps: 1,
        lapses: 0,
        stabilityDays: 2,
        ewmaResponseMs: 1_900,
        recentOutcomes: [true],
      }),
    ]);
    // Find is 'familiar' (reps=7, 100% clean window), Name is clean rep 1 (< FLUENT_MIN_REPS) -> floor 'familiar'.
    expect(getCellMastery(recoveredLearningPair, pos, 'combined', 0).tier).toBe(
      'familiar',
    );

    // Historical lapse with short (< 6) clean window still does NOT count as recovered.
    const shortCleanAfterLapse = withCards([
      makeCard('find-fret', pos, {
        reps: 5,
        lapses: 0,
        stabilityDays: 20,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true, true],
      }),
      makeCard('name-note', pos, {
        reps: 2,
        lapses: 1,
        stabilityDays: 1.0,
        ewmaResponseMs: 1_900,
        recentOutcomes: [false, true],
      }),
    ]);
    expect(getCellMastery(shortCleanAfterLapse, pos, 'combined', 0).tier).toBe(
      'learning',
    );
  });
});
