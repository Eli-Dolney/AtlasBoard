import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './server/e2e',
  timeout: 60000,
  expect: { timeout: 15000 },
  workers: 1,
  use: {
    baseURL: process.env.ATLAS_TEST_URL || 'http://localhost:8088',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  reporter: 'list',
})
