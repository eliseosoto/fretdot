import {
  CIRCLE_OF_FOURTHS,
  DEFAULT_CURRICULUM_TRACK,
  acknowledgeBlockTransition,
  advanceSessionPrompt,
  completeGuidedSession,
  createEmptyProgressState,
  createGuidedSession,
  createOneNoteSweepPrompts,
  getChapterById,
  getTrackProgress,
  isCardDue,
  markChapterTestedOut,
  progressItemKey,
  resolveDefaultSweepConfig,
  resolveSessionOrder,
  revealSessionPrompt,
  selectAdaptivePrompt,
  submitSessionAttempt,
  summarizeSession,
  syncStickyUnlocks,
  type CurriculumTrack,
  type GuidedSessionState,
} from '$lib/progress';

function runSession(
  initial: GuidedSessionState,
  options: {
    correctFn?: (index: number) => boolean;
    responseMs?: number;
    random?: () => number;
  } = {},
) {
  const correctFn = options.correctFn ?? (() => true);
  const responseMs = options.responseMs ?? 1_200;
  const random = options.random ?? (() => 0.25);

  const beforeProgress = createEmptyProgressState();
  let progress = beforeProgress;
  let session = initial;
  let idx = 0;

  while (!session.completed && session.currentPrompt) {
    const prompt = session.currentPrompt;
    const correct = correctFn(idx);
    const event =
      prompt.mode === 'find-fret'
        ? {
            promptId: prompt.id,
            mode: 'find-fret' as const,
            targetPosition: prompt.position,
            targetPitchClass: prompt.note.pitchClass,
            correct,
            firstAttempt: true,
            responseMs,
            timestampMs: idx * 2_000,
            tappedPosition: prompt.position,
          }
        : {
            promptId: prompt.id,
            mode: 'name-note' as const,
            targetPosition: prompt.position,
            targetPitchClass: prompt.note.pitchClass,
            correct,
            firstAttempt: true,
            responseMs,
            timestampMs: idx * 2_000,
            guessedPitchClass: prompt.note.pitchClass,
          };

    const submitted = submitSessionAttempt(session, event, progress);
    session = submitted.session;
    progress = submitted.progress;
    session = acknowledgeBlockTransition(
      advanceSessionPrompt(session, progress, {
        nowMs: idx * 2_000,
        random,
      }),
    );
    idx += 1;
  }

  return { session, beforeProgress, afterProgress: progress };
}

