import path from 'node:path';
import { defineConfig } from '@playwright/test';

// English sweep of the app web build only (no fixture, no CI): see english-sweep.ts.
export default defineConfig({
  testDir: __dirname,
  testMatch: /english-sweep\.ts$/,
  workers: 1,
  timeout: 600_000,
  reporter: [['list']],
  outputDir: path.resolve(__dirname, '../e2e-results/artifacts'),
  use: { baseURL: process.env.MOBILE_WEB_URL || 'http://localhost:8081', actionTimeout: 10_000, navigationTimeout: 20_000, headless: true, viewport: { width: 412, height: 915 }, locale: 'en-US' },
});
