// SPDX-License-Identifier: MPL-2.0
// Optional oracle-group Leave-One-Out cross-validation against local unwrapped EXEs.
// Skips cleanly when CATSYSTEM2_SDK_EXE / CATSYSTEM2_ENGINE_EXE are not set.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearDynamicABIs,
  deriveRuntimeNativeABI,
  nativeABI,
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

      assert.equal(derived.tables.main.count, staticABI.tables.main.count);
      assert.deepEqual(derived.configuration.blockSizes, staticABI.configuration.blockSizes);
      assert.equal(derived.text.settingsCharacterBytes, staticABI.text.settingsCharacterBytes);
      assert.equal(
        derived.text.configurationLayout.bytes,
        staticABI.text.configurationLayout.bytes,
      );
      assert.equal(derived.sound.firstMessage, staticABI.sound.firstMessage);
      assert.equal(
        derived.text.resourceMessages.first.cp932,
        staticABI.text.resourceMessages.first.cp932,
      );

      let sharedRecovered = 0;
      for (let slot = 0; slot < staticABI.tables.main.count; slot++) {
        const s = staticABI.tables.main.entries[slot];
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
        }
      }
      assert.ok(
        sharedRecovered >= 850,
        `expected >= 850 shared recovered slots, got ${sharedRecovered}`,
      );
    },
  );
}
