// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NativeEngineProcess } from '../oracle/engine-process.mjs';
import { nativeUTF8 as oracleNativeUTF8 } from '../oracle/utf8.mjs';
import { nativeUTF8 } from '../src/native/utf8.mjs';
import { KCSMachine, encodeCP932 } from '../src/kcs.mjs';
import { Binary } from '../src/binary.mjs';
import { FES_OBJECT_TYPES } from '../src/fes/types.mjs';
import { NativeTextParser } from '../src/native/text-parser.mjs';
import { JSNVTextWriter } from '../src/native/text-core.mjs';
import { nvTextConfig } from '../src/native/text-config.mjs';
import { encodeNarrowBytes } from '../src/native/data-text.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { FESStringDriver } from '../src/native/fes-string-driver.mjs';

test('utf8.fromCP932 converts CP932 strings into UTF-8 buffers with the 256-byte cap', () => {
  const m = new KCSMachine({
      body: new Binary(Uint8Array.of(59)),
      codeSize: 1,
      data: new Uint8Array(4096),
      stackSize: 1024,
    }),
    world = { profile: 'island-engine-2.6.1.80' };
  const cp932 = encodeCP932('未来ラジオ');
  m.bytes(512, cp932.length + 1).set([...cp932, 0]);
  m.bytes(256, 32).fill(0xaa);
  assert.deepEqual(nativeUTF8(0x427, [256, 512], m, { id: 1 }, world), { control: 2 });
  const expected = new TextEncoder().encode('未来ラジオ');
  assert.deepEqual([...m.bytes(256, expected.length + 1)], [...expected, 0]);
  // Overflowing the 256-byte output limit leaves the destination untouched.
  const longCp932 = encodeCP932('あ'.repeat(100));
  m.bytes(1024, longCp932.length + 1).set([...longCp932, 0]);
  m.bytes(256, 4).set([0xde, 0xad, 0xbe, 0xef]);
  assert.deepEqual(nativeUTF8(0x427, [256, 1024], m, { id: 1 }, world), { control: 2 });
  assert.deepEqual([...m.bytes(256, 4)], [0xde, 0xad, 0xbe, 0xef]);
});

