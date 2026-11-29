import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'
import { tmpdir } from 'node:os'

const databasePath = path.join(tmpdir(), 'watflow-playwright-e2e.db')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'] } },
  ],
  webServer: [
    {
      command: 'node server/index.js',
      url: 'http://127.0.0.1:3101/api/health',
      reuseExistingServer: process.env.PLAYWRIGHT_EXTERNAL_SERVERS === '1',
      timeout: 30000,
      env: {
        NODE_ENV: 'test',
        PORT: '3101',
        DATABASE_PATH: databasePath,
        JWT_SECRET: 'playwright-e2e-only-secret-at-least-32-characters',
        SEED_DEMO_DATA: 'true',
      },
    },
    {
      command: 'npx vite --host 127.0.0.1 --port 5174 --strictPort',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: process.env.PLAYWRIGHT_EXTERNAL_SERVERS === '1',
      timeout: 30000,
      env: { VITE_API_PROXY_TARGET: 'http://127.0.0.1:3101' },
    },
  ],
})
