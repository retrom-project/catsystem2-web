// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
const golden = JSON.parse(
    await readFile(new URL('./fixtures/ppi-comic-golden.json', import.meta.url)),
  ),
  hash = (x) => createHash('sha256').update(x).digest('hex');
for (const plugin of golden.plugins)
  for (const schedule of plugin.schedules)
    test(`comic PPI original CW0x${plugin.floatingPointControl.toString(16)} output ${plugin.name}/${schedule.name}`, async () => {
      const runtime = new JSPluginRuntime({ warn: () => {} });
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
        });
        assert.deepEqual(read(), schedule.initial, 'Init output');
        for (const [index, frame] of schedule.frames.entries()) {
          p.update(frame);
          assert.deepEqual(read(), schedule.expected[index], `Exec ${index}, frame${frame}`);
        }
      } finally {
        runtime.close();
      }
    });
