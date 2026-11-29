// SPDX-License-Identifier: GPL-3.0-only
// Settings + themes -> the one small stylesheet (and root attributes) the content script applies.
// Everything here is pure so it can be cached for first paint and unit-tested.

import type { FontChoice, Settings } from '../storage/settings';
import { BUILTIN_THEMES, DEFAULT_DARK_ID, DEFAULT_LIGHT_ID } from './builtin';
import { isDark } from './color';
import { derive } from './derive';
import type { Roles, Theme } from './types';

export interface Compiled {
  /** Rules for `html[data-xc]`: color roles per X scheme, plus the font and text-size levers. */
  css: string;
  /** Attributes to set on <html>. A missing key means "remove". */
  attrs: Record<string, string>;
  /**
   * The X color scheme to pin `html[data-theme]` to, or null to let X decide. A single theme
   * pins X to that theme's own light/dark nature so X's `dark:` styles (QR code, logos,
   * illustrations) agree with the palette we paint.
   */
  pinScheme: 'light' | 'dark' | null;
  /**
   * The page color painted under X's light and dark schemes (for <meta name=theme-color>), or
   * null when nothing is painted. Equal in single mode.
   */
  page: { light: string; dark: string } | null;
}

const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji"';

export const FONT_STACKS: Record<Exclude<FontChoice, 'x'>, string> = {
  sans: `ui-sans-serif,-apple-system,"Segoe UI",system-ui,Roboto,"Helvetica Neue",Arial,sans-serif,${EMOJI}`,
  serif: `ui-serif,"Iowan Old Style","Palatino Linotype",Georgia,serif,${EMOJI}`,
  mono: `ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace,${EMOJI}`,
  rounded: `ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN",system-ui,sans-serif,${EMOJI}`,
};

const ROLE_VARS: readonly (readonly [string, keyof Roles])[] = [
  ['page', 'page'],
  ['surface', 'surface'],
  ['elevated', 'elevated'],
  ['hover', 'hover'],
  ['border', 'border'],
  ['border-strong', 'borderStrong'],
  ['text', 'text'],
  ['text-2', 'textSecondary'],
  ['text-2-strong', 'textSecondaryStrong'],
  ['accent-fill', 'accentFill'],
  ['on-accent', 'onAccent'],
  ['accent', 'accent'],
  ['link', 'link'],
  ['like', 'like'],
  ['repost', 'repost'],
  ['success', 'success'],
  ['danger', 'danger'],
  ['danger-strong', 'dangerStrong'],
  ['on-danger', 'onDanger'],
  ['focus', 'focus'],
];

/** The `--xc-*` declarations for one theme, as a `;`-joined string. */
export function themeDeclarations(theme: Theme): string {
  const { roles } = derive(theme);
  const vars = ROLE_VARS.map(([name, key]) => `--xc-${name}:${roles[key]}`);
  vars.push(`--xc-scheme:${roles.dark ? 'dark' : 'light'}`);
  vars.push(`--xc-dark-end:${roles.dark ? roles.page : roles.text}`);
  vars.push(`--xc-light-end:${roles.dark ? roles.text : roles.page}`);
  return vars.join(';');
}

export function findTheme(id: string, custom: readonly Theme[]): Theme | undefined {
  return custom.find((t) => t.id === id) ?? BUILTIN_THEMES.find((t) => t.id === id);
}

function resolve(id: string, fallbackId: string, custom: readonly Theme[]): Theme {
  const theme = findTheme(id, custom) ?? findTheme(fallbackId, []);
  if (!theme) throw new Error(`missing built-in theme ${fallbackId}`);
  return theme;
}

/** The theme(s) a given settings object shows: `[forLightX, forDarkX]`. */
export function activeThemes(settings: Settings, custom: readonly Theme[]): [Theme, Theme] {
  if (settings.scheme === 'auto') {
    return [
      resolve(settings.light, DEFAULT_LIGHT_ID, custom),
      resolve(settings.dark, DEFAULT_DARK_ID, custom),
    ];
  }
  const one = resolve(settings.theme, DEFAULT_DARK_ID, custom);
  return [one, one];
}

const num = (n: number) => String(Math.round(n * 1000) / 1000);

export function compile(settings: Settings, custom: readonly Theme[]): Compiled {
  const [light, dark] = activeThemes(settings, custom);
  return compileThemes(settings, light, dark);
}

/** Compiles settings against already-resolved themes: `light` for X's light scheme, `dark` for dark. */
export function compileThemes(settings: Settings, light: Theme, dark: Theme): Compiled {
  if (!settings.enabled) return { css: '', attrs: {}, pinScheme: null, page: null };
  const sameTheme = settings.scheme === 'single' || light === dark;
  const L = themeDeclarations(light);
  const D = sameTheme ? L : themeDeclarations(dark);
  const lightPage = derive(light).roles.page;
  const page = { light: lightPage, dark: sameTheme ? lightPage : derive(dark).roles.page };

  const rules = [`html[data-xc]{${L}}`];
  if (D !== L) {
    rules.push(`html[data-xc][data-theme="dark"]{${D}}`);
    rules.push(`@media (prefers-color-scheme:dark){html[data-xc]:not([data-theme]){${D}}}`);
  }
  const levers = [`--x-font-scale:${num(settings.fontScale)}`];
  if (settings.font !== 'x') levers.push(`--xc-font:${FONT_STACKS[settings.font]}`);
  rules.push(`html[data-xc]{${levers.join(';')}}`);

  const attrs: Record<string, string> = { 'data-xc': '' };
  if (settings.font !== 'x') attrs['data-xc-font'] = settings.font;
  // Only a single theme owns X's scheme; in auto mode X's own light/dark choice selects the slot.
  const pinScheme =
    settings.scheme === 'single' ? (isDark(light.tokens.bg) ? 'dark' : 'light') : null;
  return { css: rules.join('\n'), attrs, pinScheme, page };
}
