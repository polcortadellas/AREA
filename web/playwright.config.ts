import { defineConfig, devices } from '@playwright/test';

const port = 5199;

/**
 * Accessibility checks in a real browser: colour contrast, focus and layout,
 * which jsdom cannot compute. The app runs with the MSW mocks, so no server is
 * needed.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    locale: 'en-GB',
    timezoneId: 'Europe/Madrid',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    env: { VITE_API_MOCKING: 'true', VITE_API_URL: '' },
    reuseExistingServer: !process.env.CI,
  },
});
