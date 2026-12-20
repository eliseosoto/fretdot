import {
  getMessages,
  resolveLocale,
  type LocalePreference,
  type MessageCatalog,
  type SupportedLocale,
} from '$lib/i18n';

let preference = $state<LocalePreference>('auto');
let browserLocaleVersion = $state(0);
let listenerInitialized = false;

const locale = $derived.by<SupportedLocale>(() => {
  void browserLocaleVersion;
  return resolveLocale(preference);
});

const messages = $derived<MessageCatalog>(getMessages(locale));

function syncDocumentLocale(resolved: SupportedLocale): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.lang = resolved;
  const metaDescription = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]',
  );
  metaDescription?.setAttribute(
    'content',
    getMessages(resolved).meta.description,
  );
}

export const i18n = {
  get preference(): LocalePreference {
    return preference;
  },
  get locale(): SupportedLocale {
    return locale;
  },
  get messages(): MessageCatalog {
    return messages;
  },
};

export function initI18n(): void {
  if (typeof window !== 'undefined' && !listenerInitialized) {
    listenerInitialized = true;
    window.addEventListener('languagechange', () => {
      browserLocaleVersion += 1;
      syncDocumentLocale(resolveLocale(preference));
    });
  }
  syncDocumentLocale(resolveLocale(preference));
}

export function setLocalePreference(next: LocalePreference): void {
  preference = next;
  syncDocumentLocale(resolveLocale(next));
}

export function resetI18n(): void {
  preference = 'auto';
  syncDocumentLocale(resolveLocale('auto'));
}
