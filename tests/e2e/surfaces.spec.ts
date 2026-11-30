// SPDX-License-Identifier: GPL-3.0-only
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { contrast, hexToRgb } from '../../src/theme/color';
import { derive } from '../../src/theme/derive';
import { expect, test } from './fixtures';

const rgb = (hex: string) =>
  `rgb(${hexToRgb(hex)
    .map((v) => Math.round(v * 255))
    .join(', ')})`;

const roles = (id: string) => {
  const theme = BUILTIN_THEMES.find((t) => t.id === id);
  if (!theme) throw new Error(id);
  return derive(theme).roles;
};

const PROFILE = 'https://x.com/XDevelopers';

test("X's own body paint follows the palette (X still reads the mapped tokens)", async ({
  page,
  setSettings,
}) => {
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  for (const id of ['dracula', 'serika']) {
    const r = roles(id);
    await setSettings({ enabled: true, scheme: 'single', theme: id });
    // X paints <body> from --x-bg-primary / --x-fg-primary; we never style body directly.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const s = getComputedStyle(document.body);
          return [s.backgroundColor, s.color];
        }),
      )
      .toEqual([rgb(r.page), rgb(r.text)]);
  }
});

test("X's high-contrast setting still strengthens muted text and borders", async ({
  page,
  setSettings,
}) => {
  const r = roles('serika_dark');
  expect(contrast(r.textSecondaryStrong, r.page)).toBeGreaterThan(
    contrast(r.textSecondary, r.page),
  );
  expect(contrast(r.borderStrong, r.page)).toBeGreaterThan(contrast(r.border, r.page));
  await setSettings({ enabled: true, scheme: 'single', theme: 'serika_dark' });
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);

  // X's own utility classes, on the page and inside an X theme island.
  await page.evaluate(() => {
    const island = document.createElement('div');
    island.setAttribute('data-theme', 'dark');
    for (const parent of [document.body, island]) {
      for (const cls of ['text-secondary', 'text-tertiary', 'border border-normal']) {
        const el = document.createElement('div');
        el.className = cls;
        el.dataset.probe = `${parent === island ? 'island' : 'root'} ${cls.split(' ').pop()}`;
        parent.append(el);
      }
    }
    document.body.append(island);
  });
  const read = () =>
    page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('[data-probe]')].map((el) => {
          const s = getComputedStyle(el);
          return [el.dataset.probe, el.className.includes('border') ? s.borderTopColor : s.color];
        }),
      ),
    );

  const normal = await read();
  for (const scope of ['root', 'island']) {
    expect(normal[`${scope} text-secondary`]).toBe(rgb(r.textSecondary));
    expect(normal[`${scope} border-normal`]).toBe(rgb(r.border));
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-high-contrast', 'true'));
  const high = await read();
  for (const scope of ['root', 'island']) {
    expect(high[`${scope} text-secondary`]).toBe(rgb(r.textSecondaryStrong));
    expect(high[`${scope} text-tertiary`]).toBe(rgb(r.textSecondary));
    expect(high[`${scope} text-tertiary`]).not.toBe(normal[`${scope} text-tertiary`]);
    expect(high[`${scope} border-normal`]).toBe(rgb(r.borderStrong));
  }
});

test('the landing username button follows the palette, empty and filled', async ({
  page,
  setSettings,
}) => {
  const r = roles('dracula');
  await setSettings({ enabled: true, scheme: 'single', theme: 'dracula' });
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  // The logged-out landing form as X served it (home.html capture), on a page with X's styles.
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.className = 'group/landing flex flex-col gap-5';
    form.action = '/i/jf/onboarding/web';
    form.innerHTML =
      '<input name="username" placeholder=" " class="h-5 w-full bg-transparent">' +
      '<button type="submit" class="flex h-12 rounded-full bg-neutral-300 px-4 text-neutral-500' +
      ' dark:bg-neutral-800">Next</button>';
    document.body.prepend(form);
  });
  const button = page.locator('form[action="/i/jf/onboarding/web"] button[type="submit"]');
  const paint = () =>
    button.evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color]);
  expect((await paint())[1]).toBe(rgb(r.textSecondary));
  await page.locator('form[action="/i/jf/onboarding/web"] input[name="username"]').fill('xdev');
  expect(await paint()).toEqual([rgb(r.text), rgb(r.page)]);
});

