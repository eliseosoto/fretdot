import { PitchStabilizer, type PitchDetection } from '$lib/audio';

function makeDetection(
  midi: number,
  overrides: Partial<PitchDetection> = {},
): PitchDetection {
  return {
    frequencyHz: 440 * 2 ** ((midi - 69) / 12),
    clarity: 0.96,
    rms: 0.1,
    midiFloat: midi,
    nearestMidi: midi,
    pitchClass: (((midi % 12) + 12) % 12) as PitchDetection['pitchClass'],
    octave: Math.floor(midi / 12) - 1,
    cents: 0,
    ...overrides,
  };
}

describe('audio/pitchStabilizer', () => {
  it('requires steady hold duration and commits only once per sustained note', () => {
    const stabilizer = new PitchStabilizer({ holdMs: 200 });
    const g2 = makeDetection(43);

    expect(stabilizer.update(g2, 0).committed).toBeNull();
    const mid = stabilizer.update(g2, 100);
    expect(mid.committed).toBeNull();
    expect(mid.holdProgress).toBeCloseTo(0.5, 2);

    const commit = stabilizer.update(g2, 200);
    expect(commit.committed?.nearestMidi).toBe(43);
    expect(commit.holdProgress).toBe(1);

    // Sustained note must not fire duplicate commits.
    expect(stabilizer.update(g2, 350).committed).toBeNull();
    expect(stabilizer.update(g2, 600).committed).toBeNull();
  });

  it('re-arms after release silence and rides through brief dropouts', () => {
    const stabilizer = new PitchStabilizer({
      holdMs: 200,
      dropoutGraceMs: 70,
      releaseMs: 160,
    });
    const a2 = makeDetection(45);

    stabilizer.update(a2, 0);
    const dropped = stabilizer.update(null, 40);
    expect(dropped.candidateMidi).toBe(45);
    expect(dropped.committed).toBeNull();

    const first = stabilizer.update(a2, 210);
    expect(first.committed?.nearestMidi).toBe(45);

    // Silence long enough to release latch, then re-pluck same note.
    expect(stabilizer.update(null, 300).committed).toBeNull();
    expect(stabilizer.update(null, 400).committed).toBeNull();
    stabilizer.update(a2, 450);
    expect(stabilizer.update(a2, 660).committed?.nearestMidi).toBe(45);
  });

  it('rejects out-of-tune frames, resets on pitch change, and honors muteUntil gate', () => {
    const stabilizer = new PitchStabilizer({ holdMs: 200, maxCents: 35 });
    const g2 = makeDetection(43);
    const gSharp2 = makeDetection(44);

    expect(
      stabilizer.update(makeDetection(43, { cents: 42 }), 0).candidateMidi,
    ).toBeNull();
    expect(
      stabilizer.update(makeDetection(43, { clarity: 0.5 }), 10).candidateMidi,
    ).toBeNull();

    stabilizer.update(g2, 100);
    const switched = stabilizer.update(gSharp2, 250);
    expect(switched.candidateMidi).toBe(44);
    expect(switched.holdProgress).toBe(0);
    expect(switched.committed).toBeNull();

    stabilizer.muteUntil(1000);
    const gated = stabilizer.update(gSharp2, 700);
    expect(gated.gated).toBe(true);
    expect(gated.detection).toBeNull();
    expect(gated.committed).toBeNull();

    const unmuted = stabilizer.update(gSharp2, 1000);
    expect(unmuted.gated).toBe(false);
    expect(unmuted.candidateMidi).toBe(44);
  });
});
