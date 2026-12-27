// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupNarrowCharacterMap, readTextCharacterMap } from '../src/native/data-text.mjs';
import {
  NativeTextHook,
  TEXT_HOOK_MAGIC,
  TEXT_HOOK_VERSION,
  decodeTextHookBinary,
} from '../src/native/text-hook.mjs';
import { JSTextRuntime } from '../src/native/text-core.mjs';
import { nvTextConfig } from '../src/native/text-config.mjs';
import { NativeLegacyTextRuntime } from '../src/native/text-legacy.mjs';
import { textPacketHasBackendWord } from '../src/native/text-task.mjs';
import { resampleBitmap } from '../src/native/image.mjs';
import { abiForEngineVersion, nativeABI } from '../src/native/abi/index.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { encodeHG2 } from '../src/formats/hg2.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

const utf8Encoder = new TextEncoder();

function encodeTextHook({ speakers = {}, byId = {}, byText = {} } = {}) {
  const rawSections = [speakers, byId, byText].map((record) =>
    Object.entries(record).map(([key, val]) => [utf8Encoder.encode(key), utf8Encoder.encode(val)]),
  );
  let total = 16;
  for (const entries of rawSections) {
    total += 4;
    for (const [k, v] of entries) total += 8 + k.byteLength + v.byteLength;
  }
  const out = new Uint8Array(total);
  out.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, TEXT_HOOK_VERSION, true);
  view.setUint32(12, 0, true);
  let pos = 16;
  for (const entries of rawSections) {
    view.setUint32(pos, entries.length, true);
    pos += 4;
    for (const [k, v] of entries) {
      view.setUint32(pos, k.byteLength, true);
      pos += 4;
      out.set(k, pos);
      pos += k.byteLength;
      view.setUint32(pos, v.byteLength, true);
      pos += 4;
      out.set(v, pos);
      pos += v.byteLength;
    }
  }
  return out;
}

function makeTrackingGlyphs(wideWidth = 16, narrowWidth = 8) {
  const rendered = [];
  return {
    rendered,
    measure: (font, text) => {
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth;
      let width = 0;
      for (const ch of text) width += ch.charCodeAt(0) < 128 ? narrowWidth : size;
      return {
        width,
        height: size,
        ascent: Math.round(size * 0.8),
        descent: size - Math.round(size * 0.8),
        averageWidth: narrowWidth,
        maximumWidth: size,
      };
    },
    advance: (font, code) => {
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth;
      return code < 128 ? narrowWidth : size;
    },
    glyph: (font, ch) => {
      rendered.push(ch);
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth,
        width = ch.charCodeAt(0) < 128 ? narrowWidth : size;
      return {
        width,
        height: size,
        originX: 0,
        originY: Math.round(size * 0.8),
        advanceX: width,
        advanceY: 0,
        alpha: new Uint8Array(width * size).fill(255),
      };
    },
    async prepareConfiguration() {},
  };
}

function hasPixelColor(rgba, [r, g, b], minAlpha = 200) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (
      rgba[i + 3] >= minAlpha &&
      Math.abs(rgba[i] - r) <= 8 &&
      Math.abs(rgba[i + 1] - g) <= 8 &&
      Math.abs(rgba[i + 2] - b) <= 8
    )
      return true;
  }
  return false;
}

test('lookupNarrowCharacterMap bridges CP932 userfont keys for Unicode text hooks', () => {
  const map = new Map([
    [0x41, 'ascii-A'],
    [0x8740, 'heart'],
    [0x8741, null],
    [0x8744, 'anger'],
  ]);

  assert.equal(lookupNarrowCharacterMap(new Map(), 0x2460, true), undefined);
  assert.equal(lookupNarrowCharacterMap(map, 0x8740, false), 'heart');
  assert.equal(lookupNarrowCharacterMap(map, 0x2460, false), undefined);

  assert.equal(lookupNarrowCharacterMap(map, 0x41, true), 'ascii-A');
  assert.equal(lookupNarrowCharacterMap(map, 0x2460, true), 'heart');
  assert.equal(lookupNarrowCharacterMap(map, 0x2461, true), null);
  assert.equal(lookupNarrowCharacterMap(map, 0x2464, true), 'anger');
  assert.equal(lookupNarrowCharacterMap(map, '雄'.charCodeAt(0), true), undefined);

  // Value overwrite and key mutations remain live without mutating the map itself.
  map.set(0x8740, 'pink-heart');
  assert.equal(lookupNarrowCharacterMap(map, 0x2460, true), 'pink-heart');
  map.delete(0x8744);
  map.set(0x8742, 'sweat-splash');
  assert.equal(lookupNarrowCharacterMap(map, 0x2464, true), undefined);
  assert.equal(lookupNarrowCharacterMap(map, 0x2462, true), 'sweat-splash');

  // Custom 65536-entry textCharacterMap is honored for narrow -> Unicode bridging.
  const rawTable = new Uint8Array(131072),
    view = new DataView(rawTable.buffer);
  for (let i = 0; i < 128; i++) view.setUint16(i * 2, i, true);
  view.setUint16(0x8740 * 2, 0x2665, true);
  const customMap = readTextCharacterMap(rawTable);
  assert.equal(lookupNarrowCharacterMap(map, 0x2665, true, 'cp932', customMap), 'pink-heart');
  assert.equal(lookupNarrowCharacterMap(map, 0x2460, true, 'cp932', customMap), undefined);
});

