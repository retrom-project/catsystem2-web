// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { createsquare } from '../src/ppi/plugins/createsquare.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';
const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real ten magic squares through both fades',
    options: { count: 10, registers: [120, 550, 300, -25, -55, 60, 90] },
    frames: Array.from({ length: 180 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'non-square texture, negative scale and skipped frames',
    options: { count: 5, width: 31, height: 67, registers: [-150, 290, -30, 47, 133, 5, 8] },
    frames: [0, 1, 2, 4, 8, 12, 20, 40, 80],
  },
  {
    name: 'settings remain frozen until a new initialization',
    options: { count: 4, registers: [100, 200, 50, -70, 50, 8, 16] },
    updates: [{ frame: 3, registers: [800, 600, 100, 75, 180, 4, 6] }],
    frames: Array.from({ length: 60 }, (_, n) => n),
  },
])
  test('createsquare original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'createsquare',
      definition: createsquare,
      sha256: '1e0d8267b8a7714bffd8b5f3242013d9e4530bd4d3d26de3b8fa4dbc632c7186',
      scenario,
      owned: {
        pointerOffset: 60,
        stride: 828,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['vector', 672, 'previous'],
          ['f32-array', 696, 'matrix'],
          ['vector', 760, 'position'],
          ['f32', 776, 'scale'],
          ['f32-array', 780, 'quad'],
        ],
      },
      moduleWords: [['active', 0x11dd0]],
      instanceFields: [['f32-array', 64, 'config']],
    }),
  );