test("the composer's Edit overlay keeps its label readable in dark and light themes", async ({
  page,
  setSettings,
}) => {
  // The logged-in composer uses X's blurredDark button variant over a media preview.
  await page.route(PROFILE, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><style>
        body { background: white; }
        :root { --x-black-40: rgb(0 0 0 / 40%); --x-fg-on-color: white; }
        .bg-black-40 { background-color: var(--x-black-40); }
        .hover\\:bg-black-50:hover { background-color: var(--x-black-50); }
        .bg-btn-destructive { background-color: var(--x-btn-destructive); }
        .text-on-color { color: var(--x-fg-on-color); }
      </style>
      <button class="x-button bg-black-40 text-on-color hover:bg-black-50"
        aria-label="Edit photo.jpg">Edit</button>
      <button class="x-button bg-btn-destructive text-on-color">Delete</button>`,
    }),
  );
  await page.goto(PROFILE);
  const edit = page.getByRole('button', { name: 'Edit photo.jpg' });
  const remove = page.getByRole('button', { name: 'Delete' });
  for (const theme of ['nord', 'serika']) {
    const r = roles(theme);
    const [ink, fill] = r.dark ? [r.text, r.page] : [r.page, r.text];
    await setSettings({ enabled: true, scheme: 'single', theme });
    await expect(edit).toHaveCSS('color', rgb(ink));
    await expect(edit).toHaveCSS('background-color', rgb(fill));
    expect(contrast(ink, fill)).toBeGreaterThanOrEqual(4.5);
    await expect(remove).toHaveCSS('color', rgb(r.onDanger));
  }
  await edit.hover();
  await expect(edit).not.toHaveCSS('background-color', rgb(roles('serika').text));
  await expect(edit).toHaveCSS('color', rgb(roles('serika').page));
  await remove.hover();
  await setSettings({ enabled: false });
  await expect(edit).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(edit).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.4)');
});

test("the root and canvas take the theme background, not X's own", async ({
  page,
  setSettings,
}) => {
  await page.goto('https://x.com/XDevelopers', { waitUntil: 'domcontentloaded' });
  for (const id of ['dracula', 'serika', 'aurora']) {
    const theme = BUILTIN_THEMES.find((t) => t.id === id);
    if (!theme) throw new Error(id);
    await setSettings({ enabled: true, scheme: 'single', theme: id });
    // X paints <html> itself; a page shorter than the window (the logged-in shell) shows it.
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor))
      .toBe(rgb(theme.tokens.bg));
  }
});

test("auto scheme also themes the root, in both of X's schemes", async ({ page, setSettings }) => {
  await setSettings({ enabled: true, scheme: 'auto', light: 'serika', dark: 'dracula' });
  await page.goto('https://x.com/XDevelopers', { waitUntil: 'domcontentloaded' });
  const root = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await expect.poll(root).toBe(rgb('#282a36'));
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await expect.poll(root).toBe(rgb('#e1e1e3'));
});

test('the manifest content scripts can be injected into an already-open tab', async ({
  page,
  serviceWorker,
  setSettings,
}) => {
  await setSettings({ enabled: true, scheme: 'single', theme: 'nord' });
  await page.goto('https://x.com/XDevelopers', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);

  // What the background worker does for tabs opened before the extension was (re)loaded.
  await page.evaluate(() => document.documentElement.removeAttribute('data-xc'));
  await serviceWorker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://x.com/*' });
    const { content_scripts: scripts = [] } =
      chrome.runtime.getManifest() as chrome.runtime.ManifestV3;
    if (tab?.id === undefined || !scripts.length) throw new Error('no x.com tab or content script');
    for (const script of scripts) {
      const target = { tabId: tab.id };
      if (script.css?.length) await chrome.scripting.insertCSS({ target, files: script.css });
      if (script.js?.length) {
        await chrome.scripting.executeScript({
          target,
          files: script.js,
          world: script.world ?? 'ISOLATED',
        });
      }
    }
  });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);
  // The re-injected page-world hook must not wrap attachShadow a second time.
  const announced = await page.evaluate(() => {
    let count = 0;
    document.addEventListener('xc-shadow', () => count++);
    const host = document.createElement('div');
    document.body.append(host);
    host.attachShadow({ mode: 'open' });
    return count;
  });
  expect(announced).toBe(1);
});

test('X palette utilities (black, white, tinted families) follow the theme and keep their pairs readable', async ({
  page,
  setSettings,
}) => {
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  for (const id of ['carbon', 'serika', 'dracula', 'rose_pine_dawn']) {
    const r = roles(id);
    await setSettings({ enabled: true, scheme: 'single', theme: id });
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor))
      .toBe(rgb(r.page));
    // Pages that use `bg-black text-white` for a panel (Creator Studio, Chat) must not stay black.
    const panel = await page.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'bg-black text-white';
      el.textContent = 'Ag';
      document.body.append(el);
      const s = getComputedStyle(el);
      const out = { bg: s.backgroundColor, fg: s.color };
      el.remove();
      return out;
    });
    expect(panel.bg).not.toBe('rgb(0, 0, 0)');
    const ratio = (a: string, b: string) => {
      const toHex = (c: string) =>
        `#${(c.match(/\d+/g) ?? [])
          .slice(0, 3)
          .map((n) => Number(n).toString(16).padStart(2, '0'))
          .join('')}`;
      return contrast(toHex(a), toHex(b));
    };
    expect(ratio(panel.bg, panel.fg)).toBeGreaterThanOrEqual(4.5);
  }
});

test('selected text uses the accent with its paired label color, readable in every theme', async ({
  page,
  setSettings,
}) => {
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  for (const id of ['nord', 'serika', 'dracula', 'rose_pine_dawn', 'carbon']) {
    const r = roles(id);
    await setSettings({ enabled: true, scheme: 'single', theme: id });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const s = getComputedStyle(document.body, '::selection');
          return [s.backgroundColor, s.color];
        }),
      )
      .toEqual([rgb(r.accentFill), rgb(r.onAccent)]);
    expect(contrast(r.accentFill, r.onAccent)).toBeGreaterThanOrEqual(4.5);
  }
});
