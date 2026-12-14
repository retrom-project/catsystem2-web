// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { NativeBitmap } from '../src/native/image.mjs';
import { packHGPixels } from '../src/formats/hg-codec.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

const word = (value) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24];
const ascii = (value) => [...new TextEncoder().encode(value)];

function authoredHG3WithBlend(frames) {
  const bodies = frames.map((frame) => {
    const {
      width,
      height,
      rgba,
      bpp = 32,
      id = 0,
      offsetX = 0,
      offsetY = 0,
      canvasWidth = width,
      canvasHeight = height,
      baseX = 0,
      baseY = 0,
      transparent = 0,
      blendType = 0,
    } = frame;
    const sections = [
      [
        'stdinfo',
        Uint8Array.from(
          [
            width,
            height,
            bpp,
            offsetX,
            offsetY,
            canvasWidth,
            canvasHeight,
            transparent,
            baseX,
            baseY,
          ].flatMap(word),
        ),
      ],
    ];
    if (blendType !== 0) sections.push(['cptype', Uint8Array.from(word(blendType))]);
    const pixelSize = bpp / 8,
      raw = new Uint8Array(width * height * pixelSize);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const s = (y * width + x) * 4,
          d = (y * width + x) * pixelSize;
        raw.set([rgba[s + 2], rgba[s + 1], rgba[s]], d);
        if (pixelSize === 4) raw[d + 3] = rgba[s + 3];
      }
    const { data, control } = packHGPixels(raw, width, height, pixelSize),
      packed = deflateSync(data),
      commands = deflateSync(control);
    sections.push([
      'img0000',
      Uint8Array.from([
        ...[0, height, packed.length, data.length, commands.length, control.length].flatMap(word),
        ...packed,
        ...commands,
      ]),
    ]);
    return Uint8Array.from([
      ...word(0),
      ...word(id),
      ...sections.flatMap(([name, bytes], index) => [
        ...ascii(name.padEnd(8, '\0')),
        ...word(index + 1 < sections.length ? bytes.length + 16 : 0),
        ...word(bytes.length),
        ...bytes,
      ]),
    ]);
  });
  for (let i = 0; i + 1 < bodies.length; i++)
    new DataView(bodies[i].buffer).setUint32(0, bodies[i].length, true);
  return Uint8Array.from([
    ...ascii('HG-3'),
    ...word(12),
    ...word(0x300),
    ...bodies.flatMap((body) => [...body]),
  ]);
}

function makeBitmap(pixels, width, height, { bpp = 4, blendType = 0 } = {}) {
  return new NativeBitmap(null, {
    width,
    height,
    bpp,
    canvasWidth: width,
    canvasHeight: height,
    offsetX: 0,
    offsetY: 0,
    baseX: 0,
    baseY: 0,
    clip: [0, 0, width, height],
    attributes: [],
    blendType,
    rgba: new Uint8ClampedArray(pixels),
    source: null,
  });
}

// Reference integer math verified against 2.6.1.70/74/76/80/90 x86 blitters.
function expectedMixedRGBA(src, dst, mode) {
  if (mode === 1) return Math.min(255, src + dst);
  if (mode === 2) return (dst * (src + 1)) >> 8;
  if (mode === 3) return src + dst - ((dst * (src + 1)) >> 8);
  if (mode === 4)
    return dst < 128
      ? Math.trunc((2 * src * dst) / 255)
      : 2 * (src + dst - Math.trunc((src * dst) / 255)) - 255;
  if (mode === 5) return dst === 255 ? 255 : Math.min(255, Math.trunc((255 * src) / (255 - dst)));
  throw new Error(`bad mode ${mode}`);
}

