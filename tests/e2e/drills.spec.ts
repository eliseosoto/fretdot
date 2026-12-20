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
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Find G on the 6th string');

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

  await page.getByRole('button', { name: 'String 6, fret 3' }).click();
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Correct!');

  // Name the note: 6th string, fret 3 (G)
  await page.getByRole('button', { name: 'Name' }).click();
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
