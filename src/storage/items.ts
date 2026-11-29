// SPDX-License-Identifier: GPL-3.0-only
// Persistent state. Everything is small, so it lives in storage.sync (falls back to local
// storage when Chrome sync is off). Hover previews never touch these: sync is rate limited.
// Synced values can be edited by hand or by another version of the extension, so every read
// goes through the sanitizers below before it reaches the renderer or the picker.

import { browser } from 'wxt/browser';
import { BUILTIN_THEMES } from '../theme/builtin';
import { isHexColor, normalizeHex } from '../theme/color';
import { type Theme, type ThemeTokens, TOKEN_KEYS } from '../theme/types';
import { normalizeSettings, type Settings } from './settings';

/** Everything that is synced, already sanitized. */
export interface SyncedState {
  settings: Settings;
  /** Theme ids, in the order the user starred them. */
  favorites: string[];
  custom: Theme[];
}

type Field = keyof SyncedState;

/** The storage.sync key each field is stored under. */
const SYNC_KEYS: Record<Field, string> = {
  settings: 'settings',
  favorites: 'favorites',
  custom: 'customThemes',
};
const FIELDS = Object.keys(SYNC_KEYS) as Field[];

/** Sanitizes the stored values of the fields present in `raw` (keyed by storage key). */
function sanitizeFields(raw: Record<string, unknown>, fields: readonly Field[]) {
  const out: Partial<SyncedState> = {};
  for (const field of fields) {
    const value = raw[SYNC_KEYS[field]];
    if (field === 'settings') out.settings = normalizeSettings(value);
    else if (field === 'favorites') out.favorites = sanitizeFavorites(value);
    else out.custom = sanitizeCustomThemes(value);
  }
  return out;
}

/**
 * Reads all synced state in one storage call. Nothing in this module touches storage until a
 * function is called: a content script can be invalidated (the extension reloaded or updated)
 * right after injection, and a read started at module load would then reject with nobody to
 * catch it.
 */
export async function readSynced(): Promise<SyncedState> {
  const raw = await browser.storage.sync.get(Object.values(SYNC_KEYS));
  return sanitizeFields(raw, FIELDS) as SyncedState;
}

/** Calls `onChange` with the sanitized fields another write changed. Returns the unsubscribe. */
export function watchSynced(onChange: (next: Partial<SyncedState>) => void): () => void {
  const area = browser.storage.sync;
  const listener: Parameters<typeof area.onChanged.addListener>[0] = (changes) => {
    const fields = FIELDS.filter((f) => SYNC_KEYS[f] in changes);
    if (fields.length === 0) return;
    const raw = Object.fromEntries(
      fields.map((f) => [SYNC_KEYS[f], changes[SYNC_KEYS[f]]?.newValue]),
    );
    onChange(sanitizeFields(raw, fields));
  };
  area.onChanged.addListener(listener);
  return () => area.onChanged.removeListener(listener);
}

/**
 * Writes the given fields in one storage.sync call after checking each against the per-item
 * quota. Rejects with a user-readable Error.
 */
export async function writeSynced(next: Partial<SyncedState>): Promise<void> {
  const values: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const value = next[field];
    if (value === undefined) continue;
    const bytes = new TextEncoder().encode(SYNC_KEYS[field] + JSON.stringify(value)).length;
    if (bytes > SYNC_ITEM_QUOTA) {
      throw new Error(
        field === 'custom'
          ? 'Your custom themes no longer fit in Chrome sync storage. Shorten a name or delete a theme.'
          : 'That change is too large for Chrome sync storage.',
      );
    }
    values[SYNC_KEYS[field]] = value;
  }
  try {
    await browser.storage.sync.set(values);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Couldn't save to Chrome storage: ${reason}`, { cause });
  }
}

/**
 * A soft cap that keeps the theme list browsable. It does not guarantee the list fits in one
 * sync item: names can be multi-byte, so the byte check in `writeSynced` is the authoritative one.
 */
export const MAX_CUSTOM_THEMES = 24;

/** chrome.storage.sync.QUOTA_BYTES_PER_ITEM: key length plus the JSON of the value, in bytes. */
export const SYNC_ITEM_QUOTA = 8192;

/** Keeps string ids only, first occurrence wins. */
export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id): id is string => typeof id === 'string' && id !== ''))];
}

const BUILTIN_IDS = new Set(BUILTIN_THEMES.map((t) => t.id));

/** One stored custom theme, normalized, or null when any part of it is unusable. */
function sanitizeTheme(raw: unknown): Theme | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { id, name, tokens, builtin } = raw as Record<string, unknown>;
  if (typeof id !== 'string' || !id || BUILTIN_IDS.has(id)) return null;
  if (typeof name !== 'string' || !name.trim() || builtin !== false) return null;
  if (typeof tokens !== 'object' || tokens === null) return null;
  const clean: Partial<ThemeTokens> = {};
  for (const key of TOKEN_KEYS) {
    const value = (tokens as Record<string, unknown>)[key];
    if (typeof value !== 'string' || !isHexColor(value)) return null;
    clean[key] = normalizeHex(value);
  }
  return { id, name: name.trim(), tokens: clean as ThemeTokens, builtin: false };
}

/** Drops malformed themes and later duplicates of an id; never throws. */
export function sanitizeCustomThemes(raw: unknown): Theme[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Theme[] = [];
  for (const entry of raw) {
    const theme = sanitizeTheme(entry);
    if (!theme || seen.has(theme.id)) continue;
    seen.add(theme.id);
    out.push(theme);
  }
  return out;
}
