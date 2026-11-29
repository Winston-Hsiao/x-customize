// SPDX-License-Identifier: GPL-3.0-only
// What the picker's views share: the engine, the settings key a click assigns to, and the
// panel-level status line.

import type { Engine, EngineState } from '../engine/engine';
import type { Theme } from '../theme/types';

/** `theme` in single-scheme mode, else the slot (`light`/`dark`) being assigned. */
export type ThemeKey = 'theme' | 'light' | 'dark';

export interface PickerContext {
  engine: Engine;
  themeKey(): ThemeKey;
  /** The id currently saved under `themeKey()`. */
  selectedId(state?: EngineState): string;
  /** Shows a message in the panel's status line; errors stay until replaced. */
  status(message: string, tone?: 'info' | 'error'): void;
  /** Opens the custom theme editor; with no theme, a new one seeded from the active theme. */
  openEditor(theme?: Theme): void;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
