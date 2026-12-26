// SPDX-License-Identifier: MPL-2.0
// Optional oracle-group Leave-One-Out cross-validation against local unwrapped EXEs.
// Skips cleanly when CATSYSTEM2_SDK_EXE / CATSYSTEM2_ENGINE_EXE are not set.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDynamicABIs,
  deriveRuntimeNativeABI,
  nativeABI,
  refineVerifiedNativeABI,
  runtimeNativeABIObservation,
  validateABI,
} from '../src/native/abi/index.mjs';
import { extractRuntimeNativeAnchors, readEngineVersion } from '../src/native/profile.mjs';
import { engineFixtureSet } from './fixtures/oracle-fixtures.mjs';

const fixtures = await engineFixtureSet({
  required: false,
  env: {
    CATSYSTEM2_SDK_EXE: process.env.CATSYSTEM2_SDK_EXE,
    CATSYSTEM2_ENGINE_EXE: process.env.CATSYSTEM2_ENGINE_EXE,
  },
});

// Tightly scoped allowlist for known PE byte-scanner limitations (ratcheted: any fixed
// item must be removed from this table so regressions cannot hide).
const KNOWN_LOO_SCANNER_GAPS = {
  'harukaze-engine-2.6.1.68': new Set(['soundQueries-6field-2.6.1.68']),
  'amakano2-engine-2.6.1.90': new Set(['textToSpeech-msvc-variant']),
  'witchgarden-engine-2.6.1.92': new Set(['textToSpeech-msvc-variant']),
};

for (let i = 0; i < fixtures.length; i++) {
  const fixture = fixtures[i];
  test(
    `Leave-One-Out oracle EXE cross-validation: ${fixture.profile}`,
    { skip: fixture.available ? false : fixture.reason },
    (t) => {
      t.after(() => clearDynamicABIs());
      const staticABI = nativeABI(fixture.profile);
      assert.equal(readEngineVersion(fixture.bytes), staticABI.engineVersion);

      const anchors = extractRuntimeNativeAnchors(fixture.bytes);
      assert.ok(anchors, `extractRuntimeNativeAnchors failed on real EXE ${fixture.profile}`);

      // Bypass static SHA-256 match with a fresh Leave-One-Out digest.
      const looSha = `e0${i.toString(16).padStart(2, '0')}`.repeat(16);
      const derived = deriveRuntimeNativeABI({
        engineVersion: staticABI.engineVersion,
        executableSha256: looSha,
        anchors,
      });
      assert.ok(derived, `deriveRuntimeNativeABI failed on real EXE ${fixture.profile}`);
      assert.doesNotThrow(() => validateABI(derived));
      assert.equal(runtimeNativeABIObservation(derived.profile)?.route, 'dynamic');

      const expected = refineVerifiedNativeABI(staticABI, {
        executableSha256: looSha,
        anchors,
        structure: { mainCount: anchors.mainCount, blockSizes: anchors.blockSizes },
      });
      const allowedGaps = KNOWN_LOO_SCANNER_GAPS[fixture.profile] ?? new Set();
      const observedGaps = new Set();

      assert.equal(derived.tables.main.count, expected.tables.main.count);
      assert.equal(derived.xmlEncoding, expected.xmlEncoding);
      assert.deepEqual(derived.configuration.blockSizes, expected.configuration.blockSizes);
      assert.equal(derived.globalFile.growthBytes, expected.globalFile.growthBytes);
      assert.equal(
        Boolean(derived.graphics.bitmapBlurPreservesBase),
        Boolean(expected.graphics.bitmapBlurPreservesBase),
      );
      assert.equal(derived.text.settingsCharacterBytes, expected.text.settingsCharacterBytes);
      assert.equal(derived.text.configurationLayout.bytes, expected.text.configurationLayout.bytes);
      assert.deepEqual(derived.messages.root, expected.messages.root);
      assert.equal(derived.sound.firstMessage, expected.sound.firstMessage);
      if (derived.sound.lastMessage !== expected.sound.lastMessage) {
        assert.ok(
          allowedGaps.has('textToSpeech-msvc-variant'),
          `unexpected sound.lastMessage diff (${derived.sound.lastMessage} vs ${expected.sound.lastMessage})`,
        );
        observedGaps.add('textToSpeech-msvc-variant');
      }
      assert.equal(
        derived.text.resourceMessages.first.cp932,
        expected.text.resourceMessages.first.cp932,
      );
      assert.deepEqual(derived.fes.definitionTypes, expected.fes.definitionTypes);
      assert.equal(derived.fes.commonHeads.count, expected.fes.commonHeads.count);
      assert.equal(derived.capabilities.utf8Text, expected.capabilities.utf8Text);
      assert.equal(derived.capabilities.effekseerTask, expected.capabilities.effekseerTask);
      assert.equal(derived.capabilities.recordQueues, expected.capabilities.recordQueues);

      let sharedRecovered = 0;
      for (let slot = 0; slot < expected.tables.main.count; slot++) {
        const s = expected.tables.main.entries[slot];
        const d = derived.tables.main.entries[slot];
        if (s.status === 'unknown') {
          assert.notEqual(d.status, 'recovered', `slot ${slot} must remain guarded`);
        }
        if (s.status === 'recovered' && d.status === 'recovered') {
          sharedRecovered++;
          assert.equal(d.name, s.name, `slot ${slot} name`);
          assert.equal(d.canonicalID ?? slot, s.canonicalID ?? slot, `slot ${slot} canonicalID`);
          assert.equal(d.signature.argumentWords, s.signature.argumentWords, `slot ${slot} args`);
          assert.deepEqual(d.controlCodes, s.controlCodes, `slot ${slot} controlCodes`);
        } else if (
          s.status === 'recovered' &&
          d.status === 'unknown' &&
          allowedGaps.has('soundQueries-6field-2.6.1.68') &&
          slot >= 940 &&
          slot <= 963
        ) {
          observedGaps.add('soundQueries-6field-2.6.1.68');
        }
      }
      assert.ok(
        sharedRecovered >= 600,
        `expected >= 600 shared recovered slots, got ${sharedRecovered}`,
      );
      // Ratchet: fail if an allowlisted scanner gap has been resolved without removing it.
      for (const gap of allowedGaps) {
        assert.ok(
          observedGaps.has(gap),
          `ratchet: allowlisted LOO gap "${gap}" no longer reproduces on ${fixture.profile}; remove it from KNOWN_LOO_SCANNER_GAPS`,
        );
      }
    },
  );
}
