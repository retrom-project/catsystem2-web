// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectNativeDocsStats,
  referenceRecoveredMainIds,
  syncNativeABIDocs,
  validateProseAntiDrift,
} from '../scripts/native-abi-docs.mjs';

test('native ABI and PPI documentation stats match live registrations and pass sync check', async () => {
  const stats = collectNativeDocsStats();
  assert.ok(stats.semantics.main >= 981);
  assert.deepEqual(
    [stats.semantics.generic, stats.semantics.particleV1, stats.semantics.particleV2],
    [45, 44, 51],
  );
  assert.ok(stats.profiles.length >= 16);
  assert.ok(stats.versions.length >= 14);
  assert.ok(stats.totalSlots >= 17772);
  assert.ok(stats.ppi.plugins >= 135);
  assert.ok(stats.ppi.variants >= 16);
  assert.ok(stats.ppi.verifiedVersions >= 157);
  await syncNativeABIDocs({ check: true });
});

test('native ABI prose anti-drift gate rejects stale guarded/unproved claims for recovered reference slots', () => {
  const recoveredIds = referenceRecoveredMainIds();
  assert.equal(recoveredIds.has(688), true, 'Main 688 must be recovered in reference profiles');

  for (const staleSample of [
    'Main 688 stays guarded because a missing reply can fail.',
    'The unproved688 receiver remains unknown.',
    'The unproved 688 receiver remains unknown.',
    'Main 688 remains guarded on desktop.',
    '其中原进程序列化任务树 Main 688 等处于 guard 状态。',
  ]) {
    assert.throws(
      () => validateProseAntiDrift(staleSample, 'docs/fake.md', recoveredIds),
      /Stale ABI prose contradicts recovered reference slots.*Main 688/s,
      `expected anti-drift gate to reject: ${staleSample}`,
    );
  }

  // Truly unrecovered slot IDs (e.g. desktop-export unknown slot 690) are allowed to be described as guarded.
  assert.equal(recoveredIds.has(690), false);
  validateProseAntiDrift(
    'Main 690 stays guarded; the unproved690 desktop export slot remains unknown.',
    'docs/fake.md',
    recoveredIds,
  );
  // Accurate recovery prose for Main 688 passes cleanly.
  validateProseAntiDrift(
    'Main 688 (globalFile.writeOptionalTaskTree) is recovered for reviewed Top and Script recipients.',
    'docs/fake.md',
    recoveredIds,
  );
});
