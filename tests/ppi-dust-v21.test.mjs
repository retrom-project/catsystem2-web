// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';
import { dust, dust_wander } from '../src/ppi/plugins/dust.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const DUST_ARC_SHA = '8e0528946bc29332879a636eb169b07370e08e1739ba1f60bb6a3543e0e6bec9';
const DUST_WANDER_SHA = '431411cb40d0c49f61b900de7f9005be9e625b03b4afa22313d28f1db512bc28';

// Exact parameters from the opening spell scene (00_01.cst):
// particle3 0 dust tex_alpha 50 37500 0 -100 700 1200 700 2 5 60 20 140 40 100 2 200 60 20 1
const UNLUCKY_REGISTERS = [-100, 700, 1200, 700, 2, 5, 60, 20, 140, 40, 100, 2, 200, 60, 20, 1];
const ARC_REGISTERS = [640, 360, 30, 100];

const f = Math.fround;

function wanderRuntime(seeds = [1, 2]) {
  return new JSPluginRuntime({
    registry: new PPIRegistry({ implementations: { dust: dust_wander }, verified: [] }),
    random: new ParticleRandom(...seeds),
    warn: () => {},
  });
}

function arcRuntime(seeds = [1, 2]) {
  return new JSPluginRuntime({
    registry: new PPIRegistry({ implementations: { dust }, verified: [] }),
    random: new ParticleRandom(...seeds),
    warn: () => {},
  });
}

test('PPIRegistry cleanly distinguishes verified arc dust, verified wander dust, and unverified dust', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [];
  const arcEntry = VERIFIED_PPI_VERSIONS.find(
      (entry) => entry.name === 'dust' && entry.sha256 === DUST_ARC_SHA,
    ),
    wanderEntry = VERIFIED_PPI_VERSIONS.find(
      (entry) => entry.name === 'dust' && entry.sha256 === DUST_WANDER_SHA,
    );
  assert.ok(arcEntry && !arcEntry.variant);
  assert.ok(wanderEntry && wanderEntry.variant === 'dust-wander');

  const selectedArc = registry.select({ ...arcEntry, path: 'ptclpi/dust.ppi' }, (m) =>
    warnings.push(m),
  );
  assert.equal(selectedArc.implementation, PPI_IMPLEMENTATIONS.dust);
  assert.equal(selectedArc.implementation.name, 'dust-js');
  assert.equal(selectedArc.moduleKey, 'dust');

  const selectedWander = registry.select({ ...wanderEntry, path: 'ptclpi/dust.ppi' }, (m) =>
    warnings.push(m),
  );
  assert.equal(selectedWander.implementation, PPI_IMPLEMENTATIONS.dust.variants['dust-wander']);
  assert.equal(selectedWander.implementation.name, 'dust-wander-js');
  assert.equal(selectedWander.implementation.apiVersion, 0x20001);
  assert.equal(selectedWander.moduleKey, 'dust::dust-wander');
  assert.equal(warnings.length, 0);

  // Wrong version or unknown hash cannot silently select the dust-wander variant.
  for (const unfamiliar of [
    { ...wanderEntry, path: 'ptclpi/dust.ppi', version: 0x20002 },
    { ...wanderEntry, path: 'ptclpi/dust.ppi', sha256: 'ff'.repeat(32) },
  ]) {
    const fallback = registry.select(unfamiliar, (m) => warnings.push(m));
    assert.equal(fallback.implementation, PPI_IMPLEMENTATIONS.dust);
    assert.equal(fallback.moduleKey, 'dust');
  }
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((m) => m.includes('continuing with dust-js')));
});