describe('adaptive guided sessions', () => {
  it('runs a two-block 8 Find -> 8 Name chapter session and single-focus sessions', () => {
    const ch3 = getChapterById('string-6-naturals')!;
    let progress = createEmptyProgressState();

    const bothSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'both',
      progress,
      random: () => 0.3,
    });
    expect(bothSession.blocks).toEqual([
      { mode: 'find-fret', targetCount: 8, completedCount: 0 },
      { mode: 'name-note', targetCount: 8, completedCount: 0 },
    ]);
    expect(bothSession.currentPrompt?.mode).toBe('find-fret');

    let current = bothSession;
    for (let i = 0; i < 8; i += 1) {
      const prompt = current.currentPrompt!;
      const res = submitSessionAttempt(
        current,
        {
          promptId: prompt.id,
          mode: 'find-fret',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 1_000,
          timestampMs: i * 1_000,
          tappedPosition: prompt.position,
        },
        progress,
      );
      progress = res.progress;
      current = advanceSessionPrompt(res.session, progress, {
        random: () => 0.3,
      });
    }
    expect(current.currentBlockIndex).toBe(1);
    expect(current.blockTransitionPending).toBe(true);
    expect(current.currentPrompt?.mode).toBe('name-note');

    const findOnly = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      random: () => 0.3,
    });
    expect(findOnly.blocks).toEqual([
      { mode: 'find-fret', targetCount: 16, completedCount: 0 },
    ]);
  });

  it('re-queues missed prompts after 2 prompts and interleaves unlocked review positions', () => {
    const ch1 = getChapterById('open-octaves')!;
    const ch3 = getChapterById('string-6-naturals')!;
    let progress = markChapterTestedOut(createEmptyProgressState(), ch1.id, 0);

    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      reviewRatio: 0,
      random: () => 0.1,
    });
    const missedKey = session.currentPrompt!.key;

    // Miss prompt 0.
    let res = submitSessionAttempt(
      session,
      {
        promptId: session.currentPrompt!.id,
        mode: 'find-fret',
        targetPosition: session.currentPrompt!.position,
        targetPitchClass: session.currentPrompt!.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 2_000,
        timestampMs: 0,
        tappedPosition: { stringNumber: 6, fret: 4 },
      },
      progress,
    );
    progress = res.progress;
    session = advanceSessionPrompt(res.session, progress, {
      random: () => 0.4,
    });
    expect(session.missedQueue).toHaveLength(1);
    expect(session.missedQueue[0]?.key).toBe(missedKey);

    // Next prompt (countdown 1) should not be the missed prompt yet if avoidable.
    const prompt1 = session.currentPrompt!;
    res = submitSessionAttempt(
      session,
      {
        promptId: prompt1.id,
        mode: 'find-fret',
        targetPosition: prompt1.position,
        targetPitchClass: prompt1.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 2_000,
        tappedPosition: prompt1.position,
      },
      progress,
    );
    progress = res.progress;
    session = advanceSessionPrompt(res.session, progress, {
      random: () => 0.8,
    });

    // Prompt 2 triggers re-queue of the missed key (countdown hit 0).
    expect(session.currentPrompt?.key).toBe(missedKey);
    expect(session.missedQueue).toHaveLength(0);

    // With reviewRatio=1, prompts come from earlier unlocked Chapter 1 positions not in Ch 3.
    const reviewSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      reviewRatio: 1,
      random: () => 0.0,
    });
    expect(reviewSession.reviewPositions.length).toBeGreaterThan(0);
    expect(reviewSession.currentPrompt?.position.stringNumber).not.toBe(6);
  });

  it('orders Chapter 9 one-note-sweep prompts across all 6 strings for one pitch class', () => {
    const progress = createEmptyProgressState();
    const sweep = createOneNoteSweepPrompts({
      progress,
      count: 6,
      random: () => 0,
    });
    expect(sweep).toHaveLength(6);
    const pitchClasses = new Set(sweep.map((entry) => entry.pitchClass));
    expect(pitchClasses.size).toBe(1);
    expect(sweep.map((entry) => entry.position.stringNumber)).toEqual([
      6, 5, 4, 3, 2, 1,
    ]);
    expect(sweep.every((entry) => entry.roundIndex === 0)).toBe(true);
    expect(sweep[0]?.stringOrder).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('persists test-out unlocks via completeGuidedSession and blocks skip loopholes', () => {
    const ch1 = getChapterById('open-octaves')!;
    const progress = createEmptyProgressState();

    const passInit = createGuidedSession({
      kind: 'test-out',
      chapter: ch1,
      progress,
      random: () => 0.2,
    });
    expect(passInit.order).toBe('interleaved');
    expect(passInit.totalTargetPrompts).toBe(10);
    expect(passInit.reviewRatio).toBe(0);

    const passed = runSession(passInit, {
      correctFn: (idx) => idx < 8,
      responseMs: 1_500,
    });
    const completed = completeGuidedSession(
      passed.session,
      passed.beforeProgress,
      passed.afterProgress,
      20_000,
      DEFAULT_CURRICULUM_TRACK,
    );
    expect(completed.summary.testOutPassed).toBe(true);
    expect(completed.summary.accuracy).toBeCloseTo(0.8, 5);
    expect(completed.summary.medianResponseMs).toBe(1_500);
    expect(completed.summary.leveledUp.length).toBeGreaterThan(0);
    expect(completed.summary.unlockedChapterIds).toContain('fret-landmarks');
    expect(completed.progress.testedOutChapterIds).toContain(ch1.id);
    expect(completed.progress.totalSessionsCompleted).toBe(1);
    const trackAfter = getTrackProgress(completed.progress, 20_000);
    expect(trackAfter[1]?.unlocked).toBe(true);

    // Raw summarizeSession without committing markChapterTestedOut reports truth (no phantom unlock).
    const uncommitted = summarizeSession(
      passed.session,
      passed.beforeProgress,
      passed.afterProgress,
      20_000,
      DEFAULT_CURRICULUM_TRACK,
    );
    expect(uncommitted.unlockedChapterIds).toEqual([]);

    // Answering 1 right and skipping the other 9 must NOT pass test-out.
    let skippedSession = createGuidedSession({
      kind: 'test-out',
      chapter: ch1,
      progress,
      random: () => 0.2,
    });
    const first = skippedSession.currentPrompt!;
    const answeredFirst = submitSessionAttempt(
      skippedSession,
      {
        promptId: first.id,
        mode: 'find-fret',
        targetPosition: first.position,
        targetPitchClass: first.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 900,
        timestampMs: 1_000,
        tappedPosition: first.position,
      },
      progress,
    );
    skippedSession = answeredFirst.session;
    for (let i = 0; i < 10; i += 1) {
      skippedSession = advanceSessionPrompt(
        skippedSession,
        answeredFirst.progress,
        { random: () => 0.2 },
      );
    }
    const skipResult = completeGuidedSession(
      skippedSession,
      progress,
      answeredFirst.progress,
      20_000,
    );
    expect(skipResult.summary.totalPrompts).toBe(10);
    expect(skipResult.summary.accuracy).toBeCloseTo(0.1, 5);
    expect(skipResult.summary.testOutPassed).toBe(false);
    expect(skipResult.progress.testedOutChapterIds).toEqual([]);
  });

  it('guards submitSessionAttempt against duplicates/mismatches, supports weak-spots, and filters outliers/perfect weakestPositions', () => {
    const ch3 = getChapterById('string-6-naturals')!;
    const progress = createEmptyProgressState();
    const session = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      random: () => 0.2,
    });
    const prompt = session.currentPrompt!;

    // Mismatched promptId is ignored.
    const wrongId = submitSessionAttempt(
      session,
      {
        promptId: prompt.id + 99,
        mode: 'find-fret',
        targetPosition: prompt.position,
        targetPitchClass: prompt.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 1_000,
        tappedPosition: prompt.position,
      },
      progress,
    );
    expect(wrongId.session).toBe(session);
    expect(wrongId.progress).toBe(progress);

    // Valid answer succeeds once; duplicate after answered is ignored.
    const firstValid = submitSessionAttempt(
      session,
      {
        promptId: prompt.id,
        mode: 'find-fret',
        targetPosition: prompt.position,
        targetPitchClass: prompt.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 1_000,
        tappedPosition: prompt.position,
      },
      progress,
    );
    const duplicate = submitSessionAttempt(
      firstValid.session,
      {
        promptId: prompt.id,
        mode: 'find-fret',
        targetPosition: prompt.position,
        targetPitchClass: prompt.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 1_100,
        tappedPosition: prompt.position,
      },
      firstValid.progress,
    );
    expect(duplicate.session).toBe(firstValid.session);
    expect(duplicate.progress).toBe(firstValid.progress);

    // Fast 100%-correct weak-spots session returns empty weakestPositions.
    const weakInit = createGuidedSession({
      kind: 'weak-spots',
      progress: firstValid.progress,
      nowMs: 2_000,
      random: () => 0.3,
    });
    expect(weakInit.totalTargetPrompts).toBe(12);
    const weakRun = runSession(weakInit, { responseMs: 900 });
    const weakSummary = summarizeSession(
      weakRun.session,
      weakRun.beforeProgress,
      weakRun.afterProgress,
      30_000,
    );
    expect(weakSummary.weakestPositions).toEqual([]);

    // Distracted outlier (20s) is excluded from medianResponseMs and weakestPositions.
    const outlierInit = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress,
      random: () => 0.2,
    });
    let outlierSession = outlierInit;
    let outlierProgress = progress;
    for (let i = 0; i < 16; i += 1) {
      const p = outlierSession.currentPrompt!;
      const res = submitSessionAttempt(
        outlierSession,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: i === 0 ? 20_000 : 1_000,
          timestampMs: i * 1_000,
          tappedPosition: p.position,
        },
        outlierProgress,
      );
      outlierProgress = res.progress;
      outlierSession = advanceSessionPrompt(res.session, outlierProgress, {
        nowMs: i * 1_000,
        random: () => 0.2,
      });
    }
    const outlierSummary = summarizeSession(
      outlierSession,
      progress,
      outlierProgress,
      20_000,
    );
    expect(outlierSummary.medianResponseMs).toBe(1_000);
    expect(outlierSummary.weakestPositions).toEqual([]);
  });

  it('keeps missed re-asks and lapsedCardKeys scaffold-only and preserves missed accidental spelling', () => {
    const ch10 = getChapterById('bass-accidentals')!;
    let progress = createEmptyProgressState();
    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch10,
      focus: 'find-fret',
      progress,
      reviewRatio: 0,
      random: () => 0.1,
    });

    const missedPrompt = session.currentPrompt!;
    const missedCardKey = progressItemKey('find-fret', missedPrompt.position);
    const missedAccidental = missedPrompt.accidental;

    let res = submitSessionAttempt(
      session,
      {
        promptId: missedPrompt.id,
        mode: 'find-fret',
        targetPosition: missedPrompt.position,
        targetPitchClass: missedPrompt.note.pitchClass,
        correct: false,
        firstAttempt: true,
        accidental: missedAccidental,
        responseMs: 2_000,
        timestampMs: 1_000,
        tappedPosition: {
          stringNumber: missedPrompt.position.stringNumber,
          fret: 0,
        },
      },
      progress,
    );
    progress = res.progress;
    const cardAfterLapse = progress.cards[missedCardKey]!;
    expect(cardAfterLapse.reps).toBe(1);
    expect(cardAfterLapse.lapses).toBe(1);
    expect(cardAfterLapse.recentOutcomes).toEqual([false]);
    expect(isCardDue(cardAfterLapse, 1_000)).toBe(true);

    // Advance through one filler prompt, then land on the queued re-ask.
    session = advanceSessionPrompt(res.session, progress, {
      nowMs: 2_000,
      random: () => 0.5,
    });
    const filler = session.currentPrompt!;
    res = submitSessionAttempt(
      session,
      {
        promptId: filler.id,
        mode: 'find-fret',
        targetPosition: filler.position,
        targetPitchClass: filler.note.pitchClass,
        correct: true,
        firstAttempt: true,
        accidental: filler.accidental,
        responseMs: 1_000,
        timestampMs: 3_000,
        tappedPosition: filler.position,
      },
      progress,
    );
    progress = res.progress;
    session = advanceSessionPrompt(res.session, progress, {
      nowMs: 4_000,
      random: () => 0.9,
    });

    expect(session.currentPromptIsReask).toBe(true);
    expect(session.currentPrompt?.key).toBe(missedPrompt.key);
    expect(session.currentPrompt?.accidental).toBe(missedAccidental);

    // Answering the re-ask right must NOT mutate FSRS or clear isDue.
    const reaskRes = submitSessionAttempt(
      session,
      {
        promptId: session.currentPrompt!.id,
        mode: 'find-fret',
        targetPosition: session.currentPrompt!.position,
        targetPitchClass: session.currentPrompt!.note.pitchClass,
        correct: true,
        firstAttempt: true,
        accidental: session.currentPrompt!.accidental,
        responseMs: 900,
        timestampMs: 5_000,
        tappedPosition: session.currentPrompt!.position,
      },
      progress,
    );
    expect(reaskRes.progress).toBe(progress);
    const cardAfterReask = reaskRes.progress.cards[missedCardKey]!;
    expect(cardAfterReask.reps).toBe(1);
    expect(cardAfterReask.lapses).toBe(1);
    expect(cardAfterReask.recentOutcomes).toEqual([false]);
    expect(cardAfterReask.stabilityDays).toBe(cardAfterLapse.stabilityDays);
    expect(isCardDue(cardAfterReask, 5_000)).toBe(true);

    // Even if a random non-reask picks a card still in lapsedCardKeys, FSRS stays unchanged.
    const forcedRepickSession: GuidedSessionState = {
      ...reaskRes.session,
      currentPromptIsReask: false,
      currentPromptAnswered: false,
      currentPrompt: { ...missedPrompt, id: 999 },
    };
    const repickRes = submitSessionAttempt(
      forcedRepickSession,
      {
        promptId: 999,
        mode: 'find-fret',
        targetPosition: missedPrompt.position,
        targetPitchClass: missedPrompt.note.pitchClass,
        correct: true,
        firstAttempt: true,
        responseMs: 800,
        timestampMs: 6_000,
        tappedPosition: missedPrompt.position,
      },
      reaskRes.progress,
    );
    expect(repickRes.progress).toBe(reaskRes.progress);
  });

  it('revealSessionPrompt logs one clean lapse, queues re-ask outside test-out, and counts against test-out 80%', () => {
    const ch3 = getChapterById('string-6-naturals')!;
    const empty = createEmptyProgressState();

    // Chapter session: Reveal queues a re-ask and records a single lapse.
    const chapterInit = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'find-fret',
      progress: empty,
      reviewRatio: 0,
      random: () => 0.1,
    });
    const first = chapterInit.currentPrompt!;
    const revealed = revealSessionPrompt(chapterInit, empty, {
      responseMs: 1_500,
      timestampMs: 1_000,
    });
    expect(revealed.session.currentPromptAnswered).toBe(true);
    expect(revealed.session.missedQueue).toHaveLength(1);
    expect(revealed.session.attempts).toHaveLength(1);
    expect(revealed.session.attempts[0]?.correct).toBe(false);
    expect(
      revealed.progress.cards[progressItemKey('find-fret', first.position)]
        ?.lapses,
    ).toBe(1);

    // Wrong tap followed by Reveal does NOT double-lapse.
    const afterWrong = submitSessionAttempt(
      chapterInit,
      {
        promptId: first.id,
        mode: 'find-fret',
        targetPosition: first.position,
        targetPitchClass: first.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 800,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 4 },
      },
      empty,
    );
    const revealAfterWrong = revealSessionPrompt(
      afterWrong.session,
      afterWrong.progress,
      { responseMs: 1_800, timestampMs: 2_000 },
    );
    expect(revealAfterWrong.session.currentPromptAnswered).toBe(true);
    expect(revealAfterWrong.session.attempts).toHaveLength(1);
    expect(revealAfterWrong.progress).toBe(afterWrong.progress);

    // Test-out: Reveal does NOT queue a re-ask and counts against the 80% threshold.
    let testOut = createGuidedSession({
      kind: 'test-out',
      chapter: ch3,
      progress: empty,
      random: () => 0.2,
    });
    let testOutProgress = empty;
    for (let i = 0; i < 10; i += 1) {
      if (i < 3) {
        const rev = revealSessionPrompt(testOut, testOutProgress, {
          responseMs: 1_000,
          timestampMs: i * 1_000,
        });
        expect(rev.session.missedQueue).toEqual([]);
        testOut = rev.session;
        testOutProgress = rev.progress;
      } else {
        const p = testOut.currentPrompt!;
        const sub = submitSessionAttempt(
          testOut,
          p.mode === 'find-fret'
            ? {
                promptId: p.id,
                mode: 'find-fret',
                targetPosition: p.position,
                targetPitchClass: p.note.pitchClass,
                correct: true,
                firstAttempt: true,
                responseMs: 1_000,
                timestampMs: i * 1_000,
                tappedPosition: p.position,
              }
            : {
                promptId: p.id,
                mode: 'name-note',
                targetPosition: p.position,
                targetPitchClass: p.note.pitchClass,
                correct: true,
                firstAttempt: true,
                responseMs: 1_000,
                timestampMs: i * 1_000,
                guessedPitchClass: p.note.pitchClass,
              },
          testOutProgress,
        );
        testOut = sub.session;
        testOutProgress = sub.progress;
      }
      testOut = acknowledgeBlockTransition(
        advanceSessionPrompt(testOut, testOutProgress, {
          nowMs: i * 1_000,
          random: () => 0.2,
        }),
      );
    }
    const testOutResult = completeGuidedSession(
      testOut,
      empty,
      testOutProgress,
      20_000,
    );
    expect(testOutResult.summary.accuracy).toBeCloseTo(0.7, 5);
    expect(testOutResult.summary.testOutPassed).toBe(false);
  });

  it('tilts weak-spots blocks from unpadded 1-3 weak spots, symmetrically, and breaks ties evenly', () => {
    const pos = { stringNumber: 6 as const, fret: 3 };
    const findAhead = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('find-fret', pos)]: {
          key: progressItemKey('find-fret', pos),
          mode: 'find-fret' as const,
          position: pos,
          stabilityDays: 10,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 4,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true, true, true, true],
        },
      },
    };
    const tiltToName = createGuidedSession({
      kind: 'weak-spots',
      focus: 'both',
      orderPreference: 'blocked',
      progress: findAhead,
      nowMs: 1_000,
      random: () => 0.1,
    });
    // Even with only 1 weak spot (padded to 12 candidates), unpadded tilt yields 8 Name / 4 Find.
    expect(tiltToName.blocks).toEqual([
      { mode: 'name-note', targetCount: 8, completedCount: 0 },
      { mode: 'find-fret', targetCount: 4, completedCount: 0 },
    ]);
    const calcMaxRun = (modes: readonly string[]): number => {
      let best = 0;
      let cur = 0;
      let prev = '';
      for (const m of modes) {
        cur = m === prev ? cur + 1 : 1;
        prev = m;
        best = Math.max(best, cur);
      }
      return best;
    };
    for (const r of [0, 0.99]) {
      const tiltToNameMixed = createGuidedSession({
        kind: 'weak-spots',
        focus: 'both',
        progress: findAhead,
        nowMs: 1_000,
        random: () => r,
      });
      expect(tiltToNameMixed.order).toBe('interleaved');
      expect(tiltToNameMixed.modeSchedule?.[0]).toBe('name-note');
      expect(
        tiltToNameMixed.modeSchedule?.filter((m) => m === 'name-note'),
      ).toHaveLength(8);
      expect(
        tiltToNameMixed.modeSchedule?.filter((m) => m === 'find-fret'),
      ).toHaveLength(4);
      expect(
        calcMaxRun(tiltToNameMixed.modeSchedule ?? []),
      ).toBeLessThanOrEqual(2);
    }

    const nameAhead = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('name-note', pos)]: {
          key: progressItemKey('name-note', pos),
          mode: 'name-note' as const,
          position: pos,
          stabilityDays: 10,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 4,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true, true, true, true],
        },
      },
    };
    const tiltToFind = createGuidedSession({
      kind: 'weak-spots',
      focus: 'both',
      orderPreference: 'blocked',
      progress: nameAhead,
      nowMs: 1_000,
      random: () => 0.1,
    });
    expect(tiltToFind.blocks).toEqual([
      { mode: 'find-fret', targetCount: 8, completedCount: 0 },
      { mode: 'name-note', targetCount: 4, completedCount: 0 },
    ]);
    for (const r of [0, 0.99]) {
      const tiltToFindMixed = createGuidedSession({
        kind: 'weak-spots',
        focus: 'both',
        progress: nameAhead,
        nowMs: 1_000,
        random: () => r,
      });
      expect(tiltToFindMixed.order).toBe('interleaved');
      expect(tiltToFindMixed.modeSchedule?.[0]).toBe('find-fret');
      expect(
        tiltToFindMixed.modeSchedule?.filter((m) => m === 'find-fret'),
      ).toHaveLength(8);
      expect(
        tiltToFindMixed.modeSchedule?.filter((m) => m === 'name-note'),
      ).toHaveLength(4);
      expect(
        calcMaxRun(tiltToFindMixed.modeSchedule ?? []),
      ).toBeLessThanOrEqual(2);
    }

    // Tie between 1 name-lagging and 1 find-lagging keeps balanced 6 / 6 blocks.
    const pos2 = { stringNumber: 5 as const, fret: 3 };
    const tied = {
      ...createEmptyProgressState(),
      cards: {
        ...findAhead.cards,
        [progressItemKey('name-note', pos2)]: {
          ...nameAhead.cards[progressItemKey('name-note', pos)]!,
          key: progressItemKey('name-note', pos2),
          position: pos2,
        },
      },
    };
    expect(
      createGuidedSession({
        kind: 'weak-spots',
        focus: 'both',
        orderPreference: 'blocked',
        progress: tied,
        nowMs: 1_000,
        random: () => 0.1,
      }).blocks,
    ).toEqual([
      { mode: 'find-fret', targetCount: 6, completedCount: 0 },
      { mode: 'name-note', targetCount: 6, completedCount: 0 },
    ]);
  });

  it('weights unseen/learning cards higher when opposite mode is ahead, caps lapsedCardKeys at 1.0, and filters waitingKeys', () => {
    const p0 = { stringNumber: 6 as const, fret: 1 };
    const p1 = { stringNumber: 6 as const, fret: 2 };
    const progress = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('find-fret', p1)]: {
          key: progressItemKey('find-fret', p1),
          mode: 'find-fret' as const,
          position: p1,
          stabilityDays: 5,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 2,
          lapses: 0,
          ewmaResponseMs: 3_500,
          recentOutcomes: [true, true],
        },
      },
    };
    // Weights for name-note: p0 = 4.2 (unseen), p1 = 5.6 (unseen, opposite familiar). Total = 9.8.
    // random = 0.45 => target = 4.41 (> 4.2), picks p1.
    const boosted = selectAdaptivePrompt({
      mode: 'name-note',
      candidatePositions: [p0, p1],
      accidentalFilter: 'all',
      progress,
      reviewRatio: 0,
      random: () => 0.45,
    });
    expect(boosted.prompt.position).toEqual(p1);

    // Clean Learning card with Fluent opposite (4.4) beats ordinary clean Learning (3.8).
    const learningProgress = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('name-note', p0)]: {
          key: progressItemKey('name-note', p0),
          mode: 'name-note' as const,
          position: p0,
          stabilityDays: 1,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true],
        },
        [progressItemKey('name-note', p1)]: {
          key: progressItemKey('name-note', p1),
          mode: 'name-note' as const,
          position: p1,
          stabilityDays: 1,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true],
        },
        [progressItemKey('find-fret', p1)]: {
          key: progressItemKey('find-fret', p1),
          mode: 'find-fret' as const,
          position: p1,
          stabilityDays: 10,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 4,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true, true, true, true],
        },
      },
    };
    // Weights: p0 = 3.8, p1 = 4.4 (total 8.2). random = 0.49 => 4.018 (> 3.8), picks p1.
    expect(
      selectAdaptivePrompt({
        mode: 'name-note',
        candidatePositions: [p0, p1],
        accidentalFilter: 'all',
        progress: learningProgress,
        reviewRatio: 0,
        nowMs: 1_000,
        random: () => 0.49,
      }).prompt.position,
    ).toEqual(p1);

    // lapsedCardKeys caps p0 from 6.0 (recent false) down to 1.0, so p1 (4.2) wins at random = 0.3.
    const lapsedState = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('find-fret', p0)]: {
          key: progressItemKey('find-fret', p0),
          mode: 'find-fret' as const,
          position: p0,
          stabilityDays: 1,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 1,
          lapses: 1,
          ewmaResponseMs: null,
          recentOutcomes: [false],
        },
      },
    };
    expect(
      selectAdaptivePrompt({
        mode: 'find-fret',
        candidatePositions: [p0, p1],
        accidentalFilter: 'all',
        progress: lapsedState,
        lapsedCardKeys: [progressItemKey('find-fret', p0)],
        reviewRatio: 0,
        random: () => 0.3,
      }).prompt.position,
    ).toEqual(p1);

    // waitingKeys excludes p0 even when previousKey is a different card (p2).
    const p2 = { stringNumber: 6 as const, fret: 3 };
    const skipWaiting = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [p0, p1, p2],
      accidentalFilter: 'all',
      progress: createEmptyProgressState(),
      previousKey: 'find:6:7',
      missedQueue: [
        {
          mode: 'find-fret',
          key: 'find:6:5',
          position: p0,
          countdown: 1,
        },
      ],
      reviewRatio: 0,
      random: () => 0,
    });
    expect(skipWaiting.prompt.position).not.toEqual(p0);
  });

  it('protects 0/12 octave twin in lapsedCardKeys, handles single-candidate re-ask fallback, and guards blockTransitionPending', () => {
    const ch1 = getChapterById('open-octaves')!;
    const empty = createEmptyProgressState();
    const openSession: GuidedSessionState = {
      ...createGuidedSession({
        kind: 'chapter',
        chapter: ch1,
        focus: 'find-fret',
        progress: empty,
        reviewRatio: 0,
        random: () => 0,
      }),
      currentPrompt: {
        id: 1,
        mode: 'find-fret',
        key: 'find:6:4',
        position: { stringNumber: 6, fret: 0 },
        note: {
          midi: 40,
          pitchClass: 4,
          octave: 2,
          frequencyHz: 82.4069,
          position: { stringNumber: 6, fret: 0 },
        },
        accidental: 'sharp',
      },
    };
    const missedOpen = submitSessionAttempt(
      openSession,
      {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: false,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 1 },
      },
      empty,
    );
    expect(missedOpen.session.lapsedCardKeys).toContain('find-fret:6:0');
    expect(missedOpen.session.lapsedCardKeys).toContain('find-fret:6:12');

    // Tapping fret 12 later in the same session leaves both cards untouched.
    const octaveRepick = submitSessionAttempt(
      {
        ...missedOpen.session,
        currentPromptAnswered: false,
        currentPrompt: { ...openSession.currentPrompt!, id: 2 },
      },
      {
        promptId: 2,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 800,
        timestampMs: 2_000,
        tappedPosition: { stringNumber: 6, fret: 12 },
      },
      missedOpen.progress,
    );
    expect(octaveRepick.progress).toBe(missedOpen.progress);

    // Single-candidate pool with ready missed entry still drains queue & preserves spelling.
    const singleFallback = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [{ stringNumber: 6, fret: 4 }],
      accidentalFilter: 'all',
      progress: empty,
      previousKey: 'find:6:8',
      missedQueue: [
        {
          mode: 'find-fret',
          key: 'find:6:8',
          position: { stringNumber: 6, fret: 4 },
          countdown: 0,
          accidental: 'sharp',
        },
      ],
      reviewRatio: 0,
      random: () => 0.9,
    });
    expect(singleFallback.fromMissedQueue).toBe(true);
    expect(singleFallback.missedQueue).toEqual([]);
    expect(singleFallback.prompt.accidental).toBe('sharp');

    // blockTransitionPending blocks both submitSessionAttempt and revealSessionPrompt.
    const pendingSession: GuidedSessionState = {
      ...openSession,
      blockTransitionPending: true,
    };
    const blockedSubmit = submitSessionAttempt(
      pendingSession,
      {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 900,
        timestampMs: 3_000,
        tappedPosition: { stringNumber: 6, fret: 0 },
      },
      empty,
    );
    expect(blockedSubmit.session).toBe(pendingSession);
    expect(blockedSubmit.progress).toBe(empty);
    const blockedReveal = revealSessionPrompt(pendingSession, empty, {
      responseMs: 500,
      timestampMs: 3_000,
    });
    expect(blockedReveal.session).toBe(pendingSession);
    expect(blockedReveal.progress).toBe(empty);
  });

  it('supports name-note reveal, re-ask reveal, idempotency, and excludes misses/reveals from medianResponseMs', () => {
    const ch10 = getChapterById('bass-accidentals')!;
    const empty = createEmptyProgressState();
    const nameSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch10,
      focus: 'name-note',
      progress: empty,
      reviewRatio: 0,
      random: () => 0.1,
    });
    const namePrompt = nameSession.currentPrompt!;
    const revealed = revealSessionPrompt(nameSession, empty, {
      responseMs: 350,
      timestampMs: 1_000,
    });
    expect(revealed.session.currentPromptAnswered).toBe(true);
    expect(revealed.session.attempts[0]?.revealed).toBe(true);
    expect(revealed.session.missedQueue).toHaveLength(1);
    expect(
      revealed.progress.cards[progressItemKey('name-note', namePrompt.position)]
        ?.lapses,
    ).toBe(1);

    // Second call is idempotent.
    const repeat = revealSessionPrompt(revealed.session, revealed.progress, {
      responseMs: 900,
      timestampMs: 2_000,
    });
    expect(repeat.session).toBe(revealed.session);
    expect(repeat.progress).toBe(revealed.progress);

    // Revealing a missed re-ask leaves FSRS untouched and re-queues preserving accidental.
    const reaskSession: GuidedSessionState = {
      ...revealed.session,
      currentPromptAnswered: false,
      currentPromptIsReask: true,
      missedQueue: [],
      currentPrompt: { ...namePrompt, id: 99, accidental: 'flat' },
    };
    const reaskReveal = revealSessionPrompt(reaskSession, revealed.progress, {
      responseMs: 400,
      timestampMs: 3_000,
    });
    expect(reaskReveal.progress).toBe(revealed.progress);
    expect(reaskReveal.session.currentPromptAnswered).toBe(true);
    expect(reaskReveal.session.missedQueue[0]?.accidental).toBe('flat');

    // summarizeSession excludes instant reveals / misses from medianResponseMs.
    const mixedSummary = summarizeSession(
      {
        ...revealed.session,
        attempts: [
          {
            promptId: 1,
            promptKey: 'find:6:3',
            mode: 'find-fret',
            position: { stringNumber: 6, fret: 3 },
            pitchClass: 7,
            correct: false,
            revealed: true,
            responseMs: 300,
            inputSource: 'touch',
          },
          {
            promptId: 2,
            promptKey: 'find:6:5',
            mode: 'find-fret',
            position: { stringNumber: 6, fret: 5 },
            pitchClass: 9,
            correct: true,
            responseMs: 2_400,
            inputSource: 'touch',
          },
        ],
      },
      empty,
      revealed.progress,
      5_000,
    );
    expect(mixedSummary.medianResponseMs).toBe(2_400);
  });

  it('syncs sticky unlocks on custom tracks and pre-syncs legacy progress before a miss', () => {
    const chA = {
      ...getChapterById('string-6-naturals')!,
      id: 'custom-a',
      trackId: 'custom',
      order: 1,
      prerequisites: [],
      positions: [
        { stringNumber: 6 as const, fret: 1 },
        { stringNumber: 6 as const, fret: 3 },
      ],
    };
    const chB = {
      ...chA,
      id: 'custom-b',
      order: 2,
      prerequisites: ['custom-a'],
      positions: [{ stringNumber: 6 as const, fret: 5 }],
    };
    const customTrack: CurriculumTrack = { id: 'custom', chapters: [chA, chB] };

    // Legacy state satisfies Ch A (2/2 = 100%) without unlockedChapterIds.
    const legacy = {
      ...createEmptyProgressState(),
      cards: Object.fromEntries(
        chA.positions.map((pos) => [
          progressItemKey('find-fret', pos),
          {
            key: progressItemKey('find-fret', pos),
            mode: 'find-fret' as const,
            position: pos,
            stabilityDays: 5,
            difficulty: 5,
            lastReviewMs: 0,
            reps: 2,
            lapses: 0,
            ewmaResponseMs: 3_000,
            recentOutcomes: [true, true],
          },
        ]),
      ),
    };
    const session = createGuidedSession({
      kind: 'chapter',
      chapter: chA,
      focus: 'find-fret',
      progress: legacy,
      reviewRatio: 0,
      track: customTrack,
      random: () => 0,
    });
    const p = session.currentPrompt!;
    const afterMiss = submitSessionAttempt(
      session,
      {
        promptId: p.id,
        mode: 'find-fret',
        targetPosition: p.position,
        targetPitchClass: p.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 1_500,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 0 },
      },
      legacy,
      customTrack,
    );
    expect(afterMiss.progress.unlockedChapterIds).toContain('custom-b');
    expect(syncStickyUnlocks(afterMiss.progress, 2_000, customTrack)).toBe(
      afterMiss.progress,
    );
  });

  it('balances sharp and flat spellings bidirectionally in Chapter 10 and during review draws', () => {
    const ch10 = getChapterById('bass-accidentals')!;
    let progress = createEmptyProgressState();
    const session = createGuidedSession({
      kind: 'chapter',
      chapter: ch10,
      focus: 'find-fret',
      progress,
      reviewRatio: 0,
      random: () => 0.1, // prefers 'sharp' when balanced
    });

    const first = session.currentPrompt!;
    expect(first.accidental).toBe('sharp');
    const submittedSharp = submitSessionAttempt(
      session,
      {
        promptId: first.id,
        mode: 'find-fret',
        targetPosition: first.position,
        targetPitchClass: first.note.pitchClass,
        correct: true,
        firstAttempt: true,
        accidental: first.accidental,
        responseMs: 1_000,
        timestampMs: 1_000,
        tappedPosition: first.position,
      },
      progress,
    );
    progress = submittedSharp.progress;
    expect(
      progress.cards[progressItemKey('find-fret', first.position)]
        ?.accidentalExposure,
    ).toEqual({ sharp: 1, flat: 0 });

    // Flip sharp -> flat even when random prefers sharp.
    const nextFlat = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [first.position],
      accidentalFilter: 'all',
      progress,
      reviewRatio: 0,
      random: () => 0.1,
    });
    expect(nextFlat.prompt.accidental).toBe('flat');

    // Flip flat -> sharp on reviewPool draws when flat leads.
    const flatHeavy = {
      ...progress,
      cards: {
        [progressItemKey('find-fret', first.position)]: {
          ...progress.cards[progressItemKey('find-fret', first.position)]!,
          accidentalExposure: { sharp: 0, flat: 2 },
        },
      },
    };
    const nextSharpReview = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [{ stringNumber: 6, fret: 3 }],
      reviewPositions: [first.position],
      accidentalFilter: 'all',
      progress: flatHeavy,
      reviewRatio: 1,
      random: () => 0.9, // prefers 'flat' when balanced
    });
    expect(nextSharpReview.fromReview).toBe(true);
    expect(nextSharpReview.prompt.accidental).toBe('sharp');
  });

  it('uses mode-calibrated Easy speed budgets without double-counting mic offset in summarizeSession', () => {
    const posName = { stringNumber: 6 as const, fret: 3 };
    const posFind = { stringNumber: 6 as const, fret: 5 };
    const posMicFindOk = { stringNumber: 5 as const, fret: 3 };
    const posMicFindSlow = { stringNumber: 5 as const, fret: 5 };
    const posMicNameOk = { stringNumber: 4 as const, fret: 3 };
    const posMicNameSlow = { stringNumber: 4 as const, fret: 5 };
    const posMixedSlow = { stringNumber: 3 as const, fret: 2 };
    const posTieFind = { stringNumber: 2 as const, fret: 5 };
    const posTieName = { stringNumber: 2 as const, fret: 8 };
    const empty = createEmptyProgressState();
    const makeSession = (
      attempts: Array<{
        promptId: number;
        promptKey: string;
        mode: 'find-fret' | 'name-note';
        position: { stringNumber: 1 | 2 | 3 | 4 | 5 | 6; fret: number };
        pitchClass: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
        correct: boolean;
        responseMs: number;
        inputSource: 'touch' | 'mic';
      }>,
    ) => ({
      kind: 'chapter' as const,
      trackId: 'standard',
      chapterId: 'open-octaves',
      focus: 'both' as const,
      drillKind: 'standard' as const,
      candidatePositions: attempts.map((a) => a.position),
      reviewPositions: [],
      accidentalFilter: 'natural' as const,
      blocks: [],
      currentBlockIndex: 0,
      blockTransitionPending: false,
      completed: true,
      nextPromptId: attempts.length + 1,
      currentPrompt: null,
      currentPromptAnswered: false,
      currentPromptIsReask: false,
      lapsedCardKeys: [],
      missedQueue: [],
      sweepQueue: [],
      attempts,
      reviewRatio: 0,
      totalTargetPrompts: attempts.length,
      completedPrompts: attempts.length,
      startedAtMs: 0,
    });

    // Touch: 2.0s name-note is Instant; 2.0s find-fret is slow.
    const touchSummary = summarizeSession(
      makeSession([
        {
          promptId: 1,
          promptKey: 'name:6:3',
          mode: 'name-note',
          position: posName,
          pitchClass: 7,
          correct: true,
          responseMs: 2_000,
          inputSource: 'touch',
        },
        {
          promptId: 2,
          promptKey: 'find:6:5',
          mode: 'find-fret',
          position: posFind,
          pitchClass: 9,
          correct: true,
          responseMs: 2_000,
          inputSource: 'touch',
        },
      ]),
      empty,
      empty,
      1_000,
    );
    expect(touchSummary.weakestPositions).toEqual([posFind]);

    // Mic: offset is applied exactly once (Find 2300 ok / 2500 slow; Name 2700 ok / 2750 slow).
    const micSummary = summarizeSession(
      makeSession([
        {
          promptId: 1,
          promptKey: 'find:5:3',
          mode: 'find-fret',
          position: posMicFindOk,
          pitchClass: 0,
          correct: true,
          responseMs: 2_300,
          inputSource: 'mic',
        },
        {
          promptId: 2,
          promptKey: 'find:5:5',
          mode: 'find-fret',
          position: posMicFindSlow,
          pitchClass: 2,
          correct: true,
          responseMs: 2_500,
          inputSource: 'mic',
        },
        {
          promptId: 3,
          promptKey: 'name:4:3',
          mode: 'name-note',
          position: posMicNameOk,
          pitchClass: 5,
          correct: true,
          responseMs: 2_700,
          inputSource: 'mic',
        },
        {
          promptId: 4,
          promptKey: 'name:4:5',
          mode: 'name-note',
          position: posMicNameSlow,
          pitchClass: 7,
          correct: true,
          responseMs: 2_750,
          inputSource: 'mic',
        },
      ]),
      empty,
      empty,
      1_000,
    );
    expect(micSummary.weakestPositions).toEqual([
      posMicFindSlow,
      posMicNameSlow,
    ]);

    // Multi-attempt accumulation keeps position flagged after a slow Find + fast Name,
    // and tie-breaking uses calibrated speed (Find 2200ms > Name 2250ms -> 1850ms).
    const tieSummary = summarizeSession(
      makeSession([
        {
          promptId: 1,
          promptKey: 'find:3:2',
          mode: 'find-fret',
          position: posMixedSlow,
          pitchClass: 9,
          correct: true,
          responseMs: 1_900,
          inputSource: 'touch',
        },
        {
          promptId: 2,
          promptKey: 'name:3:2',
          mode: 'name-note',
          position: posMixedSlow,
          pitchClass: 9,
          correct: true,
          responseMs: 800,
          inputSource: 'touch',
        },
        {
          promptId: 3,
          promptKey: 'find:2:5',
          mode: 'find-fret',
          position: posTieFind,
          pitchClass: 4,
          correct: true,
          responseMs: 2_200,
          inputSource: 'touch',
        },
        {
          promptId: 4,
          promptKey: 'name:2:8',
          mode: 'name-note',
          position: posTieName,
          pitchClass: 7,
          correct: true,
          responseMs: 2_250,
          inputSource: 'touch',
        },
      ]),
      empty,
      empty,
      1_000,
    );
    expect(tieSummary.weakestPositions).toEqual([
      posTieFind,
      posMixedSlow,
      posTieName,
    ]);
  });
});

