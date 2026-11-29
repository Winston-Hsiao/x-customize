// SPDX-License-Identifier: GPL-3.0-only
// The first-paint mirror: a copy of the saved look in x.com's localStorage, read synchronously
// at document_start so a navigation paints our theme before X's own scripts run.
//
// x.com's own scripts can read and write this entry, so it is untrusted input. It holds only
// values (no CSS, no theme names or ids): the switch, the scheme mode, the eight colors of the
// two resolved themes, the font choice and the text size. Every field is validated strictly and
// the stylesheet is rebuilt locally; anything unexpected (including a field this build no longer
// writes) discards the whole entry and the page waits for the authoritative read from extension
// storage.

import {
  FONT_CHOICES,
  FONT_SCALE_RANGE,
  type FontChoice,
  type Scheme,
  type Settings,
} from '../storage/settings';
import { normalizeHex } from '../theme/color';
import { type Compiled, compileThemes } from '../theme/compile';
import { type Theme, type ThemeTokens, TOKEN_KEYS } from '../theme/types';

export const MIRROR_KEY = 'xc:boot';

interface Mirror {
  v: 2;
  enabled: boolean;
  scheme: Scheme;
  /** Tokens of the theme shown when X is light (in single mode, the one theme). */
  light: ThemeTokens;
  /** Tokens of the theme shown when X is dark (in single mode, the same as `light`). */
  dark: ThemeTokens;
  font: FontChoice;
  fontScale: number;
}

const MIRROR_FIELDS = ['v', 'enabled', 'scheme', 'light', 'dark', 'font', 'fontScale'];

/** A valid mirror is ~350 characters; anything far longer is not ours and is not parsed. */
const MAX_MIRROR_LENGTH = 4096;

const tokensOf = (theme: Theme): ThemeTokens =>
  Object.fromEntries(
    TOKEN_KEYS.map((k) => [k, normalizeHex(theme.tokens[k])]),
  ) as unknown as ThemeTokens;

/** Serializes the saved look; `light`/`dark` are the themes `activeThemes` resolved. */
export function encodeMirror(settings: Settings, light: Theme, dark: Theme): string {
  const mirror: Mirror = {
    v: 2,
    enabled: settings.enabled,
    scheme: settings.scheme,
    light: tokensOf(light),
    dark: tokensOf(dark),
    font: settings.font,
    fontScale: settings.fontScale,
  };
  return JSON.stringify(mirror);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const hasExactly = (o: Record<string, unknown>, keys: readonly string[]) => {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(o, k));
};

const inRange = (v: unknown, range: { min: number; max: number }): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= range.min && v <= range.max;

function parseTokens(v: unknown): ThemeTokens | null {
  if (!isPlainObject(v) || !hasExactly(v, TOKEN_KEYS)) return null;
  for (const key of TOKEN_KEYS) {
    const value = v[key];
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/.test(value)) return null;
  }
  return v as unknown as ThemeTokens;
}

/** The validated mirror, or null for anything this build did not write itself. */
function parseMirror(raw: string): Mirror | null {
  if (raw.length > MAX_MIRROR_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(data) || !hasExactly(data, MIRROR_FIELDS) || data.v !== 2) return null;
  const { enabled, scheme, font, fontScale } = data;
  const light = parseTokens(data.light);
  const dark = parseTokens(data.dark);
  if (typeof enabled !== 'boolean' || (scheme !== 'single' && scheme !== 'auto')) return null;
  if (!light || !dark || !FONT_CHOICES.some((f) => f.id === font)) return null;
  if (!inRange(fontScale, FONT_SCALE_RANGE)) return null;
  return { v: 2, enabled, scheme, light, dark, font: font as FontChoice, fontScale };
}

/** Rebuilds the stylesheet from a mirror string, or null when it is missing or invalid. */
export function decodeMirror(raw: string | null): Compiled | null {
  const mirror = raw === null ? null : parseMirror(raw);
  if (!mirror) return null;
  const theme = (tokens: ThemeTokens): Theme => ({ id: '', name: '', tokens, builtin: false });
  const settings: Settings = {
    enabled: mirror.enabled,
    scheme: mirror.scheme,
    theme: '',
    light: '',
    dark: '',
    font: mirror.font,
    fontScale: mirror.fontScale,
  };
  return compileThemes(settings, theme(mirror.light), theme(mirror.dark));
}

/** The stored mirror string, or null when absent or localStorage is unavailable. */
export function readMirrorText(): string | null {
  try {
    return localStorage.getItem(MIRROR_KEY);
  } catch {
    return null;
  }
}

export function writeMirrorText(text: string): void {
  try {
    localStorage.setItem(MIRROR_KEY, text);
  } catch {
    // Quota or privacy mode: the theme still applies, just not before first paint.
  }
}
