import {
  enUS,
  esMX,
  formatFrequencyHz,
  formatPercent,
  formatSeconds,
  getAudioEngineCopy,
  getChapterCopy,
  resolveLocale,
  selectPlural,
  type MessageCatalog,
} from '$lib/i18n';
import type { GuitarStringNumber } from '$lib/music';

function collectShape(value: unknown, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof child === 'object' && child !== null) {
        for (const [nestedPath, kind] of collectShape(child, path)) {
          entries.set(nestedPath, kind);
        }
      } else {
        entries.set(path, typeof child);
      }
    }
  }
  return entries;
}

function assertNonEmptyCatalog(catalog: MessageCatalog, label: string): void {
  const strings: readonly GuitarStringNumber[] = [6, 5, 4, 3, 2, 1];
  const frets = Array.from({ length: 13 }, (_, index) => index);

  expect(
    catalog.meta.description.trim().length,
    `${label}.meta`,
  ).toBeGreaterThan(0);
  expect(
    catalog.topbar.settingsLabel.trim().length,
    `${label}.topbar`,
  ).toBeGreaterThan(0);
  expect(
    catalog.intro.tuningRange(0, 12).trim().length,
    `${label}.intro`,
  ).toBeGreaterThan(0);
  expect(
    catalog.readout.octaveAndFrequency(2, 82.4069).trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.readout.emptySubtitle(0, 12).trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.scoreRatio(3, 5).trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.streak(4).trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.reveal.trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.revealLabel.trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.next.trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.anchorFretHint('A', 5).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.prompt.anchorOctaveHint(4, 2).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.prompt.speedSeconds(1100).trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.speedInstant.trim().length).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackFindWrongWithHint('F', 'E–F').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackNameWrongWithHint('F', 'E–F').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.errorHalfStepHint('E', 'F').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.errorOctaveBridgeHint(6, 5).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.errorGbShiftHint('G', 'B', 4, 5).trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.prompt.showAnchor.trim().length).toBeGreaterThan(0);
  expect(catalog.prompt.anchorNudgeFret('E', 0).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.prompt.anchorNudgeFret('A', 5).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.prompt.anchorNudgeOctave(4, 7).trim().length).toBeGreaterThan(
    0,
  );
  expect(
    catalog.prompt.feedbackAnchorHint('Fret 5 (A)').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackFindRevealed('G#', 4, 'near A').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackFindRevealed('G#', 4, null).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackNameRevealed('G# / A♭', 'octave').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.prompt.feedbackNameRevealed('G# / A♭', null).trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.settings.fretRangePill(0, 12).trim().length).toBeGreaterThan(
    0,
  );
  expect(
    catalog.learn.inspectorScopeCleared.trim().length,
    `${label}.learn.inspectorScopeCleared`,
  ).toBeGreaterThan(0);
  expect(
    catalog.updateToast.regionLabel.trim().length,
    `${label}.updateToast.regionLabel`,
  ).toBeGreaterThan(0);

  for (const s of strings) {
    expect(catalog.settings.stringButtonLabel(s).trim().length).toBeGreaterThan(
      0,
    );
    const findParts = catalog.prompt.findFretParts('G#', s);
    expect(findParts.length).toBeGreaterThan(0);
    for (const part of findParts) {
      expect(part.value.trim().length).toBeGreaterThan(0);
    }

    for (const f of frets) {
      expect(
        catalog.readout.positionDetail(s, f).trim().length,
      ).toBeGreaterThan(0);
      expect(catalog.fretboard.cellLabel(s, f).trim().length).toBeGreaterThan(
        0,
      );
      const nameParts = catalog.prompt.nameNoteParts(s, f);
      expect(nameParts.length).toBeGreaterThan(0);
      for (const part of nameParts) {
        expect(part.value.trim().length).toBeGreaterThan(0);
      }
      expect(
        catalog.prompt.feedbackFindCorrect('G#', f).trim().length,
      ).toBeGreaterThan(0);
    }
  }

  for (const f of frets) {
    expect(catalog.settings.fretOption(f).trim().length).toBeGreaterThan(0);
  }

  expect(catalog.nav.dueBadgeLabel(1).trim().length).toBeGreaterThan(0);
  expect(catalog.nav.dueBadgeLabel(3).trim().length).toBeGreaterThan(0);
  expect(
    catalog.fretboard.heatmapCellLabel(6, 0, 'Learning', false).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.fretboard.heatmapCellLabel(6, 3, 'Mastered', true).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.fretboard.markerRoles.wrong.trim().length,
    `${label}.fretboard.markerRoles.wrong`,
  ).toBeGreaterThan(0);
  expect(
    catalog.fretboard.markerRoles.target.trim().length,
    `${label}.fretboard.markerRoles.target`,
  ).toBeGreaterThan(0);
  expect(catalog.learn.practicedRatio(5, 78).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.percent(0.8).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.seconds(1200).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.integer(12).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.drillWeakSpotsCount(4).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.chapterOrder(1).trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn.chapterProgressRatio(4, 23).trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.inspectorReps(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.inspectorReps(3).trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn.inspectorNeedsDirection('Name').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.testOutSessionTitle('Ch 2').trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.blockLabel(1, 2, 'Find').trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.interleavedLabel('Find').trim().length).toBeGreaterThan(
    0,
  );
  if (label === 'en-US') {
    expect(catalog.learn.sessionOrderLabels.interleaved).toBe('Mixed');
    expect(catalog.learn.sweepPatternLabels['circle-of-fourths']).toBe('4ths');
    expect(catalog.learn.sweepLabel('G', '1→6')).toBe(
      'Find G across all 6 strings (1→6)',
    );
    expect(catalog.learn.sweepFourthsLabel('C', '6→1')).toBe(
      '4ths · Find C (6→1)',
    );
    expect(catalog.learn.sweepAntiPatternLabel('1→6')).toBe(
      'Anti-pattern sweep (1→6)',
    );
  } else {
    expect(catalog.learn.sessionOrderLabels.interleaved).toBe('Mixto');
    expect(catalog.learn.sweepPatternLabels['circle-of-fourths']).toBe('4tas');
    expect(catalog.learn.sweepLabel('G', '1→6')).toBe(
      'Encuentra G en las 6 cuerdas (1→6)',
    );
    expect(catalog.learn.sweepFourthsLabel('C', '6→1')).toBe(
      '4tas · Encuentra C (6→1)',
    );
    expect(catalog.learn.sweepAntiPatternLabel('1→6')).toBe(
      'Barrido sin patrón (1→6)',
    );
    expect(catalog.learn.chapters['fret-landmarks'].subtitle).toContain(
      'diapasón',
    );
    expect(catalog.learn.chapters['string-1-mirror'].title).toBe(
      'Espejo en cuerda 1 (E agudo)',
    );
    expect(catalog.learn.chapters['full-neck-naturals'].takeaway).toContain(
      '—en orden ascendente, descendente, por cuartas o con una nota distinta por cuerda—',
    );
  }
  expect(catalog.learn.promptProgress(3, 16).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.sweepLabel('G').trim().length).toBeGreaterThan(0);
  expect(catalog.learn.sweepLabel('G', '1→6').trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn.sweepFourthsLabel('C', '6→1').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.sweepAntiPatternLabel('1→6').trim().length,
  ).toBeGreaterThan(0);
  for (const orderLabel of Object.values(catalog.learn.sessionOrderLabels)) {
    expect(orderLabel.trim().length).toBeGreaterThan(0);
  }
  for (const patternLabel of Object.values(catalog.learn.sweepPatternLabels)) {
    expect(patternLabel.trim().length).toBeGreaterThan(0);
  }
  for (const dirLabel of Object.values(catalog.learn.sweepDirectionLabels)) {
    expect(dirLabel.trim().length).toBeGreaterThan(0);
  }
  expect(catalog.learn.sessionOrderGroupLabel.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.sweepPatternGroupLabel.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.sweepDirectionGroupLabel.trim().length).toBeGreaterThan(
    0,
  );
  expect(
    catalog.learn.blockTransitionNext('Name').trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.blockTransitionCount(1).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.blockTransitionCount(8).trim().length).toBeGreaterThan(
    0,
  );
  expect(
    catalog.learn.summaryNextChapter('Ch 2').trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.chapterStartedCount(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.chapterStartedCount(10).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.chapterLearningCount(6).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.chapterUnlockRemaining(1).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.chapterUnlockRemaining(4).trim().length).toBeGreaterThan(
    0,
  );
  expect(
    catalog.learn.summaryChapterProgressTitle.trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.summaryChapterFamiliarDelta(0, 6, 12).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.summaryChapterFamiliarRatio(6, 12).trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.summaryChapterUnlockGoal(1, 'Ch 2').trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.summaryChapterUnlockGoal(4, 'Ch 2').trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.summaryChapterGoalReached.trim().length).toBeGreaterThan(
    0,
  );
  for (const role of Object.values(catalog.learn.lessonRoles)) {
    expect(role.trim().length).toBeGreaterThan(0);
  }
  for (const focusLabel of Object.values(catalog.learn.sessionFocusLabels)) {
    expect(focusLabel.trim().length).toBeGreaterThan(0);
  }
  expect(Object.keys(catalog.learn.chapters)).toHaveLength(11);
  for (const [chapterId, copy] of Object.entries(catalog.learn.chapters)) {
    expect(
      copy.title.trim().length,
      `${label}.chapters.${chapterId}.title`,
    ).toBeGreaterThan(0);
    expect(
      copy.subtitle.trim().length,
      `${label}.chapters.${chapterId}.subtitle`,
    ).toBeGreaterThan(0);
    expect(
      copy.takeaway.trim().length,
      `${label}.chapters.${chapterId}.takeaway`,
    ).toBeGreaterThan(0);
  }
  expect(
    catalog.fretboard.speedCellLabel(6, 0, 'Crisp', '1.1 s', false).trim()
      .length,
  ).toBeGreaterThan(0);
  expect(
    catalog.fretboard.speedCellLabel(6, 3, 'No timing yet', null, true).trim()
      .length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpDurationBadge.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpStart.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpSessionTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpSummaryTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpAgain.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpDuePart(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpDuePart(4).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpSweepPart(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpSweepPart(6).trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn.tuneUpChapterPart(5, 'Ch 1').trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpMaintenancePart(4).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.tuneUpPromptsCount(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.tuneUpPromptsCount(16).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmWeekSummary(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmWeekSummary(5).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmMonthSummary(1).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmMonthSummary(12).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmGridLabel(true).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.rhythmGridLabel(false).trim().length).toBeGreaterThan(0);
  expect(catalog.learn.milestonesTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.learn.milestoneEarnedLabel.trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn.milestonesEarnedRatio(2, 6).trim().length,
  ).toBeGreaterThan(0);
  for (const [milestoneId, copy] of Object.entries(catalog.learn.milestones)) {
    expect(
      copy.title.trim().length,
      `${label}.milestones.${milestoneId}.title`,
    ).toBeGreaterThan(0);
    expect(
      copy.subtitle.trim().length,
      `${label}.milestones.${milestoneId}.subtitle`,
    ).toBeGreaterThan(0);
  }
  expect(catalog.learn.speedLegendLabel.trim().length).toBeGreaterThan(0);
  for (const speedLabel of Object.values(catalog.learn.speedBandLabels)) {
    expect(speedLabel.trim().length).toBeGreaterThan(0);
  }
  for (const shortLabel of Object.values(catalog.learn.speedBandShortLabels)) {
    expect(shortLabel.trim().length).toBeGreaterThan(0);
  }
  expect(catalog.learn.summarySpeedFaster(400).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.summarySpeedSlower(300).trim().length).toBeGreaterThan(
    0,
  );
  expect(catalog.learn.summaryNeckDiffHint.trim().length).toBeGreaterThan(0);
  expect(
    catalog.learn
      .summaryLevelUpRowLabel('E', '6th string', 'Find', 'Learning', 'Familiar')
      .trim().length,
  ).toBeGreaterThan(0);
  expect(
    catalog.learn.summaryLeveledUpMarkerRole.trim().length,
  ).toBeGreaterThan(0);
  expect(catalog.learn.summaryMilestonesTitle.trim().length).toBeGreaterThan(0);
  expect(catalog.settings.progressSummary(6, 78).trim().length).toBeGreaterThan(
    0,
  );
}

describe('i18n catalogs', () => {
  it('keeps en-US and es-MX key trees and value types in exact parity', () => {
    const enShape = collectShape(enUS);
    const esShape = collectShape(esMX);

    expect([...esShape.keys()].sort()).toEqual([...enShape.keys()].sort());
    for (const [key, kind] of enShape) {
      expect(esShape.get(key), key).toBe(kind);
    }

    assertNonEmptyCatalog(enUS, 'en-US');
    assertNonEmptyCatalog(esMX, 'es-MX');
  });

  it('preserves agreed en-US and es-MX guitar terminology', () => {
    expect(enUS.audio.engines['karplus-strong'].shortLabel).toBe('Pluck');
    expect(enUS.audio.engines['clean-tone'].shortLabel).toBe('Tone');
    expect(enUS.readout.positionDetail(6, 4)).toBe('6th string · Fret 4');
    expect(enUS.readout.positionDetail(3, 0)).toBe('3rd string · Open');
    expect(enUS.readout.positionDetail(2, 1)).toBe('2nd string · Fret 1');
    expect(enUS.readout.positionDetail(1, 0)).toBe('1st string · Open');
    expect(enUS.prompt.anchorFretHint('E', 0)).toBe('near open E');
    expect(enUS.prompt.anchorFretHint('A', 5)).toBe('near Fret 5 (A)');
    expect(enUS.prompt.speedSeconds(1100)).toBe('1.1 s');
    expect(enUS.prompt.speedInstant).toBe('Instant');
    expect(
      enUS.prompt.feedbackFindWrongWithHint('F', 'E–F is a half step (1 fret)'),
    ).toBe("That's F · E–F is a half step (1 fret)");
    expect(
      enUS.prompt.feedbackNameWrongWithHint('F', 'E–F is a half step (1 fret)'),
    ).toBe('Not F · E–F is a half step (1 fret)');
    expect(enUS.prompt.errorHalfStepHint('E', 'F')).toBe(
      'E–F is a half step (1 fret)',
    );
    expect(enUS.prompt.errorOctaveBridgeHint(6, 5)).toBe(
      'octave (+2 frets) from 6th string · Fret 5',
    );
    expect(enUS.prompt.errorGbShiftHint('G', 'B', 4, 5)).toBe(
      'G–B shift (+3 frets) from 4th string · Fret 5',
    );
    expect(enUS.prompt.showAnchor).toBe('Show anchor');
    expect(enUS.prompt.anchorNudgeFret('E', 0)).toBe('Open E');
    expect(enUS.prompt.anchorNudgeOctave(4, 7)).toBe(
      'Octave of 4th string · Fret 7',
    );
    expect(enUS.prompt.feedbackAnchorHint('Fret 5 (A)')).toBe(
      'Anchor: Fret 5 (A)',
    );

    expect(esMX.audio.engines['karplus-strong'].shortLabel).toBe('Cuerda');
    expect(esMX.audio.engines['clean-tone'].shortLabel).toBe('Tono');
    expect(esMX.settings.stringButtonLabel(6)).toBe('Cuerda 6');
    expect(esMX.settings.stringButtonLabel(1)).toBe('Cuerda 1');
    expect(esMX.readout.positionDetail(6, 4)).toBe('Cuerda 6 · Traste 4');
    expect(esMX.readout.positionDetail(6, 4)).not.toContain('ª');
    expect(esMX.prompt.anchorFretHint('E', 0)).toBe(
      'cerca de la cuerda al aire (E)',
    );
    expect(esMX.prompt.anchorFretHint('A', 5)).toBe('cerca del traste 5 (A)');
    expect(esMX.prompt.anchorOctaveHint(6, 12)).toBe(
      'octava de la Cuerda 6 · Traste 12',
    );
    expect(esMX.prompt.anchorOctaveHint(6, 0)).toBe(
      'octava de la Cuerda 6 · Al aire',
    );
    expect(esMX.prompt.speedSeconds(1100)).toBe('1.1 s');
    expect(esMX.prompt.speedInstant).toBe('Al instante');
    expect(
      esMX.prompt.feedbackFindWrongWithHint('Fa', 'Mi–Fa es medio tono'),
    ).toBe('Es Fa · Mi–Fa es medio tono');
    expect(
      esMX.prompt.feedbackNameWrongWithHint('Fa', 'Mi–Fa es medio tono'),
    ).toBe('No es Fa · Mi–Fa es medio tono');
    expect(esMX.prompt.errorHalfStepHint('Mi', 'Fa')).toBe(
      'Mi–Fa es medio tono (1 traste)',
    );
    expect(esMX.prompt.errorOctaveBridgeHint(6, 5)).toBe(
      'octava (+2 trastes) desde la Cuerda 6 · Traste 5',
    );
    expect(esMX.prompt.errorGbShiftHint('Sol', 'Si', 4, 5)).toBe(
      'salto Sol–Si (+3 trastes) desde la Cuerda 4 · Traste 5',
    );
    expect(esMX.prompt.showAnchor).toBe('Ver ancla');
    expect(esMX.prompt.anchorNudgeFret('E', 0)).toBe('Cuerda al aire (E)');
    expect(esMX.prompt.anchorNudgeOctave(4, 7)).toBe(
      'Octava de la Cuerda 4 · Traste 7',
    );
    expect(esMX.prompt.feedbackAnchorHint('Traste 5 (A)')).toBe(
      'Ancla: Traste 5 (A)',
    );
    expect(esMX.learn.inspectorNeedsDirection('Nombrar')).toBe(
      'Reforzar Nombrar',
    );

    const esFind = esMX.prompt
      .findFretParts('Sol#', 6)
      .map((part) => part.value)
      .join(' ');
    expect(esFind).toBe('Encuentra Sol# en la Cuerda 6');

    expect(enUS.learn.milestones['enharmonic-bilingual'].title).toBe(
      'Sharps & flats',
    );
    expect(enUS.learn.milestones['full-neck-sub-2s']).toEqual({
      title: 'Full neck < 2 s',
      subtitle: 'All 78 frets familiar (< 2.0 s)',
    });
    expect(enUS.learn.milestoneEarnedLabel).toBe('Earned');
    expect(enUS.learn.speedBandLabels.crisp).toBe('Crisp');
    expect(enUS.learn.speedBandLabels.hesitant).toBe('Hesitant');
    expect(enUS.learn.speedBandShortLabels.crisp).toBe('< 1.3 s');
    expect(enUS.learn.speedBandShortLabels.slow).toBe('> 2.5 s');
    expect(enUS.learn.tuneUpSweepPart(1)).toBe('1-string sweep');
    expect(enUS.learn.tuneUpSweepPart(6)).toBe('6-string sweep');
    expect(enUS.learn.rhythmGridLabel(true)).toBe(
      '4-week practice calendar: practiced today',
    );
    expect(enUS.learn.rhythmGridLabel(false)).toBe(
      '4-week practice calendar: not practiced yet today',
    );
    expect(enUS.fretboard.speedCellLabel(6, 0, 'Crisp', '1.1 s', false)).toBe(
      'String 6, open, Crisp, 1.1 s',
    );
    expect(enUS.fretboard.speedCellLabel(6, 3, 'Crisp', '1.1 s', true)).toBe(
      'String 6, fret 3, Crisp, 1.1 s, due for review',
    );
    expect(
      enUS.fretboard.speedCellLabel(6, 0, 'No timing yet', null, false),
    ).toBe('String 6, open, No timing yet');
    expect(
      enUS.fretboard.speedCellLabel(6, 3, 'No timing yet', null, true),
    ).toBe('String 6, fret 3, No timing yet, due for review');

    expect(esMX.learn.tuneUpTitle).toBe('Calentamiento de hoy');
    expect(esMX.learn.tuneUpStart).toBe('Iniciar calentamiento');
    expect(esMX.learn.tuneUpSummaryTitle).toBe('Calentamiento completado');
    expect(esMX.learn.tuneUpAgain).toBe('Otro calentamiento');
    expect(esMX.learn.tuneUpDuePart(1)).toBe('1 por repasar');
    expect(esMX.learn.tuneUpDuePart(4)).toBe('4 por repasar');
    expect(esMX.learn.milestonesTitle).toBe('Hitos de dominio');
    expect(esMX.learn.milestoneEarnedLabel).toBe('Logrado');
    expect(esMX.learn.speedBandLabels.crisp).toBe('Ágil');
    expect(esMX.learn.speedBandLabels.hesitant).toBe('Con pausa');
    expect(esMX.learn.speedBandShortLabels.crisp).toBe('< 1.3 s');
    expect(esMX.learn.speedBandShortLabels.slow).toBe('> 2.5 s');
    expect(esMX.learn.milestones['open-anchors'].subtitle).toBe(
      'Al aire, traste 12 y trastes 5 y 7 (Familiar)',
    );
    expect(esMX.learn.milestones['bass-sub-1500'].subtitle).toBe(
      'Naturales de cuerdas 6–4 en Familiar (< 1.5 s)',
    );
    expect(esMX.learn.milestones['b-string-fluent'].subtitle).toBe(
      'Notas naturales de la cuerda 2 en Fluido',
    );
    expect(esMX.learn.milestones['enharmonic-bilingual']).toEqual({
      title: 'Sostenidos y bemoles',
      subtitle: 'Alteraciones de cuerdas 6–4 en Familiar (# y ♭)',
    });
    expect(esMX.learn.milestones['full-neck-sub-2s']).toEqual({
      title: 'Diapasón < 2 s',
      subtitle: 'Los 78 trastes en Familiar (< 2.0 s)',
    });
    expect(esMX.learn.tuneUpSweepPart(1)).toBe('barrido de 1 cuerda');
    expect(esMX.learn.tuneUpSweepPart(6)).toBe('barrido de 6 cuerdas');
    expect(esMX.learn.rhythmGridLabel(true)).toBe(
      'Calendario de 4 semanas: practicaste hoy',
    );
    expect(esMX.learn.rhythmGridLabel(false)).toBe(
      'Calendario de 4 semanas: aún sin práctica hoy',
    );
    expect(esMX.fretboard.speedCellLabel(6, 0, 'Ágil', '1.1 s', false)).toBe(
      'Cuerda 6, al aire, Ágil, 1.1 s',
    );
    expect(esMX.fretboard.speedCellLabel(6, 3, 'Ágil', '1.1 s', true)).toBe(
      'Cuerda 6, traste 3, Ágil, 1.1 s, por repasar',
    );
    expect(
      esMX.fretboard.speedCellLabel(6, 0, 'Sin tiempo aún', null, false),
    ).toBe('Cuerda 6, al aire, Sin tiempo aún');
    expect(
      esMX.fretboard.speedCellLabel(6, 3, 'Sin tiempo aún', null, true),
    ).toBe('Cuerda 6, traste 3, Sin tiempo aún, por repasar');
    expect(enUS.fretboard.markerRoles).toEqual({
      wrong: 'Wrong',
      target: 'Target',
    });
    expect(esMX.fretboard.markerRoles).toEqual({
      wrong: 'Incorrecto',
      target: 'Objetivo',
    });
  });

  it('falls back to engine metadata for custom unregistered audio engines', () => {
    const custom = {
      id: 'custom-synth',
      label: 'Custom Synth',
      shortLabel: 'Synth',
      description: 'Third-party engine',
    };
    expect(getAudioEngineCopy(esMX, custom)).toEqual({
      label: 'Custom Synth',
      shortLabel: 'Synth',
      description: 'Third-party engine',
    });
    expect(
      getAudioEngineCopy(esMX, {
        id: 'toString',
        label: 'Safe Fallback',
        shortLabel: 'Safe',
        description: 'Prototype key ignored',
      }),
    ).toEqual({
      label: 'Safe Fallback',
      shortLabel: 'Safe',
      description: 'Prototype key ignored',
    });
  });
});

describe('i18n resolveLocale & formatters', () => {
  it('honors explicit overrides and negotiates browser locales cleanly', () => {
    expect(resolveLocale('en-US', ['es-MX'])).toBe('en-US');
    expect(resolveLocale('es-MX', ['en-US'])).toBe('es-MX');
    expect(resolveLocale('auto', ['es-MX'])).toBe('es-MX');
    expect(resolveLocale('auto', ['es-419'])).toBe('es-MX');
    expect(resolveLocale('auto', ['es-ES'])).toBe('es-MX');
    expect(resolveLocale('auto', ['es'])).toBe('es-MX');
    expect(resolveLocale('auto', ['en-GB'])).toBe('en-US');
    expect(resolveLocale('auto', ['fr-FR', 'es-AR', 'en-US'])).toBe('es-MX');
    expect(resolveLocale('auto', ['not_a_valid_tag@@@', 'es'])).toBe('es-MX');
    expect(resolveLocale('auto', ['ja-JP'])).toBe('en-US');
    expect(resolveLocale('auto', [])).toBe('en-US');
  });

  it('formats frequencies, percents, seconds, and cardinal plurals via Intl', () => {
    expect(formatFrequencyHz(82.4069, 'en-US')).toBe('82.4 Hz');
    expect(formatFrequencyHz(82.4069, 'es-MX')).toBe('82.4 Hz');
    expect(formatPercent(0.84, 'en-US')).toBe('84%');
    expect(formatPercent(0.84, 'es-MX')).toBe('84%');
    expect(formatSeconds(1520, 'en-US')).toBe('1.5 s');
    expect(formatSeconds(1520, 'es-MX')).toBe('1.5 s');
    expect(
      selectPlural(1, 'en-US', { one: '1 note', other: 'many notes' }),
    ).toBe('1 note');
    expect(
      selectPlural(2, 'en-US', { one: '1 note', other: 'many notes' }),
    ).toBe('many notes');
  });

  it('resolves localized chapter copy and falls back safely for unknown IDs', () => {
    expect(getChapterCopy(enUS, 'string-6-naturals').title).toBe(
      'Low E String (6th)',
    );
    expect(getChapterCopy(esMX, 'string-6-naturals').title).toBe(
      'Cuerda 6 (E grave)',
    );
    expect(getChapterCopy(esMX, 'custom-track-chapter')).toEqual({
      title: 'custom-track-chapter',
      subtitle: '',
      takeaway: '',
    });
    expect(getChapterCopy(esMX, 'toString')).toEqual({
      title: 'toString',
      subtitle: '',
      takeaway: '',
    });
  });

  it('uses accurate singular/plural chapter progress strings and en Familiar in es-MX', () => {
    expect(enUS.learn.chapterStartedCount(1)).toBe('1 started');
    expect(enUS.learn.chapterStartedCount(4)).toBe('4 started');
    expect(enUS.learn.chapterUnlockRemaining(1)).toBe(
      '1 more familiar unlocks next',
    );
    expect(enUS.learn.chapterUnlockRemaining(4)).toBe(
      '4 more familiar unlock next',
    );
    expect(enUS.learn.summaryChapterUnlockGoal(1, 'Ch 2')).toBe(
      '1 more familiar fret unlocks Ch 2',
    );
    expect(enUS.learn.summaryChapterUnlockGoal(4, 'Ch 2')).toBe(
      '4 more familiar frets unlock Ch 2',
    );

    expect(esMX.learn.chapterStartedCount(1)).toBe('1 iniciado');
    expect(esMX.learn.chapterStartedCount(4)).toBe('4 iniciados');
    expect(esMX.learn.chapterUnlockRemaining(1)).toBe(
      '1 más en Familiar desbloquea el siguiente',
    );
    expect(esMX.learn.chapterUnlockRemaining(4)).toBe(
      '4 más en Familiar desbloquean el siguiente',
    );
    expect(esMX.learn.summaryChapterFamiliarDelta(0, 1, 12)).toBe(
      '0 → 1/12 en Familiar',
    );
    expect(esMX.learn.summaryChapterFamiliarDelta(0, 6, 12)).toBe(
      '0 → 6/12 en Familiar',
    );
    expect(esMX.learn.summaryChapterFamiliarRatio(1, 12)).toBe(
      '1/12 en Familiar',
    );
    expect(esMX.learn.summaryChapterFamiliarRatio(6, 12)).toBe(
      '6/12 en Familiar',
    );
    expect(esMX.learn.summaryChapterUnlockGoal(1, 'Cap 2')).toBe(
      '1 traste familiar más desbloquea Cap 2',
    );
    expect(esMX.learn.summaryChapterUnlockGoal(4, 'Cap 2')).toBe(
      '4 trastes familiares más desbloquean Cap 2',
    );
  });
});
