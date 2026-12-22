import {
  A4_HZ,
  A4_MIDI,
  findLowerOctaveBridge,
  findNearestAnchor,
  formatFrequency,
  formatMidiNote,
  formatPitchClass,
  formatPitchClassBoth,
  formatStringOrdinal,
  frequencyToMidi,
  STANDARD_TUNING,
  getFretRowWeights,
  normalizeFretCount,
  getNoteAt,
  getPositionsForPitchClass,
  isAccidental,
  isNatural,
  midiToFrequency,
  midiToOctave,
  midiToPitchClass,
  positionKey,
  type PitchClass,
} from '$lib/music';

describe('music/notes', () => {
  it('maps MIDI numbers to pitch classes and octaves', () => {
    expect(midiToPitchClass(40)).toBe(4); // E2
    expect(midiToPitchClass(60)).toBe(0); // C4
    expect(midiToPitchClass(-1)).toBe(11); // wrap safely
    expect(midiToOctave(40)).toBe(2);
    expect(midiToOctave(60)).toBe(4);
    expect(midiToOctave(69)).toBe(4);
    expect(midiToOctave(76)).toBe(5);
  });

  it('converts MIDI and frequencies accurately', () => {
    expect(midiToFrequency(A4_MIDI)).toBeCloseTo(A4_HZ, 5);
    expect(midiToFrequency(40)).toBeCloseTo(82.4069, 3); // E2
    expect(midiToFrequency(45)).toBeCloseTo(110, 5); // A2
    expect(midiToFrequency(64)).toBeCloseTo(329.6276, 3); // E4
    expect(midiToFrequency(76)).toBeCloseTo(659.2551, 3); // E5

    expect(frequencyToMidi(440)).toBeCloseTo(69, 5);
    expect(frequencyToMidi(midiToFrequency(44))).toBeCloseTo(44, 5);
    expect(() => frequencyToMidi(0)).toThrow(RangeError);
    expect(() => frequencyToMidi(-110)).toThrow(RangeError);
    expect(() => frequencyToMidi(Number.NaN)).toThrow(RangeError);
  });

  it('classifies all 12 pitch classes as natural or accidental', () => {
    const naturals = [0, 2, 4, 5, 7, 9, 11];
    const accidentals = [1, 3, 6, 8, 10];
    for (const pc of naturals as PitchClass[]) {
      expect(isNatural(pc)).toBe(true);
      expect(isAccidental(pc)).toBe(false);
    }
    for (const pc of accidentals as PitchClass[]) {
      expect(isNatural(pc)).toBe(false);
      expect(isAccidental(pc)).toBe(true);
    }
  });
});

