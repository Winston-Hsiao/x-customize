// SPDX-License-Identifier: GPL-3.0-only
// Regenerates docs/screenshots/ from live, logged-out x.com: themes.png, editor.png and the
// README's preview.gif (needs ffmpeg). Run `pnpm build:e2e` first: only that build leaves the
// picker's shadow root open, so the script can click inside it.
// Usage: node scripts/screenshots.mjs
import { spawnSync } from 'node:child_process';
import { renameSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extension = path.join(root, '.output/chrome-mv3-e2e');
const outDir = path.join(root, 'docs/screenshots');
const url = 'https://x.com/XDevelopers';
const userAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

await mkdir(outDir, { recursive: true });
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  colorScheme: 'dark',
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  userAgent,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const [existing] = context.serviceWorkers();
const sw = existing ?? (await context.waitForEvent('serviceworker'));
const page = await context.newPage();

const save = (settings) =>
  sw.evaluate(
    (s) => chrome.storage.sync.set({ settings: { enabled: true, scheme: 'single', ...s } }),
    settings,
  );
const toggle = () =>
  sw.evaluate(async () => {
    for (const tab of await chrome.tabs.query({})) {
      if (tab.id !== undefined)
        await chrome.tabs.sendMessage(tab.id, { type: 'toggle-picker' }).catch(() => {});
    }
  });

await save({ theme: 'dracula' });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1500);

// themes.png: eight themes on one profile, 2 x 4, each tile labeled with its name.
const SHOWCASE = [
  'nord',
  'serika_dark',
  'mint',
  'matcha_moccha',
  'breeze',
  'camping',
  'slambook',
  'blueberry_dark',
];
// Each theme gets a fresh load (the logged-out upsell fades in after a few seconds) and a full
// viewport shot; the grid is two per row at half scale.
const tiles = [];
for (const theme of SHOWCASE) {
  await save({ theme });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  tiles.push({
    name: theme.replaceAll('_', ' '),
    png: (await page.screenshot()).toString('base64'),
  });
}
const grid = await context.newPage();
await grid.setViewportSize({ width: 960, height: 1200 });
await grid.setContent(
  `<style>html,body{margin:0;background:#111}main{display:grid;grid-template-columns:repeat(2,480px);grid-auto-rows:300px;width:960px}figure{position:relative;margin:0;overflow:hidden}img{display:block;width:480px;height:300px}figcaption{position:absolute;left:10px;bottom:10px;padding:4px 9px;border-radius:999px;background:#000b;color:#fff;font:600 13px/1.2 system-ui,sans-serif}</style><main>${tiles
    .map(
      (t) =>
        `<figure><img src="data:image/png;base64,${t.png}"><figcaption>${t.name}</figcaption></figure>`,
    )
    .join('')}</main>`,
);
await grid.screenshot({ path: path.join(outDir, 'themes.png') });
await grid.close();

/** Runs ffmpeg; warns and returns false instead of failing when it is missing. */
function ffmpeg(args, output) {
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, output], {
    stdio: 'inherit',
  });
  const ok = !run.error && run.status === 0;
  if (!ok) console.warn(`ffmpeg failed or is missing; ${output} not written`);
  return ok;
}

/** Rewrites a screenshot as a 256-color PNG, about a third of the size for flat UI. */
function shrinkPng(file) {
  const tmp = `${file}.tmp.png`;
  if (
    ffmpeg(['-i', file, '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none'], tmp)
  ) {
    renameSync(tmp, file);
  }
}
shrinkPng(path.join(outDir, 'themes.png'));

// The logged-out upsell fades in after a few seconds; reload and shoot before it appears.
async function fresh() {
  await save({ theme: 'dracula' });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await toggle();
  await page.locator('#xc-picker .panel[data-state="open"]').waitFor();
  await page.mouse.move(420, 300);
}

// preview.gif: typing a theme's name highlights it and the page retints to preview it. Frames
// are taken quickly (the logged-out upsell fades in after a few seconds) and played slower.
await fresh();
const frames = await mkdtemp(path.join(tmpdir(), 'xc-frames-'));
const search = page.locator('#xc-picker .search-input');
for (const [i, theme] of SHOWCASE.entries()) {
  await search.fill(theme.replaceAll('_', ' '));
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(frames, `f${String(i).padStart(2, '0')}.png`) });
}
// Each frame is a different theme, so each gets its own palette. 720px: the README's width.
ffmpeg(
  [
    ...['-framerate', '1.2', '-i', path.join(frames, 'f%02d.png'), '-fps_mode', 'passthrough'],
    '-vf',
    'scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=new=1',
    ...['-loop', '0'],
  ],
  path.join(outDir, 'preview.gif'),
);
await rm(frames, { recursive: true, force: true });

// editor.png: the custom theme editor with its readability check.
await fresh();
await page.locator('#xc-picker button', { hasText: 'Create your own theme' }).click();
await page.waitForTimeout(400);
// Scroll the editor so its readability check, the point of this shot, is in view.
await page.locator('#xc-picker .report').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(outDir, 'editor.png') });
shrinkPng(path.join(outDir, 'editor.png'));

await context.close();
console.log(
  'wrote',
  ['preview.gif', 'themes.png', 'editor.png'].map((n) => `docs/screenshots/${n}`).join(', '),
);
