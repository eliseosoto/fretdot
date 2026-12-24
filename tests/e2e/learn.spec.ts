import { expect, test } from '@playwright/test';

function buildSeededProgress() {
  const now = Date.now();
  const day = 86_400_000;
  const card = (
    mode: 'find-fret' | 'name-note',
    stringNumber: number,
    fret: number,
    opts: {
      stabilityDays: number;
      daysAgo: number;
      reps: number;
      lapses: number;
      ewmaResponseMs: number;
      outcomes: boolean[];
    },
  ) => ({
    key: `${mode}:${stringNumber}:${fret}`,
    mode,
    position: { stringNumber, fret },
    stabilityDays: opts.stabilityDays,
    difficulty: 5,
    lastReviewMs: now - opts.daysAgo * day,
    reps: opts.reps,
    lapses: opts.lapses,
    ewmaResponseMs: opts.ewmaResponseMs,
    recentOutcomes: opts.outcomes,
  });

  return {
    version: 1,
    cards: {
      'find-fret:6:0': card('find-fret', 6, 0, {
        stabilityDays: 20,
        daysAgo: 1,
        reps: 6,
        lapses: 0,
        ewmaResponseMs: 1100,
        outcomes: [true, true, true, true, true, true],
      }),
      'name-note:6:0': card('name-note', 6, 0, {
        stabilityDays: 18,
        daysAgo: 1,
        reps: 6,
        lapses: 0,
        ewmaResponseMs: 1250,
        outcomes: [true, true, true, true, true, true],
      }),
      'find-fret:6:12': card('find-fret', 6, 12, {
        stabilityDays: 20,
        daysAgo: 1,
        reps: 6,
        lapses: 0,
        ewmaResponseMs: 1150,
        outcomes: [true, true, true, true, true, true],
      }),
      'name-note:6:12': card('name-note', 6, 12, {
        stabilityDays: 16,
        daysAgo: 1,
        reps: 5,
        lapses: 0,
        ewmaResponseMs: 1350,
        outcomes: [true, true, true, true, true],
      }),
      'find-fret:6:5': card('find-fret', 6, 5, {
        stabilityDays: 6,
        daysAgo: 0.5,
        reps: 4,
        lapses: 0,
        ewmaResponseMs: 2100,
        outcomes: [true, true, true, true],
      }),
      'name-note:6:5': card('name-note', 6, 5, {
        stabilityDays: 5,
        daysAgo: 0.5,
        reps: 4,
        lapses: 0,
        ewmaResponseMs: 2300,
        outcomes: [true, true, true, true],
      }),
      'find-fret:6:3': card('find-fret', 6, 3, {
        stabilityDays: 2,
        daysAgo: 5,
        reps: 3,
        lapses: 1,
        ewmaResponseMs: 3200,
        outcomes: [true, false, true],
      }),
      'find-fret:5:5': card('find-fret', 5, 5, {
        stabilityDays: 2,
        daysAgo: 0.2,
        reps: 3,
        lapses: 0,
        ewmaResponseMs: 3400,
        outcomes: [true, true, true],
      }),
      'name-note:5:5': card('name-note', 5, 5, {
        stabilityDays: 2,
        daysAgo: 0.2,
        reps: 3,
        lapses: 0,
        ewmaResponseMs: 3600,
        outcomes: [true, true, true],
      }),
      'find-fret:4:5': card('find-fret', 4, 5, {
        stabilityDays: 0.5,
        daysAgo: 0.1,
        reps: 1,
        lapses: 1,
        ewmaResponseMs: 4200,
        outcomes: [false],
      }),
    },
    testedOutChapterIds: [],
    seenLessonChapterIds: [],
    totalSessionsCompleted: 0,
    updatedAtMs: now,
  };
}

