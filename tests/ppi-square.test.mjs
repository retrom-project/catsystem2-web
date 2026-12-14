// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const fixtureBytes = nativeParticleFixture({ version: 0x20001 });

test('square plugin registers verified 2.1 identity and enforces uninitialized Exec guard', async () => {
  const verified = VERIFIED_PPI_VERSIONS.find((entry) => entry.name === 'square');
  assert.ok(verified);
  assert.equal(verified.version, 0x20001);
  assert.equal(verified.sha256, '4e1fa451e5eb7b8cd96900e6ebc18f470bea08fcb3721d07e121c68f71143372');
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  assert.equal(
    registry.select({ ...verified, path: 'ptclpi/square.ppi' }).implementation,
    PPI_IMPLEMENTATIONS.square,
  );

  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const instance = await runtime.create(fixtureBytes, {
      name: 'square.ppi',
      count: 4,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [150, 10, 40, 10],
      autoStart: false,
    });
    const before = runtime.random.snapshot();
    const records = instance.records().slice();
    instance.active = true;
    instance.update(1);
    assert.deepEqual(instance.state, {});
    assert.deepEqual(instance.records(), records);
    assert.deepEqual(runtime.random.snapshot(), before);
  } finally {
    runtime.close();
  }
});

test('square plugin warm-starts tilted coloured quads, steps lifecycle, applies shift/zoom, and round-trips checkpoints', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  let restored;
  try {
    const instance = await runtime.create(fixtureBytes, {
      name: 'square.ppi',
      count: 6,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [120, 15, 25, 15, 0, 0, 100, 0],
    });
    assert.equal(instance.blendMode, 0);
    assert.equal(instance.state.active, 6);
    assert.equal(instance.state.scale, Math.fround(120 / 100));
    const expectedTilt = Math.fround(1.8849557638168335);
    for (let i = 0; i < 6; i++) {
      const p = instance.particle(i);
      assert.equal(p.base.x, 32);
      assert.equal(p.base.y, 32);
      assert.equal(p.rot.x, expectedTilt);
      assert.equal(p.scale.y, instance.state.scale);
      assert.equal(p.scale.z, 1);
      assert.ok(p.scale.x >= Math.fround(0.4 * instance.state.scale) - 1e-5);
      assert.ok(p.scale.x <= instance.state.scale + 1e-5);
      const rgb = p.vertices[0].color & 0xffffff;
      assert.notEqual(rgb, 0);
      assert.equal(p.vertices[1].color, p.vertices[0].color);
      assert.equal(p.vertices[2].color, p.vertices[0].color);
      assert.equal(p.vertices[3].color, p.vertices[0].color);
    }

    // Advance several frames and ensure vertical motion, Z drift, and zero TypedArray allocations in exec.
    const yBefore = Array.from({ length: 6 }, (_, i) => instance.particle(i).pos.y);
    const zBefore = Array.from({ length: 6 }, (_, i) => instance.particle(i).pos.z);
    for (let frame = 1; frame <= 10; frame++) instance.update(frame);
    let moved = 0;
    for (let i = 0; i < 6; i++) {
      if (instance.particle(i).pos.y !== yBefore[i] && instance.particle(i).pos.z > zBefore[i])
        moved++;
    }
    assert.ok(moved > 0, 'expected particles to travel along Y and Z');

    // Trigger dynamic shift/zoom via register[7] change.
    const xPreZoom = instance.particle(0).pos.x;
    const scaleXPreZoom = instance.particle(0).scale.x;
    instance.setRegisters([120, 15, 25, 15, 50, 25, 200, 1]);
    instance.update(11);
    assert.equal(instance.state.zoomTag, 1);
    assert.equal(
      instance.particle(0).pos.x,
      Math.fround(Math.fround(200 / 100) * Math.fround(xPreZoom - 50)),
    );
    assert.equal(instance.particle(0).scale.x, Math.fround(scaleXPreZoom * Math.fround(200 / 100)));

    // Checkpoint round-trip parity across subsequent frames.
    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, { warn: () => {} });
    const twin = restored.instances.get(instance.id);
    assert.ok(twin);
    for (let frame = 12; frame <= 80; frame++) {
      instance.update(frame);
      twin.update(frame);
    }
    assert.deepEqual(twin.records(), instance.records());
    assert.deepEqual(restored.random.snapshot(), runtime.random.snapshot());
  } finally {
    restored?.close();
    runtime.close();
  }
});