function expectedPixel32(dstPx, srcPx, mode, opacity = 255) {
  const alpha = (((srcPx[3] + 1) * (opacity & 65535)) >>> 8) & 255,
    dstA = dstPx[3];
  if (!alpha) return dstA === 0 ? [srcPx[0], srcPx[1], srcPx[2], 0] : [...dstPx];
  const overlap = (alpha * dstA) >> 8,
    srcOnly = (alpha * (256 - dstA)) >> 8,
    dstOnly = (dstA * (256 - alpha)) >> 8,
    total = (overlap + srcOnly + dstOnly) | 1,
    reciprocal = Math.floor(65536 / total);
  return [
    (Math.imul(
      reciprocal,
      expectedMixedRGBA(srcPx[0], dstPx[0], mode) * overlap +
        srcPx[0] * srcOnly +
        dstPx[0] * dstOnly,
    ) >>>
      16) &
      255,
    (Math.imul(
      reciprocal,
      expectedMixedRGBA(srcPx[1], dstPx[1], mode) * overlap +
        srcPx[1] * srcOnly +
        dstPx[1] * dstOnly,
    ) >>>
      16) &
      255,
    (Math.imul(
      reciprocal,
      expectedMixedRGBA(srcPx[2], dstPx[2], mode) * overlap +
        srcPx[2] * srcOnly +
        dstPx[2] * dstOnly,
    ) >>>
      16) &
      255,
    total,
  ];
}

function expectedPixel24(dstPx, srcPx, mode, opacity = 255) {
  const alpha = (((srcPx[3] + 1) * (opacity & 65535)) >>> 8) & 255;
  if (!alpha) return [...dstPx];
  const out = [...dstPx];
  for (let c = 0; c < 3; c++) {
    const s = srcPx[c],
      d = dstPx[c],
      product = (d * (s + 1)) >> 8,
      mixed =
        mode === 4
          ? s < 128
            ? product
            : 2 * (s + d - product) - 255
          : expectedMixedRGBA(s, d, mode);
    out[c] = ((mixed * alpha + d * (256 - alpha)) & 65535) >>> 8;
  }
  return out;
}

test('NativeBitmap.blit implements exact per-channel blendType 1..5 math for 32-bit destinations', async () => {
  const cases = [
    // [dstRGBA, srcRGBA, opacity]
    [[200, 127, 128, 255], [100, 200, 50, 255], 255],
    [[255, 0, 1, 255], [128, 255, 128, 255], 255],
    [[128, 100, 254, 180], [1, 100, 255, 120], 255],
    [[0, 0, 0, 0], [90, 140, 210, 128], 255],
    [[0, 0, 0, 0], [90, 140, 210, 0], 255],
    [[40, 60, 80, 96], [90, 140, 210, 0], 255],
    [[127, 128, 255, 200], [128, 127, 120, 200], 128],
    [[10, 20, 30, 0], [200, 210, 220, 255], 0],
    [[10, 20, 30, 150], [200, 210, 220, 255], 0],
  ];
  for (const mode of [1, 2, 3, 4, 5]) {
    for (const [dstPx, srcPx, alpha] of cases) {
      const dst = makeBitmap(dstPx, 1, 1, { bpp: 4 }),
        src = makeBitmap(srcPx, 1, 1, { bpp: 4, blendType: mode });
      assert.equal(await dst.blit(src, { alpha, blendType: mode }), true);
      assert.deepEqual(
        [...(await dst.pixels())],
        expectedPixel32(dstPx, srcPx, mode, alpha),
        `32-bit dst mode=${mode} dst=${dstPx} src=${srcPx} alpha=${alpha}`,
      );
    }
  }
});

test('NativeBitmap.blit implements exact per-channel blendType 1..5 math for 24-bit destinations', async () => {
  const cases = [
    // Includes mode 4 source-threshold edge (127 vs 128) and mode 5 dst=255 guard.
    [[200, 100, 255, 255], [127, 128, 120, 255], 255],
    [[127, 128, 0, 255], [128, 127, 255, 180], 255],
    [[64, 192, 100, 255], [220, 30, 100, 0], 255],
    [[200, 100, 255, 255], [127, 128, 120, 200], 128],
    [[64, 192, 100, 255], [220, 30, 100, 255], 0],
  ];
  for (const mode of [1, 2, 3, 4, 5]) {
    for (const [dstPx, srcPx, alpha] of cases) {
      const dst = makeBitmap(dstPx, 1, 1, { bpp: 3 }),
        src = makeBitmap(srcPx, 1, 1, { bpp: 4, blendType: mode });
      assert.equal(await dst.blit(src, { alpha, blendType: mode }), true);
      assert.deepEqual(
        [...(await dst.pixels())],
        expectedPixel24(dstPx, srcPx, mode, alpha),
        `24-bit dst mode=${mode} dst=${dstPx} src=${srcPx} alpha=${alpha}`,
      );
    }
  }
});

