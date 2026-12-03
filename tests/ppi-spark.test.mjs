// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { spark, spark_ex } from '../src/ppi/plugins/spark.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
const owned = curveOwnedLayout(692, [['vector', 680, 'direction']]);
for (const original of [
  {
    name: 'spark',
    definition: spark,
    sha256: '4b7bd73d6135eb161f858e9c7e8261c64542aaab8321ba013bd0355ba8706c5a',
    options: { count: 300, registers: [130, 640, 880, 200, 2, 0] },
    frames: Array.from({ length: 161 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'spark_ex',
    definition: spark_ex,
    sha256: 'bfe589c4957394b262cf5f5fc0a7a6f371848817e61a2158a602cb2db520d1a7',
    options: { count: 600, registers: [500, 640, 720, 900, 4] },
    frames: [0, 1, 20, 100, 200, 300, 350, 351, 400, 450, 500, 501, 550, 600],
    phases: [0, 1, 2],
  },
])
  for (const scenario of [
    {
      name: 'real call parameters through all phases',
      options: original.options,
      frames: original.frames,
      phases: original.phases,
    },
    {
      name: 'independent small cell and short lifetime',
      options: { count: 12, width: 31, height: 81, registers: [10, -50, 120, 30, 75] },
      frames: Array.from({ length: 21 }, (_, n) => n),
      phases: [0, 1, 2],
    },
    {
      name: 'changed lifetime before fade',
      options: { count: 8, registers: [20, 100, 400, 30, 10] },
      updates: [{ frame: 5, registers: [10, 100, 400, 30, 10] }],
      frames: Array.from({ length: 25 }, (_, n) => n),
      phases: [0, 1, 2],
    },
  ]) {
    test(`${original.name} original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
      runPPIDifferential({
        fixtureRoot,
        ...original,
        scenario,
        owned,
        moduleWords: [['active', 0x10d70]],
      }),
    );
  }
