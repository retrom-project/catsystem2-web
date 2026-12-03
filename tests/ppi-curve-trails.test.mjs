// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { rising3 } from '../src/ppi/plugins/rising3.mjs';
import { spiral } from '../src/ppi/plugins/spiral.mjs';
import { sceneOracle } from './fixtures/ppi-scene-original.mjs';
const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
const risingSHA = '5e0196bf42bd0837bf76ce04e64e77e32c218e335497fc7a96404ec5fff5361e';
function curveTrailState(instance, stride) {
  const bytes = new Uint8Array(instance.count * stride),
    view = new DataView(bytes.buffer);
  instance.state.particles.forEach((node, n) => {
    const at = n * stride;
    for (const [offset, value] of [
      [0, node.tick],
      [4, node.mark],
      [8, node.phase],
      [660, node.pathLimit],
      [664, node.path.count],
    ])
      view.setInt32(at + offset, value, true);
    for (let k = 0; k < 20; k++) {
      for (let axis = 0; axis < 3; axis++) {
        view.setFloat32(at + 12 + k * 32 + axis * 4, node.path.positions[k * 3 + axis], true);
        view.setFloat32(at + 24 + k * 32 + axis * 4, node.path.tangents[k * 3 + axis], true);
      }
      view.setFloat32(at + 40 + k * 32, node.path.lengths[k], true);
    }
    for (const [offset, value] of [
      [652, node.path.duration],
      [656, node.path.total],
      [668, node.previous[0]],
      [672, node.previous[1]],
      [676, node.previous[2]],
      [680, node.spin],
    ])
      view.setFloat32(at + offset, value, true);
  });
  return bytes;
}
for (const scenario of [
  {
    name: 'actual fifty-particle rising star through motion and reuse',
    count: 50,
    registers: [480, 770, 0, 400, 1, 20, 480, -400, 0],
    frames: Array.from({ length: 181 }, (_, n) => n),
  },
  {
    name: 'short tails and skipped callbacks',
    count: 6,
    registers: [-10, 20, 5, 50, 0, 3, 200, -100, -20],
    frames: [0, 1, 2, 3, 4, 10, 20, 21, 22, 30, 31, 32],
    width: 31,
    height: 81,
  },
  {
    name: 'leader without trails',
    count: 1,
    registers: [480, 770, 0, 400, 1, 20, 480, -400, 0],
    frames: [0, 1, 5, 10, 30, 60],
  },
]) {
  test(`rising3 original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, async () => {
    const bytes = new Uint8Array(await readFile(join(fixtureRoot, risingSHA + '.ppi')));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), risingSHA);
    const makeRegistry = () => new PPIRegistry({ implementations: { rising3 }, verified: [] });
    const options = {
      screenWidth: 1280,
      screenHeight: 720,
      width: 64,
      height: 32,
      ...scenario,
      name: 'rising3.ppi',
    };
    let runtime = new JSPluginRuntime({
        registry: makeRegistry(),
        random: new ParticleRandom(1, 2),
        warn: () => {},
      }),
      js = await runtime.create(bytes, options);
    const oracle = await sceneOracle(bytes, options),
      native = oracle.native,
      seen = new Set();
    const compare = (label) => {
      assert.deepEqual(js.records(), native.records(), label + ' public records');
      compareCurvePrivate(js, native, 688, label);
      assert.deepEqual([...js.calls], [...native.calls], label + ' host callbacks');
      assert.deepEqual(runtime.random.snapshot(), native.random.snapshot(), label + ' RNG');
      seen.add(js.state.particles[0].phase);
    };
    try {
      compare('Init');
      for (const [n, frame] of scenario.frames.entries()) {
        native.update(frame);
        js.update(frame);
        compare(`Exec ${frame}`);
        if (n === Math.floor(scenario.frames.length / 2)) {
          const saved = runtime.snapshot();
          runtime.close();
          runtime = await JSPluginRuntime.fromSnapshot(saved, {
            registry: makeRegistry(),
            warn: () => {},
          });
          js = [...runtime.instances.values()][0];
          compare('restored');
        }
      }
      assert.deepEqual([...seen].sort(), [0, 1, 2]);
      native.stop();
      js.stop();
      compare('Stop');
      native.start();
      js.start();
      compare('Restart');
      native.update(0);
      js.update(0);
      compare('Restart Exec');
      native.close();
      js.close();
      assert.equal(native.runtime.instances.size, 0);
      assert.equal(runtime.instances.size, 0);
      assert.deepEqual(js.state, {});
    } finally {
      oracle.close();
      runtime.close();
    }
  });
}

const spiralSHA = '23b12feb8a1ac96e7ea8dce95de6675d5aa96e191f38d3a0575251f456e0b5f9';
function compareCurvePrivate(instance, native, stride, label) {
  const a = curveTrailState(instance, stride),
    b = Uint8Array.from(
      native.process.read(native.process.load(native.instance + 60), instance.count * stride),
    );
  // Spline point offset24 is an uninitialised native stack word; every reader
  // uses only the position, tangent and distance. Never persist its code pointer.
  const raw = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let n = 0; n < instance.count; n++)
    for (let k = 0; k < 20; k++) raw.setUint32(n * stride + 36 + k * 32, 0, true);
  assert.deepEqual(a, b, label + ' meaningful owned curve state');
}
for (const scenario of [
  {
    name: 'actual grouped spiral with bounded prelude parameters',
    count: 300,
    registers: [10, 640, 260, 250, 200, 5, 50, 80, 0],
    frames: Array.from({ length: 181 }, (_, n) => n),
  },
  {
    name: 'single cycle and skipped callbacks',
    count: 12,
    registers: [3, 110, 70, 25, 35, 90, 12, 50, 1],
    frames: [0, 1, 2, 3, 5, 9, 12, 16, 20, 30, 50, 60, 90],
    width: 31,
    height: 81,
  },
  {
    name: 'leaders without trails',
    count: 4,
    registers: [0, 50, -30, 50, 50, 45, 7, 50, 0],
    frames: Array.from({ length: 41 }, (_, n) => n),
  },
  {
    name: 'zero complete groups keeps the shared counter bounded',
    count: 2,
    registers: [3, 50, -30, 50, 50, 45, 7, 50, 0],
    frames: [0, 1, 2, 20],
  },
]) {
  test(`spiral original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, async () => {
    const bytes = new Uint8Array(await readFile(join(fixtureRoot, spiralSHA + '.ppi')));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), spiralSHA);
    const makeRegistry = () => new PPIRegistry({ implementations: { spiral }, verified: [] });
    const options = {
      screenWidth: 1280,
      screenHeight: 720,
      width: 64,
      height: 32,
      ...scenario,
      name: 'spiral.ppi',
    };
    let runtime = new JSPluginRuntime({
        registry: makeRegistry(),
        random: new ParticleRandom(1, 2),
        warn: () => {},
      }),
      js = await runtime.create(bytes, options);
    const oracle = await sceneOracle(bytes, options),
      native = oracle.native,
      seen = new Set();
    const compare = (label) => {
      assert.deepEqual(js.records(), native.records(), label + ' public records');
      compareCurvePrivate(js, native, 696, label);
      assert.deepEqual([...js.calls], [...native.calls], label + ' host callbacks');
      assert.deepEqual(runtime.random.snapshot(), native.random.snapshot(), label + ' RNG');
      assert.equal(
        js.module.shared.active,
        native.process.load(native.module.base + 0x10d70),
        label + ' module activation counter',
      );
      for (const group of js.state.groups) seen.add(js.state.particles[group.head].phase);
    };
    try {
      compare('Init');
      for (const [n, frame] of scenario.frames.entries()) {
        native.update(frame);
        js.update(frame);
        compare(`Exec ${frame}`);
        if (n === Math.floor(scenario.frames.length / 2)) {
          const saved = runtime.snapshot();
          runtime.close();
          runtime = await JSPluginRuntime.fromSnapshot(saved, {
            registry: makeRegistry(),
            warn: () => {},
          });
          js = [...runtime.instances.values()][0];
          compare('restored');
        }
      }
      if (scenario.count >= 3) assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
      native.stop();
      js.stop();
      compare('Stop');
      native.start();
      js.start();
      compare('Restart');
      native.update(0);
      js.update(0);
      compare('Restart Exec');
      native.close();
      js.close();
      assert.equal(native.runtime.instances.size, 0);
      assert.equal(runtime.instances.size, 0);
      assert.deepEqual(js.state, {});
    } finally {
      oracle.close();
      runtime.close();
    }
  });
}
test(
  'spiral shares activation and RNG across instances, retains them through fresh restore, and unloads after the last owner',
  { skip: !fixtureRoot },
  async () => {
    const bytes = new Uint8Array(await readFile(join(fixtureRoot, spiralSHA + '.ppi')));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), spiralSHA);
    const registry = () => new PPIRegistry({ implementations: { spiral }, verified: [] });
    const options = {
      name: 'spiral.ppi',
      screenWidth: 1280,
      screenHeight: 720,
      width: 48,
      height: 48,
      count: 12,
      registers: [3, 640, 360, 50, 25, 90, 10, 80, 0],
    };
    let runtime = new JSPluginRuntime({
        registry: registry(),
        random: new ParticleRandom(1, 2),
        warn: () => {},
      }),
      a = await runtime.create(bytes, options),
      b = await runtime.create(bytes, { ...options, count: 6 });
    const oracle = await sceneOracle(bytes, options),
      na = oracle.native,
      nb = await na.runtime.create(bytes, { ...options, count: 6 });
    na.ownsRuntime = false;
    const compare = (js, native, label) => {
      assert.deepEqual(js.records(), native.records(), label + ' records');
      compareCurvePrivate(js, native, 696, label);
      assert.deepEqual([...js.calls], [...native.calls], label + ' callbacks');
      assert.deepEqual(runtime.random.snapshot(), native.random.snapshot(), label + ' shared RNG');
      assert.equal(
        js.module.shared.active,
        native.process.load(native.module.base + 0x10d70),
        label + ' shared active',
      );
    };
    try {
      compare(a, na, 'both initialized A');
      compare(b, nb, 'both initialized B');
      for (let frame = 0; frame < 30; frame++) {
        na.update(frame);
        a.update(frame);
        compare(a, na, 'A ' + frame);
        nb.update(frame);
        b.update(frame);
        compare(b, nb, 'B ' + frame);
        if (frame === 10) {
          const saved = runtime.snapshot();
          runtime.close();
          runtime = await JSPluginRuntime.fromSnapshot(saved, {
            registry: registry(),
            warn: () => {},
          });
          [a, b] = [...runtime.instances.values()];
          compare(a, na, 'fresh A');
          compare(b, nb, 'fresh B');
        }
      }
      na.close();
      a.close();
      assert.equal(runtime.modules.size, 1);
      assert.equal(na.runtime.modules.size, 1);
      nb.update(31);
      b.update(31);
      compare(b, nb, 'surviving owner');
      nb.close();
      b.close();
      assert.equal(runtime.modules.size, 0);
      assert.equal(na.runtime.modules.size, 0);
      const c = await runtime.create(bytes, options),
        nc = await na.runtime.create(bytes, options);
      compare(c, nc, 'fresh module Init');
      nc.update(0);
      c.update(0);
      compare(c, nc, 'fresh module Exec');
      nc.close();
      c.close();
      assert.equal(runtime.instances.size, 0);
      assert.equal(na.runtime.instances.size, 0);
    } finally {
      oracle.close();
      runtime.close();
    }
  },
);
