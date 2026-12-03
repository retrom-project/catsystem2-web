// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { prism } from '../src/ppi/plugins/prism.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 200-particle long-lifetime command',
    options: { count: 200, registers: [1, 1600, 1, 0] },
    frames: [0, 1, 20, 100, 500, 1000, 1440, 1500, 1600, 1601, 1700, 2000],
  },
  {
    name: 'short 3D leaders, follower reuse and probabilistic restart',
    options: { count: 24, width: 31, height: 67, registers: [3, 20, 1, 1, 3] },
    frames: Array.from({ length: 80 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'inactive Init mode preserves original no-emission path',
    options: { count: 9, registers: [3, 10, 0, 1, 0] },
    frames: [0, 1, 5, 10, 20, 30],
    phases: [0],
  },
])
  test(`prism original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'prism',
      definition: prism,
      sha256: 'a52b9e01131618b990865f9b9ef9ca20b871435bfbe4b7aed774c4385748cf95',
      scenario,
      owned: {
        pointerOffset: 60,
        stride: 64,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['vector', 12, 'previous'],
          ['vector', 24, 'start'],
          ['vector', 36, 'end'],
          ['vector', 48, 'direction'],
          ['f32', 60, 'spin'],
        ],
      },
    }),
  );
