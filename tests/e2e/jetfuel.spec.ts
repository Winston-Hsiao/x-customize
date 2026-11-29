// SPDX-License-Identifier: GPL-3.0-only
// X's login, signup and promo widgets ("jetfuel") color themselves with runtime atom classes
// holding Tailwind palette literals, not with the --x-* tokens. jetfuel.css overrides the ones we
// know. This test keeps the login flow free of X's own pure black and white.
import { expect, test } from './fixtures';

test('the login flow follows the theme, not X palette literals', async ({ page, setSettings }) => {
  await page.goto('https://x.com/i/flow/login', { waitUntil: 'domcontentloaded' });
  await page.locator('.jetfuel-style-root').first().waitFor();

  for (const theme of ['dracula', 'serika']) {
    await setSettings({ enabled: true, scheme: 'single', theme });
    await expect(page.locator('html[data-xc]')).toHaveCount(1);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const literal = ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'];
          const offenders: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>('.jetfuel-style-root *')) {
            // Google's sign-in button keeps its own colors.
            if (el.closest('.jf-gsi-shell, [data-icon^="icon-logo-google"]')) continue;
            if (el.getBoundingClientRect().width === 0) continue;
            const s = getComputedStyle(el);
            const hasText = [...el.childNodes].some(
              (n) => n.nodeType === 3 && n.textContent?.trim(),
            );
            if (literal.includes(s.backgroundColor)) offenders.push(`bg ${el.className}`);
            if (hasText && literal.includes(s.color)) offenders.push(`text ${el.className}`);
          }
          return offenders;
        }),
      )
      .toEqual([]);
  }
});
