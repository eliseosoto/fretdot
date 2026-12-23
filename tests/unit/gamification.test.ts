import {
  CRAFT_MILESTONE_IDS,
  DAILY_PRACTICE_MAX_COUNT,
  DAILY_PRACTICE_RETENTION_DAYS,
  DEFAULT_CURRICULUM_TRACK,
  FULL_NECK_SUB_2S_MS,
  SPEED_CRISP_MAX_MS,
  SPEED_HESITANT_MAX_MS,
  SPEED_STEADY_MAX_MS,
  acknowledgeBlockTransition,
  advanceSessionPrompt,
  buildRollingRhythm,
  completeGuidedSession,
  createEmptyProgressState,
  createGuidedSession,
  evaluateCraftMilestones,
  getChapterById,
  getSpeedBand,
  parseLocalDateKey,
  planDailyTuneUp,
  progressItemKey,
  recordDailyPractice,
  recordProgressAttempt,
  revealSessionPrompt,
  submitSessionAttempt,
  summarizeSession,
  toLocalDateKey,
  type CardProgress,
  type ProgressItemKey,
  type ProgressState,
} from '$lib/progress';
import type { FretPosition } from '$lib/music';

const DAY_MS = 86_400_000;

function makeCard(
  mode: 'find-fret' | 'name-note',
  position: FretPosition,
  overrides: Partial<CardProgress> = {},
): CardProgress {
  return {
    key: progressItemKey(mode, position),
    mode,
    position,
    stabilityDays: 20,
    difficulty: 5,
    lastReviewMs: 10_000,
    reps: 6,
    lapses: 0,
    ewmaResponseMs: 1_100,
    recentOutcomes: [true, true, true, true, true, true],
    ...overrides,
  };
}

function withPositionsAtTier(
  positions: readonly FretPosition[],
  tierOpts: Partial<CardProgress> = {},
  base: ProgressState = createEmptyProgressState(),
): ProgressState {
  const cards: Record<ProgressItemKey, CardProgress> = { ...base.cards };
  for (const pos of positions) {
    const findCard = makeCard('find-fret', pos, tierOpts);
    const nameCard = makeCard('name-note', pos, tierOpts);
    cards[findCard.key] = findCard;
    cards[nameCard.key] = nameCard;
  }
  return { ...base, cards };
}

function withFindOnlyPositions(
  positions: readonly FretPosition[],
  tierOpts: Partial<CardProgress> = {},
  base: ProgressState = createEmptyProgressState(),
): ProgressState {
  const cards: Record<ProgressItemKey, CardProgress> = { ...base.cards };
  for (const pos of positions) {
    const findCard = makeCard('find-fret', pos, tierOpts);
    cards[findCard.key] = findCard;
  }
  return { ...base, cards };
}

describe('gamification/speed bands', () => {
  it('maps EWMA response times to exact speed bands', () => {
    expect(getSpeedBand(null)).toBe('none');
    expect(getSpeedBand(Number.NaN)).toBe('none');
    expect(getSpeedBand(Number.POSITIVE_INFINITY)).toBe('none');
    expect(getSpeedBand(0)).toBe('crisp');
    expect(getSpeedBand(SPEED_CRISP_MAX_MS - 1)).toBe('crisp');
    expect(getSpeedBand(SPEED_CRISP_MAX_MS)).toBe('steady');
    expect(getSpeedBand(SPEED_STEADY_MAX_MS)).toBe('steady');
    expect(getSpeedBand(SPEED_STEADY_MAX_MS + 1)).toBe('hesitant');
    expect(getSpeedBand(SPEED_HESITANT_MAX_MS)).toBe('hesitant');
    expect(getSpeedBand(SPEED_HESITANT_MAX_MS + 1)).toBe('slow');
  });
});

