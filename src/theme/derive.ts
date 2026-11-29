// SPDX-License-Identifier: GPL-3.0-only
// Turns the 8 author-supplied tokens into every role the stylesheet needs, while holding
// the contrast floors a feed UI needs. Anything that has to move is reported, never silent.

import {
  contrast,
  deltaE,
  ensureContrast,
  hexToOklch,
  isDark,
  minContrast,
  mix,
  mixOklab,
  normalizeHex,
  oklchToHex,
} from './color';
import type { Adjustment, Roles, Theme, ThemeTokens } from './types';

/** Contrast floors (WCAG 2.x). Text is held to AA; icon-only colors to the 3:1 UI minimum. */
const FLOORS = { text: 4.5, icon: 3 } as const;

/** Share of a status color in X's status washes (`--x-bg-success` etc. in surfaces.css). */
const WASH = 0.14;

/** Smallest t where mix(from, to, t) reaches `target` contrast against `from`. */
function solveMix(from: string, to: string, target: number): string {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (contrast(mix(from, to, mid), from) >= target) hi = mid;
    else lo = mid;
  }
  return mix(from, to, hi);
}

const hueIn = (h: number, from: number, to: number) =>
  from <= to ? h >= from && h <= to : h >= from || h <= to;

/** The label color for a fill: the theme's own bg, then its text, else black or white. */
function onColor(fill: string, tokens: ThemeTokens): string {
  const own = [tokens.bg, tokens.text].find((c) => contrast(c, fill) >= 4.5);
  if (own) return own;
  return contrast('#000000', fill) >= contrast('#ffffff', fill) ? '#000000' : '#ffffff';
}

export interface Derivation {
  roles: Roles;
  adjustments: Adjustment[];
  /** Measured contrasts for the editor's live badges. */
  checks: {
    textOnPage: number;
    textOnSurface: number;
    secondaryOnSurface: number;
    linkOnPage: number;
    linkVsTextDistance: number;
  };
}

/**
 * Derivations by token object. Theme tokens are never mutated in place (the editor replaces the
 * object on every change), so the same object always derives the same roles; this lets the
 * editor's report and the preview it triggers, and every typography preview, share one run.
 */
const cache = new WeakMap<ThemeTokens, Derivation>();

/** The roles for `theme`. The result is shared between callers: treat it as read-only. */
export function derive(theme: Pick<Theme, 'tokens'>): Derivation {
  let result = cache.get(theme.tokens);
  if (!result) {
    result = deriveUncached(theme.tokens);
    cache.set(theme.tokens, result);
  }
  return result;
}

