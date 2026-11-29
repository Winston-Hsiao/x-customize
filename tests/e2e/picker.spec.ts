// SPDX-License-Identifier: GPL-3.0-only
import type { Locator, Page, Worker } from '@playwright/test';
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { expect, test } from './fixtures';

const URL = 'https://x.com/XDevelopers';
const bg = (id: string) => BUILTIN_THEMES.find((t) => t.id === id)?.tokens.bg;

async function togglePicker(sw: Worker): Promise<void> {
  await sw.evaluate(async () => {
    for (const tab of await chrome.tabs.query({})) {
      if (tab.id !== undefined) {
        await chrome.tabs.sendMessage(tab.id, { type: 'toggle-picker' }).catch(() => undefined);
      }
    }
  });
}

const pageColor = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--xc-page').trim(),
  );

const stored = <T>(sw: Worker, key: string) =>
  sw.evaluate(async (k) => (await chrome.storage.sync.get(k))[k], key) as Promise<T>;

const settingsOf = (sw: Worker) => stored<Record<string, unknown> | undefined>(sw, 'settings');

async function openPicker(page: Page, sw: Worker): Promise<void> {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);
  await togglePicker(sw);
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
}

const panel = (page: Page) => page.locator('#xc-picker .panel');
const row = (page: Page, id: string, section = 'All themes') =>
  page.locator(`#xc-picker [role=option][data-id="${id}"][data-section="${section}"]`);

/** Presses Tab until `target` has focus: proves it is a keyboard stop. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 12; i++) {
    if (await target.evaluate((el) => el.matches(':focus'))) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Dispatches a keydown the way Chromium does while an IME is composing. */
const composingKey = (target: Locator, key: string) =>
  target.evaluate((el, k) => {
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: k,
        isComposing: true,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  }, key);

test('opens, previews on hover, reverts on leave, persists a click across reload', async ({
  page,
  serviceWorker,
}) => {
  await openPicker(page, serviceWorker);
  await expect(page.locator('#xc-picker .search-input')).toBeFocused();
  expect(await pageColor(page)).toBe(bg('serika_dark'));

  await row(page, 'dracula').hover();
  await expect.poll(() => pageColor(page)).toBe(bg('dracula'));
  await page.mouse.move(200, 400);
  await expect.poll(() => pageColor(page)).toBe(bg('serika_dark'));
  expect((await settingsOf(serviceWorker))?.theme ?? 'serika_dark').toBe('serika_dark');

  await row(page, 'dracula').click();
  await expect.poll(async () => (await settingsOf(serviceWorker))?.theme).toBe('dracula');
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
  await expect(row(page, 'dracula')).toHaveAttribute('aria-selected', 'true');

  await page.mouse.move(200, 400);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => pageColor(page)).toBe(bg('dracula'));

  await togglePicker(serviceWorker);
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
  await page.locator('#xc-picker [aria-label="Close"]').click();
  await expect(panel(page)).toHaveAttribute('data-state', 'closed');
});

test('keyboard preview, Escape clears search, then reverts and closes', async ({
  page,
  serviceWorker,
}) => {
  await openPicker(page, serviceWorker);
  const search = page.locator('#xc-picker .search-input');

  await search.fill('ros');
  const names = await page.locator('#xc-picker [role=option] .name').allTextContents();
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) expect(name).toContain('ros');
  await expect(row(page, 'dracula')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
  await expect(row(page, 'dracula')).toHaveCount(1);

  await search.fill('nord');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => pageColor(page)).toBe(bg('nord'));
  // Narrowing the filter to nothing drops the preview.
  await search.fill('nordx');
  await expect(page.locator('#xc-picker [role=option]')).toHaveCount(0);
  await expect.poll(() => pageColor(page)).toBe(bg('serika_dark'));
  await search.fill('nord');
  await expect.poll(() => pageColor(page)).toBe(bg('nord'));

  // Enter and Escape that belong to an IME candidate window are not picker shortcuts.
  await composingKey(search, 'Enter');
  await composingKey(search, 'Escape');
  await expect(search).toHaveValue('nord');
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
  expect((await settingsOf(serviceWorker))?.theme ?? 'serika_dark').toBe('serika_dark');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveAttribute('data-state', 'closed');
  await expect.poll(() => pageColor(page)).toBe(bg('serika_dark'));
  expect((await settingsOf(serviceWorker))?.theme ?? 'serika_dark').toBe('serika_dark');

  // Keys typed in the panel stop at the picker's host, so bubble-phase listeners on the page
  // never see them (capture-phase listeners on window/document still would).
  await togglePicker(serviceWorker);
  await expect(search).toBeFocused();
  await page.evaluate(() => {
    document.addEventListener('keydown', () => {
      document.documentElement.dataset.leaked = '';
    });
  });
  await page.keyboard.type('jk');
  await expect(search).toHaveValue('jk');
  await expect(page.locator('html[data-leaked]')).toHaveCount(0);
  await page.keyboard.press('Enter');
  expect((await settingsOf(serviceWorker))?.theme ?? 'serika_dark').toBe('serika_dark');
});

