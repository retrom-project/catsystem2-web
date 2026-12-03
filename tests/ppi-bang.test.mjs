// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { bang2 } from '../src/ppi/plugins/bang2.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 400-particle radial ice command',
    options: { count: 400, registers: [420, 250, 7, 13, 9, 0, 10, 40, 80] },
    frames: Array.from({ length: 90 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'quarter atlas and additive blend',
    options: { count: 17, width: 31, height: 67, registers: [-30, 90, 27, 5, 0, 4, 1, 3, 5] },
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    phases: [0, 1, 2, 3],
  },
  {
    name: 'live boundaries retain callback-based movement across skipped frames',
    options: { count: 9, registers: [100, 150, 20, 4, 0.5, 2, 3, 8, 20] },
    updates: [{ frame: 10, registers: [100, 150, 20, 4, 1, 2, 3, 8, 12] }],
    frames: [0, 1, 4, 5, 9, 10, 13, 20],
    phases: [0, 1, 2, 3],
  },
])
  test(`bang2 original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'bang2',
      definition: bang2,
      sha256: '9bbce135f74477cc287127ad41031922be36c64dae7622941e0d47e76a4731b8',
      scenario,
      owned: {
        pointerOffset: 60,
        stride: 28,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['vector', 12, 'velocity'],
          ['f32', 24, 'spin'],
        ],
      },
    }),
  );
