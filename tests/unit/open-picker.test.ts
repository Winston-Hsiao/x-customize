// SPDX-License-Identifier: GPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  type ChromeTab,
  openPicker,
  type PickerApi,
  pickXTab,
} from '../../src/background/open-picker';

const x = (id: number, windowId: number, lastAccessed = 0): ChromeTab => ({
  id,
  windowId,
  lastAccessed,
  url: 'https://x.com/home',
});
const other = (id: number, windowId = 1): ChromeTab => ({
  id,
  windowId,
  url: 'https://example.com/',
});

function fakeApi(opts: { tabs?: ChromeTab[]; active?: ChromeTab; stale?: Set<number> }) {
  const calls: string[] = [];
  const injected = new Set<number>();
  const api: PickerApi = {
    async sendMessage(id, type) {
      calls.push(`${type}:${id}`);
      if (opts.stale?.has(id) && !injected.has(id)) throw new Error('Receiving end does not exist');
    },
    async injectContentScript(id) {
      calls.push(`inject:${id}`);
      injected.add(id);
    },
    activeTab: async () => opts.active,
    xTabs: async () => opts.tabs ?? [],
    async focusTab(tab) {
      calls.push(`focus:${tab.id}`);
    },
    async openX() {
      calls.push('open');
    },
  };
  return { api, calls };
}

describe('openPicker', () => {
  it('toggles in place on an x.com tab', async () => {
    const { api, calls } = fakeApi({ active: x(5, 1) });
    await openPicker(api);
    expect(calls).toEqual(['toggle-picker:5']);
  });

  it('injects into a tab that was open before the extension loaded, then retries', async () => {
    const tab = x(5, 1);
    const { api, calls } = fakeApi({ stale: new Set([5]) });
    await openPicker(api, tab);
    expect(calls).toEqual(['toggle-picker:5', 'inject:5', 'toggle-picker:5']);
  });

  it('opens, never toggles shut, the picker in an existing x.com tab', async () => {
    const { api, calls } = fakeApi({ active: other(9), tabs: [x(5, 1)] });
    await openPicker(api);
    expect(calls).toEqual(['focus:5', 'open-picker:5']);
  });

  it('injects into a stale existing x.com tab before opening the picker there', async () => {
    const { api, calls } = fakeApi({ active: other(9), tabs: [x(5, 1)], stale: new Set([5]) });
    await openPicker(api);
    expect(calls).toEqual(['focus:5', 'open-picker:5', 'inject:5', 'open-picker:5']);
  });

  it('opens x.com only when the user has no x.com tab', async () => {
    const { api, calls } = fakeApi({ active: other(9), tabs: [] });
    await openPicker(api);
    expect(calls).toEqual(['open']);
  });

  it('does not treat lookalike hosts as x.com', async () => {
    const lookalike: ChromeTab = { id: 3, windowId: 1, url: 'https://x.com.evil.example/' };
    const { api, calls } = fakeApi({ active: lookalike, tabs: [] });
    await openPicker(api);
    expect(calls).toEqual(['open']);
  });

  it('treats a tab with no readable url as not x.com', async () => {
    const { api, calls } = fakeApi({ active: { id: 3, windowId: 1 }, tabs: [x(5, 1)] });
    await openPicker(api);
    expect(calls).toEqual(['focus:5', 'open-picker:5']);
  });

  it('surfaces a failed injection instead of opening a stray tab', async () => {
    const { api } = fakeApi({ stale: new Set([5]) });
    api.injectContentScript = async () => {
      throw new Error('Cannot access contents of the page');
    };
    await expect(openPicker(api, x(5, 1))).rejects.toThrow('Cannot access');
  });
});

describe('pickXTab', () => {
  it('prefers the current window, then the most recently used tab', () => {
    const tabs = [x(1, 1, 10), x(2, 2, 99), x(3, 1, 50)];
    expect(pickXTab(tabs, 1)?.id).toBe(3);
    expect(pickXTab(tabs, 7)?.id).toBe(2);
    expect(pickXTab([other(4)], 1)).toBeUndefined();
  });
});
