import { expect, test } from '@playwright/test';

test('persists Settings preferences across reload and filters drill range', async ({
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

  await page.addInitScript(() => {
    Math.random = () => 0.05;
  });

  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();

  await expect(page).toHaveScreenshot('settings-dialog.png', {
    fullPage: true,
  });

  await dialog.getByRole('button', { name: /Solfège/ }).click();
  await dialog.getByLabel('From fret').selectOption('5');
  await dialog.getByLabel('To fret').selectOption('9');
  await dialog.getByRole('button', { name: 'Natural' }).click();
  await dialog.getByRole('button', { name: /Clean Reference Tone/ }).click();
  await dialog.getByRole('button', { name: 'Sound on' }).click();
  await dialog.getByRole('button', { name: 'Close settings' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  // Verify persisted notation, audio engine, and mute state after reload.
  await expect(page.getByRole('button', { name: 'Solfège' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Tone' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Unmute sound' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // Verify Find mode uses persisted fret range and disables/dims frets outside 5-9.
  await page.getByRole('button', { name: 'Find' }).click();
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noOverflow).toBe(true);
  await expect(
    page.getByRole('button', { name: 'String 6, open' }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'String 6, fret 4' }),
  ).toBeDisabled();
  await expect(page.locator('.open-row[data-out-of-range="true"]')).toHaveCount(
    1,
  );
  await expect(page.locator('.fret-row[data-out-of-range="true"]')).toHaveCount(
    7,
  );

  // Reset defaults from Settings and verify restoration.
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Reset defaults' }).click();
  await dialog.getByRole('button', { name: 'Close settings' }).click();

  await expect(
    page.getByRole('button', { name: 'EN', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Pluck', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.fret-row[data-out-of-range="true"]')).toHaveCount(
    0,
  );

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
