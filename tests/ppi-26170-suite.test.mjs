// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const IDENTITIES_26170 = [
  ['donyori', 0x20001, '5f0777bdc2bd78d64779d7360937aba088359f4ceb3e4b05cb2372b63a635258'],
  ['lightball', 0x20001, 'dc26dbd6a6e5c4b9db9ae132c81319095da86f91ba903768fff0b43dc9324f56'],
  ['twinkle', 0x20001, '1a472d45d4b79bdc253202af8b7037e2ea8bbc75bc888ee134537cc0756fd3c3'],
  ['torch', 0x20001, 'd1ec0bbd80346fe945b181ef8275812f44b17af1c38f212c13f6ea6a1297fbed'],
  ['tsubasa', 0x20001, 'bc26c7eae9cc982a2eede91583346bee6fcf798d6c6971e57aa4027261b337e0'],
  ['fireball', 0x20002, 'bec4de69845f47e471adf3e7dbc9aca983cd52db72e83271a9404c22dded7a66'],
  [
    'fireball',
    0x20001,
    '2c8cf37be30d28021a747b2a8159ce3d4d1143940802bbf2fc9992ca04b33493',
    'fireball-2.1',
  ],
  ['fireball2', 0x20002, '7c382a711c5ca5066a42a9f654afdbe186a584f53ca0f169c3e69cf981b4fbd3'],
  [
    'fireball2',
    0x20001,
    '98fb8dfb2fd4b5fb802f8f9c19159f5e9111d8048624895504f8ed7ff6890ec1',
    'fireball2-2.1',
  ],
  ['firebase', 0x20002, 'c7ba77f27d1539e20325808949f61a27e26110bb20b7a80aab6a319b13909a36'],
  ['firebase2', 0x20001, '5b59b5aeb0b27dabaead59ff7230b931d75f252e9ed298e18d82f996290ddc52'],
  ['fireptn', 0x20001, 'f783b6b4e276c8cb149270316e87ca6b08c80150cd8b5045b77f789fbb189770'],
  ['volt', 0x20002, '1b3185f2ef94e37ce071712db1309ed943759e834b56931b1dde65886a80e5bf'],
  ['volt2', 0x20002, '1f9538bebe4ca154a6da1f56402147cf3ea3163d8b27f9be1c0ef3bdf95ce60f'],
  ['volt3', 0x20002, '56ed7435d6191d979a0b388117fdb3bf8b9822b990b7ba5ab71e893f8e1ab4ec'],
  ['volt4', 0x20002, '14b14f685d9af57656d7de71c6b70603eead9ad87186dd7bbc8fb63e0449a644'],
  ['windball', 0x20002, '1551ff4d125a1d204a3e1a02eeefb6a950a8e42f99b5356dc4e6bdfdc868c225'],
  ['vortex', 0x20002, '518c4dfc3eb9d0b672b1eaa8957691f52973e87b937cbe61c4f2034932929a41'],
  ['darkund', 0x20001, '75b5eba8dfb90f4fb92f103776577de2a782d37c53a70a0196935ff93ecce851'],
  ['ground', 0x20002, '25be67c1b0639fa3f0c8ece326fc9abc6f070b4e8fa34d0f92c284c64b7702b1'],
  ['seed', 0x20002, 'bae261fba6166363aff578c76a2b8350423991d81535043711796bd8aed2a049'],
  ['seedrot', 0x20002, 'daacc29cb39f7c4844dad30362544dd952f595b19a57395cd696ef1bf163cc75'],
  ['protect2', 0x20001, 'de7f4171590d5171d2f24407bfa26c814a82af4e25eed4e88b638ba6dfc588d2'],
  ['damage', 0x20002, 'f9e3cab30f82306ba2ddc71c246fa8c49544e41cce5191cd5929e045f0d4361d'],
  ['light', 0x20002, 'f3ca38b7872106b135df16b9178b1663979eb68e6fb96a9d2d9ce75a37ca9470'],
  ['pond', 0x20001, '2b9334726ef25abb1a02533551546717e73f64af9d70bf55615b935ba7068b6b'],
];

