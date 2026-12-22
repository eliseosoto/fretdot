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
  MS_PER_DAY,
  buildDrillConfigFromPositions,
  createEmptyProgressState,
  getCardMasteryTier,
  getCellMastery,
  getChapterById,
  getChapterProgress,
  getLaggingDirection,
  getNeckMasterySummary,
  getTrackProgress,
  getWeakPositions,
  markChapterTestedOut,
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
  it('defines 9 valid chapters with strictly natural Ch 1-7 and accurate sizes', () => {
    const { chapters } = DEFAULT_CURRICULUM_TRACK;
    expect(chapters).toHaveLength(9);
    const ids = new Set(chapters.map((chapter) => chapter.id));
    expect(ids.size).toBe(9);

    for (const chapter of chapters) {
      for (const pos of chapter.positions) {
        expect(pos.stringNumber).toBeGreaterThanOrEqual(1);
        expect(pos.stringNumber).toBeLessThanOrEqual(6);
        expect(pos.fret).toBeGreaterThanOrEqual(0);
        expect(pos.fret).toBeLessThanOrEqual(MAX_FRET);
      }
    }

    const ch1 = getChapterById('open-landmarks')!;
    expect(ch1.positions).toHaveLength(23);
    expect(
      ch1.positions.some((p) => p.stringNumber === 2 && p.fret === 7),
    ).toBe(false);
    for (const pos of ch1.positions) {
      expect(isNatural(getNoteAt(pos.stringNumber, pos.fret).pitchClass)).toBe(
        true,
      );
    }

    for (let order = 2; order <= 7; order += 1) {
      const ch = chapters[order - 1]!;
      for (const pos of ch.positions) {
        expect(
          isNatural(getNoteAt(pos.stringNumber, pos.fret).pitchClass),
        ).toBe(true);
      }
    }

    const ch8 = getChapterById('bass-accidentals')!;
    expect(ch8.positions).toHaveLength(15);
    for (const pos of ch8.positions) {
      expect(
        isAccidental(getNoteAt(pos.stringNumber, pos.fret).pitchClass),
      ).toBe(true);
    }

    const ch9 = getChapterById('full-chromatic')!;
    expect(ch9.positions).toHaveLength(78);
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

  it('unlocks Chapter 2 via slow-accurate familiarity or via test-out', () => {
    const ch1 = getChapterById('open-landmarks')!;
    const ch2 = getChapterById('string-6-naturals')!;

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

  it('uses a clean 12-prompt default session for Chapter 7 and prevents locked islands', () => {
    const ch1 = getChapterById('open-landmarks')!;
    const ch2 = getChapterById('string-6-naturals')!;
    const ch3 = getChapterById('string-5-naturals')!;
    const ch4 = getChapterById('string-4-octaves')!;
    const ch7 = getChapterById('full-neck-naturals')!;
    expect(ch7.defaultSessionLength).toBe(12);

    // Testing out of locked Chapter 3 marks Ch 3 unlocked & familiar and unlocks Ch 4 (no island).
    const skipToCh3 = markChapterTestedOut(
      createEmptyProgressState(),
      ch3.id,
      1_000,
    );
    const ch3Summary = getChapterProgress(skipToCh3, ch3, 1_000);
    const ch4Summary = getChapterProgress(skipToCh3, ch4, 1_000);
    expect(ch3Summary.unlocked).toBe(true);
    expect(ch3Summary.status).toBe('familiar');
    expect(ch4Summary.unlocked).toBe(true);

    // Becoming familiar with Ch 2 via Free Play without finishing Ch 1 unlocks Ch 2 and Ch 3.
    const ch2Cards: CardProgress[] = ch2.positions.map((pos) =>
      makeCard('find-fret', pos, {
        reps: 2,
        stabilityDays: 1,
        ewmaResponseMs: 3_500,
        recentOutcomes: [true, true],
      }),
    );
    const freePlayCh2 = withCards(ch2Cards);
    expect(getChapterProgress(freePlayCh2, ch1, 0).status).toBe('available');
    expect(getChapterProgress(freePlayCh2, ch2, 0).unlocked).toBe(true);
    expect(getChapterProgress(freePlayCh2, ch2, 0).status).toBe('familiar');
    expect(getChapterProgress(freePlayCh2, ch3, 0).unlocked).toBe(true);
  });

  it('keeps DEFAULT_CHAPTER_IDS aligned with track and builds valid DrillConfigs from positions', () => {
    expect(DEFAULT_CHAPTER_IDS).toHaveLength(9);
    expect(DEFAULT_CURRICULUM_TRACK.chapters.map((c) => c.id)).toEqual([
      ...DEFAULT_CHAPTER_IDS,
    ]);

    const empty = buildDrillConfigFromPositions([], 'natural');
    expect(empty.strings).toEqual([6, 5, 4, 3, 2, 1]);
    expect(empty.minFret).toBe(0);
    expect(empty.maxFret).toBe(12);
    expect(empty.accidentals).toBe('all');

    const ch2 = getChapterById('string-6-naturals')!;
    expect(
      buildDrillConfigFromPositions(ch2.positions, ch2.accidentalFilter),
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

  it('keeps unlocked chapters unlocked after prerequisite lapses (sticky unlocks)', () => {
    const ch1 = getChapterById('open-landmarks')!;
    const ch2 = getChapterById('string-6-naturals')!;
    const ch3 = getChapterById('string-5-naturals')!;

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
});