test('NativeLegacyTextTask (kind 8) resolves CP932 userfont atlas glyphs under RTXTTHK1 Unicode text', async () => {
  const glyphs = makeTrackingGlyphs(16, 8);
  const hook = new NativeTextHook(
    decodeTextHookBinary(
      encodeTextHook({
        byText: {
          '『ちゅっ①②』': '『啾①②』',
        },
      }),
    ),
  );

  // Build a 128x64 2-cell atlas (cell 0 = pink [255,64,160], cell 1 = cyan [48,180,255]).
  // Cell width 64 > 4 * (14 - 2) exercises the pixel-origin crop path on 2.6.1.23 as well.
  const atlasRgba = new Uint8ClampedArray(128 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4;
      const cell = x < 64 ? [255, 64, 160, 255] : [48, 180, 255, 255];
      atlasRgba.set(cell, i);
    }
  }

  const world = await dataWorld('grisaia-jp-engine-2.6.1.23', {}, { glyphs });
  try {
    world.textHook = hook;
    world.graphics.createLogicalDevice();
    const legacy = new NativeLegacyTextRuntime(world),
      record = { id: 10, kind: 8, parent: world.main.id, frameRate: 60 },
      task = await legacy.create(record);

    // Configure kind 8 task: words[177 + i] maps byte offset i * 4.
    // 179(8)=width, 180(12)=height, 181(16)=bpp, 182(20)=output, 183(24)=size,
    // 192(60)=maxRows, 193(64)=color, 194(68)=mode(0=instant).
    const config = new Uint8Array(legacy.configurationBytes),
      cv = new DataView(config.buffer);
    cv.setInt32(8, 128, true);
    cv.setInt32(12, 48, true);
    cv.setInt32(16, 4, true);
    cv.setInt32(20, 1, true);
    cv.setInt32(24, 14, true);
    cv.setInt32(60, 128, true);
    cv.setInt32(64, 0xffffff, true);
    cv.setInt32(68, 0, true);
    await task.configure(config);

    // Mount atlas via msg 116 and register CP932 0x8740 (①) and 0x8741 (②) via msg 117.
    const atlasHandle = world.graphics.images.create(128, 64);
    const atlasBitmap = world.graphics.images.get(atlasHandle);
    atlasBitmap.state.bpp = 4;
    atlasBitmap.state.rgba = atlasRgba.slice();
    await task.message([world.main.id, 116, 0, atlasHandle]);

    const registerRect = async (cp932Code, x, y, w, h) => {
      const payloadBytes = new Uint8Array(20),
        pv = new DataView(payloadBytes.buffer);
      pv.setUint32(0, cp932Code, true);
      pv.setInt32(4, x, true);
      pv.setInt32(8, y, true);
      pv.setInt32(12, w, true);
      pv.setInt32(16, h, true);
      await task.message([world.main.id, 117, 0, 0], {
        payload: { bytes: (at, n) => payloadBytes.subarray(at, at + n) },
      });
    };
    await registerRect(0x8740, 0, 0, 64, 64);
    await registerRect(0x8741, 64, 0, 64, 64);

    // Append CP932 dialogue intercepted by RTXTTHK1 -> Unicode '『啾①②』'.
    const srcBytes = Uint8Array.from([...encodeCP932('『ちゅっ①②』'), 0]);
    await task.message([world.main.id, 103, 0, 0], {
      payload: { bytes: (at, n) => srcBytes.subarray(at, at + n) },
    });

    assert.equal(glyphs.rendered.includes('①'), false, '① must not fall back to system font');
    assert.equal(glyphs.rendered.includes('②'), false, '② must not fall back to system font');
    assert.equal(glyphs.rendered.includes('啾'), true, 'translated Hanzi still uses system font');

    const pixels = await world.graphics.images.get(task.bitmap).pixels();
    assert.equal(
      hasPixelColor(pixels, [255, 64, 160]),
      true,
      'output bitmap contains pink userfont cell 0 for ①',
    );
    assert.equal(
      hasPixelColor(pixels, [48, 180, 255]),
      true,
      'output bitmap contains cyan userfont cell 1 for ②',
    );

    // Missing imageFont fallback for a registered Unicode glyph renders empty space, never U+8140 ('腀').
    glyphs.rendered.length = 0;
    task.imageFont = null;
    await task.message([world.main.id, 104, 0, 0]);
    await task.message([world.main.id, 103, 0, 0], {
      payload: { bytes: (at, n) => srcBytes.subarray(at, at + n) },
    });
    assert.equal(
      glyphs.rendered.includes('\u8140'),
      false,
      'must not render U+8140 for missing atlas',
    );
    assert.equal(
      glyphs.rendered.includes('①'),
      false,
      'registered glyph with missing atlas stays blank',
    );
  } finally {
    await world.close({ flushFiles: false });
  }
});

