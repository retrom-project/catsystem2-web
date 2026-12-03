// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { a_light } from '../src/ppi/plugins/a-light.mjs';
import { runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';

const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real 200-particle light command through rise and recycle',
    options: { count: 200, registers: [330, 180, 1200] },
    frames: Array.from({ length: 260 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'frozen centre and scale across register writes',
    options: { count: 9, width: 33, height: 71, registers: [-50, 80, 25] },
    updates: [{ frame: 5, registers: [1000, 1000, 500] }],
    frames: [0, 1, 2, 5, 10, 30, 100, 121, 122, 153, 154, 160, 200],
  },
])
  test(`a_light original lifecycle: ${scenario.name}`, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'a_light',
      definition: a_light,
      sha256: 'aec7008652dc87f3e7d7c90bf4a40fbba8fd7e53d356a462de53a7ca57ed3654',
      scenario,
      owned: {
        pointerOffset: 72,
        stride: 696,
        fields: [
          ['i32', 0, 'tick'],
          ['i32', 4, 'mark'],
          ['i32', 8, 'phase'],
          ['vector', 668, 'previous'],
        ],
      },
    }),
  );
