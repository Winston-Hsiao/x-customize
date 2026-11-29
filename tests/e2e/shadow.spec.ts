// SPDX-License-Identifier: GPL-3.0-only
// X sub-apps such as Chat render in an open shadow root carrying their own copy of X's
// stylesheet. These tests build one the same way (page.evaluate runs in the page world, so the
// attachShadow hook sees it) with a faithful excerpt of X's token rules.
import type { Page } from '@playwright/test';
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { hexToRgb } from '../../src/theme/color';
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

// X's own token blocks, as they ship (primitives inlined), and the utilities that read them.
const X_SHADOW_CSS = `
:root,:host,:root[data-theme=light],:host([data-theme=light]),[data-theme=light],.light-theme{
  --x-bg-primary:#fff;--x-fg-secondary:#666}
:root[data-theme=dark],:host([data-theme=dark]),[data-theme=dark],.dark-theme{
  --x-bg-primary:#000;--x-fg-secondary:#999}
.bg-primary{background-color:var(--x-bg-primary)}
.text-secondary{color:var(--x-fg-secondary)}`;

const X_OWN = {
  host: ['rgb(255, 255, 255)', 'rgb(102, 102, 102)'],
  island: ['rgb(0, 0, 0)', 'rgb(153, 153, 153)'],
};

/** A sub-app host whose root holds a probe at :host level and one in a dark island. */
const mount = (page: Page, id: string) =>
  page.evaluate(
    ([hostId, css]) => {
      const host = document.createElement('div');
      host.id = hostId;
      document.body.append(host);
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${css}</style>
        <p data-probe="host" class="bg-primary text-secondary">x</p>
        <div data-theme="dark"><p data-probe="island" class="bg-primary text-secondary">x</p></div>`;
    },
    [id, X_SHADOW_CSS] as const,
  );

const read = (page: Page, id: string) =>
  page.evaluate((hostId) => {
    const root = document.getElementById(hostId)?.shadowRoot;
    return Object.fromEntries(
      [...(root?.querySelectorAll<HTMLElement>('[data-probe]') ?? [])].map((el) => {
        const s = getComputedStyle(el);
        return [el.dataset.probe, [s.backgroundColor, s.color]];
      }),
    );
  }, id);

const themed = (id: string) => {
  const r = roles(id);
  const pair = [rgb(r.page), rgb(r.textSecondary)];
  return { host: pair, island: pair };
};

test('an open shadow root follows the theme, and X once disabled', async ({
  page,
  setSettings,
}) => {
  await setSettings({ enabled: false, scheme: 'single', theme: 'dracula' });
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  // Created before any theme is applied: later changes must still reach it.
  await mount(page, 'early');
  await expect.poll(() => read(page, 'early')).toEqual(X_OWN);

  for (const id of ['dracula', 'serika']) {
    await setSettings({ enabled: true, theme: id });
    await expect.poll(() => read(page, 'early')).toEqual(themed(id));
  }

  await setSettings({ enabled: false });
  await expect.poll(() => read(page, 'early')).toEqual(X_OWN);
  await setSettings({ enabled: true });
  await expect.poll(() => read(page, 'early')).toEqual(themed('serika'));
});

test('a root attached while theming is on is themed, nested roots too', async ({
  page,
  setSettings,
}) => {
  await setSettings({ enabled: true, scheme: 'single', theme: 'dracula' });
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);
  await mount(page, 'late');
  await expect.poll(() => read(page, 'late')).toEqual(themed('dracula'));

  await page.evaluate((css) => {
    const inner = document.createElement('div');
    inner.id = 'nested';
    document.getElementById('late')?.shadowRoot?.append(inner);
    // Replaces the root's children after attaching, as a sub-app may: the style comes back.
    inner.attachShadow({
      mode: 'open',
    }).innerHTML = `<style>${css}</style><p class="bg-primary text-secondary">x</p>`;
  }, X_SHADOW_CSS);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const inner = document.getElementById('late')?.shadowRoot?.getElementById('nested');
        const p = inner?.shadowRoot?.querySelector('p');
        const s = p ? getComputedStyle(p) : null;
        return [s?.backgroundColor, s?.color];
      }),
    )
    .toEqual(themed('dracula').host);
});

test('a host that joins the document after attachShadow is themed', async ({
  page,
  setSettings,
}) => {
  await setSettings({ enabled: true, scheme: 'single', theme: 'dracula' });
  await page.goto(PROFILE, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html[data-xc]')).toHaveCount(1);

  await page.evaluate(async (css) => {
    // Frameworks build the host off-document and append it later, in the same task or a frame on.
    const same = document.createElement('div');
    same.id = 'same-task';
    same.attachShadow({
      mode: 'open',
    }).innerHTML = `<style>${css}</style><p data-probe="host" class="bg-primary text-secondary">x</p>`;
    document.body.append(same);

    const later = document.createElement('div');
    later.id = 'next-frame';
    later.attachShadow({
      mode: 'open',
    }).innerHTML = `<style>${css}</style><p data-probe="host" class="bg-primary text-secondary">x</p>`;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    document.body.append(later);
  }, X_SHADOW_CSS);

  for (const id of ['same-task', 'next-frame']) {
    await expect.poll(() => read(page, id)).toEqual({ host: themed('dracula').host });
  }
});
