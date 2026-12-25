// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NativeTexturePages,
  negotiateNativeTextureLayout,
  textureDitherThreshold,
} from '../src/native/texture-layout.mjs';
import { rasterizeRetainedBitmap } from '../src/native/raster-kernel.mjs';

function makeLayout(dither = 1) {
  return negotiateNativeTextureLayout({
    size: [256, 256],
    grid: [2, 2],
    areas: [[0, 0, 2, 2]],
    bppY: [0, 0], // all pages bpp=16
    bpp: 32,
    dither,
  });
}

function patternBitmap(width, height, seed = 0) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = (x * 7 + y * 13 + seed) & 255;
      rgba[i + 1] = (x * 11 + y * 5 + seed * 3) & 255;
      rgba[i + 2] = (x * 3 + y * 17 + seed * 7) & 255;
      rgba[i + 3] = (x * 5 + y * 19 + seed) & 255;
    }
  }
  return {
    width,
    height,
    rgba,
    state: { width, height, rgba, bpp: 4, revision: 1 },
    pixels: async () => rgba,
    frame: async () => ({ width, height, rgba, revision: 1 }),
  };
}

test('16-bit dithered LUT and incremental single/multi-rect uploads match full-page scalar dither bit-for-bit', async () => {
  const width = 512,
    height = 512;
  const pagesFull = new NativeTexturePages(makeLayout(1), { trackDirty: true });
  const pagesInc = new NativeTexturePages(makeLayout(1), { trackDirty: true });

  const bmp1 = patternBitmap(width, height, 1);
  await pagesFull.upload(bmp1, [0, 0, width, height]);
  const pub1 = await pagesInc.upload(bmp1, [0, 0, width, height], {
    previous: null,
    footprint: [0, 0, width, height],
    changed: null,
  });
  assert.ok(pub1, 'expected #capturePublication to succeed for bpp=16 with dither=1');
  assert.equal(pub1.pages.length, 4);

  // Verify initial full upload against scalar reference formula.
  const page0 = pagesInc.frame(0).rgba;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const idx = (y * 256 + x) * 4,
        srcIdx = (y * width + x) * 4,
        t = textureDitherThreshold(x, y);
      for (let c = 0; c < 3; c++) {
        const v = bmp1.rgba[srcIdx + c];
        const expected = ((v >>> 4) + (v < 240 && (v & 15) >= t ? 1 : 0)) * 17;
        assert.equal(page0[idx + c], expected, `dither mismatch at (${x},${y}) ch=${c}`);
      }
      assert.equal(page0[idx + 3], (bmp1.rgba[srcIdx + 3] >>> 4) * 17);
    }
  }

  // Mutate two unaligned disjoint rects (non-multiple-of-4 x & y) in bmp2.
  const bmp2 = patternBitmap(width, height, 1);
  const rects = [
    [13, 19, 177, 83], // touches page 0 only
    [261, 275, 419, 349], // touches page 3 only
  ];
  for (const [x0, y0, x1, y1] of rects) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        bmp2.rgba[i] = (x * 29 + y * 31 + 99) & 255;
        bmp2.rgba[i + 1] = (x * 37 + y * 41 + 55) & 255;
        bmp2.rgba[i + 2] = (x * 43 + y * 47 + 17) & 255;
        bmp2.rgba[i + 3] = (x * 53 + y * 59 + 11) & 255;
      }
    }
  }

  const rev1Before = pagesInc.frame(1).revision;
  const rev2Before = pagesInc.frame(2).revision;
  await pagesFull.upload(bmp2, [0, 0, width, height]);
  const pub2 = await pagesInc.upload(bmp2, [0, 0, width, height], {
    previous: pub1,
    footprint: [0, 0, width, height],
    changed: rects,
  });
  assert.ok(pub2);
  // Untouched pages 1 and 2 must NOT bump revision (preventing GPU texImage2D).
  assert.equal(pagesInc.frame(1).revision, rev1Before);
  assert.equal(pagesInc.frame(2).revision, rev2Before);
  // All 4 pages must match the full re-upload bit-for-bit!
  for (let idx = 0; idx < 4; idx++) {
    assert.deepEqual(pagesInc.frame(idx).rgba, pagesFull.frame(idx).rgba, `page ${idx} mismatch`);
  }
});

test('rasterizeRetainedBitmap 24-bit packed fast path writes opaque alpha=255 bit-exactly', () => {
  const w = 16,
    h = 8;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < src.length; i += 4) {
    src[i] = (i * 3) & 255;
    src[i + 1] = (i * 5) & 255;
    src[i + 2] = (i * 7) & 255;
    src[i + 3] = 0; // source alpha ignored for bpp === 3
  }
  const out = new Uint8ClampedArray(w * h * 4);
  rasterizeRetainedBitmap(
    out,
    w,
    h,
    src,
    { width: w, height: h, bpp: 3, offsetX: 0, offsetY: 0, clip: [0, 0, w, h] },
    {
      visible: true,
      alpha: 200,
      mode: 0,
      position: [0, 0],
      base: [0, 0],
      clip: [0, 0, w, h],
    },
    [0, 0, w, h],
    { flipDestinationY: true },
  );
  // Flip both src (logicalRows bottom-up) and destination (flipDestinationY=true) -> rows match 1:1.
  for (let i = 0; i < out.length; i += 4) {
    assert.equal(out[i], src[i]);
    assert.equal(out[i + 1], src[i + 1]);
    assert.equal(out[i + 2], src[i + 2]);
    assert.equal(out[i + 3], 255);
  }
});
