// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const f = Math.fround;
const f21 = nativeParticleFixture({ version: 0x20001 });
const f22 = nativeParticleFixture({ version: 0x20002 });

function baseOpts(name, registers, overrides = {}) {
  return {
    name: `${name}.ppi`,
    count: 16,
    width: 64,
    height: 64,
    screenWidth: 1280,
    screenHeight: 720,
    registers,
    ...overrides,
  };
}

test('rotbg clamps scale < 0.001 to 0.01, rotates live, pauses when r[0]=1, and uses 0 RNG', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const beforeRng = runtime.random.snapshot();
    const inst = await runtime.create(f22, baseOpts('rotbg', [0, 640, 1360, 0, 10], { count: 1 }));
    assert.equal(inst.blendMode, 0);
    assert.equal(inst.particle(0).scale.x, f(0.01));
    assert.equal(inst.particle(0).pos.x, 640);
    assert.equal(inst.particle(0).pos.y, 1360);
    assert.equal(inst.particle(0).vertices[0].color, 0xffffffff);
    inst.update(0);
    inst.update(1);
    assert.equal(inst.particle(0).rot.z, f(f(10 / 10000) + f(10 / 10000)));
    const pausedRot = inst.particle(0).rot.z;
    inst.setRegisters([1, 640, 1360, 0, 25]);
    inst.update(2);
    assert.equal(inst.particle(0).rot.z, pausedRot);
    assert.equal(inst.state.rotSpeed, f(25 / 10000));
    inst.setRegisters([0, 640, 1360, 0, 25]);
    inst.update(3);
    assert.equal(inst.particle(0).rot.z, f(pausedRot + f(25 / 10000)));
    assert.deepEqual(runtime.random.snapshot(), beforeRng);
  } finally {
    runtime.close();
  }
});

test('fall uses easeIn fall, spawns every 3rd frame, and preserves non-reset mark quirk on respawn', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const inst = await runtime.create(
      f22,
      baseOpts('wc_fall', [1280, 0, 500, 5, 5, 4], { count: 4 }),
    );
    assert.equal(inst.blendMode, 0);
    assert.equal(inst.state.active, 1);
    assert.equal(inst.particle(0).pos.y, -50);
    assert.equal(inst.particle(0).scale.x, f(5 / 100));
    for (let frame = 0; frame <= 6; frame++) inst.update(frame);
    // spawnCounter hits >2 on frames 3 and 6 -> active increments 1 -> 2 -> 3.
    assert.equal(inst.state.active, 3);
    // Particle 0 finished cycle 1 at e > 4 (frame 5: tick=5 -> mode=5, mark=5),
    // then respawned on frame 6 (reset keeps mark=5, tick=0 -> then tick+=1 -> tick=1).
    assert.equal(inst.state.particles[0].mode, 0);
    assert.equal(inst.state.particles[0].mark, 5);
  } finally {
    runtime.close();
  }
});

test('invisi consumes 1 rand per exec, grows by 1.001, and transitions mode 0 -> 1 -> reset', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const inst = await runtime.create(
      f21,
      baseOpts('invisi', [640, 360, 100, 200, 220, 20, 30, 3, 2], { count: 3 }),
    );
    assert.equal(inst.blendMode, 0);
    assert.equal(inst.particle(0).vertices[1].u, 0.5);
    assert.equal(inst.particle(0).vertices[2].v, 0.5);
    assert.equal(inst.particle(0).pos.z, inst.particle(0).scale.x);
    const scale0 = inst.particle(0).scale.x;
    const rngAfterInit = runtime.random.snapshot();
    inst.update(0);
    assert.notDeepEqual(runtime.random.snapshot().integer, rngAfterInit.integer);
    assert.equal(inst.particle(0).scale.x, f(scale0 * f(1.001)));
    assert.equal(inst.state.active, 2);
    for (let frame = 1; frame <= 8; frame++) inst.update(frame);
    // By frame 8, particle 0 has transitioned mode 0 (d0=3) -> mode 1 (d1=2) -> mode 2 -> reset.
    assert.equal(inst.state.active, 3);
  } finally {
    runtime.close();
  }
});

