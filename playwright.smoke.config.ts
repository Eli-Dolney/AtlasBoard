import { defineConfig } from '@playwright/test'

// Browser smoke tests for the personal (local-only) app. Starts its own Vite
// server on a spare port so it never collides with `npm run dev`.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.ATLAS_SMOKE_URL || 'http://localhost:5199',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: process.env.ATLAS_SMOKE_URL
    ? undefined
    : {
        command: 'npx vite --port 5199 --strictPort',
        url: 'http://localhost:5199',
        reuseExistingServer: true,
        timeout: 90_000,
      },
})
