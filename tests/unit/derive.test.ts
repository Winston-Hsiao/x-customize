// SPDX-License-Identifier: GPL-3.0-only
import { describe, expect, it } from 'vitest';
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { contrast, mixOklab } from '../../src/theme/color';
import { derive } from '../../src/theme/derive';
import type { ThemeTokens } from '../../src/theme/types';

// WCAG 2.x floors, written out here so lowering the product's constants fails these tests.
const AA_TEXT = 4.5;
const UI = 3;

const builtin = (id: string) => {
  const theme = BUILTIN_THEMES.find((t) => t.id === id);
  if (!theme) throw new Error(id);
  return theme;
};

describe.each(BUILTIN_THEMES.map((t) => [t.id, t] as const))('%s', (_id, theme) => {
  const { roles, checks } = derive(theme);
  // Page, cards and menus/sheets/dialogs: every foreground is shown on all three.
  const grounds = [roles.page, roles.surface, roles.elevated];

  it('keeps body text readable on every ground', () => {
    for (const bg of grounds) expect(contrast(roles.text, bg)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('keeps secondary text readable on every ground', () => {
    for (const bg of grounds) {
      expect(contrast(roles.textSecondary, bg)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('keeps links readable and distinct from body text', () => {
    for (const bg of grounds) expect(contrast(roles.link, bg)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(checks.linkVsTextDistance).toBeGreaterThanOrEqual(0.08);
  });

  it('keeps icon colors above the 3:1 UI minimum', () => {
    for (const bg of grounds) {
      for (const c of [roles.accent, roles.like, roles.repost, roles.focus]) {
        expect(contrast(c, bg)).toBeGreaterThanOrEqual(UI);
      }
    }
  });

  it('keeps status labels readable, on their washes too', () => {
    const successWash = mixOklab(roles.page, roles.repost, 0.14);
    const accentWash = mixOklab(roles.page, roles.accent, 0.14);
    for (const bg of [...grounds, successWash]) {
      expect(contrast(roles.success, bg)).toBeGreaterThanOrEqual(AA_TEXT);
    }
    // Warning and subscribe labels use the link color.
    expect(contrast(roles.link, accentWash)).toBeGreaterThanOrEqual(AA_TEXT);
    for (const bg of grounds) expect(contrast(roles.danger, bg)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("strengthens secondary text and borders for X's high-contrast setting", () => {
    for (const bg of grounds) {
      expect(contrast(roles.textSecondaryStrong, bg)).toBeGreaterThanOrEqual(
        contrast(roles.textSecondary, bg),
      );
    }
    expect(contrast(roles.borderStrong, roles.page)).toBeGreaterThanOrEqual(UI);
    expect(contrast(roles.borderStrong, roles.page)).toBeGreaterThan(
      contrast(roles.border, roles.page),
    );
  });

  it('can read its own button and danger labels', () => {
    expect(contrast(roles.onAccent, roles.accentFill)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(roles.onDanger, roles.danger)).toBeGreaterThanOrEqual(AA_TEXT);
    // The pressed destructive button keeps the same label.
    expect(contrast(roles.onDanger, roles.dangerStrong)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('keeps repost and accent apart', () => {
    expect(roles.repost.toLowerCase()).not.toBe(roles.accent.toLowerCase());
  });
});

describe('derive', () => {
  it('reports a moved color instead of changing it silently', () => {
    const { adjustments, roles } = derive(builtin('serika_dark'));
    const sub = adjustments.find((a) => a.role === 'textSecondary');
    expect(sub).toMatchObject({ from: '#646669', to: roles.textSecondary });
  });

  it('reports nothing for colors that already pass', () => {
    const { adjustments } = derive(builtin('nord'));
    expect(adjustments.find((a) => a.role === 'accent')).toBeUndefined();
    expect(adjustments.find((a) => a.role === 'link')).toBeUndefined();
  });

  it('reports a moved caret as a focus adjustment', () => {
    const tokens = { ...builtin('serika_dark').tokens, caret: '#323437' };
    const { adjustments, roles } = derive({ tokens });
    expect(roles.focus).not.toBe('#323437');
    expect(contrast(roles.focus, roles.page)).toBeGreaterThanOrEqual(UI);
    expect(adjustments.find((a) => a.role === 'focus')).toMatchObject({
      from: '#323437',
      to: roles.focus,
    });
  });

  it('darkens an unreadable yellow accent into link text on a light page', () => {
    const { roles } = derive(builtin('serika'));
    expect(roles.accentFill).toBe('#e2b714');
    expect(roles.link).not.toBe('#e2b714');
    expect(roles.dark).toBe(false);
  });

  it('accepts shorthand and uppercase hex from custom themes', () => {
    const { roles } = derive({
      tokens: {
        bg: '#000',
        main: '#0F0',
        caret: '#0f0',
        sub: '#888',
        subAlt: '#111',
        text: '#FFF',
        error: '#f00',
        errorExtra: '#800',
      },
    });
    expect(roles.page).toBe('#000000');
    expect(roles.text).toBe('#ffffff');
  });
});

describe('midtone custom backgrounds', () => {
  // Reviewer regression: a light-ish gray where white text cannot reach 4.5:1 but black can.
  const gray82: ThemeTokens = {
    bg: '#828282',
    sub: '#828282',
    subAlt: '#828282',
    text: '#000000',
    main: '#333333',
    caret: '#111111',
    error: '#770000',
    errorExtra: '#990000',
  };

  it('takes the reachable direction for every text role (#828282)', () => {
    const { roles, adjustments } = derive({ tokens: gray82 });
    const grounds = [roles.page, roles.surface, roles.elevated];
    for (const fg of [roles.text, roles.textSecondary, roles.link, roles.danger, roles.success]) {
      for (const bg of grounds) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(adjustments.every((a) => !a.reason.includes('as far as it goes'))).toBe(true);
  });

  // Reviewer regression: everything #777777. Black body text reaches 4.69:1, white only 4.48:1.
  const all77 = Object.fromEntries(
    ['bg', 'main', 'caret', 'sub', 'subAlt', 'text', 'error', 'errorExtra'].map((k) => [
      k,
      '#777777',
    ]),
  ) as unknown as ThemeTokens;

  it('keeps body and secondary text at 4.5:1 (#777777)', () => {
    const { roles } = derive({ tokens: all77 });
    expect(contrast(roles.text, roles.page)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(roles.textSecondary, roles.page)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(roles.link, roles.page)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('never reports a floor as met when no lightness reaches it', () => {
    // A #777777 page with a #737373 card: black reaches only 4.42:1 on the card, white only
    // 4.48:1 on the page, so no body text color is 4.5:1 on both.
    const { roles, adjustments } = derive({ tokens: { ...all77, subAlt: '#737373' } });
    expect(roles.surface).toBe('#737373');
    expect(
      Math.min(contrast(roles.text, roles.page), contrast(roles.text, roles.surface)),
    ).toBeLessThan(AA_TEXT);
    expect(adjustments.find((a) => a.role === 'text')?.reason).toContain('as far as it goes');
  });
});
