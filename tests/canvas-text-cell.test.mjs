// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CanvasTextGlyphs,
  CJK_TEXT_FALLBACKS,
  FIXED_TEXT_FAMILY,
} from '../src/render/native-text.mjs';
import { JSTextRuntime } from '../src/native/text-core.mjs';
import { textConfig } from '../src/native/text-config.mjs';
import { rasterTextGlyph } from '../src/native/text-raster.mjs';

// Canvas fallback families can have different alphabetic/em-box metrics.
// These authored metrics reproduce a full-size CJK glyph and a Latin descender
// in the same logical font, without requiring a system font or a game fixture.
function canvasGlyphs(options = {}, primaryEm) {
  const metrics = {
      猫: { width: 26, left: -1, right: 26, ascent: 22, descent: 2, em: 22.875 },
      g: { width: 14, left: 0, right: 12, ascent: 14, descent: 5, em: 19.828125 },
    },
    context = {
      textBaseline: 'alphabetic',
      measureText(text) {
        const m = metrics[text] ?? {
            width: text.length * 13,
            left: 0,
            right: text.length * 13,
            ascent: 18,
            descent: 5,
            em: 19.828125,
          },
          offset = this.textBaseline === 'top' ? (primaryEm ?? m.em) : 0;
        return {
          width: m.width,
          actualBoundingBoxLeft: m.left,
          actualBoundingBoxRight: m.right,
          actualBoundingBoxAscent: m.ascent - offset,
          actualBoundingBoxDescent: m.descent + offset,
          fontBoundingBoxAscent: 27 - offset,
          fontBoundingBoxDescent: 7 + offset,
        };
      },
      clearRect() {},
      fillText() {},
      getImageData(_x, _y, width, height) {
        return { data: new Uint8ClampedArray(width * height * 4).fill(255) };
      },
    },
    canvas = { width: 1, height: 1, getContext: () => context };
  return new CanvasTextGlyphs({ ...options, canvas: () => canvas });
}

const alphaCount = (frame) =>
  frame.rgba.reduce((count, value, i) => count + Number(i % 4 === 3 && value !== 0), 0);
const faceCount = (frame) =>
  frame.rgba.reduce((count, value, i) => count + Number(i % 4 === 0 && value !== 0), 0);

test('Canvas fallback text preserves CJK bottoms and Latin descenders in native sized cells', async () => {
  const profile = 'sdk-4.01-engine-2.6.1.74',
    runtime = new JSTextRuntime({ profile }, { glyphs: canvasGlyphs(), narrowEncoding: 'gbk' });
  try {
    for (const bytes of [Uint8Array.of(0xc3, 0xa8), Uint8Array.of(0x67)]) {
      const frames = [],
        records = [];
      for (const height of [28, 64]) {
        const config = textConfig(profile, 'cp932'),
          view = new DataView(config.buffer),
          fontAt = 128 + 32,
          writer = await runtime.create('cp932');
        view.setInt32(4, 128, true);
        view.setInt32(8, height, true);
        for (let i = 6; i <= 10; i++) view.setInt32(i * 4, 26, true);
        view.setInt32(fontAt + 4, 1, true);
        view.setInt32(fontAt + 8, 1, true);
        await writer.configure(config);
        await writer.appendEncoded(bytes);
        await writer.draw(0xffffffff);
        frames.push(writer.frame());
        const row = writer.parser.rows[0],
          glyph = runtime.glyphs.glyph(writer.parser.font(row), writer.parser.character(row));
        assert.equal(
          faceCount(writer.frame()),
          glyph.alpha.length,
          'the glyph mask lost source rows',
        );
        records.push(writer.parser.rows.map((row) => [row[4], row[5], row[6], row[7]]));
        await writer.close();
      }
      assert.deepEqual(records[0], records[1], 'cell dimensions must not move or resize the text');
      assert.ok(alphaCount(frames[1]) > 0);
      assert.equal(
        alphaCount(frames[0]),
        alphaCount(frames[1]),
        'the short cell lost glyph pixels',
      );
    }
  } finally {
    await runtime.close();
  }
});

