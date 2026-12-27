import { defineConfig, devices } from '@playwright/test';

const PORT = 4181;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'vite build && vite build --ssr e2e/server.ts --outDir dist/e2e && node dist/e2e/server.js',
    url: `http://localhost:${PORT}`, env: { PORT: String(PORT) },
    reuseExistingServer: false, timeout: 120_000,
  },
});
