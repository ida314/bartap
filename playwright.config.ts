import { defineConfig } from '@playwright/test'

// Runs the feature checks in checks/ against the built site, so build it first.
const port = 4180

export default defineConfig({
  testDir: 'checks',
  reporter: './checks/report.ts',
  outputDir: 'node_modules/.tmp/checks',
  fullyParallel: true,
  workers: 3,
  forbidOnly: true,
  webServer: { command: `npx vite preview --port ${port} --strictPort`, port, reuseExistingServer: false },
  use: {
    baseURL: `http://localhost:${port}`,
    browserName: 'chromium',
    // The phone on the design board, without animations. Checks about motion turn them back on.
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    contextOptions: { reducedMotion: 'reduce' },
    locale: 'en-US',
    timezoneId: 'America/New_York',
  },
})