test('displays Learn path and mastery heatmap, scopes chapters, drills weak spots, and resets progress', async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  const seed = buildSeededProgress();
  await page.addInitScript((payload) => {
    if (!window.sessionStorage.getItem('__fretdot_seeded')) {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify(payload),
      );
      window.sessionStorage.setItem('__fretdot_seeded', '1');
    }
    Math.random = () => 0.05;
  }, seed);

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(
    page.getByRole('region', { name: 'Fretboard mastery' }),
  ).toContainText('6/78 frets');
  await expect(
    page.getByRole('region', { name: 'Fretboard path' }).getByRole('listitem'),
  ).toHaveCount(11);

  const pathOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(pathOverflowX).toBe(false);

  await expect(page).toHaveScreenshot('learn-path.png', { fullPage: true });

  const isMobile = testInfo.project.name === 'mobile-portrait';
  if (isMobile) {
    await page.getByRole('button', { name: 'Heatmap' }).click();
  }

  const heatmapOverflow = await page.evaluate(() => ({
    x:
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(heatmapOverflow).toEqual({ x: false, y: false });

  await page
    .getByRole('button', { name: /String 6, fret 3, Learning, due for review/ })
    .click();
  await expect(
    page.getByRole('region', { name: 'Fret mastery details' }),
  ).toContainText('6th string · Fret 3');

  await expect(page).toHaveScreenshot('learn-heatmap.png', { fullPage: true });

  const heatmapFilterGroup = page.getByRole('group', {
    name: 'Heatmap skill filter',
  });
  await heatmapFilterGroup.getByRole('button', { name: 'Name' }).click();
  await expect(
    page.getByRole('button', { name: 'String 6, fret 3, Unseen' }),
  ).toBeVisible();
  await heatmapFilterGroup.getByRole('button', { name: 'Combined' }).click();

  if (isMobile) {
    await page.getByRole('button', { name: 'Path' }).click();
  }

  // Scope Chapter 01 on map, verify off-chapter fret dims, and clear scope pill.
  const firstChapter = page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem')
    .first();
  await firstChapter.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /String 6, fret 3, Learning/ }),
  ).toHaveAttribute('data-dimmed', 'true');
  await page.getByRole('button', { name: 'Show all frets on heatmap' }).click();
  await expect(
    page.getByRole('button', { name: /String 6, fret 3, Learning/ }),
  ).toHaveAttribute('data-dimmed', 'false');

  if (isMobile) {
    await page.getByRole('button', { name: 'Path' }).click();
  }

  // First Practice click on Chapter 01 opens Micro-Lesson without mutating prefs.
  const prefsBefore = await page.evaluate(() =>
    window.localStorage.getItem('fretdot:prefs:v1'),
  );
  await firstChapter
    .getByRole('button', { name: 'Practice', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'Chapter micro-lesson' }),
  ).toBeVisible();

  const lessonOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(lessonOverflowX).toBe(false);
  expect(
    await page.evaluate(() => window.localStorage.getItem('fretdot:prefs:v1')),
  ).toBe(prefsBefore);

  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('learn-lesson.png', { fullPage: true });

  // Interactive preview board updates preview chip.
  await page.getByRole('button', { name: 'String 6, fret 5' }).click();
  const lessonRegion = page.getByRole('region', {
    name: 'Chapter micro-lesson',
  });
  await expect(lessonRegion).toContainText('A');
  await expect(lessonRegion).toContainText('6th string · Fret 5');

  // Start guided session inside Learn tab without mutating prefs.
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(
    page.getByRole('region', { name: 'Guided session' }),
  ).toBeVisible();
  await expect(page.getByText('Block 1/2 · Find')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Learn' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    await page.evaluate(() => window.localStorage.getItem('fretdot:prefs:v1')),
  ).toBe(prefsBefore);

  const sessionOverflow = await page.evaluate(() => ({
    x:
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(sessionOverflow).toEqual({ x: false, y: false });

  await expect(page).toHaveScreenshot('learn-session.png', { fullPage: true });

  await page.getByRole('button', { name: 'End guided session' }).click();
  await expect(
    page.getByRole('region', { name: 'Fretboard path' }),
  ).toBeVisible();

  // Drill weak spots starts a guided weak-spot session inside Learn.
  await page.getByRole('button', { name: /Drill weak spots/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Weak-spot drill' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Learn' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'End guided session' }).click();

  // Two-step Reset progress clears stored history across reload.
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Reset progress' }).click();
  await dialog.getByRole('button', { name: 'Clear progress' }).click();
  await dialog.getByRole('button', { name: 'Close settings' }).click();

  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(
    page.getByRole('region', { name: 'Fretboard mastery' }),
  ).toContainText('0/78 frets');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('passes interleaved Chapter 3 Test-Out, shows summary card, and persists unlocked chapters across reload', async ({
  page,
}) => {
  const string6NaturalFrets: Record<string, number> = {
    E: 0,
    F: 1,
    G: 3,
    A: 5,
    B: 7,
    C: 8,
    D: 10,
  };
  const string6NoteByFret: Record<number, string> = {
    0: 'E',
    1: 'F',
    3: 'G',
    5: 'A',
    7: 'B',
    8: 'C',
    10: 'D',
    12: 'E',
  };

  await page.addInitScript(() => {
    Math.random = () => 0.15;
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await page.getByRole('button', { name: 'Learn' }).click();
  await page.evaluate(() => {
    let t = 1000;
    (
      window as unknown as { __advancePerf: (ms: number) => void }
    ).__advancePerf = (ms: number) => {
      t += ms;
    };
    performance.now = () => t;
  });

  const chapters = page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem');
  await chapters.nth(2).getByRole('button', { name: 'Test out' }).click();

  const banner = page.getByRole('region', { name: 'Guided session' });
  const promptRegion = page.getByRole('region', { name: 'Practice prompt' });
  await expect(banner).toContainText('Mixed · Find');

  const advancePerf = async (ms: number) => {
    await page.evaluate((delta) => {
      (
        window as unknown as { __advancePerf: (value: number) => void }
      ).__advancePerf(delta);
    }, ms);
  };

  const answerActivePrompt = async (
    deliberateMiss: boolean,
  ): Promise<'find-fret' | 'name-note'> => {
    const text = (await promptRegion.textContent()) ?? '';
    const findMatch = /Find ([A-G]) on the 6th string/.exec(text);
    if (findMatch) {
      const targetFret = string6NaturalFrets[findMatch[1]!]!;
      const buttonName =
        targetFret === 0 ? 'String 6, open' : `String 6, fret ${targetFret}`;
      await advancePerf(1200);
      if (deliberateMiss) {
        const wrongFret = targetFret === 1 ? 2 : 1;
        await page
          .getByRole('button', {
            name: `String 6, fret ${wrongFret}`,
            exact: true,
          })
          .click();
      }
      await page.getByRole('button', { name: buttonName, exact: true }).click();
      return 'find-fret';
    }
    const nameMatch = /Name note: 6th string · (Open|Fret (\d+))/.exec(text);
    if (nameMatch) {
      const fret = nameMatch[2] ? Number(nameMatch[2]) : 0;
      const noteLabel = string6NoteByFret[fret]!;
      await advancePerf(1200);
      if (deliberateMiss) {
        const wrongNote = noteLabel === 'E' ? 'F' : 'E';
        await page
          .getByRole('button', { name: wrongNote, exact: true })
          .click();
      }
      await page.getByRole('button', { name: noteLabel, exact: true }).click();
      return 'name-note';
    }
    throw new Error(`Unexpected prompt: ${text}`);
  };

  let prevMode: 'find-fret' | 'name-note' | null = null;
  let checkedNameOverflow = false;
  for (let i = 0; i < 10; i += 1) {
    const text = (await promptRegion.textContent()) ?? '';
    const curMode: 'find-fret' | 'name-note' = text.includes('Name note')
      ? 'name-note'
      : 'find-fret';
    if (prevMode !== null && curMode !== prevMode) {
      await expect(promptRegion.locator('.question-row')).toBeFocused();
    }
    if (curMode === 'name-note' && !checkedNameOverflow) {
      await expect(banner).toContainText('Mixed · Name');
      const nameSessionOverflow = await page.evaluate(() => ({
        x:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > window.innerHeight,
      }));
      expect(nameSessionOverflow).toEqual({ x: false, y: false });
      checkedNameOverflow = true;
    }
    prevMode = await answerActivePrompt(i === 0);
    if (i < 9) {
      await expect(
        banner.getByText(`${i + 1}/10`, { exact: true }),
      ).toBeVisible();
    }
  }
  expect(checkedNameOverflow).toBe(true);

  const summary = page.getByRole('region', { name: 'Session summary' });
  await expect(
    summary.getByRole('heading', { name: 'Chapter unlocked!' }),
  ).toBeVisible();
  await expect(summary).toContainText('Passed');
  await expect(summary).toContainText('9/10');
  await expect(summary).toContainText('90%');
  await expect(summary).toContainText('1.2 s');
  await expect(
    summary.getByRole('button', { name: 'Next: High E Mirror (1st)' }),
  ).toBeVisible();

  const summaryOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(summaryOverflowX).toBe(false);

  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('learn-summary.png', { fullPage: true });

  const pulsingMarkers = page.locator(
    '.marker[data-tone="correct"][data-pulse="true"]',
  );
  await expect(pulsingMarkers.first()).toBeVisible();
  const firstLevelUp = summary.locator('button.levelup-row').first();
  await firstLevelUp.click();
  await expect(firstLevelUp).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cell[data-selected="true"] .marker')).toHaveCount(
    1,
  );

  await summary.getByRole('button', { name: 'Back to Learn' }).click();
  const tuneUpHeading = page.getByRole('heading', { name: "Today's Tune-Up" });
  await expect(tuneUpHeading).toBeFocused();
  await expect(tuneUpHeading).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(80);
  const statusOf = (index: number) =>
    chapters.nth(index).locator('.status-badge');
  await expect(statusOf(2)).toHaveAttribute('data-status', 'familiar');
  await expect(statusOf(3)).toHaveAttribute('data-status', 'available');

  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(statusOf(2)).toHaveAttribute('data-status', 'familiar');
  await expect(statusOf(3)).toHaveAttribute('data-status', 'available');
});

test('keeps Learn heatmap sticky and viewport-capped on short desktop screens', async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'desktop',
    'Short desktop viewport check runs only in desktop project',
  );
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Learn' }).click();

  const metrics = await page.evaluate(() => {
    const stage = document.querySelector('.board-stage');
    return {
      overflowX:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      stageHeight: stage ? stage.getBoundingClientRect().height : 0,
      stagePosition: stage ? getComputedStyle(stage).position : null,
    };
  });
  expect(metrics.overflowX).toBe(false);
  expect(metrics.stageHeight).toBeLessThanOrEqual(680);
  expect(metrics.stagePosition).toBe('sticky');

  const checkSessionBounds = () =>
    page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        x:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > window.innerHeight,
        workspaceClipped: workspace.scrollHeight > workspace.clientHeight + 1,
        neckClipped: neck.scrollHeight > neck.clientHeight + 1,
        lastFretClipped: lastFret.bottom > window.innerHeight + 1,
      };
    });

  const firstChapter = page.locator('.chapter-card').first();
  await firstChapter
    .getByRole('button', { name: 'Practice', exact: true })
    .click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(
    page.getByRole('region', { name: 'Guided session' }),
  ).toBeVisible();
  expect(await checkSessionBounds()).toEqual({
    x: false,
    y: false,
    workspaceClipped: false,
    neckClipped: false,
    lastFretClipped: false,
  });

  await page.getByRole('button', { name: 'End guided session' }).click();
  await page
    .getByRole('group', { name: 'Session skill focus' })
    .getByRole('button', { name: 'Name' })
    .click();
  await firstChapter
    .getByRole('button', { name: 'Practice', exact: true })
    .click();
  await expect(
    page.getByRole('group', { name: 'Choose note name' }),
  ).toBeVisible();
  expect(await checkSessionBounds()).toEqual({
    x: false,
    y: false,
    workspaceClipped: false,
    neckClipped: false,
    lastFretClipped: false,
  });
});