describe('gamification/daily practice & rolling rhythm', () => {
  it('formats and validates local calendar date keys safely', () => {
    const noon = new Date(2026, 4, 9, 12, 0, 0, 0);
    expect(toLocalDateKey(noon.getTime())).toBe('2026-05-09');
    expect(parseLocalDateKey('2026-05-09')).not.toBeNull();
    expect(parseLocalDateKey('not-a-date')).toBeNull();
    expect(parseLocalDateKey('2026-02-30')).toBeNull();
    expect(parseLocalDateKey('2026-13-01')).toBeNull();
    expect(parseLocalDateKey('2026-00-10')).toBeNull();
  });

  it('increments, clamps, retains 90 days, strips invalid/far-future keys, and ignores invalid inputs', () => {
    const today = new Date(2026, 5, 15, 12, 0, 0, 0);
    const todayKey = toLocalDateKey(today.getTime());
    const keyOffset = (offsetDays: number) =>
      toLocalDateKey(
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + offsetDays,
          12,
          0,
          0,
          0,
        ).getTime(),
      );

    expect(recordDailyPractice(undefined, today.getTime(), 1)).toEqual({
      [todayKey]: 1,
    });
    expect(recordDailyPractice({ [todayKey]: 1 }, today.getTime(), 1)).toEqual({
      [todayKey]: 2,
    });

    const initial = {
      [keyOffset(-DAILY_PRACTICE_RETENTION_DAYS)]: 5,
      [keyOffset(-(DAILY_PRACTICE_RETENTION_DAYS - 1))]: 3,
      [keyOffset(2)]: 2,
      [keyOffset(3)]: 7,
      '9999-12-31': 4,
      [keyOffset(-1)]: 0,
      [keyOffset(-2)]: -3,
      [todayKey]: DAILY_PRACTICE_MAX_COUNT - 1,
      '2026-02-30': 9,
    };

    expect(recordDailyPractice(initial, Number.NaN, 1)).toBe(initial);
    expect(recordDailyPractice(initial, 0, 1)).toBe(initial);
    expect(recordDailyPractice(initial, -100, 1)).toBe(initial);
    expect(recordDailyPractice(initial, today.getTime(), 0)).toBe(initial);
    expect(recordDailyPractice(initial, today.getTime(), 0.5)).toBe(initial);
    expect(recordDailyPractice(initial, today.getTime(), -2)).toBe(initial);

    const updated = recordDailyPractice(initial, today.getTime(), 5);
    expect(updated).toEqual({
      [keyOffset(-(DAILY_PRACTICE_RETENTION_DAYS - 1))]: 3,
      [keyOffset(2)]: 2,
      [todayKey]: DAILY_PRACTICE_MAX_COUNT,
    });
  });

  it('records dailyPractice once per first attempt in recordProgressAttempt (even with open/12th mirroring)', () => {
    const noon = new Date(2026, 6, 10, 12, 0, 0, 0).getTime();
    const key = toLocalDateKey(noon);

    const afterOpen = recordProgressAttempt(
      createEmptyProgressState(),
      {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: noon,
        tappedPosition: { stringNumber: 6, fret: 0 },
      },
      { mirrorOpenOctave: true },
    );
    expect(afterOpen.dailyPractice).toEqual({ [key]: 1 });

    // Retries do not increment dailyPractice.
    const afterRetry = recordProgressAttempt(afterOpen, {
      promptId: 1,
      mode: 'find-fret',
      targetPosition: { stringNumber: 6, fret: 0 },
      targetPitchClass: 4,
      correct: false,
      firstAttempt: false,
      responseMs: 1_000,
      timestampMs: noon,
      tappedPosition: { stringNumber: 6, fret: 1 },
    });
    expect(afterRetry.dailyPractice).toEqual({ [key]: 1 });

    // Invalid timestamps omit dailyPractice.
    const invalidTs = recordProgressAttempt(createEmptyProgressState(), {
      promptId: 2,
      mode: 'name-note',
      targetPosition: { stringNumber: 6, fret: 3 },
      targetPitchClass: 7,
      correct: true,
      firstAttempt: true,
      responseMs: 1_000,
      timestampMs: 0,
      guessedPitchClass: 7,
    });
    expect(invalidTs.dailyPractice).toBeUndefined();
  });

  it('builds a 28-day rolling rhythm grid with levels 0..3 and guards dayCount edge cases', () => {
    const today = new Date(2026, 6, 20, 12, 0, 0, 0);
    const keyAt = (daysAgo: number) =>
      toLocalDateKey(
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - daysAgo,
          12,
          0,
          0,
          0,
        ).getTime(),
      );

    const empty = buildRollingRhythm(
      createEmptyProgressState(),
      today.getTime(),
    );
    expect(empty.days).toHaveLength(28);
    expect(empty.activeDaysLast7).toBe(0);
    expect(empty.activeDaysLast28).toBe(0);
    expect(empty.practicedToday).toBe(false);

    const state: ProgressState = {
      ...createEmptyProgressState(),
      dailyPractice: {
        [keyAt(0)]: 25, // level 3
        [keyAt(1)]: 24, // level 2 upper bound
        [keyAt(3)]: 9, // level 1 upper bound
        [keyAt(6)]: 1, // level 1 lower bound
        [keyAt(14)]: 4, // last 28 only
        [keyAt(28)]: 20, // outside 28-day window
      },
    };

    const rhythm = buildRollingRhythm(state, today.getTime());
    expect(rhythm.days).toHaveLength(28);
    expect(rhythm.days.at(-1)?.isToday).toBe(true);
    expect(rhythm.days.at(-1)?.level).toBe(3);
    expect(rhythm.days.at(-2)?.level).toBe(2);
    expect(rhythm.days.at(-4)?.level).toBe(1);
    expect(rhythm.days.at(-7)?.level).toBe(1);
    expect(rhythm.days.at(-3)?.level).toBe(0);
    expect(rhythm.activeDaysLast7).toBe(4);
    expect(rhythm.activeDaysLast28).toBe(5);
    expect(rhythm.practicedToday).toBe(true);

    // practicedToday is false when only yesterday was active.
    const yesterdayOnly = buildRollingRhythm(
      {
        ...createEmptyProgressState(),
        dailyPractice: { [keyAt(1)]: 5 },
      },
      today.getTime(),
    );
    expect(yesterdayOnly.practicedToday).toBe(false);
    expect(yesterdayOnly.activeDaysLast7).toBe(1);

    // dayCount guards: <7 clamps to 7; NaN/Infinity stay safe; >28 slices activeDaysLast28.
    expect(buildRollingRhythm(state, today.getTime(), 3).days).toHaveLength(7);
    expect(
      buildRollingRhythm(state, today.getTime(), Number.NaN).days,
    ).toHaveLength(28);
    expect(
      buildRollingRhythm(state, today.getTime(), Number.POSITIVE_INFINITY).days,
    ).toHaveLength(28);
    expect(
      buildRollingRhythm(state, today.getTime(), 35).activeDaysLast28,
    ).toBe(5);
  });
});

