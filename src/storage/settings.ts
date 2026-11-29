// SPDX-License-Identifier: GPL-3.0-only
import { DEFAULT_DARK_ID, DEFAULT_LIGHT_ID } from '../theme/builtin';

export type FontChoice = 'x' | 'sans' | 'serif' | 'mono' | 'rounded';
export type Scheme = 'single' | 'auto';

export interface Settings {
  /** Master switch: off leaves x.com exactly as X ships it. */
  enabled: boolean;
  /**
   * `single`: one theme everywhere, whatever X's own light/dark setting says.
   * `auto`: separate light and dark choices that follow X's setting (which follows the OS).
   */
  scheme: Scheme;
  theme: string;
  light: string;
  dark: string;
  font: FontChoice;
  /** Multiplies X's type scale. 1 = X default. */
  fontScale: number;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  scheme: 'single',
  theme: DEFAULT_DARK_ID,
  light: DEFAULT_LIGHT_ID,
  dark: DEFAULT_DARK_ID,
  font: 'x',
  fontScale: 1,
};

export const FONT_CHOICES: readonly { id: FontChoice; label: string }[] = [
  { id: 'x', label: 'X default' },
  { id: 'sans', label: 'System sans' },
  { id: 'serif', label: 'System serif' },
  { id: 'mono', label: 'System mono' },
  { id: 'rounded', label: 'System rounded' },
];

export const FONT_SCALE_RANGE = { min: 0.85, max: 1.25, step: 0.05 } as const;

/**
 * Turns any stored value (missing, stale, partial or hand-edited) into valid settings: each
 * field of the wrong type falls back to its default, enums are checked and numbers clamped.
 * Only known fields are returned, so keys left by older builds are dropped.
 */
export function normalizeSettings(raw: unknown): Settings {
  const r: Record<string, unknown> = typeof raw === 'object' && raw !== null ? { ...raw } : {};
  const d = DEFAULT_SETTINGS;
  const id = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback);
  const clamp = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : d.enabled,
    scheme: r.scheme === 'auto' ? 'auto' : 'single',
    theme: id(r.theme, d.theme),
    light: id(r.light, d.light),
    dark: id(r.dark, d.dark),
    font: FONT_CHOICES.find((f) => f.id === r.font)?.id ?? d.font,
    fontScale: clamp(r.fontScale, FONT_SCALE_RANGE.min, FONT_SCALE_RANGE.max, d.fontScale),
  };
}