test.describe('Learn es-MX layout', () => {
  test.use({ locale: 'es-MX' });

  test('renders Aprender, Mapa, Lección, and Sesión guiada cleanly without overflow', async ({
    page,
  }, testInfo) => {
    // Deterministic prompts and seeded progress/dailyPractice in browser timezone.
    const seed = buildSeededProgress();
    await page.addInitScript(
      (payload) => {
        const today = new Date();
        const key = (daysAgo: number) => {
          const d = new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate() - daysAgo,
            12,
            0,
            0,
            0,
          );
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        window.localStorage.setItem(
          'fretdot:progress:v1',
          JSON.stringify({
            ...payload,
            dailyPractice: {
              [key(0)]: 14,
              [key(2)]: 6,
              [key(5)]: 26,
            },
          }),
        );
        Math.random = () => 0.05;
      },
      {
        ...seed,
        unlockedChapterIds: [
          'fret-landmarks',
          'string-6-naturals',
          'string-1-mirror',
          'string-5-naturals',
          'string-4-octaves',
          'string-3-octaves',
          'string-2-naturals',
          'full-neck-naturals',
        ],
        seenLessonChapterIds: [],
      },
    );
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: 'Aprender' }).click();
    await expect(
      page.getByRole('region', { name: 'Dominio del diapasón' }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Calentamiento de hoy' }),
    ).toBeVisible();
    const rhythmEs = page.getByRole('region', { name: 'Ritmo de práctica' });
    await expect(rhythmEs).toContainText('3 días en los últimos 7');
    await expect(rhythmEs.locator('.rhythm-dot')).toHaveCount(28);
    await expect(
      page
        .getByRole('region', { name: 'Hitos de dominio' })
        .getByRole('listitem'),
    ).toHaveCount(6);

    const pathOverflowX = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(pathOverflowX).toBe(false);

    const isMobile = testInfo.project.name === 'mobile-portrait';
    if (isMobile) {
      await page
        .getByRole('button', { name: 'Mapa', exact: true })
        .first()
        .click();
    }

    const mapOverflowX = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(mapOverflowX).toBe(false);

    await page
      .getByRole('group', { name: 'Filtro de habilidad del mapa' })
      .getByRole('button', { name: 'Velocidad' })
      .click();
    await expect(
      page.getByRole('list', { name: 'Leyenda de velocidad de respuesta' }),
    ).toBeVisible();
    const crispEsCell = page.locator('button.cell[data-pos="6:0"]');
    await crispEsCell.click();
    await expect(
      page
        .getByRole('region', { name: 'Detalles de dominio del traste' })
        .locator('.speed-pill'),
    ).toHaveAttribute('data-speed', 'crisp');
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);

    if (isMobile) {
      await page.getByRole('button', { name: 'Camino' }).click();
    }

    await page
      .getByRole('region', { name: 'Calentamiento de hoy' })
      .getByRole('button', { name: 'Iniciar calentamiento' })
      .click();
    const esBanner = page.getByRole('region', { name: 'Sesión guiada' });
    await expect(
      esBanner.getByRole('heading', { name: 'Calentamiento de hoy' }),
    ).toBeVisible();
    await expect(esBanner).toContainText('0/16');
    await expect(esBanner.locator('.sweep-dot')).toHaveCount(6);
    const tuneUpEsOverflow = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        x:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > window.innerHeight,
        workspaceClipped: workspace.scrollHeight > workspace.clientHeight + 1,
        neckClipped: neck.scrollHeight > neck.clientHeight + 1,
        lastFretClipped: lastFret.bottom > window.innerHeight + 1,
      };
    });
    expect(tuneUpEsOverflow).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });
    await page
      .getByRole('button', { name: 'Salir de la sesión guiada' })
      .click();

    const firstChapter = page
      .getByRole('region', { name: 'Ruta del diapasón' })
      .getByRole('listitem')
      .first();
    await firstChapter
      .getByRole('button', { name: 'Lección', exact: true })
      .click();
    await expect(
      page.getByRole('region', { name: 'Microlección del capítulo' }),
    ).toBeVisible();

    const lessonOverflowX = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(lessonOverflowX).toBe(false);

    await page.getByRole('button', { name: 'Empezar práctica' }).click();
    await expect(
      page.getByRole('region', { name: 'Sesión guiada' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Mostrar respuesta' }).click();
    await expect(page.getByRole('button', { name: 'Siguiente' })).toBeFocused();

    const sessionOverflow = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        x:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > window.innerHeight,
        workspaceClipped: workspace.scrollHeight > workspace.clientHeight + 1,
        neckClipped: neck.scrollHeight > neck.clientHeight + 1,
        lastFretClipped: lastFret.bottom > window.innerHeight + 1,
      };
    });
    expect(sessionOverflow).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });
  });

  test('renders Mixto interleaved and Chapter 9 sweep controls in es-MX without overflow', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
            'full-neck-naturals',
          ],
          testedOutChapterIds: [],
          seenLessonChapterIds: [],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      Math.random = () => 0.1;
    });
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: 'Aprender' }).click();
    const orderGroup = page.getByRole('group', { name: 'Orden de la sesión' });
    await expect(orderGroup).toBeVisible();
    await orderGroup.getByRole('button', { name: 'Mixto' }).click();

    const ch1 = page
      .getByRole('region', { name: 'Ruta del diapasón' })
      .getByRole('listitem')
      .first();
    await ch1.getByRole('button', { name: 'Practicar' }).click();
    await page.getByRole('button', { name: 'Empezar práctica' }).click();
    const banner = page.getByRole('region', { name: 'Sesión guiada' });
    await expect(banner).toContainText('Mixto · Buscar');
    await page
      .getByRole('button', { name: 'Salir de la sesión guiada' })
      .click();

    const ch9 = page
      .getByRole('region', { name: 'Ruta del diapasón' })
      .getByRole('listitem')
      .nth(8);
    await ch9.getByRole('button', { name: 'Practicar' }).click();
    await page
      .getByRole('group', { name: 'Patrón de barrido' })
      .getByRole('button', { name: '4tas' })
      .click();
    await page
      .getByRole('group', { name: 'Dirección de cuerdas' })
      .getByRole('button', { name: '1→6' })
      .click();
    await page.getByRole('button', { name: 'Empezar práctica' }).click();
    await expect(banner).toContainText('4tas · Encuentra');
    await expect(banner).toContainText('(1→6)');
    const checkOverflow = () =>
      page.evaluate(() => {
        const workspace = document.querySelector('.workspace')!;
        const neck = document.querySelector('.neck')!;
        const lastFret = document
          .querySelector('button[data-pos="6:12"]')!
          .getBoundingClientRect();
        return {
          x:
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth,
          y: document.documentElement.scrollHeight > window.innerHeight,
          workspaceClipped: workspace.scrollHeight > workspace.clientHeight + 1,
          neckClipped: neck.scrollHeight > neck.clientHeight + 1,
          lastFretClipped: lastFret.bottom > window.innerHeight + 1,
        };
      });
    expect(await checkOverflow()).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });

    await page
      .getByRole('button', { name: 'Salir de la sesión guiada' })
      .click();
    await ch9.getByRole('button', { name: 'Lección', exact: true }).click();
    await page
      .getByRole('group', { name: 'Patrón de barrido' })
      .getByRole('button', { name: 'Sin patrón' })
      .click();
    await page
      .getByRole('group', { name: 'Dirección de cuerdas' })
      .getByRole('button', { name: 'Aleatorio' })
      .click();
    await page.getByRole('button', { name: 'Empezar práctica' }).click();
    await expect(banner).toContainText('Barrido sin patrón (Aleatorio)');
    expect(await checkOverflow()).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });
  });
});

