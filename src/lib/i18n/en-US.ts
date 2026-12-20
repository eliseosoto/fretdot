import { formatFrequencyHz, formatInteger, formatOrdinal } from './formatters';
import type { GuitarStringNumber } from '$lib/music';
import type { MessageCatalog } from './types';

function formatString(stringNumber: GuitarStringNumber): string {
  const ordinal = formatOrdinal(stringNumber, 'en-US', {
    one: 'st',
    two: 'nd',
    few: 'rd',
    other: 'th',
  });
  return `${ordinal} string`;
}

function formatFret(fret: number): string {
  return fret === 0 ? 'Open' : `Fret ${formatInteger(fret, 'en-US')}`;
}

export const enUS = {
  meta: {
    description:
      'Offline-first PWA for learning notes on the guitar fretboard.',
  },
  topbar: {
    notationGroupLabel: 'Notation system',
    notationEnglish: 'EN',
    notationSolfege: 'Solfège',
    settingsLabel: 'Settings',
    micStartLabel: 'Enable guitar microphone',
    micStopLabel: 'Stop guitar microphone',
    micUnavailableInNameMode:
      'Microphone is available in Explore and Find modes',
  },
  intro: {
    tagline: 'Learn every note on the guitar fretboard',
    statusLabel: 'App status',
    offlineReady: 'Offline-ready PWA',
    tuningRange: (minFret, maxFret) =>
      `Standard tuning · ${formatInteger(minFret, 'en-US')}–${formatInteger(maxFret, 'en-US')}`,
  },
  modes: {
    groupLabel: 'Practice mode',
    labels: {
      explore: 'Explore',
      'find-fret': 'Find',
      'name-note': 'Name',
    },
  },
  audio: {
    groupLabel: 'Audio engine',
    muteSound: 'Mute sound',
    unmuteSound: 'Unmute sound',
    muted: 'Muted',
    sound: 'Sound',
    engines: {
      'karplus-strong': {
        label: 'Karplus-Strong Pluck',
        shortLabel: 'Pluck',
        description: 'Physical-modeling plucked guitar string (0 KB assets)',
      },
      'clean-tone': {
        label: 'Clean Reference Tone',
        shortLabel: 'Tone',
        description: 'Warm dual-harmonic synthesizer reference tone',
      },
    },
  },
  readout: {
    sectionLabel: 'Selected note',
    octaveAndFrequency: (octave, hz) =>
      `Octave ${formatInteger(octave, 'en-US')} · ${formatFrequencyHz(hz, 'en-US')}`,
    positionDetail: (stringNumber, fret) =>
      `${formatString(stringNumber)} · ${formatFret(fret)}`,
    replayLabel: 'Replay note',
    clearLabel: 'Clear selected note',
    clear: 'Clear',
    emptyTitle: 'Tap any open string or fret',
    emptySubtitle: (minFret, maxFret) =>
      `Standard tuning · Frets ${formatInteger(minFret, 'en-US')}–${formatInteger(maxFret, 'en-US')}`,
  },
  prompt: {
    sectionLabel: 'Practice prompt',
    findFretParts: (noteLabel, stringNumber) => [
      { kind: 'text', value: 'Find' },
      { kind: 'note', value: noteLabel },
      { kind: 'text', value: 'on the' },
      { kind: 'emphasis', value: formatString(stringNumber) },
    ],
    nameNoteParts: (stringNumber, fret) => [
      { kind: 'text', value: 'Name note:' },
      {
        kind: 'emphasis',
        value: `${formatString(stringNumber)} · ${formatFret(fret)}`,
      },
    ],
    findHint: 'Tap the fret or open string below',
    nameHint: 'Pick the matching note name',
    feedbackFindCorrect: (noteLabel, fret) =>
      `Correct! ${noteLabel} · ${formatFret(fret)}`,
    feedbackFindWrong: (noteLabel) => `That's ${noteLabel} — try again`,
    feedbackNameCorrect: (noteLabel) => `Correct! ${noteLabel}`,
    feedbackNameWrong: (noteLabel) => `Not ${noteLabel} — try again`,
    feedbackMicWrong: (noteWithOctave) => `Heard ${noteWithOctave} — try again`,
    scoreLabel: 'Session score',
    scoreRatio: (correct, completed) =>
      `${formatInteger(correct, 'en-US')}/${formatInteger(completed, 'en-US')}`,
    streak: (count) => `×${formatInteger(count, 'en-US')}`,
    playTargetLabel: 'Play target note',
    skip: 'Skip',
  },
  picker: {
    groupLabel: 'Choose note name',
  },
  fretboard: {
    sectionLabel: 'Interactive fretboard',
    groupLabel: 'Guitar fretboard',
    cellLabel: (stringNumber, fret) =>
      fret === 0
        ? `String ${formatInteger(stringNumber, 'en-US')}, open`
        : `String ${formatInteger(stringNumber, 'en-US')}, fret ${formatInteger(fret, 'en-US')}`,
  },
  mic: {
    regionLabel: 'Guitar microphone',
    starting: 'Starting microphone…',
    listeningEmpty: 'Play a note on your guitar',
    pausedForAudio: 'Listening paused during playback',
    unisonHint:
      'Listens for exact pitch — play on the asked string (unisons share frequency).',
    inTune: 'In tune',
    centsFlat: (cents) => `-${formatInteger(Math.abs(cents), 'en-US')}¢`,
    centsSharp: (cents) => `+${formatInteger(Math.abs(cents), 'en-US')}¢`,
    octaveLabel: (octave) => `Octave ${formatInteger(octave, 'en-US')}`,
    stop: 'Stop',
    retry: 'Retry',
    errors: {
      unsupported: 'Microphone input is not supported in this browser.',
      'permission-denied':
        'Microphone access was denied. Allow mic permission in browser settings to play with a real guitar.',
      'no-device': 'No microphone was found on this device.',
      'in-use': 'Microphone is busy or unavailable in another app.',
      failed: 'Could not start the microphone. Try again.',
    },
  },
  settings: {
    title: 'Settings',
    closeLabel: 'Close settings',
    language: 'Language',
    languageGroupLabel: 'Interface language',
    languageAuto: 'Auto',
    notation: 'Notation',
    notationGroupLabel: 'Notation system',
    notationEnglish: 'EN (C, D, E)',
    notationSolfege: 'Solfège (Do, Re, Mi)',
    activeStrings: 'Active strings',
    activeStringsHint: `Drills only · min ${formatInteger(1, 'en-US')}`,
    activeStringsGroupLabel: 'Active drill strings',
    stringButtonLabel: (stringNumber) =>
      `String ${formatInteger(stringNumber, 'en-US')}`,
    fretRange: 'Fret range',
    fretRangePill: (minFret, maxFret) =>
      `${formatInteger(minFret, 'en-US')}–${formatInteger(maxFret, 'en-US')}`,
    fromFret: 'From fret',
    toFret: 'To fret',
    fretOption: (fret) =>
      fret === 0
        ? `${formatInteger(0, 'en-US')} (Open)`
        : `Fret ${formatInteger(fret, 'en-US')}`,
    accidentals: 'Accidentals',
    accidentalsGroupLabel: 'Accidentals filter',
    accidentalLabels: {
      all: 'All',
      natural: 'Natural',
      sharp: 'Sharp #',
      flat: 'Flat ♭',
    },
    noNaturalNotesNotice: 'No natural notes in that range — showing All.',
    audioEngine: 'Audio engine',
    soundOn: 'Sound on',
    muted: 'Muted',
    chooseAudioEngineLabel: 'Choose audio engine',
    micSensitivity: 'Mic sensitivity',
    micSensitivityLow: 'Low',
    micSensitivityHigh: 'High',
    micSensitivityValue: (percent) => `${formatInteger(percent, 'en-US')}%`,
    buildLabel: 'Build',
    resetDefaults: 'Reset defaults',
  },
  updateToast: {
    message: 'New version available',
    reload: 'Reload',
    dismiss: 'Dismiss',
  },
} as const satisfies MessageCatalog;
