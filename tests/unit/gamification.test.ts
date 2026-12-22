import {
  BASS_SUB_1500_MS,
  CRAFT_MILESTONE_IDS,
  DAILY_PRACTICE_MAX_COUNT,
  DAILY_PRACTICE_RETENTION_DAYS,
  DEFAULT_CURRICULUM_TRACK,
  FULL_NECK_SUB_2S_MS,
  SPEED_CRISP_MAX_MS,
  SPEED_HESITANT_MAX_MS,
  SPEED_STEADY_MAX_MS,
  advanceSessionPrompt,
  buildRollingRhythm,
  createEmptyProgressState,
  createGuidedSession,
  evaluateCraftMilestones,
  getChapterById,
  getSpeedBand,
  parseLocalDateKey,
  planDailyTuneUp,
  progressItemKey,
  recordDailyPractice,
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

  it('increments, clamps, retains 90 days, and ignores invalid inputs', () => {
    const today = new Date(2026, 5, 15, 12, 0, 0, 0);
    const todayKey = toLocalDateKey(today.getTime());
    const oldDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - DAILY_PRACTICE_RETENTION_DAYS,
      12,
      0,
      0,
      0,
    );
    const edgeDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - (DAILY_PRACTICE_RETENTION_DAYS - 1),
      12,
      0,
      0,
      0,
    );
    const futureDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 1,
      12,
      0,
      0,
      0,
    );
    const oldKey = toLocalDateKey(oldDate.getTime());
    const edgeKey = toLocalDateKey(edgeDate.getTime());
    const futureKey = toLocalDateKey(futureDate.getTime());

    const initial = {
      [oldKey]: 5,
      [edgeKey]: 3,
      [futureKey]: 2,
      [todayKey]: DAILY_PRACTICE_MAX_COUNT - 1,
      '2026-02-30': 9,
    };

    expect(recordDailyPractice(initial, Number.NaN, 1)).toBe(initial);
    expect(recordDailyPractice(initial, 0, 1)).toBe(initial);
    expect(recordDailyPractice(initial, today.getTime(), 0)).toBe(initial);

    const updated = recordDailyPractice(initial, today.getTime(), 5);
    expect(updated).toEqual({
      [edgeKey]: 3,
      [futureKey]: 2,
      [todayKey]: DAILY_PRACTICE_MAX_COUNT,
    });
  });

  it('builds a 28-day rolling rhythm grid with levels 0..3 and no zero-resetting streaks', () => {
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

    const state: ProgressState = {
      ...createEmptyProgressState(),
      dailyPractice: {
        [keyAt(0)]: 25, // level 3, last 7
        [keyAt(3)]: 10, // level 2, last 7 (gap on days 1-2 does not erase it)
        [keyAt(6)]: 1, // level 1, last 7
        [keyAt(14)]: 4, // level 1, last 28 only
        [keyAt(28)]: 20, // outside 28-day window
      },
    };

    const rhythm = buildRollingRhythm(state, today.getTime());
    expect(rhythm.days).toHaveLength(28);
    expect(rhythm.days.at(-1)?.isToday).toBe(true);
    expect(rhythm.days.at(-1)?.level).toBe(3);
    expect(rhythm.days.at(-4)?.level).toBe(2);
    expect(rhythm.days.at(-7)?.level).toBe(1);
    expect(rhythm.days.at(-2)?.level).toBe(0);
    expect(rhythm.activeDaysLast7).toBe(3);
    expect(rhythm.activeDaysLast28).toBe(4);
    expect(rhythm.practicedToday).toBe(true);
  });
});

