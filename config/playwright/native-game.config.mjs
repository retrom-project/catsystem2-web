import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import config from './game.config.mjs';

export default defineConfig({
  ...config,
  fullyParallel: true,
  workers: 1,
  testMatch: 'native-nekopara3.spec.mjs',
  outputDir: fileURLToPath(new URL('../../.local/playwright-native-game', import.meta.url)),
  timeout: 20 * 60_000,
});
