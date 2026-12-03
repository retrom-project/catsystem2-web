// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Particles } from '../src/particles.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';

const root = process.env.CATSYSTEM2_PPI_SCENE_FIXTURES;
const geometry = JSON.parse(
  await readFile(new URL('./fixtures/ppi-geometry-golden.json', import.meta.url)),
);
const numeric = JSON.parse(
  await readFile(new URL('./fixtures/ppi-numeric-golden.json', import.meta.url)),
);
const scene = JSON.parse(
  await readFile(new URL('./fixtures/ppi-scene-golden.json', import.meta.url)),
);
const sceneSHA = new Set();
for (const [name, count, registers, exits = false, sha256] of [
  ...scene.rows
    .filter((row) => {
      const key = row.name + '/' + row.originalSHA256;
      if (sceneSHA.has(key)) return false;
      sceneSHA.add(key);
      return [
        'a_light',
        's_arrow',
        'swordspark',
        'rolling',
        'rising4',
        'a_wind',
        'hadou',
        'concent',
        'concent_captured',
        'createsquare',
        'a_spark',
        'spark2',
      ].includes(row.name);
    })
    .map((row) => [
      row.name === 'concent_captured' ? 'concent' : row.name,
      row.options.count,
      row.options.registers,
      false,
      row.originalSHA256,
    ]),
  ['concent_o', 100, [5, 20, 640, 360, 1280, 720]],
  ['modify', 200, [40, 70, 30]],
  ['hanabi', 600, [640, 360, 250, 5, 800, 0, 15]],
  ['rising3', 50, [480, 770, 0, 400, 1, 20, 480, -400, 0]],
  ['spiral', 300, [10, 640, 260, 250, 200, 5, 50, 80, 0]],
  ['paper', 75, [1, 1000, 10, 50, 1, 1, 1]],
  ['sakura', 400, [1, 10, 100, 600, 1]],
  ['fall_spark', 605, [5, 400, 25, 50, 5, 1, 1]],
  ['rain', 20, [10, 5, -8, 12, 60, 2, 0, 25, 640, 1800, 0]],
  ['rubble', 500, [1080, 230, 0, 280, 510, 1000, 10, 600, 50]],
  ['star', 630, [0, 620, 640, 100, 15, 10, 100, 5]],
  ['dust', 30, [640, 360, 30, 100]],
  ['matrix_rain', 500, [640, 360, 100, 20, 40, 10, 1000, 500, 0, 0, 0, 0, 0]],
  ['matrix_snow', 400, [640, 360, 10, 10, 4, 2, 2000, 2000, 0, 0, 0, 0, 0]],
  ['ice', 400, [2, 1000, 2, 1, 1, -500, 0]],
  ['ice2', 400, [2, 1000, 2, 1, 1, -500, 200]],
  ['bang2', 400, [1080, 230, 25, 40, 50, 0, 20, 100, 300]],
  ['photon', 75, [1, 505, 355, 800, 600, 300, 30, 30, 5, 60, 1, 1, 1]],
  ['a_photon', 75, [1, 505, 355, 800, 600, 300, 30, 30, 5, 60, 1, 1, 1]],
  ['exprode', 50, [640, 300, 100, 50, 5, 20, 15]],
  ['prism', 200, [1, 1600, 1, 0]],
  ['wc_energy', 80, [-40, 390, 640, 780, 90, 30, 600, 120, 1, 20, 30]],
  ...geometry.plugins.map((plugin) => [
    plugin.name,
    plugin.schedules[0].options.count,
    plugin.schedules[0].options.registers,
  ]),
  ...numeric.plugins.map((plugin) => [
    plugin.name,
    plugin.schedules[0].options.count,
    plugin.schedules[0].options.registers,
  ]),
  ['spark', 300, [130, 640, 880, 200, 2, 0]],
  ['spark_ex', 600, [500, 640, 720, 900, 4]],
  ['ring', 20, [5, 640, 360, 1, 500, 5, 1, 25]],
  ['wc_aoi', 20, [5, 640, 360, 1, 500, 5, 1, 25]],
  ['wc_dark', 30, [570, 220, 20, 40, 50, 1]],
  ['wc_thunder', 4, [1, 480, 360, 400, 1, 1, 60], true],
  ['wc_mirror', 40, [640, 360, 90, 30, 2, 1, 800, 200, 500, 120, 30, 10, 30, 1]],
  ['wc_prism', 40, [640, 360, 90, 30, 2, 1, 800, 200, 500, 120, 30, 10, 30, 1]],
  ['wc_roundy', 150, [640, 1010, 1200]],
  ['wc_roundz', 120, [640, 1600, 1600]],
  ['wc_slash', 100, [1200, 920, 1000, 640, 300, 0, -1000, 720, -1000, 110, 60, 0, 50, 130, 200, 1]],
  [
    'wc_steam',
    50,
    [30, 60, 60, 80, 100, 50, 200, 50, 40, 260, 180, 0, 570, 1050, 640, 50, 1, 0, 1, 0],
  ],
]) {
  test(
    `${name} original identity enters the ordinary CST host and resumes its drawing bank`,
    { skip: !root },
    async () => {
      const expected = VERIFIED_PPI_VERSIONS.find(
          (entry) => entry.name === name && (!sha256 || entry.sha256 === sha256),
        ),
        bytes = new Uint8Array(await readFile(join(root, expected.sha256 + '.ppi')));
      function make() {
        const particles = new Particles(
          { frame: 0, width: 1280, height: 720, emitters: {}, evaluate: Number },
          {
            game: {
              has: (path) => [`ptclpi/${name}.ppi`, 'image/quad.hg3'].includes(path),
              require: async (path) => {
                assert.equal(path, `ptclpi/${name}.ppi`);
                return bytes;
              },
            },
            images: {
              frame: async () => ({ width: 64, height: 32, rgba: new Uint8Array(64 * 32 * 4) }),
            },
          },
        );
        return particles;
      }
      const particles = make();
      let restored;
      try {
        await particles.command('particle3', [
          '0',
          name,
          'quad',
          String(count),
          '10000',
          '-1',
          ...registers.map(String),
        ]);
        const bank = particles.get(0);
        assert.equal(bank.instance.pluginIdentity.sha256, expected.sha256);
        assert.equal(bank.instance.pluginIdentity.version, expected.version);
        assert.equal(
          bank.instance.module.implementation,
          expected.variant
            ? PPI_IMPLEMENTATIONS[name].variants[expected.variant]
            : PPI_IMPLEMENTATIONS[name],
        );
        const initial = bank.instance.records().slice();
        let visible = false;
        for (let frame = 0; frame <= 90; frame++) {
          particles.update(frame);
          if (frame === 10) {
            restored = make();
            await restored.restore(particles.snapshot());
          }
          if (frame === 11) {
            restored.update(frame);
            assert.deepEqual(restored.get(0).instance.records(), bank.instance.records());
            restored.close();
            restored = null;
          }
          if (frame % 10 === 0 && particles.get(0)) {
            const batch = await particles.drawBatch(bank);
            assert.ok(batch.geometry.length > 0);
            visible ||= batch.geometry.some((quad) => quad.vertices.some((v) => v.color >>> 24));
          }
        }
        assert.ok(visible, 'the ordinary bank produces nontransparent projected vertices');
        assert.notDeepEqual(
          bank.instance.records(),
          initial,
          'frames change actual particle records',
        );
        if (exits)
          assert.equal(
            particles.get(0),
            null,
            'the native Exit request releases its ordinary bank',
          );
        if (particles.get(0)) await particles.command('particle3', ['0', 'stop']);
        assert.equal(particles.get(0), null);
        assert.equal(particles.runtime.instances.size, 0);
        assert.equal(particles.runtime.modules.size, 0);
      } finally {
        restored?.close();
        particles.close();
      }
    },
  );
}
