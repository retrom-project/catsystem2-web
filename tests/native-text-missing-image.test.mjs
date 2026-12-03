// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSTextRuntime } from '../src/native/text-core.mjs';

test('UTF-8 missing image selector skips raster writes and still completes its record', async () => {
  const mode = 'utf8';
  const glyphs = {
      measure: (_font, text) => ({
        width: text.length * 4,
        height: 8,
        ascent: 6,
        descent: 2,
        averageWidth: 4,
        maximumWidth: 8,
      }),
      glyph: () => ({
        width: 4,
        height: 6,
        originX: 0,
        originY: 6,
        advanceX: 4,
        advanceY: 0,
        alpha: new Uint8Array(24).fill(255),
      }),
    },
    runtime = new JSTextRuntime({ profile: 'nekopara-vol3-engine-2.6.1.76' }, { glyphs }),
    writer = await runtime.create(mode);
  try {
    const packet = await runtime.defaultPacket(mode),
      config = packet.slice(4, 4 + writer.bindings.configSize),
      view = new DataView(config.buffer);
    view.setUint32(0, 0, true);
    view.setUint32(4, 64, true);
    view.setUint32(8, 64, true);
    await writer.configure(config);
    await writer.resourceMessage(10, 65, 99);
    await writer.append('AB');
    await writer.parse();
    await writer.draw(0xffffffff);
    const records = writer.records(),
      rows = new DataView(records.buffer, records.byteOffset, records.byteLength),
      firstBounds = [64, 68, 72, 76].map((at) => rows.getInt32(at, true));
    assert.deepEqual(firstBounds, [0, 0, 0, 0]);
    assert.equal(rows.getInt32(60, true), 1, 'missing glyph still completes its reveal record');
    assert.equal(rows.getInt32(88 + 60, true), 1);
    const pixels = writer.frame();
    assert.ok(
      pixels.rgba.some((value, i) => i % 4 === 3 && value),
      'ordinary B remains rendered',
    );
    const beforeSecond = pixels.rgba.some(
      (value, i) => i % 4 === 3 && ((i - 3) / 4) % pixels.width < 12 && value,
    );
    assert.equal(beforeSecond, false, 'missing A leaves its region blank');
  } finally {
    await writer.close();
    runtime.close();
  }
});
