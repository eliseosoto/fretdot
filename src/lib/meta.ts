export const APP_NAME = 'Fretdot';
export const STORAGE_PREFIX = 'fretdot:';

export function formatVersion(version: string): string {
  const trimmed = version.trim();
  if (trimmed === '') {
    return 'v0.0.0';
  }
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
}

export function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}
