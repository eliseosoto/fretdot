import { CLEAN_TONE_ID, KARPLUS_STRONG_ID } from '$lib/audio';
import {
  PREFS_STORAGE_KEY,
  clearPrefs,
  createDefaultPrefs,
  loadPrefs,
  normalizeDrillConfig,
  normalizePrefs,
  savePrefs,
  type StorageLike,
} from '$lib/storage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('storage/prefs', () => {
  it('uses the expected versioned storage key', () => {
    expect(PREFS_STORAGE_KEY).toBe('fretdot:prefs:v1');
  });

  it('round-trips valid prefs through storage', () => {
    const storage = createMemoryStorage();
    const custom = {
      locale: 'es-MX' as const,
      notation: 'solfege' as const,
      drillConfig: {
        strings: [6, 5, 4] as const,
        minFret: 3,
        maxFret: 9,
        accidentals: 'flat' as const,
      },
      audioEngineId: CLEAN_TONE_ID,
      muted: true,
      micSensitivity: 0.8,
    };

    expect(savePrefs(custom, storage)).toBe(true);
    expect(
      loadPrefs({
        storage,
        validEngineIds: [KARPLUS_STRONG_ID, CLEAN_TONE_ID],
      }),
    ).toEqual(custom);
  });

  it('returns defaults for missing, corrupt, or non-object storage data', () => {
    const storage = createMemoryStorage();
    expect(loadPrefs({ storage })).toEqual(createDefaultPrefs());

    storage.setItem(PREFS_STORAGE_KEY, '{not json');
    expect(loadPrefs({ storage })).toEqual(createDefaultPrefs());

    storage.setItem(PREFS_STORAGE_KEY, 'null');
    expect(loadPrefs({ storage })).toEqual(createDefaultPrefs());
  });

  it('normalizes invalid fields, clamps frets, orders strings, and rejects unknown engines', () => {
    const normalized = normalizePrefs(
      {
        locale: 'fr-FR',
        notation: 'german',
        drillConfig: {
          strings: [1, 99, 6, 1, 3],
          minFret: 18,
          maxFret: 4,
          accidentals: 'double-sharp',
        },
        audioEngineId: 'nonexistent-engine',
        muted: 'yes',
        micSensitivity: 'loud',
      },
      {
        validEngineIds: [KARPLUS_STRONG_ID, CLEAN_TONE_ID],
        defaultEngineId: KARPLUS_STRONG_ID,
      },
    );

    expect(normalized).toEqual({
      locale: 'auto',
      notation: 'english',
      drillConfig: {
        strings: [6, 3, 1],
        minFret: 4,
        maxFret: 12,
        accidentals: 'all',
      },
      audioEngineId: KARPLUS_STRONG_ID,
      muted: false,
      micSensitivity: 0.55,
    });

    expect(normalizePrefs({ micSensitivity: 5 }).micSensitivity).toBe(1);
    expect(normalizePrefs({ micSensitivity: -2 }).micSensitivity).toBe(0.1);
  });

  it('keeps Letter notation default even when stored locale is es-MX without notation', () => {
    const normalized = normalizePrefs({ locale: 'es-MX' });
    expect(normalized.locale).toBe('es-MX');
    expect(normalized.notation).toBe('english');
  });

  it('falls back to all strings when stored strings array is empty', () => {
    const config = normalizeDrillConfig({
      strings: [],
      minFret: 0,
      maxFret: 12,
      accidentals: 'sharp',
    });

    expect(config.strings).toEqual([6, 5, 4, 3, 2, 1]);
    expect(config.accidentals).toBe('sharp');
  });

  it('relaxes natural filter to all if the selected range has zero natural notes', () => {
    // Fret 4 on strings 6 (G#) and 5 (C#) has no natural notes.
    const config = normalizeDrillConfig({
      strings: [6, 5],
      minFret: 4,
      maxFret: 4,
      accidentals: 'natural',
    });

    expect(config.accidentals).toBe('all');
  });

  it('handles throwing storage gracefully', () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota exceeded');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };

    expect(loadPrefs({ storage: throwingStorage })).toEqual(
      createDefaultPrefs(),
    );
    expect(savePrefs(createDefaultPrefs(), throwingStorage)).toBe(false);
    expect(clearPrefs(throwingStorage)).toBe(false);
  });

  it('clears saved prefs', () => {
    const storage = createMemoryStorage();
    savePrefs(
      { ...createDefaultPrefs(), notation: 'solfege', muted: true },
      storage,
    );
    expect(clearPrefs(storage)).toBe(true);
    expect(loadPrefs({ storage })).toEqual(createDefaultPrefs());
  });

  it('rejects whitespace-only engine IDs and ignores inherited prototype properties', () => {
    const proto = { notation: 'solfege', muted: true };
    const inherited = Object.create(proto) as Record<string, unknown>;
    inherited.audioEngineId = '   ';

    expect(normalizePrefs(inherited)).toEqual(createDefaultPrefs());
  });
});
