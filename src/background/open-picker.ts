// SPDX-License-Identifier: GPL-3.0-only
// What the toolbar button and Alt+Shift+X do. The Chrome APIs are passed in so every branch
// (stale tab, other tab, no X tab at all) can be unit-tested without a browser.

export interface PickerApi {
  /** Resolves when the content script handled it; rejects when there is none in that tab. */
  sendMessage(tabId: number, type: PickerMessage): Promise<void>;
  /** Injects every manifest content script (CSS, JS, world) into a tab open before install. */
  injectContentScript(tabId: number): Promise<void>;
  activeTab(): Promise<ChromeTab | undefined>;
  xTabs(): Promise<ChromeTab[]>;
  focusTab(tab: ChromeTab): Promise<void>;
  openX(): Promise<void>;
}

/** Toggle on the tab the user acted on; open (never close) on a tab brought forward for it. */
export type PickerMessage = 'toggle-picker' | 'open-picker';

export type ChromeTab = Partial<Pick<chrome.tabs.Tab, 'id' | 'url' | 'windowId' | 'lastAccessed'>>;

export const X_ORIGIN = 'https://x.com/';

export const isXTab = (tab: ChromeTab | undefined): tab is ChromeTab & { id: number } =>
  tab?.id !== undefined && (tab.url?.startsWith(X_ORIGIN) ?? false);

/** Tabs that were open before the extension was loaded or reloaded have no content script. */
async function send(api: PickerApi, tabId: number, type: PickerMessage): Promise<void> {
  try {
    await api.sendMessage(tabId, type);
  } catch {
    await api.injectContentScript(tabId);
    await api.sendMessage(tabId, type);
  }
}

/** Picks the x.com tab to use: the current window first, then the most recently used. */
export function pickXTab(tabs: ChromeTab[], windowId: number | undefined): ChromeTab | undefined {
  const usable = tabs.filter(isXTab);
  const inWindow = usable.filter((t) => t.windowId === windowId);
  const pool = inWindow.length > 0 ? inWindow : usable;
  return [...pool].sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
}

export async function openPicker(api: PickerApi, clicked?: ChromeTab): Promise<void> {
  const current = clicked ?? (await api.activeTab());
  if (isXTab(current)) return send(api, current.id, 'toggle-picker');

  // Not on x.com: reuse a tab the user already has (a pinned one, say) instead of opening another.
  // Its picker may already be open there; the user asked to see it, so open rather than toggle.
  const existing = pickXTab(await api.xTabs(), current?.windowId);
  if (existing?.id !== undefined) {
    await api.focusTab(existing);
    return send(api, existing.id, 'open-picker');
  }
  await api.openX();
}
