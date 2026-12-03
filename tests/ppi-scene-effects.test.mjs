// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { NativePPI } from '../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../oracle/ppi-backend.mjs';
import { PE32Process } from '../oracle/ppi-pe32.mjs';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { modify } from '../src/ppi/plugins/modify.mjs';
import { hanabi } from '../src/ppi/plugins/hanabi.mjs';

async function sceneOracle(bytes, options) {
  const owner = new PE32Process(await loadUnicorn());
  owner.cpu.reg_write_i32(owner.uc.X86_REG_FPCW, 0x7f);
  try {
    const native = await NativePPI.open(bytes, {
      ...options,
      unicornFactory: loadUnicorn,
      nativeThread: () => owner,
      random: new ParticleRandom(1, 2),
    });
    assert.equal(owner.cpu.reg_read_i32(owner.uc.X86_REG_FPCW) & 0xffff, 0x7f);
    return {
      native,
      close() {
        native.close();
        owner.close();
      },
    };
  } catch (error) {
    owner.close();
    throw error;
  }
}

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
const modifySHA = '46d6b6689e38e3ca42b45b20e5847d9911bde3fce6092bd3d4004a537fc992b2';
const registry = () => new PPIRegistry({ implementations: { modify }, verified: [] });
function privateState(instance) {
  const bytes = new Uint8Array(instance.count * 36),
    view = new DataView(bytes.buffer);
  instance.state.particles.forEach((node, n) => {
    const at = n * 36;
    for (const [offset, value] of [
      [0, node.tick],
      [4, node.mark],
      [24, node.phase],
      [28, node.life],
    ])
      view.setInt32(at + offset, value, true);
    for (const [offset, value] of [
      [12, node.angle],
      [16, node.radiusX],
      [20, node.radiusY],
    ])
      view.setFloat32(at + offset, value, true);
  });
  return bytes;
}

for (const scenario of [
  {
    name: 'authored five leaders and tails through every phase',
    count: 200,
    registers: [40, 70, 30],
    frames: Array.from({ length: 161 }, (_, n) => n),
  },
  {
    name: 'unsigned skipped frames retain one emission per callback',
    count: 200,
    registers: [40, 2, 5],
    frames: [0, 1, 2, 7, 13, 50, 100],
  },
  {
    name: 'leaders with no tail allocation and non-square cells',
    count: 5,
    registers: [0, 0, 1],
    frames: [0, 1, 2, 3, 4, 20],
    width: 32,
    height: 80,
  },
  {
    name: 'single-frame tail retirement',
    count: 10,
    registers: [2, 0, 1],
    frames: [0, 1, 2, 3, 4, 20],
  },
]) {
  test(`modify original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, async () => {
    const bytes = new Uint8Array(await readFile(join(fixtureRoot, modifySHA + '.ppi')));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), modifySHA);
    const options = {
      screenWidth: 1280,
      screenHeight: 720,
      width: 64,
      height: 32,
      ...scenario,
      name: 'modify.ppi',
    };
    let runtime = new JSPluginRuntime({
        registry: registry(),
        random: new ParticleRandom(1, 2),
        warn: () => {},
      }),
      js = await runtime.create(bytes, options);
    const oracle = await sceneOracle(bytes, options),
      native = oracle.native;
    const compare = (label) => {
      assert.deepEqual(js.records(), native.records(), label + ' public records');
      if (scenario.count)
        assert.deepEqual(
          privateState(js),
          native.process.read(native.process.load(native.instance + 84), scenario.count * 36),
          label + ' owned state',
        );
      assert.deepEqual([...js.calls], [...native.calls], label + ' host callbacks');
      assert.deepEqual(runtime.random.snapshot(), native.random.snapshot(), label + ' RNG');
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
            registry: registry(),
            warn: () => {},
          });
          js = [...runtime.instances.values()][0];
          compare('restored');
        }
      }
      native.stop();
      js.stop();
      compare('Stop');
      native.start();
      js.start();
      compare('restarted');
      native.update(0);
      js.update(0);
      compare('restarted Exec');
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

const hanabiSHA = 'ee60a041ca02bb6ef506305bf28f858a366e2a1acd5e3f80b72264869d962332';
function fireworksState(instance) {
  const bytes = new Uint8Array(instance.count * 40),
    view = new DataView(bytes.buffer);
  instance.state.particles.forEach((node, n) => {
    const at = n * 40;
    for (const [offset, value] of [
      [0, node.tick],
      [4, node.mark],
      [8, node.phase],
    ])
      view.setInt32(at + offset, value, true);
    for (const [offset, value] of [
      [12, node.velocity[0]],
      [16, node.velocity[1]],
      [20, node.velocity[2]],
      [24, node.spin],
      [28, node.scale],
      [32, node.duration],
    ])
      view.setFloat32(at + offset, value, true);
    view.setUint32(at + 36, node.tint, true);
  });
  return bytes;
}
for (const scenario of [
  {
    name: 'actual full texture burst through fade and release',
    count: 400,
    registers: [640, 360, 250, 5, 800, 0, 15],
    frames: Array.from({ length: 1051 }, (_, n) => n),
  },
  {
    name: 'actual four-cell burst through colour and opacity phases',
    count: 600,
    registers: [640, 360, 180, 7, 800, 4, 15],
    frames: [
      0,
      1,
      15,
      40,
      80,
      130,
      180,
      250,
      350,
      500,
      650,
      800,
      900,
      950,
      1000,
      1050,
      1100,
      1200,
      1300,
      1400,
      ...Array.from({ length: 301 }, (_, n) => 1401 + n),
    ],
  },
  {
    name: 'short phases and zero speed',
    count: 9,
    registers: [10, -20, 100, 0, 20, 4, 3],
    frames: Array.from({ length: 121 }, (_, n) => n),
    width: 30,
    height: 82,
  },
]) {
  test(`hanabi original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, async () => {
    const bytes = new Uint8Array(await readFile(join(fixtureRoot, hanabiSHA + '.ppi')));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hanabiSHA);
    const makeRegistry = () => new PPIRegistry({ implementations: { hanabi }, verified: [] });
    const options = {
      screenWidth: 1280,
      screenHeight: 720,
      width: 64,
      height: 32,
      ...scenario,
      name: 'hanabi.ppi',
    };
    let runtime = new JSPluginRuntime({
        registry: makeRegistry(),
        random: new ParticleRandom(1, 2),
        warn: () => {},
      }),
      js = await runtime.create(bytes, options);
    const oracle = await sceneOracle(bytes, options),
      native = oracle.native;
    const seen = new Set();
    const compare = (label) => {
      assert.deepEqual(js.records(), native.records(), label + ' public records');
      assert.deepEqual(
        fireworksState(js),
        native.process.read(native.process.load(native.instance + 60), scenario.count * 40),
        label + ' owned state',
      );
      assert.deepEqual([...js.calls], [...native.calls], label + ' host callbacks');
      assert.deepEqual(runtime.random.snapshot(), native.random.snapshot(), label + ' RNG');
      for (const node of js.state.particles) seen.add(node.phase);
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
      assert.deepEqual(
        [...seen].sort((a, b) => a - b),
        [0, 1, 2, 3, 4, 5, 99],
      );
      native.stop();
      js.stop();
      compare('Stop');
      native.start();
      js.start();
      compare('restarted');
      native.update(0);
      js.update(0);
      compare('restarted Exec');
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