function deriveUncached(tokens: ThemeTokens): Derivation {
  const tk: ThemeTokens = Object.fromEntries(
    Object.entries(tokens).map(([k, v]) => [k, normalizeHex(v)]),
  ) as unknown as ThemeTokens;
  const dark = isDark(tk.bg);
  const adjustments: Adjustment[] = [];
  /**
   * Holds `start` (the author's `from` token, or a color derived from it) at `target` contrast
   * on `grounds` and records any change from `from`. When no lightness of that hue reaches the
   * target, the closest result is kept and the reason says so.
   */
  const hold = (
    role: keyof Roles,
    from: string,
    start: string,
    grounds: readonly string[],
    target: number,
    why: string,
  ) => {
    const { hex, met } = ensureContrast(start, grounds, target);
    // A color already at the end of its range that still misses the target is reported too.
    if (hex !== from || !met) {
      const reason = met
        ? `${why} for ${target}:1 contrast`
        : `${why} as far as it goes; no lightness of this hue reaches ${target}:1`;
      adjustments.push({ role, from, to: hex, reason });
    }
    return hex;
  };

  const subAltRatio = contrast(tk.subAlt, tk.bg);
  const surface =
    subAltRatio >= 1.04 && subAltRatio <= 1.35
      ? tk.subAlt
      : solveMix(tk.bg, tk.text, dark ? 1.15 : 1.06);
  // Menus, sheets and dialogs: every foreground below is checked on this ground too.
  const elevated = dark ? solveMix(tk.bg, tk.text, 1.2) : tk.bg;
  const grounds = [tk.bg, surface, elevated];
  // Status text also sits on X's status washes; held there too unless that makes the page
  // ground unreachable (a midtone page), where the page wins.
  const withWash = (fg: string, wash: string) => {
    const all = [...grounds, mixOklab(tk.bg, wash, WASH)];
    return ensureContrast(fg, all, FLOORS.text).met ? all : grounds;
  };

  const textSecondary = hold('textSecondary', tk.sub, tk.sub, grounds, FLOORS.text, 'sub moved');
  const accent = hold('accent', tk.main, tk.main, grounds, FLOORS.icon, 'main moved for icons');
  // Links double as info/warning/subscribe label text, on the accent wash.
  const link = hold(
    'link',
    tk.main,
    tk.main,
    withWash(tk.main, accent),
    FLOORS.text,
    'main moved as link text',
  );

  let text = ensureContrast(tk.text, grounds, FLOORS.text);
  // Links must be distinguishable from body text (paper-like themes, or a teal-on-teal dawn).
  if (deltaE(link, text.hex) < 0.08) {
    const [L, C, h] = hexToOklch(text.hex);
    // 7:1 is a goal, not a floor; `met` keeps meaning the 4.5:1 floor on every ground.
    const { hex } = ensureContrast(oklchToHex([L, Math.min(C, 0.03), h]), grounds, 7);
    text = { hex, met: minContrast(hex, grounds) >= FLOORS.text };
  }
  if (text.hex !== tk.text || !text.met) {
    adjustments.push({
      role: 'text',
      from: tk.text,
      to: text.hex,
      reason: text.met
        ? 'text adjusted for readability and to stand apart from links'
        : `text moved as far as it goes; no lightness of this hue reaches ${FLOORS.text}:1`,
    });
  }

  const [accentL, accentC] = hexToOklch(accent);
  const [, errC, errH] = hexToOklch(tk.error);
  const errorIsRed = hueIn(errH, 330, 35) && errC > 0.08;
  const like = hold(
    'like',
    tk.error,
    errorIsRed ? tk.error : oklchToHex([accentL, Math.max(accentC, 0.16), 0]),
    grounds,
    FLOORS.icon,
    'error moved for the like icon',
  );
  // Repost green; teal when the accent already is green so the two never collide.
  const accentHue = hexToOklch(tk.main)[2];
  const repostHue = Math.abs(((accentHue - 155 + 540) % 360) - 180) < 30 ? 185 : 155;
  const repost = ensureContrast(
    oklchToHex([accentL, Math.min(Math.max(accentC, 0.11), 0.17), repostHue]),
    grounds,
    FLOORS.icon,
  ).hex;
  // Success labels ("Saved", "Following") are text: the repost hue held to 4.5:1.
  const success = ensureContrast(repost, withWash(repost, repost), FLOORS.text).hex;
  const danger = hold(
    'danger',
    tk.error,
    hueIn(errH, 330, 45) && errC > 0.08 ? tk.error : oklchToHex([accentL, 0.18, 25]),
    grounds,
    FLOORS.text,
    'error moved as destructive text',
  );
  const onDanger = onColor(danger, tk);
  // The pressed destructive fill carries the same label, so it holds text contrast against it.
  const dangerStrong = hold(
    'dangerStrong',
    tk.errorExtra,
    tk.errorExtra,
    [onDanger],
    FLOORS.text,
    'error extra moved under the destructive label',
  );
  const focus = hold(
    'focus',
    tk.caret,
    tk.caret,
    grounds,
    FLOORS.icon,
    'caret moved for the focus ring',
  );

  const roles: Roles = {
    page: tk.bg,
    surface,
    elevated,
    hover: `color-mix(in oklab, ${tk.text} ${dark ? 8 : 5}%, transparent)`,
    border: solveMix(tk.bg, tk.text, dark ? 1.6 : 1.2),
    // X's high-contrast setting: a 3:1 line (the WCAG non-text floor, above the regular
    // 1.2-1.6:1 border) and secondary text pushed from its 4.5:1 form towards 7:1.
    borderStrong: solveMix(tk.bg, text.hex, FLOORS.icon),
    text: text.hex,
    textSecondary,
    textSecondaryStrong: ensureContrast(textSecondary, grounds, 7).hex,
    accentFill: tk.main,
    onAccent: onColor(tk.main, tk),
    accent,
    link,
    like,
    repost,
    success,
    danger,
    dangerStrong,
    onDanger,
    focus,
    dark,
  };

  return {
    roles,
    adjustments,
    checks: {
      textOnPage: contrast(text.hex, tk.bg),
      textOnSurface: contrast(text.hex, surface),
      secondaryOnSurface: contrast(textSecondary, surface),
      linkOnPage: contrast(link, tk.bg),
      linkVsTextDistance: deltaE(link, text.hex),
    },
  };
}