test('PPIRegistry routes byte-identical cross-name variants (prism, spark, steam) to their verified bodies', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [];
  for (const [name, version, sha256, variant, expectedName] of [
    [
      'prism',
      0x20002,
      '8b8bbe1635eb4993cbe24c280586a187fd50946b5a3c5be8e7d4abd9482ef1a4',
      'wc-prism',
      'wc-prism-js',
    ],
    [
      'spark',
      0x20001,
      '76f5294c4ad8e3c35c4954496cd9a695216381f341edefa20977fda5c4129120',
      'spark2',
      'spark2-js',
    ],
    [
      'steam',
      0x20002,
      '5265655bec679ebf7e6537b93e44ff52d3aa7f3a147e80318fb036c21862a334',
      'wc-steam',
      'wc-steam-js',
    ],
  ]) {
    const selected = registry.select({ name, path: `ptclpi/${name}.ppi`, version, sha256 }, (m) =>
      warnings.push(m),
    );
    assert.equal(selected.moduleKey, `${name}::${variant}`);
    assert.equal(selected.implementation, PPI_IMPLEMENTATIONS[name].variants[variant]);
    assert.equal(selected.implementation.name, expectedName);
  }
  assert.equal(warnings.length, 0);
});

test('original verified arc dust preserves its 4-register normal-blend 2x2 atlas contract', async () => {
  const runtime = arcRuntime();
  try {
    const instance = await runtime.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 30,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: ARC_REGISTERS,
    });
    assert.equal(instance.blendMode, 0);
    for (let n = 0; n < 30; n++) {
      const p = instance.particle(n);
      assert.equal(p.base.x, 32);
      assert.equal(p.base.y, 32);
      assert.ok(p.scale.x >= f(0.15) && p.scale.x <= f(0.3000001));
      assert.equal(p.pos.y, 900);
      assert.equal(p.vertices[0].color, 0xffffffff);
      // 2x2 atlas UV span is 0.5 x 0.5
      assert.equal(f(p.vertices[1].u - p.vertices[0].u), 0.5);
      assert.equal(f(p.vertices[2].v - p.vertices[0].v), 0.5);
    }
    instance.update(0);
    instance.update(10);
    assert.ok(instance.particle(0).pos.y < 900);
    assert.notEqual(instance.particle(0).rot.z, 0);
  } finally {
    runtime.close();
  }
});

test('dust-wander on unlucky opening parameters produces small additive dust specks without whiteout', async () => {
  const runtime = wanderRuntime();
  try {
    const instance = await runtime.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 50,
      width: 256,
      height: 256,
      screenWidth: 1280,
      screenHeight: 720,
      registers: UNLUCKY_REGISTERS,
    });
    assert.equal(instance.blendMode, 1, 'dust-wander enables additive blending');
    assert.equal(instance.state.scale, f(2 / 100));
    assert.equal(instance.state.distance, 5);
    assert.equal(instance.state.tangent, f(5 * 1.25));
    assert.equal(instance.state.fadeIn, 60);
    assert.equal(instance.state.hold, 20);
    assert.equal(instance.state.fadeOut, 140);
    assert.equal(instance.state.xOffset, f(40 / 100));
    assert.equal(instance.state.xRange, 1);
    assert.equal(instance.state.orientation, 2);
    assert.equal(instance.state.yRange, 2);
    assert.equal(instance.state.frequency, 1);
    assert.equal(instance.state.batch, 20);
    assert.equal(instance.state.warm, 1);
    assert.equal(instance.state.active, 25, 'warm=1 activates count >>> 1 particles initially');

    const minScale = f(0.9 * f(2 / 100)),
      maxScale = f(1.0 * f(2 / 100));
    let totalQuadArea = 0;
    let warmPhases = new Set();
    for (let n = 0; n < 50; n++) {
      const p = instance.particle(n),
        node = instance.state.particles[n];
      assert.equal(p.base.x, 128);
      assert.equal(p.base.y, 128);
      assert.ok(
        p.scale.x >= minScale && p.scale.x <= maxScale,
        `particle ${n} scale ${p.scale.x} must stay in [0.9*0.02, 1.0*0.02] (not ~6.96 whiteout)`,
      );
      assert.equal(p.scale.y, p.scale.x);
      assert.equal(p.scale.z, 1);
      assert.ok(p.pos.x >= -100 && p.pos.x <= 1380, `pos.x ${p.pos.x} in [-100, 1380]`);
      assert.ok(p.pos.y >= -100 && p.pos.y <= 820, `pos.y ${p.pos.y} in [-100, 820]`);
      assert.equal(p.pos.z, 0);
      // Full texture UV preserved (no 2x2 atlas split).
      assert.equal(p.vertices[0].u, 0);
      assert.equal(p.vertices[0].v, 0);
      assert.equal(p.vertices[3].u, 1);
      assert.equal(p.vertices[3].v, 1);
      // RGB is white; alpha starts 0 on cold particles and 0 or 255 on warm particles.
      for (const v of p.vertices) {
        assert.equal(v.color & 0xffffff, 0xffffff);
        if (n >= 25) assert.equal(v.color >>> 24, 0);
      }
      if (n < 25) warmPhases.add(node.phase);
      const quadSide = 256 * p.scale.x;
      totalQuadArea += quadSide * quadSide;
    }
    // 50 tiny ~5px dust specks cover < 0.2% of 1280x720 (versus ~98% solid whiteout before the fix).
    const screenArea = 1280 * 720;
    assert.ok(
      totalQuadArea / screenArea < 0.005,
      `total quad coverage ${(totalQuadArea / screenArea).toFixed(4)} must be tiny, not whiteout`,
    );
    assert.ok(warmPhases.has(2), 'warm-start populates faded-in/fading-out phase');

    // Step across a full lifecycle and confirm active ramp, fade-in, hold, fade-out, and recycle.
    instance.update(0);
    assert.equal(instance.state.active, 45);
    instance.update(1);
    assert.equal(instance.state.active, 50);

    const observedAlpha = new Set();
    for (let frame = 2; frame <= 260; frame++) {
      instance.update(frame);
      for (let n = 0; n < 50; n++) {
        const p = instance.particle(n);
        assert.ok(p.scale.x >= minScale && p.scale.x <= maxScale);
        observedAlpha.add(p.vertices[0].color >>> 24);
      }
    }
    assert.ok(observedAlpha.has(0), 'particles fade all the way back to 0 alpha');
    assert.ok(observedAlpha.has(255), 'particles reach full 255 alpha before fading out');
    assert.ok(observedAlpha.size > 40, 'particles smoothly interpolate alpha across fades');
  } finally {
    runtime.close();
  }
});

