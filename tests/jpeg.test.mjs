// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { decodeNativeJPEG } from '../src/formats/jpeg.mjs';
import { HG3, openImage } from '../src/formats/hg3.mjs';
import { ascii, u32 } from './helpers.mjs';
const fixture = JSON.parse(
  await readFile(new URL('./fixtures/native-jpeg-cases.json', import.meta.url)),
);
for (const sample of fixture.cases)
  test('native JPEG integer IFAST, physical BGR and logical rows ' + sample.name, async () => {
    const bytes = new Uint8Array(Buffer.from(sample.jpeg, 'base64')),
      expected = new Uint8Array(Buffer.from(sample.rgba, 'base64')),
      decoded = decodeNativeJPEG(bytes);
    assert.equal(decoded.width, sample.width);
    assert.equal(decoded.height, sample.height);
    assert.deepEqual(decoded.data, expected);
    const image = await openImage(bytes),
      frame = await image.decode(image.frame(0));
    for (let y = 0; y < sample.height; y++)
      assert.deepEqual(
        frame.rgba.slice(y * sample.width * 4, (y + 1) * sample.width * 4),
        new Uint8ClampedArray(
          expected.slice(
            (sample.height - 1 - y) * sample.width * 4,
            (sample.height - y) * sample.width * 4,
          ),
        ),
      );
    assert.throws(() => decodeNativeJPEG(bytes.subarray(0, bytes.length / 2)));
  });

test('HG3 JPEG applies alpha only when the original inflate count matches the frame', async () => {
  const sample = fixture.cases[0],
    { width, height } = sample,
    count = width * height,
    jpeg = Buffer.from(sample.jpeg, 'base64'),
    expected = Buffer.from(sample.rgba, 'base64'),
    alpha = Uint8Array.from({ length: count }, (_, i) => (i * 23) & 255);
  const tag = (name, bytes, final = false) => [
    ...ascii(name.padEnd(8, '\0')),
    ...u32(final ? 0 : bytes.length + 16),
    ...u32(bytes.length),
    ...bytes,
  ];
  const pixels = async (packed) => {
    const image = new HG3(
      Uint8Array.from([
        ...ascii('HG-3'),
        ...[12, 0x300, 0, 0].flatMap(u32),
        ...tag('stdinfo', [width, height, 32, 0, 0, width, height, 1, 0, 0].flatMap(u32)),
        ...tag('img_jpg', jpeg),
        ...tag('img_al', [...u32(packed.length), ...u32(count), ...packed], true),
      ]),
    );
    return (await image.decode(image.frame())).rgba;
  };
  const matching = deflateSync(alpha),
    noChecksum = matching.subarray(0, -4),
    mismatched = deflateSync(new Uint8Array(count + 5));
  for (const [packed, applyAlpha] of [
    [matching, true],
    [noChecksum, true],
    [mismatched, false],
  ]) {
    const rgba = await pixels(packed);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const source = (height - 1 - y) * width + x,
          offset = (y * width + x) * 4;
        // HG3 img_jpg defaults to imageMode = 1 (true RGB), undoing decodeNativeJPEG's R<->B swap.
        assert.deepEqual(
          [...rgba.subarray(offset, offset + 4)],
          [
            expected[source * 4 + 2],
            expected[source * 4 + 1],
            expected[source * 4],
            applyAlpha ? alpha[source] : expected[source * 4 + 3],
          ],
        );
      }
  }
});

test('HG3 img_jpg imgmode=0 and img_wbp normalize bottom-up orientation and BGR/RGB channels', async () => {
  const tag = (name, bytes, last = false) => [
    ...ascii(name.padEnd(8, '\0')),
    ...u32(last ? 0 : 16 + bytes.length),
    ...u32(bytes.length),
    ...bytes,
  ];

  // 1) img_jpg with explicit imgmode=0 retains decodeNativeJPEG's BGR->RGB swap and flips Y.
  const sample = fixture.cases[0],
    { width, height } = sample,
    jpeg = Buffer.from(sample.jpeg, 'base64'),
    expected = Buffer.from(sample.rgba, 'base64');
  const jpgMode0 = new HG3(
    Uint8Array.from([
      ...ascii('HG-3'),
      ...[12, 0x300, 0, 0].flatMap(u32),
      ...tag('stdinfo', [width, height, 32, 0, 0, width, height, 1, 0, 0].flatMap(u32)),
      ...tag('imgmode', u32(0)),
      ...tag('img_jpg', jpeg, true),
    ]),
  );
  const decodedMode0 = (await jpgMode0.decode(jpgMode0.frame())).rgba;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const source = (height - 1 - y) * width + x,
        offset = (y * width + x) * 4;
      assert.deepEqual(
        [...decodedMode0.subarray(offset, offset + 4)],
        [...expected.subarray(source * 4, source * 4 + 4)],
      );
    }

  // 2) img_wbp flips Y for both imgmode=0 (swapping R<->B) and imgmode=1 (preserving RGB).
  // Raw 2x2 WebP pixel rows: row 0 (bottom) = [B=10,G=20,R=30,A=255], [40,50,60,255];
  //                          row 1 (top)    = [70,80,90,255], [100,110,120,255].
  const rawWebpPixels = Uint8ClampedArray.from([
    10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255,
  ]);
  const savedBitmap = globalThis.createImageBitmap,
    savedCanvas = globalThis.OffscreenCanvas;
  globalThis.createImageBitmap = async () => ({ close() {} });
  globalThis.OffscreenCanvas = class {
    constructor(w, h) {
      this.width = w;
      this.height = h;
    }
    getContext() {
      return {
        drawImage() {},
        getImageData: () => ({ data: new Uint8ClampedArray(rawWebpPixels) }),
      };
    }
  };
  try {
    const makeWbp = (mode) =>
      new HG3(
        Uint8Array.from([
          ...ascii('HG-3'),
          ...[12, 0x300, 0, 0].flatMap(u32),
          ...tag('stdinfo', [2, 2, 32, 0, 0, 2, 2, 1, 0, 0].flatMap(u32)),
          ...tag('imgmode', u32(mode)),
          ...tag('img_wbp', [0x52, 0x49, 0x46, 0x46], true),
        ]),
      );
    const wbp0 = makeWbp(0),
      rgba0 = (await wbp0.decode(wbp0.frame())).rgba;
    // Top row is raw row 1 with R<->B swapped; bottom row is raw row 0 with R<->B swapped.
    assert.deepEqual(
      [...rgba0],
      [90, 80, 70, 255, 120, 110, 100, 255, 30, 20, 10, 255, 60, 50, 40, 255],
    );
    const wbp1 = makeWbp(1),
      rgba1 = (await wbp1.decode(wbp1.frame())).rgba;
    // Top row is raw row 1 preserving RGB; bottom row is raw row 0 preserving RGB.
    assert.deepEqual(
      [...rgba1],
      [70, 80, 90, 255, 100, 110, 120, 255, 10, 20, 30, 255, 40, 50, 60, 255],
    );
  } finally {
    if (savedBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = savedBitmap;
    if (savedCanvas === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = savedCanvas;
  }
});
