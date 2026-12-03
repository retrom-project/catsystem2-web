// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { concent, concent_captured } from '../src/ppi/plugins/concent.mjs';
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

for (const scenario of [
  {
    name: 'real four hundred particles with frozen depth and scale',
    options: { count: 400, registers: [10, 50, 15, 800, 345, 1500, 900] },
    frames: Array.from({ length: 160 }, (_, n) => n),
  },
  {
    name: 'non-square cells, fractional settings and skipped frames',
    options: {
      count: 24,
      width: 31,
      height: 67,
      registers: [4, 7.5, 19.5, -120.25, 85.5, 350.5, 210.25],
    },
    frames: [0, 1, 3, 5, 8, 13, 14, 20, 40, 60, 61, 80, 100],
  },
  {
    name: 'live registers do not replace captured initial settings',
    options: { count: 20, registers: [5, 9, 25, 320, 180, 600, 350] },
    updates: [{ frame: 4, registers: [5, 13, 150, 100, 150, 350, 170] }],
    frames: Array.from({ length: 100 }, (_, n) => n),
  },
])
  test('captured concent original lifecycle: ' + scenario.name, { skip: !fixtureRoot }, () =>
    runPPIDifferential({
      fixtureRoot,
      name: 'concent',
      definition: concent_captured,
      sha256: '069aa47909418337c6457923a55fcf7d54e1bb8914c8a045cf1136bc97a58e74',
      scenario,
      owned: curveOwnedLayout(684, [['f32', 680, 'cutoff']]),
      moduleWords: [['active', 0x150ac]],
      instanceFields: [
        ['f32', 88, 'config.0'],
        ['f32', 92, 'config.1'],
        ['f32', 64, 'config.2'],
        ['f32', 68, 'config.3'],
        ['f32', 76, 'config.4'],
        ['f32', 80, 'config.5'],
      ],
    }),
  );
