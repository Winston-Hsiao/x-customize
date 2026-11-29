// SPDX-License-Identifier: GPL-3.0-only
// The theme engine: owns the saved state, persists changes to storage.sync, renders the saved
// state (plus any hover preview) through the renderer, and keeps the first-paint mirror in
// localStorage in step with what is saved.

import {
  MAX_CUSTOM_THEMES,
  readSynced,
  type SyncedState,
  sanitizeCustomThemes,
  watchSynced,
  writeSynced,
} from '../storage/items';
import { normalizeSettings, type Settings } from '../storage/settings';
import { DEFAULT_DARK_ID, DEFAULT_LIGHT_ID } from '../theme/builtin';
import { isHexColor } from '../theme/color';
import { activeThemes, compileThemes, findTheme } from '../theme/compile';
import { type Theme, TOKEN_KEYS } from '../theme/types';
import { encodeMirror, readMirrorText, writeMirrorText } from './mirror';
import { naturalScheme, type Renderer } from './renderer';

export type EngineState = SyncedState;

/** What a preview temporarily replaces. Nothing here is ever persisted. */
export interface PreviewOverride {
  settings?: Partial<Settings>;
  custom?: Theme[];
}

export type XScheme = 'light' | 'dark';

/**
 * The persisting methods write storage first and publish the new state (and mirror) only once
 * the write succeeded. On failure they reject with a user-readable Error and the state is
 * unchanged. They run one at a time, each against the current stored value.
 */
export interface Engine {
  getState(): EngineState;
  subscribe(listener: (state: EngineState) => void): () => void;
  /** Render with `override` applied on top of saved state, without saving. */
  preview(override: PreviewOverride): void;
  /** Drop any preview and show saved state again. */
  endPreview(): void;
  update(patch: Partial<Settings>): Promise<void>;
  toggleFavorite(id: string): Promise<void>;
  /** Saves `theme` and, in the same write, applies `select` (e.g. to make it the active theme). */
  saveCustom(theme: Theme, select?: Partial<Settings>): Promise<void>;
  deleteCustom(id: string): Promise<void>;
  /** The color scheme X itself would show: the OS/night_mode choice, ignoring our pin. */
  xScheme(): XScheme;
  /** Releases storage watchers and the renderer's page observers. */
  destroy(): void;
}

/** Throws a user-readable message when a theme can't be saved. */
function validateTheme(theme: Theme): void {
  if (!theme.name.trim()) throw new Error('Give the theme a name.');
  for (const key of TOKEN_KEYS) {
    if (!isHexColor(theme.tokens[key])) throw new Error(`"${key}" is not a hex color.`);
  }
}

/**
 * Stops storage watchers. When the extension has been reloaded, Chrome has already removed the
 * extension API from this page and unsubscribing throws "Extension context invalidated"; the
 * listeners went away with the context, so there is nothing left to release.
 */
function stopWatching(stops: readonly (() => void)[]): void {
  for (const stop of stops) {
    try {
      stop();
    } catch {
      // The context is gone.
    }
  }
}

/**
 * Starts the engine on top of `renderer`, which may already show the first-paint mirror. The
 * engine owns the renderer from here on and disposes it in `destroy()`.
 */