describe('music/notation', () => {
  it('formats all 12 pitch classes in English and Fixed-Do Solfège', () => {
    const pcs: PitchClass[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    expect(pcs.map((pc) => formatPitchClass(pc, 'english', 'sharp'))).toEqual([
      'C',
      'C#',
      'D',
      'D#',
      'E',
      'F',
      'F#',
      'G',
      'G#',
      'A',
      'A#',
      'B',
    ]);
    expect(pcs.map((pc) => formatPitchClass(pc, 'english', 'flat'))).toEqual([
      'C',
      'D♭',
      'D',
      'E♭',
      'E',
      'F',
      'G♭',
      'G',
      'A♭',
      'A',
      'B♭',
      'B',
    ]);
    expect(pcs.map((pc) => formatPitchClass(pc, 'solfege', 'sharp'))).toEqual([
      'Do',
      'Do#',
      'Re',
      'Re#',
      'Mi',
      'Fa',
      'Fa#',
      'Sol',
      'Sol#',
      'La',
      'La#',
      'Si',
    ]);
    expect(pcs.map((pc) => formatPitchClass(pc, 'solfege', 'flat'))).toEqual([
      'Do',
      'Re♭',
      'Re',
      'Mi♭',
      'Mi',
      'Fa',
      'Sol♭',
      'Sol',
      'La♭',
      'La',
      'Si♭',
      'Si',
    ]);
  });

  it('formats combined enharmonic labels only for accidentals', () => {
    expect(formatPitchClassBoth(4, 'english')).toBe('E');
    expect(formatPitchClassBoth(4, 'solfege')).toBe('Mi');
    expect(formatPitchClassBoth(8, 'english')).toBe('G# / A♭');
    expect(formatPitchClassBoth(8, 'solfege')).toBe('Sol# / La♭');
  });

  it('formats MIDI notes, string ordinals, and frequencies', () => {
    expect(formatMidiNote(44, 'english', { includeOctave: true })).toBe('G#2');
    expect(
      formatMidiNote(44, 'solfege', {
        accidental: 'flat',
        includeOctave: true,
      }),
    ).toBe('La♭2');
    expect(formatMidiNote(44, 'english', { showBothEnharmonics: true })).toBe(
      'G# / A♭',
    );
    expect(formatStringOrdinal(6)).toBe('6th');
    expect(formatStringOrdinal(3)).toBe('3rd');
    expect(formatStringOrdinal(2)).toBe('2nd');
    expect(formatStringOrdinal(1)).toBe('1st');
    expect(formatFrequency(103.826)).toBe('103.8 Hz');
  });
});

describe('music/fretboard', () => {
  it('resolves all 6 open strings and fret 12 octaves accurately', () => {
    expect(getNoteAt(6, 0).midi).toBe(40);
    expect(getNoteAt(5, 0).midi).toBe(45);
    expect(getNoteAt(4, 0).midi).toBe(50);
    expect(getNoteAt(3, 0).midi).toBe(55);
    expect(getNoteAt(2, 0).midi).toBe(59);
    expect(getNoteAt(1, 0).midi).toBe(64);

    expect(getNoteAt(6, 12).midi).toBe(52);
    expect(getNoteAt(1, 12).midi).toBe(76);
  });

  it('matches unison crossings across adjacent strings', () => {
    expect(getNoteAt(6, 5).midi).toBe(getNoteAt(5, 0).midi);
    expect(getNoteAt(5, 5).midi).toBe(getNoteAt(4, 0).midi);
    expect(getNoteAt(4, 5).midi).toBe(getNoteAt(3, 0).midi);
    expect(getNoteAt(3, 4).midi).toBe(getNoteAt(2, 0).midi);
    expect(getNoteAt(2, 5).midi).toBe(getNoteAt(1, 0).midi);
  });

  it('rejects out-of-range frets', () => {
    expect(() => getNoteAt(6, -1)).toThrow(RangeError);
    expect(() => getNoteAt(6, 25)).toThrow(RangeError);
    expect(() => getNoteAt(6, 1.5)).toThrow(RangeError);
  });

  it('finds all 8 E positions across frets 0-12', () => {
    const keys = getPositionsForPitchClass(4).map(positionKey);
    expect(keys).toEqual([
      '6:0',
      '6:12',
      '5:7',
      '4:2',
      '3:9',
      '2:5',
      '1:0',
      '1:12',
    ]);
  });

  it('computes normalized progressively decreasing fret row weights', () => {
    const weights = getFretRowWeights(12);
    expect(weights).toHaveLength(12);
    const mean =
      weights.reduce((sum, weight) => sum + weight, 0) / weights.length;
    expect(mean).toBeCloseTo(1, 2);

    for (let i = 1; i < weights.length; i += 1) {
      const prev = weights[i - 1] ?? 0;
      const curr = weights[i] ?? 0;
      expect(curr).toBeGreaterThan(0);
      expect(prev).toBeGreaterThan(curr);
    }

    expect(weights[0]).toBeCloseTo(1.292, 3);
    expect(weights[11]).toBeCloseTo(0.752, 3);
    for (const weight of weights) {
      expect(Number.isFinite(weight)).toBe(true);
      // Interpolated straight into CSS: must never serialize as e.g. 1e-7.
      expect(String(weight)).toMatch(/^\d+(\.\d{1,3})?$/);
    }

    expect(getFretRowWeights(1)).toEqual([1]);
  });

  it.each([NaN, Infinity, -Infinity, 0, -1, 1.5, 25])(
    'returns no fret row weights for invalid maxFret %s',
    (maxFret) => {
      expect(getFretRowWeights(maxFret)).toEqual([]);
    },
  );

  it('keeps a bounded, non-increasing taper at 24 frets', () => {
    const weights = getFretRowWeights(24);
    expect(weights).toHaveLength(24);
    for (let i = 1; i < weights.length; i += 1) {
      expect(weights[i] ?? 0).toBeLessThanOrEqual(weights[i - 1] ?? 0);
    }
    const min = Math.min(...weights);
    const max = Math.max(...weights);
    expect(min).toBeGreaterThan(0);
    expect(min / max).toBeGreaterThanOrEqual(0.4);
  });

  it.each([
    [12, 12],
    [0, 0],
    [24, 24],
    [30, 24],
    [-3, 0],
    [12.5, 12],
    [NaN, 12],
    [Infinity, 12],
  ])('normalizes fret count %s to %s', (input, expected) => {
    expect(normalizeFretCount(input)).toBe(expected);
  });

  it('orders STANDARD_TUNING string gauges strictly thicker to thinner from 6th to 1st', () => {
    expect(STANDARD_TUNING).toHaveLength(6);
    for (let i = 1; i < STANDARD_TUNING.length; i += 1) {
      const prev = STANDARD_TUNING[i - 1]?.gaugePx ?? 0;
      const curr = STANDARD_TUNING[i]?.gaugePx ?? 0;
      expect(prev).toBeGreaterThan(curr);
    }
    // Keep strings visible on DPR-1 screens without becoming bars.
    expect(STANDARD_TUNING[0]?.gaugePx).toBeLessThanOrEqual(4);
    expect(STANDARD_TUNING[5]?.gaugePx).toBeGreaterThanOrEqual(1);
    expect(STANDARD_TUNING.map((spec) => spec.wound)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('finds nearest natural landmarks and octave bridges for reveal hints', () => {
    // Non-landmarks pick nearest natural landmark; ties break lower.
    expect(findNearestAnchor({ stringNumber: 6, fret: 3 })).toEqual({
      position: { stringNumber: 6, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(findNearestAnchor({ stringNumber: 6, fret: 6 })).toEqual({
      position: { stringNumber: 6, fret: 5 },
      relation: 'fret-landmark',
    });
    expect(findNearestAnchor({ stringNumber: 5, fret: 10 })).toEqual({
      position: { stringNumber: 5, fret: 12 },
      relation: 'fret-landmark',
    });
    // String 2 skips fret 7 (F# accidental), so 2:7 anchors to 2:5.
    expect(findNearestAnchor({ stringNumber: 2, fret: 7 })).toEqual({
      position: { stringNumber: 2, fret: 5 },
      relation: 'fret-landmark',
    });

    // Open and fret 12 bridge to each other.
    expect(findNearestAnchor({ stringNumber: 6, fret: 0 })).toEqual({
      position: { stringNumber: 6, fret: 12 },
      relation: 'octave',
    });
    expect(findNearestAnchor({ stringNumber: 2, fret: 12 })).toEqual({
      position: { stringNumber: 2, fret: 0 },
      relation: 'octave',
    });

    // Fret 5/7 landmarks map to matching octave bridges on all 6 strings.
    const bridges: Array<
      [
        { stringNumber: 1 | 2 | 3 | 4 | 5 | 6; fret: number },
        { stringNumber: 1 | 2 | 3 | 4 | 5 | 6; fret: number },
      ]
    > = [
      [
        { stringNumber: 1, fret: 5 },
        { stringNumber: 3, fret: 2 },
      ],
      [
        { stringNumber: 1, fret: 7 },
        { stringNumber: 3, fret: 4 },
      ],
      [
        { stringNumber: 2, fret: 5 },
        { stringNumber: 4, fret: 2 },
      ],
      [
        { stringNumber: 3, fret: 5 },
        { stringNumber: 5, fret: 3 },
      ],
      [
        { stringNumber: 4, fret: 7 },
        { stringNumber: 6, fret: 5 },
      ],
      [
        { stringNumber: 5, fret: 5 },
        { stringNumber: 3, fret: 7 },
      ],
      [
        { stringNumber: 6, fret: 7 },
        { stringNumber: 4, fret: 9 },
      ],
    ];
    for (const [source, expectedAnchor] of bridges) {
      expect(findNearestAnchor(source)).toEqual({
        position: expectedAnchor,
        relation: 'octave',
      });
      const srcNote = getNoteAt(source.stringNumber, source.fret);
      const ancNote = getNoteAt(
        expectedAnchor.stringNumber,
        expectedAnchor.fret,
      );
      expect(ancNote.pitchClass).toBe(srcNote.pitchClass);
      expect(Math.abs(ancNote.midi - srcNote.midi)).toBe(12);
    }

    // Check invariants across all 78 positions (strings 1..6, frets 0..12).
    for (const spec of STANDARD_TUNING) {
      for (let fret = 0; fret <= 12; fret += 1) {
        const source = { stringNumber: spec.stringNumber, fret };
        const hint = findNearestAnchor(source);
        expect(hint).not.toBeNull();
        expect(hint!.position).not.toEqual(source);
        expect(hint!.position.fret).toBeGreaterThanOrEqual(0);
        expect(hint!.position.fret).toBeLessThanOrEqual(12);
        const srcNote = getNoteAt(source.stringNumber, source.fret);
        const ancNote = getNoteAt(
          hint!.position.stringNumber,
          hint!.position.fret,
        );
        if (hint!.relation === 'fret-landmark') {
          expect(hint!.position.stringNumber).toBe(source.stringNumber);
          expect(isNatural(ancNote.pitchClass)).toBe(true);
        } else {
          expect(ancNote.pitchClass).toBe(srcNote.pitchClass);
          expect(Math.abs(ancNote.midi - srcNote.midi)).toBe(12);
        }
      }
    }

    // Optional bounds prefer in-range landmarks, falling back to full neck when none fit.
    expect(
      findNearestAnchor(
        { stringNumber: 6, fret: 3 },
        { minFret: 0, maxFret: 4 },
      ),
    ).toEqual({
      position: { stringNumber: 6, fret: 0 },
      relation: 'fret-landmark',
    });
    expect(
      findNearestAnchor(
        { stringNumber: 6, fret: 3 },
        { minFret: 1, maxFret: 4 },
      ),
    ).toEqual({
      position: { stringNumber: 6, fret: 5 },
      relation: 'fret-landmark',
    });

    // Out-of-range frets return null.
    expect(findNearestAnchor({ stringNumber: 6, fret: -1 })).toBeNull();
    expect(findNearestAnchor({ stringNumber: 6, fret: 13 })).toBeNull();
    expect(findNearestAnchor({ stringNumber: 6, fret: 2.5 })).toBeNull();
  });

  it('finds lower-string octave and G–B shift bridges across all 78 positions', () => {
    for (const spec of STANDARD_TUNING) {
      for (let fret = 0; fret <= 12; fret += 1) {
        const source = { stringNumber: spec.stringNumber, fret };
        const bridge = findLowerOctaveBridge(source);
        if (spec.stringNumber === 4 && fret >= 2) {
          expect(bridge).toEqual({
            position: { stringNumber: 6, fret: fret - 2 },
            kind: 'octave-bridge',
          });
        } else if (spec.stringNumber === 3 && fret >= 2) {
          expect(bridge).toEqual({
            position: { stringNumber: 5, fret: fret - 2 },
            kind: 'octave-bridge',
          });
        } else if (spec.stringNumber === 2 && fret >= 3) {
          expect(bridge).toEqual({
            position: { stringNumber: 4, fret: fret - 3 },
            kind: 'gb-shift',
          });
        } else {
          expect(bridge).toBeNull();
          continue;
        }
        const srcNote = getNoteAt(source.stringNumber, source.fret);
        const ancNote = getNoteAt(
          bridge!.position.stringNumber,
          bridge!.position.fret,
        );
        expect(ancNote.pitchClass).toBe(srcNote.pitchClass);
        expect(srcNote.midi - ancNote.midi).toBe(12);
      }
    }

    expect(findLowerOctaveBridge({ stringNumber: 4, fret: -1 })).toBeNull();
    expect(findLowerOctaveBridge({ stringNumber: 3, fret: 13 })).toBeNull();
    expect(findLowerOctaveBridge({ stringNumber: 2, fret: 3.5 })).toBeNull();
  });
});
