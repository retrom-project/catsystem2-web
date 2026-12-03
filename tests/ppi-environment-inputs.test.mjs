// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { star } from '../src/ppi/plugins/star.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

test('star rejects a grouping that exceeds its original seven-colour table without leaking an owner', async () => {
  const runtime = new JSPluginRuntime({
    registry: new PPIRegistry({ implementations: { star }, verified: [] }),
    warn: () => {},
  });
  try {
    await assert.rejects(
      runtime.create(nativeParticleFixture(), {
        name: 'star.ppi',
        count: 13,
        width: 10,
        height: 20,
        screenWidth: 1280,
        screenHeight: 720,
        registers: [0, 620, 640, 100, 15, 10, 100, 5],
      }),
      /leader count exceeds its native colour table/,
    );
    assert.equal(runtime.instances.size, 0);
    assert.equal(runtime.modules.size, 0);
  } finally {
    runtime.close();
  }
});