export async function startEngine(renderer: Renderer): Promise<Engine> {
  // Watch before reading, so a change from another tab that lands while the snapshot is being
  // read is not lost: until the snapshot exists, changes are buffered and applied on top of it.
  let state: EngineState | null = null;
  const early: Partial<EngineState> = {};
  const receive = (next: Partial<EngineState>) => {
    if (state) publish(next, false);
    else Object.assign(early, next);
  };
  const unwatch = [watchSynced(receive)];
  let snapshot: EngineState;
  try {
    snapshot = await readSynced();
  } catch (err) {
    stopWatching(unwatch);
    throw err;
  }

  let previewing: PreviewOverride | null = null;
  /** Bumped by every preview change, so a commit only ends the preview it started under. */
  let previewGen = 0;
  let mirrorText = readMirrorText();
  let queue: Promise<unknown> = Promise.resolve();
  let destroyed = false;
  const listeners = new Set<(s: EngineState) => void>();
  const current = () => state ?? snapshot;

  const paint = () => {
    const base = current();
    const settings = previewing?.settings
      ? normalizeSettings({ ...base.settings, ...previewing.settings })
      : base.settings;
    const [light, dark] = activeThemes(settings, previewing?.custom ?? base.custom);
    renderer.paint(compileThemes(settings, light, dark));
  };

  /** Mirrors the saved look; skipped when it is what the mirror already holds. */
  const persistMirror = () => {
    const { settings, custom } = current();
    const text = encodeMirror(settings, ...activeThemes(settings, custom));
    if (text === mirrorText) return;
    mirrorText = text;
    writeMirrorText(text);
  };

  /** A preview that names a theme which no longer exists can't be shown any more. */
  const previewResolves = (p: PreviewOverride, saved: Theme[]) => {
    const custom = p.custom ?? saved;
    const ids = [p.settings?.theme, p.settings?.light, p.settings?.dark];
    return ids.every((id) => id === undefined || findTheme(id, custom) !== undefined);
  };

  /** Adopts saved state. Repaints (keeping a live preview) and notifies only on a real change. */
  function publish(next: Partial<EngineState>, endPreview: boolean) {
    const merged = { ...current(), ...next };
    const changed = JSON.stringify(merged) !== JSON.stringify(current());
    const dropPreview =
      previewing !== null &&
      (endPreview || (changed && !previewResolves(previewing, merged.custom)));
    if (dropPreview) {
      previewing = null;
      previewGen++;
    }
    if (!changed) {
      if (dropPreview) paint();
      return;
    }
    state = merged;
    paint();
    persistMirror();
    for (const l of listeners) l(merged);
  }

  /**
   * Runs persisting operations one at a time, in call order. Each `change` gets what storage
   * holds right then, not this tab's copy, so a write from another tab is only lost if it lands
   * in the one round trip between that read and this write. The result is written and then
   * published. A write of several items that fails may have partly landed, so storage is re-read
   * and shown then.
   */
  const mutate = (change: (stored: EngineState) => Partial<EngineState>): Promise<void> => {
    const gen = previewGen;
    const run = queue.then(async () => {
      if (destroyed) throw new Error('x-customize was reloaded. Try again.');
      const next = change(await readSynced());
      try {
        await writeSynced(next);
      } catch (err) {
        if (Object.keys(next).length > 1) {
          await readSynced().then(
            (durable) => publish(durable, false),
            () => undefined,
          );
        }
        throw err;
      }
      publish(next, previewGen === gen);
    });
    queue = run.catch(() => undefined);
    return run;
  };

  state = { ...snapshot, ...early };
  paint();
  persistMirror();

  return {
    getState: current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    preview(override) {
      if (destroyed) return;
      previewGen++;
      previewing = override;
      paint();
    },
    endPreview() {
      if (destroyed || !previewing) return;
      previewGen++;
      previewing = null;
      paint();
    },
    update: (patch) =>
      mutate((stored) => ({ settings: normalizeSettings({ ...stored.settings, ...patch }) })),
    toggleFavorite: (id) =>
      mutate(({ favorites }) => ({
        favorites: favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id],
      })),
    saveCustom: (theme, select) =>
      mutate((stored) => {
        validateTheme(theme);
        const [clean] = sanitizeCustomThemes([{ ...theme, builtin: false }]);
        if (!clean) throw new Error('Built-in themes cannot be overwritten.');
        const exists = stored.custom.some((t) => t.id === clean.id);
        if (!exists && stored.custom.length >= MAX_CUSTOM_THEMES) {
          throw new Error(
            `You can keep up to ${MAX_CUSTOM_THEMES} custom themes. Delete one first.`,
          );
        }
        const custom = exists
          ? stored.custom.map((t) => (t.id === clean.id ? clean : t))
          : [...stored.custom, clean];
        if (!select) return { custom };
        return { custom, settings: normalizeSettings({ ...stored.settings, ...select }) };
      }),
    deleteCustom: (id) =>
      mutate((stored) => {
        const fallback = (value: string, fb: string) => (value === id ? fb : value);
        const s = stored.settings;
        return {
          custom: stored.custom.filter((t) => t.id !== id),
          favorites: stored.favorites.filter((f) => f !== id),
          settings: {
            ...s,
            theme: fallback(s.theme, DEFAULT_DARK_ID),
            light: fallback(s.light, DEFAULT_LIGHT_ID),
            dark: fallback(s.dark, DEFAULT_DARK_ID),
          },
        };
      }),
    xScheme() {
      if (current().settings.scheme === 'single') return naturalScheme();
      const attr = document.documentElement.getAttribute('data-theme');
      return attr === 'dark' || attr === 'light' ? attr : naturalScheme();
    },
    destroy() {
      destroyed = true;
      stopWatching(unwatch);
      listeners.clear();
      renderer.dispose();
    },
  };
}
