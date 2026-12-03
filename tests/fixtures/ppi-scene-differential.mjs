// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JSPluginRuntime } from '../../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../../src/ppi/plugin-identity.mjs';
import { ParticleRandom } from '../../src/ppi/random.mjs';
import { sceneOracle } from './ppi-scene-original.mjs';

const valueAt = (object, key) => key.split('.').reduce((value, part) => value[part], object);
function writeField(data, at, type, value) {
  if (type === 'vector' || type === 'f32-array')
    for (let k = 0; k < (type === 'vector' ? 3 : value.length); k++)
      data.setFloat32(at + k * 4, value[k], true);
  else if (type === 'f32') data.setFloat32(at, value, true);
  else if (type === 'i32') data.setInt32(at, value, true);
  else throw new Error('Unknown owned particle field ' + type);
}
export function curveOwnedLayout(stride, extraFields = []) {
  return {
    pointerOffset: 60,
    stride,
    spline: true,
    fields: [
      ['i32', 0, 'tick'],
      ['i32', 4, 'mark'],
      ['i32', 8, 'phase'],
      ['f32', 652, 'path.duration'],
      ['f32', 656, 'path.total'],
      ['i32', 660, 'pathLimit'],
      ['i32', 664, 'path.count'],
      ['vector', 668, 'previous'],
      ...extraFields,
    ],
  };
}
export function compareOwnedState(instance, native, layout, label) {
  const actual = new Uint8Array(instance.count * layout.stride),
    data = new DataView(actual.buffer),
    pointOffset = layout.pointOffset ?? 12;
  for (const [n, node] of instance.state.particles.entries()) {
    const base = n * layout.stride;
    for (const [type, at, key] of layout.fields) {
      writeField(data, base + at, type, valueAt(node, key));
    }
    if (layout.spline)
      for (let k = 0; k < 20; k++) {
        for (let axis = 0; axis < 3; axis++) {
          data.setFloat32(
            base + pointOffset + k * 32 + axis * 4,
            node.path.positions[k * 3 + axis],
            true,
          );
          data.setFloat32(
            base + pointOffset + 12 + k * 32 + axis * 4,
            node.path.tangents[k * 3 + axis],
            true,
          );
        }
        data.setFloat32(base + pointOffset + 28 + k * 32, node.path.lengths[k], true);
      }
  }
  const expected = Uint8Array.from(
    native.process.read(native.process.load(native.instance + layout.pointerOffset), actual.length),
  );
  if (layout.spline) {
    // Original spline point +24 contains an uninitialised stack word. Complete
    // reader review shows no consumer: position/tangent/distance are the fields.
    const raw = new DataView(expected.buffer);
    for (let n = 0; n < instance.count; n++)
      for (let k = 0; k < 20; k++)
        raw.setUint32(n * layout.stride + pointOffset + 24 + k * 32, 0, true);
  }
  assert.deepEqual(actual, expected, label + ' owned state');
}

export async function runPPIDifferential({
  fixtureRoot,
  name,
  sha256,
  definition,
  scenario,
  owned,
  moduleWords = [],
  instanceFields = [],
}) {
  const bytes = new Uint8Array(await readFile(join(fixtureRoot, sha256 + '.ppi')));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
  const registry = () => new PPIRegistry({ implementations: { [name]: definition }, verified: [] });
  const options = {
    screenWidth: 1280,
    screenHeight: 720,
    width: 64,
    height: 32,
    ...scenario.options,
    name: name + '.ppi',
  };
  let runtime = new JSPluginRuntime({
      registry: registry(),
      random: new ParticleRandom(1, 2),
      warn: () => {},
    }),
    instance = await runtime.create(bytes, options);
  const oracle = await sceneOracle(bytes, options),
    native = oracle.native,
    phases = new Set();
  assert.equal(instance.version, native.version, 'original ordinal3 identity version');
  const compare = (label) => {
    assert.deepEqual(instance.records(), native.records(), label + ' complete public records');
    assert.equal(instance.blendMode, native.blendMode, label + ' blend mode');
    if (owned) compareOwnedState(instance, native, owned, label);
    assert.deepEqual([...instance.calls], [...native.calls], label + ' callbacks');
    assert.deepEqual(
      runtime.random.snapshot(),
      native.random.snapshot(),
      label + ' complete RNG streams',
    );
    for (const [key, rva] of moduleWords)
      assert.equal(
        instance.module.shared[key],
        native.process.load(native.module.base + rva),
        label + ' shared ' + key,
      );
    for (const [type, at, key] of instanceFields) {
      const value = valueAt(instance.state, key),
        bytes = new Uint8Array(
          4 * (type === 'vector' ? 3 : type === 'f32-array' ? value.length : 1),
        );
      writeField(new DataView(bytes.buffer), 0, type, value);
      assert.deepEqual(
        bytes,
        Uint8Array.from(native.process.read(native.instance + at, bytes.length)),
        label + ' instance ' + key,
      );
    }
    for (const particle of instance.state.particles ?? []) phases.add(particle.phase);
  };
  try {
    compare('Init');
    for (const [n, frame] of scenario.frames.entries()) {
      const update = scenario.updates?.find((value) => value.frame === frame);
      if (update) {
        instance.setRegisters(update.registers);
        native.setRegisters(update.registers);
      }
      native.update(frame);
      instance.update(frame);
      compare('Exec ' + frame);
      if (n === Math.floor(scenario.frames.length / 2)) {
        const saved = runtime.snapshot();
        runtime.close();
        runtime = await JSPluginRuntime.fromSnapshot(saved, {
          registry: registry(),
          warn: () => {},
        });
        instance = [...runtime.instances.values()][0];
        compare('fresh restore');
      }
    }
    if (scenario.phases)
      assert.deepEqual(
        [...phases].sort((a, b) => a - b),
        scenario.phases,
      );
    native.stop();
    instance.stop();
    compare('Stop');
    native.start();
    instance.start();
    compare('Restart');
    native.update(0);
    instance.update(0);
    compare('Restart Exec');
    native.close();
    instance.close();
    assert.equal(native.runtime.instances.size, 0);
    assert.equal(runtime.instances.size, 0);
    assert.equal(runtime.modules.size, 0);
    assert.deepEqual(instance.state, {});
  } finally {
    oracle.close();
    runtime.close();
  }
}
