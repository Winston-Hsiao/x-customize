// @vitest-environment happy-dom
// SPDX-License-Identifier: GPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { type Engine, startEngine } from '../../src/engine/engine';
import { decodeMirror, encodeMirror, MIRROR_KEY, readMirrorText } from '../../src/engine/mirror';
import { createRenderer, type Renderer } from '../../src/engine/renderer';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '../../src/storage/settings';
import { BUILTIN_THEMES } from '../../src/theme/builtin';
import { activeThemes, compile } from '../../src/theme/compile';
import { derive } from '../../src/theme/derive';
import type { Theme } from '../../src/theme/types';

const sync = fakeBrowser.storage.sync;
const html = document.documentElement;
const css = () => document.getElementById('xc-vars')?.textContent ?? '';
const cssFor = (patch: Partial<Settings>, custom: Theme[] = []) =>
  compile(normalizeSettings({ ...DEFAULT_SETTINGS, ...patch }), custom).css;
/** Flushes queued microtasks: storage listeners and MutationObserver callbacks run there. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

const custom = (id: string, name = id): Theme => ({
  id,
  name,
  builtin: false,
  tokens: {
    bg: '#101820',
    main: '#f2aa4c',
    caret: '#f2aa4c',
    sub: '#7a8a99',
    subAlt: '#1b2631',
    text: '#e6e6e6',
    error: '#e0566b',
    errorExtra: '#b83246',
  },
});

const started: Engine[] = [];
async function start(renderer: Renderer = createRenderer()): Promise<Engine> {
  const engine = await startEngine(renderer);
  started.push(engine);
  return engine;
}

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  for (const name of [...html.getAttributeNames()]) html.removeAttribute(name);
  document.getElementById('xc-vars')?.remove();
  document.head.innerHTML = '';
  // X's own choice when it has no data-theme yet: night_mode=0 means light.
  // biome-ignore lint/suspicious/noDocumentCookie: the fixture sets X's own night_mode cookie
  document.cookie = 'night_mode=0';
});

afterEach(() => {
  for (const engine of started.splice(0)) engine.destroy();
  vi.restoreAllMocks();
});

describe('first paint vs X boot script', () => {
  it('re-asserts the pin when X overwrites data-theme before the engine starts', async () => {
    await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'dracula' } });
    (await start()).destroy();
    expect(readMirrorText()).not.toBeNull();

    // Next navigation: mirror paints, X's inline script then writes its own scheme.
    html.removeAttribute('data-theme');
    const renderer = createRenderer();
    const boot = decodeMirror(readMirrorText());
    expect(boot?.pinScheme).toBe('dark');
    if (boot) renderer.paint(boot);
    html.setAttribute('data-theme', 'light');

    await start(renderer);
    expect(html.getAttribute('data-theme')).toBe('dark');

    // And later scheme writes from X are undone too.
    html.setAttribute('data-theme', 'light');
    await settle();
    expect(html.getAttribute('data-theme')).toBe('dark');
  });

  it('holds a light pin against a dark X', async () => {
    await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'serika' } });
    const renderer = createRenderer();
    html.setAttribute('data-theme', 'dark');
    await start(renderer);
    expect(html.getAttribute('data-theme')).toBe('light');
    html.setAttribute('data-theme', 'dark');
    await settle();
    expect(html.getAttribute('data-theme')).toBe('light');
  });
});

describe('persistence', () => {
  it('leaves state, page and mirror untouched when the storage write fails', async () => {
    const engine = await start();
    const before = engine.getState();
    const mirror = readMirrorText();
    const painted = css();
    const heard = vi.fn();
    engine.subscribe(heard);
    vi.spyOn(sync, 'set').mockRejectedValueOnce(new Error('MAX_WRITE_OPERATIONS_PER_MINUTE'));

    await expect(engine.update({ theme: 'dracula' })).rejects.toThrow(/Couldn't save/);
    expect(engine.getState()).toBe(before);
    expect(readMirrorText()).toBe(mirror);
    expect(css()).toBe(painted);
    expect(heard).not.toHaveBeenCalled();
    expect((await sync.get('settings')).settings).toBeUndefined();
  });

  it('does not write back fields an older build synced', async () => {
    await sync.set({ settings: { ...DEFAULT_SETTINGS, radius: 0.5 } });
    const engine = await start();
    await engine.update({ theme: 'nord' });
    const stored = (await sync.get('settings')).settings;
    expect(stored).toEqual({ ...DEFAULT_SETTINGS, theme: 'nord' });
  });

  it('rejects a save that would exceed the sync item quota, even under the theme cap', async () => {
    const engine = await start();
    const name = '紫'.repeat(40);
    const id = (i: number) => `custom:${String(i).padStart(36, '0')}`;
    for (let i = 0; i < 23; i++) await engine.saveCustom(custom(id(i), name));

    await expect(engine.saveCustom(custom(id(23), name))).rejects.toThrow(/sync storage/);
    expect(engine.getState().custom).toHaveLength(23);
    const stored = (await sync.get('customThemes')).customThemes as Theme[];
    expect(stored).toHaveLength(23);
  });

  it('keeps both themes when two saves overlap', async () => {
    const engine = await start();
    await Promise.all([
      engine.saveCustom(custom('custom:a')),
      engine.saveCustom(custom('custom:b')),
      engine.toggleFavorite('custom:a'),
      engine.toggleFavorite('dracula'),
    ]);
    const ids = engine.getState().custom.map((t) => t.id);
    expect(ids).toEqual(['custom:a', 'custom:b']);
    expect(engine.getState().favorites).toEqual(['custom:a', 'dracula']);
    const stored = (await sync.get('customThemes')).customThemes as Theme[];
    expect(stored.map((t) => t.id)).toEqual(['custom:a', 'custom:b']);
  });

  it('applies a change made in another tab while the first read is in flight', async () => {
    const get = sync.get.bind(sync);
    const set = sync.set.bind(sync);
    let raced = false;
    vi.spyOn(sync, 'get').mockImplementation(async (keys) => {
      const result = await get(keys);
      if (!raced) {
        raced = true;
        await set({ settings: { ...DEFAULT_SETTINGS, theme: 'nord' } });
      }
      return result;
    });
    const engine = await start();
    expect(engine.getState().settings.theme).toBe('nord');
    expect(css()).toBe(cssFor({ theme: 'nord' }));
    expect(readMirrorText()).toContain(
      `"bg":"${activeThemes(engine.getState().settings, [])[0].tokens.bg}"`,
    );
  });

  it('saves a theme and selects it in one write', async () => {
    const engine = await start();
    const set = vi.spyOn(sync, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES'));
    await expect(engine.saveCustom(custom('custom:a'), { theme: 'custom:a' })).rejects.toThrow(
      /Couldn't save/,
    );
    expect(await sync.get(['customThemes', 'settings'])).toEqual({});

    await engine.saveCustom(custom('custom:a'), { theme: 'custom:a' });
    expect(set).toHaveBeenCalledTimes(2);
    expect(engine.getState().settings.theme).toBe('custom:a');
    expect(engine.getState().custom.map((t) => t.id)).toEqual(['custom:a']);
  });

  it("does not drop another tab's write made after this tab loaded", async () => {
    const first = await start();
    // The second tab never hears of the first tab's write: only storage knows about it.
    vi.spyOn(sync.onChanged, 'addListener').mockImplementation(() => undefined);
    const second = await start();
    await first.toggleFavorite('nord');
    await second.toggleFavorite('dracula');
    expect((await sync.get('favorites')).favorites).toEqual(['nord', 'dracula']);
  });

  it('shows what storage holds after a failed delete', async () => {
    const engine = await start();
    await engine.saveCustom(custom('custom:a'));
    await engine.update({ theme: 'custom:a' });
    vi.spyOn(sync, 'set').mockRejectedValueOnce(new Error('offline'));
    await expect(engine.deleteCustom('custom:a')).rejects.toThrow(/Couldn't save/);
    expect(engine.getState().custom.map((t) => t.id)).toEqual(['custom:a']);
    expect(engine.getState().settings.theme).toBe('custom:a');

    await engine.deleteCustom('custom:a');
    expect(engine.getState().custom).toEqual([]);
    expect(engine.getState().settings.theme).toBe(DEFAULT_SETTINGS.theme);
  });
});

describe('synced data validation', () => {
  it('drops malformed records on read and on change, and keeps working', async () => {
    const good = custom('custom:good');
    await sync.set({
      settings: { enabled: 'false', scheme: 'auto', light: 42, fontScale: 'big' },
      favorites: 'dracula',
      customThemes: [
        null,
        { ...good, id: 7 },
        { ...good, id: 'custom:bad', tokens: { ...good.tokens, bg: 5 } },
        { ...good, id: 'custom:css', tokens: { ...good.tokens, bg: 'red;}*{color:red' } },
        { ...good, id: 'dracula' },
        good,
        { ...good, name: 'duplicate' },
      ],
    });
    const engine = await start();
    const { settings, favorites, custom: themes } = engine.getState();
    expect(settings.enabled).toBe(true);
    expect(settings.scheme).toBe('auto');
    expect(settings.light).toBe(DEFAULT_SETTINGS.light);
    expect(settings.fontScale).toBe(1);
    expect(favorites).toEqual([]);
    expect(themes).toEqual([good]);

    await sync.set({ customThemes: [{ id: 'custom:x' }], favorites: [1, 'nord', 'nord'] });
    await settle();
    expect(engine.getState().custom).toEqual([]);
    expect(engine.getState().favorites).toEqual(['nord']);
    await engine.toggleFavorite('dracula');
    expect(engine.getState().favorites).toEqual(['nord', 'dracula']);
  });
});

describe('disabled', () => {
  it("restores X's scheme and theme-color, then leaves them alone", async () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">';
    const meta = document.head.querySelector('meta') as HTMLMetaElement;
    html.setAttribute('data-theme', 'light');
    await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'dracula' } });
    const engine = await start();
    expect(html.getAttribute('data-theme')).toBe('dark');
    expect(meta.content).toBe(
      derive(BUILTIN_THEMES.find((t) => t.id === 'dracula') as Theme).roles.page,
    );
    expect(meta.dataset.xcOriginal).toBe('#ffffff');

    await engine.update({ enabled: false });
    expect(html.getAttribute('data-theme')).toBe('light');
    expect(html.hasAttribute('data-xc')).toBe(false);
    expect(css()).toBe('');
    expect(meta.content).toBe('#ffffff');
    expect(meta.dataset.xcOriginal).toBeUndefined();

    // X follows the OS to dark: nothing of ours writes back.
    meta.content = '#000000';
    html.setAttribute('data-theme', 'dark');
    await settle();
    expect(meta.content).toBe('#000000');
    expect(html.getAttribute('data-theme')).toBe('dark');
  });
});

describe('preview', () => {
  it('survives an unrelated change from another tab', async () => {
    const engine = await start();
    engine.preview({ settings: { theme: 'dracula' } });
    expect(css()).toBe(cssFor({ theme: 'dracula' }));

    await sync.set({ favorites: ['nord'] });
    await settle();
    expect(engine.getState().favorites).toEqual(['nord']);
    expect(css()).toBe(cssFor({ theme: 'dracula' }));

    engine.endPreview();
    expect(css()).toBe(cssFor({}));
  });

  it('ends when the previewed theme is deleted elsewhere', async () => {
    const engine = await start();
    await engine.saveCustom(custom('custom:a'));
    engine.preview({ settings: { theme: 'custom:a' } });
    await sync.set({ customThemes: [] });
    await settle();
    expect(css()).toBe(cssFor({}));
  });

  it('ends when the previewed theme is deleted elsewhere while another theme is saved', async () => {
    const engine = await start();
    await engine.saveCustom(custom('custom:a'));
    await engine.update({ theme: 'dracula' });
    engine.preview({ settings: { theme: 'custom:a' } });
    await sync.set({ customThemes: [] });
    await settle();
    expect(css()).toBe(cssFor({ theme: 'dracula' }));
  });

  it('never writes the mirror while previewing or when leaving a preview', async () => {
    const engine = await start();
    const write = vi.spyOn(localStorage, 'setItem');
    engine.preview({ settings: { theme: 'dracula', font: 'mono' } });
    engine.endPreview();
    engine.preview({ settings: { fontScale: 1.2 } });
    engine.endPreview();
    expect(write).not.toHaveBeenCalled();

    await engine.update({ theme: 'nord' });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0]).toBe(MIRROR_KEY);
  });
});

describe('reinjection', () => {
  it('a destroyed engine neither repins nor reacts to storage', async () => {
    await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'dracula' } });
    const first = await start();
    const heard = vi.fn();
    first.subscribe(heard);
    first.destroy();

    const second = await start();
    second.preview({ settings: { theme: 'serika' } });
    await settle();
    expect(html.getAttribute('data-theme')).toBe('light');

    await sync.set({ favorites: ['nord'] });
    await settle();
    expect(heard).not.toHaveBeenCalled();
    expect(second.getState().favorites).toEqual(['nord']);
    expect(css()).toBe(cssFor({ theme: 'serika' }));
  });
});

describe('mirror', () => {
  const settings = normalizeSettings({ ...DEFAULT_SETTINGS, scheme: 'auto', font: 'mono' });
  const [light, dark] = activeThemes(settings, []);
  const valid = () => JSON.parse(encodeMirror(settings, light, dark));
  const decode = (value: unknown) => decodeMirror(JSON.stringify(value));

  it('rebuilds exactly what the engine compiles', () => {
    expect(decode(valid())).toEqual(compile(settings, []));
  });

  it('carries no theme names or ids', () => {
    const text = encodeMirror(settings, custom('custom:secret', 'my secret'), dark);
    expect(text).not.toContain('secret');
  });

  it.each([
    ['a stylesheet from an older build', { v: 1, css: 'body{background:red}', attrs: {} }],
    ['CSS in a color', { ...valid(), light: { ...valid().light, bg: '#000;}*{x:url(//e)}' } }],
    ['uppercase hex', { ...valid(), dark: { ...valid().dark, text: '#FFFFFF' } }],
    ['a missing token', { ...valid(), dark: { ...valid().dark, text: undefined } }],
    ['an extra token', { ...valid(), dark: { ...valid().dark, extra: '#ffffff' } }],
    ['an extra field', { ...valid(), css: 'body{}' }],
    ['a string number', { ...valid(), fontScale: '1' }],
    ['an out-of-range number', { ...valid(), fontScale: 99 }],
    ['a field from an older build', { ...valid(), radius: 1 }],
    ['an unknown font', { ...valid(), font: 'x;}body{' }],
    ['a string boolean', { ...valid(), enabled: 'true' }],
    ['an unknown scheme', { ...valid(), scheme: 'dark' }],
    ['an array', [valid()]],
  ])('rejects %s', (_, value) => {
    expect(decode(value)).toBeNull();
  });

  it('rejects text that is not JSON', () => {
    expect(decodeMirror('{"v":2')).toBeNull();
    expect(decodeMirror(null)).toBeNull();
  });
});