test('dust-wander lifecycle: cold start, scale floor, orientation modes, warm-start rules, and recycle', async () => {
  // Cold start (warm=0), scale clamped to 0.01 floor when values[4]=0, short durations to trace exact phases.
  const runtime = wanderRuntime([7, 11]);
  try {
    const instance = await runtime.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 4,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      // values[4]=0 -> clamped to 0.01; distance=20; fadeIn=4, hold=2, fadeOut=4;
      // xOffset=0, xRange=0; orientation=1 (upward negative Y); yRange=100; freq=60 (1); batch=1; warm=0
      registers: [0, 0, 0, 0, 0, 20, 4, 2, 4, 0, 0, 1, 100, 60, 1, 0],
    });
    assert.equal(instance.state.scale, f(0.01));
    assert.equal(instance.state.active, 1, 'cold start begins with 1 active particle');
    assert.equal(instance.state.frequency, 1);

    const p0 = instance.particle(0),
      node0 = instance.state.particles[0],
      startY = p0.pos.y;
    // Orientation=1 pushes spline control points upward (negative Y).
    assert.ok(node0.path.positions[4] < startY, 'orientation=1 moves upward (dy < 0)');

    // Track particle 0 through phase 0 -> 1 -> 2 -> 3 -> reset (0).
    const trace = [];
    for (let frame = 0; frame <= 16; frame++) {
      instance.update(frame);
      trace.push({
        frame,
        phase: node0.phase,
        tick: node0.tick,
        alpha: p0.vertices[0].color >>> 24,
        y: p0.pos.y,
      });
    }
    // Frame 0: before=0xffffffff, frame=0 -> step=1; phase 0, tick=0 -> alpha=0, then tick becomes 1.
    assert.equal(trace[0].alpha, 0);
    assert.equal(trace[0].phase, 0);
    // Mid fadeIn (tick=2 of 4): alpha = floor(255 * 2/4) = 127.
    assert.equal(trace[2].alpha, 127);
    // tick=4: alpha=255, tick <= fadeIn (4) so still phase 0.
    assert.equal(trace[4].alpha, 255);
    assert.equal(trace[4].phase, 0);
    // tick=5: tick > fadeIn -> transitions to phase 1 with mark=5.
    assert.equal(trace[5].phase, 1);
    assert.equal(trace[5].alpha, 255);
    // Phase 1 hold=2: tick=6 (elapsed=1), tick=7 (elapsed=2), tick=8 (elapsed=3 > 2 -> phase 2, mark=8).
    assert.equal(trace[7].phase, 1);
    assert.equal(trace[8].phase, 2);
    // Phase 2 fadeOut=4: tick=10 (elapsed=2) -> alpha = floor(LinearInt(255, 0, 0, 4, 2)) = 127.
    assert.equal(trace[10].alpha, 127);
    // tick=12 (elapsed=4) -> alpha=0, still phase 2; tick=13 (elapsed=5 > 4) -> phase 3.
    assert.equal(trace[12].alpha, 0);
    assert.equal(trace[13].phase, 3);
    // tick=14: default branch calls resetWander -> phase=0, alpha=0, tick incremented by step=1.
    assert.equal(trace[14].phase, 0);
    assert.equal(trace[14].alpha, 0);
    assert.equal(trace[14].tick, 1);
    // Orientation=1 moved particle upward before reset.
    assert.ok(trace[10].y < startY);
  } finally {
    runtime.close();
  }

  // Orientation=0 (downward positive Y) + negative durations clamped to 0 + frequency clamped to 60.
  const runtimeDown = wanderRuntime([3, 5]);
  try {
    const instance = await runtimeDown.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 2,
      width: 32,
      height: 32,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [0, 0, 0, 0, 50, 10, -5, -1, -2, 0, 0, 0, 100, -10, 1, 0],
    });
    assert.equal(instance.state.fadeIn, 0);
    assert.equal(instance.state.hold, 0);
    assert.equal(instance.state.fadeOut, 0);
    assert.equal(instance.state.frequency, 60);
    const node0 = instance.state.particles[0];
    assert.ok(
      node0.path.positions[4] > node0.path.positions[1],
      'orientation=0 moves downward (dy > 0)',
    );
  } finally {
    runtimeDown.close();
  }
});

