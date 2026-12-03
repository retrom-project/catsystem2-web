// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { rising4 } from '../src/ppi/plugins/rising4.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 50-particle command keeps original phase-zero emission',
    options: { count: 50, registers: [580, 500, 0, 40, 0, 0, 580, -40, 0] },
    frames: Array.from({ length: 120 }, (_, n) => n),
    phases: [0, 1],
  },
  {
    name: 'short non-square trails and unused wait parameter',
    options: { count: 9, width: 31, height: 67, registers: [-30, 80, 10, 25, 3, 8, 200, -500, 30] },
    updates: [{ frame: 5, registers: [-30, 80, 10, 25, 0, 0, 900, 900, 900] }],
    frames: [0, 1, 2, 5, 8, 10, 20, 30],
    phases: [0, 1],
  },
  {
    name: 'a lone leader has no automatic travel transition',
    options: { count: 1, registers: [580, 500, 0, 600, 0, 0, 580, -600, 0] },
    frames: [0, 1, 20, 100],
    phases: [0],
  },
])
  test(`rising4 original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'rising4',
      definition: rising4,
      sha256: 'c87ddc357d116570a6167e720c9b093713382db677aebc52820ef04e576bfc42',
      scenario,
      owned: curveOwnedLayout(688, [['f32', 680, 'spin']]),
    }),
  );
