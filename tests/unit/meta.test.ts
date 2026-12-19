import { APP_NAME, STORAGE_PREFIX, formatVersion, storageKey } from '$lib/meta';

describe('meta', () => {
  it('exposes the app name and storage prefix', () => {
    expect(APP_NAME).toBe('Fretdot');
    expect(STORAGE_PREFIX).toBe('fretdot:');
  });

  it('formats version labels with a single leading v', () => {
    expect(formatVersion('0.1.0')).toBe('v0.1.0');
    expect(formatVersion('v1.2.3')).toBe('v1.2.3');
    expect(formatVersion('  0.2.0  ')).toBe('v0.2.0');
    expect(formatVersion('')).toBe('v0.0.0');
  });

  it('namespaces storage keys under the fretdot prefix', () => {
    expect(storageKey('prefs:v1')).toBe('fretdot:prefs:v1');
  });
});
