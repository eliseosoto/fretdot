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
    feedbackFindWrongWithHint: (noteLabel, hint) => `Es ${noteLabel} · ${hint}`,
    feedbackFindRevealed: (noteLabel, fret, anchorHint) =>
      anchorHint
        ? `${noteLabel} · ${formatFret(fret)} · ${anchorHint}`
        : `${noteLabel} · ${formatFret(fret)}`,
    feedbackNameCorrect: (noteLabel) => `¡Correcto! ${noteLabel}`,
    feedbackNameWrong: (noteLabel) => `No es ${noteLabel} — intenta de nuevo`,
    feedbackNameWrongWithHint: (noteLabel, hint) =>
      `No es ${noteLabel} · ${hint}`,
    feedbackNameRevealed: (noteLabel, anchorHint) =>
      anchorHint ? `${noteLabel} · ${anchorHint}` : noteLabel,
    speedSeconds: (ms) => formatSeconds(ms, 'es-MX'),
    speedInstant: 'Al instante',
    errorHalfStepHint: (lowerNote, upperNote) =>
      `${lowerNote}–${upperNote} es medio tono (1 traste)`,
    errorOctaveBridgeHint: (stringNumber, fret) =>
      `octava (+2 trastes) desde la ${formatString(stringNumber)} · ${formatFret(fret)}`,
    errorGbShiftHint: (lowerStringNote, upperStringNote, stringNumber, fret) =>
      `salto ${lowerStringNote}–${upperStringNote} (+3 trastes) desde la ${formatString(stringNumber)} · ${formatFret(fret)}`,
    showAnchor: 'Ver ancla',
    anchorNudgeFret: (noteLabel, fret) =>
      fret === 0
        ? `Cuerda al aire (${noteLabel})`
        : `${formatFret(fret)} (${noteLabel})`,
    anchorNudgeOctave: (stringNumber, fret) =>
      `Octava de la ${formatString(stringNumber)} · ${formatFret(fret)}`,
    feedbackAnchorHint: (anchorLabel) => `Ancla: ${anchorLabel}`,
    anchorFretHint: (noteLabel, fret) =>
      fret === 0
        ? `cerca de la cuerda al aire (${noteLabel})`
        : `cerca del traste ${formatInteger(fret, 'es-MX')} (${noteLabel})`,
    anchorOctaveHint: (stringNumber, fret) =>
      `octava de la ${formatString(stringNumber)} · ${formatFret(fret)}`,
    scoreLabel: 'Puntaje de la sesión',
    scoreRatio: (correct, completed) =>
      `${formatInteger(correct, 'es-MX')}/${formatInteger(completed, 'es-MX')}`,
    streak: (count) => `×${formatInteger(count, 'es-MX')}`,
    playTargetLabel: 'Escuchar nota objetivo',
    reveal: 'Mostrar',
    revealLabel: 'Mostrar respuesta',
    next: 'Siguiente',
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
    heatmapCellLabel: (stringNumber, fret, tierLabel, isDue) => {
      const base =
        fret === 0
          ? `Cuerda ${formatInteger(stringNumber, 'es-MX')}, al aire`
          : `Cuerda ${formatInteger(stringNumber, 'es-MX')}, traste ${formatInteger(fret, 'es-MX')}`;
      return isDue
        ? `${base}, ${tierLabel}, por repasar`
        : `${base}, ${tierLabel}`;
    },
    speedCellLabel: (stringNumber, fret, speedLabel, secondsLabel, isDue) => {
      const base =
        fret === 0
          ? `Cuerda ${formatInteger(stringNumber, 'es-MX')}, al aire`
          : `Cuerda ${formatInteger(stringNumber, 'es-MX')}, traste ${formatInteger(fret, 'es-MX')}`;
      const withSpeed = secondsLabel
        ? `${base}, ${speedLabel}, ${secondsLabel}`
        : `${base}, ${speedLabel}`;
      return isDue ? `${withSpeed}, por repasar` : withSpeed;
    },
    markerRoles: {
      wrong: 'Incorrecto',
      target: 'Objetivo',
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
    tuneUpTitle: 'Calentamiento de hoy',
    tuneUpDurationBadge: '~3 min',
    tuneUpStart: 'Iniciar calentamiento',
    tuneUpSessionTitle: 'Calentamiento de hoy',
    tuneUpSummaryTitle: 'Calentamiento completado',
    tuneUpAgain: 'Otro calentamiento',
    tuneUpDuePart: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 por repasar',
        other: `${formatInteger(count, 'es-MX')} por repasar`,
      }),
    tuneUpSweepPart: (count) =>
      selectPlural(count, 'es-MX', {
        one: 'barrido de 1 cuerda',
        other: `barrido de ${formatInteger(count, 'es-MX')} cuerdas`,
      }),
    tuneUpChapterPart: (count, title) =>
      `${formatInteger(count, 'es-MX')} de ${title}`,
    tuneUpMaintenancePart: (count) =>
      `${formatInteger(count, 'es-MX')} de repaso general`,
    tuneUpPromptsCount: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 pregunta',
        other: `${formatInteger(count, 'es-MX')} preguntas`,
      }),
    rhythmTitle: 'Ritmo de práctica',
    rhythmWeekSummary: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 día en los últimos 7',
        other: `${formatInteger(count, 'es-MX')} días en los últimos 7`,
      }),
    rhythmMonthSummary: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 día de 28',
        other: `${formatInteger(count, 'es-MX')} días de 28`,
      }),
    rhythmGridLabel: (practicedToday) =>
      practicedToday
        ? 'Calendario de 4 semanas: practicaste hoy'
        : 'Calendario de 4 semanas: aún sin práctica hoy',
    milestonesTitle: 'Hitos de dominio',
    milestoneEarnedLabel: 'Logrado',
    milestonesEarnedRatio: (earned, total) =>
      `${formatInteger(earned, 'es-MX')}/${formatInteger(total, 'es-MX')}`,
    milestones: {
      'open-anchors': {
        title: 'Anclas al aire',
        subtitle: 'Al aire, traste 12 y trastes 5 y 7 (Familiar)',
      },
      'bass-sub-1500': {
        title: 'Cuerdas graves ágiles',
        subtitle: 'Naturales de cuerdas 6–4 en Familiar (< 1.5 s)',
      },
      'b-string-fluent': {
        title: 'Fluidez en cuerda 2',
        subtitle: 'Notas naturales de la cuerda 2 en Fluido',
      },
      'enharmonic-bilingual': {
        title: 'Sostenidos y bemoles',
        subtitle: 'Alteraciones de cuerdas 6–4 en Familiar (# y ♭)',
      },
      'full-neck-naturals': {
        title: 'Mapa de naturales',
        subtitle: 'Todas las naturales (trastes 0–12) en Fluido',
      },
      'full-neck-sub-2s': {
        title: 'Diapasón < 2 s',
        subtitle: 'Los 78 trastes en Familiar (< 2.0 s)',
      },
    },
    drillWeakSpots: 'Practicar puntos débiles',
    drillWeakSpotsCount: (count) =>
      `Practicar puntos débiles (${formatInteger(count, 'es-MX')})`,
    noWeakSpotsHint:
      'Practica algunas notas en Práctica libre para detectar puntos débiles.',
    chaptersTitle: 'Ruta del diapasón',
    sessionFocusGroupLabel: 'Enfoque de la sesión',
    sessionFocusLabels: {
      both: 'Ambos',
      'find-fret': 'Buscar',
      'name-note': 'Nombrar',
    },
    sessionOrderGroupLabel: 'Orden de la sesión',
    sessionOrderLabels: {
      auto: 'Auto',
      blocked: 'Bloques',
      interleaved: 'Mixto',
    },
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
    openLesson: 'Lección',
    testOut: 'Evaluar',
    practiceChapter: 'Practicar',
    lockedHint: 'Aprueba la evaluación (80%) o completa el capítulo anterior',
    chapterStartedCount: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 iniciado',
        other: `${formatInteger(count, 'es-MX')} iniciados`,
      }),
    chapterLearningCount: (count) =>
      `${formatInteger(count, 'es-MX')} aprendiendo`,
    chapterUnlockRemaining: (remaining) =>
      selectPlural(remaining, 'es-MX', {
        one: '1 más en Familiar desbloquea el siguiente',
        other: `${formatInteger(remaining, 'es-MX')} más en Familiar desbloquean el siguiente`,
      }),
    heatmapModeGroupLabel: 'Filtro de habilidad del mapa',
    heatmapModeLabels: {
      combined: 'Combinado',
      'find-fret': 'Buscar',
      'name-note': 'Nombrar',
      speed: 'Velocidad',
    },
    clearChapterFilterLabel: 'Mostrar todos los trastes en el mapa',
    inspectorScopeCleared: 'Mostrando todos los trastes en el mapa',
    legendLabel: 'Leyenda de dominio',
    tierLabels: {
      unseen: 'Sin ver',
      learning: 'Aprendiendo',
      familiar: 'Familiar',
      fluent: 'Fluido',
      mastered: 'Dominado',
    },
    speedLegendLabel: 'Leyenda de velocidad de respuesta',
    speedBandLabels: {
      none: 'Sin tiempo aún',
      crisp: 'Ágil',
      steady: 'Constante',
      hesitant: 'Con pausa',
      slow: 'Lento',
    },
    speedBandShortLabels: {
      none: 'Sin datos',
      crisp: '< 1.3 s',
      steady: '1.3–2.0 s',
      hesitant: '2.0–2.5 s',
      slow: '> 2.5 s',
    },
    dueBadge: 'Repasar',
    inspectorSectionLabel: 'Detalles de dominio del traste',
    inspectorEmptyTitle: 'Toca cualquier traste en el mapa',
    inspectorEmptySubtitle: 'Revisa nivel, precisión y velocidad',
    inspectorFindLabel: 'Buscar',
    inspectorNameLabel: 'Nombrar',
    inspectorNeedsDirection: (modeLabel) => `Reforzar ${modeLabel}`,
    inspectorReps: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 repaso',
        other: `${formatInteger(count, 'es-MX')} repasos`,
      }),
    lessonSectionLabel: 'Microlección del capítulo',
    lessonHighlightLegendLabel: 'Tipos de referencia',
    lessonRoles: {
      anchor: 'Ancla',
      octave: 'Octava',
      target: 'Objetivo',
    },
    lessonInteractiveHint: 'Toca cualquier traste del diapasón para escucharlo',
    startSession: 'Empezar práctica',
    backToPath: 'Volver',
    sessionSectionLabel: 'Sesión guiada',
    sessionExit: 'Salir',
    sessionExitLabel: 'Salir de la sesión guiada',
    weakSpotsSessionTitle: 'Práctica de puntos débiles',
    testOutSessionTitle: (chapterTitle) => `Evaluación: ${chapterTitle}`,
    testOutThresholdHint: '80% de precisión para desbloquear',
    blockLabel: (current, total, modeLabel) =>
      `Bloque ${formatInteger(current, 'es-MX')}/${formatInteger(total, 'es-MX')} · ${modeLabel}`,
    interleavedLabel: (modeLabel) => `Mixto · ${modeLabel}`,
    promptProgress: (completed, total) =>
      `${formatInteger(completed, 'es-MX')}/${formatInteger(total, 'es-MX')}`,
    promptProgressLabel: (completed, total) =>
      selectPlural(total, 'es-MX', {
        one: `${formatInteger(completed, 'es-MX')} de 1 pregunta completada`,
        other: `${formatInteger(completed, 'es-MX')} de ${formatInteger(total, 'es-MX')} preguntas completadas`,
      }),
    sweepPatternGroupLabel: 'Patrón de barrido',
    sweepPatternLabels: {
      'one-note': 'Una nota',
      'circle-of-fourths': '4tas',
      'anti-pattern': 'Sin patrón',
    },
    sweepDirectionGroupLabel: 'Dirección de cuerdas',
    sweepDirectionLabels: {
      ascending: '6→1',
      descending: '1→6',
      shuffled: 'Aleatorio',
    },
    sweepLabel: (noteLabel, directionLabel) =>
      directionLabel
        ? `Encuentra ${noteLabel} en las 6 cuerdas (${directionLabel})`
        : `Encuentra ${noteLabel} en las 6 cuerdas`,
    sweepFourthsLabel: (noteLabel, directionLabel) =>
      `4tas · Encuentra ${noteLabel} (${directionLabel})`,
    sweepAntiPatternLabel: (directionLabel) =>
      `Barrido sin patrón (${directionLabel})`,
    sweepProgressLabel: (done, total) =>
      selectPlural(total, 'es-MX', {
        one: `${formatInteger(done, 'es-MX')} de 1 cuerda lista`,
        other: `${formatInteger(done, 'es-MX')} de ${formatInteger(total, 'es-MX')} cuerdas listas`,
      }),
    blockTransitionTitle: (completedBlock) =>
      `Bloque ${formatInteger(completedBlock, 'es-MX')} completado`,
    blockTransitionNext: (modeLabel) => `Siguiente: ${modeLabel}`,
    blockTransitionCount: (count) =>
      selectPlural(count, 'es-MX', {
        one: '1 pregunta restante',
        other: `${formatInteger(count, 'es-MX')} preguntas restantes`,
      }),
    blockTransitionContinue: 'Continuar',
    summarySectionLabel: 'Resumen de la sesión',
    summaryCompleteTitle: 'Sesión completada',
    summaryWeakSpotsTitle: 'Práctica de puntos débiles completada',
    summaryTestOutPassedTitle: '¡Capítulo desbloqueado!',
    summaryTestOutFailedTitle: 'Aún sin desbloquear',
    summaryTestOutPassedBadge: 'Aprobado',
    summaryTestOutFailedBadge: 'Requiere 80%',
    summaryScoreLabel: 'Puntaje',
    summarySpeedFaster: (ms) => `${formatSeconds(ms, 'es-MX')} más rápido`,
    summarySpeedSlower: (ms) => `${formatSeconds(ms, 'es-MX')} más lento`,
    summaryNeckDiffHint:
      'Toca un traste que subió de nivel para resaltarlo en el diapasón',
    summaryLevelUpRowLabel: (
      noteLabel,
      positionLabel,
      modeLabel,
      fromTierLabel,
      toTierLabel,
    ) =>
      `${noteLabel}, ${positionLabel}, ${modeLabel}, ${fromTierLabel} a ${toTierLabel}`,
    summaryLeveledUpMarkerRole: 'Subió de nivel',
    summaryMilestonesTitle: 'Hitos logrados',
    summaryUnlockedTitle: 'Capítulos desbloqueados',
    summaryLevelUpsTitle: 'Avance de dominio',
    summaryWeakestTitle: 'Para repasar',
    summaryNextChapter: (title) => `Siguiente: ${title}`,
    summaryPracticeAgain: 'Practicar de nuevo',
    summaryRetryTestOut: 'Reintentar evaluación',
    summaryBackToLearn: 'Regresar a Aprender',
    summaryChapterProgressTitle: 'Progreso del capítulo',
    summaryChapterFamiliarDelta: (before, after, total) =>
      `${formatInteger(before, 'es-MX')} → ${formatInteger(after, 'es-MX')}/${formatInteger(total, 'es-MX')} en Familiar`,
    summaryChapterFamiliarRatio: (familiar, total) =>
      `${formatInteger(familiar, 'es-MX')}/${formatInteger(total, 'es-MX')} en Familiar`,
    summaryChapterUnlockGoal: (remaining, nextChapterTitle) =>
      selectPlural(remaining, 'es-MX', {
        one: `1 traste familiar más desbloquea ${nextChapterTitle}`,
        other: `${formatInteger(remaining, 'es-MX')} trastes familiares más desbloquean ${nextChapterTitle}`,
      }),
    summaryChapterGoalReached: 'Meta de desbloqueo alcanzada',
    chapters: {
      'open-octaves': {
        title: 'Al aire y traste 12',
        subtitle: 'E–A–D–G–B–E al aire y sus octavas',
        takeaway:
          'Fija primero las 6 cuerdas al aire. Cada nota en el traste 12 repite su cuerda al aire exactamente una octava arriba.',
      },
      'fret-landmarks': {
        title: 'Referencias en trastes 5 y 7',
        subtitle: 'Anclas naturales en la zona media del diapasón',
        takeaway:
          'Suma las anclas de los trastes 5 y 7 en todas las cuerdas (sin F# en la cuerda 2, traste 7) para ubicar cada nota cerca de una referencia.',
      },
      'string-6-naturals': {
        title: 'Cuerda 6 (E grave)',
        subtitle: 'Notas naturales y medios tonos E–F / B–C',
        takeaway:
          'La mayoría de las notas naturales están a un tono (2 trastes). Solo E–F (trastes 0–1) y B–C (trastes 7–8) están a medio tono, en trastes contiguos.',
      },
      'string-1-mirror': {
        title: 'Espejo en cuerda 1 (E agudo)',
        subtitle: 'Coincidencia exacta con la cuerda 6',
        takeaway:
          'La cuerda 1 repite la cuerda 6 nota por nota dos octavas arriba. Empareja cada posición para duplicar tu avance de inmediato.',
      },
      'string-5-naturals': {
        title: 'Cuerda 5 (A)',
        subtitle: 'Raíces de cejilla en los trastes 0–12',
        takeaway:
          'Memoriza los medios tonos B–C (trastes 2–3) y E–F (trastes 7–8): guían tus acordes con cejilla y raíces de escalas en la cuerda 5.',
      },
      'string-4-octaves': {
        title: 'Cuerda 4 (D) con octavas',
        subtitle: '+2 cuerdas, +2 trastes desde la cuerda 6',
        takeaway:
          'Cada nota de la cuerda 4 refleja a la cuerda 6 dos trastes más arriba. Ubica G en 6:3 y salta directo a G en 4:5 sin contar trastes.',
      },
      'string-3-octaves': {
        title: 'Cuerda 3 (G) con octavas',
        subtitle: '+2 cuerdas, +2 trastes desde la cuerda 5',
        takeaway:
          'La misma forma (+2 cuerdas, +2 trastes) lleva de la cuerda 5 a la cuerda 3. Usa C en 5:3 → 3:5 y D en 5:5 → 3:7 como puentes rápidos.',
      },
      'string-2-naturals': {
        title: 'Cuerda 2 (B)',
        subtitle: 'Enfoque dedicado al salto de +3 trastes G–B',
        takeaway:
          'Como G–B es una tercera mayor, las octavas desde la cuerda 4 hacia la 2 suben +3 trastes en vez de +2 (4:5 G → 2:8 G, 4:7 A → 2:10 A). Practícala por separado hasta dominarla.',
      },
      'full-neck-naturals': {
        title: 'Naturales en todo el diapasón',
        subtitle: 'Barridos de varias notas en las 6 cuerdas',
        takeaway:
          'Barre notas en todas las cuerdas —en orden ascendente, descendente, por cuartas o con una nota distinta por cuerda— para romper la muletilla de las octavas.',
      },
      'bass-accidentals': {
        title: 'Sostenidos y bemoles (6–4)',
        subtitle: 'Alteraciones enarmónicas en cuerdas graves',
        takeaway:
          'Lee cada traste alterado desde ambos lados (p. ej., G# sobre G y A♭ bajo A) para reconocer armaduras y cifrados sin dudar.',
      },
      'full-chromatic': {
        title: 'Dominio cromático completo',
        subtitle: 'Las 12 notas en los trastes 0–12',
        takeaway:
          'Conecta naturales, sostenidos y bemoles en las 78 posiciones con respuesta rápida y segura tanto en Buscar como en Nombrar.',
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
    regionLabel: 'Actualización de la app',
    message: 'Nueva versión disponible',
    reload: 'Recargar',
    dismiss: 'Descartar',
  },
} as const satisfies MessageCatalog;
