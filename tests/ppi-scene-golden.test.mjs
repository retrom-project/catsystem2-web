// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { modify } from '../src/ppi/plugins/modify.mjs';
import { hanabi } from '../src/ppi/plugins/hanabi.mjs';
import { rising3 } from '../src/ppi/plugins/rising3.mjs';
import { spiral } from '../src/ppi/plugins/spiral.mjs';
import { spark, spark_ex } from '../src/ppi/plugins/spark.mjs';
import { ice, ice2 } from '../src/ppi/plugins/ice.mjs';
import { bang2 } from '../src/ppi/plugins/bang2.mjs';
import { photon } from '../src/ppi/plugins/photon.mjs';
import { exprode } from '../src/ppi/plugins/exprode.mjs';
import { prism } from '../src/ppi/plugins/prism.mjs';
import { a_light } from '../src/ppi/plugins/a-light.mjs';
import { s_arrow } from '../src/ppi/plugins/s-arrow.mjs';
import { swordspark } from '../src/ppi/plugins/swordspark.mjs';
import { rolling } from '../src/ppi/plugins/rolling.mjs';
import { concent, concent_captured } from '../src/ppi/plugins/concent.mjs';
import { spark2 } from '../src/ppi/plugins/spark2.mjs';
import { a_spark } from '../src/ppi/plugins/a-spark.mjs';
import { createsquare } from '../src/ppi/plugins/createsquare.mjs';
import { hadou } from '../src/ppi/plugins/hadou.mjs';
import { a_wind } from '../src/ppi/plugins/a-wind.mjs';
import { rising4 } from '../src/ppi/plugins/rising4.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const golden = JSON.parse(
  await readFile(new URL('./fixtures/ppi-scene-golden.json', import.meta.url), 'utf8'),
);
const implementations = {
  modify,
  hanabi,
  rising3,
  spiral,
  spark,
  spark_ex,
  ice,
  ice2,
  bang2,
  photon,
  exprode,
  prism,
  a_light,
  s_arrow,
  swordspark,
  rolling,
  rising4,
  a_wind,
  hadou,
  createsquare,
  a_spark,
  spark2,
  concent,
  concent_captured,
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
for (const row of golden.rows) {
  test(`${row.name} keeps original active records and RNG without private DLLs`, async () => {
    const registry = () => new PPIRegistry({ implementations, verified: [] });
    let runtime = new JSPluginRuntime({
      registry: registry(),
      random: new ParticleRandom(1, 2),
      warn: () => {},
    });
    // This public authored PE is only identity data. No native execution occurs.
    let instance = await runtime.create(
      nativeParticleFixture({ version: row.originalVersion }),
      row.options,
    );
    assert.equal(instance.version, row.originalVersion);
    const compare = (expected) => {
      assert.equal(
        hash(instance.records()),
        expected.recordsSHA256,
        `frame ${expected.frame} complete public records`,
      );
      assert.equal(
        hash(JSON.stringify(runtime.random.snapshot())),
        expected.randomSHA256,
        `frame ${expected.frame} both complete RNG streams`,
      );
      assert.deepEqual(
        [...instance.calls],
        expected.calls,
        `frame ${expected.frame} host callbacks`,
      );
      if (expected.blendMode !== undefined)
        assert.equal(instance.blendMode, expected.blendMode, `frame ${expected.frame} blend mode`);
    };
    try {
      compare(row.captures.find((c) => c.frame === null));
      for (let frame = row.schedule.first; frame <= row.schedule.last; frame++) {
        instance.update(frame);
        const expected = row.captures.find((c) => c.frame === frame);
        if (expected) compare(expected);
        if (frame === Math.floor(row.schedule.last / 2)) {
          const saved = runtime.snapshot();
          runtime.close();
          runtime = await JSPluginRuntime.fromSnapshot(saved, {
            registry: registry(),
            warn: () => {},
          });
          instance = [...runtime.instances.values()][0];
          if (expected) compare(expected);
        }
      }
      instance.close();
      assert.equal(runtime.instances.size, 0);
      assert.equal(runtime.modules.size, 0);
      assert.deepEqual(instance.state, {});
    } finally {
      runtime.close();
    }
  });
}
