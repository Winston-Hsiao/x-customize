// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, test as base, chromium, type Worker } from '@playwright/test';
import type { Settings } from '../../src/storage/settings';

const EXTENSION = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../.output/chrome-mv3-e2e',
);

const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export const test = base.extend<{
  context: BrowserContext;
  serviceWorker: Worker;
  /** Persist settings the way the picker would. */
  setSettings: (patch: Partial<Settings>) => Promise<void>;
}>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured first argument
  context: async ({}, use, testInfo) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', // the only channel that runs extensions headless
      colorScheme:
        (testInfo.project.metadata.colorScheme as 'dark' | 'light' | undefined) ?? 'dark',
      viewport: { width: 1280, height: 800 },
      // x.com answers HeadlessChrome's default user agent with an error page.
      userAgent: DESKTOP_UA,
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await use(context);
    await context.close();
  },
  serviceWorker: async ({ context }, use) => {
    const [existing] = context.serviceWorkers();
    await use(existing ?? (await context.waitForEvent('serviceworker')));
  },
  setSettings: async ({ serviceWorker }, use) => {
    await use((patch) =>
      serviceWorker.evaluate(async (p) => {
        const got = await chrome.storage.sync.get('settings');
        await chrome.storage.sync.set({ settings: { ...(got.settings ?? {}), ...p } });
      }, patch),
    );
  },
});

export const expect = test.expect;
