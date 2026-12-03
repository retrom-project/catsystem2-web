// SPDX-License-Identifier: MPL-2.0
import { test, expect } from '@playwright/test';
test('importing optional speech does not start a worker or load synthesis/resources', async ({
  page,
}) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  await page.evaluate(async () => {
    await import('/src/audio/openjtalk.mjs');
  });
  expect(page.workers()).toHaveLength(0);
  expect(requests.filter((url) => /native_openjtalk|\/dic\/|\.htsvoice/.test(url))).toEqual([]);
});
test('importing the speech API preserves an existing worker message handler', async ({ page }) => {
  await page.goto('/');
  const preserved = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const moduleURL = new URL('/src/audio/openjtalk.mjs', location.href).href;
        const body = `const original=()=>{};self.onmessage=original;await import(${JSON.stringify(moduleURL)});self.postMessage(self.onmessage===original);`;
        const url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
        const worker = new Worker(url, { type: 'module' });
        worker.onmessage = ({ data }) => {
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve(data);
        };
      }),
  );
  expect(preserved).toBe(true);
});
