import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import config from './game.config.mjs';

export default defineConfig({
  ...config,
  fullyParallel: true,
  workers: 1,
  testMatch: 'native-sdk.spec.mjs',
  outputDir: fileURLToPath(new URL('../../.local/playwright-native-sdk', import.meta.url)),
  timeout: 30 * 60_000,
  use: { ...config.use, baseURL: process.env.CAT2_SDK_URL || 'http://localhost:4111' },
});