test('favorite toggle persists and fills the Favorites section', async ({
  page,
  serviceWorker,
}) => {
  await openPicker(page, serviceWorker);
  await row(page, 'carbon').hover();
  await row(page, 'carbon').locator('.star').click();
  await expect.poll(() => stored<string[]>(serviceWorker, 'favorites')).toEqual(['carbon']);
  await expect(row(page, 'carbon', 'Favorites')).toHaveCount(1);
  await expect(row(page, 'carbon').locator('.star')).toHaveAttribute('aria-pressed', 'true');
  // One option per theme is selectable: the Favorites copy is never the selected one.
  await expect(page.locator('#xc-picker [role=option][aria-selected=true]')).toHaveCount(1);

  // The list rebuild keeps focus in the panel, so Escape still closes it.
  await row(page, 'carbon', 'Favorites').locator('.star').click();
  await expect.poll(() => stored<string[]>(serviceWorker, 'favorites')).toEqual([]);
  await expect(row(page, 'carbon', 'Favorites')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveAttribute('data-state', 'closed');
});

test('keyboard favorites the highlighted theme from the action bar', async ({
  page,
  serviceWorker,
}) => {
  await openPicker(page, serviceWorker);
  const search = page.locator('#xc-picker .search-input');
  const favorite = page.locator('#xc-picker [data-action=favorite]');
  // With nothing highlighted, the bar acts on the applied theme.
  await expect(page.locator('#xc-picker .target-name')).toHaveText('serika dark');

  await search.fill('carbon');
  await expect(page.locator('#xc-picker .target-name')).toHaveText('carbon');
  await tabTo(page, favorite);
  await expect(favorite).toHaveText('Favorite');
  await page.keyboard.press('Enter');
  await expect.poll(() => stored<string[]>(serviceWorker, 'favorites')).toEqual(['carbon']);
  await expect(favorite).toHaveText('Unfavorite');
  await expect(favorite).toBeFocused();
  await page.keyboard.press('Space');
  await expect.poll(() => stored<string[]>(serviceWorker, 'favorites')).toEqual([]);
  // Built-in themes have nothing to edit.
  await expect(page.locator('#xc-picker [data-action=edit]')).toBeHidden();
});

test('tabs: switching ends the preview, Escape closes, focus stays on tabs', async ({
  page,
  serviceWorker,
}) => {
  await openPicker(page, serviceWorker);
  await page.locator('#xc-picker .search-input').fill('nord');
  await expect.poll(() => pageColor(page)).toBe(bg('nord'));

  const themesTab = page.locator('#xc-picker #xc-tab-themes');
  const typeTab = page.locator('#xc-picker #xc-tab-type');
  await themesTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(typeTab).toHaveAttribute('aria-selected', 'true');
  await expect(typeTab).toBeFocused();
  await expect.poll(() => pageColor(page)).toBe(bg('serika_dark'));
  await page.keyboard.press('ArrowLeft');
  await expect(themesTab).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(typeTab).toBeFocused();

  // Font cards are one radio group: one Tab stop, arrows choose.
  const checked = page.locator('#xc-picker .font-card[aria-checked=true]');
  await tabTo(page, checked);
  await expect(checked).toHaveAttribute('data-font', 'x');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await settingsOf(serviceWorker))?.font).toBe('sans');
  await expect(checked).toHaveAttribute('data-font', 'sans');
  await expect(checked).toBeFocused();

  // Escape on this tab closes, even with a query left on the hidden Themes tab.
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveAttribute('data-state', 'closed');
  await togglePicker(serviceWorker);
  await expect(panel(page)).toHaveAttribute('data-state', 'open');
  await expect(typeTab).toBeFocused();
});