describe('gamification/craft milestones', () => {
  it('evaluates all 6 non-farmable bidirectional milestones strictly with calibrated speed', () => {
    const nowMs = 20_000;
    const empty = evaluateCraftMilestones(createEmptyProgressState(), nowMs);
    expect(empty.map((m) => m.id)).toEqual(CRAFT_MILESTONE_IDS);
    expect(empty.every((m) => !m.earned && m.current === 0)).toBe(true);

    // 1. open-anchors: requires BOTH find-fret and name-note at familiar+
    const openPositions = [
      ...getChapterById('open-octaves')!.positions,
      ...getChapterById('fret-landmarks')!.positions,
    ];
    const openFindOnly = withFindOnlyPositions(openPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 1_100,
    });
    expect(
      evaluateCraftMilestones(openFindOnly, nowMs).find(
        (m) => m.id === 'open-anchors',
      )?.earned,
    ).toBe(false);
    const openLearning = withPositionsAtTier(openPositions, {
      stabilityDays: 1,
      reps: 1,
      recentOutcomes: [true],
      ewmaResponseMs: 1_000,
    });
    expect(
      evaluateCraftMilestones(openLearning, nowMs).find(
        (m) => m.id === 'open-anchors',
      )?.earned,
    ).toBe(false);
    const withOpen = withPositionsAtTier(openPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 1_900,
    });
    expect(
      evaluateCraftMilestones(withOpen, nowMs).find(
        (m) => m.id === 'open-anchors',
      )?.earned,
    ).toBe(true);

    // 2. bass-sub-1500: requires familiar+ both ways AND calibrated EWMA <= 1500ms
    const bassPositions = [
      ...getChapterById('string-6-naturals')!.positions,
      ...getChapterById('string-5-naturals')!.positions,
      ...getChapterById('string-4-octaves')!.positions,
    ];
    const bassNullEwma = withPositionsAtTier(bassPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: null,
    });
    expect(
      evaluateCraftMilestones(bassNullEwma, nowMs).find(
        (m) => m.id === 'bass-sub-1500',
      )?.earned,
    ).toBe(false);
    const bassSlow = withPositionsAtTier(bassPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 1_950,
    });
    expect(
      evaluateCraftMilestones(bassSlow, nowMs).find(
        (m) => m.id === 'bass-sub-1500',
      )?.earned,
    ).toBe(false);
    // Find=1400ms, Name=1700ms (1300ms calibrated) -> mean 1350ms <= 1500ms -> earned!
    const calibratedCards: Record<ProgressItemKey, CardProgress> = {};
    for (const pos of bassPositions) {
      const f = makeCard('find-fret', pos, {
        stabilityDays: 6,
        reps: 3,
        recentOutcomes: [true, true, true],
        ewmaResponseMs: 1_400,
      });
      const n = makeCard('name-note', pos, {
        stabilityDays: 6,
        reps: 3,
        recentOutcomes: [true, true, true],
        ewmaResponseMs: 1_700,
      });
      calibratedCards[f.key] = f;
      calibratedCards[n.key] = n;
    }
    expect(
      evaluateCraftMilestones(
        { ...createEmptyProgressState(), cards: calibratedCards },
        nowMs,
      ).find((m) => m.id === 'bass-sub-1500')?.earned,
    ).toBe(true);

    // 3. b-string-fluent: requires BOTH directions fluent+
    const bPositions = getChapterById('string-2-naturals')!.positions;
    const bFamiliar = withPositionsAtTier(bPositions, {
      stabilityDays: 2,
      reps: 2,
      recentOutcomes: [true, true],
      ewmaResponseMs: 1_000,
    });
    expect(
      evaluateCraftMilestones(bFamiliar, nowMs).find(
        (m) => m.id === 'b-string-fluent',
      )?.earned,
    ).toBe(false);
    const bFluentFindOnly = withFindOnlyPositions(bPositions, {
      stabilityDays: 14,
      reps: 5,
      recentOutcomes: [true, true, true, true, true],
      ewmaResponseMs: 1_000,
    });
    expect(
      evaluateCraftMilestones(bFluentFindOnly, nowMs).find(
        (m) => m.id === 'b-string-fluent',
      )?.earned,
    ).toBe(false);
    const bFluent = withPositionsAtTier(bPositions, {
      stabilityDays: 14,
      reps: 5,
      recentOutcomes: [true, true, true, true, true],
      ewmaResponseMs: 1_000,
    });
    expect(
      evaluateCraftMilestones(bFluent, nowMs).find(
        (m) => m.id === 'b-string-fluent',
      )?.earned,
    ).toBe(true);

    // 4. enharmonic-bilingual: requires BOTH directions familiar+ AND sharp >= 1 & flat >= 1
    const accPositions = getChapterById('bass-accidentals')!.positions;
    for (const badExp of [
      undefined,
      { sharp: 3, flat: 0 },
      { sharp: 0, flat: 3 },
    ]) {
      const state = withPositionsAtTier(accPositions, {
        stabilityDays: 6,
        reps: 3,
        recentOutcomes: [true, true, true],
        accidentalExposure: badExp,
      });
      expect(
        evaluateCraftMilestones(state, nowMs).find(
          (m) => m.id === 'enharmonic-bilingual',
        )?.earned,
      ).toBe(false);
    }
    const accLearning = withPositionsAtTier(accPositions, {
      stabilityDays: 1,
      reps: 1,
      recentOutcomes: [true],
      accidentalExposure: { sharp: 1, flat: 1 },
    });
    expect(
      evaluateCraftMilestones(accLearning, nowMs).find(
        (m) => m.id === 'enharmonic-bilingual',
      )?.earned,
    ).toBe(false);
    const bothExp = withPositionsAtTier(accPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      accidentalExposure: { sharp: 1, flat: 1 },
    });
    expect(
      evaluateCraftMilestones(bothExp, nowMs).find(
        (m) => m.id === 'enharmonic-bilingual',
      )?.earned,
    ).toBe(true);

    // 5. full-neck-naturals: requires BOTH directions fluent+
    const naturalPositions = getChapterById('full-neck-naturals')!.positions;
    const natFamiliar = withPositionsAtTier(naturalPositions, {
      stabilityDays: 2,
      reps: 2,
      recentOutcomes: [true, true],
      ewmaResponseMs: 1_100,
    });
    expect(
      evaluateCraftMilestones(natFamiliar, nowMs).find(
        (m) => m.id === 'full-neck-naturals',
      )?.earned,
    ).toBe(false);
    const natFluent = withPositionsAtTier(naturalPositions, {
      stabilityDays: 14,
      reps: 5,
      recentOutcomes: [true, true, true, true, true],
      ewmaResponseMs: 1_100,
    });
    expect(
      evaluateCraftMilestones(natFluent, nowMs).find(
        (m) => m.id === 'full-neck-naturals',
      )?.earned,
    ).toBe(true);

    // 6. full-neck-sub-2s: requires all 78 positions familiar+ both ways AND calibrated <= 2000ms
    const fullPositions = getChapterById('full-chromatic')!.positions;
    const fullSlow = withPositionsAtTier(fullPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: FULL_NECK_SUB_2S_MS + 500,
    });
    expect(
      evaluateCraftMilestones(fullSlow, nowMs).find(
        (m) => m.id === 'full-neck-sub-2s',
      )?.earned,
    ).toBe(false);
    const fullFast = withPositionsAtTier(fullPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: FULL_NECK_SUB_2S_MS,
    });
    expect(
      evaluateCraftMilestones(fullFast, nowMs).find(
        (m) => m.id === 'full-neck-sub-2s',
      )?.earned,
    ).toBe(true);
  });
});