test('shows Needs Name imbalance pill on HeatmapInspector and keeps Guided Name reveal unclipped', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'fretdot:progress:v1',
      JSON.stringify({
        version: 1,
        cards: {
          'find-fret:6:5': {
            key: 'find-fret:6:5',
            mode: 'find-fret',
            position: { stringNumber: 6, fret: 5 },
            stabilityDays: 5,
            difficulty: 5,
            lastReviewMs: Date.now(),
            reps: 2,
            lapses: 0,
            ewmaResponseMs: 3_500,
            recentOutcomes: [true, true],
          },
        },
        testedOutChapterIds: [],
        unlockedChapterIds: [],
        seenLessonChapterIds: [],
        totalSessionsCompleted: 0,
        updatedAtMs: Date.now(),
      }),
    );
    Math.random = () => 0.05;
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await page.getByRole('button', { name: 'Learn' }).click();
  if (testInfo.project.name === 'mobile-portrait') {
    await page.getByRole('button', { name: 'Heatmap' }).click();
  }
  await page.getByRole('button', { name: /String 6, fret 5/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Fret mastery details' })
      .getByText('Needs Name'),
  ).toBeVisible();

  if (testInfo.project.name === 'mobile-portrait') {
    await page.getByRole('button', { name: 'Path' }).click();
  }
  await page
    .getByRole('group', { name: 'Session skill focus' })
    .getByRole('button', { name: 'Name' })
    .click();
  await page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem')
    .first()
    .locator('.practice-btn')
    .click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();
  const neckClipped = await page.evaluate(() => {
    const neck = document.querySelector('.neck')!;
    const lastFret = document
      .querySelector('button[data-pos="6:12"]')!
      .getBoundingClientRect();
    return {
      neckY: neck.scrollHeight > neck.clientHeight + 1,
      lastFretY: lastFret.bottom > window.innerHeight + 1,
    };
  });
  expect(neckClipped).toEqual({ neckY: false, lastFretY: false });
});

