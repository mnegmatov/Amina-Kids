import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const appDir = process.env.PLAYWRIGHT_APP_DIR;
if (!appDir) throw new Error('PLAYWRIGHT_APP_DIR must point to an isolated local app copy');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? '/tmp/amina-playwright-results',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    browserName: process.env.PLAYWRIGHT_WEBKIT === '1' ? 'webkit' : 'chromium',
    hasTouch: process.env.PLAYWRIGHT_WEBKIT === '1',
    locale: 'ru-RU',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `${process.execPath} ${JSON.stringify(resolve(appDir, 'node_modules/vite/bin/vite.js'))} preview --host 127.0.0.1 --port 4173 --strictPort`,
    cwd: appDir,
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
