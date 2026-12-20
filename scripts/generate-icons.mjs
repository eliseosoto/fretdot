import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const rootDir = path.resolve(import.meta.dirname, '..');
const svgPath = path.join(rootDir, 'public', 'favicon.svg');
const outDir = path.join(rootDir, 'public', 'icons');

const svgContent = await readFile(svgPath, 'utf8');
const svgDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgContent)}`;

const targets = [
  { file: 'icon-192.png', size: 192, paddingPercent: 0, bg: 'transparent' },
  { file: 'icon-512.png', size: 512, paddingPercent: 0, bg: 'transparent' },
  {
    file: 'icon-maskable-512.png',
    size: 512,
    paddingPercent: 12,
    bg: '#111318',
  },
  {
    file: 'apple-touch-icon-180.png',
    size: 180,
    paddingPercent: 4,
    bg: '#111318',
  },
];

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
try {
  for (const target of targets) {
    const context = await browser.newContext({
      viewport: { width: target.size, height: target.size },
      deviceScaleFactor: 1,
    });
    try {
      const page = await context.newPage();
      const innerPercent = 100 - target.paddingPercent * 2;
      await page.setContent(`
        <!doctype html>
        <html>
          <head>
            <style>
              * { margin: 0; padding: 0; box-sizing: border-box; }
              html, body {
                width: 100%;
                height: 100%;
                background: ${target.bg};
                display: grid;
                place-items: center;
                overflow: hidden;
              }
              img {
                width: ${innerPercent}%;
                height: ${innerPercent}%;
                display: block;
              }
            </style>
          </head>
          <body>
            <img src="${svgDataUri}" alt="" />
          </body>
        </html>
      `);
      await page.screenshot({
        path: path.join(outDir, target.file),
        omitBackground: target.bg === 'transparent',
      });
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

console.log(`Generated ${targets.length} icons in ${outDir}`);
