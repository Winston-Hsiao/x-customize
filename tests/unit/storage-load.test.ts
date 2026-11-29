// SPDX-License-Identifier: GPL-3.0-only
// A content script can be invalidated (extension reloaded) right after it is injected. Loading
// the module must not touch extension storage, because a read started at load has no handler
// and surfaces as "Uncaught (in promise): Extension context invalidated" in chrome://extensions.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS } from '../../src/storage/settings';

const area = fakeBrowser.storage.sync;

afterEach(() => {
  fakeBrowser.reset();
  vi.restoreAllMocks();
  vi.resetModules();
});

/** Lets the already-queued promise chains run without involving a real timer. */
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

// A fresh module graph per test is the point of these tests, so the import has to be dynamic.
const loadItems = () => import('../../src/storage/items');

describe('storage items', () => {
  it('make no storage call when the module loads, and one batched read when used', async () => {
    const get = vi.spyOn(area, 'get');
    const getBytes = vi.spyOn(area, 'getBytesInUse');
    const items = await loadItems();
    await flush();
    expect(get).not.toHaveBeenCalled();
    expect(getBytes).not.toHaveBeenCalled();

    await area.set({ favorites: ['nord', 7, 'nord'] });
    expect(await items.readSynced()).toEqual({
      settings: DEFAULT_SETTINGS,
      favorites: ['nord'],
      custom: [],
    });
    await flush();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
