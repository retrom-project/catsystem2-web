import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const rootPath = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  testDir: rootPath('./tests/browser'),
  testMatch: [
    'public.spec.mjs',
    'openjtalk.spec.mjs',
    'native-task-dump.spec.mjs',
    'emote-js.spec.mjs',
    'effekseer-gpu.spec.mjs',
    'graphics-device.spec.mjs',
  ],
  fullyParallel: false,
  workers: 1,
  outputDir: rootPath('./.local/playwright'),
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4110',
    headless: true,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: {
    command: 'node scripts/serve.mjs --port 4110',
    cwd: rootPath('.'),
    url: 'http://127.0.0.1:4110',
    reuseExistingServer: false,
  },
});
