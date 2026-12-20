import {
  formatFrequencyHz,
  formatInteger,
  formatPercent,
  formatSeconds,
  selectPlural,
} from './formatters';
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
  nav: {
    groupLabel: 'Vista principal',
    learn: 'Aprender',
    freePlay: 'Práctica libre',
    dueBadgeLabel: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 nota por repasar',
        other: `${formatInteger(count, 'es-MX')} notas por repasar`,
      }),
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
    focusChapter: (title) => `Enfoque: ${title}`,
    focusWeakSpots: (count) =>
      selectPlural(count, 'es-MX', {
        one: 'Enfoque: 1 punto débil',
        other: `Enfoque: ${formatInteger(count, 'es-MX')} puntos débiles`,
      }),
    clearFocusLabel: 'Quitar filtro de enfoque',
    clearFocus: 'Quitar',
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
    heatmapCellLabel: (stringNumber, fret, tierLabel, isDue) => {
      const base =
        fret === 0
          ? `Cuerda ${formatInteger(stringNumber, 'es-MX')}, al aire`
          : `Cuerda ${formatInteger(stringNumber, 'es-MX')}, traste ${formatInteger(fret, 'es-MX')}`;
      return isDue
        ? `${base}, ${tierLabel}, por repasar`
        : `${base}, ${tierLabel}`;
    },
  },
  learn: {
    subnavLabel: 'Vista de aprendizaje',
    tabPath: 'Camino',
    tabHeatmap: 'Mapa',
    summaryTitle: 'Dominio del diapasón',
    practicedRatio: (practiced, total) =>
      `${formatInteger(practiced, 'es-MX')}/${formatInteger(total, 'es-MX')} trastes`,
    masteredLabel: 'Dominados',
    dueLabel: 'Repasar',
    accuracyLabel: 'Precisión',
    speedLabel: 'Velocidad',
    noDataDash: '—',
    percent: (ratio) => formatPercent(ratio, 'es-MX'),
    seconds: (ms) => formatSeconds(ms, 'es-MX'),
    integer: (value) => formatInteger(value, 'es-MX'),
    drillWeakSpots: 'Practicar puntos débiles',
    drillWeakSpotsCount: (count) =>
      `Practicar puntos débiles (${formatInteger(count, 'es-MX')})`,
    noWeakSpotsHint:
      'Practica algunas notas en Práctica libre para detectar puntos débiles.',
    chaptersTitle: 'Ruta del diapasón',
    chapterOrder: (order) => String(order).padStart(2, '0'),
    chapterStatusLabels: {
      locked: 'Bloqueado',
      available: 'Activo',
      familiar: 'Familiar',
      fluent: 'Fluido',
      mastered: 'Dominado',
    },
    chapterProgressRatio: (familiar, total) =>
      `${formatInteger(familiar, 'es-MX')}/${formatInteger(total, 'es-MX')}`,
    inspectOnMap: 'Mapa',
    showingOnMap: 'En mapa',
    practiceChapter: 'Practicar',
    lockedHint: 'Completa el capítulo anterior para desbloquear',
    heatmapModeGroupLabel: 'Filtro de habilidad del mapa',
    heatmapModeLabels: {
      combined: 'Combinado',
      'find-fret': 'Buscar',
      'name-note': 'Nombrar',
    },
    clearChapterFilterLabel: 'Mostrar todos los trastes en el mapa',
    legendLabel: 'Leyenda de dominio',
    tierLabels: {
      unseen: 'Sin ver',
      learning: 'Aprendiendo',
      familiar: 'Familiar',
      fluent: 'Fluido',
      mastered: 'Dominado',
    },
    dueBadge: 'Repasar',
    inspectorSectionLabel: 'Detalles de dominio del traste',
    inspectorEmptyTitle: 'Toca cualquier traste en el mapa',
    inspectorEmptySubtitle: 'Revisa nivel, precisión y velocidad',
    inspectorFindLabel: 'Buscar',
    inspectorNameLabel: 'Nombrar',
    inspectorReps: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 repaso',
        other: `${formatInteger(count, 'es-MX')} repasos`,
      }),
    chapters: {
      'open-landmarks': {
        title: 'Al aire y referencias',
        subtitle: 'Anclas naturales en los trastes 0, 5, 7 y 12',
      },
      'string-6-naturals': {
        title: 'Cuerda 6 (E grave)',
        subtitle: 'Notas naturales y medios tonos E–F / B–C',
      },
      'string-5-naturals': {
        title: 'Cuerda 5 (A)',
        subtitle: 'Raíces de cejilla en los trastes 0–12',
      },
      'string-4-octaves': {
        title: 'Cuerda 4 (D) con octavas',
        subtitle: '+2 cuerdas, +2 trastes desde la cuerda 6',
      },
      'string-3-octaves': {
        title: 'Cuerda 3 (G) con octavas',
        subtitle: '+2 cuerdas, +2 trastes desde la cuerda 5',
      },
      'strings-2-1-naturals': {
        title: 'Cuerdas 2 y 1 (B y E)',
        subtitle: 'Salto de afinación G–B y espejo de la cuerda 6',
      },
      'full-neck-naturals': {
        title: 'Naturales en todo el diapasón',
        subtitle: 'Una nota en las 6 cuerdas',
      },
      'bass-accidentals': {
        title: 'Sostenidos y bemoles (6–4)',
        subtitle: 'Alteraciones enarmónicas en cuerdas graves',
      },
      'full-chromatic': {
        title: 'Dominio cromático completo',
        subtitle: 'Las 12 notas en los trastes 0–12',
      },
    },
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
    progressTitle: 'Progreso de aprendizaje',
    progressSummary: (practiced, total) =>
      `${formatInteger(practiced, 'es-MX')} de ${formatInteger(total, 'es-MX')} trastes guardados localmente`,
    progressEmpty: 'Aún no hay historial de práctica.',
    resetProgress: 'Borrar progreso',
    resetProgressConfirmPrompt:
      '¿Borrar todo el historial de dominio y avance de capítulos?',
    resetProgressConfirm: 'Borrar todo',
    resetProgressCancel: 'Cancelar',
    buildLabel: 'Versión',
    resetDefaults: 'Restablecer',
  },
  updateToast: {
    message: 'Nueva versión disponible',
    reload: 'Recargar',
    dismiss: 'Descartar',
  },
} as const satisfies MessageCatalog;