test('JSTextWriter (cp932) and JSNVTextWriter (nv) resolve CP932 fontImages under RTXTTHK1 Unicode text', async () => {
  const hook = new NativeTextHook(
    decodeTextHookBinary(
      encodeTextHook({
        byText: {
          'ちゅ①②': '啾①②',
        },
      }),
    ),
  );

  // Encode a 1-frame HG2 image (id=1, solid pink [255, 80, 170, 255]).
  const pinkRgba = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < pinkRgba.length; i += 4) pinkRgba.set([255, 80, 170, 255], i);
  const hg2Bytes = await encodeHG2({ width: 8, height: 8, rgba: pinkRgba }, { id: 1 });

  for (const mode of ['cp932', 'nv']) {
    const glyphs = makeTrackingGlyphs(16, 8);
    const runtime = new JSTextRuntime(
      { profile: 'grisaia-jp-engine-2.6.1.23' },
      { glyphs, textHook: hook },
    );
    const writer = await runtime.create(mode);
    try {
      const config =
        mode === 'nv' ? nvTextConfig('grisaia-jp-engine-2.6.1.23', null) : writer.defaultConfig();
      const cv = new DataView(config.buffer);
      if (mode === 'cp932') {
        cv.setInt32(4, 128, true);
        cv.setInt32(8, 48, true);
        cv.setInt32(24, 16, true);
      } else {
        cv.setInt32(0, 128, true);
        cv.setInt32(4, 48, true);
        cv.setInt32(16, 128, true);
        cv.setInt32(20, 48, true);
        cv.setInt32(24 + 24, 16, true);
      }
      await writer.configure(config);
      if (mode === 'nv') await writer.section();

      await writer.userFont(hg2Bytes);
      // Register CP932 0x8740 (①) -> frame id 1 (pink); 0x8741 (②) -> missing frame id 99.
      await writer.resourceMessage(10, 0x8740, 1);
      await writer.resourceMessage(10, 0x8741, 99);

      if (mode === 'cp932') {
        assert.equal(Object.getPrototypeOf(writer.fontImages), Map.prototype);
        assert.equal(
          ['get', 'set', 'values'].some((key) => Object.hasOwn(writer.fontImages, key)),
          false,
          'fontImages lookup must not mutate or wrap the Map instance',
        );
      }

      await writer.appendEncoded(encodeCP932('ちゅ①②'));
      await writer.parse();
      await writer.draw(0xffffffff);

      assert.equal(
        glyphs.rendered.includes('啾'),
        true,
        `${mode}: translated Hanzi renders via font`,
      );
      assert.equal(glyphs.rendered.includes('①'), false, `${mode}: ① must use userfont image`);
      assert.equal(
        glyphs.rendered.includes('②'),
        false,
        `${mode}: ② with missing frame must not draw literal ②`,
      );
      assert.equal(
        glyphs.rendered.includes('\u8140'),
        false,
        `${mode}: missing frame fallback must use U+3000 space, never U+8140`,
      );
      assert.equal(
        hasPixelColor(writer.frame().rgba, [255, 80, 170]),
        true,
        `${mode}: output contains pink userfont image for ①`,
      );
    } finally {
      await writer.close();
      runtime.close();
    }
  }
});

