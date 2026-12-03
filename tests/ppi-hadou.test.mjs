// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { hadou } from '../src/ppi/plugins/hadou.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real twenty rings through fade, pause and recycle',
    options: { count: 20, registers: [5, 640, 360, 1, 800, 50, 50, 20, 120, 220] },
    frames: Array.from({ length: 850 }, (_, n) => n),
    phases: [0, 1, 2, 9],
  },
  {
    name: 'minimum scale, negative interval clamp and skipped frames',
    options: { count: 12, width: 31, height: 67, registers: [3, -5, 60, -50, 0, -3, 270, 2, 4, 3] },
    frames: [0, 1, 2, 4, 8, 15, 30, 60, 61, 62, 80, 90],
  },
  {
    name: 'frozen initialization and independent heads without followers',
    options: { count: 3, registers: [0, 100, 200, 20, 60, 2, 80, 5, 5, 5] },
    updates: [{ frame: 4, registers: [0, 800, 600, 50, 200, 3, 150, 10, 10, 10] }],
    frames: Array.from({ length: 90 }, (_, n) => n),
  },
])
  test('hadou original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'hadou',
      definition: hadou,
      sha256: '18a9829b45f3ab4fd3cf0196878fe89fde9bec282a2b7d7335d5e38267301f9a',
      scenario,
      owned: {
        pointerOffset: 104,
        stride: 684,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
        ],
      },
      instanceFields: [
        ['i32', 108, 'active'],
        ['i32', 116, 'callbacks'],
        ['f32-array', 124, 'offset'],
      ],
    }),
  );