test('NativeBitmap.blit blendType guards BPP, skips transparent edge bleed, handles self-blit and rejects invalid modes', async () => {
  // No 1px transparent edge bleed outside [dx, dx + width) when blendType !== 0.
  // Also verifies native integer reciprocal rounding on dstA=0, srcA=255:
  // (c * 255 * floor(65536 / 255)) >>> 16 === (c * 65535) >>> 16.
  const dst = makeBitmap(new Array(3 * 4).fill(0), 3, 1, { bpp: 4 }),
    src = makeBitmap([120, 160, 200, 255], 1, 1, { bpp: 4 });
  assert.equal(await dst.blit(src, { dx: 1, blendType: 2 }), true);
  assert.deepEqual(
    [...(await dst.pixels())],
    [0, 0, 0, 0, ...expectedPixel32([0, 0, 0, 0], [120, 160, 200, 255], 2), 0, 0, 0, 0],
    'blendType must not write transparent RGB border pixels past the blit rect',
  );

  // Source bpp=3 or unsupported dest bpp=2 with non-zero blendType is a native no-op.
  const base = makeBitmap([11, 22, 33, 255], 1, 1, { bpp: 4 }),
    rgbSrc = makeBitmap([200, 210, 220, 255], 1, 1, { bpp: 3 });
  assert.equal(await base.blit(rgbSrc, { copy: true, blendType: 2 }), false);
  assert.deepEqual([...(await base.pixels())], [11, 22, 33, 255]);

  const bpp2 = makeBitmap([17, 34, 51, 255], 1, 1, { bpp: 2 });
  assert.equal(await bpp2.blit(src, { blendType: 1 }), false);
  assert.deepEqual([...(await bpp2.pixels())], [17, 34, 51, 255]);

  // Self-blit snapshots source before writing.
  const self = makeBitmap([100, 50, 20, 255, 80, 40, 10, 255], 2, 1, { bpp: 4 });
  assert.equal(await self.blit(self, { dx: 1, sx: 0, width: 1, height: 1, blendType: 1 }), true);
  assert.deepEqual(
    [...(await self.pixels())],
    [100, 50, 20, 255, ...expectedPixel32([80, 40, 10, 255], [100, 50, 20, 255], 1)],
  );

  // Invalid blendType fails loudly.
  for (const invalid of [6, -1, 1.5, NaN]) {
    await assert.rejects(base.blit(src, { blendType: invalid }), /Unsupported bitmap blend type/);
  }
});

