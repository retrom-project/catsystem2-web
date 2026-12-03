// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { swordspark } from '../src/ppi/plugins/swordspark.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 150-fragment call including all shaded stages',
    options: { count: 150, registers: [640, 360, 15, 18, 1, 1, 10, 80, 110] },
    frames: Array.from({ length: 120 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'quarter atlas, non-square fragments and additive blend',
    options: { count: 12, width: 31, height: 67, registers: [-30, 80, 40, 5, 0, 4, 1, 3, 5] },
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    phases: [0, 1, 2, 3],
  },
  {
    name: 'live stage boundaries retain private positions across skipped frames',
    options: { count: 9, registers: [100, 100, 25, 10, 1, 0, 3, 8, 20] },
    updates: [{ frame: 10, registers: [100, 100, 25, 10, 0.5, 0, 3, 8, 12] }],
    frames: [0, 1, 4, 5, 9, 10, 13, 20],
  },
])
  test(`swordspark original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'swordspark',
      definition: swordspark,
      sha256: '13f33daed17e24e42438e195b06282e492643511fce9eb433e3e61902713346b',
      scenario,
      owned: {
        pointerOffset: 60,
        stride: 180,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['vector', 12, 'velocity'],
          ['vector', 24, 'position'],
          ['vector', 36, 'angles'],
          ['f32', 48, 'size'],
          ['f32', 52, 'depth'],
          ['vector', 56, 'angular'],
          ['f32-array', 68, 'matrix'],
          ['f32-array', 132, 'quad'],
        ],
      },
    }),
  );
