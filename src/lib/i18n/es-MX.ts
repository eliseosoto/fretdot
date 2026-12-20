import { formatFrequencyHz, formatInteger } from './formatters';
import type { GuitarStringNumber } from '$lib/music';
import type { MessageCatalog } from './types';

function formatString(stringNumber: GuitarStringNumber): string {
  return `Cuerda ${formatInteger(stringNumber, 'es-MX')}`;
}

function formatFret(fret: number): string {
  return fret === 0 ? 'Al aire' : `Traste ${formatInteger(fret, 'es-MX')}`;
}

export const esMX = {
  meta: {
    description:
      'PWA sin conexión para aprender las notas en el diapasón de la guitarra.',
  },
  topbar: {
    notationGroupLabel: 'Sistema de notación',
    notationEnglish: 'C, D, E',
    notationSolfege: 'Solfeo',
    settingsLabel: 'Ajustes',
  },
  intro: {
    tagline: 'Aprende cada nota del diapasón de tu guitarra',
    statusLabel: 'Estado de la aplicación',
    offlineReady: 'PWA lista sin conexión',
    tuningRange: (minFret, maxFret) =>
      `Afinación estándar · ${formatInteger(minFret, 'es-MX')}–${formatInteger(maxFret, 'es-MX')}`,
  },
  modes: {
    groupLabel: 'Modo de práctica',
    labels: {
      explore: 'Explorar',
      'find-fret': 'Buscar',
      'name-note': 'Nombrar',
    },
  },
  audio: {
    groupLabel: 'Motor de audio',
    muteSound: 'Silenciar sonido',
    unmuteSound: 'Activar sonido',
    muted: 'Silencio',
    sound: 'Sonido',
    engines: {
      'karplus-strong': {
        label: 'Cuerda pulsada (Karplus-Strong)',
        shortLabel: 'Cuerda',
        description: 'Modelado físico de cuerda pulsada (0 KB en recursos)',
      },
      'clean-tone': {
        label: 'Tono de referencia limpio',
        shortLabel: 'Tono',
        description: 'Tono de referencia sintetizado de doble armónico',
      },
    },
  },
  readout: {
    sectionLabel: 'Nota seleccionada',
    octaveAndFrequency: (octave, hz) =>
      `Octava ${formatInteger(octave, 'es-MX')} · ${formatFrequencyHz(hz, 'es-MX')}`,
    positionDetail: (stringNumber, fret) =>
      `${formatString(stringNumber)} · ${formatFret(fret)}`,
    replayLabel: 'Repetir nota',
    clearLabel: 'Limpiar nota seleccionada',
    clear: 'Limpiar',
    emptyTitle: 'Toca cualquier cuerda al aire o traste',
    emptySubtitle: (minFret, maxFret) =>
      `Afinación estándar · Trastes ${formatInteger(minFret, 'es-MX')}–${formatInteger(maxFret, 'es-MX')}`,
  },
  prompt: {
    sectionLabel: 'Ejercicio de práctica',
    findFretParts: (noteLabel, stringNumber) => [
      { kind: 'text', value: 'Encuentra' },
      { kind: 'note', value: noteLabel },
      { kind: 'text', value: 'en la' },
      { kind: 'emphasis', value: formatString(stringNumber) },
    ],
    nameNoteParts: (stringNumber, fret) => [
      { kind: 'text', value: 'Nombra la nota:' },
      {
        kind: 'emphasis',
        value: `${formatString(stringNumber)} · ${formatFret(fret)}`,
      },
    ],
    findHint: 'Toca el traste o la cuerda al aire',
    nameHint: 'Elige el nombre de la nota',
    feedbackFindCorrect: (noteLabel, fret) =>
      `¡Correcto! ${noteLabel} · ${formatFret(fret)}`,
    feedbackFindWrong: (noteLabel) => `Es ${noteLabel} — intenta de nuevo`,
    feedbackNameCorrect: (noteLabel) => `¡Correcto! ${noteLabel}`,
    feedbackNameWrong: (noteLabel) => `No es ${noteLabel} — intenta de nuevo`,
    scoreLabel: 'Puntaje de la sesión',
    scoreRatio: (correct, completed) =>
      `${formatInteger(correct, 'es-MX')}/${formatInteger(completed, 'es-MX')}`,
    streak: (count) => `×${formatInteger(count, 'es-MX')}`,
    playTargetLabel: 'Escuchar nota objetivo',
    skip: 'Saltar',
  },
  picker: {
    groupLabel: 'Elige el nombre de la nota',
  },
  fretboard: {
    sectionLabel: 'Diapasón interactivo',
    groupLabel: 'Diapasón de guitarra',
    cellLabel: (stringNumber, fret) =>
      fret === 0
        ? `Cuerda ${formatInteger(stringNumber, 'es-MX')}, al aire`
        : `Cuerda ${formatInteger(stringNumber, 'es-MX')}, traste ${formatInteger(fret, 'es-MX')}`,
  },
  settings: {
    title: 'Ajustes',
    closeLabel: 'Cerrar ajustes',
    language: 'Idioma',
    languageGroupLabel: 'Idioma de la interfaz',
    languageAuto: 'Auto',
    notation: 'Notación',
    notationGroupLabel: 'Sistema de notación',
    notationEnglish: 'Letras (C, D, E)',
    notationSolfege: 'Solfeo (Do, Re, Mi)',
    activeStrings: 'Cuerdas activas',
    activeStringsHint: `Solo práctica · mín. ${formatInteger(1, 'es-MX')}`,
    activeStringsGroupLabel: 'Cuerdas activas para práctica',
    stringButtonLabel: (stringNumber) =>
      `Cuerda ${formatInteger(stringNumber, 'es-MX')}`,
    fretRange: 'Rango de trastes',
    fretRangePill: (minFret, maxFret) =>
      `${formatInteger(minFret, 'es-MX')}–${formatInteger(maxFret, 'es-MX')}`,
    fromFret: 'Desde el traste',
    toFret: 'Hasta el traste',
    fretOption: (fret) =>
      fret === 0
        ? `${formatInteger(0, 'es-MX')} (Al aire)`
        : `Traste ${formatInteger(fret, 'es-MX')}`,
    accidentals: 'Alteraciones',
    accidentalsGroupLabel: 'Filtro de alteraciones',
    accidentalLabels: {
      all: 'Todas',
      natural: 'Natural',
      sharp: 'Sost. #',
      flat: 'Bemol ♭',
    },
    noNaturalNotesNotice:
      'No hay notas naturales en ese rango — mostrando Todas.',
    audioEngine: 'Motor de audio',
    soundOn: 'Con sonido',
    muted: 'Silenciado',
    chooseAudioEngineLabel: 'Elegir motor de audio',
    buildLabel: 'Versión',
    resetDefaults: 'Restablecer',
  },
  updateToast: {
    message: 'Nueva versión disponible',
    reload: 'Recargar',
    dismiss: 'Descartar',
  },
} as const satisfies MessageCatalog;