test('Canvas glyph measurement restores its alphabetic baseline and keeps original glyph bearings', () => {
  const source = canvasGlyphs(),
    font = { height: -26, weight: 400 },
    glyph = source.glyph(font, '猫');
  assert.equal(glyph.originY, 22);
  assert.equal(glyph.height, 24);
  assert.equal(glyph.emAscent, 22);
  assert.equal(source.ctx.textBaseline, 'alphabetic');
  assert.strictEqual(source.glyph(font, '猫'), glyph);
  assert.equal(source.glyph(font, 'g').emAscent, 19);
});

test('a failed Canvas baseline probe restores the context and does not cache a partial glyph', () => {
  const source = canvasGlyphs(),
    font = { height: -26, weight: 400 };
  source.prepare(font);
  const measure = source.ctx.measureText;
  source.ctx.measureText = function (text) {
    if (this.textBaseline === 'top') throw new Error('authored measurement failure');
    return measure.call(this, text);
  };
  assert.throws(() => source.glyph(font, '猫'), /authored measurement failure/);
  assert.equal(source.ctx.textBaseline, 'alphabetic');
  assert.equal(source.cache.size, 0);
  source.ctx.measureText = measure;
  assert.equal(source.glyph(font, '猫').emAscent, 22);
});

test('the packaged CJK fallback precedes generic families without displacing explicit faces', () => {
  const source = canvasGlyphs({
      family: () => undefined,
      fallbackFamilies: () => ['Authored CJK', 'sans-serif'],
    }),
    font = { height: -26, weight: 400 };
  source.prepare(font);
  assert.equal(source.ctx.font, '400 26px "Authored CJK", "CatSystem2 Noto Sans JP", sans-serif');
  source.family = () => 'serif';
  source.prepare(font);
  assert.equal(source.ctx.font, '400 26px serif, "Authored CJK", sans-serif');
  for (const encoding of ['gbk', 'big5']) {
    source.family = () => undefined;
    source.fallbackFamilies = () => CJK_TEXT_FALLBACKS[encoding];
    source.prepare(font);
    assert.ok(
      source.ctx.font.indexOf(FIXED_TEXT_FAMILY) < source.ctx.font.indexOf('Droid Sans Fallback'),
      'the coverage-only font must not supply the baseline for the complete CJK font',
    );
  }
});

test('a primary font em box cannot move a taller fallback glyph above the raster cell', () => {
  const source = canvasGlyphs({}, 19.828125),
    font = { height: -26, weight: 400 },
    glyph = source.glyph(font, '猫');
  assert.equal(glyph.emAscent, undefined);
  const row = new Int32Array(22);
  row[1] = 0x9999;
  row[2] = -1;
  row[6] = row[7] = 26;
  const shape = rasterTextGlyph(
    { glyphs: source, font: () => font, character: () => '猫', narrowEncoding: 'gbk' },
    row,
  );
  assert.equal(faceCount(shape), glyph.alpha.length);
});

test('custom GDI metrics and FreeType glyph placement retain their existing raster policy', () => {
  const calls = [],
    glyph = { width: 4, height: 6, originX: 0, originY: 6, alpha: new Uint8Array(24).fill(255) },
    row = new Int32Array(22);
  row[1] = 65;
  row[2] = -1;
  row[6] = row[7] = 8;
  const parser = {
    narrowEncoding: 'cp932',
    character: () => 'A',
    font: () => ({ height: -8, backend: 0, fixed: 0 }),
    glyphs: {
      glyph: () => glyph,
      measure: (_font, text) => {
        calls.push(text);
        return { ascent: 6 };
      },
    },
  };
  const ordinary = rasterTextGlyph(parser, row);
  assert.deepEqual(calls, ['Hg']);
  assert.equal(ordinary.rgba[3], 0);
  assert.ok(ordinary.rgba[(ordinary.width + 1) * 4 + 3]);
  parser.font = () => ({ height: -8, backend: 1, fixed: 0 });
  parser.glyphs.glyphNative = () => ({ ...glyph, emAscent: 1 });
  const ft = rasterTextGlyph(parser, row);
  assert.equal(ft.rgba[(ft.width + 1) * 4 + 3], 0);
  assert.ok(ft.rgba[(3 * ft.width + 1) * 4 + 3]);
});
