// SPDX-License-Identifier: GPL-3.0-only
// Guards the "no wrong-theme flash" promise: once a theme has been saved, a fresh navigation
// must never paint a frame in X's own colors before ours.

import type { CDPSession, Page } from '@playwright/test';
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { expect, test } from './fixtures';

const THEME = BUILTIN_THEMES.find((t) => t.id === 'dracula');
if (!THEME) throw new Error('dracula missing');

type Rgb = readonly number[];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/**
 * The page shown before navigating: a color neither X nor any palette paints full-screen. It
 * is served on x.com itself so the navigation is same-origin, where Chrome holds the previous
 * frame until the new document paints: the first non-marker frame is X's first paint.
 */
const MARKER = '#ff00ff';
const MARKER_URL = 'https://x.com/xc-first-paint-marker';
const WANT = rgb(THEME.tokens.bg);
/** JPEG is lossy: allow a small per-channel error against a flat color. */
const near = (a: Rgb, b: Rgb) => b.every((c, i) => Math.abs((a[i] ?? -255) - c) <= 6);

async function framePixels(page: Page, frames: string[]): Promise<Rgb[]> {
  const decoder = await page.context().newPage();
  try {
    return await decoder.evaluate(async (list) => {
      const out: number[][] = [];
      for (const b64 of list) {
        const blob = await (await fetch(`data:image/jpeg;base64,${b64}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('no 2d context');
        ctx.drawImage(bitmap, 0, 0);
        // Sample a pixel in the left gutter, which is plain page background on x.com.
        out.push([...ctx.getImageData(40, 400, 1, 1).data.slice(0, 3)]);
      }
      return out;
    }, frames);
  } finally {
    await decoder.close();
  }
}

test('a saved theme paints on the very first frame of the next navigation', async ({
  context,
  page,
  setSettings,
}) => {
  await setSettings({ enabled: true, scheme: 'single', theme: THEME.id });
  // First visit writes the localStorage mirror the next one paints from.
  await page.goto('https://x.com/XDevelopers', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('xc:boot')?.length ?? 0))
    .toBeGreaterThan(0);
  await page.route(MARKER_URL, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<div style="position:fixed;inset:0;z-index:2147483647;background:${MARKER}"></div>`,
    }),
  );
  await page.goto(MARKER_URL);

  const cdp: CDPSession = await context.newCDPSession(page);
  const frames: string[] = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push(f.data);
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
  /** Waits until the latest captured frame shows `color`. */
  const untilShowing = (color: Rgb) =>
    expect
      .poll(async () => {
        const last = frames.at(-1);
        return last !== undefined && near((await framePixels(page, [last]))[0] ?? [], color);
      })
      .toBe(true);
  // The recording must start on the marker, or a flash at the start could go unseen.
  await untilShowing(rgb(MARKER));
  await page.goto('https://x.com/XDevelopers', { waitUntil: 'load' });
  // Keep recording until X has rendered its content in our colors.
  await untilShowing(WANT);
  await cdp.send('Page.stopScreencast');

  const pixels = await framePixels(page, frames);
  // Frames of the marker page precede the navigation's first paint; they say nothing about x.com.
  const firstX = pixels.findIndex((p) => !near(p, rgb(MARKER)));
  expect(firstX, 'no frame of x.com was captured').toBeGreaterThanOrEqual(0);
  const painted = pixels.slice(firstX);

  const offTheme = painted.filter((p) => !near(p, WANT));
  expect(offTheme, 'frames painted in anything but the saved theme').toEqual([]);
});
