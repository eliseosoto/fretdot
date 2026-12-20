import type {
  CLEAN_TONE_ID,
  KARPLUS_STRONG_ID,
  MicErrorCode,
} from '$lib/audio';
import type { GuitarStringNumber } from '$lib/music';
import type { AccidentalFilter, DrillMode } from '$lib/practice';

export const SUPPORTED_LOCALES = ['en-US', 'es-MX'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_PREFERENCES = ['auto', ...SUPPORTED_LOCALES] as const;
export type LocalePreference = (typeof LOCALE_PREFERENCES)[number];

export const DEFAULT_LOCALE: SupportedLocale = 'en-US';

export const LOCALE_AUTONYMS: Readonly<Record<SupportedLocale, string>> = {
  'en-US': 'English',
  'es-MX': 'Español (MX)',
};

export const LOCALE_FULL_AUTONYMS: Readonly<Record<SupportedLocale, string>> = {
  'en-US': 'English (US)',
  'es-MX': 'Español (MX)',
};

export type BuiltinAudioEngineId =
  typeof KARPLUS_STRONG_ID | typeof CLEAN_TONE_ID;

export type PromptPart =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'note'; readonly value: string }
  | { readonly kind: 'emphasis'; readonly value: string };

export interface AudioEngineMessages {
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface MessageCatalog {
  readonly meta: {
    readonly description: string;
  };
  readonly topbar: {
    readonly notationGroupLabel: string;
    readonly notationEnglish: string;
    readonly notationSolfege: string;
    readonly settingsLabel: string;
    readonly micStartLabel: string;
    readonly micStopLabel: string;
    readonly micUnavailableInNameMode: string;
  };
  readonly intro: {
    readonly tagline: string;
    readonly statusLabel: string;
    readonly offlineReady: string;
    readonly tuningRange: (minFret: number, maxFret: number) => string;
  };
  readonly modes: {
    readonly groupLabel: string;
    readonly labels: Readonly<Record<DrillMode, string>>;
  };
  readonly audio: {
    readonly groupLabel: string;
    readonly muteSound: string;
    readonly unmuteSound: string;
    readonly muted: string;
    readonly sound: string;
    readonly engines: Readonly<
      Record<BuiltinAudioEngineId, AudioEngineMessages>
    >;
  };
  readonly readout: {
    readonly sectionLabel: string;
    readonly octaveAndFrequency: (octave: number, hz: number) => string;
    readonly positionDetail: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
    readonly replayLabel: string;
    readonly clearLabel: string;
    readonly clear: string;
    readonly emptyTitle: string;
    readonly emptySubtitle: (minFret: number, maxFret: number) => string;
  };
  readonly prompt: {
    readonly sectionLabel: string;
    readonly findFretParts: (
      noteLabel: string,
      stringNumber: GuitarStringNumber,
    ) => readonly PromptPart[];
    readonly nameNoteParts: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => readonly PromptPart[];
    readonly findHint: string;
    readonly nameHint: string;
    readonly feedbackFindCorrect: (noteLabel: string, fret: number) => string;
    readonly feedbackFindWrong: (noteLabel: string) => string;
    readonly feedbackNameCorrect: (noteLabel: string) => string;
    readonly feedbackNameWrong: (noteLabel: string) => string;
    readonly feedbackMicWrong: (noteWithOctave: string) => string;
    readonly scoreLabel: string;
    readonly scoreRatio: (correct: number, completed: number) => string;
    readonly streak: (count: number) => string;
    readonly playTargetLabel: string;
    readonly skip: string;
  };
  readonly picker: {
    readonly groupLabel: string;
  };
  readonly fretboard: {
    readonly sectionLabel: string;
    readonly groupLabel: string;
    readonly cellLabel: (
      stringNumber: GuitarStringNumber,
      fret: number,
    ) => string;
  };
  readonly mic: {
    readonly regionLabel: string;
    readonly starting: string;
    readonly listeningEmpty: string;
    readonly pausedForAudio: string;
    readonly unisonHint: string;
    readonly inTune: string;
    readonly centsFlat: (cents: number) => string;
    readonly centsSharp: (cents: number) => string;
    readonly octaveLabel: (octave: number) => string;
    readonly stop: string;
    readonly retry: string;
    readonly errors: Readonly<Record<MicErrorCode, string>>;
  };
  readonly settings: {
    readonly title: string;
    readonly closeLabel: string;
    readonly language: string;
    readonly languageGroupLabel: string;
    readonly languageAuto: string;
    readonly notation: string;
    readonly notationGroupLabel: string;
    readonly notationEnglish: string;
    readonly notationSolfege: string;
    readonly activeStrings: string;
    readonly activeStringsHint: string;
    readonly activeStringsGroupLabel: string;
    readonly stringButtonLabel: (stringNumber: GuitarStringNumber) => string;
    readonly fretRange: string;
    readonly fretRangePill: (minFret: number, maxFret: number) => string;
    readonly fromFret: string;
    readonly toFret: string;
    readonly fretOption: (fret: number) => string;
    readonly accidentals: string;
    readonly accidentalsGroupLabel: string;
    readonly accidentalLabels: Readonly<Record<AccidentalFilter, string>>;
    readonly noNaturalNotesNotice: string;
    readonly audioEngine: string;
    readonly soundOn: string;
    readonly muted: string;
    readonly chooseAudioEngineLabel: string;
    readonly micSensitivity: string;
    readonly micSensitivityLow: string;
    readonly micSensitivityHigh: string;
    readonly micSensitivityValue: (percent: number) => string;
    readonly buildLabel: string;
    readonly resetDefaults: string;
  };
  readonly updateToast: {
    readonly message: string;
    readonly reload: string;
    readonly dismiss: string;
  };
}
