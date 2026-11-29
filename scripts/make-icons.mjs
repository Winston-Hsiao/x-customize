// SPDX-License-Identifier: GPL-3.0-only
// Renders assets/icon.svg to the toolbar/store PNG sizes in public/icon/.
// Usage: node scripts/make-icons.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../assets/icon.svg', import.meta.url), 'utf8');
await mkdir(new URL('../public/icon/', import.meta.url), { recursive: true });
const browser = await chromium.launch();
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({
    path: fileURLToPath(new URL(`../public/icon/${size}.png`, import.meta.url)),
    omitBackground: true,
  });
  await page.close();
}
await browser.close();
