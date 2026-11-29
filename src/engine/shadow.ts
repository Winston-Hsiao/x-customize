// SPDX-License-Identifier: GPL-3.0-only
// Themes X's open shadow roots. Sub-apps such as Chat ship their own copy of X's stylesheet
// inside a shadow root, where `:host` and nested `[data-theme]` islands redeclare every --x-*
// token; no rule outside the root can beat a declaration on a descendant inside it. So each
// root gets its own <style data-xc-shadow>: the token map of surfaces.css with !important, which
// wins over the sub-app's declarations whatever their specificity or order. The --xc-* values
// inherit into the shadow tree from <html>, so they need no copy.
//
// The page-world hook (src/entrypoints/shadow-hook.content.ts) fires `xc-shadow` on each new
// shadow host; roots already open when the themer starts (a script injected into an open tab)
// are found by one walk of the document. Closed roots are unreachable, and so are hosts that
// are not in the document yet when their root is attached (the event cannot reach the document
// listener).

import surfaces from '../entrypoints/x.content/surfaces.css?raw';

export const SHADOW_EVENT = 'xc-shadow';
const STYLE_ATTR = 'data-xc-shadow';
const START = '/* xc:tokens:start */';
const END = '/* xc:tokens:end */';
const HIGH_CONTRAST = '[data-high-contrast="true"] :is([data-theme], .dark-theme, .light-theme)';

const important = (block: string) =>
  block
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => `  ${d} !important;`)
    .join('\n');

/**
 * The marked declaration block of `source`, each made !important, for use inside a root, plus
 * X's high-contrast overrides. The document gates those on html[data-high-contrast=true]; from
 * inside a root, :host-context() reaches that attribute across shadow boundaries in Chrome.
 */
export function shadowCss(source: string): string {
  const start = source.indexOf(START);
  const end = source.indexOf(END, start);
  if (start < 0 || end < 0) throw new Error('x-customize: surfaces.css lost its token markers');
  const contrast = source.indexOf(HIGH_CONTRAST);
  const open = source.indexOf('{', contrast);
  const close = source.indexOf('}', open);
  if (contrast < 0 || open < 0 || close < 0) {
    throw new Error('x-customize: surfaces.css lost its high-contrast block');
  }
  const hc = ':host-context(html[data-high-contrast="true"])';
  return [
    `:host, [data-theme], .dark-theme, .light-theme {\n${important(source.slice(start + START.length, end))}\n}`,
    // Later and more specific than the block above, as in surfaces.css.
    `${hc}, ${hc} :is([data-theme], .dark-theme, .light-theme) {\n${important(source.slice(open + 1, close))}\n}`,
    // Same pairing as the page-level ::selection rule in surfaces.css.
    '::selection {\n  background: var(--xc-accent-fill) !important;\n  color: var(--xc-on-accent) !important;\n}',
  ].join('\n');
}

export interface ShadowThemer {
  /**
   * Adds the token map to every known root, or removes it: with theming off the --xc-*
   * variables are undefined and the !important declarations would blank X's own tokens.
   */
  setEnabled(enabled: boolean): void;
  /**
   * Stops listening. Attached styles stay, like the root stylesheet: a newer content script
   * takes over, and each known host is announced again so that copy adopts its style.
   */
  dispose(): void;
}

export function createShadowThemer(css: string = shadowCss(surfaces)): ShadowThemer {
  const roots = new Set<WeakRef<ShadowRoot>>();
  // Drops the reference of a collected root, so the set only grows with live roots.
  const collected = new FinalizationRegistry<WeakRef<ShadowRoot>>((ref) => roots.delete(ref));
  const known = new WeakSet<ShadowRoot>();
  /** The style this copy put in (or adopted from an older copy in) each root. */
  const owned = new WeakMap<ShadowRoot, Element>();
  // Unknown until the first paint: until then a style left by an older copy is left alone.
  let enabled: boolean | null = null;

  const existing = (root: ShadowRoot) => {
    const style = owned.get(root);
    if (style?.parentNode === root) return style;
    for (const el of root.children) {
      if (el.localName === 'style' && el.hasAttribute(STYLE_ATTR)) return el;
    }
    return null;
  };

  const sync = (root: ShadowRoot) => {
    if (enabled === null) return;
    const style = existing(root);
    if (!enabled) {
      style?.remove();
      owned.delete(root);
      return;
    }
    if (style) {
      if (style.textContent !== css) style.textContent = css;
      owned.set(root, style);
      return;
    }
    const added = document.createElement('style');
    added.setAttribute(STYLE_ATTR, '');
    added.textContent = css;
    root.append(added);
    owned.set(root, added);
  };

  /** Live roots; dead references are dropped. */
  const live = () => {
    const out: ShadowRoot[] = [];
    for (const ref of roots) {
      const root = ref.deref();
      if (root) out.push(root);
      else roots.delete(ref);
    }
    return out;
  };

  // A sub-app may replace its root's children (innerHTML, replaceChildren) after attaching it,
  // which drops our style with them, or restore a cached copy of it after theming went off.
  // Watching direct children only is cheap; each root is repaired once per batch: re-added
  // while on and gone, removed while off and put back.
  const observer = new MutationObserver((records) => {
    const targets = new Set<ShadowRoot>();
    for (const { target, addedNodes } of records) {
      if (
        enabled ||
        [...addedNodes].some((n) => n instanceof Element && n.hasAttribute(STYLE_ATTR))
      )
        targets.add(target as ShadowRoot);
    }
    for (const root of targets) {
      if (!enabled || owned.get(root)?.parentNode !== root) sync(root);
    }
  });

  const register = (root: ShadowRoot) => {
    if (!known.has(root)) {
      known.add(root);
      const ref = new WeakRef(root);
      roots.add(ref);
      collected.register(root, ref);
      observer.observe(root, { childList: true });
    }
    sync(root);
  };

  const onShadow = (event: Event) => {
    // The innermost host: a nested host is retargeted to its outermost one in event.target.
    const host = event.composedPath()[0];
    const root = host instanceof Element ? host.shadowRoot : null;
    if (root) register(root);
  };
  document.addEventListener(SHADOW_EVENT, onShadow, true);

  /** Roots opened before this copy listened, nested ones included. */
  const scan = (scope: Document | ShadowRoot) => {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const root = (node as Element).shadowRoot;
      if (root) {
        register(root);
        scan(root);
      }
    }
  };
  scan(document);

  return {
    setEnabled(next) {
      if (next === enabled) return;
      enabled = next;
      for (const root of live()) sync(root);
    },
    dispose() {
      document.removeEventListener(SHADOW_EVENT, onShadow, true);
      observer.disconnect();
      const hosts = live().map((root) => root.host);
      roots.clear();
      // The newer copy registers its listener synchronously after this one is invalidated.
      queueMicrotask(() => {
        for (const host of hosts) {
          host.dispatchEvent(new CustomEvent(SHADOW_EVENT, { bubbles: true, composed: true }));
        }
      });
    },
  };
}