test.describe('Guided Name es-MX + Solfège wrapped hint layout', () => {
  test.use({ locale: 'es-MX' });

  test('keeps wrapped G–B shift hint and Ver ancla unclipped on mobile and desktop', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {},
          testedOutChapterIds: [],
          unlockedChapterIds: [
            'fret-landmarks',
            'string-6-naturals',
            'string-1-mirror',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'string-2-naturals',
          ],
          seenLessonChapterIds: ['string-2-naturals'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      // 0.65 * 8 = 5.2 -> index 5 of NATURAL_POSITIONS([2]) -> 2:8 (G).
      Math.random = () => 0.65;
    });

    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: 'Solfeo' }).click();
    await page.getByRole('button', { name: 'Aprender' }).click();
    await page
      .getByRole('group', { name: 'Enfoque de la sesión' })
      .getByRole('button', { name: 'Nombrar' })
      .click();
    await page
      .getByRole('region', { name: 'Ruta del diapasón' })
      .getByRole('listitem')
      .nth(7)
      .locator('.practice-btn')
      .click();

    const prompt = page.getByRole('region', { name: 'Ejercicio de práctica' });
    await expect(prompt).toContainText('Nombra la nota: Cuerda 2 · Traste 8');

    // Two misses trigger both the wrapped Sol–Si G–B shift hint and Ver ancla.
    await page.getByRole('button', { name: 'Do', exact: true }).click();
    await expect(prompt).toContainText(
      'salto Sol–Si (+3 trastes) desde la Cuerda 4 · Traste 5',
    );
    await page.getByRole('button', { name: 'Re', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Ver ancla' })).toBeVisible();

    const overflow = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        docX:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        docY: document.documentElement.scrollHeight > window.innerHeight,
        workspaceY: workspace.scrollHeight > workspace.clientHeight + 1,
        neckY: neck.scrollHeight > neck.clientHeight + 1,
        lastFretClipped: lastFret.bottom > window.innerHeight + 1,
      };
    });
    expect(overflow).toEqual({
      docX: false,
      docY: false,
      workspaceY: false,
      neckY: false,
      lastFretClipped: false,
    });
  });
});

