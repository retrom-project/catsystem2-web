import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import config from './game.config.mjs';
export default defineConfig({
  ...config,
  testMatch: 'nekopara3-route.spec.mjs',
  outputDir: fileURLToPath(new URL('../../.local/playwright-route', import.meta.url)),
});
