// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry, ppiVersion, ppiIdentity } from '../src/ppi/plugin-identity.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
import { authoredPPI } from './fixtures/ppi-js-fixture.mjs';
const options = {
  name: 'authored.ppi',
  count: 1,
  width: 16,
  height: 32,
  screenWidth: 320,
  screenHeight: 240,
};

test('a readable original declaration wins over incorrect frozen metadata without changing the implemented host API', async () => {
  const bytes = nativeParticleFixture({ version: 0x20000 }),
    identity = await ppiIdentity(bytes, options.name),
    warnings = [],
    registry = new PPIRegistry({
      implementations: { authored: authoredPPI },
      verified: [{ ...identity, version: 0x20001 }],
    }),
    runtime = new JSPluginRuntime({ registry, warn: (message) => warnings.push(message) });
  try {
    const instance = await runtime.create(bytes, options);
    assert.equal(ppiVersion(bytes), 0x20000);
    assert.equal(instance.pluginIdentity.version, 0x20000);
    assert.equal(instance.host.version, 0x20002);
    instance.host.SetRenderState(27, 1);
    assert.equal(warnings.length, 1, 'incorrect metadata cannot certify itself');
    assert.match(warnings[0], /PPI=2\.0.*continuing with authored-js/);
  } finally {
    runtime.close();
  }
});

test('a frozen known identity supplies the declaration only when the bounded raw reader cannot recognize it', async () => {
  const bytes = Uint8Array.of(1, 2, 3),
    identity = await ppiIdentity(bytes, options.name);
  assert.equal(identity.version, null);
  const known = { ...identity, version: 0x20001 };
  assert.equal((await ppiIdentity(bytes, options.name, [known])).version, 0x20001);
  assert.equal((await ppiIdentity(bytes, 'different.ppi', [known])).version, null);
});
