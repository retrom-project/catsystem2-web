// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { rolling } from '../src/ppi/plugins/rolling.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 200-particle shape with explicit dynamic position fixture',
    options: { count: 200, registers: [40, 840, 730, 925, 305, 30, 5, 80, 30, 20, 5] },
    frames: Array.from({ length: 150 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'frozen endpoints, small groups and independent scale',
    options: {
      count: 24,
      width: 31,
      height: 67,
      registers: [6, -50, 80, 300, -100, 25, 2, 5, 3, 60, -20],
    },
    updates: [{ frame: 5, registers: [6, 900, 900, -900, -900, 100, 10, 20, 30] }],
    frames: Array.from({ length: 25 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'no complete group is inert',
    options: { count: 3, registers: [4, 0, 0, 100, 100, 10, 1, 2, 3] },
    frames: [0, 1, 5, 10],
    phases: [0],
  },
])
  test(`rolling original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'rolling',
      definition: rolling,
      sha256: 'da3dc13eb05b4e7360549535663d474a54e759164819b58f5613fd3763d9048b',
      scenario,
      owned: {
        pointerOffset: 60,
        stride: 696,
        spline: true,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['f32', 652, 'path.duration'],
          ['f32', 656, 'path.total'],
          ['i32', 660, 'pathLimit'],
          ['i32', 664, 'path.count'],
          ['f32', 668, 'spin'],
          ['vector', 672, 'start'],
          ['vector', 684, 'end'],
        ],
      },
    }),
  );
