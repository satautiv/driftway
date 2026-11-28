import { defineConfig, devices } from '@playwright/test';

// Smoke test against the production build in dist/ (#37). `npm run build` first; CI uses
// the exact artifact it deploys, built with VITE_BASE=/<repo>/, so the same base is used here.
const base = process.env.VITE_BASE ?? '/';
const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${String(port)}${base}`,
    trace: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite preview --port ${String(port)} --strictPort`,
    url: `http://localhost:${String(port)}${base}`,
    reuseExistingServer: !process.env.CI,
  },
});
