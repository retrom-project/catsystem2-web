// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { bitmapBlur, bitmapExpand } from '../src/native/bitmap-pixels.mjs';
import { resampleBitmap } from '../src/native/image.mjs';
import { EmoteDocument } from '../src/emote/document.mjs';

function makeBitmap(
  width,
  height,
  bpp,
  fillFn,
  { canvasWidth = width + 8, canvasHeight = height + 8, offsetX = 4, offsetY = 4 } = {},
) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fillFn(x, y);
      const i = (y * width + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = a;
    }
  }
  const state = {
    width,
    height,
    bpp,
    canvasWidth,
    canvasHeight,
    offsetX,
    offsetY,
    baseX: 10,
    baseY: 12,
    clip: [0, 0, width, height],
    rgba,
    source: null,
    revision: 0,
  };
  return {
    state,
    pixels: async () => state.rgba,
    changed: async () => {
      state.revision++;
    },
  };
}

function referenceBlurPass(source, width, height, bpp, radius, vertical) {
  if (!radius) return source.slice();
  const output = new Uint8ClampedArray(source.length),
    reciprocal = Math.trunc((bpp === 4 ? 65536 : 256) / (radius + 1)),
    weights = Array.from({ length: radius * 2 + 1 }, (_, i) =>
      Math.trunc(((radius + 1 - Math.abs(i - radius)) * 256 + (radius >> 1)) / (radius + 1)),
    );
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const samples = [];
      for (let d = -radius; d <= radius; d++) {
        const sx = vertical ? x : Math.max(0, Math.min(width - 1, x + d)),
          sy = vertical ? Math.max(0, Math.min(height - 1, y + d)) : y;
        samples.push((sy * width + sx) * 4);
      }
      const means = [0, 0, 0];
      let nonzero = 0;
      for (const at of samples)
        if (source[at + 3]) {
          nonzero++;
          for (let c = 0; c < 3; c++) means[c] += source[at + c];
        }
      if (nonzero) for (let c = 0; c < 3; c++) means[c] = Math.trunc(means[c] / nonzero);
      if (bpp === 4 && !nonzero) continue;
      for (let c = 0; c < (bpp === 4 ? 4 : 3); c++) {
        let sum = 0;
        for (let i = 0; i < samples.length; i++) {
          const at = samples[i],
            a = source[at + 3];
          const v =
            bpp === 3 || c === 3 || a === 255
              ? source[at + c]
              : a
                ? (means[c] * (255 - a) + a * source[at + c]) >>> 8
                : means[c];
          sum = (sum + weights[i] * v) | 0;
        }
        const product = Math.imul(reciprocal, sum) >>> 0;
        const value = bpp === 4 ? (product >>> 24) + ((product >>> 23) & 1) : product >>> 16;
        if (bpp === 3 && !vertical) {
          if (c === 2) {
            const raw = y * width * 3 + x,
              pixel = Math.trunc(raw / 3),
              channel = 2 - (raw % 3);
            output[pixel * 4 + channel] = value;
          }
        } else output[(y * width + x) * 4 + c] = value;
      }
      if (bpp === 3) output[(y * width + x) * 4 + 3] = 255;
    }
  return output;
}

test('bitmapBlur and bitmapExpand match reference bit-for-bit across opaque 32-bit, alpha 32-bit, and 24-bit bitmaps', async () => {
  const cases = [
    {
      label: '32-bit opaque',
      bpp: 4,
      rx: 3,
      ry: 2,
      canvasWidth: 24,
      canvasHeight: 20,
      offsetX: 0,
      offsetY: 0,
      fill: (x, y) => [
        (x * 17 + y * 5) & 255,
        (x * 11 + y * 23) & 255,
        (x * 7 + y * 13) & 255,
        255,
      ],
    },
    {
      label: '32-bit alpha + transparent holes + expansion',
      bpp: 4,
      rx: 3,
      ry: 2,
      canvasWidth: 32,
      canvasHeight: 28,
      offsetX: 4,
      offsetY: 4,
      fill: (x, y) => {
        if ((x + y) % 5 === 0) return [12, 34, 56, 0];
        if ((x * y) % 3 === 0) return [(x * 19) & 255, (y * 29) & 255, 180, 127];
        return [(x * 31) & 255, (y * 13) & 255, (x * 7 + y) & 255, 255];
      },
    },
    {
      label: '24-bit horizontal & vertical',
      bpp: 3,
      rx: 2,
      ry: 3,
      canvasWidth: 32,
      canvasHeight: 28,
      offsetX: 4,
      offsetY: 4,
      fill: (x, y) => [(x * 13) & 255, (y * 21) & 255, (x * 5 + y * 9) & 255, 255],
    },
  ];
  for (const c of cases) {
    const actual = makeBitmap(24, 20, c.bpp, c.fill, c);
    const refBmp = makeBitmap(24, 20, c.bpp, c.fill, c);
    await bitmapExpand(refBmp, c.rx, c.bpp === 3 ? c.ry : c.rx, c.bpp === 3 ? c.rx : c.ry, c.ry);
    const expectedRgba = referenceBlurPass(
      referenceBlurPass(
        refBmp.state.rgba,
        refBmp.state.width,
        refBmp.state.height,
        c.bpp,
        c.rx,
        false,
      ),
      refBmp.state.width,
      refBmp.state.height,
      c.bpp,
      c.ry,
      true,
    );
    await bitmapBlur(actual, c.rx, c.ry);
    assert.deepEqual(actual.state.rgba, expectedRgba, `blur mismatch for ${c.label}`);
    assert.equal(actual.state.width, refBmp.state.width);
    assert.equal(actual.state.height, refBmp.state.height);
  }
});

