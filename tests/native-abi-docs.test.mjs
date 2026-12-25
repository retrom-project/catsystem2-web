// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectNativeDocsStats, syncNativeABIDocs } from '../scripts/native-abi-docs.mjs';

test('native ABI and PPI documentation stats match live registrations and pass sync check', async () => {
  const stats = collectNativeDocsStats();
  assert.ok(stats.semantics.main >= 980);
  assert.deepEqual(
    [stats.semantics.generic, stats.semantics.particleV1, stats.semantics.particleV2],
    [45, 44, 51],
  );
  assert.ok(stats.profiles.length >= 16);
  assert.ok(stats.versions.length >= 14);
  assert.ok(stats.totalSlots >= 17772);
  assert.ok(stats.ppi.plugins >= 115);
  assert.ok(stats.ppi.variants >= 11);
  assert.ok(stats.ppi.verifiedVersions >= 130);
  await syncNativeABIDocs({ check: true });
});
