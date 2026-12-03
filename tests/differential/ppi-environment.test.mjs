// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSPluginRuntime } from '../../src/ppi/js-runtime.mjs';
import { ParticleRandom } from '../../src/ppi/random.mjs';
import { PPIRegistry } from '../../src/ppi/plugin-identity.mjs';
import { rain_line } from '../../src/ppi/plugins/rain.mjs';
import { rubble } from '../../src/ppi/plugins/rubble.mjs';
import { star } from '../../src/ppi/plugins/star.mjs';
import { paper } from '../../src/ppi/plugins/paper.mjs';
import { sakura } from '../../src/ppi/plugins/sakura.mjs';
import { fall_spark } from '../../src/ppi/plugins/fall-spark.mjs';
import { dust } from '../../src/ppi/plugins/dust.mjs';
import { matrix_rain, matrix_snow } from '../../src/ppi/plugins/matrix-precipitation.mjs';
import { nativeParticleFixture } from '../fixtures/ppi-native-fixture.mjs';
import {
  PPI_ENVIRONMENT_SCENARIOS,
  environmentPPIOptions,
} from '../fixtures/ppi-environment-scenarios.mjs';
import { environmentPrivateState } from '../../scripts/record-ppi-environment-oracle.mjs';
import {
  ppiDigest,
  ppiProbeAction,
  ppiProbeFingerprint,
  ppiProbeState,
  openPPIProbe,
} from '../../oracle/ppi-probe.mjs';

const golden = JSON.parse(
    await readFile(new URL('../fixtures/ppi-environment-golden.json', import.meta.url)),
  ),
  carrier = nativeParticleFixture(),
  definitions = {
    rain: rain_line,
    rubble,
    star,
    paper,
    sakura,
    fall_spark,
    dust,
    matrix_rain,
    matrix_snow,
  },
  root = process.env.CATSYSTEM2_PPI_ENVIRONMENT_FIXTURES;
const runtimeOptions = () => ({
  registry: new PPIRegistry({ implementations: definitions, verified: [] }),
  random: new ParticleRandom(...golden.seeds),
  warn: () => {},
});
assert.equal(golden.controlWord, 0x7f);
assert.equal(golden.cases.length, PPI_ENVIRONMENT_SCENARIOS.length);

for (const [index, scenario] of PPI_ENVIRONMENT_SCENARIOS.entries()) {
  const expected = golden.cases[index],
    readPrivate = environmentPrivateState[scenario.name];
  test(`${scenario.name}: ${scenario.label}, frozen complete-state fingerprints and cold resume`, async () => {
    let runtime = new JSPluginRuntime(runtimeOptions());
    let attachment = scenario.attachment;
    try {
      let instance = await runtime.create(carrier, environmentPPIOptions(scenario));
      const capture = (entry, n) =>
        assert.deepEqual(
          ppiProbeFingerprint(ppiProbeState(instance, entry, readPrivate)),
          expected.frames[n],
          `${entry} capture ${n}`,
        );
      assert.equal(scenario.label, expected.label);
      assert.equal(scenario.pluginSHA256, expected.pluginSHA256);
      capture('Init', 0);
      for (const [n, action] of scenario.actions.entries()) {
        if (action.attachment) attachment = action.attachment;
        capture(ppiProbeAction(instance, action), n + 1);
        if (n === 4) {
          const saved = runtime.snapshot();
          const fresh = await JSPluginRuntime.fromSnapshot(saved, {
            ...runtimeOptions(),
            instanceOptions: () => (attachment ? { attachment: () => attachment } : {}),
          });
          runtime.close();
          runtime = fresh;
          instance = [...runtime.instances.values()][0];
          assert.deepEqual(runtime.snapshot(), saved);
        }
      }
      instance.close();
      assert.equal(runtime.instances.size, 0);
      assert.equal(runtime.modules.size, 0);
    } finally {
      runtime.close();
    }
  });
  test(
    `${scenario.name}: ${scenario.label}, original complete records, owned state, RNG and host calls`,
    { skip: !root },
    async () => {
      const bytes = new Uint8Array(await readFile(resolve(root, scenario.pluginSHA256 + '.ppi')));
      assert.equal(ppiDigest(bytes), scenario.pluginSHA256);
      const oracle = await openPPIProbe(bytes, environmentPPIOptions(scenario), golden.seeds),
        runtime = new JSPluginRuntime(runtimeOptions());
      try {
        const instance = await runtime.create(bytes, environmentPPIOptions(scenario));
        const compare = (entry) =>
          assert.deepEqual(
            ppiProbeState(instance, entry, readPrivate),
            oracle.capture(entry, readPrivate),
          );
        compare('Init');
        for (const action of scenario.actions) {
          const entry = ppiProbeAction(instance, action);
          ppiProbeAction(oracle.instance, action);
          compare(entry);
        }
      } finally {
        runtime.close();
        oracle.close();
      }
    },
  );
}

for (const name of ['paper', 'fall_spark'])
  test(
    `${name} keeps its independent CRT stream shared through two owners, restore and final module release`,
    { skip: !root },
    async () => {
      const scenario = PPI_ENVIRONMENT_SCENARIOS.find(
          (row) => row.name === name && row.options.registers[0] === 2,
        ),
        bytes = new Uint8Array(await readFile(resolve(root, scenario.pluginSHA256 + '.ppi'))),
        options = { ...environmentPPIOptions(scenario), count: 4 },
        oracle = await openPPIProbe(bytes, options, golden.seeds);
      let runtime = new JSPluginRuntime(runtimeOptions());
      try {
        let a = await runtime.create(bytes, options),
          b = await runtime.create(bytes, options);
        const na = oracle.instance,
          nb = await na.runtime.create(bytes, options),
          compare = (js, native) => {
            oracle.assertPrecision();
            assert.deepEqual(
              ppiProbeState(js, 'observe', environmentPrivateState[name]),
              ppiProbeState(native, 'observe', environmentPrivateState[name]),
            );
          };
        assert.equal(a.module, b.module);
        compare(a, na);
        compare(b, nb);
        const saved = runtime.snapshot(),
          fresh = await JSPluginRuntime.fromSnapshot(saved, runtimeOptions());
        runtime.close();
        runtime = fresh;
        [a, b] = [...runtime.instances.values()];
        for (let frame = 0; frame <= 35; frame++) {
          a.update(frame);
          na.update(frame);
          compare(a, na);
          b.update(frame);
          nb.update(frame);
          compare(b, nb);
        }
        a.close();
        na.close();
        compare(b, nb);
        b.close();
        nb.close();
        assert.equal(runtime.modules.size, 0);
        assert.equal(na.runtime.modules.size, 0);
        const c = await runtime.create(bytes, options),
          nc = await na.runtime.create(bytes, options);
        compare(c, nc);
        assert.equal(
          c.module.shared.crtSeed,
          3357800067,
          'a fresh two-leader module consumes the first two CRT samples',
        );
      } finally {
        runtime.close();
        oracle.close();
      }
    },
  );
