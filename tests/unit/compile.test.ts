// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/storage/settings';
import { activeThemes, compile, findTheme } from '../../src/theme/compile';
import { decodeTheme, encodeTheme } from '../../src/theme/share';
import type { Theme } from '../../src/theme/types';

const custom: Theme = {
  id: 'custom:test',
  name: 'mine',
  builtin: false,
  tokens: {
    bg: '#101820',
    main: '#fee715',
    caret: '#fee715',
    sub: '#7a8793',
    subAlt: '#17222c',
    text: '#f2f2f2',
    error: '#e4572e',
    errorExtra: '#7a2a14',
  },
};

/**
 * Parses compiled CSS into declarations keyed by rule (an @media condition prefixes its inner
 * selector), so tests assert selectors and values, not serialization order.
 */
function parse(css: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  for (const [, media = '', selector = '', body = ''] of css.matchAll(
    /(@media [^{]+\{)?([^{}]+)\{([^{}]*)\}\}?/g,
  )) {
    const key = `${media.replace(/\{$/, '').trim()} ${selector.trim()}`.trim();
    const decls = rules.get(key) ?? new Map<string, string>();
    for (const decl of body.split(';')) {
      const at = decl.indexOf(':');
      decls.set(decl.slice(0, at).trim(), decl.slice(at + 1).trim());
    }
    rules.set(key, decls);
  }
  return rules;
}

describe('compile', () => {
  it('emits nothing and pins nothing when disabled', () => {
    expect(compile({ ...DEFAULT_SETTINGS, enabled: false }, [])).toEqual({
      css: '',
      attrs: {},
      pinScheme: null,
      page: null,
    });
  });

  it("pins X to the single theme's own light/dark nature", () => {
    expect(compile({ ...DEFAULT_SETTINGS, theme: 'dracula' }, []).pinScheme).toBe('dark');
    expect(compile({ ...DEFAULT_SETTINGS, theme: 'serika' }, []).pinScheme).toBe('light');
  });

  it('emits one set of colors in single mode', () => {
    const rules = parse(compile({ ...DEFAULT_SETTINGS, theme: 'dracula' }, []).css);
    expect(rules.get('html[data-xc]')?.get('--xc-page')).toBe('#282a36');
    expect([...rules.keys()]).toEqual(['html[data-xc]']);
  });

  it("keys light and dark choices on X's own scheme in auto mode and never pins", () => {
    const out = compile(
      { ...DEFAULT_SETTINGS, scheme: 'auto', light: 'serika', dark: 'dracula' },
      [],
    );
    expect(out.pinScheme).toBeNull();
    const rules = parse(out.css);
    expect(rules.get('html[data-xc]')?.get('--xc-page')).toBe('#e1e1e3');
    expect(rules.get('html[data-xc][data-theme="dark"]')?.get('--xc-page')).toBe('#282a36');
    expect(
      rules
        .get('@media (prefers-color-scheme:dark) html[data-xc]:not([data-theme])')
        ?.get('--xc-page'),
    ).toBe('#282a36');
    expect(out.page).toEqual({ light: '#e1e1e3', dark: '#282a36' });
  });

  it('does not pin in auto mode even when both slots hold the same palette', () => {
    const out = compile(
      { ...DEFAULT_SETTINGS, scheme: 'auto', light: 'dracula', dark: 'dracula' },
      [],
    );
    expect(out.pinScheme).toBeNull();
  });

  it('only emits a font variable and attribute when a font was chosen', () => {
    const plain = compile(DEFAULT_SETTINGS, []);
    expect(plain.attrs).toEqual({ 'data-xc': '' });
    expect(parse(plain.css).get('html[data-xc]')?.has('--xc-font')).toBe(false);
    const mono = compile({ ...DEFAULT_SETTINGS, font: 'mono' }, []);
    expect(mono.attrs['data-xc-font']).toBe('mono');
    expect(parse(mono.css).get('html[data-xc]')?.get('--xc-font')).toMatch(/^ui-monospace,/);
  });

  it('writes the text-size lever', () => {
    const rules = parse(compile({ ...DEFAULT_SETTINGS, fontScale: 1.1 }, []).css);
    expect(rules.get('html[data-xc]')?.get('--x-font-scale')).toBe('1.1');
  });

  it('emits every --xc-* variable surfaces.css reads', () => {
    const sheet = readFileSync(
      fileURLToPath(new URL('../../src/entrypoints/x.content/surfaces.css', import.meta.url)),
      'utf8',
    );
    const read = new Set([...sheet.matchAll(/var\((--xc-[a-z0-9-]+)/g)].map((m) => m[1]));
    expect(read.has('--xc-success')).toBe(true);
    const decls = parse(compile({ ...DEFAULT_SETTINGS, font: 'serif' }, []).css).get(
      'html[data-xc]',
    );
    for (const name of read) expect(decls?.has(name as string), name).toBe(true);
  });

  it('resolves custom themes and falls back when one has been deleted', () => {
    const [light] = activeThemes({ ...DEFAULT_SETTINGS, theme: custom.id }, [custom]);
    expect(light.id).toBe(custom.id);
    const [fallback] = activeThemes({ ...DEFAULT_SETTINGS, theme: 'custom:gone' }, []);
    expect(fallback.id).toBe('serika_dark');
    expect(findTheme('custom:gone', [])).toBeUndefined();
  });
});

describe('normalizeSettings', () => {
  it('fills defaults, rejects unknown values and clamps ranges', () => {
    const s = normalizeSettings({
      scheme: 'nonsense' as never,
      font: 'comic' as never,
      fontScale: 99,
    });
    expect(s.scheme).toBe('single');
    expect(s.font).toBe('x');
    expect(s.fontScale).toBe(1.25);
    expect(s.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('drops fields it does not know, such as one synced by an older build', () => {
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, radius: 0.5, extra: 'x' })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it('recovers from NaN', () => {
    expect(normalizeSettings({ fontScale: Number.NaN }).fontScale).toBe(1);
  });
});

describe('share codes', () => {
  it('round-trips a theme including non-ascii names', () => {
    const code = encodeTheme({ ...custom, name: 'café nuit' });
    expect(code.startsWith('xc1:')).toBe(true);
    expect(decodeTheme(code)).toEqual({ name: 'café nuit', tokens: custom.tokens });
  });

  it('rejects foreign, damaged and incomplete codes with a reason', () => {
    for (const bad of [
      '',
      'hello',
      'xc1:%%%',
      'xc1:e30',
      `xc1:${btoa('{"n":"x","c":["#fff"]}')}`,
    ]) {
      expect(decodeTheme(bad)).toBeInstanceOf(Error);
    }
    const badColor = `xc1:${btoa(JSON.stringify({ n: 'x', c: Array(8).fill('red') }))}`;
    expect(decodeTheme(badColor)).toBeInstanceOf(Error);
  });

  it('refuses oversized codes before decoding them', () => {
    expect(decodeTheme(`xc1:${'A'.repeat(600)}`)).toEqual(
      new Error('That theme code is too long.'),
    );
    // Every code the editor copies imports again, whatever the length of the stored name.
    const long = decodeTheme(encodeTheme({ ...custom, name: '漢'.repeat(300) }));
    if (long instanceof Error) throw long;
    expect(long.name).toBe('漢'.repeat(40));
  });
});