test('all 26 ABI 2.6.1.70 PPI identities resolve to verified implementations and enforce uninitialized Exec guard', async () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  const fixtures = {
    0x20001: nativeParticleFixture({ version: 0x20001 }),
    0x20002: nativeParticleFixture({ version: 0x20002 }),
  };

  for (const [name, version, sha256, variant] of IDENTITIES_26170) {
    const verified = VERIFIED_PPI_VERSIONS.find(
      (entry) => entry.name === name && entry.sha256 === sha256,
    );
    assert.ok(verified, `missing verified entry for ${name} ${sha256}`);
    assert.equal(verified.version, version);
    assert.equal(verified.variant, variant);

    const selected = registry.select({ ...verified, path: `ptclpi/${name}.ppi` });
    const expectedImpl = variant
      ? PPI_IMPLEMENTATIONS[name].variants[variant]
      : PPI_IMPLEMENTATIONS[name];
    assert.equal(selected.implementation, expectedImpl);

    const runtime = new JSPluginRuntime({ warn: () => {} });
    try {
      const inst = await runtime.create(fixtures[version], {
        name: `${name}.ppi`,
        count: 4,
        width: 64,
        height: 64,
        screenWidth: 1280,
        screenHeight: 720,
        registers: Array(16).fill(1),
        autoStart: false,
      });
      const before = runtime.random.snapshot();
      const records = inst.records().slice();
      inst.active = true;
      inst.update(1);
      assert.deepEqual(inst.state, {});
      assert.deepEqual(inst.records(), records);
      assert.deepEqual(runtime.random.snapshot(), before);
    } finally {
      runtime.close();
    }
  }
});

test('vortex ribbon children, volt4 arc subdivision + compaction, pond zShifts, and seed dissolve round-trip checkpoints', async () => {
  const f21 = nativeParticleFixture({ version: 0x20001 });
  const f22 = nativeParticleFixture({ version: 0x20002 });
  const runtime = new JSPluginRuntime({ warn: () => {} });
  let restored;
  try {
    const vortex = await runtime.create(f22, {
      name: 'vortex.ppi',
      count: 64,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [16, 640, 360, 100, 100, 100, 200, 120, 20, 0, 1],
    });
    assert.equal(vortex.blendMode, 1);
    assert.equal(vortex.state.groupCount, 4);
    assert.equal(vortex.state.childCount, 15);
    vortex.update(0);
    vortex.update(5);
    // Child ribbon quad vertices are written in world space and end edges taper to alpha 0.
    assert.equal((vortex.particle(4).vertices[0].color >>> 24) & 255, 0);
    assert.ok(vortex.particle(8).vertices[0].color >>> 24 === 200);

    const volt4 = await runtime.create(f22, {
      name: 'volt4.ppi',
      count: 64,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [100, 100, 0, 1100, 600, 0, 20, 3, 2, 4, 220, 45, 180, 100, 1],
    });
    assert.equal(volt4.blendMode, 1);
    volt4.update(0);
    volt4.update(2);
    assert.ok(volt4.state.active > 1, 'expected multi-segment arc subdivision');
    const peakActive = volt4.state.active;
    for (const frame of [5, 10, 18, 30]) volt4.update(frame);
    assert.ok(volt4.state.active <= peakActive + 64);

    const pond = await runtime.create(f21, {
      name: 'pond.ppi',
      count: 8,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [640, 360, 0, 30, 15, 45, 180, 100, 1],
    });
    assert.equal(pond.blendMode, 1);
    assert.equal(pond.zShifts[0], 0);
    assert.equal(pond.zShifts[3], Math.fround(3 * Math.fround(0.00048)));
    pond.update(0);
    pond.update(10);

    const seed = await runtime.create(f22, {
      name: 'seed.ppi',
      count: 8,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [640, 360, 100, 10, 30, 0],
    });
    seed.update(0);
    seed.update(1);
    seed.setRegisters([640, 360, 100, 10, 30, 2]);
    seed.update(2);
    assert.equal(seed.state.phase, 2);
    assert.equal(seed.state.particles[0].mode, 4);

    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, { warn: () => {} });
    for (const inst of [vortex, volt4, pond, seed]) {
      const twin = restored.instances.get(inst.id);
      assert.ok(twin);
      for (const frame of [40, 55, 70]) {
        inst.update(frame);
        twin.update(frame);
      }
      assert.deepEqual(twin.records(), inst.records());
      assert.deepEqual(twin.zShifts, inst.zShifts);
    }
    assert.deepEqual(restored.random.snapshot(), runtime.random.snapshot());
  } finally {
    restored?.close();
    runtime.close();
  }
});
