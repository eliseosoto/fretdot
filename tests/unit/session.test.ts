import {
  DEFAULT_CURRICULUM_TRACK,
  advanceSessionPrompt,
  completeGuidedSession,
  createEmptyProgressState,
  createGuidedSession,
  createOneNoteSweepPrompts,
  getChapterById,
  getTrackProgress,
  markChapterTestedOut,
  submitSessionAttempt,
  summarizeSession,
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
    session = advanceSessionPrompt(session, progress, {
      nowMs: idx * 2_000,
      random,
    });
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
});
