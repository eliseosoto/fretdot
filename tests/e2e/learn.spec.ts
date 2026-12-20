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

  await page.getByRole('button', { name: 'Name', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'String 6, fret 3, Unseen' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Combined', exact: true }).click();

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

  // Launching Practice on Chapter 01 sets an ephemeral focus banner without overwriting prefs.
  const prefsBefore = await page.evaluate(() =>
    window.localStorage.getItem('fretdot:prefs:v1'),
  );
  await firstChapter
    .getByRole('button', { name: 'Practice', exact: true })
    .click();
  await expect(page.getByText('Focus: Open Strings & Landmarks')).toBeVisible();
  const prefsAfterChapter = await page.evaluate(() =>
    window.localStorage.getItem('fretdot:prefs:v1'),
  );
  expect(prefsAfterChapter).toBe(prefsBefore);
  await page.getByRole('button', { name: 'Clear focus filter' }).click();

  await page.getByRole('button', { name: 'Learn' }).click();
  if (isMobile) {
    await page.getByRole('button', { name: 'Path' }).click();
  }

  // Drill weak spots transitions back to Free Play Find mode.
  await page.getByRole('button', { name: /Drill weak spots/ }).click();
  await expect(page.getByRole('button', { name: 'Free Play' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toBeVisible();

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

  test('renders Aprender and Mapa cleanly without horizontal overflow', async ({
    page,
  }, testInfo) => {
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

    if (testInfo.project.name === 'mobile-portrait') {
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
  });
});
