// SPDX-License-Identifier: GPL-3.0-only
import { defineConfig } from '@playwright/test';

// One persistent Chromium context per worker, and this machine is RAM-constrained: keep it at 1.
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
});
