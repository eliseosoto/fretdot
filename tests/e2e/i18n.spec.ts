import { expect, test } from '@playwright/test';

test.describe('es-MX browser locale', () => {
  test.use({ locale: 'es-MX' });

  test('renders es-MX UI with Letter notation default and zero overflow', async ({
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

    await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
    await expect(page.getByRole('button', { name: 'Explorar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nombrar' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Cuerda', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tono', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'C, D, E', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Cuerda 6, traste 4' }).click();
    await expect(page.getByText('G# / A♭')).toBeVisible();
    await expect(page.getByText('Cuerda 6 · Traste 4')).toBeVisible();

    const exploreOverflow = await page.evaluate(() => ({
      x:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight > window.innerHeight,
    }));
    expect(exploreOverflow).toEqual({ x: false, y: false });

    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(
      page.getByRole('region', { name: 'Ejercicio de práctica' }),
    ).toContainText('Encuentra G en la Cuerda 6');

    const findOverflow = await page.evaluate(() => ({
      x:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight > window.innerHeight,
    }));
    expect(findOverflow).toEqual({ x: false, y: false });

    await expect(page).toHaveScreenshot('i18n-es-mx-find.png', {
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Nombrar' }).click();
    await expect(
      page.getByRole('region', { name: 'Ejercicio de práctica' }),
    ).toContainText('Nombra la nota: Cuerda 6 · Traste 3');

    await page.getByRole('button', { name: 'Mostrar respuesta' }).click();
    await expect(
      page.getByRole('region', { name: 'Ejercicio de práctica' }),
    ).toContainText('cerca del traste 5 (A)');
    await expect(page.getByRole('button', { name: 'Siguiente' })).toBeFocused();

    const nameOverflow = await page.evaluate(() => {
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
    expect(nameOverflow).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });

    await page.getByRole('button', { name: 'Ajustes' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ajustes' });
    await expect(dialog).toBeVisible();

    await expect(page).toHaveScreenshot('i18n-es-mx-settings.png', {
      fullPage: true,
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('renders es-MX structural error hints and Ver ancla nudge without clipping', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    const prompt = page.getByRole('region', { name: 'Ejercicio de práctica' });
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page
      .getByRole('button', { name: 'Cuerda 6, traste 1', exact: true })
      .click();
    await expect(prompt).toContainText('E–F es medio tono (1 traste)');

    await page
      .getByRole('button', { name: 'Cuerda 6, traste 3', exact: true })
      .click();
    const showAnchorBtn = page.getByRole('button', { name: 'Ver ancla' });
    await expect(showAnchorBtn).toBeVisible();
    await showAnchorBtn.click();
    await expect(prompt).toContainText('Ancla: Traste 5 (A)');

    // Also verify fast first-try Name answer renders Al instante without clipping.
    await page.getByRole('button', { name: 'Nombrar' }).click();
    await page.getByRole('button', { name: 'E', exact: true }).click();
    await expect(prompt).toContainText('¡Correcto! E');
    await expect(prompt).toContainText('Al instante');

    const overflow = await page.evaluate(() => {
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
    expect(overflow).toEqual({
      x: false,
      y: false,
      workspaceClipped: false,
      neckClipped: false,
      lastFretClipped: false,
    });
  });
});

test('persists manual language switch across reload and returns to English', async ({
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

  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Español (MX)' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
  await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeVisible();

  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
  await expect(page.getByRole('button', { name: 'Buscar' })).toBeVisible();

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
