import { STANDARD_TUNING, getNoteAt, isNatural } from '$lib/music';
import {
  DEFAULT_DRILL_CONFIG,
  INITIAL_SESSION_STATS,
  analyzeFindFretError,
  analyzeNameNoteError,
  evaluateFindFret,
  evaluateNameNote,
  findAnchorForHint,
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

describe('practice/hints', () => {
  const makeFind = (stringNumber: 1 | 2 | 3 | 4 | 5 | 6, fret: number) => ({
    id: 1,
    mode: 'find-fret' as const,
    key: `find:${stringNumber}:${fret}`,
    position: { stringNumber, fret },
    note: getNoteAt(stringNumber, fret),
    accidental: 'sharp' as const,
  });

  const makeName = (stringNumber: 1 | 2 | 3 | 4 | 5 | 6, fret: number) => ({
    id: 1,
    mode: 'name-note' as const,
    key: `name:${stringNumber}:${fret}`,
    position: { stringNumber, fret },
    note: getNoteAt(stringNumber, fret),
    accidental: 'sharp' as const,
  });

  it('prioritizes E–F / B–C half-step hints on 1-fret errors and skips whole-step errors', () => {
    // Low E: E(0) <-> F(1), F(1) <-> F#(2)
    expect(
      analyzeFindFretError(makeFind(6, 0), { stringNumber: 6, fret: 1 }),
    ).toEqual({ kind: 'half-step', pair: 'E-F' });
    expect(
      analyzeFindFretError(makeFind(6, 1), { stringNumber: 6, fret: 0 }),
    ).toEqual({ kind: 'half-step', pair: 'E-F' });
    expect(
      analyzeFindFretError(makeFind(6, 1), { stringNumber: 6, fret: 2 }),
    ).toEqual({ kind: 'half-step', pair: 'E-F' });
    // Bounds disable open/12th twin distance when twin is out of range.
    expect(
      analyzeFindFretError(
        makeFind(6, 12),
        { stringNumber: 6, fret: 1 },
        { minFret: 1, maxFret: 12 },
      ),
    ).toBeNull();
    expect(
      analyzeFindFretError(
        makeFind(6, 12),
        { stringNumber: 6, fret: 1 },
        { minFret: 0, maxFret: 12 },
      ),
    ).toEqual({ kind: 'half-step', pair: 'E-F' });

    // B <-> C and C <-> C# on string 5 (B=2, C=3, C#=4).
    expect(
      analyzeFindFretError(makeFind(5, 2), { stringNumber: 5, fret: 3 }),
    ).toEqual({ kind: 'half-step', pair: 'B-C' });
    expect(
      analyzeFindFretError(makeFind(5, 3), { stringNumber: 5, fret: 2 }),
    ).toEqual({ kind: 'half-step', pair: 'B-C' });
    expect(
      analyzeFindFretError(makeFind(5, 3), { stringNumber: 5, fret: 4 }),
    ).toEqual({ kind: 'half-step', pair: 'B-C' });

    // Sharp-to-natural undershoots in find-fret do NOT fire E-F/B-C half-step hints
    // and fall through to lower-string bridges when available.
    expect(
      analyzeFindFretError(makeFind(2, 7), { stringNumber: 2, fret: 6 }),
    ).toEqual({
      kind: 'gb-shift',
      anchorPosition: { stringNumber: 4, fret: 4 },
    });
    expect(
      analyzeFindFretError(makeFind(4, 11), { stringNumber: 4, fret: 10 }),
    ).toEqual({
      kind: 'octave-bridge',
      anchorPosition: { stringNumber: 6, fret: 9 },
    });
    expect(
      analyzeFindFretError(makeFind(6, 2), { stringNumber: 6, fret: 1 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(5, 4), { stringNumber: 5, fret: 3 }),
    ).toBeNull();

    // D# <-> E (6:11 <-> 6:12), A# <-> B (5:1 <-> 5:2), G <-> G# (6:3 <-> 6:4) return null.
    expect(
      analyzeFindFretError(makeFind(6, 12), { stringNumber: 6, fret: 11 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(5, 2), { stringNumber: 5, fret: 1 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(6, 3), { stringNumber: 6, fret: 4 }),
    ).toBeNull();
    // Same-pitch, wrong-string, or out-of-range frets return null.
    expect(
      analyzeFindFretError(makeFind(6, 0), { stringNumber: 6, fret: 12 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(6, 0), { stringNumber: 5, fret: 1 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(6, 0), { stringNumber: 6, fret: -1 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(6, 12), { stringNumber: 6, fret: 13 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(6, 3), { stringNumber: 6, fret: 2.5 }),
    ).toBeNull();
  });

  it('falls back to octave-bridge on strings 4/3 and gb-shift on string 2 when not a half-step error', () => {
    expect(
      analyzeFindFretError(makeFind(4, 7), { stringNumber: 4, fret: 5 }),
    ).toEqual({
      kind: 'octave-bridge',
      anchorPosition: { stringNumber: 6, fret: 5 },
    });
    expect(
      analyzeFindFretError(makeFind(3, 5), { stringNumber: 3, fret: 2 }),
    ).toEqual({
      kind: 'octave-bridge',
      anchorPosition: { stringNumber: 5, fret: 3 },
    });
    expect(
      analyzeFindFretError(makeFind(2, 8), { stringNumber: 2, fret: 5 }),
    ).toEqual({
      kind: 'gb-shift',
      anchorPosition: { stringNumber: 4, fret: 5 },
    });

    // Half-step error takes priority over bridge on string 4 (F=3, E=2).
    expect(
      analyzeFindFretError(makeFind(4, 3), { stringNumber: 4, fret: 2 }),
    ).toEqual({ kind: 'half-step', pair: 'E-F' });

    // Below bridge floor returns null.
    expect(
      analyzeFindFretError(makeFind(4, 0), { stringNumber: 4, fret: 5 }),
    ).toBeNull();
    expect(
      analyzeFindFretError(makeFind(2, 2), { stringNumber: 2, fret: 7 }),
    ).toBeNull();
  });

  it('analyzes Name mode errors with half-step priority and bridge fallback', () => {
    expect(analyzeNameNoteError(makeName(6, 2), 5)).toEqual({
      kind: 'half-step',
      pair: 'E-F',
    });
    expect(analyzeNameNoteError(makeName(5, 4), 0)).toEqual({
      kind: 'half-step',
      pair: 'B-C',
    });
    // Half-step priority over octave-bridge on string 4 (F=3 guessed as E=4).
    expect(analyzeNameNoteError(makeName(4, 3), 4)).toEqual({
      kind: 'half-step',
      pair: 'E-F',
    });
    expect(analyzeNameNoteError(makeName(4, 7), 0)).toEqual({
      kind: 'octave-bridge',
      anchorPosition: { stringNumber: 6, fret: 5 },
    });
    expect(analyzeNameNoteError(makeName(2, 8), 2)).toEqual({
      kind: 'gb-shift',
      anchorPosition: { stringNumber: 4, fret: 5 },
    });
    expect(analyzeNameNoteError(makeName(6, 3), 0)).toBeNull();
    expect(analyzeNameNoteError(makeName(6, 3), 7)).toBeNull();
  });

  it('resolves non-spoiler anchor nudges across all 78 positions and deduplicates existing bridges', () => {
    for (const spec of STANDARD_TUNING) {
      for (let fret = 0; fret <= 12; fret += 1) {
        const findPrompt = makeFind(spec.stringNumber, fret);
        const findHint = findAnchorForHint(findPrompt);
        expect(findHint).not.toBeNull();
        expect(findHint!.position).not.toEqual(findPrompt.position);
        if (
          findHint!.position.stringNumber === findPrompt.position.stringNumber
        ) {
          expect(
            getNoteAt(findHint!.position.stringNumber, findHint!.position.fret)
              .pitchClass,
          ).not.toBe(findPrompt.note.pitchClass);
        }
        if (findHint!.relation === 'fret-landmark') {
          expect(
            isNatural(
              getNoteAt(
                findHint!.position.stringNumber,
                findHint!.position.fret,
              ).pitchClass,
            ),
          ).toBe(true);
        }

        const namePrompt = makeName(spec.stringNumber, fret);
        const nameHint = findAnchorForHint(namePrompt);
        expect(nameHint).not.toBeNull();
        if (nameHint!.relation === 'fret-landmark') {
          expect(
            getNoteAt(nameHint!.position.stringNumber, nameHint!.position.fret)
              .pitchClass,
          ).not.toBe(namePrompt.note.pitchClass);
        }
      }
    }

    // Open 6:0 in find-fret anchors to 6:5 instead of 6:12 twin; string 2 skips F# (fret 7).
    expect(findAnchorForHint(makeFind(6, 0))).toEqual({
      position: { stringNumber: 6, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(findAnchorForHint(makeFind(2, 12))).toEqual({
      position: { stringNumber: 2, fret: 5 },
      relation: 'fret-landmark',
    });
    // Name mode on open 6:0 keeps the 0<->12 octave anchor (unlabeled in UI).
    expect(findAnchorForHint(makeName(6, 0))).toEqual({
      position: { stringNumber: 6, fret: 12 },
      relation: 'octave',
    });

    // Narrow bounds still exclude 0<->12 twin spoilers in both modes.
    expect(
      findAnchorForHint(makeFind(6, 0), {
        bounds: { minFret: 8, maxFret: 12 },
      }),
    ).toEqual({
      position: { stringNumber: 6, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(
      findAnchorForHint(makeName(6, 12), {
        bounds: { minFret: 0, maxFret: 4 },
        existingBridge: { stringNumber: 6, fret: 0 },
      }),
    ).toEqual({
      position: { stringNumber: 6, fret: 7 },
      relation: 'fret-landmark',
    });

    // existingBridge deduplicates in both name-note and find-fret (incl. G–B shift).
    expect(
      findAnchorForHint(makeName(4, 7), {
        existingBridge: { stringNumber: 6, fret: 5 },
      }),
    ).toEqual({
      position: { stringNumber: 4, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(
      findAnchorForHint(makeFind(4, 7), {
        existingBridge: { stringNumber: 6, fret: 5 },
      }),
    ).toEqual({
      position: { stringNumber: 4, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(
      findAnchorForHint(makeFind(2, 5), {
        existingBridge: { stringNumber: 4, fret: 2 },
      }),
    ).toEqual({
      position: { stringNumber: 2, fret: 0 },
      relation: 'fret-landmark',
    });

    // Out-of-range frets return null.
    const validBase = makeFind(6, 0);
    expect(
      findAnchorForHint({
        ...validBase,
        position: { stringNumber: 6, fret: -1 },
      }),
    ).toBeNull();
    expect(
      findAnchorForHint({
        ...validBase,
        position: { stringNumber: 6, fret: 13 },
      }),
    ).toBeNull();
    expect(
      findAnchorForHint({
        ...validBase,
        position: { stringNumber: 6, fret: 2.5 },
      }),
    ).toBeNull();
  });
});
