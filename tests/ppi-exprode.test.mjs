// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { exprode } from '../src/ppi/plugins/exprode.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 50-particle animated cloud command',
    options: { count: 50, registers: [640, 300, 100, 50, 5, 20, 15] },
    frames: Array.from({ length: 50 }, (_, n) => n),
    phases: [0, 1, 2, 10],
  },
  {
    name: 'clamped short stages and a non-square atlas',
    options: { count: 7, width: 41, height: 73, registers: [-50, 80, 10, 27, -2, 0, 0.5] },
    frames: Array.from({ length: 12 }, (_, n) => n),
    phases: [0, 1, 2, 10],
  },
  {
    name: 'frozen Init settings and skipped callback timing',
    options: { count: 21, registers: [100, 100, 20, 50, 3, 8, 5] },
    updates: [{ frame: 6, registers: [100, 100, 20, 10, 50, 80, 100] }],
    frames: [0, 2, 3, 4, 6, 10, 13, 15, 20, 25, 30],
  },
])
  test(`exprode original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'exprode',
      definition: exprode,
      sha256: 'b91ed75154730c2807b8d8d42ec37f9a5674d7e34bbc0e7bd9fd83c756b3fb4b',
      scenario,
      owned: {
        pointerOffset: 92,
        stride: 20,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['f32', 12, 'size'],
          ['i32', 16, 'cell'],
        ],
      },
      moduleWords: [['active', 0xfe18]],
    }),
  );
