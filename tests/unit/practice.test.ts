import { getNoteAt } from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  INITIAL_SESSION_STATS,
  evaluateFindFret,
  evaluateNameNote,
  generatePrompt,
  resolveAccidentalForPrompt,
  resolveCandidateNotes,
  resolveCandidatePositions,
  updateSessionStats,
} from '$lib/practice';

describe('practice/config', () => {
  it('resolves all 78 positions in default standard-tuning 0-12 config', () => {
    expect(resolveCandidatePositions(DEFAULT_DRILL_CONFIG)).toHaveLength(78);
  });

  it('filters by strings, fret range, and natural-only accidentals', () => {
    const candidates = resolveCandidateNotes({
      strings: [6],
      minFret: 0,
      maxFret: 5,
      accidentals: 'natural',
    });
    // Low E frets 0..5 naturals: E(0), F(1), G(3), A(5)
    expect(candidates.map((n) => n.position.fret)).toEqual([0, 1, 3, 5]);
  });

  it('resolves sharp/flat accidental spellings based on filter', () => {
    expect(resolveAccidentalForPrompt(4, 'flat', () => 0.9)).toBe('sharp');
    expect(resolveAccidentalForPrompt(8, 'sharp', () => 0.9)).toBe('sharp');
    expect(resolveAccidentalForPrompt(8, 'flat', () => 0.1)).toBe('flat');
    expect(resolveAccidentalForPrompt(8, 'all', () => 0.2)).toBe('sharp');
    expect(resolveAccidentalForPrompt(8, 'all', () => 0.8)).toBe('flat');

    // Exposure picks the less-seen spelling when filter is 'all'.
    expect(
      resolveAccidentalForPrompt(8, 'all', () => 0.9, { sharp: 1, flat: 3 }),
    ).toBe('sharp');
    expect(
      resolveAccidentalForPrompt(8, 'all', () => 0.1, { sharp: 4, flat: 2 }),
    ).toBe('flat');
    // Balanced exposure falls back to random draw.
    expect(
      resolveAccidentalForPrompt(8, 'all', () => 0.8, { sharp: 2, flat: 2 }),
    ).toBe('flat');
    // Explicit sharp/flat filters and naturals ignore exposure.
    expect(
      resolveAccidentalForPrompt(8, 'sharp', () => 0.9, { sharp: 5, flat: 0 }),
    ).toBe('sharp');
    expect(
      resolveAccidentalForPrompt(8, 'flat', () => 0.1, { sharp: 0, flat: 5 }),
    ).toBe('flat');
    expect(
      resolveAccidentalForPrompt(4, 'all', () => 0.9, { sharp: 5, flat: 0 }),
    ).toBe('sharp');
  });
});

