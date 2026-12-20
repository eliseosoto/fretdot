import {
  DEFAULT_LOCALE,
  LOCALE_PREFERENCES,
  SUPPORTED_LOCALES,
  type LocalePreference,
  type SupportedLocale,
} from './types';

const VALID_SUPPORTED_LOCALES = new Set<string>(SUPPORTED_LOCALES);
const VALID_LOCALE_PREFERENCES = new Set<string>(LOCALE_PREFERENCES);

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && VALID_SUPPORTED_LOCALES.has(value);
}

export function isLocalePreference(value: unknown): value is LocalePreference {
  return typeof value === 'string' && VALID_LOCALE_PREFERENCES.has(value);
}

export function getBrowserLocales(): readonly string[] {
  if (typeof navigator === 'undefined') {
    return [];
  }
  if (navigator.languages && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return navigator.language ? [navigator.language] : [];
}

export function resolveLocale(
  preference: LocalePreference,
  browserLocales: readonly string[] = getBrowserLocales(),
): SupportedLocale {
  if (preference !== 'auto') {
    return preference;
  }

  for (const tag of browserLocales) {
    try {
      const parsed = new Intl.Locale(tag);
      if (parsed.region) {
        const candidate = `${parsed.language}-${parsed.region}`;
        if (isSupportedLocale(candidate)) {
          return candidate;
        }
      }
      if (parsed.language === 'es') {
        return 'es-MX';
      }
      if (parsed.language === 'en') {
        return 'en-US';
      }
    } catch {
      // Ignore malformed BCP 47 tags and continue checking fallbacks.
    }
  }

  return DEFAULT_LOCALE;
}
