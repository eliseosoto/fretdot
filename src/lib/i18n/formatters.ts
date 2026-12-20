import type { SupportedLocale } from './types';

const integerFormatters = new Map<SupportedLocale, Intl.NumberFormat>();
const frequencyFormatters = new Map<SupportedLocale, Intl.NumberFormat>();
const percentFormatters = new Map<SupportedLocale, Intl.NumberFormat>();
const secondsFormatters = new Map<SupportedLocale, Intl.NumberFormat>();
const ordinalPluralRules = new Map<SupportedLocale, Intl.PluralRules>();
const cardinalPluralRules = new Map<SupportedLocale, Intl.PluralRules>();

function getIntegerFormatter(locale: SupportedLocale): Intl.NumberFormat {
  let formatter = integerFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    integerFormatters.set(locale, formatter);
  }
  return formatter;
}

function getFrequencyFormatter(locale: SupportedLocale): Intl.NumberFormat {
  let formatter = frequencyFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    frequencyFormatters.set(locale, formatter);
  }
  return formatter;
}

function getPercentFormatter(locale: SupportedLocale): Intl.NumberFormat {
  let formatter = percentFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 0,
    });
    percentFormatters.set(locale, formatter);
  }
  return formatter;
}

function getSecondsFormatter(locale: SupportedLocale): Intl.NumberFormat {
  let formatter = secondsFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    secondsFormatters.set(locale, formatter);
  }
  return formatter;
}

function getOrdinalRules(locale: SupportedLocale): Intl.PluralRules {
  let rules = ordinalPluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale, { type: 'ordinal' });
    ordinalPluralRules.set(locale, rules);
  }
  return rules;
}

function getCardinalRules(locale: SupportedLocale): Intl.PluralRules {
  let rules = cardinalPluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale, { type: 'cardinal' });
    cardinalPluralRules.set(locale, rules);
  }
  return rules;
}

export function formatInteger(value: number, locale: SupportedLocale): string {
  return getIntegerFormatter(locale).format(value);
}

export function formatFrequencyHz(hz: number, locale: SupportedLocale): string {
  return `${getFrequencyFormatter(locale).format(hz)} Hz`;
}

export function formatPercent(ratio: number, locale: SupportedLocale): string {
  return getPercentFormatter(locale).format(ratio);
}

export function formatSeconds(ms: number, locale: SupportedLocale): string {
  return `${getSecondsFormatter(locale).format(ms / 1000)} s`;
}

export function formatOrdinal(
  value: number,
  locale: SupportedLocale,
  suffixes: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> & {
    readonly other: string;
  },
): string {
  const rule = getOrdinalRules(locale).select(value);
  const suffix = suffixes[rule] ?? suffixes.other;
  return `${formatInteger(value, locale)}${suffix}`;
}

export function selectPlural<T>(
  count: number,
  locale: SupportedLocale,
  forms: Readonly<Partial<Record<Intl.LDMLPluralRule, T>>> & {
    readonly other: T;
  },
): T {
  const rule = getCardinalRules(locale).select(count);
  return forms[rule] ?? forms.other;
}
