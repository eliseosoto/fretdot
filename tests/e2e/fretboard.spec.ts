import { expect, test } from '@playwright/test';

test('selects frets, toggles Solfège notation, and fits frets 0-12 without scrolling', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);

  const fretboard = page.getByRole('group', { name: 'Guitar fretboard' });
  await expect(fretboard.getByRole('button')).toHaveCount(78);

  const noVerticalOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noVerticalOverflow).toBe(true);

  await page.getByRole('button', { name: 'String 6, fret 4' }).click();
  await expect(page.getByText('G# / A♭')).toBeVisible();
  await expect(page.getByText('6th string · Fret 4')).toBeVisible();

  await expect(page).toHaveScreenshot('fretboard-selected.png', {
    fullPage: true,
  });

  await page.getByRole('button', { name: 'Solfège' }).click();
  await expect(page.getByText('Sol# / La♭')).toBeVisible();

  await page.getByRole('button', { name: 'String 1, open' }).click();
  await expect(
    page.getByRole('region', { name: 'Selected note' }),
  ).toContainText('Mi');
  await expect(page.getByText('1st string · Open')).toBeVisible();
});