describe('gamification/Tune-Up planner & session summaries', () => {
  it('keeps Tune-Up at 12 unscoped-sweep-free prompts until full-neck-naturals is unlocked', () => {
    const empty = createEmptyProgressState();
    const plan = planDailyTuneUp(empty, 10_000);
    expect(plan.totalPrompts).toBe(12);
    expect(plan.sweepCount).toBe(0);
    expect(plan.dueCount).toBe(0);
    expect(plan.chapterCount).toBe(12);
    expect(plan.activeChapter?.id).toBe('open-octaves');
    expect(plan.pathComplete).toBe(false);

    // Even with 6 practiced cells (3 open strings mirrored to fret 12), stay scoped.
    const threeOpens = withPositionsAtTier(
      [
        { stringNumber: 6, fret: 0 },
        { stringNumber: 6, fret: 12 },
        { stringNumber: 5, fret: 0 },
        { stringNumber: 5, fret: 12 },
        { stringNumber: 4, fret: 0 },
        { stringNumber: 4, fret: 12 },
      ],
      { stabilityDays: 1, reps: 1, recentOutcomes: [true] },
    );
    expect(planDailyTuneUp(threeOpens, 10_000).sweepCount).toBe(0);

    // Non-both focus stays standard without sweep even when full-neck-naturals is unlocked.
    const unlockedFull: ProgressState = {
      ...createEmptyProgressState(),
      unlockedChapterIds: ['full-neck-naturals'],
    };
    const findOnly = createGuidedSession({
      kind: 'tune-up',
      focus: 'find-fret',
      progress: unlockedFull,
      nowMs: 10_000,
      random: () => 0.1,
    });
    expect(findOnly.drillKind).toBe('standard');
    expect(findOnly.blocks).toHaveLength(1);
    expect(findOnly.sweepQueue).toHaveLength(0);
  });

  it('drives a full 16-prompt Tune-Up through sweep, adaptive Find, transition, Name, and summary', () => {
    const nowMs = 30 * DAY_MS;
    const base: ProgressState = {
      ...createEmptyProgressState(),
      unlockedChapterIds: [
        'fret-landmarks',
        'string-6-naturals',
        'string-1-mirror',
        'string-5-naturals',
        'string-4-octaves',
        'string-3-octaves',
        'string-2-naturals',
        'full-neck-naturals',
      ],
      cards: {
        'find-fret:6:0': makeCard(
          'find-fret',
          { stringNumber: 6, fret: 0 },
          { stabilityDays: 1, lastReviewMs: nowMs - 5 * DAY_MS },
        ),
        'find-fret:5:0': makeCard(
          'find-fret',
          { stringNumber: 5, fret: 0 },
          { stabilityDays: 1, lastReviewMs: nowMs - 4 * DAY_MS },
        ),
      },
    };
    const plan = planDailyTuneUp(base, nowMs);
    expect(plan.totalPrompts).toBe(16);
    expect(plan.sweepCount).toBe(6);
    expect(plan.dueCount).toBe(2);
    expect(plan.chapterCount).toBe(8);
    expect(plan.activeChapter?.id).toBe('open-octaves');
    expect(plan.sweepAccidentalFilter).toBe('natural');
    expect(plan.sweepPattern).toBe('one-note');
    expect(plan.sweepDirection).toBe('ascending');
    expect(plan.pathComplete).toBe(false);

    let session = createGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      progress: base,
      nowMs,
      random: () => 0.1,
    });
    expect(session.sweepAccidentalFilter).toBe('natural');
    let progress = base;
    for (let i = 0; i < 16; i += 1) {
      if (session.blockTransitionPending) {
        expect(i).toBe(10);
        session = acknowledgeBlockTransition(session);
      }
      if (i < 6) {
        expect(session.activeSweepEntry).not.toBeNull();
        expect(session.currentPrompt?.mode).toBe('find-fret');
      } else if (i < 10) {
        expect(session.activeSweepEntry).toBeNull();
        expect(session.currentPrompt?.mode).toBe('find-fret');
      } else {
        expect(session.currentPrompt?.mode).toBe('name-note');
      }
      const prompt = session.currentPrompt!;
      const submitted = submitSessionAttempt(
        session,
        prompt.mode === 'find-fret'
          ? {
              promptId: prompt.id,
              mode: 'find-fret',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 900,
              timestampMs: nowMs + i * 1_000,
              tappedPosition: prompt.position,
            }
          : {
              promptId: prompt.id,
              mode: 'name-note',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_100,
              timestampMs: nowMs + i * 1_000,
              guessedPitchClass: prompt.note.pitchClass,
            },
        progress,
      );
      progress = submitted.progress;
      session = advanceSessionPrompt(submitted.session, progress, {
        nowMs: nowMs + i * 1_000,
        random: () => 0.1,
      });
    }
    expect(session.completed).toBe(true);
    const { summary } = completeGuidedSession(session, base, progress, nowMs);
    expect(summary.cleanSweepRounds).toBe(1);
    expect(summary.firstTryCorrect).toBe(16);
  });

  it('uses full chromatic candidates and anti-pattern shuffled sweep when path is complete', () => {
    const nowMs = 40 * DAY_MS;
    const allPositions = getChapterById('full-chromatic')!.positions;
    const mastered = withPositionsAtTier(
      allPositions,
      {
        stabilityDays: 40,
        reps: 8,
        lastReviewMs: nowMs - DAY_MS,
        recentOutcomes: [true, true, true, true, true, true],
        ewmaResponseMs: 950,
      },
      {
        ...createEmptyProgressState(),
        unlockedChapterIds: DEFAULT_CURRICULUM_TRACK.chapters.map((c) => c.id),
      },
    );
    const plan = planDailyTuneUp(mastered, nowMs);
    expect(plan.pathComplete).toBe(true);
    expect(plan.activeChapter).toBeNull();
    expect(plan.sweepPattern).toBe('anti-pattern');
    expect(plan.sweepDirection).toBe('shuffled');
    expect(plan.sweepAccidentalFilter).toBe('all');

    const session = createGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      progress: mastered,
      nowMs,
      random: () => 0.1,
    });
    expect(session.candidatePositions).toHaveLength(allPositions.length);
    expect(session.sweepAccidentalFilter).toBe('all');
  });

  it('computes paired medianSpeedDeltaMs (canceling wrong/new/mode skew), excludes already-earned milestones, and rejects revealed sweeps', () => {
    const nowMs = 50 * DAY_MS;
    const ch9 = getChapterById('full-neck-naturals')!;
    const before = createEmptyProgressState();

    // Revealed attempt inside sweep disqualifies cleanSweepRounds.
    let revealedSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'ascending',
      progress: before,
      nowMs,
      random: () => 0.1,
    });
    let revealedAfter = before;
    for (let i = 0; i < 6; i += 1) {
      if (i === 1) {
        const rev = revealSessionPrompt(revealedSession, revealedAfter, {
          responseMs: 1_000,
          timestampMs: nowMs + i * 1_000,
        });
        revealedAfter = rev.progress;
        revealedSession = advanceSessionPrompt(rev.session, revealedAfter, {
          nowMs: nowMs + i * 1_000,
          random: () => 0.1,
        });
      } else {
        const p = revealedSession.currentPrompt!;
        const sub = submitSessionAttempt(
          revealedSession,
          {
            promptId: p.id,
            mode: 'find-fret',
            targetPosition: p.position,
            targetPitchClass: p.note.pitchClass,
            correct: true,
            firstAttempt: true,
            responseMs: 900,
            timestampMs: nowMs + i * 1_000,
            tappedPosition: p.position,
          },
          revealedAfter,
        );
        revealedAfter = sub.progress;
        revealedSession = advanceSessionPrompt(sub.session, revealedAfter, {
          nowMs: nowMs + i * 1_000,
          random: () => 0.1,
        });
      }
    }
    expect(
      summarizeSession(revealedSession, before, revealedAfter, nowMs)
        .cleanSweepRounds,
    ).toBeUndefined();

    // Paired medianSpeedDeltaMs ignores missed/new/unmatched cards and cancels Find vs Name offset.
    const posA: FretPosition = { stringNumber: 6, fret: 0 };
    const posB: FretPosition = { stringNumber: 5, fret: 0 };
    const posNew: FretPosition = { stringNumber: 4, fret: 0 };
    const prior = withPositionsAtTier([], {});
    const priorWithCards: ProgressState = {
      ...prior,
      cards: {
        'find-fret:6:0': makeCard('find-fret', posA, { ewmaResponseMs: 3_000 }),
        'name-note:5:0': makeCard('name-note', posB, { ewmaResponseMs: 1_800 }),
      },
    };
    const baseSession = createGuidedSession({
      kind: 'chapter',
      chapter: getChapterById('open-octaves')!,
      focus: 'both',
      progress: priorWithCards,
      nowMs,
      random: () => 0.1,
    });
    // posA (prior 3000ms) is MISSED -> must NOT fabricate a speedup against posNew (1000ms).
    // posB (name-note, prior 1800ms) is hit at 1800ms -> delta 0ms!
    const skewCheck = summarizeSession(
      {
        ...baseSession,
        attempts: [
          {
            promptId: 1,
            promptKey: 'find:6:4',
            mode: 'find-fret',
            position: posA,
            pitchClass: 4,
            correct: false,
            responseMs: 1_200,
            inputSource: 'touch',
          },
          {
            promptId: 2,
            promptKey: 'find:4:2',
            mode: 'find-fret',
            position: posNew,
            pitchClass: 2,
            correct: true,
            responseMs: 1_000,
            inputSource: 'touch',
          },
          {
            promptId: 3,
            promptKey: 'name:5:0',
            mode: 'name-note',
            position: posB,
            pitchClass: 9,
            correct: true,
            responseMs: 1_800,
            inputSource: 'touch',
          },
        ],
      },
      priorWithCards,
      priorWithCards,
      nowMs,
    );
    expect(skewCheck.medianSpeedDeltaMs).toBe(0);

    // Already-earned milestones are excluded from unlockedMilestoneIds.
    const openPositions = [
      ...getChapterById('open-octaves')!.positions,
      ...getChapterById('fret-landmarks')!.positions,
    ];
    const fullOpen = withPositionsAtTier(openPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 1_200,
    });
    expect(
      summarizeSession(
        { ...baseSession, attempts: [] },
        fullOpen,
        fullOpen,
        nowMs,
      ).unlockedMilestoneIds,
    ).toBeUndefined();
  });

  it('rejects null or slow-direction-masked speed milestones and guards invalid Date timestamps in buildRollingRhythm', () => {
    const nowMs = new Date(2026, 11, 22, 12, 0, 0, 0).getTime();
    const bassPositions = [
      ...getChapterById('string-6-naturals')!.positions,
      ...getChapterById('string-5-naturals')!.positions,
      ...getChapterById('string-4-octaves')!.positions,
    ];
    const fullPositions = getChapterById('full-chromatic')!.positions;

    // One direction familiar with null EWMA (distracted >15s) must NOT earn speed milestones.
    const buildSplit = (
      positions: readonly FretPosition[],
      findEwma: number | null,
      nameEwma: number | null,
    ): ProgressState => {
      const cards: Record<ProgressItemKey, CardProgress> = {};
      for (const pos of positions) {
        const f = makeCard('find-fret', pos, {
          stabilityDays: 6,
          reps: 3,
          recentOutcomes: [true, true, true],
          ewmaResponseMs: findEwma,
        });
        const n = makeCard('name-note', pos, {
          stabilityDays: 6,
          reps: 3,
          recentOutcomes: [true, true, true],
          ewmaResponseMs: nameEwma,
        });
        cards[f.key] = f;
        cards[n.key] = n;
      }
      return { ...createEmptyProgressState(), cards };
    };

    expect(
      evaluateCraftMilestones(
        buildSplit(bassPositions, null, 1_400),
        nowMs,
      ).find((m) => m.id === 'bass-sub-1500')?.earned,
    ).toBe(false);
    expect(
      evaluateCraftMilestones(
        buildSplit(fullPositions, 1_500, null),
        nowMs,
      ).find((m) => m.id === 'full-neck-sub-2s')?.earned,
    ).toBe(false);

    // Fast opposite direction must NOT mask a slow direction (find=1900 + name=1400 -> calibrated mean 1450 <= 1500).
    expect(
      evaluateCraftMilestones(
        buildSplit(bassPositions, 1_900, 1_400),
        nowMs,
      ).find((m) => m.id === 'bass-sub-1500')?.earned,
    ).toBe(false);
    expect(
      evaluateCraftMilestones(
        buildSplit(fullPositions, 2_200, 1_200),
        nowMs,
      ).find((m) => m.id === 'full-neck-sub-2s')?.earned,
    ).toBe(false);

    // Out-of-Date-range finite nowMs falls back to a valid 28-day calendar with unique YYYY-MM-DD keys.
    const rhythm = buildRollingRhythm(
      createEmptyProgressState(),
      Number.MAX_SAFE_INTEGER,
    );
    expect(rhythm.days).toHaveLength(28);
    expect(new Set(rhythm.days.map((d) => d.dateKey)).size).toBe(28);
    for (const dot of rhythm.days) {
      expect(dot.dateKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('keeps sweepAccidentalFilter at all when Ch 11 is familiar before Ch 1 is mastered and excludes re-asks from medianSpeedDeltaMs', () => {
    const nowMs = new Date(2026, 11, 22, 12, 0, 0, 0).getTime();
    const allPos = getChapterById('full-chromatic')!.positions;
    // Familiar (not 14-day mastered) across all 78 positions, so Ch 11 is familiar and activeChapter falls back to Ch 1.
    const allFamiliar = withPositionsAtTier(allPos, {
      stabilityDays: 6,
      reps: 3,
      lastReviewMs: nowMs,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 2_400,
    });
    const plan = planDailyTuneUp(allFamiliar, nowMs);
    expect(plan.pathComplete).toBe(false);
    expect(plan.activeChapter?.id).toBe('open-octaves');
    expect(plan.sweepAccidentalFilter).toBe('all');

    // Direct summarizeSession check: inSessionLapsed & post-miss same-card attempts are excluded from pairedDeltas.
    const posA: FretPosition = { stringNumber: 6, fret: 3 };
    const posB: FretPosition = { stringNumber: 5, fret: 0 };
    const prior: ProgressState = {
      ...createEmptyProgressState(),
      cards: {
        'find-fret:6:3': makeCard('find-fret', posA, { ewmaResponseMs: 2_400 }),
        'find-fret:5:0': makeCard('find-fret', posB, { ewmaResponseMs: 1_500 }),
      },
    };
    const ch3 = getChapterById('string-6-naturals')!;
    const baseSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress: prior,
      nowMs,
      random: () => 0.2,
    });
    const directSummary = summarizeSession(
      {
        ...baseSession,
        attempts: [
          {
            promptId: 1,
            promptKey: 'find:6:7',
            mode: 'find-fret',
            position: posA,
            pitchClass: 7,
            correct: false,
            responseMs: 2_000,
            inputSource: 'touch',
          },
          {
            promptId: 4,
            promptKey: 'find:6:7',
            mode: 'find-fret',
            position: posA,
            pitchClass: 7,
            correct: true,
            responseMs: 600,
            inputSource: 'touch',
            inSessionLapsed: true,
          },
        ],
      },
      prior,
      prior,
      nowMs,
    );
    expect(directSummary.medianSpeedDeltaMs).toBeNull();

    // Real session flow: miss prompt 1, answer until the missed-queue re-ask is served, answer it fast -> flagged inSessionLapsed and excluded.
    let progress: ProgressState = {
      ...createEmptyProgressState(),
      cards: Object.fromEntries(
        ch3.positions.map((pos) => {
          const card = makeCard('find-fret', pos, { ewmaResponseMs: 2_400 });
          return [card.key, card];
        }),
      ),
    };
    const flowPrior = progress;
    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      nowMs,
      random: () => 0.2,
    });
    const missedKey = progressItemKey(
      'find-fret',
      session.currentPrompt!.position,
    );
    const first = session.currentPrompt!;
    const missRes = submitSessionAttempt(
      session,
      {
        promptId: first.id,
        mode: 'find-fret',
        targetPosition: first.position,
        targetPitchClass: first.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 2_400,
        timestampMs: nowMs,
        tappedPosition: {
          stringNumber: first.position.stringNumber,
          fret: (first.position.fret + 1) % 12,
        },
      },
      progress,
    );
    progress = missRes.progress;
    session = advanceSessionPrompt(missRes.session, progress, {
      nowMs,
      random: () => 0.2,
    });

    let sawFlaggedReask = false;
    for (let i = 0; i < 6 && !sawFlaggedReask; i += 1) {
      const p = session.currentPrompt!;
      const isReask = session.currentPromptIsReask;
      const hitRes = submitSessionAttempt(
        session,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: isReask ? 600 : 2_400,
          timestampMs: nowMs + (i + 1) * 1_000,
          tappedPosition: p.position,
        },
        progress,
      );
      if (isReask && progressItemKey('find-fret', p.position) === missedKey) {
        expect(hitRes.session.attempts.at(-1)?.inSessionLapsed).toBe(true);
        sawFlaggedReask = true;
      }
      progress = hitRes.progress;
      session = advanceSessionPrompt(hitRes.session, progress, {
        nowMs: nowMs + (i + 1) * 1_000,
        random: () => 0.2,
      });
    }
    expect(sawFlaggedReask).toBe(true);
    const flowSummary = summarizeSession(session, flowPrior, progress, nowMs);
    expect(flowSummary.medianSpeedDeltaMs).toBe(0);
  });
});
