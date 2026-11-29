// @vitest-environment happy-dom
// SPDX-License-Identifier: GPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest';
import {
  createShadowThemer,
  SHADOW_EVENT,
  type ShadowThemer,
  shadowCss,
} from '../../src/engine/shadow';
import surfaces from '../../src/entrypoints/x.content/surfaces.css?raw';

const themers: ShadowThemer[] = [];
const themer = () => {
  const t = createShadowThemer();
  themers.push(t);
  return t;
};

/** What the page-world hook does: attach, then announce the host. */
function host(mode: ShadowRootMode = 'open', parent: ParentNode = document.body): HTMLElement {
  const el = document.createElement('div');
  parent.append(el);
  el.attachShadow({ mode });
  announce(el);
  return el;
}
const announce = (el: Element) =>
  el.dispatchEvent(new CustomEvent(SHADOW_EVENT, { bubbles: true, composed: true }));
const styles = (el: Element) => el.shadowRoot?.querySelectorAll('style[data-xc-shadow]') ?? [];
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

afterEach(() => {
  for (const t of themers.splice(0)) t.dispose();
  document.body.replaceChildren();
});

describe('shadowCss', () => {
  const css = shadowCss(surfaces);
  const block = surfaces.slice(
    surfaces.indexOf('/* xc:tokens:start */'),
    surfaces.indexOf('/* xc:tokens:end */'),
  );
  const tokens = [...block.matchAll(/(--x-[\w-]+):\s*([^;]+);/g)];

  it('copies every --x-* declaration of the marked block, each !important', () => {
    expect(tokens.length).toBeGreaterThan(100);
    for (const [, name, value] of tokens) {
      expect(css).toContain(`${name}: ${value} !important;`);
    }
    expect(css).toContain('color-scheme: var(--xc-scheme) !important;');
  });

  it('declares nothing without !important', () => {
    const declarations = css.split('\n').filter((line) => line.trim().endsWith(';'));
    // The base map, color-scheme, four high-contrast overrides and the selection pair.
    expect(declarations.length).toBe(tokens.length + 1 + 4 + 2);
    for (const line of declarations) expect(line).toMatch(/ !important;$/);
  });

  it('targets the host and X theme islands, and selection', () => {
    expect(css).toMatch(/^:host, \[data-theme\], \.dark-theme, \.light-theme \{/);
    expect(css).toContain('::selection {');
    expect(css).not.toContain('/*');
  });

  it('carries X high-contrast overrides, gated on the document attribute', () => {
    const hc = ':host-context(html[data-high-contrast="true"])';
    expect(css).toContain(
      `${hc}, ${hc} :is([data-theme], .dark-theme, .light-theme) {\n` +
        '  --x-fg-secondary: var(--xc-text-2-strong) !important;\n' +
        '  --x-fg-tertiary: var(--xc-text-2) !important;\n' +
        '  --x-border-normal: var(--xc-border-strong) !important;\n' +
        '  --x-border-divider: var(--xc-border-strong) !important;\n}',
    );
    // After the base map, so it wins at equal importance.
    expect(css.indexOf(hc)).toBeGreaterThan(css.indexOf(':host, [data-theme]'));
  });

  it('fails loudly when the markers are gone', () => {
    expect(() => shadowCss('html { --x-bg-primary: red; }')).toThrow(/markers/);
  });
});

describe('createShadowThemer', () => {
  it('styles an announced open root once enabled, once per root', () => {
    const t = themer();
    const el = host();
    expect(styles(el)).toHaveLength(0); // nothing painted yet
    t.setEnabled(true);
    expect(styles(el)).toHaveLength(1);
    expect(styles(el)[0]?.textContent).toBe(shadowCss(surfaces));
    announce(el);
    t.setEnabled(true);
    expect(styles(el)).toHaveLength(1);
  });

  it('styles roots announced while enabled, including nested ones', () => {
    themer().setEnabled(true);
    const outer = host();
    const inner = host('open', outer.shadowRoot as ShadowRoot);
    expect(styles(outer)).toHaveLength(1);
    expect(styles(inner)).toHaveLength(1);
  });

  it('puts the style back when the sub-app replaces its root children', async () => {
    themer().setEnabled(true);
    const el = host();
    el.shadowRoot?.replaceChildren(document.createElement('p'));
    await settle();
    expect(styles(el)).toHaveLength(1);
  });

  it('repairs each root once per batch and leaves an attached style alone', async () => {
    themer().setEnabled(true);
    const el = host();
    const root = el.shadowRoot as ShadowRoot;
    const style = styles(el)[0];
    root.append(document.createElement('p'));
    root.append(document.createElement('p'));
    await settle();
    expect(styles(el)).toHaveLength(1);
    expect(styles(el)[0]).toBe(style); // not re-created
    root.replaceChildren();
    root.append(document.createElement('p'));
    await settle();
    expect(styles(el)).toHaveLength(1);
  });

  it('does not repair while disabled', async () => {
    const t = themer();
    t.setEnabled(true);
    const el = host();
    t.setEnabled(false);
    el.shadowRoot?.replaceChildren(document.createElement('p'));
    await settle();
    expect(styles(el)).toHaveLength(0);
  });

  it('finds roots, nested ones included, opened before it started', () => {
    const outer = document.createElement('div');
    document.body.append(outer);
    const inner = document.createElement('div');
    outer.attachShadow({ mode: 'open' }).append(inner);
    inner.attachShadow({ mode: 'open' });
    themer().setEnabled(true);
    expect(styles(outer)).toHaveLength(1);
    expect(styles(inner)).toHaveLength(1);
  });

  it('removes the styles when disabled and restores them when enabled', () => {
    const t = themer();
    t.setEnabled(true);
    const a = host();
    const b = host();
    t.setEnabled(false);
    expect(styles(a)).toHaveLength(0);
    expect(styles(b)).toHaveLength(0);
    const c = host();
    expect(styles(c)).toHaveLength(0);
    t.setEnabled(true);
    for (const el of [a, b, c]) expect(styles(el)).toHaveLength(1);
  });

  it('ignores hosts without an open root', () => {
    themer().setEnabled(true);
    const closed = host('closed');
    const plain = document.createElement('div');
    document.body.append(plain);
    expect(() => announce(plain)).not.toThrow();
    expect(closed.shadowRoot).toBeNull();
  });

  it('adopts a style left by an older copy instead of adding another', async () => {
    const old = themer();
    old.setEnabled(true);
    const el = host();
    old.dispose();
    expect(styles(el)).toHaveLength(1); // dispose keeps it

    const next = themer();
    await settle(); // the old copy re-announces its hosts
    expect(styles(el)).toHaveLength(1);
    next.setEnabled(true);
    expect(styles(el)).toHaveLength(1);
    next.setEnabled(false);
    expect(styles(el)).toHaveLength(0);
  });

  it('stops listening once disposed', () => {
    const t = themer();
    t.setEnabled(true);
    t.dispose();
    const el = host();
    expect(styles(el)).toHaveLength(0);
    t.setEnabled(false);
    t.setEnabled(true);
    expect(styles(el)).toHaveLength(0);
  });
});
