// SPDX-License-Identifier: GPL-3.0-only
// Puts compiled output on the page: root attributes, the #xc-vars stylesheet, X's color scheme
// pin, <meta name=theme-color> and the token map in open shadow roots. One renderer per
// content-script instance; the first-paint mirror and the engine both paint through it, so its
// data-theme guard exists from the very first pinned paint, before X's inline head script can
// win the race.

import type { Compiled } from '../theme/compile';
import type { XScheme } from './engine';
import { createShadowThemer } from './shadow';

export interface Renderer {
  /** Applies `compiled`. The scheme pin is re-asserted on every call, even when nothing changed. */
  paint(compiled: Compiled): void;
  /**
   * Stops observing the page. The painted theme stays: a disposed renderer belongs to a content
   * script that a newer instance replaced, and that instance adopts the same stylesheet and
   * marks, so removing them here would only flash X's own colors in between.
   */
  dispose(): void;
}

const STYLE_ID = 'xc-vars';
const MANAGED_ATTRS = ['data-xc', 'data-xc-font'] as const;
/** Marks that data-theme carries our pin, so whichever instance unpins knows to restore X's. */
const PIN_ATTR = 'data-xc-pin';

const root = () => document.documentElement;

/**
 * What X would choose by itself: its `night_mode` cookie (0 light; 1 or 2 dark), else the OS.
 * Mirrors the inline script X runs before first paint.
 */
export function naturalScheme(): XScheme {
  const cookie = /(?:^|;\s*)night_mode=(\d)/.exec(document.cookie)?.[1];
  if (cookie === '0') return 'light';
  if (cookie === '1' || cookie === '2') return 'dark';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function createRenderer(): Renderer {
  let current: Compiled | null = null;
  let observer: MutationObserver | null = null;
  let disposed = false;
  const shadows = createShadowThemer();

  const reconcilePin = () => {
    const el = root();
    const pin = current?.pinScheme ?? null;
    if (pin) {
      if (!el.hasAttribute(PIN_ATTR)) el.setAttribute(PIN_ATTR, '');
      if (el.getAttribute('data-theme') !== pin) el.setAttribute('data-theme', pin);
    } else if (el.hasAttribute(PIN_ATTR)) {
      el.removeAttribute(PIN_ATTR);
      el.setAttribute('data-theme', naturalScheme());
    }
  };

  /** The page color showing now, by the same scheme selectors as the compiled stylesheet. */
  const pageColor = (): string => {
    const page = current?.page;
    if (!page) return '';
    const scheme = root().getAttribute('data-theme');
    const dark =
      scheme === 'dark' || (scheme === null && matchMedia('(prefers-color-scheme: dark)').matches);
    return dark ? page.dark : page.light;
  };

  /**
   * Keeps the browser chrome (mobile address bar, PWA frame) matching the page color. While
   * theming, each meta remembers X's value in data-xc-original (refreshed whenever X rewrites
   * it); when theming stops, owned metas get X's value back and are never touched again.
   */
  const syncThemeColor = () => {
    const metas = document.head?.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (!metas?.length) return;
    const page = pageColor();
    for (const meta of metas) {
      const { xcOriginal, xcApplied } = meta.dataset;
      if (!page) {
        if (xcOriginal === undefined) continue;
        meta.content = xcOriginal;
        delete meta.dataset.xcOriginal;
        delete meta.dataset.xcApplied;
        continue;
      }
      // Already ours: writing again would only wake the head observer for nothing.
      if (xcOriginal !== undefined && meta.content === page && xcApplied === page) continue;
      if (xcOriginal === undefined || meta.content !== xcApplied) {
        meta.dataset.xcOriginal = meta.content;
      }
      meta.content = page;
      meta.dataset.xcApplied = page;
    }
  };

  // X rewrites data-theme when the OS or its own display setting changes, and adds, replaces or
  // rewrites its theme-color meta on navigation. Re-assert a pinned scheme and our page color.
  const onPageChange = () => {
    reconcilePin();
    syncThemeColor();
  };
  let headWatched = false;
  /** Watches theme-color metas once <head> exists; content-only, so our data-xc-* marks don't. */
  const watchHead = () => {
    const head = document.head;
    if (!observer || headWatched || !head) return;
    observer.observe(head, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content'],
    });
    headWatched = true;
  };
  const onReady = () => {
    watchHead();
    syncThemeColor();
  };
  // At document_start the <head> metas are not parsed yet.
  const loading = document.readyState === 'loading';
  if (loading) document.addEventListener('DOMContentLoaded', onReady, { once: true });

  return {
    paint(compiled) {
      if (disposed) return;
      const changed =
        current === null ||
        current.css !== compiled.css ||
        !sameAttrs(current.attrs, compiled.attrs);
      current = compiled;
      shadows.setEnabled('data-xc' in compiled.attrs);
      if (compiled.css && !observer) {
        observer = new MutationObserver(onPageChange);
        observer.observe(root(), { attributes: true, attributeFilter: ['data-theme'] });
        watchHead();
      }
      reconcilePin();
      if (!changed) return;

      const el = root();
      for (const name of MANAGED_ATTRS) {
        if (name in compiled.attrs) el.setAttribute(name, compiled.attrs[name] ?? '');
        else el.removeAttribute(name);
      }
      let style = document.getElementById(STYLE_ID);
      if (!style) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        el.appendChild(style);
      }
      if (style.textContent !== compiled.css) style.textContent = compiled.css;
      syncThemeColor();
    },
    dispose() {
      disposed = true;
      shadows.dispose();
      observer?.disconnect();
      if (loading) document.removeEventListener('DOMContentLoaded', onReady);
    },
  };
}

function sameAttrs(a: Record<string, string>, b: Record<string, string>): boolean {
  const ak = Object.keys(a);
  return ak.length === Object.keys(b).length && ak.every((k) => a[k] === b[k]);
}
