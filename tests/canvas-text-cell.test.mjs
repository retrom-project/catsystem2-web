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
  assert.equal(glyph.emAscent, 19);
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

test('mixed tall and short CJK glyphs on the same line share one uniform baseline', () => {
  // Reproduces real PingFang SC / Microsoft YaHei / bold Noto Sans JP metrics where
  // tall kanji (但/稍/微/眨/睛) exceed Math.trunc(emAscent) while shorter neighbors
  // (了/一/下) stay below it.
  const line = '但我还是稍微眨了一下眼睛',
    perChar = {
      但: { ascent: 21, descent: 2 },
      我: { ascent: 21, descent: 2 },
      还: { ascent: 20, descent: 3 },
      是: { ascent: 20, descent: 2 },
      稍: { ascent: 21, descent: 2 },
      微: { ascent: 21, descent: 2 },
      眨: { ascent: 21, descent: 2 },
      了: { ascent: 19, descent: 2 },
      一: { ascent: 11, descent: -8 },
      下: { ascent: 19, descent: 2 },
      眼: { ascent: 20, descent: 2 },
      睛: { ascent: 21, descent: 2 },
      Hg國鬱直然: { ascent: 21, descent: 3 },
    },
    context = {
      textBaseline: 'alphabetic',
      measureText(text) {
        const m = perChar[text] ?? { ascent: 18, descent: 4 },
          offset = this.textBaseline === 'top' ? 20.64 : 0;
        return {
          width: 24,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: 24,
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
    source = new CanvasTextGlyphs({
      canvas: () => ({ width: 1, height: 1, getContext: () => context }),
    }),
    font = { height: -24, weight: 700 },
    baselines = new Set(),
    bottomFaceRows = new Map();
  for (const ch of line) {
    const glyph = source.glyph(font, ch),
      row = new Int32Array(22);
    row[1] = ch.charCodeAt(0);
    row[2] = -1;
    row[6] = row[7] = 24;
    const shape = rasterTextGlyph(
      { glyphs: source, font: () => font, character: () => ch, narrowEncoding: 'gbk' },
      row,
    );
    assert.equal(faceCount(shape), glyph.alpha.length, `${ch} lost face pixels`);
    let firstFaceRow = -1,
      lastFaceRow = -1;
    for (let y = 0; y < shape.height; y++) {
      for (let x = 0; x < shape.width; x++) {
        if (shape.rgba[(y * shape.width + x) * 4] !== 0) {
          if (firstFaceRow === -1) firstFaceRow = y;
          lastFaceRow = y;
        }
      }
    }
    assert.ok(firstFaceRow >= 0, `${ch} rendered empty`);
    // Every glyph's alphabetic baseline sits at firstFaceRow + glyph.originY.
    baselines.add(firstFaceRow + glyph.originY);
    bottomFaceRows.set(ch, lastFaceRow);
  }
  assert.equal(baselines.size, 1, `expected uniform baseline, got ${[...baselines]}`);
  // Specifically verify 眨/眼/睛 and 了/下 align cleanly at the bottom (no 4px jump).
  assert.equal(bottomFaceRows.get('了'), bottomFaceRows.get('眨'));
  assert.equal(bottomFaceRows.get('下'), bottomFaceRows.get('眼'));
  assert.equal(bottomFaceRows.get('了'), bottomFaceRows.get('睛'));
});

test('Latin primary font with shorter em ascent still aligns CJK fallback glyphs uniformly', () => {
  const perChar = {
      但: { ascent: 22, descent: 3 },
      了: { ascent: 20, descent: 3 },
      一: { ascent: 12, descent: -9 },
      下: { ascent: 20, descent: 3 },
      睛: { ascent: 22, descent: 3 },
      Hg國鬱直然: { ascent: 22, descent: 6 },
    },
    context = {
      textBaseline: 'alphabetic',
      measureText(text) {
        const m = perChar[text] ?? { ascent: 18, descent: 5 },
          offset = this.textBaseline === 'top' ? 19.75 : 0;
        return {
          width: 26,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: 26,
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
    source = new CanvasTextGlyphs({
      canvas: () => ({ width: 1, height: 1, getContext: () => context }),
    }),
    font = { height: -26, weight: 400 },
    baselines = new Set();
  for (const ch of '但了一下睛') {
    const glyph = source.glyph(font, ch),
      row = new Int32Array(22);
    row[1] = ch.charCodeAt(0);
    row[2] = -1;
    row[6] = row[7] = 26;
    const shape = rasterTextGlyph(
      { glyphs: source, font: () => font, character: () => ch, narrowEncoding: 'gbk' },
      row,
    );
    assert.equal(faceCount(shape), glyph.alpha.length, `${ch} lost face pixels`);
    let firstFaceRow = -1;
    for (let y = 0; y < shape.height && firstFaceRow === -1; y++)
      for (let x = 0; x < shape.width; x++)
        if (shape.rgba[(y * shape.width + x) * 4] !== 0) {
          firstFaceRow = y;
          break;
        }
    baselines.add(firstFaceRow + glyph.originY);
  }
  assert.equal(baselines.size, 1, `expected uniform baseline, got ${[...baselines]}`);
});

test('padded glyph capture preserves pixels rendered above actualBoundingBoxAscent and keeps top outline intact', () => {
  // Simulates CoreText/DirectWrite CJK fonts (e.g. PingFang SC / Microsoft YaHei at 20px)
  // where fillText draws 2px above Math.ceil(actualBoundingBoxAscent) for tall kanji.
  const perChar = {
      我: { ascent: 16, descent: 2, topOverhang: 2 },
      直: { ascent: 16, descent: 2, topOverhang: 2 },
      了: { ascent: 15, descent: 2, topOverhang: 0 },
      一: { ascent: 9, descent: -6, topOverhang: 0 },
      下: { ascent: 15, descent: 2, topOverhang: 0 },
      Hg國鬱直然: { ascent: 16, descent: 3, topOverhang: 2 },
    },
    canvas = { width: 1, height: 1 },
    drawState = { text: '', x: 0, y: 0, rgba: new Uint8ClampedArray(4) },
    context = {
      textBaseline: 'alphabetic',
      font: '',
      measureText(text) {
        const m = perChar[text] ?? { ascent: 15, descent: 2, topOverhang: 0 },
          offset = this.textBaseline === 'top' ? 17.2 : 0;
        return {
          width: 20,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: 20,
          actualBoundingBoxAscent: m.ascent - offset,
          actualBoundingBoxDescent: m.descent + offset,
          fontBoundingBoxAscent: 23 - offset,
          fontBoundingBoxDescent: 6 + offset,
        };
      },
      clearRect() {
        drawState.rgba = new Uint8ClampedArray(canvas.width * canvas.height * 4);
      },
      fillText(text, x, y) {
        const m = perChar[text] ?? { ascent: 15, descent: 2, topOverhang: 0 };
        const y0 = Math.max(0, y - m.ascent - m.topOverhang),
          y1 = Math.min(canvas.height, y + m.descent),
          x0 = Math.max(0, x),
          x1 = Math.min(canvas.width, x + 20);
        for (let py = y0; py < y1; py++)
          for (let px = x0; px < x1; px++) {
            const at = (py * canvas.width + px) * 4;
            drawState.rgba[at] = 255;
            drawState.rgba[at + 1] = 255;
            drawState.rgba[at + 2] = 255;
            drawState.rgba[at + 3] = 255;
          }
      },
      getImageData(_x, _y, width, height) {
        assert.equal(width, canvas.width);
        assert.equal(height, canvas.height);
        return { data: drawState.rgba };
      },
    };
  canvas.getContext = () => context;
  const source = new CanvasTextGlyphs({ canvas: () => canvas }),
    font = { height: -20, weight: 400 },
    baselines = new Set();
  for (const ch of '我直了一下') {
    const glyph = source.glyph(font, ch),
      expected = perChar[ch];
    assert.equal(
      glyph.originY,
      expected.ascent + expected.topOverhang,
      `${ch} must preserve top overhang rows above actualBoundingBoxAscent`,
    );
    assert.equal(
      glyph.height,
      expected.ascent + expected.topOverhang + expected.descent,
      `${ch} bitmap height must include overhang rows`,
    );
    assert.equal(glyph.emAscent, 18, 'font baseline must reflect rasterized probe ascent');
    const row = new Int32Array(22);
    row[1] = ch.charCodeAt(0);
    row[2] = -1;
    row[3] = 0xff000000;
    row[6] = row[7] = 20;
    row[13] = 1;
    row[14] = 1;
    const shape = rasterTextGlyph(
      { glyphs: source, font: () => font, character: () => ch, narrowEncoding: 'gbk' },
      row,
    );
    assert.equal(faceCount(shape), glyph.alpha.length, `${ch} lost face rows`);
    let firstFaceRow = -1,
      firstOutlineRow = -1;
    for (let y = 0; y < shape.height; y++) {
      for (let x = 0; x < shape.width; x++) {
        const at = (y * shape.width + x) * 4;
        if (shape.rgba[at + 3] !== 0 && firstOutlineRow === -1) firstOutlineRow = y;
        if (shape.rgba[at] !== 0 && firstFaceRow === -1) firstFaceRow = y;
      }
    }
    assert.ok(
      firstFaceRow >= 1 && firstOutlineRow === firstFaceRow - 1,
      `${ch} must retain full 1px top around-outline above face (outline=${firstOutlineRow}, face=${firstFaceRow})`,
    );
    baselines.add(firstFaceRow + glyph.originY);
  }
  assert.equal(baselines.size, 1, `expected uniform baseline, got ${[...baselines]}`);
});

test('around-outlined glyph taller than emAscent keeps row 0 for its top outline without losing face rows', () => {
  const source = canvasGlyphs({}, 19.828125),
    font = { height: -26, weight: 400 },
    glyph = source.glyph(font, '猫'),
    row = new Int32Array(22);
  row[1] = 0x9999;
  row[2] = -1;
  row[3] = 0xff000000;
  row[6] = row[7] = 26;
  row[14] = 1;
  const shape = rasterTextGlyph(
    { glyphs: source, font: () => font, character: () => '猫', narrowEncoding: 'gbk' },
    row,
  );
  assert.equal(faceCount(shape), glyph.alpha.length);
  let row0Face = 0,
    row0Outline = 0;
  for (let x = 0; x < shape.width; x++) {
    const at = x * 4;
    if (shape.rgba[at] !== 0) row0Face++;
    if (shape.rgba[at + 3] !== 0) row0Outline++;
  }
  assert.equal(row0Face, 0, 'top row must be reserved for around outline, not face pixels');
  assert.ok(row0Outline > 0, 'top row must contain the around outline');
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