test('bubble sets pastel RGB in [225,255], applies upward buoyancy, and stops respawning past emitterDur', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const inst = await runtime.create(
      f22,
      baseOpts('bubble', [0, 360, 720, 360, 10, 60, 50, 300, 200, 100, 260, 3, 100, 1], {
        count: 8,
      }),
    );
    assert.equal(inst.blendMode, 1);
    const c = inst.particle(0).vertices[0].color;
    const r = (c >>> 16) & 255,
      g = (c >>> 8) & 255,
      b = c & 255;
    assert.ok(r >= 225 && r <= 255 && g >= 225 && g <= 255 && b >= 225 && b <= 255);
    inst.update(0);
    // Mode 0 falls through to mode 1 on first update, active increments by 4.
    assert.equal(inst.state.active, 4);
    assert.equal(inst.state.particles[0].mode, 1);
    for (let frame = 1; frame <= 25; frame++) inst.update(frame);
    assert.equal(inst.state.active, 8);
    // Past emitterDur=10, dead particles remain in mode 3 and do not respawn.
    assert.ok(inst.state.particles.every((p) => p.mode === 3));
  } finally {
    runtime.close();
  }
});

test('heart runs 0-RNG additive 15-shard shatter + intact tile 0 piece and stops in terminal mode 3', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const beforeRng = runtime.random.snapshot();
    const inst = await runtime.create(
      f22,
      baseOpts('heart', [277, 29, 2, 2, 4, 30], {
        count: 16,
        attachPlane: 18,
        attachment: () => ({ base: [0, 0, 0], pos: [640, 360, 0], disp: 1 }),
      }),
    );
    assert.equal(inst.blendMode, 1);
    // i=0 maps to tile 1 (u=0.25, v=0); i=15 maps to tile 0 (u=0, v=0).
    assert.equal(inst.particle(0).vertices[0].u, 0.25);
    assert.equal(inst.particle(0).vertices[0].v, 0);
    assert.equal(inst.particle(15).vertices[0].u, 0);
    assert.equal(inst.particle(15).vertices[0].v, 0);
    assert.equal(inst.state.particles[0].d0, 17);
    assert.equal(inst.state.particles[15].d0, 2);
    for (let frame = 0; frame <= 50; frame++) inst.update(frame);
    assert.ok(inst.state.particles.every((v) => v.mode === 3));
    assert.equal(inst.particle(0).pos.y, 59);
    assert.equal(inst.particle(15).pos.y, 29);
    assert.deepEqual(runtime.random.snapshot(), beforeRng);
  } finally {
    runtime.close();
  }
});

test('firebase3 animates 5x5 UVs looping 8..15 and reuses r[8] for blendMode; firebase4 uses 2x2 UVs and r[9] fadeOut', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const beforeRng = runtime.random.snapshot();
    const fb3 = await runtime.create(
      f21,
      baseOpts('firebase3', [480, 390, 50, 100, 5, 8, 2, 1, 2], { count: 12 }),
    );
    assert.equal(fb3.blendMode, 1); // r[8] = 2 !== 0
    assert.equal(fb3.particle(0).vertices[0].u, f(0.2));
    // Run 34 frames so cell advances 0 -> 1..15 -> loops back to 8.
    for (let frame = 0; frame < 34; frame++) fb3.update(frame);
    assert.ok(fb3.state.particles[0].cell >= 8 && fb3.state.particles[0].cell <= 15);
    assert.equal(fb3.state.particles[0].mode, 3);

    const fb4 = await runtime.create(
      f21,
      baseOpts('wc_firebase4', [540, 360, 10, 200, 50, 9, 1, 1, 4, 1, 1], { count: 12 }),
    );
    assert.equal(fb4.blendMode, 1);
    assert.equal(fb4.particle(0).vertices[0].u, 0);
    assert.equal(fb4.particle(1).vertices[0].u, 0.5);
    for (let frame = 0; frame <= 10; frame++) fb4.update(frame);
    // Fade-out flag r[9]=1 drove alpha down to 0 by the end of mode 2.
    assert.equal(fb4.particle(0).vertices[0].color >>> 24, 0);
    assert.deepEqual(runtime.random.snapshot(), beforeRng);
  } finally {
    runtime.close();
  }
});

