// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';
import { em_double_21 } from '../src/ppi/plugins/emote-symbols.mjs';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
const goldens = await Promise.all(
    [
      'ppi-comic-golden.json',
      'ppi-comic-v21-golden.json',
      'ppi-spell-golden.json',
      'ppi-numeric-golden.json',
      'ppi-geometry-golden.json',
    ].map(async (name) =>
      JSON.parse(await readFile(new URL('./fixtures/' + name, import.meta.url))),
    ),
  ),
  hash = (x) => createHash('sha256').update(x).digest('hex');
test('verified identities retain the original ordinal3 version independently of the JS host API', () => {
  for (const plugin of goldens.flatMap((golden) => golden.plugins)) {
    const entries = VERIFIED_PPI_VERSIONS.filter((entry) => entry.sha256 === plugin.originalSHA256);
    assert.ok(entries.length, plugin.name + ' original identity is registered');
    for (const entry of entries)
      assert.equal(entry.version, plugin.version, entry.name + ' original ordinal3');
  }
});
for (const plugin of goldens.flatMap((golden) => golden.plugins))
  for (const schedule of plugin.schedules)
    test(`PPI original CW0x${plugin.floatingPointControl.toString(16)} output ${plugin.name}/${schedule.name}`, async () => {
      const registry =
        plugin.variant === 'em-double-2.1'
          ? new PPIRegistry({ implementations: { [plugin.name]: em_double_21 } })
          : undefined;
      const runtime = new JSPluginRuntime({ registry, warn: () => {} });
      try {
        const p = await runtime.create(nativeParticleFixture(), {
          ...schedule.options,
          name: plugin.name + '.ppi',
          attachment: () => schedule.attachment,
        });
        const read = () => ({
          recordsSHA256: hash(p.records()),
          randomSHA256: hash(JSON.stringify(p.random.snapshot())),
          active: p.active,
          blendMode: p.blendMode,
          ...(plugin.captureZShifts && { zShifts: [...p.zShifts] }),
          ...(plugin.captureDrawStates && {
            renderStates: [...p.renderStates],
            samplerStates: [...p.samplerStates],
          }),
        });
        assert.deepEqual(read(), schedule.initial, 'Init output');
        for (const [index, frame] of schedule.frames.entries()) {
          if (index === schedule.editAt) {
            const data = p.records(),
              view = new DataView(data.buffer, data.byteOffset);
            for (let n = 0; n < p.count; n++) {
              view.setUint32(n * 148 + 12, 0x12345678, true);
              view.setFloat32(n * 148 + 120, 0.25, true);
              view.setFloat32(n * 148 + 16, 0.125, true);
            }
          }
          if (schedule.registerEdits?.[index]) p.setRegisters(schedule.registerEdits[index]);
          p.update(frame);
          assert.deepEqual(read(), schedule.expected[index], `Exec ${index}, frame${frame}`);
        }
      } finally {
        runtime.close();
      }
    });