test('fits a 320 px wide window', async ({ page, serviceWorker }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openPicker(page, serviceWorker);
  const inside = async (selector: string) => {
    const box = await page.locator(`#xc-picker ${selector}`).first().boundingBox();
    expect(box).not.toBeNull();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  };
  await inside('.panel');
  await inside('[data-action=favorite]');
  await inside('.footer-row .btn');
  await page.locator('#xc-picker [data-action="new-theme"]').first().click();
  await inside('[aria-label="Back to themes"]');
  await inside('button.primary');
});

test('Random applies a different visible theme every time', async ({ page, serviceWorker }) => {
  await openPicker(page, serviceWorker);
  const random = page.locator('#xc-picker button', { hasText: 'Random' });
  let previous = 'serika_dark';
  for (let i = 0; i < 6; i++) {
    await random.click();
    await expect.poll(async () => (await settingsOf(serviceWorker))?.theme).not.toBe(previous);
    const now = (await settingsOf(serviceWorker))?.theme as string;
    expect(BUILTIN_THEMES.some((t) => t.id === now)).toBe(true);
    await expect.poll(() => pageColor(page)).toBe(bg(now));
    previous = now;
  }

  // Only visible themes take part.
  await page.locator('#xc-picker .search-input').fill('serika');
  for (let i = 0; i < 3; i++) {
    await random.click();
    await expect.poll(async () => (await settingsOf(serviceWorker))?.theme).not.toBe(previous);
    previous = (await settingsOf(serviceWorker))?.theme as string;
    expect(previous).toMatch(/^serika/);
  }
});

