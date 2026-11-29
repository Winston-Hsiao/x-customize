// SPDX-License-Identifier: GPL-3.0-only

/**
 * The color tokens a theme author supplies: eight colors, each with one job.
 *
 *  bg        page background
 *  main      accent: buttons, active tab, links
 *  caret     focus ring and text caret
 *  sub       secondary text: handles, timestamps, counts
 *  subAlt    raised surface: cards, search field, inputs
 *  text      primary text
 *  error     like heart and destructive actions
 *  errorExtra pressed state of destructive actions
 */
export interface ThemeTokens {
  bg: string;
  main: string;
  caret: string;
  sub: string;
  subAlt: string;
  text: string;
  error: string;
  errorExtra: string;
}

export const TOKEN_KEYS = [
  'bg',
  'main',
  'caret',
  'sub',
  'subAlt',
  'text',
  'error',
  'errorExtra',
] as const satisfies readonly (keyof ThemeTokens)[];

export interface Theme {
  /** Stable id. Built-ins use a snake_case id (`serika_dark`); custom themes `custom:<uuid>`. */
  id: string;
  /** Display name, lowercase. */
  name: string;
  tokens: ThemeTokens;
  /** Built-in themes cannot be edited or deleted. */
  builtin: boolean;
}

/** Every color the stylesheet consumes, resolved to concrete hex. */
export interface Roles {
  page: string;
  surface: string;
  elevated: string;
  /** A `color-mix()` overlay string, not hex: it composites over any surface. */
  hover: string;
  border: string;
  /** A 3:1 border for X's high-contrast setting. */
  borderStrong: string;
  text: string;
  textSecondary: string;
  /** Secondary text for X's high-contrast setting: held to 7:1 where the hue allows. */
  textSecondaryStrong: string;
  accentFill: string;
  onAccent: string;
  accent: string;
  link: string;
  like: string;
  repost: string;
  /** Success label text: the repost hue held to 4.5:1. */
  success: string;
  danger: string;
  dangerStrong: string;
  onDanger: string;
  focus: string;
  dark: boolean;
}

/** One entry per color that derivation had to move, so the UI never changes a color silently. */
export interface Adjustment {
  role: keyof Roles;
  from: string;
  to: string;
  reason: string;
}
