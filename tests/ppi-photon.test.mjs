// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { photon } from '../src/ppi/plugins/photon.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 75-particle command and repeated centre paths',
    options: { count: 75, registers: [1, 505, 355, 800, 600, 300, 30, 30, 5, 60, 1, 1, 1] },
    frames: Array.from({ length: 150 }, (_, n) => n),
  },
  {
    name: 'real 400-particle shape and group activation',
    options: { count: 400, registers: [1, 640, 360, 500, 500, 300, 50, 10, 5, 60, 1, 5] },
    frames: Array.from({ length: 90 }, (_, n) => n),
    phases: [0, 1, 2, 3],
  },
  {
    name: 'group followers stay untouched and live registers do not replace init settings',
    options: {
      count: 12,
      width: 43,
      height: 71,
      registers: [3, -30, 80, 100, 50, 20, 25, 2, 4, 5, 0, 0, 1],
    },
    updates: [{ frame: 3, registers: [3, 900, 900, 1, 1, 1, 200, 30, 40, 50] }],
    frames: [0, 1, 2, 3, 4, 6, 10, 12, 16, 20, 25, 30],
  },
])
  test(`photon original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'photon',
      definition: photon,
      sha256: '0c5f361cff47927384a8d1c8eb8f322dd60510963d9962e06afb74b1bdb38e14',
      scenario,
      owned: { ...curveOwnedLayout(684, [['f32', 680, 'spin']]), pointerOffset: 112 },
    }),
  );
