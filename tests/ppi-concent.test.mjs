// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { concent } from '../src/ppi/plugins/concent.mjs';
import { curveOwnedLayout, runPPIDifferential } from './fixtures/ppi-scene-differential.mjs';
const fixtureRoot = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
for (const scenario of [
  {
    name: 'real one hundred particles with twenty-frame inward paths',
    options: { count: 100, registers: [5, 20, 640, 360, 1280, 720] },
    frames: Array.from({ length: 160 }, (_, n) => n),
    phases: [0, 1, 2],
  },
  {
    name: 'single heads and skipped callbacks',
    options: { count: 6, width: 31, height: 67, registers: [0, 7, -100, 40, 350, 210] },
    frames: [0, 1, 4, 5, 12, 20, 40, 60, 61, 80, 100],
  },
  {
    name: 'live endpoint and duration updates before reset',
    options: { count: 24, registers: [4, 9, 320, 180, 600, 350] },
    updates: [{ frame: 7, registers: [4, 13, 100, 150, 350, 170] }],
    frames: Array.from({ length: 120 }, (_, n) => n),
  },
])
  test('concent original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'concent',
      definition: concent,
      sha256: '621941872d7aeb0575a7415af69cba43163f39148858a7c68ee1cf8b34e0837e',
      scenario,
      owned: curveOwnedLayout(684, [['f32', 680, 'cutoff']]),
      moduleWords: [['active', 0x10d0c]],
    }),
  );