test('dust-wander guards uninitialized Exec and preserves exact state through snapshot/restore', async () => {
  const registry = () =>
    new PPIRegistry({
      implementations: { dust: PPI_IMPLEMENTATIONS.dust.variants['dust-wander'] },
      verified: [],
    });
  let runtime = new JSPluginRuntime({
    registry: registry(),
    random: new ParticleRandom(1, 2),
    warn: () => {},
  });
  let restored;
  try {
    // Uninitialized guard (autoStart: false) must not throw or consume RNG.
    const idle = await runtime.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 8,
      width: 256,
      height: 256,
      screenWidth: 1280,
      screenHeight: 720,
      registers: UNLUCKY_REGISTERS,
      autoStart: false,
    });
    const beforeRandom = runtime.random.snapshot(),
      beforeRecords = idle.records().slice();
    idle.active = true;
    idle.update(0);
    assert.deepEqual(runtime.random.snapshot(), beforeRandom);
    assert.deepEqual(idle.records(), beforeRecords);
    idle.close();

    // Active run + mid-flight snapshot/restore equivalence.
    const live = await runtime.create(nativeParticleFixture({ version: 0x20001 }), {
      name: 'dust.ppi',
      count: 20,
      width: 256,
      height: 256,
      screenWidth: 1280,
      screenHeight: 720,
      registers: UNLUCKY_REGISTERS,
    });
    for (let frame = 0; frame <= 30; frame++) live.update(frame);
    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, {
      registry: registry(),
      warn: () => {},
    });
    const copy = [...restored.instances.values()][0];
    assert.deepEqual(copy.records(), live.records());
    for (let frame = 31; frame <= 120; frame++) {
      live.update(frame);
      copy.update(frame);
    }
    assert.deepEqual(copy.records(), live.records());
    assert.deepEqual([...copy.calls], [...live.calls]);
    assert.deepEqual(restored.random.snapshot(), runtime.random.snapshot());
    live.stop();
    live.close();
    assert.deepEqual(live.state, {});
    assert.equal(runtime.instances.size, 0);
    assert.equal(runtime.modules.size, 0);
  } finally {
    restored?.close();
    runtime.close();
  }
});
