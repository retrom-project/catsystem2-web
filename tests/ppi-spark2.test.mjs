// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { spark2 } from '../src/ppi/plugins/spark2.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';
const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real eight hundred particles through full recycle',
    options: {
      count: 800,
      registers: [1920, -900, 200, 100, 32, 120, 20, 30, 40, 300, 10, 1, -550, 60, 60, 0, 1, 5, 10],
    },
    frames: Array.from({ length: 150 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'real second sixteen hundred particle bank',
    options: {
      count: 1600,
      registers: [1440, -200, 0, 200, 36, 130, 20, 20, 50, 300, 10, 1, -650, 80, 60, 0, 1, 5, 10],
    },
    frames: Array.from({ length: 120 }, (_, n) => n),
  },
  {
    name: 'prewarm, all three angular velocities and captured settings',
    options: {
      count: 16,
      width: 31,
      height: 67,
      registers: [
        50, 60, 200, 100, 12, 40, 3, 5, 4, 20, 40, 2, 60, 20, 2, 1, 0, 5, 10, -3, 7, 2, 5,
      ],
    },
    updates: [
      {
        frame: 3,
        registers: [
          800, 600, 1000, 1000, 100, 100, 10, 10, 10, 100, 100, 0, 100, 5, 1, 0, 1, 100, 100, 100,
          100, 100, 100,
        ],
      },
    ],
    frames: Array.from({ length: 90 }, (_, n) => n),
  },
  {
    name: 'minimum scale, negative stage clamps and sparse callbacks',
    options: {
      count: 8,
      registers: [-50, -100, 200, 300, -1, 30, -3, 4, 5, 40, 80, 3, 50, -5, 2, 0, 1],
    },
    frames: [0, 1, 2, 3, 7, 15, 25, 40, 60, 80, 100],
  },
])
  test('spark2 original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'spark2',
      definition: spark2,
      sha256: '76f5294c4ad8e3c35c4954496cd9a695216381f341edefa20977fda5c4129120',
      scenario,
      owned: {
        ...curveOwnedLayout(704, [
          ['vector', 680, 'direction'],
          ['vector', 692, 'angular'],
        ]),
        pointerOffset: 140,
      },
      instanceFields: [
        ...Array.from({ length: 20 }, (_, n) => [
          [2, 3, 4, 8, 10, 11, 12, 13].includes(n) ? 'i32' : 'f32',
          60 + 4 * n,
          'config.' + n,
        ]),
        ...Array.from({ length: 2 }, (_, n) => [
          ...Array.from({ length: 3 }, (_, axis) => [
            'f32',
            144 + n * 32 + axis * 4,
            'line.positions.' + (n * 3 + axis),
          ]),
          ...Array.from({ length: 3 }, (_, axis) => [
            'f32',
            156 + n * 32 + axis * 4,
            'line.tangents.' + (n * 3 + axis),
          ]),
          ['f32', 172 + n * 32, 'line.lengths.' + n],
        ]).flat(),
        ['f32', 784, 'line.duration'],
        ['f32', 788, 'line.total'],
        ['i32', 796, 'line.count'],
        ['i32', 800, 'active'],
      ],
    }),
  );
