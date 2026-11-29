// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: [],
  hooks: {
    // The GPL requires the license to travel with every distributed copy, including the
    // zip that is uploaded to a store or attached to a release.
    'build:publicAssets': (wxt, files) => {
      for (const name of ['LICENSE', 'NOTICE']) {
        files.push({ absoluteSrc: path.resolve(wxt.config.root, name), relativeDest: name });
      }
    },
  },
  manifest: {
    name: 'x-customize',
    description:
      'Color themes for x.com, with a live-preview picker, favorites, random and custom themes.',
    // color-mix() in the stylesheet needs Chrome 111.
    minimum_chrome_version: '111',
    permissions: ['storage', 'scripting'],
    host_permissions: ['https://x.com/*'],
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    action: { default_title: 'Customize x.com' },
    commands: {
      'toggle-picker': {
        suggested_key: { default: 'Alt+Shift+X', mac: 'Alt+Shift+X' },
        description: 'Open or close the theme picker on x.com',
      },
    },
  },
});
