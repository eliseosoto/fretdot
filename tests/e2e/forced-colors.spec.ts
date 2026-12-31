import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectKeyboardFocusRing(
  page: Page,
  target: Locator,
  neighbor: Locator,
  key: 'Tab' | 'Shift+Tab' | 'ArrowLeft' | 'ArrowDown',
  expectedOffset = '2px',
): Promise<void> {
  await neighbor.focus();
  await page.keyboard.press(key);
  await expect(target).toBeFocused();
  const styles = await target.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
      outlineOffset: cs.outlineOffset,
    };
  });
  expect(styles).toEqual({
    focusVisible: true,
    outlineStyle: 'solid',
    outlineWidth: '2px',
    outlineOffset: expectedOffset,
  });
}

test('preserves focus-visible rings and semantic styling in forced-colors mode', async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  // 1. Free Play pressed controls, focus rings, and disabled Clear button.
  await expectKeyboardFocusRing(
    page,
    page.getByRole('button', { name: 'EN', exact: true }),
    page.getByRole('button', { name: 'Solfège', exact: true }),
    'Shift+Tab',
  );
  await expectKeyboardFocusRing(
    page,
    page.getByRole('button', { name: 'Free Play', exact: true }),
    page.getByRole('button', { name: 'Learn', exact: true }),
    'Tab',
  );
  await expectKeyboardFocusRing(
    page,
    page.getByRole('button', { name: 'Explore', exact: true }),
    page.getByRole('button', { name: 'Find', exact: true }),
    'Shift+Tab',
  );
  await expectKeyboardFocusRing(
    page,
    page.getByRole('button', { name: 'Pluck', exact: true }),
    page.getByRole('button', { name: 'Tone', exact: true }),
    'Shift+Tab',
  );

  const exploreVsFind = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('.mode-btn'));
    const explore = buttons.find(
      (b) => b.getAttribute('aria-pressed') === 'true',
    );
    const find = buttons.find(
      (b) => b.getAttribute('aria-pressed') === 'false',
    );
    return {
      pressedBg: getComputedStyle(explore!).backgroundColor,
      unpressedBg: getComputedStyle(find!).backgroundColor,
    };
  });
  expect(exploreVsFind.pressedBg).not.toBe(exploreVsFind.unpressedBg);

  await page.locator('.mute-btn').click();
  await page.getByRole('button', { name: 'String 6, fret 5' }).click();
  const replayDisabledOpacity = await page.evaluate(
    () =>
      getComputedStyle(
        document.querySelector('.readout-actions .replay-btn:disabled')!,
      ).opacity,
  );
  expect(replayDisabledOpacity).toBe('1');
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.locator('.mute-btn').click();

  // 2. Settings dialog pressed engine card, disabled controls, and fret range.
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();

  await expectKeyboardFocusRing(
    page,
    dialog.locator(".engine-card[aria-pressed='true']"),
    dialog.locator(".engine-card[aria-pressed='false']"),
    'Shift+Tab',
  );

  const settingsStyles = await page.evaluate(() => {
    const activeCard = document.querySelector(
      ".engine-card[aria-pressed='true']",
    )!;
    const inactiveCard = document.querySelector(
      ".engine-card[aria-pressed='false']",
    )!;
    const activeBg = getComputedStyle(activeCard).backgroundColor;
    const activeTitleColor = getComputedStyle(
      activeCard.querySelector('.engine-title')!,
    ).color;
    return {
      activeBg,
      inactiveBg: getComputedStyle(inactiveCard).backgroundColor,
      activeTitleColor,
      resetProgressOpacity: getComputedStyle(
        document.querySelector('.reset-progress-btn:disabled')!,
      ).opacity,
    };
  });
  expect(settingsStyles.activeBg).not.toBe(settingsStyles.inactiveBg);
  expect(settingsStyles.activeTitleColor).not.toBe(settingsStyles.activeBg);
  expect(settingsStyles.resetProgressOpacity).toBe('1');

  // Toggle strings 2..6 (indices 1..5) off so one string stays locked/disabled.
  const stringBtns = dialog.locator('.string-btn');
  for (let i = 1; i < 6; i += 1) {
    await stringBtns.nth(i).click();
  }
  const lockedStringBtn = dialog.locator(
    ".string-btn[aria-pressed='true']:disabled",
  );
  await expect(lockedStringBtn).toHaveCount(1);
  const lockedStringStyles = await lockedStringBtn.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      opacity: cs.opacity,
      borderTopStyle: cs.borderTopStyle,
    };
  });
  expect(lockedStringStyles).toEqual({
    opacity: '1',
    borderTopStyle: 'dashed',
  });

  // Re-enable string at index 1 and set fret range 5–9.
  await stringBtns.nth(1).click();
  await dialog.getByLabel('From fret').selectOption('5');
  await dialog.getByLabel('To fret').selectOption('9');
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await expect(dialog).toBeHidden();

  // 3. Fretboard out-of-range overlay, active-string band, wrong/revealed markers, and cell focus ring.
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  const fretOutOfRange = await page.evaluate(() => {
    const row = document.querySelector('.fret-row[data-out-of-range="true"]')!;
    const num = document.querySelector('.fret-num[data-out-of-range="true"]')!;
    const band = document.querySelector('.active-string-band')!;
    const bandCs = getComputedStyle(band);
    return {
      overlayBg: getComputedStyle(row, '::after').backgroundColor,
      numOpacity: getComputedStyle(num).opacity,
      activeString: band.getAttribute('data-string'),
      bandBg: bandCs.backgroundColor,
      bandLeftStyle: bandCs.borderLeftStyle,
      bandRightStyle: bandCs.borderRightStyle,
      bandLeftWidth: Number.parseFloat(bandCs.borderLeftWidth),
      bandRightWidth: Number.parseFloat(bandCs.borderRightWidth),
    };
  });
  expect(fretOutOfRange.overlayBg).toMatch(/^rgba\(\d+,\s*\d+,\s*\d+,\s*0\)$/);
  expect(fretOutOfRange.numOpacity).toBe('1');
  expect(fretOutOfRange.activeString).toMatch(/^[1-6]$/);
  expect(fretOutOfRange.bandBg).toMatch(/^rgba\(\d+,\s*\d+,\s*\d+,\s*0\)$/);
  expect(fretOutOfRange.bandLeftStyle).toBe('dashed');
  expect(fretOutOfRange.bandRightStyle).toBe('dashed');
  expect(fretOutOfRange.bandLeftWidth).toBeGreaterThanOrEqual(1);
  expect(fretOutOfRange.bandRightWidth).toBeGreaterThanOrEqual(1);

  const activeStringNum = Number(fretOutOfRange.activeString);

  await expectKeyboardFocusRing(
    page,
    page.locator(`button.cell[data-pos="${activeStringNum}:6"]`),
    page.locator(`button.cell[data-pos="${activeStringNum}:5"]`),
    'ArrowDown',
    '-3px',
  );

  await page.getByRole('button', { name: 'Explore', exact: true }).click();
  await expectKeyboardFocusRing(
    page,
    page.getByRole('button', { name: 'String 6, fret 5' }),
    page.getByRole('button', { name: 'String 5, fret 5' }),
    'ArrowLeft',
    '-3px',
  );

  // 4. Learn Hub tracks, disabled weak-spot button, toggles, Heatmap filter, Micro-Lesson, and Guided Session.
  await page.getByRole('button', { name: 'Learn', exact: true }).click();
  const hubStyles = await page.evaluate(() => {
    const tierBar = getComputedStyle(document.querySelector('.tier-bar')!);
    const meterTrack = getComputedStyle(
      document.querySelector('.meter-track')!,
    );
    const weakBtn = getComputedStyle(
      document.querySelector('.weak-btn:disabled')!,
    );
    return {
      tierBorderStyle: tierBar.borderTopStyle,
      tierBorderWidth: Number.parseFloat(tierBar.borderTopWidth),
      meterBorderStyle: meterTrack.borderTopStyle,
      meterBorderWidth: Number.parseFloat(meterTrack.borderTopWidth),
      weakOpacity: weakBtn.opacity,
    };
  });
  expect(hubStyles.tierBorderStyle).toBe('solid');
  expect(hubStyles.tierBorderWidth).toBeGreaterThanOrEqual(1);
  expect(hubStyles.meterBorderStyle).toBe('solid');
  expect(hubStyles.meterBorderWidth).toBeGreaterThanOrEqual(1);
  expect(hubStyles.weakOpacity).toBe('1');

  const focusToggle = page.locator('.focus-toggle').first();
  await expectKeyboardFocusRing(
    page,
    focusToggle.getByRole('button', { name: 'Both', exact: true }),
    focusToggle.getByRole('button', { name: 'Find', exact: true }),
    'Shift+Tab',
  );

  const isMobile = testInfo.project.name === 'mobile-portrait';
  if (isMobile) {
    await page.getByRole('button', { name: 'Heatmap', exact: true }).click();
  }
  const filterToggle = page.locator('.filter-toggle');
  await expectKeyboardFocusRing(
    page,
    filterToggle.getByRole('button', { name: 'Combined', exact: true }),
    filterToggle.getByRole('button', { name: 'Find', exact: true }),
    'Shift+Tab',
  );

  if (isMobile) {
    await page.getByRole('button', { name: 'Path', exact: true }).click();
  }
  await page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem')
    .first()
    .getByRole('button', { name: 'Practice', exact: true })
    .click();

  const lessonHeading = page.locator('.lesson-card h2[data-focus-target]');
  await expect(lessonHeading).toBeFocused();
  const lessonStyles = await page.evaluate(() => {
    const heading = getComputedStyle(
      document.querySelector('.lesson-card h2[data-focus-target]')!,
    );
    const anchorDot = getComputedStyle(
      document.querySelector(".role-dot[data-role='anchor']")!,
    );
    const octaveDot = getComputedStyle(
      document.querySelector(".role-dot[data-role='octave']")!,
    );
    const startBtn = getComputedStyle(document.querySelector('.start-btn')!);
    return {
      headingOutlineStyle: heading.outlineStyle,
      anchorBorderStyle: anchorDot.borderTopStyle,
      anchorBorderWidth: anchorDot.borderTopWidth,
      octaveBorderStyle: octaveDot.borderTopStyle,
      startBorderWidth: startBtn.borderTopWidth,
    };
  });
  expect(lessonStyles).toEqual({
    headingOutlineStyle: 'none',
    anchorBorderStyle: 'solid',
    anchorBorderWidth: '2px',
    octaveBorderStyle: 'dotted',
    startBorderWidth: '2px',
  });

  await page
    .getByRole('button', { name: 'Start session', exact: true })
    .click();
  const sessionTrack = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.progress-track')!);
    return {
      borderStyle: cs.borderTopStyle,
      borderWidth: Number.parseFloat(cs.borderTopWidth),
    };
  });
  expect(sessionTrack.borderStyle).toBe('solid');
  expect(sessionTrack.borderWidth).toBeGreaterThanOrEqual(1);

  // Verify wrong × (dashed) and revealed target ring (double) side-by-side inside the active Find session.
  const guidedBand = page.locator('.active-string-band');
  await expect(guidedBand).toBeVisible();
  const guidedStringNum = Number(await guidedBand.getAttribute('data-string'));
  const promptText =
    (await page
      .getByRole('region', { name: 'Practice prompt' })
      .textContent()) ?? '';
  const noteMatch = /Find ([A-G](?:#|♭)?) on the/.exec(promptText);
  const targetNote = noteMatch?.[1] ?? '';
  const openPitchClasses: Record<number, number> = {
    6: 4,
    5: 9,
    4: 2,
    3: 7,
    2: 11,
    1: 4,
  };
  const pitchByName: Record<string, number> = {
    C: 0,
    'C#': 1,
    'D♭': 1,
    D: 2,
    'D#': 3,
    'E♭': 3,
    E: 4,
    F: 5,
    'F#': 6,
    'G♭': 6,
    G: 7,
    'G#': 8,
    'A♭': 8,
    A: 9,
    'A#': 10,
    'B♭': 10,
    B: 11,
  };
  const targetPc = pitchByName[targetNote];
  const wrongFret = [1, 2, 3, 4, 5].find(
    (fret) =>
      ((openPitchClasses[guidedStringNum] ?? 0) + fret) % 12 !== targetPc,
  )!;

  await page
    .locator(`button.cell[data-pos="${guidedStringNum}:${wrongFret}"]`)
    .click();
  await expect(
    page.locator(
      `button.cell[data-pos="${guidedStringNum}:${wrongFret}"] .marker[data-tone="wrong"] .marker-cross`,
    ),
  ).toBeVisible();
  const wrongOnlyBorder = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('.marker[data-tone="wrong"]')!)
        .borderTopStyle,
  );
  expect(wrongOnlyBorder).toBe('dashed');

  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(
    page.locator('.marker[data-tone="wrong"] .marker-cross'),
  ).toBeVisible();
  await expect(page.locator('.marker[data-tone="revealed"]')).toBeVisible();
  const markerStyles = await page.evaluate(() => {
    const wrongCs = getComputedStyle(
      document.querySelector('.marker[data-tone="wrong"]')!,
    );
    const revealedCs = getComputedStyle(
      document.querySelector('.marker[data-tone="revealed"]')!,
    );
    const previewEl = document.querySelector('.marker[data-tone="preview"]');
    return {
      wrongBg: wrongCs.backgroundColor,
      wrongColor: wrongCs.color,
      wrongBorderStyle: wrongCs.borderTopStyle,
      wrongBorderWidth: wrongCs.borderTopWidth,
      wrongBorderColor: wrongCs.borderTopColor,
      revealedBg: revealedCs.backgroundColor,
      revealedColor: revealedCs.color,
      revealedBorderStyle: revealedCs.borderTopStyle,
      revealedBorderWidth: revealedCs.borderTopWidth,
      revealedBorderColor: revealedCs.borderTopColor,
      previewBorderStyle: previewEl
        ? getComputedStyle(previewEl).borderTopStyle
        : null,
    };
  });
  expect(markerStyles.wrongBorderStyle).toBe('dashed');
  expect(markerStyles.wrongBorderWidth).toBe('2px');
  expect(markerStyles.wrongColor).not.toBe(markerStyles.wrongBg);
  expect(markerStyles.revealedBorderStyle).toBe('double');
  expect(markerStyles.revealedBorderWidth).toBe('3px');
  expect(markerStyles.revealedColor).not.toBe(markerStyles.revealedBg);
  expect(markerStyles.revealedBorderColor).not.toBe(
    markerStyles.wrongBorderColor,
  );
  if (markerStyles.previewBorderStyle !== null) {
    expect(markerStyles.previewBorderStyle).toBe('dashed');
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('keeps .meter-tick distinct over .meter-learning past 80% in forced-colors mode', async ({
  page,
}) => {
  const now = Date.now();
  const makeCard = (
    mode: 'find-fret' | 'name-note',
    stringNumber: number,
    fret: number,
  ) => ({
    key: `${mode}:${stringNumber}:${fret}`,
    mode,
    position: { stringNumber, fret },
    stabilityDays: 5,
    difficulty: 3.2,
    lastReviewMs: now - 60_000,
    reps: 1,
    lapses: 0,
    ewmaResponseMs: 1_200,
    recentOutcomes: [true],
  });
  const cards: Record<string, ReturnType<typeof makeCard>> = {};
  for (const pos of [
    [6, 0],
    [6, 12],
    [5, 0],
    [5, 12],
    [4, 0],
    [4, 12],
  ] as const) {
    cards[`find-fret:${pos[0]}:${pos[1]}`] = makeCard(
      'find-fret',
      pos[0],
      pos[1],
    );
    cards[`name-note:${pos[0]}:${pos[1]}`] = makeCard(
      'name-note',
      pos[0],
      pos[1],
    );
  }
  for (const pos of [
    [3, 0],
    [3, 12],
    [2, 0],
    [2, 12],
    [1, 0],
    [1, 12],
  ] as const) {
    cards[`find-fret:${pos[0]}:${pos[1]}`] = makeCard(
      'find-fret',
      pos[0],
      pos[1],
    );
  }

  await page.emulateMedia({ forcedColors: 'active' });
  await page.addInitScript(
    (payload) => {
      if (!window.sessionStorage.getItem('__fretdot_fc_seeded')) {
        window.localStorage.setItem(
          'fretdot:progress:v1',
          JSON.stringify(payload),
        );
        window.sessionStorage.setItem('__fretdot_fc_seeded', '1');
      }
    },
    {
      version: 1,
      cards,
      unlockedChapterIds: [],
      testedOutChapterIds: [],
      seenLessonChapterIds: ['open-octaves'],
      totalSessionsCompleted: 1,
      updatedAtMs: now,
    },
  );

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Learn', exact: true }).click();

  const firstCard = page
    .getByRole('region', { name: 'Fretboard path' })
    .getByRole('listitem')
    .first();
  await expect(firstCard.locator('.meter-learning')).toBeVisible();
  await expect(firstCard.locator('.meter-tick')).toBeVisible();

  const meterStyles = await firstCard.evaluate((el) => {
    const learning = getComputedStyle(el.querySelector('.meter-learning')!);
    const familiar = getComputedStyle(el.querySelector('.meter-familiar')!);
    const tick = getComputedStyle(el.querySelector('.meter-tick')!);
    return {
      learningBg: learning.backgroundColor,
      familiarBg: familiar.backgroundColor,
      tickBg: tick.backgroundColor,
      tickOpacity: tick.opacity,
      tickWidth: tick.width,
      tickBorderLeftStyle: tick.borderLeftStyle,
      tickBorderLeftWidth: tick.borderLeftWidth,
      tickBorderRightStyle: tick.borderRightStyle,
      tickBorderRightWidth: tick.borderRightWidth,
    };
  });
  expect(meterStyles.learningBg).not.toBe(meterStyles.tickBg);
  expect(meterStyles.learningBg).not.toBe(meterStyles.familiarBg);
  expect(meterStyles.tickOpacity).toBe('1');
  expect(meterStyles.tickWidth).toBe('4px');
  expect(meterStyles.tickBorderLeftStyle).toBe('solid');
  expect(meterStyles.tickBorderLeftWidth).toBe('1px');
  expect(meterStyles.tickBorderRightStyle).toBe('solid');
  expect(meterStyles.tickBorderRightWidth).toBe('1px');
});
