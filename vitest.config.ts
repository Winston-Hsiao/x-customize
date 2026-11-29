// SPDX-License-Identifier: GPL-3.0-only
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // Resolves wxt/* imports and backs `browser`/`chrome` storage with WXT's in-memory fakeBrowser.
  plugins: [WxtVitest()],
  // DOM tests opt in per file with `// @vitest-environment happy-dom`.
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // Vitest blanks CSS by default; src/engine/shadow.ts reads surfaces.css's text (`?raw`).
    css: { include: [/surfaces\.css/] },
  },
});
