// SPDX-License-Identifier: GPL-3.0-only
import { openPicker, type PickerApi, X_ORIGIN } from '../background/open-picker';

export default defineBackground(() => {
  const xPattern = `${X_ORIGIN}*`;

  async function injectContentScript(tabId: number): Promise<void> {
    // The isolated-world theme script and the page-world shadow-root hook.
    const manifest = chrome.runtime.getManifest() as chrome.runtime.ManifestV3;
    for (const script of manifest.content_scripts ?? []) {
      if (script.css?.length) {
        await chrome.scripting.insertCSS({ target: { tabId }, files: script.css });
      }
      if (script.js?.length) {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: script.js,
          world: script.world ?? 'ISOLATED',
        });
      }
    }
  }

  const api: PickerApi = {
    sendMessage: async (tabId, type) => {
      await chrome.tabs.sendMessage(tabId, { type });
    },
    injectContentScript,
    activeTab: async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
    xTabs: () => chrome.tabs.query({ url: xPattern }),
    focusTab: async (tab) => {
      if (tab.id !== undefined) await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
    },
    openX: async () => {
      await chrome.tabs.create({ url: X_ORIGIN });
    },
  };

  const run = (tab?: chrome.tabs.Tab) =>
    openPicker(api, tab).catch((e) => console.error('x-customize:', e));
  chrome.action.onClicked.addListener((tab) => void run(tab));
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === 'toggle-picker') void run(tab);
  });

  // Loading or updating the extension does not run content scripts in tabs that are already
  // open. Inject into them so the user does not have to refresh x.com.
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== 'install' && reason !== 'update') return;
    for (const tab of await chrome.tabs.query({ url: xPattern })) {
      if (tab.id !== undefined) await injectContentScript(tab.id).catch(() => undefined);
    }
  });
});