test('non-legacy 2.6.1.74/76/90 selector compositing applies HG3 cptype 0..5 without flipping rows and matches legacy 2.6.1.67', async () => {
  const modernProfiles = [
    'sdk-4.01-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'amakano2-engine-2.6.1.90',
  ];
  for (const profile of modernProfiles) {
    assert.equal(
      Boolean(nativeABI(profile).graphics.bitmapCompositeUsesLegacyRows),
      false,
      `${profile} must exercise the non-legacy blit path`,
    );
  }
  assert.equal(
    Boolean(nativeABI('bokutomo-engine-2.6.1.67').graphics.bitmapCompositeUsesLegacyRows),
    true,
    '2.6.1.67 serves as legacy-row parity reference',
  );

  // Asymmetric 2x2 base and 2x2 overlay so any vertical flip immediately fails.
  const basePixels = Uint8Array.from([
      // logical row 0 (top): distinct left/right pixels
      60, 127, 200, 255, 100, 180, 240, 160,
      // logical row 1 (bottom): transparent + bright white dodge edge
      0, 0, 0, 0, 220, 128, 255, 255,
    ]),
    overlayPixels = Uint8Array.from([
      // logical row 0 (top):
      180, 90, 110, 200, 70, 210, 40, 180,
      // logical row 1 (bottom):
      240, 30, 60, 0, 120, 150, 90, 255,
    ]);

  const files = {
    'sp_1.hg3': authoredHG3WithBlend([
      {
        width: 2,
        height: 2,
        rgba: basePixels,
        bpp: 32,
        offsetX: 0,
        offsetY: 0,
        canvasWidth: 4,
        canvasHeight: 4,
        baseX: 1,
        baseY: 1,
      },
    ]),
  };
  for (const bt of [0, 1, 2, 3, 4, 5]) {
    files[`sp_0${bt + 1}.hg3`] = authoredHG3WithBlend([
      {
        width: 2,
        height: 2,
        rgba: overlayPixels,
        bpp: 32,
        blendType: bt,
        offsetX: 0,
        offsetY: 0,
        canvasWidth: 4,
        canvasHeight: 4,
        baseX: 1,
        baseY: 1,
      },
    ]);
  }

  const legacyWorld = await dataWorld('bokutomo-engine-2.6.1.67', files);
  try {
    const legacyResults = new Map();
    for (const bt of [0, 1, 2, 3, 4, 5]) {
      const handle = await legacyWorld.imageComposites.load(`sp,1,${bt + 1}.hg3`);
      assert.ok(handle > 0);
      legacyResults.set(bt, (await legacyWorld.graphics.images.get(handle).pixels()).slice());
      await legacyWorld.graphics.images.release(handle);
    }

    // Verify expected pixel values for blendType 1..5 directly (proving unflipped top vs bottom rows).
    for (const bt of [1, 2, 3, 4, 5]) {
      const expected = [];
      for (let i = 0; i < 4; i++) {
        expected.push(
          ...expectedPixel32(
            basePixels.subarray(i * 4, i * 4 + 4),
            overlayPixels.subarray(i * 4, i * 4 + 4),
            bt,
          ),
        );
      }
      assert.deepEqual([...legacyResults.get(bt)], expected, `legacy reference bt=${bt}`);
    }

    for (const profile of modernProfiles) {
      // Note: Nekopara Vol. 3 reads narrow basenames as UTF-16LE for multi-selector composites,
      // so test with a single-character basename ('a') where both encodings produce 'a_1.hg3'.
      const profileFiles = Object.fromEntries(
        Object.entries(files).map(([name, bytes]) => [name.replace(/^sp_/, 'a_'), bytes]),
      );
      const world = await dataWorld(profile, profileFiles);
      try {
        for (const bt of [0, 1, 2, 3, 4, 5]) {
          const handle = await world.imageComposites.load(`a,1,${bt + 1}.hg3`);
          assert.ok(handle > 0, `${profile} bt=${bt} must return valid handle`);
          const actual = await world.graphics.images.get(handle).pixels();
          assert.deepEqual(
            [...actual],
            [...legacyResults.get(bt)],
            `${profile} selector composite bt=${bt} must match exact unflipped blend output`,
          );
          await world.graphics.images.release(handle);
        }
      } finally {
        await world.close({ flushFiles: false });
      }
    }
  } finally {
    await legacyWorld.close({ flushFiles: false });
  }
});

