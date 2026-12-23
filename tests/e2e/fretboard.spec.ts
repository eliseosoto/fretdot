import { expect, test } from '@playwright/test';

test('plays notes via pluggable audio controls, toggles Solfège, and fits frets 0-12 without scrolling', async ({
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

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  const toast = page.locator('[popover="manual"]');
  await expect(toast).toHaveAttribute('role', 'region');
  await expect(toast).toHaveAttribute('aria-label', 'App update');
  expect(await toast.evaluate((el) => (el as HTMLElement).inert)).toBe(true);

  const updateStatus = page.locator(
    '.sr-only[role="status"][data-update-status]',
  );
  await expect(updateStatus).toHaveAttribute('aria-live', 'polite');
  await expect(updateStatus).toHaveAttribute('aria-atomic', 'true');
  await expect(updateStatus).not.toHaveAttribute('inert');
  await expect(updateStatus).toHaveText('');

  const fretboard = page.getByRole('group', { name: 'Guitar fretboard' });
  await expect(fretboard.getByRole('button')).toHaveCount(78);

  const noVerticalOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noVerticalOverflow).toBe(true);

  await page.getByRole('button', { name: 'String 6, fret 4' }).click();
  await expect(page.getByText('G# / A♭')).toBeVisible();
  await expect(page.getByText('6th string · Fret 4')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replay note' })).toBeVisible();

  await expect(page).toHaveScreenshot('fretboard-selected.png', {
    fullPage: true,
  });

  await page.getByRole('button', { name: 'Tone' }).click();
  await expect(page.getByRole('button', { name: 'Tone' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'Replay note' }).click();

  await page.getByRole('button', { name: 'Mute sound' }).click();
  await expect(
    page.getByRole('button', { name: 'Unmute sound' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Replay note' }),
  ).toBeDisabled();

  await page.getByRole('button', { name: 'Solfège' }).click();
  await expect(page.getByText('Sol# / La♭')).toBeVisible();

  await page.getByRole('button', { name: 'String 1, open' }).click();
  await expect(
    page.getByRole('region', { name: 'Selected note' }),
  ).toContainText('Mi');
  await expect(page.getByText('1st string · Open')).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('keeps fretboard usable on landscape mobile viewports in Name mode', async ({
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

  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Name' }).click();

  // Frets taper toward the body, so guard the smallest (highest) fret, and
  // check that the taper is monotonic.
  const rowHeights = await page
    .locator('.fret-row')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(rowHeights).toHaveLength(12);
  expect(Math.min(...rowHeights)).toBeGreaterThanOrEqual(24);
  for (let i = 1; i < rowHeights.length; i += 1) {
    expect(rowHeights[i]).toBeLessThanOrEqual((rowHeights[i - 1] ?? 0) + 0.5);
  }
  expect(rowHeights[0]).toBeGreaterThanOrEqual(28);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
