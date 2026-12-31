import { expect, test } from '@playwright/test';

test('runs Find the fret and Name the note drills without scrolling', async ({
  page,
}) => {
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

  // Freeze randomness so prompts and screenshots are deterministic.
  await page.addInitScript(() => {
    Math.random = () => 0.05;
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  // Find the fret: index floor(0.05 * 78) = 3 -> 6th string, fret 3 (G)
  await expect(page.locator('.active-string-band')).toHaveCount(0);
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Find G on the 6th string');
  await expect(
    page.locator('.active-string-band[data-string="6"]'),
  ).toBeVisible();

  const noOverflowFind = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noOverflowFind).toBe(true);

  await expect(page).toHaveScreenshot('drill-find-fret.png', {
    fullPage: true,
  });

  await expect(
    page.getByRole('button', { name: 'String 5, fret 3' }),
  ).toBeDisabled();

  await page.getByRole('button', { name: 'String 6, fret 4' }).click();
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('try again');
  await expect(
    page.locator(
      'button[data-pos="6:4"] .marker[data-tone="wrong"] .marker-cross',
    ),
  ).toBeVisible();
  await expect(page.locator('.marker[data-tone="revealed"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'String 6, fret 3' }).click();
  // Assert atomically so CI load cannot stall between checks past the 850ms auto-advance.
  await page.waitForFunction(() => {
    const prompt = document.querySelector('[aria-label="Practice prompt"]');
    const wrongCross = document.querySelector(
      'button[data-pos="6:4"] .marker[data-tone="wrong"] .marker-cross',
    );
    const correct = document.querySelector(
      'button[data-pos="6:3"] .marker[data-tone="correct"]',
    );
    return (
      Boolean(prompt?.textContent?.includes('Correct!')) &&
      wrongCross !== null &&
      correct !== null
    );
  });

  // Name the note: 6th string, fret 3 (G)
  await page.getByRole('button', { name: 'Name' }).click();
  await expect(page.locator('.active-string-band')).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Name note: 6th string · Fret 3');
  await expect(
    page.getByRole('group', { name: 'Choose note name' }).getByRole('button'),
  ).toHaveCount(12);

  const noOverflowName = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noOverflowName).toBe(true);

  await expect(page).toHaveScreenshot('drill-name-note.png', {
    fullPage: true,
  });

  await page.getByRole('button', { name: 'Solfège' }).click();
  await expect(page.getByRole('button', { name: 'Sol# / La♭' })).toBeVisible();

  await page.getByRole('button', { name: 'Sol', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Correct! Sol');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('reveals answers with anchor hints and zero clipping in Find and Name modes', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.05;
  });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  const assertNoClip = async () => {
    const metrics = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        docX:
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
        docY: document.documentElement.scrollHeight <= window.innerHeight,
        workspaceY: workspace.scrollHeight <= workspace.clientHeight + 1,
        neckY: neck.scrollHeight <= neck.clientHeight + 1,
        lastFretVisible: lastFret.bottom <= window.innerHeight + 1,
      };
    });
    expect(metrics).toEqual({
      docX: true,
      docY: true,
      workspaceY: true,
      neckY: true,
      lastFretVisible: true,
    });
  };

  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: 'String 6, fret 4' }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();

  const prompt = page.getByRole('region', { name: 'Practice prompt' });
  await expect(prompt).toHaveAttribute('data-tone', 'revealed');
  await expect(prompt).toContainText('G · Fret 3 · near Fret 5 (A)');
  const nextBtn = page.getByRole('button', { name: 'Next' });
  await expect(nextBtn).toBeFocused();
  await expect(nextBtn).toHaveAttribute('aria-describedby', /.+/);
  await expect(
    page.locator(
      'button[data-pos="6:4"] .marker[data-tone="wrong"] .marker-cross',
    ),
  ).toBeVisible();
  await expect(
    page.locator('button[data-pos="6:3"] .marker[data-tone="revealed"]'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'String 6, fret 5, A, Anchor' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await assertNoClip();

  await page.getByRole('button', { name: 'Name' }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(prompt).toHaveAttribute('data-tone', 'revealed');
  await expect(
    page
      .getByRole('group', { name: 'Choose note name' })
      .locator('button[data-state="revealed"]'),
  ).toBeDisabled();
  await assertNoClip();
});

test('shows post-answer speed cue, structural error hints, and Show anchor nudge without clipping', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  const assertNoClip = async () => {
    const metrics = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace')!;
      const neck = document.querySelector('.neck')!;
      const lastFret = document
        .querySelector('button[data-pos="6:12"]')!
        .getBoundingClientRect();
      return {
        docX:
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
        docY: document.documentElement.scrollHeight <= window.innerHeight,
        workspaceY: workspace.scrollHeight <= workspace.clientHeight + 1,
        neckY: neck.scrollHeight <= neck.clientHeight + 1,
        lastFretVisible: lastFret.bottom <= window.innerHeight + 1,
      };
    });
    expect(metrics).toEqual({
      docX: true,
      docY: true,
      workspaceY: true,
      neckY: true,
      lastFretVisible: true,
    });
  };

  const prompt = page.getByRole('region', { name: 'Practice prompt' });

  // 1) Half-step E–F hint on 6:0 (tap 6:1 = F), then Solfège (Mi–Fa), then 2-miss Show anchor.
  await page.getByRole('button', { name: 'Find' }).click();
  await page
    .getByRole('button', { name: 'String 6, fret 1', exact: true })
    .click();
  await expect(prompt).toContainText('E–F is a half step (1 fret)');
  await assertNoClip();

  await page.getByRole('button', { name: 'Solfège' }).click();
  await expect(prompt).toContainText('Mi–Fa is a half step (1 fret)');
  await assertNoClip();

  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page
    .getByRole('button', { name: 'String 6, fret 3', exact: true })
    .click();
  const showAnchorBtn = page.getByRole('button', { name: 'Show anchor' });
  await expect(showAnchorBtn).toBeVisible();
  await assertNoClip();

  await showAnchorBtn.click();
  await expect(prompt).toHaveAttribute('data-tone', 'hint');
  await expect(prompt).toContainText('Anchor: Fret 5 (A)');
  await expect(prompt.locator('.question-row')).toBeFocused();
  await assertNoClip();

  // 2) Fast first-try answer in Name mode shows calm post-answer latency cue.
  await page.getByRole('button', { name: 'Name' }).click();
  await page.getByRole('button', { name: 'E', exact: true }).click();
  await expect(prompt).toContainText('Correct! E');
  await expect(prompt.locator('.latency-cue')).toBeVisible();
  await assertNoClip();
});

