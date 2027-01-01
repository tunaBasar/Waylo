import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke after every refresh (hog, 01.01.2027): every main page once, in parallel, under a minute, nothing left behind.
 *   npx playwright test -c playwright.smoke.config.ts
 * No global setup (no fixture data); the spec logs in with the seed accounts and one fixed smoke customer.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /00-smoke\.spec\.ts/,
  fullyParallel: true,
  workers: 6,
  timeout: 40_000,
  expect: { timeout: 12_000 },
  retries: 0,
  reporter: [['line']],
  outputDir: 'test-results-smoke',
  use: {
    ...devices['Pixel 7'],
    viewport: { width: 412, height: 915 },
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    headless: true,
    screenshot: 'only-on-failure',
  },
});
