// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { s_arrow } from '../src/ppi/plugins/s-arrow.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 100-particle command and complete tail lifetime',
    options: { count: 100, registers: [100, 860, 940, -400, -1640, 60, 30] },
    frames: Array.from({ length: 170 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'independent groups, frozen config and live variable writes',
    options: { count: 24, width: 31, height: 67, registers: [6, -50, 80, 300, -50, 25, 10] },
    updates: [{ frame: 5, registers: [6, 900, 900, -500, -500, 100, 100] }],
    frames: Array.from({ length: 75 }, (_, n) => n),
  },
  {
    name: 'no complete group preserves bounded activation',
    options: { count: 3, registers: [4, 0, 0, 100, 100, 10, 5] },
    frames: [0, 1, 2, 5],
    phases: [0],
  },
])
  test(`s_arrow original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 's_arrow',
      definition: s_arrow,
      sha256: 'dc936c427712811478627ce24ca121faed48a5bd9259bd66a549f374f9f8b66f',
      scenario,
      moduleWords: [['active', 0x10d78]],
      owned: {
        pointerOffset: 92,
        stride: 700,
        spline: true,
        pointOffset: 16,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 12, 'phase'],
          ['f32', 656, 'path.duration'],
          ['f32', 660, 'path.total'],
          ['i32', 664, 'pathLimit'],
          ['i32', 668, 'path.count'],
          ['vector', 672, 'previous'],
          ['f32', 696, 'spin'],
        ],
      },
    }),
  );
