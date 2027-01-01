import { defineConfig } from '@playwright/test';

/** Browser-only specs without the shared fixture (no stack needed): `npx playwright test -c playwright.tabs.config.ts`. */
export default defineConfig({
  testDir: './e2e',
  testMatch: /(11-session-tabs|12-phone-width|13-month-end-width)\.spec\.ts/,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'test-results-tabs',
  use: { baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000', locale: 'tr-TR', timezoneId: 'Europe/Istanbul', headless: true },
});