test('custom theme: create, live preview, save, edit, delete', async ({ page, serviceWorker }) => {
  await openPicker(page, serviceWorker);
  await page.locator('#xc-picker [data-action="new-theme"]').first().click();
  const name = page.locator('#xc-picker input[aria-label="Theme name"]');
  await expect(name).toBeFocused();
  await name.fill('night owl');

  const hexBg = page.locator('#xc-picker input[data-token="bg"]');
  await hexBg.fill('zzz');
  await expect(hexBg).toHaveAttribute('aria-invalid', 'true');
  // A valid color from the row's native picker clears the error.
  await page.locator('#xc-picker input[aria-label="Background color picker"]').evaluate((el) => {
    (el as HTMLInputElement).value = '#336699';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(hexBg).toHaveValue('#336699');
  await expect(hexBg).not.toHaveAttribute('aria-invalid');
  await expect.poll(() => pageColor(page)).toBe('#336699');
  await hexBg.fill('#123');
  await expect.poll(() => pageColor(page)).toBe('#112233');
  await hexBg.fill('#0b1f2e');
  await expect.poll(() => pageColor(page)).toBe('#0b1f2e');
  await expect(page.locator('#xc-picker .check-card')).toHaveCount(4);

  await page.locator('#xc-picker button', { hasText: 'Save' }).click();
  await expect
    .poll(async () => (await stored<{ name: string }[]>(serviceWorker, 'customThemes'))?.length)
    .toBe(1);
  const [saved] = await stored<{ id: string; name: string; tokens: { bg: string } }[]>(
    serviceWorker,
    'customThemes',
  );
  expect(saved?.name).toBe('night owl');
  expect(saved?.tokens.bg).toBe('#0b1f2e');
  expect(saved?.id).toMatch(/^custom:[0-9a-f-]{36}$/);
  await expect.poll(async () => (await settingsOf(serviceWorker))?.theme).toBe(saved?.id);
  const customRow = row(page, saved?.id as string, 'Custom');
  await expect(customRow).toHaveCount(1);
  await expect(customRow).toHaveAttribute('aria-selected', 'true');

  // Edit by keyboard from the action bar, then cancel: the preview drops, saved colors stay.
  await expect(page.locator('#xc-picker .search-input')).toBeFocused();
  await tabTo(page, page.locator('#xc-picker [data-action=edit]'));
  await page.keyboard.press('Enter');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('night owl');
  // An IME's Escape keeps the draft.
  await hexBg.fill('#ffffff');
  await expect.poll(() => pageColor(page)).toBe('#ffffff');
  await composingKey(name, 'Escape');
  await expect(name).toBeVisible();
  await expect.poll(() => pageColor(page)).toBe('#ffffff');
  await page.keyboard.press('Escape');
  await expect.poll(() => pageColor(page)).toBe('#0b1f2e');
  await expect(panel(page)).toHaveAttribute('data-state', 'open');

  // The row's pencil does the same for the pointer.
  await customRow.hover();
  await customRow.locator('.edit').click();
  const del = page.locator('#xc-picker button', { hasText: 'Delete' });
  await del.click();
  await expect(del).toHaveText(/Delete for good/);
  await del.click();
  await expect
    .poll(async () => (await stored<unknown[]>(serviceWorker, 'customThemes'))?.length)
    .toBe(0);
  await expect(row(page, saved?.id as string, 'Custom')).toHaveCount(0);
  await expect.poll(async () => (await settingsOf(serviceWorker))?.theme).toBe('serika_dark');
});

test('share code round trip through the clipboard', async ({ page, context, serviceWorker }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: 'https://x.com',
  });
  await openPicker(page, serviceWorker);
  await page.locator('#xc-picker [data-action="new-theme"]').first().click();
  await page.locator('#xc-picker input[aria-label="Theme name"]').fill('shared one');
  await page.locator('#xc-picker input[data-token="main"]').fill('#ff8800');
  await page.locator('#xc-picker button', { hasText: 'Copy code' }).click();
  await expect(page.locator('#xc-picker button', { hasText: 'Copied' })).toHaveCount(1);
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^xc1:/);

  await page.locator('#xc-picker button', { hasText: 'Cancel' }).click();
  await page.locator('#xc-picker [data-action="new-theme"]').first().click();
  const field = page.locator('#xc-picker input[aria-label="Theme code to import"]');
  await field.fill('xc1:broken');
  await page.locator('#xc-picker button', { hasText: 'Import' }).click();
  await expect(page.locator('#xc-picker .share-note')).toHaveAttribute('data-tone', 'error');

  await field.fill(code);
  await page.locator('#xc-picker button', { hasText: 'Import' }).click();
  await expect(page.locator('#xc-picker input[aria-label="Theme name"]')).toHaveValue('shared one');
  await expect(page.locator('#xc-picker input[data-token="main"]')).toHaveValue('#ff8800');
});

test('Light & dark assigns themes to the chosen slot', async ({ page, serviceWorker }) => {
  await openPicker(page, serviceWorker);
  await page.locator('#xc-picker .seg-btn', { hasText: 'Light & dark' }).click();
  await expect.poll(async () => (await settingsOf(serviceWorker))?.scheme).toBe('auto');
  // The context runs in dark mode, so the dark slot is chosen first.
  await expect(page.locator('#xc-picker .seg-btn', { hasText: 'Dark slot' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('#xc-picker .scheme-hint')).toHaveText('X is showing dark right now');

  await row(page, 'nord').click();
  await expect.poll(async () => (await settingsOf(serviceWorker))?.dark).toBe('nord');
  await expect.poll(() => pageColor(page)).toBe(bg('nord'));

  await page.locator('#xc-picker .seg-btn', { hasText: 'Light slot' }).click();
  await row(page, 'iceberg_light').click();
  await expect.poll(async () => (await settingsOf(serviceWorker))?.light).toBe('iceberg_light');
  const settings = await settingsOf(serviceWorker);
  expect(settings?.dark).toBe('nord');
  expect(settings?.theme).toBe('serika_dark');
  await expect(row(page, 'iceberg_light')).toHaveAttribute('aria-selected', 'true');
  // X is dark, so the page keeps showing the dark slot.
  expect(await pageColor(page)).toBe(bg('nord'));
});
