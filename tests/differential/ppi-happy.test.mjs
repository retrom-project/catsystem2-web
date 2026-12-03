// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSPluginRuntime } from '../../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../../src/ppi/plugin-identity.mjs';
import { happy } from '../../src/ppi/plugins/happy.mjs';
import { captureHappy } from '../../scripts/record-ppi-happy-oracle.mjs';
import { HAPPY_SCENARIOS } from '../fixtures/ppi-happy-scenarios.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');
const golden = JSON.parse(
  await readFile(new URL('../fixtures/ppi-happy-golden.json', import.meta.url)),
);
const identityCarrier = Uint8Array.of(1, 2, 3);
const runtimeOptions = {
  registry: new PPIRegistry({ implementations: { happy } }),
  warn: () => {},
  now: () => 0,
};
function same(actual, expected, label) {
  if (actual.records !== expected.records) {
    const a = Buffer.from(actual.records, 'hex'),
      b = Buffer.from(expected.records, 'hex'),
      at = a.findIndex((value, index) => value !== b[index]);
    assert.fail(`${label}: particle ${Math.floor(at / 148)} field byte ${at % 148}`);
  }
  assert.deepEqual(actual, expected, label);
}
function withoutTypedAllocation(callback) {
  const originals = new Map();
  for (const name of ['Uint8Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array']) {
    originals.set(name, globalThis[name]);
    globalThis[name] = new Proxy(globalThis[name], {
      construct() {
        throw Error('Per-frame ' + name);
      },
    });
  }
  try {
    callback();
  } finally {
    for (const [name, value] of originals) globalThis[name] = value;
  }
}

test('happy reproduces original DLL records, private lifecycle and both RNG streams at every captured boundary', async (t) => {
  assert.equal(golden.controlWord, 0x7f);
  for (const [name, file] of [
    ['inputs', '../fixtures/ppi-happy-scenarios.mjs'],
    ['privateReader', '../../oracle/ppi-happy-state.mjs'],
    ['recorder', '../../scripts/record-ppi-happy-oracle.mjs'],
  ])
    assert.equal(golden[name + 'SHA256'], sha(await readFile(new URL(file, import.meta.url))));
  for (const [index, scenario] of HAPPY_SCENARIOS.entries())
    await t.test(scenario.name, async () => {
      let runtime = new JSPluginRuntime(runtimeOptions),
        instance;
      const expected = golden.cases[index];
      assert.equal(expected.name, scenario.name);
      try {
        instance = await runtime.create(identityCarrier, {
          ...scenario.options,
          attachment: () => ({ base: [48, 96, 0], pos: [500, 290, 20], disp: 1 }),
        });
        same(captureHappy(instance, 'Init'), expected.states[0], 'Init');
        let at = 1;
        let bytes = instance.records();
        for (const action of scenario.actions) {
          if (action.registers) instance.setRegisters(action.registers);
          if (action.stop) instance.stop();
          else if (action.start) instance.start();
          else withoutTypedAllocation(() => instance.update(action.frame));
          assert.equal(instance.records(), bytes, 'public record buffer survives callbacks');
          if (!action.capture) continue;
          const entry = action.stop ? 'Stop' : action.start ? 'Init' : 'Exec';
          same(captureHappy(instance, entry), expected.states[at++], entry + '/' + action.frame);
          if (at === 5) {
            const state = structuredClone(runtime.snapshot());
            runtime.close();
            runtime = await JSPluginRuntime.fromSnapshot(state, {
              ...runtimeOptions,
              instanceOptions: () => ({
                attachment: () => ({ base: [0, 0, 0], pos: [900, 30, 0], disp: 0 }),
              }),
            });
            instance = [...runtime.instances.values()][0];
            bytes = instance.records();
            // The DLL never reads attachments; changed host attachments after a
            // cold restore cannot alter its output or the random streams.
          }
        }
        instance.close();
        assert.equal(runtime.instances.size, 0);
        assert.equal(runtime.modules.size, 0);
      } finally {
        runtime.close();
      }
    });
});

test('frozen happy traces exercise visible particles, completed suppression and live unsigned-delta overflow', () => {
  const emission = golden.cases.find((row) => row.name === 'emission-and-respawn');
  assert.ok(
    emission.states.some((state) =>
      Buffer.from(state.records, 'hex').some((value, index) => index % 148 === 15 && value > 0),
    ),
  );
  assert.equal(emission.states.at(-1).privateState.active, 4);
  const stopped = golden.cases.find((row) => row.name === 'suppress-respawn').states.at(-1);
  assert.ok(stopped.privateState.particles.every((particle) => particle.mode === 4));
  assert.ok(
    Buffer.from(stopped.records, 'hex').every(
      (value, index) => (index % 148) % 24 !== 15 || index % 148 >= 96 || value === 0,
    ),
  );
  const overflow = golden.cases.find((row) => row.name === 'unsigned-delta-and-zero-durations');
  assert.ok(
    overflow.states.some(
      (state) => state.privateState.active === 1 && state.privateState.particles[0].age < 0,
    ),
  );
});