test('resampleBitmap bilinear scalar fast path matches packed and unpacked sampling bit-for-bit', () => {
  const w = 12,
    h = 10,
    src = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < src.length; i += 4) {
    src[i] = (i * 7) & 255;
    src[i + 1] = (i * 13) & 255;
    src[i + 2] = (i * 19) & 255;
    src[i + 3] = i % 16 === 0 ? 0 : i % 8 === 0 ? 128 : 255;
  }
  const unpacked = resampleBitmap(src, w, h, 19, 15);
  const packedBuf = new Uint8ClampedArray(19 * 15 * 4);
  const packed = resampleBitmap(src, w, h, 19, 15, null, {
    pixels: packedBuf,
    width: 19,
    x: 0,
    y: 0,
    bpp: 2,
  });
  assert.equal(unpacked.length, 19 * 15 * 4);
  for (let i = 0; i < packed.length; i++) {
    assert.equal(packed[i], (unpacked[i] >>> 4) * 17);
  }
});

test('EmoteDocument decodeTexture vectorized fast path decodes RL and raw RGBA8/A8/L8/A8L8 bit-exactly', () => {
  // RL-compressed 3x2 RGBA8 (BGRA bytes -> RGBA) + unaligned byteOffset subarray!
  // Repeat 4x [B=10, G=20, R=30, A=255] -> marker = 128 | (4 - 3) = 129; literal 2x -> marker = 1.
  const rlPayload = Uint8Array.from([
    0xaa, // 1-byte offset prefix to test unaligned buffer views too
    129,
    10,
    20,
    30,
    255,
    1,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
  ]);
  const rawA8 = Uint8Array.from([0, 128, 255, 64]);
  const rawL8 = Uint8Array.from([10, 20, 30, 40]);
  const rawA8L8 = Uint8Array.from([11, 22, 33, 44, 55, 66, 77, 88]);
  const resources = [rlPayload.subarray(1), rawA8, rawL8, rawA8L8];
  const psb = {
    version: 3,
    root: {
      id: 'motion',
      spec: 'win',
      version: 3.03,
      object: {},
      source: {
        rgba: {
          texture: {
            type: 'RGBA8',
            compress: 'RL',
            width: 3,
            height: 2,
            truncated_width: 2,
            truncated_height: 2,
            pixel: { resource: 0 },
          },
        },
        a8: { texture: { type: 'A8', width: 2, height: 2, pixel: { resource: 1 } } },
        l8: { texture: { type: 'L8', width: 2, height: 2, pixel: { resource: 2 } } },
        a8l8: { texture: { type: 'A8L8', width: 2, height: 2, pixel: { resource: 3 } } },
      },
    },
    resource: (id) => resources[id],
  };
  const doc = new EmoteDocument(psb, { name: 'test.psb' });
  const tRGBA = doc.texture('rgba');
  assert.equal(tRGBA.width, 2);
  assert.equal(tRGBA.height, 2);
  // Row 0: (30,20,10,255), (30,20,10,255); Row 1 skips col 2 of row 0 (30,20,10,255), starts at pixel 3=(30,20,10,255), pixel 4=(3,2,1,4)
  assert.deepEqual(
    [...tRGBA.rgba],
    [30, 20, 10, 255, 30, 20, 10, 255, 30, 20, 10, 255, 3, 2, 1, 4],
  );
  assert.deepEqual(
    [...doc.texture('a8').rgba],
    [255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 255, 255, 255, 255, 64],
  );
  assert.deepEqual(
    [...doc.texture('l8').rgba],
    [10, 10, 10, 255, 20, 20, 20, 255, 30, 30, 30, 255, 40, 40, 40, 255],
  );
  assert.deepEqual(
    [...doc.texture('a8l8').rgba],
    [11, 11, 11, 22, 33, 33, 33, 44, 55, 55, 55, 66, 77, 77, 77, 88],
  );
});
