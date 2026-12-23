import {
  DISTRACTION_CUTOFF_MS,
  MIC_LATENCY_OFFSET_MS,
  MS_PER_DAY,
  NAME_NOTE_LATENCY_OFFSET_MS,
  buildRecallSpeedCue,
  computeRetrievability,
  createEmptyProgressState,
  getSpeedBudget,
  gradeAttempt,
  recordProgressAttempt,
  updateCardProgress,
} from '$lib/progress';

describe('Hybrid FSRS and progress recording', () => {
  it('auto-grades touch and mic attempts from correctness and response time', () => {
    expect(gradeAttempt(false, 400)).toEqual({ rating: 1, distracted: false });
    expect(gradeAttempt(true, 1200)).toEqual({ rating: 4, distracted: false });
    expect(gradeAttempt(true, 1800)).toEqual({ rating: 4, distracted: false });
    expect(gradeAttempt(true, 2500)).toEqual({ rating: 3, distracted: false });
    expect(gradeAttempt(true, 3500)).toEqual({ rating: 3, distracted: false });
    expect(gradeAttempt(true, 4500)).toEqual({ rating: 2, distracted: false });

    // Mic latency offset shifts thresholds by +500ms.
    expect(gradeAttempt(true, 1800 + MIC_LATENCY_OFFSET_MS, 'mic')).toEqual({
      rating: 4,
      distracted: false,
    });
    expect(gradeAttempt(true, 3500 + MIC_LATENCY_OFFSET_MS, 'mic')).toEqual({
      rating: 3,
      distracted: false,
    });
    expect(gradeAttempt(true, 3600 + MIC_LATENCY_OFFSET_MS, 'mic')).toEqual({
      rating: 2,
      distracted: false,
    });

    // Distracted responses (>15s) grade Good without skewing EWMA.
    expect(gradeAttempt(true, DISTRACTION_CUTOFF_MS + 1)).toEqual({
      rating: 3,
      distracted: true,
    });
  });

  it('preserves EWMA on distracted correct attempts and normalizes mic latency', () => {
    const pos = { stringNumber: 6 as const, fret: 3 };
    const first = updateCardProgress(undefined, 'find-fret', pos, {
      correct: true,
      responseMs: 2000,
      timestampMs: 1_000,
      inputSource: 'mic',
    });
    expect(first.ewmaResponseMs).toBe(2000 - MIC_LATENCY_OFFSET_MS);

    const distracted = updateCardProgress(first, 'find-fret', pos, {
      correct: true,
      responseMs: DISTRACTION_CUTOFF_MS + 5_000,
      timestampMs: 5_000,
    });
    expect(distracted.ewmaResponseMs).toBe(first.ewmaResponseMs);
    expect(distracted.reps).toBe(2);
    expect(distracted.recentOutcomes).toEqual([true, true]);
  });

  it('computes FSRS-5 power forgetting curve accurately', () => {
    expect(computeRetrievability(0, 5)).toBe(1);
    expect(computeRetrievability(5, 0)).toBe(0);
    expect(computeRetrievability(10, 10)).toBeCloseTo(0.9, 6);
    expect(computeRetrievability(20, 10)).toBeLessThan(
      computeRetrievability(10, 10),
    );
    expect(computeRetrievability(1, 10)).toBeGreaterThan(
      computeRetrievability(10, 10),
    );
  });

  it('caps same-day cramming stability while allowing cross-day growth and lapse drops', () => {
    const pos = { stringNumber: 5 as const, fret: 3 };
    let card = updateCardProgress(undefined, 'find-fret', pos, {
      correct: true,
      responseMs: 900,
      timestampMs: 0,
    });
    expect(card.stabilityDays).toBe(5);

    // Repeat same day 10 times — stability stays capped at 6.0 days.
    for (let i = 1; i <= 10; i += 1) {
      card = updateCardProgress(card, 'find-fret', pos, {
        correct: true,
        responseMs: 900,
        timestampMs: i * 60_000,
      });
    }
    expect(card.stabilityDays).toBeLessThanOrEqual(6.0);

    // Cross-day Easy recall grows stability substantially.
    const nextDayTs = card.lastReviewMs + 5 * MS_PER_DAY;
    const grown = updateCardProgress(card, 'find-fret', pos, {
      correct: true,
      responseMs: 900,
      timestampMs: nextDayTs,
    });
    expect(grown.stabilityDays).toBeGreaterThan(card.stabilityDays);

    // Cross-day lapse drops stability and increments lapses.
    const lapsed = updateCardProgress(grown, 'find-fret', pos, {
      correct: false,
      responseMs: 2_000,
      timestampMs: grown.lastReviewMs + 5 * MS_PER_DAY,
    });
    expect(lapsed.stabilityDays).toBeLessThan(grown.stabilityDays);
    expect(lapsed.lapses).toBe(1);
  });

  it('ignores non-first attempts and mirrors open/12th only in find-fret when enabled', () => {
    const empty = createEmptyProgressState();

    const retry = recordProgressAttempt(empty, {
      promptId: 1,
      mode: 'find-fret',
      targetPosition: { stringNumber: 6, fret: 0 },
      targetPitchClass: 4,
      correct: true,
      firstAttempt: false,
      responseMs: 800,
      timestampMs: 1_000,
      tappedPosition: { stringNumber: 6, fret: 0 },
    });
    expect(retry).toBe(empty);

    const openFind = recordProgressAttempt(
      empty,
      {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 2_000,
        tappedPosition: { stringNumber: 6, fret: 0 },
      },
      { mirrorOpenOctave: true },
    );
    expect(openFind.cards['find-fret:6:0']?.reps).toBe(1);
    expect(openFind.cards['find-fret:6:12']?.reps).toBe(1);

    // Correct tap on fret 12 mirrors to fret 0.
    const octaveFind = recordProgressAttempt(
      empty,
      {
        promptId: 2,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 1_100,
        timestampMs: 3_000,
        tappedPosition: { stringNumber: 6, fret: 12 },
      },
      { mirrorOpenOctave: true },
    );
    expect(octaveFind.cards['find-fret:6:0']?.reps).toBe(1);
    expect(octaveFind.cards['find-fret:6:12']?.reps).toBe(1);

    // Name-note keeps fret 0 and fret 12 independent even with mirrorOpenOctave.
    const openName = recordProgressAttempt(
      empty,
      {
        promptId: 3,
        mode: 'name-note',
        targetPosition: { stringNumber: 6, fret: 0 },
        targetPitchClass: 4,
        correct: true,
        firstAttempt: true,
        responseMs: 1_000,
        timestampMs: 4_000,
        guessedPitchClass: 4,
      },
      { mirrorOpenOctave: true },
    );
    expect(openName.cards['name-note:6:0']?.reps).toBe(1);
    expect(openName.cards['name-note:6:12']).toBeUndefined();
  });

  it('handles non-finite responseMs and timestampMs without poisoning EWMA or lastReviewMs', () => {
    expect(gradeAttempt(true, Number.POSITIVE_INFINITY)).toEqual({
      rating: 3,
      distracted: true,
    });
    expect(gradeAttempt(true, Number.NaN)).toEqual({
      rating: 3,
      distracted: true,
    });

    const pos = { stringNumber: 6 as const, fret: 5 };
    const card = updateCardProgress(undefined, 'find-fret', pos, {
      correct: true,
      responseMs: Number.POSITIVE_INFINITY,
      timestampMs: Number.NaN,
    });
    expect(card.ewmaResponseMs).toBeNull();
    expect(card.lastReviewMs).toBe(0);
    expect(Number.isFinite(card.lastReviewMs)).toBe(true);
  });

  it('recovers from difficulty=10 on Easy and smooths same-day Hard/Again stability', () => {
    const pos = { stringNumber: 4 as const, fret: 5 };
    const stuckHard = {
      key: 'find-fret:4:5' as const,
      mode: 'find-fret' as const,
      position: pos,
      stabilityDays: 15,
      difficulty: 10,
      lastReviewMs: 1_000,
      reps: 5,
      lapses: 2,
      ewmaResponseMs: 1_500,
      recentOutcomes: [true, true, true, true, true],
    };

    const eased = updateCardProgress(stuckHard, 'find-fret', pos, {
      correct: true,
      responseMs: 1_000,
      timestampMs: 2_000,
    });
    expect(eased.difficulty).toBeLessThan(9);

    const sameDayHard = updateCardProgress(stuckHard, 'find-fret', pos, {
      correct: true,
      responseMs: 4_500,
      timestampMs: 60_000,
    });
    expect(sameDayHard.stabilityDays).toBeGreaterThanOrEqual(15);

    const sixtyDayMastered = { ...stuckHard, stabilityDays: 60 };
    const sameDayLapse = updateCardProgress(
      sixtyDayMastered,
      'find-fret',
      pos,
      {
        correct: false,
        responseMs: 2_000,
        timestampMs: 60_000,
      },
    );
    expect(sameDayLapse.stabilityDays).toBeLessThanOrEqual(4.0);
  });

  it('mirrors misses symmetrically between fret 0 and fret 12', () => {
    const empty = createEmptyProgressState();
    const missedOctave = recordProgressAttempt(
      empty,
      {
        promptId: 1,
        mode: 'find-fret',
        targetPosition: { stringNumber: 6, fret: 12 },
        targetPitchClass: 4,
        correct: false,
        firstAttempt: true,
        responseMs: 1_500,
        timestampMs: 1_000,
        tappedPosition: { stringNumber: 6, fret: 11 },
      },
      { mirrorOpenOctave: true },
    );
    expect(missedOctave.cards['find-fret:6:12']?.lapses).toBe(1);
    expect(missedOctave.cards['find-fret:6:0']?.lapses).toBe(1);
  });

  it('keeps same-day post-lapse stability and difficulty flat until a cross-day recall', () => {
    const pos = { stringNumber: 6 as const, fret: 5 };
    const lapsed = updateCardProgress(
      {
        key: 'find-fret:6:5',
        mode: 'find-fret',
        position: pos,
        stabilityDays: 10,
        difficulty: 5,
        lastReviewMs: 0,
        reps: 4,
        lapses: 0,
        ewmaResponseMs: 1_200,
        recentOutcomes: [true, true, true, true],
      },
      'find-fret',
      pos,
      {
        correct: false,
        responseMs: 2_000,
        timestampMs: 5 * MS_PER_DAY,
      },
    );
    expect(lapsed.lastLapseMs).toBe(5 * MS_PER_DAY);

    let sameDay = lapsed;
    for (let i = 1; i <= 3; i += 1) {
      sameDay = updateCardProgress(sameDay, 'find-fret', pos, {
        correct: true,
        responseMs: 900,
        timestampMs: lapsed.lastReviewMs + i * 5 * 60_000,
      });
      expect(sameDay.stabilityDays).toBe(lapsed.stabilityDays);
      expect(sameDay.difficulty).toBe(lapsed.difficulty);
    }

    // A second same-day lapse still shrinks stability and updates lastLapseMs.
    const secondLapse = updateCardProgress(sameDay, 'find-fret', pos, {
      correct: false,
      responseMs: 2_000,
      timestampMs: lapsed.lastReviewMs + 20 * 60_000,
    });
    expect(secondLapse.stabilityDays).toBeLessThan(lapsed.stabilityDays);
    expect(secondLapse.lastLapseMs).toBe(lapsed.lastReviewMs + 20 * 60_000);

    // Legacy card without lastLapseMs falls back to recentOutcomes.at(-1) === false.
    const legacyLapsed = { ...lapsed };
    delete (legacyLapsed as { lastLapseMs?: number }).lastLapseMs;
    const legacyRecall = updateCardProgress(legacyLapsed, 'find-fret', pos, {
      correct: true,
      responseMs: 900,
      timestampMs: lapsed.lastReviewMs + 60_000,
    });
    expect(legacyRecall.stabilityDays).toBe(lapsed.stabilityDays);

    const nextDayRecall = updateCardProgress(sameDay, 'find-fret', pos, {
      correct: true,
      responseMs: 900,
      timestampMs: sameDay.lastReviewMs + 2 * MS_PER_DAY,
    });
    expect(nextDayRecall.stabilityDays).toBeGreaterThan(lapsed.stabilityDays);
  });

  it('tracks accidentalExposure counts on find-fret accidental cards only', () => {
    const accidentalPos = { stringNumber: 6 as const, fret: 4 }; // G# / Ab
    const sharpCard = updateCardProgress(
      undefined,
      'find-fret',
      accidentalPos,
      {
        correct: true,
        responseMs: 1_200,
        timestampMs: 1_000,
        accidental: 'sharp',
      },
    );
    expect(sharpCard.accidentalExposure).toEqual({ sharp: 1, flat: 0 });

    // Wrong answers do not increment accidentalExposure.
    const missedFlat = updateCardProgress(
      sharpCard,
      'find-fret',
      accidentalPos,
      {
        correct: false,
        responseMs: 1_200,
        timestampMs: 1_500,
        accidental: 'flat',
      },
    );
    expect(missedFlat.accidentalExposure).toEqual({ sharp: 1, flat: 0 });

    const flatCard = updateCardProgress(sharpCard, 'find-fret', accidentalPos, {
      correct: true,
      responseMs: 1_200,
      timestampMs: 2_000,
      accidental: 'flat',
    });
    expect(flatCard.accidentalExposure).toEqual({ sharp: 1, flat: 1 });

    // Omitting accidental preserves existing exposure.
    const preserved = updateCardProgress(flatCard, 'find-fret', accidentalPos, {
      correct: true,
      responseMs: 1_200,
      timestampMs: 3_000,
    });
    expect(preserved.accidentalExposure).toEqual({ sharp: 1, flat: 1 });

    // Natural cards and name-note cards omit accidentalExposure.
    const naturalCard = updateCardProgress(
      undefined,
      'find-fret',
      { stringNumber: 6, fret: 3 },
      {
        correct: true,
        responseMs: 1_200,
        timestampMs: 4_000,
        accidental: 'flat',
      },
    );
    expect(naturalCard.accidentalExposure).toBeUndefined();

    const nameCard = updateCardProgress(undefined, 'name-note', accidentalPos, {
      correct: true,
      responseMs: 1_200,
      timestampMs: 5_000,
      accidental: 'sharp',
    });
    expect(nameCard.accidentalExposure).toBeUndefined();
  });

  it('calibrates speed budgets, grading, and recall speed cues for Name vs. Find modes', () => {
    expect(getSpeedBudget('find-fret', 'touch')).toEqual({
      easyMs: 1_800,
      goodMs: 3_500,
    });
    expect(getSpeedBudget('name-note', 'touch')).toEqual({
      easyMs: 1_800 + NAME_NOTE_LATENCY_OFFSET_MS,
      goodMs: 3_500 + NAME_NOTE_LATENCY_OFFSET_MS,
    });
    expect(getSpeedBudget('find-fret', 'mic')).toEqual({
      easyMs: 1_800 + MIC_LATENCY_OFFSET_MS,
      goodMs: 3_500 + MIC_LATENCY_OFFSET_MS,
    });
    expect(getSpeedBudget('name-note', 'mic')).toEqual({
      easyMs: 1_800 + NAME_NOTE_LATENCY_OFFSET_MS + MIC_LATENCY_OFFSET_MS,
      goodMs: 3_500 + NAME_NOTE_LATENCY_OFFSET_MS + MIC_LATENCY_OFFSET_MS,
    });

    expect(gradeAttempt(true, 2_200, 'touch', 'name-note')).toEqual({
      rating: 4,
      distracted: false,
    });
    expect(gradeAttempt(true, 2_201, 'touch', 'name-note')).toEqual({
      rating: 3,
      distracted: false,
    });
    expect(gradeAttempt(true, 3_900, 'touch', 'name-note')).toEqual({
      rating: 3,
      distracted: false,
    });
    expect(gradeAttempt(true, 3_901, 'touch', 'name-note')).toEqual({
      rating: 2,
      distracted: false,
    });
    expect(gradeAttempt(true, 2_000, 'touch', 'find-fret')).toEqual({
      rating: 3,
      distracted: false,
    });

    // updateCardProgress passes mode to grading while keeping ewmaResponseMs honest.
    const pos = { stringNumber: 6 as const, fret: 3 };
    const nameAt2s = updateCardProgress(undefined, 'name-note', pos, {
      correct: true,
      responseMs: 2_000,
      timestampMs: 1_000,
    });
    const findAt2s = updateCardProgress(undefined, 'find-fret', pos, {
      correct: true,
      responseMs: 2_000,
      timestampMs: 1_000,
    });
    expect(nameAt2s.stabilityDays).toBe(5.0);
    expect(findAt2s.stabilityDays).toBe(2.0);
    expect(nameAt2s.ewmaResponseMs).toBe(2_000);
    expect(findAt2s.ewmaResponseMs).toBe(2_000);

    // buildRecallSpeedCue paces by mode/input and hides distracted or non-finite samples.
    expect(buildRecallSpeedCue(1_800, 'find-fret')).toEqual({
      responseMs: 1_800,
      pace: 'instant',
    });
    expect(buildRecallSpeedCue(1_801, 'find-fret')).toEqual({
      responseMs: 1_801,
      pace: 'steady',
    });
    expect(buildRecallSpeedCue(3_501, 'find-fret')).toEqual({
      responseMs: 3_501,
      pace: 'slow',
    });
    expect(buildRecallSpeedCue(2_200, 'name-note')).toEqual({
      responseMs: 2_200,
      pace: 'instant',
    });
    expect(buildRecallSpeedCue(2_201, 'name-note')).toEqual({
      responseMs: 2_201,
      pace: 'steady',
    });
    expect(buildRecallSpeedCue(3_901, 'name-note')).toEqual({
      responseMs: 3_901,
      pace: 'slow',
    });
    expect(buildRecallSpeedCue(2_300, 'find-fret', 'mic')).toEqual({
      responseMs: 1_800,
      pace: 'instant',
    });
    expect(gradeAttempt(true, 2_700, 'mic', 'name-note')).toEqual({
      rating: 4,
      distracted: false,
    });
    expect(gradeAttempt(true, 2_701, 'mic', 'name-note')).toEqual({
      rating: 3,
      distracted: false,
    });
    expect(buildRecallSpeedCue(2_700, 'name-note', 'mic')).toEqual({
      responseMs: 2_200,
      pace: 'instant',
    });
    expect(buildRecallSpeedCue(1_149.6, 'find-fret')).toEqual({
      responseMs: 1_150,
      pace: 'instant',
    });
    // Exact DISTRACTION_CUTOFF_MS is NOT distracted.
    expect(
      gradeAttempt(true, DISTRACTION_CUTOFF_MS, 'touch', 'find-fret'),
    ).toEqual({
      rating: 2,
      distracted: false,
    });
    expect(buildRecallSpeedCue(DISTRACTION_CUTOFF_MS, 'find-fret')).toEqual({
      responseMs: DISTRACTION_CUTOFF_MS,
      pace: 'slow',
    });
    expect(
      buildRecallSpeedCue(DISTRACTION_CUTOFF_MS + 1, 'find-fret'),
    ).toBeNull();
    expect(buildRecallSpeedCue(Number.NaN, 'find-fret')).toBeNull();
    expect(
      buildRecallSpeedCue(Number.POSITIVE_INFINITY, 'name-note'),
    ).toBeNull();
  });
});
