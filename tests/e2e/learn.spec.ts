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
  ).toHaveCount(9);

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

test('passes Chapter 2 Test-Out, shows summary card, and persists unlocked chapters across reload', async ({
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
  await chapters.nth(1).getByRole('button', { name: 'Test out' }).click();

  const banner = page.getByRole('region', { name: 'Guided session' });
  const promptRegion = page.getByRole('region', { name: 'Practice prompt' });
  await expect(banner).toContainText('Block 1/2 · Find');

  const advancePerf = async (ms: number) => {
    await page.evaluate((delta) => {
      (
        window as unknown as { __advancePerf: (value: number) => void }
      ).__advancePerf(delta);
    }, ms);
  };

  const answerFindPrompt = async (deliberateMiss: boolean) => {
    const text = (await promptRegion.textContent()) ?? '';
    const match = /Find ([A-G]) on the 6th string/.exec(text);
    if (!match) {
      throw new Error(`Unexpected Find prompt: ${text}`);
    }
    const targetFret = string6NaturalFrets[match[1]!]!;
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
  };

  const answerNamePrompt = async () => {
    const text = (await promptRegion.textContent()) ?? '';
    const match = /Name note: 6th string · (Open|Fret (\d+))/.exec(text);
    if (!match) {
      throw new Error(`Unexpected Name prompt: ${text}`);
    }
    const fret = match[2] ? Number(match[2]) : 0;
    const noteLabel = string6NoteByFret[fret]!;
    await advancePerf(1200);
    await page.getByRole('button', { name: noteLabel, exact: true }).click();
  };

  for (let i = 0; i < 5; i += 1) {
    await answerFindPrompt(i === 0);
    await expect(
      banner.getByText(`${i + 1}/10`, { exact: true }),
    ).toBeVisible();
  }

  const continueBtn = page.getByRole('button', { name: 'Continue' });
  await expect(continueBtn).toBeVisible();
  await expect(continueBtn).toBeFocused();
  await continueBtn.click();
  await expect(continueBtn).toBeHidden();
  await expect(banner).toContainText('Block 2/2 · Name');
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Name note');

  const nameSessionOverflow = await page.evaluate(() => ({
    x:
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(nameSessionOverflow).toEqual({ x: false, y: false });

  for (let i = 0; i < 5; i += 1) {
    await answerNamePrompt();
    if (i < 4) {
      await expect(
        banner.getByText(`${i + 6}/10`, { exact: true }),
      ).toBeVisible();
    }
  }

  const summary = page.getByRole('region', { name: 'Session summary' });
  await expect(
    summary.getByRole('heading', { name: 'Chapter unlocked!' }),
  ).toBeVisible();
  await expect(summary).toContainText('Passed');
  await expect(summary).toContainText('9/10');
  await expect(summary).toContainText('90%');
  await expect(summary).toContainText('1.2 s');
  await expect(
    summary.getByRole('button', { name: 'Next: A String (5th)' }),
  ).toBeVisible();

  const summaryOverflowX = await page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
  expect(summaryOverflowX).toBe(false);

  await expect(page).toHaveScreenshot('learn-summary.png', { fullPage: true });

  await summary.getByRole('button', { name: 'Back to Learn' }).click();
  await expect(
    page.getByRole('heading', { name: 'Fretboard path' }),
  ).toBeFocused();
  const statusOf = (index: number) =>
    chapters.nth(index).locator('.status-badge');
  await expect(statusOf(1)).toHaveAttribute('data-status', 'familiar');
  await expect(statusOf(2)).toHaveAttribute('data-status', 'available');

  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Learn' }).click();
  await expect(statusOf(1)).toHaveAttribute('data-status', 'familiar');
  await expect(statusOf(2)).toHaveAttribute('data-status', 'available');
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
    };
  });
  expect(metrics.overflowX).toBe(false);
  expect(metrics.stageHeight).toBeLessThanOrEqual(680);
});

test.describe('Learn es-MX layout', () => {
  test.use({ locale: 'es-MX' });

  test('renders Aprender, Mapa, Lección, and Sesión guiada cleanly without overflow', async ({
    page,
  }, testInfo) => {
    // Deterministic prompts so the overflow check sees the same copy each run.
    await page.addInitScript(() => {
      Math.random = () => 0.05;
    });
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: 'Aprender' }).click();
    await expect(
      page.getByRole('region', { name: 'Dominio del diapasón' }),
    ).toBeVisible();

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

    if (isMobile) {
      await page.getByRole('button', { name: 'Camino' }).click();
    }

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
  await expect(page.getByText('Needs Name')).toBeVisible();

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
            'string-6-naturals',
            'string-5-naturals',
            'string-4-octaves',
            'string-3-octaves',
            'strings-2-1-naturals',
          ],
          seenLessonChapterIds: ['strings-2-1-naturals'],
          totalSessionsCompleted: 0,
          updatedAtMs: Date.now(),
        }),
      );
      // 0.35 * 16 = 5.6 -> index 5 of NATURAL_POSITIONS([2, 1]) -> 2:8 (G).
      Math.random = () => 0.35;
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
      .nth(5)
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
