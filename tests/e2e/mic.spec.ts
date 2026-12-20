import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __fretdotMockHz?: number;
    __fretdotMockError?: string | null;
  }
}

async function installMicMock(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    window.__fretdotMockHz = 0;
    window.__fretdotMockError = null;
    Math.random = () => 0.05;

    // Force AnalyserNode fallback so Chromium runs real YIN + PitchStabilizer on mocked waveforms.
    Object.defineProperty(AudioContext.prototype, 'audioWorklet', {
      configurable: true,
      get: () => undefined,
    });

    AudioContext.prototype.createMediaStreamSource = function () {
      return this.createGain() as unknown as MediaStreamAudioSourceNode;
    };

    AnalyserNode.prototype.getFloatTimeDomainData = function (target) {
      const hz = window.__fretdotMockHz ?? 0;
      if (hz <= 0) {
        target.fill(0);
        return;
      }
      const sr = this.context.sampleRate;
      for (let i = 0; i < target.length; i += 1) {
        const phase = (2 * Math.PI * hz * i) / sr;
        target[i] =
          0.35 *
          (Math.sin(phase) +
            0.7 * Math.sin(phase * 2) +
            0.4 * Math.sin(phase * 3));
      }
    };

    const createMockStream = () => {
      const track = {
        kind: 'audio',
        stop: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      return {
        getAudioTracks: () => [track],
        getTracks: () => [track],
      } as unknown as MediaStream;
    };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (window.__fretdotMockError) {
            throw new DOMException('Denied', window.__fretdotMockError);
          }
          return createMockStream();
        },
      },
    });
  });
}

test('runs live guitar mic detection in Explore (unisons) and Find modes without overflow', async ({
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

  await installMicMock(page);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => document.fonts.ready);

  // Explore mode: start Mic and feed A2 (110.0 Hz) -> highlights both 6:5 and 5:0 unisons.
  await page.getByRole('button', { name: 'Enable guitar microphone' }).click();
  await expect(
    page.getByRole('region', { name: 'Guitar microphone' }),
  ).toBeVisible();

  await page.evaluate(() => {
    window.__fretdotMockHz = 110.0;
  });
  await expect(
    page.getByRole('region', { name: 'Guitar microphone' }),
  ).toContainText('Octave 2');
  await expect(
    page.getByRole('button', { name: 'String 6, fret 5' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'String 5, open' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // Switch to Find mode (G on 6th string = fret 3 = 98.0 Hz) and snapshot clean idle listening state.
  await page.evaluate(() => {
    window.__fretdotMockHz = 0;
  });
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(
    page.getByRole('region', { name: 'Guitar microphone' }),
  ).toContainText('Play a note on your guitar');
  await expect(
    page.getByRole('region', { name: 'Guitar microphone' }),
  ).toContainText('unisons share frequency');

  const findOverflow = await page.evaluate(() => ({
    x:
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(findOverflow).toEqual({ x: false, y: false });

  await expect(page).toHaveScreenshot('mic-find-listening.png', {
    fullPage: true,
  });

  // Feed G2 (98.0 Hz) long enough for the 200 ms hold window to commit.
  await page.evaluate(() => {
    window.__fretdotMockHz = 98.0;
  });
  await expect(
    page.getByRole('region', { name: 'Practice prompt' }),
  ).toContainText('Correct! G · Fret 3');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('shows accessible permission-denied alert with Retry', async ({
  page,
}) => {
  await installMicMock(page);
  await page.goto('/');
  await page.evaluate(() => {
    window.__fretdotMockError = 'NotAllowedError';
  });

  await page.getByRole('button', { name: 'Enable guitar microphone' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Microphone access was denied',
  );
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test.describe('es-MX mic panel', () => {
  test.use({ locale: 'es-MX' });

  test('renders localized es-MX microphone panel without overflow', async ({
    page,
  }) => {
    await installMicMock(page);
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(() => document.fonts.ready);

    await page.getByRole('button', { name: 'Buscar' }).click();
    await page
      .getByRole('button', { name: 'Activar micrófono para guitarra' })
      .click();

    const panel = page.getByRole('region', { name: 'Micrófono de guitarra' });
    await expect(panel).toContainText('Toca una nota en tu guitarra');
    await expect(panel).toContainText('unísonos suenan igual');
    await expect(
      page.getByRole('button', { name: 'Detener', exact: true }),
    ).toBeVisible();

    const overflow = await page.evaluate(() => ({
      x:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      y: document.documentElement.scrollHeight > window.innerHeight,
    }));
    expect(overflow).toEqual({ x: false, y: false });
  });
});
