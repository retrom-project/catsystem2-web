// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { a_wind } from '../src/ppi/plugins/a-wind.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES,
  instanceFields = [
    ...[60, 64, 68, 72, 76, 80, 84, 88, 92, 96].map((at, n) => [
      [2, 3, 4, 8].includes(n) ? 'i32' : 'f32',
      at,
      'config.' + n,
    ]),
    ...Array.from({ length: 2 }, (_, n) => [
      ...Array.from({ length: 3 }, (_, axis) => [
        'f32',
        104 + n * 32 + axis * 4,
        'line.positions.' + (n * 3 + axis),
      ]),
      ...Array.from({ length: 3 }, (_, axis) => [
        'f32',
        116 + n * 32 + axis * 4,
        'line.tangents.' + (n * 3 + axis),
      ]),
      ['f32', 132 + n * 32, 'line.lengths.' + n],
    ]).flat(),
    ['f32', 744, 'line.duration'],
    ['f32', 748, 'line.total'],
    ['i32', 756, 'line.count'],
    ['i32', 760, 'active'],
  ];
for (const scenario of [
  {
    name: 'real 390-particle directed path and sixty-frame segments',
    options: {
      count: 390,
      registers: [30, 1130, -230, 1420, 230, 12, 300, 60, 80, 40, 500, 50, 50, 3, 30],
    },
    frames: Array.from({ length: 310 }, (_, n) => n),
    phases: [0, 1],
  },
  {
    name: 'negative vertical path, full reset and independent short groups',
    options: {
      count: 24,
      width: 31,
      height: 67,
      registers: [4, 100, 100, 200, 300, 25, 50, 3, 4, 5, 30, 20, 50, 1, 30],
    },
    frames: Array.from({ length: 170 }, (_, n) => n),
  },
  {
    name: 'symmetric direction and frozen initial line settings',
    options: { count: 24, registers: [6, -50, 80, 90, -100, 10, 20, 4, 5, 6, 20, 10, 40, 2, 50] },
    updates: [
      {
        frame: 5,
        registers: [6, 900, 900, 1000, 1000, 100, 100, 10, 10, 10, 100, 100, 100, 0, 100],
      },
    ],
    frames: Array.from({ length: 180 }, (_, n) => n),
  },
])
  test(`a_wind original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'a_wind',
      definition: a_wind,
      sha256: '2f1dd4383294b71ee4305e62da34717408564a0ffafb2072731b85dba7cc37ad',
      scenario,
      owned: {
        ...curveOwnedLayout(696, [
          ['vector', 680, 'direction'],
          ['i32', 692, 'emission'],
        ]),
        pointerOffset: 100,
      },
      instanceFields,
    }),
  );