test('UTF-8 STRING8 writer continues direct Unicode fontImages lookup unchanged', async () => {
  const glyphs = makeTrackingGlyphs(16, 8);
  const pinkRgba = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < pinkRgba.length; i += 4) pinkRgba.set([255, 90, 180, 255], i);
  const hg2Bytes = await encodeHG2({ width: 8, height: 8, rgba: pinkRgba }, { id: 1 });

  const runtime = new JSTextRuntime({ profile: 'nekopara-vol3-engine-2.6.1.76' }, { glyphs });
  const writer = await runtime.create('utf8');
  try {
    const packet = await runtime.defaultPacket('utf8'),
      config = packet.slice(4, 4 + writer.bindings.configSize),
      cv = new DataView(config.buffer);
    cv.setInt32(0, 0, true);
    cv.setInt32(4, 64, true);
    cv.setInt32(8, 32, true);
    cv.setInt32(24, 16, true);
    await writer.configure(config);
    await writer.userFont(hg2Bytes);
    await writer.resourceMessage(10, 0x2460, 1);
    await writer.append('A①');
    await writer.parse();
    await writer.draw(0xffffffff);
    assert.equal(glyphs.rendered.includes('①'), false);
    assert.equal(hasPixelColor(writer.frame().rgba, [255, 90, 180]), true);
  } finally {
    await writer.close();
    runtime.close();
  }
});

test('compact 188-byte cp932 config packet without FreeType backend word retains fontImages across op 2', async () => {
  const glyphs = makeTrackingGlyphs(16, 8);
  const pinkRgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < pinkRgba.length; i += 4) pinkRgba.set([255, 70, 160, 255], i);
  const hg2Bytes = await encodeHG2({ width: 4, height: 4, rgba: pinkRgba }, { id: 1 });

  // 2.6.1.23 uses the 188-byte compact packet (nativeConfig: { size: 172, offsetInParser: 4 }),
  // where packet byte configEnd - 4 (172) is parser fix, not FreeType backend (180).
  const profile = 'grisaia-jp-engine-2.6.1.23';
  const abi = nativeABI(profile);
  const cp932Layout = abi.layouts.textCores.cp932;
  assert.equal(cp932Layout.packetSize, 188);
  assert.equal(cp932Layout.nativeConfig.size, 172);
  assert.equal(cp932Layout.nativeConfig.offsetInParser, 4);
  assert.equal(textPacketHasBackendWord(cp932Layout), false);
  assert.equal(
    textPacketHasBackendWord(abiForEngineVersion('2.6.1.63').layouts.textCores.cp932),
    true,
  );
  assert.equal(
    textPacketHasBackendWord({ configSize: 184, nativeConfig: { parts: [[4, 172]] } }),
    false,
  );
  assert.equal(
    textPacketHasBackendWord({ configSize: 184, nativeConfig: { parts: [[4, 180]] } }),
    true,
  );

  const world = await dataWorld(profile, {}, { glyphs });
  try {
    world.graphics.createLogicalDevice();
    const nativeID = 48,
      at = 608,
      taskID = await world.objects.create({ kind: 48, parent: world.main.id, nativeID }),
      task = world.objects.objects.get(taskID).implementation,
      { main, runtime } = world,
      buffers = runtime.imageDataBuffers,
      pointer = buffers.createPointer(hg2Bytes),
      first = abi.text.resourceMessages.first.cp932;

    main.machine.store(at, 188);
    await world.sendNativeEngine(nativeID, main.id, first + 0, 0, at);
    main.machine.store(at + 4, 64);
    main.machine.store(at + 8, 32);
    main.machine.store(at + 172, 0);
    await world.sendNativeEngine(nativeID, main.id, first + 1, 0, at);

    const writer = await task.writer();
    task.setImageFontBuffer(pointer);
    const frame = await buffers.decode(pointer, 1);
    writer.setCharacterImage(0x8740, frame);
    assert.equal(writer.fontImages.has(0x8740), true);

    // Toggle packet byte 172 (configEnd - 4 = fix) via op 2 — must NOT wipe fontImages or buffer.
    main.machine.store(at + 172, 1);
    await world.sendNativeEngine(nativeID, main.id, first + 2, 0, at);
    assert.equal(task.text.imageFontBuffer, pointer);
    assert.equal(writer.fontImages.has(0x8740), true);
  } finally {
    await world.close({ flushFiles: false });
  }
});

