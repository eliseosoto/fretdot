import {
  DEFAULT_CURRICULUM_TRACK,
  createEmptyProgressState,
  createGuidedSession,
  getChapterById,
  getTrackProgress,
  progressItemKey,
  resolveSummaryPrimaryAction,
  submitSessionAttempt,
  type SessionSummary,
} from '$lib/progress';

const chapters = DEFAULT_CURRICULUM_TRACK.chapters;
const freshTrack = getTrackProgress(createEmptyProgressState(), 0);

function makeSummary(overrides: Partial<SessionSummary>): SessionSummary {
  return {
    kind: 'chapter',
    chapterId: null,
    totalPrompts: 10,
    firstTryCorrect: 10,
    accuracy: 1,
    medianResponseMs: 1_000,
    leveledUp: [],
    weakestPositions: [],
    testOutPassed: null,
    unlockedChapterIds: [],
    ...overrides,
  };
}

describe('resolveSummaryPrimaryAction', () => {
  it('routes a passed test-out to the next unlocked chapter', () => {
    const ch2 = chapters[1]!;
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({
        kind: 'test-out',
        chapterId: ch2.id,
        testOutPassed: true,
        unlockedChapterIds: [ch2.id, chapters[2]!.id],
      }),
      chapter: ch2,
      trackProgress: freshTrack,
      weakSpotCount: 0,
    });
    expect(action).toEqual({ kind: 'next-chapter', chapter: chapters[2] });
  });

  it('routes a failed test-out to a retry, even with weak spots available', () => {
    const ch3 = chapters[2]!;
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({
        kind: 'test-out',
        chapterId: ch3.id,
        testOutPassed: false,
      }),
      chapter: ch3,
      trackProgress: freshTrack,
      weakSpotCount: 5,
    });
    expect(action).toEqual({ kind: 'retry-test-out', chapter: ch3 });
  });

  it('offers to practice the last chapter after passing its test-out', () => {
    const last = chapters[chapters.length - 1]!;
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({
        kind: 'test-out',
        chapterId: last.id,
        testOutPassed: true,
        unlockedChapterIds: [last.id],
      }),
      chapter: last,
      trackProgress: freshTrack,
      weakSpotCount: 3,
    });
    expect(action).toEqual({ kind: 'practice-chapter', chapter: last });
  });

  it('repeats a chapter when the next one is still locked', () => {
    const ch1 = chapters[0]!;
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({ kind: 'chapter', chapterId: ch1.id }),
      chapter: ch1,
      trackProgress: freshTrack,
      weakSpotCount: 2,
    });
    expect(action).toEqual({ kind: 'practice-chapter', chapter: ch1 });
  });

  it('suggests the next chapter once the track reports it unlocked', () => {
    const ch1 = chapters[0]!;
    const unlockedTrack = freshTrack.map((item) =>
      item.chapter.id === chapters[1]!.id ? { ...item, unlocked: true } : item,
    );
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({ kind: 'chapter', chapterId: ch1.id }),
      chapter: ch1,
      trackProgress: unlockedTrack,
      weakSpotCount: 0,
    });
    expect(action).toEqual({ kind: 'next-chapter', chapter: chapters[1] });
  });

  it('repeats weak spots while any remain and otherwise offers nothing', () => {
    const summary = makeSummary({ kind: 'weak-spots' });
    expect(
      resolveSummaryPrimaryAction({
        summary,
        chapter: null,
        trackProgress: freshTrack,
        weakSpotCount: 4,
      }),
    ).toEqual({ kind: 'weak-spots' });
    expect(
      resolveSummaryPrimaryAction({
        summary,
        chapter: null,
        trackProgress: freshTrack,
        weakSpotCount: 0,
      }),
    ).toEqual({ kind: 'none' });
  });

  it('routes a weak-spot summary that unlocked a chapter to that chapter', () => {
    const action = resolveSummaryPrimaryAction({
      summary: makeSummary({
        kind: 'weak-spots',
        unlockedChapterIds: [chapters[1]!.id],
      }),
      chapter: null,
      trackProgress: freshTrack,
      weakSpotCount: 4,
    });
    expect(action).toEqual({ kind: 'next-chapter', chapter: chapters[1] });
  });

  it('routes a tune-up summary to next-chapter on unlock and otherwise tune-up', () => {
    expect(
      resolveSummaryPrimaryAction({
        summary: makeSummary({ kind: 'tune-up' }),
        chapter: chapters[0]!,
        trackProgress: freshTrack,
        weakSpotCount: 3,
      }),
    ).toEqual({ kind: 'tune-up' });

    const nextUnlockedTrack = freshTrack.map((item) =>
      item.chapter.id === chapters[1]!.id ? { ...item, unlocked: true } : item,
    );
    expect(
      resolveSummaryPrimaryAction({
        summary: makeSummary({ kind: 'tune-up', unlockedChapterIds: [] }),
        chapter: chapters[0]!,
        trackProgress: nextUnlockedTrack,
        weakSpotCount: 3,
      }),
    ).toEqual({ kind: 'tune-up' });

    expect(
      resolveSummaryPrimaryAction({
        summary: makeSummary({ kind: 'tune-up' }),
        chapter: null,
        trackProgress: freshTrack,
        weakSpotCount: 0,
      }),
    ).toEqual({ kind: 'tune-up' });

    expect(
      resolveSummaryPrimaryAction({
        summary: makeSummary({
          kind: 'tune-up',
          unlockedChapterIds: [chapters[2]!.id],
        }),
        chapter: chapters[1]!,
        trackProgress: freshTrack,
        weakSpotCount: 0,
      }),
    ).toEqual({ kind: 'next-chapter', chapter: chapters[2] });
  });
});

describe('guided Find open-octave mirroring', () => {
  it('credits both fret 0 and fret 12 even when only fret 12 is a candidate', () => {
    const base = createGuidedSession({
      kind: 'chapter',
      chapter: getChapterById('string-6-naturals')!,
      focus: 'find-fret',
      progress: createEmptyProgressState(),
      nowMs: 0,
      random: () => 0.1,
    });
    // Weak-spot sessions can carry a single 12th-fret cell without its open twin.
    const session = {
      ...base,
      candidatePositions: [{ stringNumber: 6 as const, fret: 12 }],
      reviewPositions: [],
    };
    const prompt = session.currentPrompt!;
    const { progress } = submitSessionAttempt(
      session,
      {
        promptId: prompt.id,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 12 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 900,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 0 },
      },
      createEmptyProgressState(),
    );
    expect(
      progress.cards[
        progressItemKey('find-fret', { stringNumber: 6, fret: 0 })
      ],
    ).toBeDefined();
    expect(
      progress.cards[
        progressItemKey('find-fret', { stringNumber: 6, fret: 12 })
      ],
    ).toBeDefined();
  });
});