describe('practice/generator', () => {
  it('avoids repeating the previous prompt when multiple candidates exist', () => {
    const config = {
      strings: [6] as const,
      minFret: 0,
      maxFret: 1,
      accidentals: 'all' as const,
    };
    const first = generatePrompt('find-fret', config, {
      id: 1,
      random: () => 0,
    });
    const second = generatePrompt('find-fret', config, {
      id: 2,
      previousKey: first.key,
      random: () => 0,
    });
    expect(second.key).not.toBe(first.key);
  });

  it('treats open string 0 and fret 12 as the same find-fret prompt key', () => {
    const config = {
      strings: [6] as const,
      minFret: 0,
      maxFret: 12,
      accidentals: 'natural' as const,
    };
    const openE = generatePrompt('find-fret', config, {
      id: 1,
      random: () => 0,
    });
    expect(openE.position.fret).toBe(0);

    const next = generatePrompt('find-fret', config, {
      id: 2,
      previousKey: openE.key,
      random: () => 0.99,
    });
    expect(next.note.pitchClass).not.toBe(openE.note.pitchClass);
  });

  it('deduplicates open string 0 and fret 12 so find-fret sampling is uniform', () => {
    const config = {
      strings: [6] as const,
      minFret: 0,
      maxFret: 12,
      accidentals: 'all' as const,
    };
    const counts = new Map<number, number>();
    for (let i = 0; i < 12; i += 1) {
      const prompt = generatePrompt('find-fret', config, {
        id: i + 1,
        random: () => (i + 0.5) / 12,
      });
      const pc = prompt.note.pitchClass;
      counts.set(pc, (counts.get(pc) ?? 0) + 1);
    }
    expect(counts.size).toBe(12);
    for (const count of counts.values()) {
      expect(count).toBe(1);
    }
  });

  it('throws when DrillConfig has zero matching candidates', () => {
    expect(() =>
      generatePrompt('find-fret', {
        strings: [],
        minFret: 0,
        maxFret: 12,
        accidentals: 'all',
      }),
    ).toThrow(RangeError);
  });

  it('samples strictly from sparse allowedPositions and ignores invalid or duplicate entries', () => {
    const allowed = [
      { stringNumber: 6 as const, fret: 0 },
      { stringNumber: 6 as const, fret: 5 },
      { stringNumber: 6 as const, fret: 7 },
      { stringNumber: 6 as const, fret: 12 },
      { stringNumber: 6 as const, fret: 5 },
      { stringNumber: 6 as const, fret: 99 },
      { stringNumber: 6 as const, fret: 1.5 },
    ];
    for (let i = 0; i < 10; i += 1) {
      const prompt = generatePrompt('find-fret', DEFAULT_DRILL_CONFIG, {
        id: i + 1,
        allowedPositions: allowed,
        random: () => i / 10,
      });
      expect([0, 5, 7, 12]).toContain(prompt.position.fret);
    }
  });

  it('does not re-filter allowedPositions by config.accidentals and throws when empty', () => {
    const accidentalOnly = [
      { stringNumber: 6 as const, fret: 2 }, // F#
      { stringNumber: 6 as const, fret: 4 }, // G#
    ];
    const prompt = generatePrompt(
      'find-fret',
      {
        strings: [6],
        minFret: 0,
        maxFret: 12,
        accidentals: 'natural',
      },
      { allowedPositions: accidentalOnly, random: () => 0 },
    );
    expect(prompt.position).toEqual({ stringNumber: 6, fret: 2 });

    expect(() =>
      generatePrompt('find-fret', DEFAULT_DRILL_CONFIG, {
        allowedPositions: [],
      }),
    ).toThrow(RangeError);
  });

  it('uses getAccidentalExposure to balance sharp/flat find-fret prompts and skips it for name-note', () => {
    const spy = vi.fn(() => ({ sharp: 3, flat: 0 }));
    const prompt = generatePrompt(
      'find-fret',
      {
        strings: [6],
        minFret: 4,
        maxFret: 4,
        accidentals: 'all',
      },
      {
        random: () => 0.1,
        getAccidentalExposure: spy,
      },
    );
    expect(spy).toHaveBeenCalledWith({ stringNumber: 6, fret: 4 });
    expect(prompt.accidental).toBe('flat');

    spy.mockClear();
    generatePrompt(
      'name-note',
      {
        strings: [6],
        minFret: 4,
        maxFret: 4,
        accidentals: 'all',
      },
      {
        random: () => 0.1,
        getAccidentalExposure: spy,
      },
    );
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('practice/evaluator and stats', () => {
  it('accepts both fret 0 and fret 12 when finding open-string note on same string', () => {
    const prompt = {
      id: 1,
      mode: 'find-fret' as const,
      key: 'find:6:4',
      position: { stringNumber: 6 as const, fret: 0 },
      note: getNoteAt(6, 0),
      accidental: 'sharp' as const,
    };

    expect(evaluateFindFret(prompt, { stringNumber: 6, fret: 0 }).correct).toBe(
      true,
    );
    expect(
      evaluateFindFret(prompt, { stringNumber: 6, fret: 12 }).correct,
    ).toBe(true);
    expect(evaluateFindFret(prompt, { stringNumber: 1, fret: 0 }).correct).toBe(
      false,
    );
    expect(evaluateFindFret(prompt, { stringNumber: 6, fret: 1 }).correct).toBe(
      false,
    );
    expect(
      evaluateFindFret(prompt, { stringNumber: 6, fret: 24 }).correct,
    ).toBe(false);
    expect(
      evaluateFindFret(
        prompt,
        { stringNumber: 6, fret: 0 },
        { minFret: 5, maxFret: 12 },
      ).correct,
    ).toBe(false);
    expect(
      evaluateFindFret(
        prompt,
        { stringNumber: 6, fret: 12 },
        { minFret: 0, maxFret: 5 },
      ).correct,
    ).toBe(false);
  });

  it('evaluates name-note guesses by pitch class', () => {
    const prompt = {
      id: 1,
      mode: 'name-note' as const,
      key: 'name:6:4',
      position: { stringNumber: 6 as const, fret: 4 },
      note: getNoteAt(6, 4), // G# / Ab
      accidental: 'flat' as const,
    };

    expect(evaluateNameNote(prompt, 8).correct).toBe(true);
    expect(evaluateNameNote(prompt, 7).correct).toBe(false);
  });

  it('tracks completed count, first-try accuracy, streak, and bestStreak', () => {
    let stats = INITIAL_SESSION_STATS;
    stats = updateSessionStats(stats, true);
    stats = updateSessionStats(stats, true);
    expect(stats).toEqual({
      completed: 2,
      firstTryCorrect: 2,
      streak: 2,
      bestStreak: 2,
    });

    stats = updateSessionStats(stats, false);
    expect(stats).toEqual({
      completed: 3,
      firstTryCorrect: 2,
      streak: 0,
      bestStreak: 2,
    });
  });
});
