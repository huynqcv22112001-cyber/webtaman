import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: './node_modules/.tmp/playwright',
  globalSetup: './tests/start-servers.mjs',
  use: {
    baseURL: 'http://127.0.0.1:14574',
    actionTimeout: 7000,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    screenshot: 'only-on-failure',
  },
});
