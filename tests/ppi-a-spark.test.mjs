// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { a_spark } from '../src/ppi/plugins/a-spark.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';
const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real four hundred prewarmed sparks through recycle',
    options: {
      count: 400,
      registers: [1, 300, 800, 1200, 800, 2, 350, 60, 80, 40, 500, 3, -50, 1, 30, 1],
    },
    frames: Array.from({ length: 250 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'symmetric directions, ignored first register and skipped frames',
    options: {
      count: 24,
      width: 31,
      height: 67,
      registers: [4, 100, 200, 500, 100, 15, 40, 3, 4, 5, 60, 30, 60, 2, 70, 0],
    },
    frames: [0, 1, 2, 4, 8, 12, 20, 30, 40, 60, 80, 100],
  },
  {
    name: 'positive paths and captured settings',
    options: {
      count: 20,
      registers: [5, -50, 60, 200, 400, 20, 30, 4, 5, 6, 20, 40, 80, 3, 50, 1],
    },
    updates: [
      {
        frame: 3,
        registers: [5, 800, 600, 1000, 1000, 100, 100, 10, 10, 10, 100, 100, 100, 0, 100, 0],
      },
    ],
    frames: Array.from({ length: 120 }, (_, n) => n),
  },
])
  test('a_spark original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'a_spark',
      definition: a_spark,
      sha256: '583e8604a5f271ffde32d68e871f2e667ef9a638e28c0bea2772ea528672a747',
      scenario,
      owned: { ...curveOwnedLayout(692, [['vector', 680, 'direction']]), pointerOffset: 104 },
      instanceFields: [
        ...Array.from({ length: 11 }, (_, n) => [
          [2, 3, 4, 8, 10].includes(n) ? 'i32' : 'f32',
          60 + 4 * n,
          'config.' + n,
        ]),
        ...Array.from({ length: 2 }, (_, n) => [
          ...Array.from({ length: 3 }, (_, axis) => [
            'f32',
            108 + n * 32 + axis * 4,
            'line.positions.' + (n * 3 + axis),
          ]),
          ...Array.from({ length: 3 }, (_, axis) => [
            'f32',
            120 + n * 32 + axis * 4,
            'line.tangents.' + (n * 3 + axis),
          ]),
          ['f32', 136 + n * 32, 'line.lengths.' + n],
        ]).flat(),
        ['f32', 748, 'line.duration'],
        ['f32', 752, 'line.total'],
        ['i32', 760, 'line.count'],
        ['i32', 764, 'active'],
      ],
    }),
  );
