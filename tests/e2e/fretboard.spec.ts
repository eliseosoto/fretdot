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

  await expect(page.locator('[role="status"]')).toHaveAttribute(
    'popover',
    'manual',
  );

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

  const rowHeight = await page
    .locator('.fret-row')
    .first()
    .evaluate((el) => el.getBoundingClientRect().height);
  expect(rowHeight).toBeGreaterThanOrEqual(28);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