test('message consumes 2 frand per particle, scrolls 32-row strip vertices via 4x4 matrix, and clamps at minX', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const beforeRng = runtime.random.snapshot();
    const inst = await runtime.create(
      f21,
      baseOpts('message', [640, 60, 120, 120, -20, 0, 0, 550, 20, 300, 5, 1], {
        count: 1,
        width: 256,
        height: 1024,
      }),
    );
    assert.equal(inst.blendMode, 1);
    assert.equal(inst.particle(0).vertices[0].v, f(5 * 0.03125));
    assert.equal(inst.particle(0).vertices[2].v, f(6 * 0.03125));
    // Verify 2 frand calls were consumed in init.
    const checkRng = new ParticleRandom();
    checkRng.restore(beforeRng);
    checkRng.frand();
    checkRng.frand();
    assert.deepEqual(runtime.random.snapshot(), checkRng.snapshot());
    inst.update(0);
    const x0 = inst.particle(0).vertices[0].x;
    inst.update(1);
    assert.ok(inst.particle(0).vertices[0].x < x0);
  } finally {
    runtime.close();
  }
});

test('arrow initializes alpha=255, runs [0,0,0] orient quirk, and round-trips checkpoints cleanly', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  let restored;
  try {
    const inst = await runtime.create(
      f22,
      baseOpts(
        'wc_arrow',
        [20, 5, 10, 5, 10, 5, 200, 0, 3, 2, 3, 0, 820, 1280, 820, 60, 2, 1, 1, 1],
        { count: 6 },
      ),
    );
    assert.equal(inst.blendMode, 1);
    // Non-warm particles keep alpha 255 from reset.
    assert.equal(inst.particle(5).vertices[0].color >>> 24, 255);
    inst.update(0);
    inst.update(1);
    assert.ok(Number.isFinite(inst.particle(0).rot.z));
    assert.notEqual(inst.particle(0).rot.z, 0);
    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, { warn: () => {} });
    const twin = restored.instances.get(inst.id);
    for (const frame of [2, 3, 4, 8, 12]) {
      inst.update(frame);
      twin.update(frame);
    }
    assert.deepEqual(twin.records(), inst.records());
    assert.deepEqual(restored.random.snapshot(), runtime.random.snapshot());
  } finally {
    restored?.close();
    runtime.close();
  }
});

test('steam preserves custom vertex RGB via opacity writes and evaluates warm-start phase checks independently', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    // d0=20, d1=2, d2=10 so warm-start ticks in (2, 20] satisfy tick > d1 without tick > d0.
    const inst = await runtime.create(
      f21,
      baseOpts('steam', [25, 0, 0, 0, 100, 0, 180, 0, 20, 2, 10, -100, 360, 100, 360, 60, 1, 1], {
        count: 20,
      }),
    );
    const sawIndependentJump = inst.state.particles
      .slice(0, 10)
      .some((v) => v.tick > 2 && v.tick <= 20 && v.mode === 1 && v.mark === 2);
    assert.ok(
      sawIndependentJump,
      'expected warm-start particle with d1 < tick <= d0 to enter mode 1',
    );
    // Pre-tint RGB to verify steam writes only the alpha byte.
    for (const vtx of inst.particle(0).vertices) vtx.color = 0x00112233;
    inst.update(0);
    assert.equal(inst.particle(0).vertices[0].color & 0xffffff, 0x112233);
  } finally {
    runtime.close();
  }
});