describe('gamification/craft milestones', () => {
  it('evaluates all 6 non-farmable milestones strictly', () => {
    const nowMs = 20_000;
    const empty = evaluateCraftMilestones(createEmptyProgressState(), nowMs);
    expect(empty.map((m) => m.id)).toEqual(CRAFT_MILESTONE_IDS);
    expect(empty.every((m) => !m.earned && m.current === 0)).toBe(true);

    // 1. open-anchors: open-octaves + fret-landmarks at familiar+
    const openPositions = [
      ...getChapterById('open-octaves')!.positions,
      ...getChapterById('fret-landmarks')!.positions,
    ];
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

    // 2. bass-sub-1500: requires familiar+ AND ewmaResponseMs <= 1500
    const bassPositions = [
      ...getChapterById('string-6-naturals')!.positions,
      ...getChapterById('string-5-naturals')!.positions,
      ...getChapterById('string-4-octaves')!.positions,
    ];
    const bassSlow = withPositionsAtTier(bassPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: BASS_SUB_1500_MS + 100,
    });
    expect(
      evaluateCraftMilestones(bassSlow, nowMs).find(
        (m) => m.id === 'bass-sub-1500',
      )?.earned,
    ).toBe(false);
    const bassFast = withPositionsAtTier(bassPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: BASS_SUB_1500_MS,
    });
    expect(
      evaluateCraftMilestones(bassFast, nowMs).find(
        (m) => m.id === 'bass-sub-1500',
      )?.earned,
    ).toBe(true);

    // 3. b-string-fluent: familiar alone is not enough; requires fluent+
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

    // 4. enharmonic-bilingual: requires BOTH sharp and flat exposure on bass-accidentals
    const accPositions = getChapterById('bass-accidentals')!.positions;
    const sharpOnly = withPositionsAtTier(accPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      accidentalExposure: { sharp: 3, flat: 0 },
    });
    expect(
      evaluateCraftMilestones(sharpOnly, nowMs).find(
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

    // 5. full-neck-naturals: requires fluent+
    const naturalPositions = getChapterById('full-neck-naturals')!.positions;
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

    // 6. full-neck-sub-2s: requires all 78 positions familiar+ AND <= 2000ms
    const fullPositions = getChapterById('full-chromatic')!.positions;
    const fullSlow = withPositionsAtTier(fullPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: FULL_NECK_SUB_2S_MS + 50,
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
  it('plans 12 prompts with no sweep for a new user', () => {
    const empty = createEmptyProgressState();
    const plan = planDailyTuneUp(empty, 10_000);
    expect(plan.totalPrompts).toBe(12);
    expect(plan.sweepCount).toBe(0);
    expect(plan.dueCount).toBe(0);
    expect(plan.chapterCount).toBe(12);
    expect(plan.activeChapter?.id).toBe('open-octaves');
    expect(plan.pathComplete).toBe(false);

    const session = createGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      progress: empty,
      nowMs: 10_000,
      random: () => 0.1,
    });
    expect(session.kind).toBe('tune-up');
    expect(session.totalTargetPrompts).toBe(12);
    expect(session.drillKind).toBe('standard');
  });

  it('plans 16 prompts with a 6-string sweep and due reviews for a mid-path user', () => {
    const nowMs = 30 * DAY_MS;
    const base: ProgressState = {
      ...createEmptyProgressState(),
      unlockedChapterIds: [
        'fret-landmarks',
        'string-6-naturals',
        'string-1-mirror',
      ],
      cards: {
        'find-fret:6:0': makeCard(
          'find-fret',
          { stringNumber: 6, fret: 0 },
          {
            stabilityDays: 1,
            lastReviewMs: nowMs - 5 * DAY_MS,
          },
        ),
        'find-fret:5:0': makeCard(
          'find-fret',
          { stringNumber: 5, fret: 0 },
          {
            stabilityDays: 1,
            lastReviewMs: nowMs - 4 * DAY_MS,
          },
        ),
      },
    };
    const plan = planDailyTuneUp(base, nowMs);
    expect(plan.totalPrompts).toBe(16);
    expect(plan.sweepCount).toBe(6);
    expect(plan.dueCount).toBeGreaterThanOrEqual(2);
    expect(plan.sweepAccidentalFilter).toBe('natural');
    expect(plan.pathComplete).toBe(false);

    const session = createGuidedSession({
      kind: 'tune-up',
      focus: 'both',
      progress: base,
      nowMs,
      random: () => 0.1,
    });
    expect(session.kind).toBe('tune-up');
    expect(session.drillKind).toBe('one-note-sweep');
    expect(session.blocks[0]?.targetCount).toBe(10);
    expect(session.blocks[1]?.targetCount).toBe(6);
    expect(session.activeSweepEntry).not.toBeNull();
  });

  it('plans anti-pattern shuffled chromatic Tune-Up when the full path is mastered', () => {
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
    expect(plan.sweepCount).toBe(6);
    expect(plan.sweepPattern).toBe('anti-pattern');
    expect(plan.sweepDirection).toBe('shuffled');
    expect(plan.sweepAccidentalFilter).toBe('all');
  });

  it('computes medianSpeedDeltaMs, unlockedMilestoneIds, and cleanSweepRounds', () => {
    const nowMs = 50 * DAY_MS;
    const ch9 = getChapterById('full-neck-naturals')!;
    const before = createEmptyProgressState();
    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'ascending',
      progress: before,
      nowMs,
      random: () => 0.1,
    });
    let after = before;
    for (let i = 0; i < 6; i += 1) {
      const prompt = session.currentPrompt!;
      const submitted = submitSessionAttempt(
        session,
        {
          promptId: prompt.id,
          mode: 'find-fret',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 900,
          timestampMs: nowMs + i * 1_000,
          tappedPosition: prompt.position,
        },
        after,
      );
      after = submitted.progress;
      session = advanceSessionPrompt(submitted.session, after, {
        nowMs: nowMs + i * 1_000,
        random: () => 0.1,
      });
    }
    const cleanSummary = summarizeSession(session, before, after, nowMs);
    expect(cleanSummary.medianSpeedDeltaMs).toBeNull();
    expect(cleanSummary.cleanSweepRounds).toBe(1);

    // One miss in a sweep round disqualifies cleanSweepRounds.
    let dirtySession = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'ascending',
      progress: before,
      nowMs,
      random: () => 0.1,
    });
    let dirtyAfter = before;
    for (let i = 0; i < 6; i += 1) {
      const prompt = dirtySession.currentPrompt!;
      const isCorrect = i !== 2;
      const submitted = submitSessionAttempt(
        dirtySession,
        {
          promptId: prompt.id,
          mode: 'find-fret',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: isCorrect,
          firstAttempt: true,
          responseMs: 900,
          timestampMs: nowMs + i * 1_000,
          tappedPosition: isCorrect
            ? prompt.position
            : {
                stringNumber: prompt.position.stringNumber,
                fret: (prompt.position.fret + 1) % 12,
              },
        },
        dirtyAfter,
      );
      dirtyAfter = submitted.progress;
      dirtySession = advanceSessionPrompt(submitted.session, dirtyAfter, {
        nowMs: nowMs + i * 1_000,
        random: () => 0.1,
      });
    }
    expect(
      summarizeSession(dirtySession, before, dirtyAfter, nowMs)
        .cleanSweepRounds,
    ).toBeUndefined();

    // Speed delta (faster = negative, slower = positive) and newly unlocked milestones.
    const openPositions = [
      ...getChapterById('open-octaves')!.positions,
      ...getChapterById('fret-landmarks')!.positions,
    ];
    const almostOpen = withPositionsAtTier(openPositions.slice(0, -1), {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 2_000,
    });
    const fullOpen = withPositionsAtTier(openPositions, {
      stabilityDays: 6,
      reps: 3,
      recentOutcomes: [true, true, true],
      ewmaResponseMs: 1_200,
    });
    const lastPos = openPositions.at(-1)!;
    const baseSession = createGuidedSession({
      kind: 'chapter',
      chapter: getChapterById('open-octaves')!,
      focus: 'find-fret',
      progress: almostOpen,
      nowMs,
      random: () => 0.1,
    });
    const fasterSession = {
      ...baseSession,
      attempts: [
        {
          promptId: 1,
          promptKey: 'find:6:0',
          mode: 'find-fret' as const,
          position: openPositions[0]!,
          pitchClass: 4 as const,
          correct: true,
          responseMs: 1_200,
          inputSource: 'touch' as const,
        },
        {
          promptId: 2,
          promptKey: 'find:last',
          mode: 'find-fret' as const,
          position: lastPos,
          pitchClass: 4 as const,
          correct: true,
          responseMs: 1_200,
          inputSource: 'touch' as const,
        },
      ],
    };
    const fasterSummary = summarizeSession(
      fasterSession,
      almostOpen,
      fullOpen,
      nowMs,
    );
    expect(fasterSummary.medianSpeedDeltaMs).toBe(-800);
    expect(fasterSummary.unlockedMilestoneIds).toEqual(['open-anchors']);

    const slowerSession = {
      ...fasterSession,
      attempts: fasterSession.attempts.map((a) => ({
        ...a,
        responseMs: 2_600,
      })),
    };
    expect(
      summarizeSession(slowerSession, almostOpen, fullOpen, nowMs)
        .medianSpeedDeltaMs,
    ).toBe(600);
  });
});
