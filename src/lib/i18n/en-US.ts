import {
  formatFrequencyHz,
  formatInteger,
  formatOrdinal,
  formatPercent,
  formatSeconds,
  selectPlural,
} from './formatters';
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
  },
  nav: {
    groupLabel: 'Workspace view',
    learn: 'Learn',
    freePlay: 'Free Play',
    dueBadgeLabel: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 note due for review',
        other: `${formatInteger(count, 'en-US')} notes due for review`,
      }),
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
    feedbackFindWrongWithHint: (noteLabel, hint) =>
      `That's ${noteLabel} · ${hint}`,
    feedbackFindRevealed: (noteLabel, fret, anchorHint) =>
      anchorHint
        ? `${noteLabel} · ${formatFret(fret)} · ${anchorHint}`
        : `${noteLabel} · ${formatFret(fret)}`,
    feedbackNameCorrect: (noteLabel) => `Correct! ${noteLabel}`,
    feedbackNameWrong: (noteLabel) => `Not ${noteLabel} — try again`,
    feedbackNameWrongWithHint: (noteLabel, hint) =>
      `Not ${noteLabel} · ${hint}`,
    feedbackNameRevealed: (noteLabel, anchorHint) =>
      anchorHint ? `${noteLabel} · ${anchorHint}` : noteLabel,
    speedSeconds: (ms) => formatSeconds(ms, 'en-US'),
    speedInstant: 'Instant',
    errorHalfStepHint: (lowerNote, upperNote) =>
      `${lowerNote}–${upperNote} is a half step (1 fret)`,
    errorOctaveBridgeHint: (stringNumber, fret) =>
      `octave (+2 frets) from ${formatString(stringNumber)} · ${formatFret(fret)}`,
    errorGbShiftHint: (lowerStringNote, upperStringNote, stringNumber, fret) =>
      `${lowerStringNote}–${upperStringNote} shift (+3 frets) from ${formatString(stringNumber)} · ${formatFret(fret)}`,
    showAnchor: 'Show anchor',
    anchorNudgeFret: (noteLabel, fret) =>
      fret === 0 ? `Open ${noteLabel}` : `${formatFret(fret)} (${noteLabel})`,
    anchorNudgeOctave: (stringNumber, fret) =>
      `Octave of ${formatString(stringNumber)} · ${formatFret(fret)}`,
    feedbackAnchorHint: (anchorLabel) => `Anchor: ${anchorLabel}`,
    anchorFretHint: (noteLabel, fret) =>
      fret === 0
        ? `near open ${noteLabel}`
        : `near ${formatFret(fret)} (${noteLabel})`,
    anchorOctaveHint: (stringNumber, fret) =>
      `octave of ${formatString(stringNumber)} · ${formatFret(fret)}`,
    scoreLabel: 'Session score',
    scoreRatio: (correct, completed) =>
      `${formatInteger(correct, 'en-US')}/${formatInteger(completed, 'en-US')}`,
    streak: (count) => `×${formatInteger(count, 'en-US')}`,
    playTargetLabel: 'Play target note',
    reveal: 'Reveal',
    revealLabel: 'Reveal answer',
    next: 'Next',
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
    heatmapCellLabel: (stringNumber, fret, tierLabel, isDue) => {
      const base =
        fret === 0
          ? `String ${formatInteger(stringNumber, 'en-US')}, open`
          : `String ${formatInteger(stringNumber, 'en-US')}, fret ${formatInteger(fret, 'en-US')}`;
      return isDue
        ? `${base}, ${tierLabel}, due for review`
        : `${base}, ${tierLabel}`;
    },
    speedCellLabel: (stringNumber, fret, speedLabel, secondsLabel, isDue) => {
      const base =
        fret === 0
          ? `String ${formatInteger(stringNumber, 'en-US')}, open`
          : `String ${formatInteger(stringNumber, 'en-US')}, fret ${formatInteger(fret, 'en-US')}`;
      const withSpeed = secondsLabel
        ? `${base}, ${speedLabel}, ${secondsLabel}`
        : `${base}, ${speedLabel}`;
      return isDue ? `${withSpeed}, due for review` : withSpeed;
    },
    markerRoles: {
      wrong: 'Wrong',
      target: 'Target',
    },
  },
  learn: {
    subnavLabel: 'Learn view',
    tabPath: 'Path',
    tabHeatmap: 'Heatmap',
    summaryTitle: 'Fretboard mastery',
    practicedRatio: (practiced, total) =>
      `${formatInteger(practiced, 'en-US')}/${formatInteger(total, 'en-US')} frets`,
    masteredLabel: 'Mastered',
    dueLabel: 'Due',
    accuracyLabel: 'Accuracy',
    speedLabel: 'Speed',
    noDataDash: '—',
    percent: (ratio) => formatPercent(ratio, 'en-US'),
    seconds: (ms) => formatSeconds(ms, 'en-US'),
    integer: (value) => formatInteger(value, 'en-US'),
    tuneUpTitle: "Today's Tune-Up",
    tuneUpDurationBadge: '~3 min',
    tuneUpStart: 'Start tune-up',
    tuneUpSessionTitle: "Today's Tune-Up",
    tuneUpSummaryTitle: 'Tune-Up complete',
    tuneUpAgain: 'Run another tune-up',
    tuneUpDuePart: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 due',
        other: `${formatInteger(count, 'en-US')} due`,
      }),
    tuneUpSweepPart: (count) => `${formatInteger(count, 'en-US')}-string sweep`,
    tuneUpChapterPart: (count, title) =>
      `${formatInteger(count, 'en-US')} from ${title}`,
    tuneUpMaintenancePart: (count) =>
      `${formatInteger(count, 'en-US')} neck review`,
    tuneUpPromptsCount: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 prompt',
        other: `${formatInteger(count, 'en-US')} prompts`,
      }),
    rhythmTitle: 'Practice rhythm',
    rhythmWeekSummary: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 day in the last 7',
        other: `${formatInteger(count, 'en-US')} days in the last 7`,
      }),
    rhythmMonthSummary: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 day in 28',
        other: `${formatInteger(count, 'en-US')} days in 28`,
      }),
    rhythmGridLabel: (practicedToday) =>
      practicedToday
        ? '4-week practice calendar: practiced today'
        : '4-week practice calendar: not practiced yet today',
    milestonesTitle: 'Craft milestones',
    milestoneEarnedLabel: 'Earned',
    milestonesEarnedRatio: (earned, total) =>
      `${formatInteger(earned, 'en-US')}/${formatInteger(total, 'en-US')}`,
    milestones: {
      'open-anchors': {
        title: 'Open anchors',
        subtitle: 'Open strings, 12th fret & frets 5/7 familiar',
      },
      'bass-sub-1500': {
        title: 'Quick bass strings',
        subtitle: 'Strings 6–4 naturals familiar under 1.5 s',
      },
      'b-string-fluent': {
        title: 'B-string fluency',
        subtitle: 'Natural notes on string 2 fluent',
      },
      'enharmonic-bilingual': {
        title: 'Sharps & flats',
        subtitle: 'Bass accidentals familiar in sharps & flats',
      },
      'full-neck-naturals': {
        title: 'Natural neck map',
        subtitle: 'All natural notes (frets 0–12) fluent',
      },
      'full-neck-sub-2s': {
        title: 'Full neck < 2 s',
        subtitle: 'All 78 frets familiar (< 2.0 s)',
      },
    },
    drillWeakSpots: 'Drill weak spots',
    drillWeakSpotsCount: (count) =>
      `Drill weak spots (${formatInteger(count, 'en-US')})`,
    noWeakSpotsHint: 'Practice a few notes in Free Play to surface weak spots.',
    chaptersTitle: 'Fretboard path',
    sessionFocusGroupLabel: 'Session skill focus',
    sessionFocusLabels: {
      both: 'Both',
      'find-fret': 'Find',
      'name-note': 'Name',
    },
    sessionOrderGroupLabel: 'Session order',
    sessionOrderLabels: {
      auto: 'Auto',
      blocked: 'Blocked',
      interleaved: 'Mixed',
    },
    chapterOrder: (order) => String(order).padStart(2, '0'),
    chapterStatusLabels: {
      locked: 'Locked',
      available: 'Active',
      familiar: 'Familiar',
      fluent: 'Fluent',
      mastered: 'Mastered',
    },
    chapterProgressRatio: (familiar, total) =>
      `${formatInteger(familiar, 'en-US')}/${formatInteger(total, 'en-US')}`,
    inspectOnMap: 'Map',
    showingOnMap: 'On map',
    openLesson: 'Lesson',
    testOut: 'Test out',
    practiceChapter: 'Practice',
    lockedHint: 'Pass test-out (80%) or finish previous chapter',
    chapterStartedCount: (count) => `${formatInteger(count, 'en-US')} started`,
    chapterLearningCount: (count) =>
      `${formatInteger(count, 'en-US')} learning`,
    chapterUnlockRemaining: (remaining) =>
      selectPlural(remaining, 'en-US', {
        one: '1 more familiar unlocks next',
        other: `${formatInteger(remaining, 'en-US')} more familiar unlock next`,
      }),
    heatmapModeGroupLabel: 'Heatmap skill filter',
    heatmapModeLabels: {
      combined: 'Combined',
      'find-fret': 'Find',
      'name-note': 'Name',
      speed: 'Speed',
    },
    clearChapterFilterLabel: 'Show all frets on heatmap',
    inspectorScopeCleared: 'Showing all frets on heatmap',
    legendLabel: 'Mastery legend',
    tierLabels: {
      unseen: 'Unseen',
      learning: 'Learning',
      familiar: 'Familiar',
      fluent: 'Fluent',
      mastered: 'Mastered',
    },
    speedLegendLabel: 'Recall speed legend',
    speedBandLabels: {
      none: 'No timing yet',
      crisp: 'Crisp',
      steady: 'Steady',
      hesitant: 'Hesitant',
      slow: 'Slow',
    },
    speedBandShortLabels: {
      none: 'No data',
      crisp: '< 1.3 s',
      steady: '1.3–2.0 s',
      hesitant: '2.0–2.5 s',
      slow: '> 2.5 s',
    },
    dueBadge: 'Due',
    inspectorSectionLabel: 'Fret mastery details',
    inspectorEmptyTitle: 'Tap any fret on the map',
    inspectorEmptySubtitle: 'Inspect tier, accuracy, and recall speed',
    inspectorFindLabel: 'Find',
    inspectorNameLabel: 'Name',
    inspectorNeedsDirection: (modeLabel) => `Needs ${modeLabel}`,
    inspectorReps: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 review',
        other: `${formatInteger(count, 'en-US')} reviews`,
      }),
    lessonSectionLabel: 'Chapter micro-lesson',
    lessonHighlightLegendLabel: 'Highlight roles',
    lessonRoles: {
      anchor: 'Anchor',
      octave: 'Octave',
      target: 'Target',
    },
    lessonInteractiveHint: 'Tap any fret on the neck to hear it',
    startSession: 'Start session',
    backToPath: 'Back',
    sessionSectionLabel: 'Guided session',
    sessionExit: 'End',
    sessionExitLabel: 'End guided session',
    weakSpotsSessionTitle: 'Weak-spot drill',
    testOutSessionTitle: (chapterTitle) => `Test out: ${chapterTitle}`,
    testOutThresholdHint: '80% accuracy to unlock',
    blockLabel: (current, total, modeLabel) =>
      `Block ${formatInteger(current, 'en-US')}/${formatInteger(total, 'en-US')} · ${modeLabel}`,
    interleavedLabel: (modeLabel) => `Mixed · ${modeLabel}`,
    promptProgress: (completed, total) =>
      `${formatInteger(completed, 'en-US')}/${formatInteger(total, 'en-US')}`,
    promptProgressLabel: (completed, total) =>
      selectPlural(total, 'en-US', {
        one: `${formatInteger(completed, 'en-US')} of 1 prompt done`,
        other: `${formatInteger(completed, 'en-US')} of ${formatInteger(total, 'en-US')} prompts done`,
      }),
    sweepPatternGroupLabel: 'Sweep pattern',
    sweepPatternLabels: {
      'one-note': 'One note',
      'circle-of-fourths': '4ths',
      'anti-pattern': 'Anti-pattern',
    },
    sweepDirectionGroupLabel: 'String direction',
    sweepDirectionLabels: {
      ascending: '6→1',
      descending: '1→6',
      shuffled: 'Shuffle',
    },
    sweepLabel: (noteLabel, directionLabel) =>
      directionLabel
        ? `Find ${noteLabel} across all 6 strings (${directionLabel})`
        : `Find ${noteLabel} across all 6 strings`,
    sweepFourthsLabel: (noteLabel, directionLabel) =>
      `4ths · Find ${noteLabel} (${directionLabel})`,
    sweepAntiPatternLabel: (directionLabel) =>
      `Anti-pattern sweep (${directionLabel})`,
    sweepProgressLabel: (done, total) =>
      selectPlural(total, 'en-US', {
        one: `${formatInteger(done, 'en-US')} of 1 string done`,
        other: `${formatInteger(done, 'en-US')} of ${formatInteger(total, 'en-US')} strings done`,
      }),
    blockTransitionTitle: (completedBlock) =>
      `Block ${formatInteger(completedBlock, 'en-US')} complete`,
    blockTransitionNext: (modeLabel) => `Next up: ${modeLabel}`,
    blockTransitionCount: (count) =>
      selectPlural(count, 'en-US', {
        one: '1 prompt remaining',
        other: `${formatInteger(count, 'en-US')} prompts remaining`,
      }),
    blockTransitionContinue: 'Continue',
    summarySectionLabel: 'Session summary',
    summaryCompleteTitle: 'Session complete',
    summaryWeakSpotsTitle: 'Weak-spot drill complete',
    summaryTestOutPassedTitle: 'Chapter unlocked!',
    summaryTestOutFailedTitle: 'Not unlocked yet',
    summaryTestOutPassedBadge: 'Passed',
    summaryTestOutFailedBadge: 'Needs 80%',
    summaryScoreLabel: 'Score',
    summarySpeedFaster: (ms) => `${formatSeconds(ms, 'en-US')} faster`,
    summarySpeedSlower: (ms) => `${formatSeconds(ms, 'en-US')} slower`,
    summaryNeckDiffHint: 'Tap a leveled-up fret to highlight it on the neck',
    summaryLevelUpRowLabel: (
      noteLabel,
      positionLabel,
      modeLabel,
      fromTierLabel,
      toTierLabel,
    ) =>
      `${noteLabel}, ${positionLabel}, ${modeLabel}, ${fromTierLabel} to ${toTierLabel}`,
    summaryLeveledUpMarkerRole: 'Leveled up',
    summaryMilestonesTitle: 'Milestones earned',
    summaryUnlockedTitle: 'Unlocked chapters',
    summaryLevelUpsTitle: 'Mastery progress',
    summaryWeakestTitle: 'Review next',
    summaryNextChapter: (title) => `Next: ${title}`,
    summaryPracticeAgain: 'Practice again',
    summaryRetryTestOut: 'Retry test-out',
    summaryBackToLearn: 'Back to Learn',
    summaryChapterProgressTitle: 'Chapter progress',
    summaryChapterFamiliarDelta: (before, after, total) =>
      `${formatInteger(before, 'en-US')} → ${formatInteger(after, 'en-US')}/${formatInteger(total, 'en-US')} familiar`,
    summaryChapterFamiliarRatio: (familiar, total) =>
      `${formatInteger(familiar, 'en-US')}/${formatInteger(total, 'en-US')} familiar`,
    summaryChapterUnlockGoal: (remaining, nextChapterTitle) =>
      selectPlural(remaining, 'en-US', {
        one: `1 more familiar fret unlocks ${nextChapterTitle}`,
        other: `${formatInteger(remaining, 'en-US')} more familiar frets unlock ${nextChapterTitle}`,
      }),
    summaryChapterGoalReached: 'Chapter unlock goal reached',
    chapters: {
      'open-octaves': {
        title: 'Open Strings & 12th Fret',
        subtitle: 'E–A–D–G–B–E open and octave twins',
        takeaway:
          'Lock in the 6 open string names first. Every note at fret 12 repeats its open string exactly one octave higher.',
      },
      'fret-landmarks': {
        title: 'Frets 5 & 7 Landmarks',
        subtitle: 'Natural tuning anchors across the middle neck',
        takeaway:
          'Add the frets 5 & 7 anchors across all strings (skipping F# on string 2 fret 7) so every new note sits close to a known landmark.',
      },
      'string-6-naturals': {
        title: 'Low E String (6th)',
        subtitle: 'Natural notes and E–F / B–C half steps',
        takeaway:
          'Most natural notes sit a whole step (2 frets) apart. Only E–F (frets 0–1) and B–C (frets 7–8) are half steps right next to each other.',
      },
      'string-1-mirror': {
        title: 'High E Mirror (1st)',
        subtitle: 'Fret-for-fret match with the 6th string',
        takeaway:
          'The 1st string repeats the 6th string note-for-note two octaves higher. Pair each shape immediately for a fast double win.',
      },
      'string-5-naturals': {
        title: 'A String (5th)',
        subtitle: 'Barre-chord roots across frets 0–12',
        takeaway:
          'Memorize the B–C half step at frets 2–3 and E–F at frets 7–8 — these anchor your 5th-string barre chords and scale roots up the whole neck.',
      },
      'string-4-octaves': {
        title: 'D String (4th) via Octaves',
        subtitle: '+2 strings, +2 frets from the 6th string',
        takeaway:
          'Every note on the 4th string mirrors the 6th string two frets higher. Spot G at 6:3 and drop straight to G at 4:5 without counting frets.',
      },
      'string-3-octaves': {
        title: 'G String (3rd) via Octaves',
        subtitle: '+2 strings, +2 frets from the 5th string',
        takeaway:
          'The same +2 strings, +2 frets octave shape maps the 5th string onto the 3rd string. Use C at 5:3 → 3:5 and D at 5:5 → 3:7 as instant bridges.',
      },
      'string-2-naturals': {
        title: 'B String (2nd)',
        subtitle: 'Dedicated focus on the +3 fret G–B shift',
        takeaway:
          'Because G–B is a major third, octaves from the 4th string onto the 2nd shift +3 frets instead of +2 (4:5 G → 2:8 G, 4:7 A → 2:10 A). Drill string 2 on its own until it feels effortless.',
      },
      'full-neck-naturals': {
        title: 'Full-Neck Naturals',
        subtitle: 'Multi-note sweeps across all 6 strings',
        takeaway:
          'Sweep notes across every string — ascending, descending, in 4ths, or with a fresh note per string — to break octave-shape crutches and build true neck vision.',
      },
      'bass-accidentals': {
        title: 'Sharps & Flats (Strings 6–4)',
        subtitle: 'Enharmonic accidentals on the bass strings',
        takeaway:
          'Read each fret between naturals from both directions (e.g., G# above G and A♭ below A) so key signatures and chord charts feel equally natural.',
      },
      'full-chromatic': {
        title: 'Full Chromatic Mastery',
        subtitle: 'All 12 pitch classes across frets 0–12',
        takeaway:
          'Connect naturals, sharps, and flats across all 78 positions with fast, calm recall in both Find and Name directions.',
      },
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
    progressTitle: 'Learning progress',
    progressSummary: (practiced, total) =>
      `${formatInteger(practiced, 'en-US')} of ${formatInteger(total, 'en-US')} frets tracked locally`,
    progressEmpty: 'No practice history recorded yet.',
    resetProgress: 'Reset progress',
    resetProgressConfirmPrompt:
      'Clear all saved mastery history and chapter progress?',
    resetProgressConfirm: 'Clear progress',
    resetProgressCancel: 'Cancel',
    buildLabel: 'Build',
    resetDefaults: 'Reset defaults',
  },
  updateToast: {
    regionLabel: 'App update',
    message: 'New version available',
    reload: 'Reload',
    dismiss: 'Dismiss',
  },
} as const satisfies MessageCatalog;
