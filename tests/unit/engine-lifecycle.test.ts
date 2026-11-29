// @vitest-environment happy-dom
// SPDX-License-Identifier: GPL-3.0-only
// The content script as WXT runs it: every injection gets a new ContentScriptContext, whose
// constructor invalidates the previous one in the same document.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import contentScript from '../../src/entrypoints/x.content/index';
import { DEFAULT_SETTINGS } from '../../src/storage/settings';

const pickers = vi.hoisted(() => [] as { toggle: () => void; destroy: () => void }[]);
vi.mock('../../src/picker', () => ({
  createPicker: () => {
    const picker = { toggle: vi.fn(), destroy: vi.fn() };
    pickers.push(picker);
    return picker;
  },
}));

const html = document.documentElement;
const sync = fakeBrowser.storage.sync;
const contexts: ContentScriptContext[] = [];

/** Injects the content script once more, as the manifest or chrome.scripting would. */
function inject(): ContentScriptContext {
  const ctx = new ContentScriptContext('x');
  contexts.push(ctx);
  void contentScript.main(ctx);
  return ctx;
}

// The listeners' own return values (the content script returns none) are not awaited.
const toggle = async (): Promise<void> => {
  void (await fakeBrowser.runtime.onMessage.trigger(
    { type: 'toggle-picker' },
    {},
    () => undefined,
  ));
};
/** Flushes queued microtasks: storage listeners and MutationObserver callbacks run there. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(async () => {
  fakeBrowser.reset();
  vi.stubGlobal('chrome', fakeBrowser);
  localStorage.clear();
  pickers.length = 0;
  for (const name of [...html.getAttributeNames()]) html.removeAttribute(name);
  document.getElementById('xc-vars')?.remove();
  // biome-ignore lint/suspicious/noDocumentCookie: the fixture sets X's own night_mode cookie
  document.cookie = 'night_mode=0';
  await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'dracula' } });
});

afterEach(() => {
  for (const ctx of contexts.splice(0)) ctx.notifyInvalidated();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('content script lifecycle', () => {
  it('a re-injected copy replaces the old one, which keeps nothing alive', async () => {
    const add = vi.spyOn(fakeBrowser.runtime.onMessage, 'addListener');
    const remove = vi.spyOn(fakeBrowser.runtime.onMessage, 'removeListener');
    const first = inject();
    await vi.waitFor(() => expect(html.getAttribute('data-theme')).toBe('dark'));
    await toggle();
    await vi.waitFor(() => expect(pickers).toHaveLength(1));

    const second = inject();
    expect(first.isValid).toBe(false);
    expect(remove).toHaveBeenCalledWith(add.mock.calls[0]?.[0]);
    await vi.waitFor(() => expect(pickers[0]?.destroy).toHaveBeenCalled());

    // One toggle reaches one picker.
    await toggle();
    await vi.waitFor(() => expect(pickers).toHaveLength(2));
    expect(pickers[0]?.toggle).toHaveBeenCalledTimes(1);
    expect(pickers[1]?.toggle).toHaveBeenCalledTimes(1);

    // The survivor still guards the pin...
    html.setAttribute('data-theme', 'light');
    await settle();
    expect(html.getAttribute('data-theme')).toBe('dark');

    // ...and with both copies gone, nothing re-pins X's scheme or reacts to storage.
    second.notifyInvalidated();
    await vi.waitFor(() => expect(pickers[1]?.destroy).toHaveBeenCalled());
    expect(sync.onChanged.hasListeners()).toBe(false);
    const css = document.getElementById('xc-vars')?.textContent;
    html.setAttribute('data-theme', 'light');
    await sync.set({ settings: { ...DEFAULT_SETTINGS, theme: 'nord' } });
    await settle();
    expect(html.getAttribute('data-theme')).toBe('light');
    expect(document.getElementById('xc-vars')?.textContent).toBe(css);
  });

  it('tears down quietly when Chrome has already removed the extension API', async () => {
    const ctx = inject();
    await vi.waitFor(() => expect(html.getAttribute('data-xc')).toBe(''));
    await toggle();
    await vi.waitFor(() => expect(pickers).toHaveLength(1));

    // After an extension reload, unsubscribing from any chrome.* event throws.
    const gone = () => {
      throw new Error('Extension context invalidated.');
    };
    vi.spyOn(fakeBrowser.storage.onChanged, 'removeListener').mockImplementation(gone);
    vi.spyOn(sync.onChanged, 'removeListener').mockImplementation(gone);
    vi.spyOn(fakeBrowser.runtime.onMessage, 'removeListener').mockImplementation(gone);
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      ctx.notifyInvalidated();
      await vi.waitFor(() => expect(pickers[0]?.destroy).toHaveBeenCalled());
      await settle();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('disposes an engine that finishes starting after its context was invalidated', async () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const first = inject();
    const second = inject();
    expect(first.isValid).toBe(false);
    await vi.waitFor(() => expect(html.getAttribute('data-xc')).toBe(''));
    // Only the second copy's renderer observes the page and only its engine watches storage.
    await settle();
    // One observer may observe several nodes (data-theme on <html>, theme-color in <head>).
    const live = [...new Set(observe.mock.contexts)].filter(
      (o) => !disconnect.mock.contexts.includes(o),
    );
    expect(live).toHaveLength(1);
    second.notifyInvalidated();
    await settle();
    expect(disconnect.mock.contexts).toContain(live[0]);
    expect(sync.onChanged.hasListeners()).toBe(false);
  });

  it('retries a failed start on the next toggle', async () => {
    vi.spyOn(sync, 'get').mockRejectedValueOnce(new Error('storage unavailable'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    inject();
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());
    await toggle();
    await vi.waitFor(() => expect(pickers).toHaveLength(1));
    expect(pickers[0]?.toggle).toHaveBeenCalledTimes(1);
    expect(html.getAttribute('data-theme')).toBe('dark');
  });
});
