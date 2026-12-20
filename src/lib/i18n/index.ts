import type { AudioEngineInfo } from '$lib/audio';
import { enUS } from './en-US';
import { esMX } from './es-MX';
import type {
  AudioEngineMessages,
  BuiltinAudioEngineId,
  MessageCatalog,
  SupportedLocale,
} from './types';

export const CATALOGS: Readonly<Record<SupportedLocale, MessageCatalog>> = {
  'en-US': enUS,
  'es-MX': esMX,
};

export function getMessages(locale: SupportedLocale): MessageCatalog {
  return CATALOGS[locale];
}

export function getAudioEngineCopy(
  messages: MessageCatalog,
  engine: AudioEngineInfo,
): AudioEngineMessages {
  const engines = messages.audio.engines;
  if (Object.hasOwn(engines, engine.id)) {
    return engines[engine.id as BuiltinAudioEngineId];
  }
  return {
    label: engine.label,
    shortLabel: engine.shortLabel,
    description: engine.description,
  };
}

export { enUS } from './en-US';
export { esMX } from './es-MX';
export {
  formatFrequencyHz,
  formatInteger,
  formatOrdinal,
  selectPlural,
} from './formatters';
export {
  getBrowserLocales,
  isLocalePreference,
  isSupportedLocale,
  resolveLocale,
} from './resolve';
export {
  DEFAULT_LOCALE,
  LOCALE_AUTONYMS,
  LOCALE_FULL_AUTONYMS,
  LOCALE_PREFERENCES,
  SUPPORTED_LOCALES,
  type AudioEngineMessages,
  type BuiltinAudioEngineId,
  type LocalePreference,
  type MessageCatalog,
  type PromptPart,
  type SupportedLocale,
} from './types';
