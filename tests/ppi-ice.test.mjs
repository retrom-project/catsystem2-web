// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { ice, ice2 } from '../src/ppi/plugins/ice.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES,
  owned = curveOwnedLayout(692, [['vector', 680, 'direction']]);
for (const original of [
  {
    name: 'ice',
    definition: ice,
    sha256: '3af77041d4c053d13c3b28cf342972ff06c187de721bfb13ec00c188cb532acf',
  },
  {
    name: 'ice2',
    definition: ice2,
    sha256: '8abc13c57199383dcb95b8eb7599c2d0b722881eceb9577ab4b4507cdd9024e8',
  },
])
  for (const scenario of [
    {
      name: 'short once with full flash and fade boundaries',
      options: { count: 12, registers: [1, 20, 30, 1, 0, -500, 200] },
      frames: Array.from({ length: 65 }, (_, n) => n),
      phases: original.name === 'ice' ? [0, 1, 2, 3, 4, 5] : [0, 1, 5],
    },
    {
      name: 'grouped restart paths and staggered activation',
      options: { count: 24, width: 33, height: 71, registers: [4, 10, 100, 0, 1, -200, 0] },
      frames: Array.from({ length: 90 }, (_, n) => n),
    },
    {
      name: 'real 400-particle command parameters with skipped callbacks',
      options: {
        count: 400,
        registers:
          original.name === 'ice' ? [2, 1000, 2, 1, 1, -500] : [2, 1000, 2, 1, 1, -500, 200],
      },
      frames: [0, 1, 2, 100, 500, 900, 901, 950, 1000, 1001, 1007, 1018, 1039, 1100],
    },
  ])
    test(`${original.name} original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
      runPPIDifferential({ fixtureRoot, ...original, scenario, owned }),
    );