test('NVSTRING8 (type 39 / mode nv8) decodes UTF-8 and GBK NV text via parser.character and gates on utf8Text ABI', async () => {
  assert.equal(FES_OBJECT_TYPES.NVSTRING8, 39);
  assert.equal(nativeABI('island-engine-2.6.1.80').capabilities.utf8Text, true);
  assert.equal(nativeABI('amakano2-engine-2.6.1.90').capabilities.utf8Text, true);
  assert.ok(!nativeABI('harukaze-engine-2.6.1.68').capabilities.utf8Text);
  const nonUtf8Driver = new FESStringDriver(
    {
      profile: 'harukaze-engine-2.6.1.68',
      objects: { create: async () => 1 },
    },
    {
      cacheFor: () => null,
      lookup: () => null,
      imageDataFor: () => null,
    },
  );
  await assert.rejects(
    () => nonUtf8Driver.initialize({}, { nativeType: 39, nativeTextState: {} }),
    /has no NVSTRING8 task implementation/,
  );

  const drawnChars = [];
  const glyphs = {
    prepareConfiguration: async () => {},
    measure: () => ({ width: 20, height: 20, ascent: 16, descent: 4 }),
    glyph: (_font, ch) => {
      drawnChars.push(ch);
      return {
        width: 4,
        height: 4,
        originX: 0,
        originY: 0,
        advanceX: 20,
        alpha: new Uint8Array(16).fill(255),
      };
    },
  };

  // UTF-8 NVSTRING8 ('nv8') parses and rasterizes Chinese UTF-8 without Shift_JIS mojibake.
  const utf8Parser = new NativeTextParser({
    profile: 'island-engine-2.6.1.80',
    mode: 'nv8',
    glyphs,
  });
  utf8Parser.append(new TextEncoder().encode('单调声音'));
  utf8Parser.parse();
  assert.equal(utf8Parser.rows.map((r) => utf8Parser.character(r)).join(''), '单调声音');

  const nv8Cfg = nvTextConfig('island-engine-2.6.1.80', null, { utf8: true });
  const nv8View = new DataView(nv8Cfg.buffer);
  nv8View.setUint32(0, 200, true);
  nv8View.setUint32(4, 60, true);
  const nv8Writer = new JSNVTextWriter(
    { profile: 'island-engine-2.6.1.80', glyphs, bindings: () => ({ configSize: nv8Cfg.length }) },
    { pointer: 1, mode: 'nv8' },
  );
  await nv8Writer.configure(nv8Cfg);
  await nv8Writer.section();
  await nv8Writer.appendEncoded(new TextEncoder().encode('单调'));
  await nv8Writer.draw(0, -1);
  await nv8Writer.draw(1000, -1);
  assert.ok(drawnChars.includes('单'));
  assert.ok(drawnChars.includes('调'));

  // GBK NVSTRING ('nv' + narrowEncoding: 'gbk') also rasterizes decoded GBK characters.
  drawnChars.length = 0;
  const gbkCfg = nvTextConfig('amakano-engine-2.6.1.73', null, { utf8: false });
  const gbkView = new DataView(gbkCfg.buffer);
  gbkView.setUint32(0, 200, true);
  gbkView.setUint32(4, 60, true);
  const gbkWriter = new JSNVTextWriter(
    {
      profile: 'amakano-engine-2.6.1.73',
      glyphs,
      narrowEncoding: 'gbk',
      bindings: () => ({ configSize: gbkCfg.length }),
    },
    { pointer: 2, mode: 'nv' },
  );
  await gbkWriter.configure(gbkCfg);
  await gbkWriter.section();
  await gbkWriter.appendEncoded(encodeNarrowBytes('中文', 'gbk'));
  await gbkWriter.draw(0, -1);
  await gbkWriter.draw(1000, -1);
  assert.ok(drawnChars.includes('中'));
  assert.ok(drawnChars.includes('文'));

  // 2.6.1.67 NVSTRING ('nv') exposes the 408-byte dual CP932 layout for novel-mode scenes.
  const nv67Cfg = nvTextConfig('bokutomo-engine-2.6.1.67', null, { fes: true, utf8: false });
  assert.equal(nv67Cfg.length, 408);
});
test('proportional UTF-8 and Unicode-escape GDI measurement uses decoded Unicode characters instead of narrow bytes', () => {
  for (const [profile, mode] of [
    ['island-engine-2.6.1.80', 'utf8'],
    ['witchgarden-engine-2.6.1.92', 'nv8'],
  ]) {
    const measured = [],
      widths = new Map([
        ['中', 24],
        ['商', 22],
        ['语', 24],
        ['A', 12],
        ['。', 18],
      ]),
      parser = new NativeTextParser({
        profile,
        mode,
        glyphs: {
          measure: (_font, text) => {
            measured.push(text);
            return {
              width: widths.get(text) ?? 5,
              height: 24,
              ascent: 20,
              descent: 4,
              averageWidth: 12,
              maximumWidth: 24,
            };
          },
        },
      }),
      view = new DataView(parser.config.buffer, parser.config.byteOffset, parser.config.byteLength);
    // Enable proportional double-byte width (c(34) = 1 at offset 124) with non-fixed GDI font.
    view.setUint32(124, 1, true);
    view.setUint32(128 + 128 + 12, 0, true);
    view.setUint32(128 + 128 + 20, 0, true);
    parser.append(new TextEncoder().encode('中商语A。'));
    parser.parse();
    assert.deepEqual(measured, ['中', '商', '语', 'A', '。'], `${profile}/${mode} measured chars`);
    assert.deepEqual(
      parser.rows.map((r) => r[6]),
      [24, 22, 24, 12, 18],
      `${profile}/${mode} glyph widths`,
    );
    assert.deepEqual(
      parser.rows.map((r) => r[4]),
      [0, 24, 46, 70, 82],
      `${profile}/${mode} x positions`,
    );
  }
  const cp932Measured = [],
    cp932Parser = new NativeTextParser({
      profile: 'nekopara-vol3-engine-2.6.1.76',
      mode: 'cp932',
      glyphs: {
        measure: (_font, text) => {
          cp932Measured.push(text);
          return { width: 20, height: 20, ascent: 16, descent: 4 };
        },
      },
    }),
    cp932View = new DataView(
      cp932Parser.config.buffer,
      cp932Parser.config.byteOffset,
      cp932Parser.config.byteLength,
    );
  cp932View.setUint32(124, 1, true);
  cp932View.setUint32(128 + 64 + 12, 0, true);
  cp932View.setUint32(128 + 64 + 20, 0, true);
  cp932Parser.appendText('\\$8212;A');
  cp932Parser.parse();
  assert.deepEqual(cp932Measured, ['\u2014', 'A']);
});
test(
  'game UTF-8 primitives preserve original byte-limit boundary and CP932-key search across fresh process restore',
  { skip: !process.env.CATSYSTEM2_ENGINE_EXE },
  async () => {
    const profile = 'nekopara-vol3-engine-2.6.1.76',
      bytes = new Uint8Array(await readFile(process.env.CATSYSTEM2_ENGINE_EXE)),
      engine = await NativeEngineProcess.open({ profile, bytes }),
      m = new KCSMachine({
        body: new Binary(Uint8Array.of(59)),
        codeSize: 1,
        data: new Uint8Array(4096),
        stackSize: 1024,
      }),
      world = { profile, ensureNativeEngine: async () => engine, objects: { machine: () => null } },
      put = (text, address = 256) => {
        const bytes = new TextEncoder().encode(text);
        m.bytes(address, bytes.length + 2).set([...bytes, 0, 0xa5]);
      };
    try {
      put('猫abc');
      assert.deepEqual(await oracleNativeUTF8(0x415, [256, 3], m, { id: 10 }, world), {
        control: 1,
        value: 0,
      });
      put('猫abc');
      assert.deepEqual(await oracleNativeUTF8(0x415, [256, 4], m, { id: 10 }, world), {
        control: 1,
        value: 3,
      });
      assert.deepEqual([...m.bytes(256, 6)], [0xe7, 0x8c, 0xab, 0, 0, 99]);
      put('猫abc');
      assert.deepEqual(await oracleNativeUTF8(0x416, [256, 1], m, { id: 10 }, world), {
        control: 1,
        value: 3,
      });
      put('ab猫cat');
      m.bytes(512, 3).set([...encodeCP932('猫'), 0]);
      const fresh = await NativeEngineProcess.open({ profile, bytes });
      try {
        fresh.restore(engine.snapshot());
        world.ensureNativeEngine = async () => fresh;
        assert.deepEqual(await oracleNativeUTF8(0x41b, [256, 512], m, { id: 10 }, world), {
          control: 1,
          value: 2,
        });
        m.writeString('missing', 512);
        assert.deepEqual(await oracleNativeUTF8(0x41b, [256, 512], m, { id: 10 }, world), {
          control: 1,
          value: 8,
        });
      } finally {
        await fresh.close();
      }
    } finally {
      await engine.close();
    }
  },
);