test('migrates legacy v0.5.0 progress cleanly and runs Chapter 9 sweep controls without overflow', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('__fretdot_migration_seeded')) {
      window.sessionStorage.setItem('__fretdot_migration_seeded', '1');
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          version: 1,
          cards: {
            'find-fret:6:5': {
              key: 'find-fret:6:5',
              mode: 'find-fret',
              position: { stringNumber: 6, fret: 5 },
              stabilityDays: 5,
              difficulty: 5,
              lastReviewMs: Date.now(),
              reps: 2,
              lapses: 0,
              ewmaResponseMs: 2_500,
              recentOutcomes: [true, true],
            },
          },
          unlockedChapterIds: [
            'open-landmarks',
            'string-6-naturals',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'strings-2-1-naturals',
            'full-neck-naturals',
          ],
          testedOutChapterIds: ['open-landmarks'],
          seenLessonChapterIds: ['open-landmarks', 'strings-2-1-naturals'],
          totalSessionsCompleted: 3,
          updatedAtMs: Date.now(),
        }),
      );
    }
    Math.random = () => 0.1;
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  const expectedMigratedShape = (migrated: Record<string, unknown>) => {
    const cards = migrated.cards as Record<string, unknown>;
    expect(cards['find-fret:6:5']).toBeTruthy();
    expect(migrated.testedOutChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
    ]);
    expect(migrated.seenLessonChapterIds).toEqual([
      'open-octaves',
      'fret-landmarks',
      'string-1-mirror',
      'string-2-naturals',
    ]);
    const unlocked = migrated.unlockedChapterIds as string[];
    expect(unlocked).not.toContain('open-landmarks');
    expect(unlocked).not.toContain('strings-2-1-naturals');
    expect(unlocked).not.toContain('open-octaves');
    expect(unlocked).toContain('fret-landmarks');
    expect(unlocked).toContain('string-1-mirror');
    expect(unlocked).toContain('string-2-naturals');
    expect(unlocked).toContain('full-neck-naturals');
    expect(migrated.totalSessionsCompleted).toBe(3);
  };

  const migrated = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('fretdot:progress:v1') ?? '{}'),
  );
  expectedMigratedShape(migrated);

  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  const afterReload = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('fretdot:progress:v1') ?? '{}'),
  );
  expectedMigratedShape(afterReload);

  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(
    page.getByRole('region', { name: 'Fretboard mastery' }),
  ).toContainText('1/78 frets');

  const pathOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(pathOverflowX).toBe(false);

  // Open Chapter 9 (index 8) micro-lesson, pick 4ths + 1->6, and start sweep session.
  const ch9Card = page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem')
    .nth(8);
  await ch9Card.getByRole('button', { name: 'Practice', exact: true }).click();
  await expect(
    page.getByRole('group', { name: 'Sweep pattern' }),
  ).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'String direction' }),
  ).toBeVisible();
  await page
    .getByRole('group', { name: 'Sweep pattern' })
    .getByRole('button', { name: '4ths' })
    .click();
  await page
    .getByRole('group', { name: 'String direction' })
    .getByRole('button', { name: '1→6' })
    .click();
  await page.getByRole('button', { name: 'Start session' }).click();

  const banner = page.getByRole('region', { name: 'Guided session' });
  await expect(banner).toContainText('Block 1/2 · Find');
  await expect(banner).toContainText('0/18');
  await expect(banner).toContainText('4ths · Find');
  await expect(banner).toContainText('(1→6)');

  const checkSweepOverflow = () =>
    page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        docX:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        docY: document.documentElement.scrollHeight > window.innerHeight,
        workspaceY: workspace.scrollHeight > workspace.clientHeight + 1,
        neckY: neck.scrollHeight > neck.clientHeight + 1,
        lastFretClipped: lastFret.bottom > window.innerHeight + 1,
      };
    });
  expect(await checkSweepOverflow()).toEqual({
    docX: false,
    docY: false,
    workspaceY: false,
    neckY: false,
    lastFretClipped: false,
  });

  // Return to hub and check Anti-pattern + Shuffle via Lesson.
  await page.getByRole('button', { name: 'End guided session' }).click();
  await ch9Card.getByRole('button', { name: 'Lesson', exact: true }).click();
  await page
    .getByRole('group', { name: 'Sweep pattern' })
    .getByRole('button', { name: 'Anti-pattern' })
    .click();
  await page
    .getByRole('group', { name: 'String direction' })
    .getByRole('button', { name: 'Shuffle' })
    .click();
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(banner).toContainText('Anti-pattern sweep (Shuffle)');
  await expect(banner.locator('.sweep-dot')).toHaveCount(6);
  expect(await checkSweepOverflow()).toEqual({
    docX: false,
    docY: false,
    workspaceY: false,
    neckY: false,
    lastFretClipped: false,
  });
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('supports Today Tune-Up, Speed Heatmap, rhythm grid, and milestones while keeping Free Play uncluttered', async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const seed = buildSeededProgress();
  await page.addInitScript(
    (payload) => {
      const today = new Date();
      const key = (daysAgo: number) => {
        const d = new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() - daysAgo,
          12,
          0,
          0,
          0,
        );
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      window.localStorage.setItem(
        'fretdot:progress:v1',
        JSON.stringify({
          ...payload,
          dailyPractice: {
            [key(0)]: 14,
            [key(2)]: 6,
            [key(5)]: 26,
          },
        }),
      );
      Math.random = () => 0.1;
    },
    {
      ...seed,
      unlockedChapterIds: [
        'fret-landmarks',
        'string-6-naturals',
        'string-1-mirror',
        'string-5-naturals',
        'string-4-octaves',
        'string-3-octaves',
        'string-2-naturals',
        'full-neck-naturals',
      ],
    },
  );

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  // Free Play remains uncluttered (no gamification cards).
  await expect(
    page.getByRole('region', { name: "Today's Tune-Up" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Practice rhythm' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Craft milestones' }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Learn' }).click();

  const rhythm = page.getByRole('region', { name: 'Practice rhythm' });
  await expect(rhythm).toContainText('3 days in the last 7');
  await expect(rhythm.locator('.rhythm-dot')).toHaveCount(28);

  const milestones = page.getByRole('region', { name: 'Craft milestones' });
  await expect(milestones.getByRole('listitem')).toHaveCount(6);

  const pathOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(pathOverflowX).toBe(false);

  // Speed Heatmap toggle shows speed legend, data-speed cells, and speed pill in inspector.
  const isMobile = testInfo.project.name === 'mobile-portrait';
  if (isMobile) {
    await page.getByRole('button', { name: 'Heatmap' }).click();
  }
  await page
    .getByRole('group', { name: 'Heatmap skill filter' })
    .getByRole('button', { name: 'Speed' })
    .click();
  await expect(
    page.getByRole('list', { name: 'Recall speed legend' }),
  ).toBeVisible();
  const crispCell = page.locator('button.cell[data-pos="6:0"]');
  await expect(crispCell).toHaveAttribute('data-speed', 'crisp');
  await crispCell.click();
  await expect(
    page
      .getByRole('region', { name: 'Fret mastery details' })
      .locator('.speed-pill'),
  ).toHaveAttribute('data-speed', 'crisp');

  const speedOverflow = await page.evaluate(() => ({
    x:
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(speedOverflow).toEqual({ x: false, y: false });

  // Launch Today's Tune-Up and verify zero overflow and clean exit.
  if (isMobile) {
    await page.getByRole('button', { name: 'Path' }).click();
  }
  await page
    .getByRole('region', { name: "Today's Tune-Up" })
    .getByRole('button', { name: 'Start tune-up' })
    .click();
  const banner = page.getByRole('region', { name: 'Guided session' });
  await expect(
    banner.getByRole('heading', { name: "Today's Tune-Up" }),
  ).toBeVisible();
  await expect(banner).toContainText('0/16');
  await expect(banner.locator('.sweep-dot')).toHaveCount(6);

  const tuneUpOverflow = await page.evaluate(() => {
    const workspace = document.querySelector('.workspace')!;
    const neck = document.querySelector('.neck')!;
    const lastFret = document
      .querySelector('button[data-pos="6:12"]')!
      .getBoundingClientRect();
    return {
      x:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight > window.innerHeight,
      workspaceClipped: workspace.scrollHeight > workspace.clientHeight + 1,
      neckClipped: neck.scrollHeight > neck.clientHeight + 1,
      lastFretClipped: lastFret.bottom > window.innerHeight + 1,
    };
  });
  expect(tuneUpOverflow).toEqual({
    x: false,
    y: false,
    workspaceClipped: false,
    neckClipped: false,
    lastFretClipped: false,
  });

  await page.getByRole('button', { name: 'End guided session' }).click();
  await expect(
    page.getByRole('region', { name: "Today's Tune-Up" }),
  ).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('avoids overlap, clipping, and stat label truncation at 320–375px in en-US and es-MX', async ({
  browser,
  baseURL,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'mobile-portrait',
    'Narrow phone viewport check runs only in mobile-portrait project',
  );

  const seed = buildSeededProgress();
  for (const width of [320, 360, 375] as const) {
    for (const locale of ['en-US', 'es-MX'] as const) {
      const label = `${width}px ${locale}`;
      const context = await browser.newContext({
        baseURL,
        locale,
        viewport: { width, height: 640 },
      });
      try {
        const page = await context.newPage();
        await page.addInitScript((payload) => {
          window.localStorage.setItem(
            'fretdot:progress:v1',
            JSON.stringify(payload),
          );
        }, seed);
        await page.goto('/');
        await page.evaluate(() => document.fonts.ready);

        // Free Play: topbar non-overlap, audio controls grouping, mute button inside viewport.
        const freePlayMetrics = await page.evaluate(() => {
          const brand = document
            .querySelector('.brand')!
            .getBoundingClientRect();
          const pill = document
            .querySelector('.version-pill')!
            .getBoundingClientRect();
          const actions = document
            .querySelector('.topbar-actions')!
            .getBoundingClientRect();
          const seg = document
            .querySelector('.audio-controls .segmented')!
            .getBoundingClientRect();
          const mute = document
            .querySelector('.audio-controls .mute-btn')!
            .getBoundingClientRect();
          return {
            scrollWidth: document.documentElement.scrollWidth,
            brandRight: brand.right,
            pillWidth: pill.width,
            pillRight: pill.right,
            actionsLeft: actions.left,
            actionsRight: actions.right,
            muteRight: mute.right,
            audioGap: mute.left - seg.right,
          };
        });
        expect(freePlayMetrics.scrollWidth, label).toBeLessThanOrEqual(width);
        expect(freePlayMetrics.brandRight, label).toBeLessThanOrEqual(
          freePlayMetrics.actionsLeft + 0.5,
        );
        if (freePlayMetrics.pillWidth > 0) {
          expect(freePlayMetrics.pillRight, label).toBeLessThanOrEqual(
            freePlayMetrics.actionsLeft + 0.5,
          );
        }
        expect(freePlayMetrics.actionsRight, label).toBeLessThanOrEqual(
          width + 0.5,
        );
        expect(freePlayMetrics.muteRight, label).toBeLessThanOrEqual(
          width + 0.5,
        );
        expect(freePlayMetrics.audioGap, label).toBeLessThanOrEqual(12);

        // UpdateToast: temporarily reveal popover and verify actions do not clip.
        const toastMetrics = await page.evaluate(() => {
          const toast = document.querySelector<HTMLElement>('.toast')!;
          const prevOpen = toast.getAttribute('data-open');
          toast.setAttribute('data-open', 'true');
          const toastRect = toast.getBoundingClientRect();
          const buttons = toast.querySelectorAll('button');
          const lastBtnRect =
            buttons[buttons.length - 1]!.getBoundingClientRect();
          const metrics = {
            scrollWidth: toast.scrollWidth,
            clientWidth: toast.clientWidth,
            toastRight: toastRect.right,
            lastBtnRight: lastBtnRect.right,
          };
          if (prevOpen !== null) {
            toast.setAttribute('data-open', prevOpen);
          } else {
            toast.removeAttribute('data-open');
          }
          return metrics;
        });
        expect(toastMetrics.scrollWidth, `${label} toast`).toBeLessThanOrEqual(
          toastMetrics.clientWidth + 1,
        );
        expect(toastMetrics.lastBtnRight, `${label} toast`).toBeLessThanOrEqual(
          toastMetrics.toastRight + 0.5,
        );

        // Learn Hub: no horizontal overflow and no stat label text truncation (Range width).
        await page
          .getByRole('button', {
            name: locale === 'es-MX' ? 'Aprender' : 'Learn',
          })
          .click();
        const learnMetrics = await page.evaluate(() => {
          const labels = Array.from(
            document.querySelectorAll('.stats-grid .stat-label'),
          ).map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const textWidth = range.getBoundingClientRect().width;
            const boxWidth = el.getBoundingClientRect().width;
            return {
              text: el.textContent?.trim() ?? '',
              textWidth,
              boxWidth,
            };
          });
          return {
            scrollWidth: document.documentElement.scrollWidth,
            labels,
          };
        });
        expect(learnMetrics.scrollWidth, `${label} learn`).toBeLessThanOrEqual(
          width,
        );
        for (const stat of learnMetrics.labels) {
          expect(
            stat.textWidth,
            `${label} stat label "${stat.text}" truncated`,
          ).toBeLessThanOrEqual(stat.boxWidth + 0.5);
        }

        // SettingsDialog: dialog fits viewport without horizontal overflow.
        await page
          .getByRole('button', {
            name: locale === 'es-MX' ? 'Ajustes' : 'Settings',
          })
          .click();
        const dialog = page.getByRole('dialog', {
          name: locale === 'es-MX' ? 'Ajustes' : 'Settings',
        });
        await expect(dialog).toBeVisible();
        const settingsMetrics = await page.evaluate(() => {
          const el = document.querySelector('dialog')!;
          return {
            dialogScrollWidth: el.scrollWidth,
            dialogClientWidth: el.clientWidth,
            docScrollWidth: document.documentElement.scrollWidth,
          };
        });
        expect(
          settingsMetrics.dialogScrollWidth,
          `${label} settings`,
        ).toBeLessThanOrEqual(settingsMetrics.dialogClientWidth + 1);
        expect(
          settingsMetrics.docScrollWidth,
          `${label} settings doc`,
        ).toBeLessThanOrEqual(width);
        await page
          .getByRole('button', {
            name: locale === 'es-MX' ? 'Cerrar ajustes' : 'Close settings',
          })
          .click();
      } finally {
        await context.close();
      }
    }
  }
});

test('renders locked chapter cards at full opacity with WCAG AA+ text contrast and distinct dashed styling', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Learn' }).click();

  const metrics = await page.evaluate(() => {
    const unlocked = document.querySelector<HTMLElement>(
      ".chapter-card:not([data-status='locked'])",
    );
    const lockedCards = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".chapter-card[data-status='locked']",
      ),
    );
    if (!unlocked || lockedCards.length < 2) {
      throw new Error('Expected at least 1 unlocked and 2 locked chapters.');
    }
    const locked = lockedCards[0]!;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    const compositeRgb = (
      ...layers: string[]
    ): readonly [number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      for (const layer of layers) {
        ctx.fillStyle = layer;
        ctx.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!] as const;
    };

    const luminance = ([r, g, b]: readonly [number, number, number]) => {
      const linear = [r, g, b].map((channel) => {
        const s = channel / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
    };

    const contrastRatio = (
      fg: readonly [number, number, number],
      bg: readonly [number, number, number],
    ) => {
      const l1 = luminance(fg);
      const l2 = luminance(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const rootBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const unlockedStyle = getComputedStyle(unlocked);
    const unlockedHeadingStyle = getComputedStyle(
      unlocked.querySelector('h3')!,
    );
    const lockedStyle = getComputedStyle(locked);
    const lockedHeading = locked.querySelector('h3')!;
    const lockedSub = locked.querySelector('.chapter-sub')!;
    const lockedMeterRatio = locked.querySelector('.meter-ratio')!;
    const lockedNote = locked.querySelector('.locked-note')!;
    const lockedBadge = locked.querySelector('.status-badge')!;
    const lockedTestOut = locked.querySelector('.testout-btn')!;
    const lockedTrack = locked.querySelector('.meter-track')!;

    const baseBg = [rootBg, bodyBg, lockedStyle.backgroundColor];
    const cardBgRgb = compositeRgb(...baseBg);
    const contrast = (el: Element, includeOwnBg: boolean) => {
      const elStyle = getComputedStyle(el);
      const bgLayers = includeOwnBg
        ? [...baseBg, elStyle.backgroundColor]
        : baseBg;
      const bgRgb = compositeRgb(...bgLayers);
      const fgRgb = compositeRgb(...bgLayers, elStyle.color);
      return contrastRatio(fgRgb, bgRgb);
    };

    const trackStyle = getComputedStyle(lockedTrack);
    return {
      opacity: lockedStyle.opacity,
      borderTopStyle: lockedStyle.borderTopStyle,
      lockedBg: lockedStyle.backgroundColor,
      unlockedBg: unlockedStyle.backgroundColor,
      lockedHeadingColor: getComputedStyle(lockedHeading).color,
      unlockedHeadingColor: unlockedHeadingStyle.color,
      cardRgbDistinct:
        JSON.stringify(cardBgRgb) !==
        JSON.stringify(
          compositeRgb(rootBg, bodyBg, unlockedStyle.backgroundColor),
        ),
      trackBorderStyle: trackStyle.borderTopStyle,
      trackBorderWidth: Number.parseFloat(trackStyle.borderTopWidth),
      contrasts: {
        heading: contrast(lockedHeading, false),
        sub: contrast(lockedSub, false),
        meterRatio: contrast(lockedMeterRatio, false),
        lockedNote: contrast(lockedNote, false),
        statusBadge: contrast(lockedBadge, true),
        testOutBtn: contrast(lockedTestOut, true),
      },
    };
  });

  expect(metrics.opacity).toBe('1');
  expect(metrics.borderTopStyle).toBe('dashed');
  expect(metrics.lockedBg).not.toBe(metrics.unlockedBg);
  expect(metrics.cardRgbDistinct).toBe(true);
  expect(metrics.lockedHeadingColor).not.toBe(metrics.unlockedHeadingColor);
  expect(metrics.trackBorderStyle).toBe('solid');
  expect(metrics.trackBorderWidth).toBeGreaterThanOrEqual(1);

  for (const [label, ratio] of Object.entries(metrics.contrasts)) {
    expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
  }

  // Selecting a locked chapter on the map keeps its dashed border and overrides border color.
  const lockedCards = page.locator(".chapter-card[data-status='locked']");
  const firstLocked = lockedCards.nth(0);
  await firstLocked.getByRole('button', { name: 'Map' }).click();
  await expect(firstLocked).toHaveAttribute('data-selected', 'true');

  const selectionStyles = await page.evaluate(() => {
    const [first, second] = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".chapter-card[data-status='locked']",
      ),
    );
    const firstStyle = getComputedStyle(first!);
    const secondStyle = getComputedStyle(second!);
    return {
      firstBorderStyle: firstStyle.borderTopStyle,
      firstBorderColor: firstStyle.borderTopColor,
      secondBorderColor: secondStyle.borderTopColor,
    };
  });
  expect(selectionStyles.firstBorderStyle).toBe('dashed');
  expect(selectionStyles.firstBorderColor).not.toBe(
    selectionStyles.secondBorderColor,
  );

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