describe('upgraded sweep engine and blocked-to-interleaved graduation', () => {
  it('supports descending, shuffled, circle-of-fourths, anti-pattern, and fret-12 sweeps', () => {
    const empty = createEmptyProgressState();

    // Defaults escalate with chapter status.
    expect(resolveDefaultSweepConfig('available')).toEqual({
      pattern: 'one-note',
      direction: 'ascending',
    });
    expect(resolveDefaultSweepConfig('familiar')).toEqual({
      pattern: 'circle-of-fourths',
      direction: 'descending',
    });
    expect(resolveDefaultSweepConfig('fluent')).toEqual({
      pattern: 'anti-pattern',
      direction: 'shuffled',
    });
    expect(resolveDefaultSweepConfig('mastered')).toEqual({
      pattern: 'anti-pattern',
      direction: 'shuffled',
    });

    // Descending 1->6.
    const desc = createOneNoteSweepPrompts({
      progress: empty,
      count: 6,
      direction: 'descending',
      random: () => 0,
    });
    expect(desc.map((e) => e.position.stringNumber)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(desc[0]?.stringOrder).toEqual([1, 2, 3, 4, 5, 6]);

    // Shuffled visits every string 1..6 once per round in a non-trivial order,
    // sets stringOrder to the exact visited sequence, and varies across rounds.
    const rngValues = [
      0.42, 0.13, 0.77, 0.25, 0.91, 0.08, 0.64, 0.31, 0.55, 0.83,
    ];
    let rngIdx = 0;
    const seqRng = () => rngValues[rngIdx++ % rngValues.length]!;
    const shuffled = createOneNoteSweepPrompts({
      progress: empty,
      count: 12,
      direction: 'shuffled',
      random: seqRng,
    });
    expect(shuffled).toHaveLength(12);
    const round0 = shuffled.slice(0, 6);
    const round1 = shuffled.slice(6, 12);
    const r0Order = round0.map((e) => e.position.stringNumber);
    const r1Order = round1.map((e) => e.position.stringNumber);
    expect([...r0Order].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...r1Order].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r0Order).not.toEqual([6, 5, 4, 3, 2, 1]);
    expect(r0Order).not.toEqual([1, 2, 3, 4, 5, 6]);
    expect(r1Order).not.toEqual(r0Order);
    expect(round0.every((e) => e.roundIndex === 0)).toBe(true);
    expect(round1.every((e) => e.roundIndex === 1)).toBe(true);
    expect(
      round0.every((e) => e.stringOrder.join(',') === r0Order.join(',')),
    ).toBe(true);
    expect(
      round1.every((e) => e.stringOrder.join(',') === r1Order.join(',')),
    ).toBe(true);

    // Circle of Fourths (natural starts at C -> F -> B -> E -> A -> D -> G).
    const fourthsNat = createOneNoteSweepPrompts({
      progress: empty,
      count: 42,
      pattern: 'circle-of-fourths',
      accidentalFilter: 'natural',
      random: () => 0,
    });
    const natOrder = [0, 6, 12, 18, 24, 30, 36].map(
      (idx) => fourthsNat[idx]!.pitchClass,
    );
    expect(natOrder).toEqual([0, 5, 11, 4, 9, 2, 7]);

    // Weakest-note Circle of Fourths shifts start to D (lapsed on string 6 fret 10).
    const lapsedD = {
      ...empty,
      cards: {
        [progressItemKey('find-fret', { stringNumber: 6, fret: 10 })]: {
          key: progressItemKey('find-fret', { stringNumber: 6, fret: 10 }),
          mode: 'find-fret' as const,
          position: { stringNumber: 6 as const, fret: 10 },
          stabilityDays: 0.4,
          difficulty: 7,
          lastReviewMs: 0,
          reps: 1,
          lapses: 1,
          ewmaResponseMs: 3_500,
          recentOutcomes: [false],
        },
      },
    };
    const fourthsWeakD = createOneNoteSweepPrompts({
      progress: lapsedD,
      count: 42,
      pattern: 'circle-of-fourths',
      accidentalFilter: 'natural',
      random: () => 0,
    });
    expect(
      [0, 6, 12, 18, 24, 30, 36].map((idx) => fourthsWeakD[idx]!.pitchClass),
    ).toEqual([2, 7, 0, 5, 11, 4, 9]);

    // Explicit startPitchClass rotates Circle of Fourths cleanly.
    const fourthsFromA = createOneNoteSweepPrompts({
      progress: empty,
      count: 18,
      pattern: 'circle-of-fourths',
      accidentalFilter: 'natural',
      startPitchClass: 9,
      random: () => 0,
    });
    expect([0, 6, 12].map((i) => fourthsFromA[i]!.pitchClass)).toEqual([
      9, 2, 7,
    ]);

    // Chromatic Circle of Fourths walks all 12 pitch classes in exact CIRCLE_OF_FOURTHS order.
    const fourthsChromatic = createOneNoteSweepPrompts({
      progress: empty,
      count: 72,
      pattern: 'circle-of-fourths',
      accidentalFilter: 'all',
      random: () => 0,
    });
    const chromaticOrder = Array.from(
      { length: 12 },
      (_, round) => fourthsChromatic[round * 6]!.pitchClass,
    );
    expect(chromaticOrder).toEqual([...CIRCLE_OF_FOURTHS]);

    // Anti-pattern picks 6 distinct pitch classes per round and avoids repeating
    // across the round boundary even when Round 0 ends on C (index 0) and Round 1 draws 0.
    const antiForced = createOneNoteSweepPrompts({
      progress: empty,
      count: 12,
      pattern: 'anti-pattern',
      accidentalFilter: 'natural',
      // s6:B(1 fret), s5:A(2 frets -> consumes 1 extra tie draw), s4:G, s3:F, s2:E,
      // s1 draws 0 -> C (pc 0); Round 1 s6 draws 0 -> must NOT pick C!
      random: (() => {
        const seq = [0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0, 0];
        let idx = 0;
        return () => seq[idx++ % seq.length] ?? 0;
      })(),
    });
    expect(new Set(antiForced.slice(0, 6).map((e) => e.pitchClass)).size).toBe(
      6,
    );
    expect(new Set(antiForced.slice(6, 12).map((e) => e.pitchClass)).size).toBe(
      6,
    );
    expect(antiForced[5]!.pitchClass).toBe(0);
    expect(antiForced[6]!.pitchClass).not.toBe(0);

    // 5-pitch-class (accidentals-only across 6 strings) anti-pattern must never repeat
    // the same pitch class on consecutive strings even inside a round.
    const accidentalPositions = ([6, 5, 4, 3, 2, 1] as const).flatMap(
      (stringNumber) =>
        [1, 3, 4, 6, 8, 9, 10, 11]
          .filter((fret) =>
            [1, 3, 6, 8, 10].includes(
              ({ 6: 4, 5: 9, 4: 2, 3: 7, 2: 11, 1: 4 }[stringNumber] + fret) %
                12,
            ),
          )
          .map((fret) => ({ stringNumber, fret })),
    );
    for (const r of [0, 0.25, 0.5, 0.99]) {
      const antiAccOnly = createOneNoteSweepPrompts({
        progress: empty,
        count: 18,
        pattern: 'anti-pattern',
        accidentalFilter: 'all',
        candidatePositions: accidentalPositions,
        random: () => r,
      });
      for (let i = 1; i < antiAccOnly.length; i += 1) {
        expect(antiAccOnly[i]!.pitchClass).not.toBe(
          antiAccOnly[i - 1]!.pitchClass,
        );
      }
    }

    // Chromatic anti-pattern supports accidental pitch classes as well.
    const antiAll = createOneNoteSweepPrompts({
      progress: empty,
      count: 18,
      pattern: 'anti-pattern',
      accidentalFilter: 'all',
      random: () => 0.73,
    });
    expect(antiAll.some((e) => [1, 3, 6, 8, 10].includes(e.pitchClass))).toBe(
      true,
    );

    // Open-string pitch class selects fret 0 when random < 0.5 on a tie, and fret 12 when random >= 0.5.
    const eOpenFretZeroTie = createOneNoteSweepPrompts({
      progress: empty,
      count: 6,
      pattern: 'circle-of-fourths',
      startPitchClass: 4,
      random: () => 0.2,
    });
    expect(
      eOpenFretZeroTie.find((e) => e.position.stringNumber === 6)?.position
        .fret,
    ).toBe(0);
    expect(
      eOpenFretZeroTie.find((e) => e.position.stringNumber === 1)?.position
        .fret,
    ).toBe(0);

    const eOpenFretTie = createOneNoteSweepPrompts({
      progress: empty,
      count: 6,
      pattern: 'circle-of-fourths',
      startPitchClass: 4, // E (open on strings 6 and 1)
      random: () => 0.8,
    });
    expect(
      eOpenFretTie.find((e) => e.position.stringNumber === 6)?.position.fret,
    ).toBe(12);
    expect(
      eOpenFretTie.find((e) => e.position.stringNumber === 1)?.position.fret,
    ).toBe(12);

    const weakerFret0 = {
      ...empty,
      cards: {
        [progressItemKey('find-fret', { stringNumber: 6, fret: 0 })]: {
          key: progressItemKey('find-fret', { stringNumber: 6, fret: 0 }),
          mode: 'find-fret' as const,
          position: { stringNumber: 6 as const, fret: 0 },
          stabilityDays: 0.5,
          difficulty: 7,
          lastReviewMs: 0,
          reps: 1,
          lapses: 1,
          ewmaResponseMs: 4_000,
          recentOutcomes: [false],
        },
        [progressItemKey('find-fret', { stringNumber: 6, fret: 12 })]: {
          key: progressItemKey('find-fret', { stringNumber: 6, fret: 12 }),
          mode: 'find-fret' as const,
          position: { stringNumber: 6 as const, fret: 12 },
          stabilityDays: 20,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 5,
          lapses: 0,
          ewmaResponseMs: 1_000,
          recentOutcomes: [true, true, true, true, true],
        },
      },
    };
    const eWeaker0 = createOneNoteSweepPrompts({
      progress: weakerFret0,
      count: 6,
      pattern: 'circle-of-fourths',
      startPitchClass: 4,
      random: () => 0.9,
    });
    expect(
      eWeaker0.find((e) => e.position.stringNumber === 6)?.position.fret,
    ).toBe(0);

    const weakerFret12 = {
      ...empty,
      cards: {
        [progressItemKey('find-fret', { stringNumber: 6, fret: 0 })]: {
          key: progressItemKey('find-fret', { stringNumber: 6, fret: 0 }),
          mode: 'find-fret' as const,
          position: { stringNumber: 6 as const, fret: 0 },
          stabilityDays: 20,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 5,
          lapses: 0,
          ewmaResponseMs: 1_000,
          recentOutcomes: [true, true, true, true, true],
        },
        [progressItemKey('find-fret', { stringNumber: 6, fret: 12 })]: {
          key: progressItemKey('find-fret', { stringNumber: 6, fret: 12 }),
          mode: 'find-fret' as const,
          position: { stringNumber: 6 as const, fret: 12 },
          stabilityDays: 0.5,
          difficulty: 7,
          lastReviewMs: 0,
          reps: 1,
          lapses: 1,
          ewmaResponseMs: 4_000,
          recentOutcomes: [false],
        },
      },
    };
    const eWeaker12 = createOneNoteSweepPrompts({
      progress: weakerFret12,
      count: 6,
      pattern: 'circle-of-fourths',
      startPitchClass: 4,
      random: () => 0.1,
    });
    expect(
      eWeaker12.find((e) => e.position.stringNumber === 6)?.position.fret,
    ).toBe(12);

    // Chapter 9 multi-note block sizing: Both = 12 Find sweep + 6 Name (18 total); Find = 18 (3 rounds).
    const ch9 = getChapterById('full-neck-naturals')!;
    const ch9Both = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'both',
      orderPreference: 'interleaved',
      progress: empty,
      random: () => 0.2,
    });
    expect(ch9Both.order).toBe('blocked');
    expect(ch9Both.blocks).toEqual([
      { mode: 'find-fret', targetCount: 12, completedCount: 0 },
      { mode: 'name-note', targetCount: 6, completedCount: 0 },
    ]);
    expect(ch9Both.activeSweepEntry?.roundIndex).toBe(0);
    expect(ch9Both.sweepQueue).toHaveLength(11);

    const ch9Find = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'find-fret',
      progress: empty,
      random: () => 0.2,
    });
    expect(ch9Find.blocks).toEqual([
      { mode: 'find-fret', targetCount: 18, completedCount: 0 },
    ]);
    expect(ch9Find.sweepQueue).toHaveLength(17);
  });

  it('graduates from blocked to interleaved across chapter statuses, weak-spots, and test-out', () => {
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'both',
        drillKind: 'standard',
        chapterStatus: 'available',
      }),
    ).toBe('blocked');
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'both',
        drillKind: 'standard',
        chapterStatus: 'familiar',
      }),
    ).toBe('interleaved');
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'both',
        drillKind: 'standard',
        chapterStatus: 'fluent',
      }),
    ).toBe('interleaved');
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'both',
        drillKind: 'standard',
        chapterStatus: 'mastered',
      }),
    ).toBe('interleaved');
    expect(
      resolveSessionOrder({
        kind: 'weak-spots',
        focus: 'both',
        drillKind: 'standard',
      }),
    ).toBe('interleaved');
    expect(
      resolveSessionOrder({
        kind: 'test-out',
        focus: 'both',
        drillKind: 'standard',
      }),
    ).toBe('interleaved');
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'both',
        drillKind: 'one-note-sweep',
        chapterStatus: 'mastered',
        orderPreference: 'interleaved',
      }),
    ).toBe('blocked');
    expect(
      resolveSessionOrder({
        kind: 'chapter',
        focus: 'find-fret',
        drillKind: 'standard',
        chapterStatus: 'mastered',
        orderPreference: 'interleaved',
      }),
    ).toBe('blocked');
    expect(
      resolveSessionOrder({
        kind: 'test-out',
        focus: 'both',
        drillKind: 'standard',
        orderPreference: 'blocked',
      }),
    ).toBe('blocked');

    const maxRunLength = (modes: readonly string[]): number => {
      let best = 0;
      let cur = 0;
      let prev = '';
      for (const m of modes) {
        cur = m === prev ? cur + 1 : 1;
        prev = m;
        best = Math.max(best, cur);
      }
      return best;
    };

    // Familiar chapter auto-interleaves with max run <= 2 for both low and high random draws.
    const ch3 = getChapterById('string-6-naturals')!;
    const familiarProgress = markChapterTestedOut(
      createEmptyProgressState(),
      ch3.id,
      0,
    );
    for (const r of [0, 0.99]) {
      const mixed = createGuidedSession({
        kind: 'chapter',
        chapter: ch3,
        focus: 'both',
        progress: familiarProgress,
        random: () => r,
      });
      expect(mixed.order).toBe('interleaved');
      expect(mixed.modeSchedule).toHaveLength(16);
      expect(mixed.modeSchedule?.filter((m) => m === 'find-fret')).toHaveLength(
        8,
      );
      expect(mixed.modeSchedule?.filter((m) => m === 'name-note')).toHaveLength(
        8,
      );
      expect(maxRunLength(mixed.modeSchedule ?? [])).toBeLessThanOrEqual(2);
    }

    // Interleaved test-out produces 5 unique Find + 5 unique Name prompts with no block transition card.
    const empty = createEmptyProgressState();
    const testOut = createGuidedSession({
      kind: 'test-out',
      chapter: ch3,
      focus: 'both',
      progress: empty,
      random: () => 0.1,
    });
    expect(testOut.order).toBe('interleaved');
    const seenKeys: string[] = [];
    let cursor = testOut;
    let prog = empty;
    while (!cursor.completed && cursor.currentPrompt) {
      expect(cursor.blockTransitionPending).toBe(false);
      seenKeys.push(cursor.currentPrompt.key);
      const prevMode = cursor.currentPrompt.mode;
      const prevPos = `${cursor.currentPrompt.position.stringNumber}:${cursor.currentPrompt.position.fret}`;
      const res = submitSessionAttempt(
        cursor,
        cursor.currentPrompt.mode === 'find-fret'
          ? {
              promptId: cursor.currentPrompt.id,
              mode: 'find-fret',
              targetPosition: cursor.currentPrompt.position,
              targetPitchClass: cursor.currentPrompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_000,
              timestampMs: cursor.completedPrompts * 1_000,
              tappedPosition: cursor.currentPrompt.position,
            }
          : {
              promptId: cursor.currentPrompt.id,
              mode: 'name-note',
              targetPosition: cursor.currentPrompt.position,
              targetPitchClass: cursor.currentPrompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_000,
              timestampMs: cursor.completedPrompts * 1_000,
              guessedPitchClass: cursor.currentPrompt.note.pitchClass,
            },
        prog,
      );
      prog = res.progress;
      cursor = advanceSessionPrompt(res.session, prog, { random: () => 0.1 });
      if (cursor.currentPrompt && cursor.currentPrompt.mode !== prevMode) {
        const nextPos = `${cursor.currentPrompt.position.stringNumber}:${cursor.currentPrompt.position.fret}`;
        expect(nextPos).not.toBe(prevPos);
      }
    }
    expect(new Set(seenKeys).size).toBe(10);

    // Missed prompt in interleaved mode still re-asks when its mode next comes up after countdown.
    let missProgress = createEmptyProgressState();
    const missSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'both',
      orderPreference: 'interleaved',
      progress: missProgress,
      reviewRatio: 0,
      random: () => 0,
    });
    const first = missSession.currentPrompt!;
    expect(first.mode).toBe('find-fret');
    const firstMiss = submitSessionAttempt(
      missSession,
      {
        promptId: first.id,
        mode: 'find-fret',
        targetPosition: first.position,
        targetPitchClass: first.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 2_000,
        timestampMs: 0,
        tappedPosition: { stringNumber: 6, fret: 4 },
      },
      missProgress,
    );
    missProgress = firstMiss.progress;
    let reaskWalk = advanceSessionPrompt(firstMiss.session, missProgress, {
      random: () => 0.3,
    });
    let reasked = false;
    for (let step = 0; step < 6 && reaskWalk.currentPrompt; step += 1) {
      if (reaskWalk.currentPromptIsReask) {
        expect(reaskWalk.currentPrompt.key).toBe(first.key);
        reasked = true;
        break;
      }
      const p = reaskWalk.currentPrompt;
      const ok = submitSessionAttempt(
        reaskWalk,
        p.mode === 'find-fret'
          ? {
              promptId: p.id,
              mode: 'find-fret',
              targetPosition: p.position,
              targetPitchClass: p.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_000,
              timestampMs: (step + 1) * 1_000,
              tappedPosition: p.position,
            }
          : {
              promptId: p.id,
              mode: 'name-note',
              targetPosition: p.position,
              targetPitchClass: p.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_000,
              timestampMs: (step + 1) * 1_000,
              guessedPitchClass: p.note.pitchClass,
            },
        missProgress,
      );
      missProgress = ok.progress;
      reaskWalk = advanceSessionPrompt(ok.session, missProgress, {
        random: () => 0.3,
      });
    }
    expect(reasked).toBe(true);
  });

  it('handles 0/12 excludePositionKey twins, deferred missedQueue spoilers, sweep re-asks, and chromatic sweeps', () => {
    const empty = createEmptyProgressState();

    // excludePositionKey treats 6:0 and 6:12 as equivalent in both directions (and in reviewPositions).
    const openOctavePositions = [
      { stringNumber: 6 as const, fret: 0 },
      { stringNumber: 6 as const, fret: 12 },
      { stringNumber: 5 as const, fret: 0 },
    ];
    for (const r of [0, 0.5, 0.99]) {
      const findRes = selectAdaptivePrompt({
        mode: 'find-fret',
        candidatePositions: openOctavePositions,
        reviewPositions: [
          { stringNumber: 6, fret: 0 },
          { stringNumber: 5, fret: 0 },
        ],
        reviewRatio: 1,
        accidentalFilter: 'natural',
        progress: empty,
        excludePositionKey: '6:12',
        random: () => r,
      });
      expect(findRes.prompt.position.stringNumber).toBe(5);

      const nameRes = selectAdaptivePrompt({
        mode: 'name-note',
        candidatePositions: openOctavePositions,
        reviewPositions: [
          { stringNumber: 6, fret: 12 },
          { stringNumber: 5, fret: 0 },
        ],
        reviewRatio: 1,
        accidentalFilter: 'natural',
        progress: empty,
        excludePositionKey: '6:0',
        random: () => r,
      });
      expect(nameRes.prompt.position.stringNumber).toBe(5);
    }

    // Single ready missedQueue entry matching excludePositionKey is deferred when alternatives exist.
    const deferred = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [
        { stringNumber: 6, fret: 0 },
        { stringNumber: 5, fret: 0 },
      ],
      accidentalFilter: 'natural',
      progress: empty,
      excludePositionKey: '6:12',
      missedQueue: [
        {
          key: 'find:6:4',
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 0 },
          countdown: 0,
        },
      ],
      random: () => 0.1,
    });
    expect(deferred.fromMissedQueue).toBe(false);
    expect(deferred.missedQueue).toHaveLength(1);
    expect(deferred.prompt.position.stringNumber).toBe(5);

    // When no non-excluded candidate exists, the ready missedQueue entry is still popped.
    const forcedPop = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [{ stringNumber: 6, fret: 0 }],
      accidentalFilter: 'natural',
      progress: empty,
      excludePositionKey: '6:12',
      missedQueue: [
        {
          key: 'find:6:4',
          mode: 'find-fret',
          position: { stringNumber: 6, fret: 0 },
          countdown: 0,
        },
      ],
      random: () => 0.1,
    });
    expect(forcedPop.fromMissedQueue).toBe(true);
    expect(forcedPop.missedQueue).toHaveLength(0);

    // Re-ask inside a Chapter 9 sweep clears activeSweepEntry during the re-ask, preserves sweepQueue,
    // restores activeSweepEntry afterward, and clears sweep state when entering Block 2.
    const ch9 = getChapterById('full-neck-naturals')!;
    let sweepProg = empty;
    let sweepSess = createGuidedSession({
      kind: 'chapter',
      chapter: ch9,
      focus: 'both',
      sweepPattern: 'circle-of-fourths',
      sweepDirection: 'descending',
      progress: sweepProg,
      random: () => 0.2,
    });
    const firstSweepPrompt = sweepSess.currentPrompt!;
    const missedSweep = submitSessionAttempt(
      sweepSess,
      {
        promptId: firstSweepPrompt.id,
        mode: 'find-fret',
        targetPosition: firstSweepPrompt.position,
        targetPitchClass: firstSweepPrompt.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 1_500,
        timestampMs: 1_000,
        tappedPosition: {
          stringNumber: firstSweepPrompt.position.stringNumber,
          fret: (firstSweepPrompt.position.fret + 1) % 12,
        },
      },
      sweepProg,
    );
    sweepProg = missedSweep.progress;
    sweepSess = advanceSessionPrompt(missedSweep.session, sweepProg, {
      random: () => 0.2,
    });
    let sawReask = false;
    let sawRestoredAfterReask = false;
    for (let i = 0; i < 6 && sweepSess.currentPrompt; i += 1) {
      if (sweepSess.currentPromptIsReask) {
        sawReask = true;
        expect(sweepSess.activeSweepEntry).toBeNull();
        expect(sweepSess.sweepQueue.length).toBeGreaterThan(0);
      } else if (sawReask && !sawRestoredAfterReask) {
        sawRestoredAfterReask = true;
        expect(sweepSess.activeSweepEntry).not.toBeNull();
      }
      const p = sweepSess.currentPrompt;
      const ans = submitSessionAttempt(
        sweepSess,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 900,
          timestampMs: 2_000 + i * 1_000,
          tappedPosition: p.position,
        },
        sweepProg,
      );
      sweepProg = ans.progress;
      sweepSess = advanceSessionPrompt(ans.session, sweepProg, {
        random: () => 0.2,
      });
    }
    expect(sawReask).toBe(true);
    expect(sawRestoredAfterReask).toBe(true);

    // Finish remaining Find prompts and verify Block 2 clears activeSweepEntry and sweepQueue.
    while (
      sweepSess.currentBlockIndex === 0 &&
      !sweepSess.blockTransitionPending &&
      sweepSess.currentPrompt
    ) {
      const p = sweepSess.currentPrompt;
      const ans = submitSessionAttempt(
        sweepSess,
        {
          promptId: p.id,
          mode: 'find-fret',
          targetPosition: p.position,
          targetPitchClass: p.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 900,
          timestampMs: 20_000 + sweepSess.completedPrompts * 1_000,
          tappedPosition: p.position,
        },
        sweepProg,
      );
      sweepProg = ans.progress;
      sweepSess = advanceSessionPrompt(ans.session, sweepProg, {
        random: () => 0.2,
      });
    }
    if (sweepSess.blockTransitionPending) {
      sweepSess = acknowledgeBlockTransition(sweepSess);
    }
    expect(sweepSess.currentBlockIndex).toBe(1);
    expect(sweepSess.activeSweepEntry).toBeNull();
    expect(sweepSess.sweepQueue).toEqual([]);

    // Chromatic sweep honors 'sharp' and 'flat' accidental filters on prompts.
    const customChromaticSweep: CurriculumTrack['chapters'][number] = {
      ...getChapterById('bass-accidentals')!,
      drillKind: 'one-note-sweep',
    };
    for (const acc of ['sharp', 'flat'] as const) {
      const s = createGuidedSession({
        kind: 'chapter',
        chapter: { ...customChromaticSweep, accidentalFilter: acc },
        focus: 'find-fret',
        sweepPattern: 'circle-of-fourths',
        sweepDirection: 'ascending',
        progress: empty,
        random: () => 0.2,
      });
      expect(s.currentPrompt?.accidental).toBe(acc);
    }

    // Interleaved re-ask with r=0.99 waits across opposite-mode slots and does not mutate FSRS.
    const ch3 = getChapterById('string-6-naturals')!;
    let ivProg = empty;
    let ivSess = createGuidedSession({
      kind: 'chapter',
      chapter: ch3,
      focus: 'both',
      orderPreference: 'interleaved',
      progress: ivProg,
      reviewRatio: 0,
      random: () => 0.99,
    });
    const missedFirst = ivSess.currentPrompt!;
    expect(missedFirst.mode).toBe('find-fret');
    const missRes = submitSessionAttempt(
      ivSess,
      {
        promptId: missedFirst.id,
        mode: 'find-fret',
        targetPosition: missedFirst.position,
        targetPitchClass: missedFirst.note.pitchClass,
        correct: false,
        firstAttempt: true,
        responseMs: 1_500,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 4 },
      },
      ivProg,
    );
    ivProg = missRes.progress;
    ivSess = advanceSessionPrompt(missRes.session, ivProg, {
      random: () => 0.99,
    });
    let reaskChecked = false;
    for (let i = 0; i < 6 && ivSess.currentPrompt; i += 1) {
      const p = ivSess.currentPrompt;
      if (ivSess.currentPromptIsReask) {
        expect(p.key).toBe(missedFirst.key);
        const beforeReaskProg = ivProg;
        const reaskRes = submitSessionAttempt(
          ivSess,
          {
            promptId: p.id,
            mode: 'find-fret',
            targetPosition: p.position,
            targetPitchClass: p.note.pitchClass,
            correct: true,
            firstAttempt: true,
            responseMs: 900,
            timestampMs: 10_000 + i * 1_000,
            tappedPosition: p.position,
          },
          beforeReaskProg,
        );
        expect(reaskRes.progress).toBe(beforeReaskProg);
        reaskChecked = true;
        break;
      }
      const ok = submitSessionAttempt(
        ivSess,
        p.mode === 'find-fret'
          ? {
              promptId: p.id,
              mode: 'find-fret',
              targetPosition: p.position,
              targetPitchClass: p.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 900,
              timestampMs: 2_000 + i * 1_000,
              tappedPosition: p.position,
            }
          : {
              promptId: p.id,
              mode: 'name-note',
              targetPosition: p.position,
              targetPitchClass: p.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 900,
              timestampMs: 2_000 + i * 1_000,
              guessedPitchClass: p.note.pitchClass,
            },
        ivProg,
      );
      ivProg = ok.progress;
      ivSess = advanceSessionPrompt(ok.session, ivProg, {
        random: () => 0.99,
      });
    }
    expect(reaskChecked).toBe(true);
  });

  it('covers all 6 strings in Ch 1 Find and 6 unique Name positions without repeats, unlocking Ch 2 in 2 clean sessions with chapterProgress delta', () => {
    const ch1 = getChapterById('open-octaves')!;
    const runCleanCh1 = (
      startProgress: ReturnType<typeof createEmptyProgressState>,
      baseTs: number,
    ) => {
      let prog = startProgress;
      let sess = createGuidedSession({
        kind: 'chapter',
        chapter: ch1,
        focus: 'both',
        orderPreference: 'blocked',
        progress: prog,
        nowMs: baseTs,
        random: () => 0.23,
      });
      const seenFindStrings = new Set<number>();
      const seenNameKeys = new Set<string>();
      let step = 0;

      while (!sess.completed && sess.currentPrompt) {
        if (sess.blockTransitionPending) {
          sess = acknowledgeBlockTransition(sess);
          continue;
        }
        const prompt = sess.currentPrompt;
        if (prompt.mode === 'find-fret') {
          expect(seenFindStrings.has(prompt.position.stringNumber)).toBe(false);
          seenFindStrings.add(prompt.position.stringNumber);
        } else {
          expect(seenNameKeys.has(prompt.key)).toBe(false);
          seenNameKeys.add(prompt.key);
        }
        const submitted = submitSessionAttempt(
          sess,
          prompt.mode === 'find-fret'
            ? {
                promptId: prompt.id,
                mode: 'find-fret',
                targetPosition: prompt.position,
                targetPitchClass: prompt.note.pitchClass,
                correct: true,
                firstAttempt: true,
                responseMs: 1_200,
                timestampMs: baseTs + step * 1_500,
                tappedPosition: prompt.position,
              }
            : {
                promptId: prompt.id,
                mode: 'name-note',
                targetPosition: prompt.position,
                targetPitchClass: prompt.note.pitchClass,
                correct: true,
                firstAttempt: true,
                responseMs: 1_800,
                timestampMs: baseTs + step * 1_500,
                guessedPitchClass: prompt.note.pitchClass,
              },
          prog,
        );
        prog = submitted.progress;
        sess = advanceSessionPrompt(submitted.session, prog, {
          nowMs: baseTs + step * 1_500,
          random: () => 0.23,
        });
        step += 1;
      }

      const completed = completeGuidedSession(
        sess,
        startProgress,
        prog,
        baseTs + step * 1_500,
      );
      return {
        ...completed,
        seenFindStrings,
        seenNameKeys,
      };
    };

    const s1 = runCleanCh1(createEmptyProgressState(), 10_000);
    expect(s1.seenFindStrings.size).toBe(6);
    expect(s1.seenNameKeys.size).toBe(6);
    expect(s1.summary.chapterProgress).toEqual({
      chapterId: 'open-octaves',
      totalPositions: 12,
      unlockTarget: 10,
      beforeFamiliarCount: 0,
      familiarCount: 6,
      learningCount: 6,
      fluentCount: 0,
      masteredCount: 0,
      nextChapterId: 'fret-landmarks',
      beforeNextChapterUnlocked: false,
      nextChapterUnlocked: false,
    });

    const s2 = runCleanCh1(s1.progress, 60_000);
    expect(s2.summary.chapterProgress?.beforeFamiliarCount).toBe(6);
    expect(s2.summary.chapterProgress?.familiarCount).toBe(12);
    expect(s2.summary.chapterProgress?.learningCount).toBe(0);
    expect(s2.summary.chapterProgress?.nextChapterId).toBe('fret-landmarks');
    expect(s2.summary.chapterProgress?.beforeNextChapterUnlocked).toBe(false);
    expect(s2.summary.chapterProgress?.nextChapterUnlocked).toBe(true);
    expect(s2.summary.unlockedChapterIds).toContain('fret-landmarks');
  });

  it('applies waitingKeys, previousKey, and excludePositionKey before soft coverage excludeKeys', () => {
    const p0 = { stringNumber: 6 as const, fret: 0 };
    const p1 = { stringNumber: 5 as const, fret: 0 };
    const p2 = { stringNumber: 4 as const, fret: 0 };
    const k0 = progressItemKey('find-fret', p0);
    const k1 = progressItemKey('find-fret', p1);
    const k2 = progressItemKey('find-fret', p2);

    // k0 and k1 are covered; only k2 is uncovered, but k2 was just missed (previousKey & waitingKeys).
    // Hard guards must pick k0 or k1 instead of repeating k2 back-to-back.
    const pickedAfterMiss = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [p0, p1, p2],
      accidentalFilter: 'all',
      progress: createEmptyProgressState(),
      reviewRatio: 0,
      excludeKeys: [k0, k1],
      previousKey: k2,
      missedQueue: [
        {
          mode: 'find-fret',
          key: k2,
          position: p2,
          countdown: 1,
        },
      ],
      random: () => 0.1,
    });
    expect(pickedAfterMiss.prompt.key).not.toBe(k2);

    // Interleaved anti-spoiler: only p2 is uncovered, but excludePositionKey blocks p2.
    const pickedNoSpoiler = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [p0, p1, p2],
      accidentalFilter: 'all',
      progress: createEmptyProgressState(),
      reviewRatio: 0,
      excludeKeys: [k0, k1],
      excludePositionKey: '4:0',
      random: () => 0.1,
    });
    expect(pickedNoSpoiler.prompt.key).not.toBe(k2);
  });

  it('cycles evenly past round 1 when block length exceeds distinct candidate keys', () => {
    const ch1 = getChapterById('open-octaves')!;
    let prog = createEmptyProgressState();
    let sess = createGuidedSession({
      kind: 'chapter',
      chapter: ch1,
      focus: 'find-fret',
      orderPreference: 'blocked',
      progress: prog,
      nowMs: 10_000,
      random: () => 0.01,
    });
    const counts = new Map<string, number>();
    let step = 0;

    while (!sess.completed && sess.currentPrompt) {
      const prompt = sess.currentPrompt;
      counts.set(prompt.key, (counts.get(prompt.key) ?? 0) + 1);
      const submitted = submitSessionAttempt(
        sess,
        {
          promptId: prompt.id,
          mode: 'find-fret',
          targetPosition: prompt.position,
          targetPitchClass: prompt.note.pitchClass,
          correct: true,
          firstAttempt: true,
          responseMs: 1_100,
          timestampMs: 10_000 + step * 1_200,
          tappedPosition: prompt.position,
        },
        prog,
      );
      prog = submitted.progress;
      sess = advanceSessionPrompt(submitted.session, prog, {
        nowMs: 10_000 + step * 1_200,
        random: () => 0.01,
      });
      step += 1;
    }

    expect(counts.size).toBe(6);
    expect([...counts.values()]).toEqual([2, 2, 2, 2, 2, 2]);
  });

  it('prioritizes overdue clean learning cards above fresh unseen and overdue mastered cards', () => {
    const pDueLearning = { stringNumber: 6 as const, fret: 0 };
    const pUnseen = { stringNumber: 5 as const, fret: 0 };
    const pDueMastered = { stringNumber: 4 as const, fret: 0 };
    const nowMs = 30 * 86_400_000;
    const progress = {
      ...createEmptyProgressState(),
      cards: {
        [progressItemKey('find-fret', pDueLearning)]: {
          key: progressItemKey('find-fret', pDueLearning),
          mode: 'find-fret' as const,
          position: pDueLearning,
          stabilityDays: 2,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_500,
          recentOutcomes: [true],
        },
        [progressItemKey('find-fret', pDueMastered)]: {
          key: progressItemKey('find-fret', pDueMastered),
          mode: 'find-fret' as const,
          position: pDueMastered,
          stabilityDays: 14,
          difficulty: 5,
          lastReviewMs: 0,
          reps: 6,
          lapses: 0,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true, true, true, true, true, true],
        },
      },
    };
    // Weights: pDueLearning = 4.8, pUnseen = 4.2, pDueMastered = 4.5 (total = 13.5).
    // random = 0.34 => target = 4.59 (< 4.8) selects pDueLearning.
    // If due learning were still 3.8 (total 12.5), target = 4.25 would pick pUnseen.
    const picked = selectAdaptivePrompt({
      mode: 'find-fret',
      candidatePositions: [pDueLearning, pUnseen, pDueMastered],
      accidentalFilter: 'all',
      progress,
      reviewRatio: 0,
      nowMs,
      random: () => 0.34,
    });
    expect(picked.prompt.position).toEqual(pDueLearning);
  });

  it('omits chapterProgress on failed test-out and no-op tune-up, keeps it on passed test-out and progressing tune-up', () => {
    const ch1 = getChapterById('open-octaves')!;
    const ch2 = getChapterById('fret-landmarks')!;
    const baseState = createEmptyProgressState();

    // Failed test-out omits chapterProgress.
    let failedSess = createGuidedSession({
      kind: 'test-out',
      chapter: ch2,
      focus: 'both',
      progress: baseState,
      nowMs: 1_000,
      random: () => 0.1,
    });
    let prog = baseState;
    let step = 0;
    while (!failedSess.completed && failedSess.currentPrompt) {
      const prompt = failedSess.currentPrompt;
      const submitted = submitSessionAttempt(
        failedSess,
        prompt.mode === 'find-fret'
          ? {
              promptId: prompt.id,
              mode: 'find-fret',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: false,
              firstAttempt: true,
              responseMs: 2_000,
              timestampMs: 1_000 + step * 1_000,
              tappedPosition: { stringNumber: 1, fret: 1 },
            }
          : {
              promptId: prompt.id,
              mode: 'name-note',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: false,
              firstAttempt: true,
              responseMs: 2_000,
              timestampMs: 1_000 + step * 1_000,
              guessedPitchClass: 0,
            },
        prog,
      );
      prog = submitted.progress;
      failedSess = advanceSessionPrompt(submitted.session, prog, {
        nowMs: 1_000 + step * 1_000,
        random: () => 0.1,
      });
      step += 1;
    }
    const failedSummary = summarizeSession(failedSess, baseState, prog, 50_000);
    expect(failedSummary.testOutPassed).toBe(false);
    expect(failedSummary.chapterProgress).toBeUndefined();

    // Passed test-out keeps chapterProgress with beforeNextChapterUnlocked.
    let passedSess = createGuidedSession({
      kind: 'test-out',
      chapter: ch2,
      focus: 'both',
      progress: baseState,
      nowMs: 1_000,
      random: () => 0.1,
    });
    prog = baseState;
    step = 0;
    while (!passedSess.completed && passedSess.currentPrompt) {
      const prompt = passedSess.currentPrompt;
      const submitted = submitSessionAttempt(
        passedSess,
        prompt.mode === 'find-fret'
          ? {
              promptId: prompt.id,
              mode: 'find-fret',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_200,
              timestampMs: 1_000 + step * 1_000,
              tappedPosition: prompt.position,
            }
          : {
              promptId: prompt.id,
              mode: 'name-note',
              targetPosition: prompt.position,
              targetPitchClass: prompt.note.pitchClass,
              correct: true,
              firstAttempt: true,
              responseMs: 1_400,
              timestampMs: 1_000 + step * 1_000,
              guessedPitchClass: prompt.note.pitchClass,
            },
        prog,
      );
      prog = submitted.progress;
      passedSess = advanceSessionPrompt(submitted.session, prog, {
        nowMs: 1_000 + step * 1_000,
        random: () => 0.1,
      });
      step += 1;
    }
    const passedSummary = summarizeSession(passedSess, baseState, prog, 50_000);
    expect(passedSummary.testOutPassed).toBe(true);
    expect(passedSummary.chapterProgress?.beforeNextChapterUnlocked).toBe(
      false,
    );

    // No-op tune-up (same familiar/learning counts and next chapter already unlocked) omits chapterProgress.
    const ch1MasteredWithCh2Unlocked = {
      ...baseState,
      unlockedChapterIds: ['fret-landmarks'],
      cards: Object.fromEntries(
        ch1.positions.flatMap((pos) =>
          (['find-fret', 'name-note'] as const).map((mode) => {
            const key = progressItemKey(mode, pos);
            return [
              key,
              {
                key,
                mode,
                position: pos,
                stabilityDays: 20,
                difficulty: 4,
                lastReviewMs: 100,
                reps: 6,
                lapses: 0,
                ewmaResponseMs: 1_100,
                recentOutcomes: [true, true, true, true, true, true],
              },
            ];
          }),
        ),
      ),
    };
    const tuneUpNoOp = summarizeSession(
      {
        ...failedSess,
        kind: 'tune-up',
        chapterId: 'open-octaves',
        attempts: [],
      },
      ch1MasteredWithCh2Unlocked,
      ch1MasteredWithCh2Unlocked,
      60_000,
    );
    expect(tuneUpNoOp.chapterProgress).toBeUndefined();

    // Active tune-up with progress delta keeps chapterProgress.
    const activeTuneUpAfter = {
      ...baseState,
      cards: {
        [progressItemKey('find-fret', ch1.positions[0]!)]: {
          key: progressItemKey('find-fret', ch1.positions[0]!),
          mode: 'find-fret' as const,
          position: ch1.positions[0]!,
          stabilityDays: 5,
          difficulty: 4,
          lastReviewMs: 1_000,
          reps: 1,
          lapses: 0,
          ewmaResponseMs: 1_200,
          recentOutcomes: [true],
        },
      },
    };
    const tuneUpActive = summarizeSession(
      {
        ...failedSess,
        kind: 'tune-up',
        chapterId: 'open-octaves',
        attempts: [],
      },
      baseState,
      activeTuneUpAfter,
      60_000,
    );
    expect(tuneUpActive.chapterProgress).toMatchObject({
      chapterId: 'open-octaves',
      beforeFamiliarCount: 0,
      familiarCount: 0,
      learningCount: 1,
      beforeNextChapterUnlocked: false,
    });
  });
});
