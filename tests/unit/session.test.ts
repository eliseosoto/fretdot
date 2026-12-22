import {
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
    const ch2 = getChapterById('string-6-naturals')!;
    let progress = createEmptyProgressState();

    const bothSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch2,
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
      chapter: ch2,
      focus: 'find-fret',
      progress,
      random: () => 0.3,
    });
    expect(findOnly.blocks).toEqual([
      { mode: 'find-fret', targetCount: 16, completedCount: 0 },
    ]);
  });

  it('re-queues missed prompts after 2 prompts and interleaves unlocked review positions', () => {
    const ch1 = getChapterById('open-landmarks')!;
    const ch2 = getChapterById('string-6-naturals')!;
    let progress = markChapterTestedOut(createEmptyProgressState(), ch1.id, 0);

    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch2,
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

    // With reviewRatio=1, prompts come from earlier unlocked Chapter 1 positions not in Ch 2.
    const reviewSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch2,
      focus: 'find-fret',
      progress,
      reviewRatio: 1,
      random: () => 0.0,
    });
    expect(reviewSession.reviewPositions.length).toBeGreaterThan(0);
    expect(reviewSession.currentPrompt?.position.stringNumber).not.toBe(6);
  });

  it('orders Chapter 7 one-note-sweep prompts across all 6 strings for one pitch class', () => {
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
  });

  it('persists test-out unlocks via completeGuidedSession and blocks skip loopholes', () => {
    const ch1 = getChapterById('open-landmarks')!;
    const progress = createEmptyProgressState();

    const passInit = createGuidedSession({
      kind: 'test-out',
      chapter: ch1,
      progress,
      random: () => 0.2,
    });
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
    expect(completed.summary.unlockedChapterIds).toContain('string-6-naturals');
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
    const ch2 = getChapterById('string-6-naturals')!;
    const progress = createEmptyProgressState();
    const session = createGuidedSession({
      kind: 'chapter',
      chapter: ch2,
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
      chapter: ch2,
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
    const ch8 = getChapterById('bass-accidentals')!;
    let progress = createEmptyProgressState();
    let session = createGuidedSession({
      kind: 'chapter',
      chapter: ch8,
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
    const ch2 = getChapterById('string-6-naturals')!;
    const empty = createEmptyProgressState();

    // Chapter session: Reveal queues a re-ask and records a single lapse.
    const chapterInit = createGuidedSession({
      kind: 'chapter',
      chapter: ch2,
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
      chapter: ch2,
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
      progress: findAhead,
      nowMs: 1_000,
      random: () => 0.1,
    });
    // Even with only 1 weak spot (padded to 23 candidates), unpadded tilt yields 8 Name / 4 Find.
    expect(tiltToName.blocks).toEqual([
      { mode: 'name-note', targetCount: 8, completedCount: 0 },
      { mode: 'find-fret', targetCount: 4, completedCount: 0 },
    ]);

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
      progress: nameAhead,
      nowMs: 1_000,
      random: () => 0.1,
    });
    expect(tiltToFind.blocks).toEqual([
      { mode: 'find-fret', targetCount: 8, completedCount: 0 },
      { mode: 'name-note', targetCount: 4, completedCount: 0 },
    ]);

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
    // Weights for name-note: p0 = 3.5 (unseen), p1 = 5.2 (unseen, opposite familiar). Total = 8.7.
    // random = 0.45 => target = 3.915 (> 3.5), picks p1; with equal 3.5/3.5 (total 7.0), target = 3.15 picks p0.
    const boosted = selectAdaptivePrompt({
      mode: 'name-note',
      candidatePositions: [p0, p1],
      accidentalFilter: 'all',
      progress,
      reviewRatio: 0,
      random: () => 0.45,
    });
    expect(boosted.prompt.position).toEqual(p1);

    // Learning card with Fluent opposite (5.4) beats ordinary Learning (5.0).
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
    // Weights: p0 = 5.0, p1 = 5.4 (total 10.4). random = 0.49 => 5.096 (> 5.0), picks p1.
    expect(
      selectAdaptivePrompt({
        mode: 'name-note',
        candidatePositions: [p0, p1],
        accidentalFilter: 'all',
        progress: learningProgress,
        reviewRatio: 0,
        random: () => 0.49,
      }).prompt.position,
    ).toEqual(p1);

    // lapsedCardKeys caps p0 from 6.0 (recent false) down to 1.0, so p1 (3.5) wins at random = 0.3.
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
    const ch1 = getChapterById('open-landmarks')!;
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
    const ch8 = getChapterById('bass-accidentals')!;
    const empty = createEmptyProgressState();
    const nameSession = createGuidedSession({
      kind: 'chapter',
      chapter: ch8,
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

  it('balances sharp and flat spellings bidirectionally in Chapter 8 and during review draws', () => {
    const ch8 = getChapterById('bass-accidentals')!;
    let progress = createEmptyProgressState();
    const session = createGuidedSession({
      kind: 'chapter',
      chapter: ch8,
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
      chapterId: 'open-landmarks',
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