test('2.6.1.74/90 multi-layer selector compositing handles 24-bit base + chained blendTypes and skips 24-bit non-zero cptype', async () => {
  const base24 = Uint8Array.from([
      80, 120, 160, 255, 200, 150, 100, 255, 40, 80, 120, 255, 160, 200, 240, 255,
    ]),
    mulLayer = Uint8Array.from([
      // Placed at offsetX=1, offsetY=0 (right half, physical bottom row 0..1)
      128, 255, 64, 255, 255, 128, 192, 128,
    ]),
    screenLayer = Uint8Array.from([
      // Placed at offsetX=0, offsetY=1 (top logical row 0)
      100, 50, 200, 255, 40, 160, 80, 180,
    ]),
    ignoredRgbBlend = Uint8Array.from([
      255, 0, 255, 255, 255, 0, 255, 255, 255, 0, 255, 255, 255, 0, 255, 255,
    ]);

  const files = {
    'c_1.hg3': authoredHG3WithBlend([{ width: 2, height: 2, bpp: 24, rgba: base24 }]),
    'c_02.hg3': authoredHG3WithBlend([
      { width: 1, height: 2, bpp: 32, blendType: 2, offsetX: 1, offsetY: 0, rgba: mulLayer },
    ]),
    'c_003.hg3': authoredHG3WithBlend([
      { width: 2, height: 1, bpp: 32, blendType: 3, offsetX: 0, offsetY: 1, rgba: screenLayer },
    ]),
    'c_0004.hg3': authoredHG3WithBlend([
      { width: 2, height: 2, bpp: 24, blendType: 2, rgba: ignoredRgbBlend },
    ]),
  };

  // Compute expected 2x2 result after base24 -> mulLayer (col 1) -> screenLayer (logical row 0).
  const expected = Array.from(base24);
  const apply32 = (x, y, srcPx, bt) => {
    const at = (y * 2 + x) * 4;
    const out = expectedPixel32(expected.slice(at, at + 4), srcPx, bt);
    expected.splice(at, 4, ...out);
  };
  apply32(1, 0, mulLayer.subarray(0, 4), 2);
  apply32(1, 1, mulLayer.subarray(4, 8), 2);
  apply32(0, 0, screenLayer.subarray(0, 4), 3);
  apply32(1, 0, screenLayer.subarray(4, 8), 3);

  for (const profile of ['sdk-4.01-engine-2.6.1.74', 'amakano2-engine-2.6.1.90']) {
    const world = await dataWorld(profile, files);
    try {
      const handle = await world.imageComposites.load('c,1,2,3.hg3');
      assert.ok(handle > 0);
      assert.deepEqual(
        [...(await world.graphics.images.get(handle).pixels())],
        expected,
        `${profile} multi-layer 24-bit base + Multiply + Screen`,
      );
      await world.graphics.images.release(handle);

      if (nativeABI(profile).graphics.preserveRGB24) {
        // On 2.6.1.74 (preserveRGB24: true), a 24-bit source with non-zero cptype is a no-op.
        const skipped = await world.imageComposites.load('c,1,2,3,4.hg3');
        assert.ok(skipped > 0);
        assert.deepEqual(
          [...(await world.graphics.images.get(skipped).pixels())],
          expected,
          `${profile} must skip 24-bit layer with non-zero blendType instead of copying over base`,
        );
        await world.graphics.images.release(skipped);
      }
    } finally {
      await world.close({ flushFiles: false });
    }
  }
});

test('formattedLoad applies non-zero HG3 blendType on both 24-bit (2.6.1.74) and 32-bit destinations', async () => {
  const basePixels = Uint8Array.from([200, 100, 255, 255, 60, 180, 120, 255]),
    overlayPixels = Uint8Array.from([127, 128, 120, 200, 90, 220, 100, 255]);
  const files = {
    'base24.hg3': authoredHG3WithBlend([{ width: 2, height: 1, bpp: 24, rgba: basePixels }]),
    'base32.hg3': authoredHG3WithBlend([{ width: 2, height: 1, bpp: 32, rgba: basePixels }]),
    'over4.hg3': authoredHG3WithBlend([
      { width: 2, height: 1, bpp: 32, blendType: 4, rgba: overlayPixels },
    ]),
  };

  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', files);
  try {
    const h24 = await world.graphics.images.formattedLoad('base24.hg3 over4.hg3');
    assert.ok(h24 > 0);
    const bmp24 = world.graphics.images.get(h24);
    assert.equal(bmp24.state.bpp, 3);
    assert.deepEqual(
      [...(await bmp24.pixels())],
      [
        ...expectedPixel24(basePixels.subarray(0, 4), overlayPixels.subarray(0, 4), 4),
        ...expectedPixel24(basePixels.subarray(4, 8), overlayPixels.subarray(4, 8), 4),
      ],
    );
    await world.graphics.images.release(h24);

    const h32 = await world.graphics.images.formattedLoad('base32.hg3 over4.hg3');
    assert.ok(h32 > 0);
    const bmp32 = world.graphics.images.get(h32);
    assert.equal(bmp32.state.bpp, 4);
    assert.deepEqual(
      [...(await bmp32.pixels())],
      [
        ...expectedPixel32(basePixels.subarray(0, 4), overlayPixels.subarray(0, 4), 4),
        ...expectedPixel32(basePixels.subarray(4, 8), overlayPixels.subarray(4, 8), 4),
      ],
    );
    await world.graphics.images.release(h32);
  } finally {
    await world.close({ flushFiles: false });
  }
});