test('resampleBitmap pixelOrigin samples each horizontal atlas cell across box-average, bilinear, and upscale sizes without bleed', async () => {
  const cellColors = [
    [255, 64, 160, 255], // ① heart cell (x=0)
    [48, 180, 255, 255], // ② sweatdrop cell (x=52)
    [80, 220, 96, 255], // ③ splash cell (x=104)
    [255, 176, 48, 255], // ④ blush cell (x=156)
  ];
  const atlasW = 208,
    atlasH = 52,
    atlas = new Uint8ClampedArray(atlasW * atlasH * 4);
  for (let y = 0; y < atlasH; y++) {
    for (let x = 0; x < atlasW; x++) {
      const cell = Math.floor(x / 52);
      atlas.set(cellColors[cell], (y * atlasW + x) * 4);
    }
  }

  for (const targetSide of [22, 30, 64]) {
    for (let cell = 0; cell < cellColors.length; cell++) {
      const sampled = resampleBitmap(atlas, atlasW, atlasH, targetSide, targetSide, {
        x: cell * 52,
        y: 0,
        width: 52,
        height: 52,
        boundedSource: true,
        pixelOrigin: true,
      });
      const expected = cellColors[cell];
      assert.equal(
        hasPixelColor(sampled, expected),
        true,
        `side=${targetSide} cell=${cell} must contain its own cell color`,
      );
      for (let other = 0; other < cellColors.length; other++) {
        if (other === cell) continue;
        assert.equal(
          hasPixelColor(sampled, cellColors[other]),
          false,
          `side=${targetSide} cell=${cell} must not bleed from cell=${other}`,
        );
      }
    }
  }

  // End-to-end kind 8 NativeLegacyTextTask with legacy.glyphPixelOrigin = true (2.3.3.1 / 2.5.1.5 behavior).
  const glyphs = makeTrackingGlyphs(24, 12);
  const hook = new NativeTextHook(
    decodeTextHookBinary(
      encodeTextHook({
        byText: {
          '①②③④': '啾①②③④',
        },
      }),
    ),
  );
  const world = await dataWorld('grisaia-jp-engine-2.6.1.23', {}, { glyphs });
  try {
    world.textHook = hook;
    world.graphics.createLogicalDevice();
    const legacy = new NativeLegacyTextRuntime(world);
    legacy.glyphPixelOrigin = true;

    for (const fontSize of [24, 32]) {
      glyphs.rendered.length = 0;
      const task = await legacy.create({
        id: 20 + fontSize,
        kind: 8,
        parent: world.main.id,
        frameRate: 60,
      });
      const config = new Uint8Array(legacy.configurationBytes),
        cv = new DataView(config.buffer);
      cv.setInt32(8, 256, true);
      cv.setInt32(12, 64, true);
      cv.setInt32(16, 4, true);
      cv.setInt32(20, 1, true);
      cv.setInt32(24, fontSize, true);
      cv.setInt32(60, 128, true);
      cv.setInt32(64, 0xffffff, true);
      cv.setInt32(68, 0, true);
      await task.configure(config);

      const atlasHandle = world.graphics.images.create(atlasW, atlasH);
      const atlasBitmap = world.graphics.images.get(atlasHandle);
      atlasBitmap.state.bpp = 4;
      atlasBitmap.state.rgba = atlas.slice();
      await task.message([world.main.id, 116, 0, atlasHandle]);

      for (let cell = 0; cell < 4; cell++) {
        const pb = new Uint8Array(20),
          pv = new DataView(pb.buffer);
        pv.setUint32(0, 0x8740 + cell, true);
        pv.setInt32(4, cell * 52, true);
        pv.setInt32(8, 0, true);
        pv.setInt32(12, 52, true);
        pv.setInt32(16, 52, true);
        await task.message([world.main.id, 117, 0, 0], {
          payload: { bytes: (at, n) => pb.subarray(at, at + n) },
        });
      }

      const src = Uint8Array.from([...encodeCP932('①②③④'), 0]);
      await task.message([world.main.id, 103, 0, 0], {
        payload: { bytes: (at, n) => src.subarray(at, at + n) },
      });

      assert.equal(glyphs.rendered.includes('啾'), true);
      for (const ch of ['①', '②', '③', '④'])
        assert.equal(glyphs.rendered.includes(ch), false, `size=${fontSize}: ${ch} must use atlas`);
      const pixels = await world.graphics.images.get(task.bitmap).pixels();
      for (let cell = 0; cell < 4; cell++) {
        assert.equal(
          hasPixelColor(pixels, cellColors[cell]),
          true,
          `size=${fontSize}: output must contain cell ${cell} pixels`,
        );
      }
    }
  } finally {
    await world.close({ flushFiles: false });
  }
});
