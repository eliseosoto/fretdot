import { expect, test } from '@playwright/test';

interface WebAppManifest {
  id?: string;
  name: string;
  short_name: string;
  display: string;
  orientation?: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
}

test('loads vertical fretboard shell, PWA manifest, and active service worker', async ({
  page,
  request,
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

  await expect(page).toHaveTitle('Fretdot');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Fretdot' }),
  ).toBeVisible();

  const manifestHref = await page
    .locator('link[rel="manifest"]')
    .getAttribute('href');
  expect(manifestHref).toBeTruthy();

  const manifestUrl = new URL(manifestHref ?? '', page.url()).toString();
  const manifestResponse = await request.get(manifestUrl);
  expect(manifestResponse.status()).toBe(200);

  const manifest = (await manifestResponse.json()) as WebAppManifest;
  expect(manifest.id).toBe('/');
  expect(manifest.name).toBe('Fretdot');
  expect(manifest.display).toBe('standalone');
  expect(manifest.orientation).toBeUndefined();
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

  const serviceWorkerState = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const worker = registration.active;
    if (!worker) {
      return null;
    }
    if (worker.state === 'activated') {
      return worker.state;
    }
    return new Promise<string>((resolve) => {
      const onChange = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          worker.removeEventListener('statechange', onChange);
          resolve(worker.state);
        }
      };
      worker.addEventListener('statechange', onChange);
    });
  });
  expect(serviceWorkerState).toBe('activated');

  const noVerticalOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  );
  expect(noVerticalOverflow).toBe(true);

  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('home.png', { fullPage: true });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