test('keeps active-string band and side-by-side wrong/revealed markers overlap-free at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 });
  // floor(0.058 * 78) = 4 -> 6th string, fret 4 (G# / Sol#; 0.058 < 0.5 chooses sharp)
  await page.addInitScript(() => {
    Math.random = () => 0.058;
  });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: 'String 6, fret 3' }).click();
  await page.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(
    page.locator('button[data-pos="6:4"] .marker[data-tone="revealed"]'),
  ).toHaveText('G#');

  const checkGeometry = async () => {
    const metrics = await page.evaluate(() => {
      const neck = document.querySelector('.neck')!.getBoundingClientRect();
      const band = document
        .querySelector('.active-string-band[data-string="6"]')!
        .getBoundingClientRect();
      const string5 = document
        .querySelectorAll('.string-line')[1]!
        .getBoundingClientRect();
      const fretNums = Array.from(
        document.querySelectorAll('.rail .fret-num'),
      ).map((el) => el.getBoundingClientRect());
      const wrong = document
        .querySelector('button[data-pos="6:3"] .marker[data-tone="wrong"]')!
        .getBoundingClientRect();
      const revealed = document
        .querySelector('button[data-pos="6:4"] .marker[data-tone="revealed"]')!
        .getBoundingClientRect();
      const preview = document
        .querySelector('button[data-pos="6:5"] .marker[data-tone="preview"]')!
        .getBoundingClientRect();

      const overlaps = (a: DOMRect, b: DOMRect) =>
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top;

      return {
        overflowX:
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
        bandInsideNeck: band.left >= neck.left && band.right <= neck.right,
        bandClearsRail: fretNums.every((num) => !overlaps(band, num)),
        bandClearsString5: band.right <= string5.left,
        wrongClearsRail: fretNums.every((num) => !overlaps(wrong, num)),
        revealedClearsRail: fretNums.every((num) => !overlaps(revealed, num)),
        previewClearsRail: fretNums.every((num) => !overlaps(preview, num)),
        wrongClearsString5: wrong.right <= string5.left,
        revealedClearsString5: revealed.right <= string5.left,
        previewClearsString5: preview.right <= string5.left,
        markersSeparate: !overlaps(wrong, revealed),
        anchorSeparate: !overlaps(revealed, preview),
      };
    });

    expect(metrics).toEqual({
      overflowX: false,
      bandInsideNeck: true,
      bandClearsRail: true,
      bandClearsString5: true,
      wrongClearsRail: true,
      revealedClearsRail: true,
      previewClearsRail: true,
      wrongClearsString5: true,
      revealedClearsString5: true,
      previewClearsString5: true,
      markersSeparate: true,
      anchorSeparate: true,
    });
  };

  await checkGeometry();

  // Verify widest 4-char Solfège accidental ('Sol#') keeps full clearance at 320px.
  await page.getByRole('button', { name: 'Solfège' }).click();
  await expect(
    page.locator('button[data-pos="6:4"] .marker[data-tone="revealed"]'),
  ).toHaveText('Sol#');
  await checkGeometry();
});
