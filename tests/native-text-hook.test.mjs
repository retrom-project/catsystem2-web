// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  NativeTextHook,
  TEXT_HOOK_FLAG_FONT_PRIORITY,
  TEXT_HOOK_MAGIC,
  TEXT_HOOK_VERSION,
  decodeTextHookBinary,
  normalizeTextHookBytes,
} from '../src/native/text-hook.mjs';
import { serializeCheckpoint, deserializeCheckpoint } from '../src/checkpoint.mjs';
import { CatSystem2 } from '../src/engine.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { NativeStringBank } from '../src/native/string-bank.mjs';
import { nativeText } from '../src/native/text-task.mjs';
import { NativeTextParser, parserDefaults } from '../src/native/text-parser.mjs';
import { textVisible } from '../src/native/text-layout.mjs';
import { JSTextRuntime, nativeTextPublicationWriter } from '../src/native/text-core.mjs';
import { nvTextConfig } from '../src/native/text-config.mjs';
import { rasterTextGlyph } from '../src/native/text-raster.mjs';
import { LegacyTextState } from '../src/native/legacy-text-state.mjs';
import { NativeLegacyTextTask } from '../src/native/text-legacy.mjs';
import { wrapDisplayLog } from '../src/native/text-log.mjs';
import {
  CanvasTextGlyphs,
  CJK_TEXT_FALLBACKS,
  FIXED_TEXT_FAMILY,
} from '../src/render/native-text.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import {
  validateTextHookModule,
  validateTextSinkProvenance,
} from '../scripts/check-text-hook-boundary.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { scene } from './fixtures/fes-log-model.mjs';
import { translation } from './helpers.mjs';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8');

function encodeRawTextHookSections(rawSections, { fontPriority = false } = {}) {
  let total = 16;
  for (const entries of rawSections) {
    total += 4;
    for (const [k, v] of entries) total += 8 + k.byteLength + v.byteLength;
  }
  const out = new Uint8Array(total);
  out.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, TEXT_HOOK_VERSION, true);
  view.setUint32(12, fontPriority ? TEXT_HOOK_FLAG_FONT_PRIORITY : 0, true);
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

function encodeTextHook({ fontPriority = false, speakers = {}, byId = {}, byText = {} } = {}) {
  const sections = [speakers, byId, byText].map((record) =>
    Object.entries(record).map(([key, val]) => [utf8Encoder.encode(key), utf8Encoder.encode(val)]),
  );
  return encodeRawTextHookSections(sections, { fontPriority });
}

function makeGlyphs(narrowWidth = 12, wideWidth = 24) {
  const measured = [],
    rendered = [];
  return {
    measured,
    rendered,
    measure: (font, text) => {
      measured.push({ font: { ...font }, text });
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth;
      let width = 0;
      for (const ch of text) {
        const code = ch.charCodeAt(0);
        width += code < 128 ? narrowWidth : size;
      }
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
      rendered.push({ font: { ...font }, ch });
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
  };
}

function makeParserConfig(
  profile,
  mode,
  {
    width = 240,
    height = 200,
    size = 24,
    margin = [0, 0, 24, 0],
    move = [0, 8],
    profEnable = 1,
    indent = 1,
    fixed = 0,
    backend = 0,
    face = '',
  } = {},
) {
  const cfg = parserDefaults(profile, mode),
    v = new DataView(cfg.buffer),
    utf8 = mode === 'utf8' || mode === 'nv8',
    wide = nativeABI(profile).text.settingsCharacterBytes === 2,
    faceBytes = utf8 ? 128 : wide ? 64 : 32,
    tail = 128 + faceBytes;
  v.setInt32(4, width, true);
  v.setInt32(8, height, true);
  for (let i = 0; i < 5; i++) v.setInt32(24 + i * 4, size, true);
  for (let i = 0; i < 4; i++) v.setInt32(64 + i * 4, margin[i], true);
  v.setInt32(80, move[0], true);
  v.setInt32(84, move[1], true);
  v.setInt32(100, 1, true); // parse escapes
  v.setInt32(104, profEnable, true);
  v.setInt32(108, indent, true);
  if (face) {
    if (wide) {
      for (let i = 0; i < face.length && i * 2 + 1 < faceBytes; i++)
        v.setUint16(128 + i * 2, face.charCodeAt(i), true);
    } else {
      cfg.set(encodeCP932(face).subarray(0, faceBytes - 1), 128);
    }
  }
  v.setInt32(tail + 12, fixed, true);
  v.setInt32(tail + 20, backend, true);
  return cfg;
}

function extractLines(parser) {
  parser.parse();
  const byLine = new Map();
  for (const r of parser.rows) {
    if (!textVisible(r)) continue;
    const line = r[8];
    byLine.set(line, (byLine.get(line) ?? '') + parser.character(r));
  }
  const maxLine = Math.max(-1, ...byLine.keys());
  const out = [];
  for (let i = 0; i <= maxLine; i++) out.push(byLine.get(i) ?? '');
  return out;
}

function extractText(parser) {
  parser.parse();
  return parser.rows
    .filter(textVisible)
    .map((r) => parser.character(r))
    .join('');
}

function makeMemory(bytes) {
  const buf = Uint8Array.from([...bytes, 0]);
  const v = new DataView(buf.buffer);
  return {
    bytes: (at, count) => buf.subarray(at, at + count),
    load: (at) => v.getUint32(at, true),
    store: (at, val) => v.setUint32(at, val >>> 0, true),
  };
}

function makeFakeCanvasContext() {
  const ctx = {
    font: '',
    fontKerning: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    measureText: (text) => ({
      width: text.length * 16,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: text.length * 16,
      actualBoundingBoxAscent: 14,
      actualBoundingBoxDescent: 4,
      fontBoundingBoxAscent: 16,
      fontBoundingBoxDescent: 4,
    }),
    clearRect() {},
    fillText() {},
    getImageData: (_x, _y, width, height) => ({
      data: new Uint8ClampedArray(width * height * 4).fill(255),
    }),
  };
  return { ctx, canvas: { width: 1, height: 1, getContext: () => ctx } };
}

test('RTXTTHK1 decoding, cross-realm Uint8Array & ArrayBuffer normalization, and strict rejection', () => {
  const payload = encodeTextHook({
    fontPriority: true,
    speakers: { アリス: '爱丽丝', Shared: '说话人形态' },
    byId: { 'ch01.cst\x0012': '按脚本行覆盖', 7: '按裸序号覆盖' },
    byText: { おはよう: '早上好', Shared: '对话形态' },
  });

  // Null/undefined normalize cleanly to null.
  assert.equal(normalizeTextHookBytes(null), null);
  assert.equal(normalizeTextHookBytes(undefined), null);

  // Cross-realm Uint8Array (including non-zero byteOffset slice) and ArrayBuffer.
  const crossUint8 = vm.runInNewContext(
    `(arr) => { const buf = new ArrayBuffer(arr.length + 6); const view = new Uint8Array(buf, 3, arr.length); view.set(arr); return view; }`,
  )(Array.from(payload));
  assert.equal(crossUint8 instanceof Uint8Array, false, 'sanity: cross-realm Uint8Array');
  const normUint8 = normalizeTextHookBytes(crossUint8);
  assert.ok(normUint8 instanceof Uint8Array);
  assert.deepEqual(normUint8, payload);
  // Mutating the caller buffer after normalization must not affect our clone.
  crossUint8[0] ^= 0xff;
  assert.equal(normUint8[0], payload[0]);

  const crossAB = vm.runInNewContext(
    `(arr) => { const buf = new ArrayBuffer(arr.length); new Uint8Array(buf).set(arr); return buf; }`,
  )(Array.from(payload));
  assert.equal(crossAB instanceof ArrayBuffer, false, 'sanity: cross-realm ArrayBuffer');
  const normAB = normalizeTextHookBytes(crossAB);
  assert.ok(normAB instanceof Uint8Array);
  assert.deepEqual(normAB, payload);

  const decoded = decodeTextHookBinary(normUint8);
  assert.equal(decoded.version, 1);
  assert.equal(decoded.fontPriority, true);
  assert.equal(decoded.speakers.get('アリス'), '爱丽丝');
  assert.equal(decoded.byId.get('ch01.cst\x0012'), '按脚本行覆盖');
  assert.equal(decoded.byText.get('おはよう'), '早上好');

  // Empty valid payloads: active depends on hasTextRules || fontPriority.
  const emptyInactive = NativeTextHook.parse(encodeTextHook({ fontPriority: false }));
  assert.equal(emptyInactive.fontPriority, false);
  assert.equal(emptyInactive.hasTextRules, false);
  assert.equal(emptyInactive.active, false);

  const emptyFontOnly = NativeTextHook.parse(encodeTextHook({ fontPriority: true }));
  assert.equal(emptyFontOnly.fontPriority, true);
  assert.equal(emptyFontOnly.hasTextRules, false);
  assert.equal(emptyFontOnly.active, true);

  // Invalid non-null types throw TypeError.
  for (const bad of ['RTXTTHK1', 42, true, {}, [1, 2, 3]]) {
    assert.throws(() => normalizeTextHookBytes(bad), TypeError);
    assert.throws(() => NativeTextHook.parse(bad), TypeError);
  }

  // Invalid binary payloads throw Error.
  assert.throws(() => NativeTextHook.parse(new Uint8Array(8)), /out of bounds/);

  const badMagic = payload.slice();
  badMagic[0] = 0x58;
  assert.throws(() => NativeTextHook.parse(badMagic), /invalid magic/);

  const badVersion = payload.slice();
  new DataView(badVersion.buffer).setUint32(8, 2, true);
  assert.throws(() => NativeTextHook.parse(badVersion), /unsupported version/);

  const trailing = Uint8Array.from([...payload, 0]);
  assert.throws(() => NativeTextHook.parse(trailing), /trailing bytes/);

  const truncated = payload.subarray(0, payload.length - 1);
  assert.throws(() => NativeTextHook.parse(truncated), /out of bounds|truncated/);

  const invalidUtf8 = encodeTextHook({ speakers: { a: 'b' } });
  invalidUtf8[invalidUtf8.length - 1] = 0xff;
  assert.throws(() => NativeTextHook.parse(invalidUtf8));
});

test('NativeTextHook resolves exact, CRLF, speaker brackets, control tags, ruby, segments, byId, and prevents double translation', () => {
  const hook = NativeTextHook.parse(
    encodeTextHook({
      fontPriority: true,
      speakers: { アリス: '爱丽丝', Shared: '说话人' },
      byId: { 'scene/a.cst\x005': '指定行译文', 9: '裸ID译文' },
      byText: {
        おはよう: '早上好',
        '元気？': '你好吗？',
        '一行目\n二行目': '第一行\n第二行',
        漢字を読む: '阅读汉字',
        Shared: '对话文本',
        First: 'Second',
        Second: 'DOUBLE_TRANSLATED',
      },
    }),
  );

  assert.equal(hook.resolveText('おはよう'), '早上好');
  assert.equal(hook.resolveText('Shared'), '对话文本');
  assert.equal(hook.resolveSpeaker('Shared'), '说话人');

  // \r\n normalization.
  assert.equal(hook.resolveText('一行目\r\n二行目'), '第一行\n第二行');

  // 【speaker】 wrapper + outer whitespace preservation.
  assert.equal(hook.resolveText('【アリス】'), '【爱丽丝】');
  assert.equal(hook.resolveText('　【アリス】  '), '　【爱丽丝】  ');
  assert.equal(hook.resolveSpeaker(' 【アリス】\n'), ' 【爱丽丝】\n');
  assert.equal(hook.resolveText('  おはよう\n'), '  早上好\n');

  // Outer CatSystem2 control tags preserved cleanly.
  assert.equal(
    hook.resolveText('\\c0xffffe2b0;\\f24;\\pcおはよう\\w100;\\@\\n'),
    '\\c0xffffe2b0;\\f24;\\pc早上好\\w100;\\@\\n',
  );
  assert.equal(hook.resolveText('\\cd0xff;【アリス】\\c;'), '\\cd0xff;【爱丽丝】\\c;');

  // Ruby-stripped fallback ([base/reading] -> base), while escaped \[ is untouched.
  assert.equal(hook.resolveText('\\f28;[漢字/かんじ]を読む\\@'), '\\f28;阅读汉字\\@');
  assert.equal(hook.resolveText('\\[漢字/かんじ]を読む'), null);

  // Segment split fallback on \@, \r, \n, \uffff with delimiter and per-segment tag preservation.
  assert.equal(hook.resolveText('おはよう\\@元気？'), '早上好\\@你好吗？');
  assert.equal(hook.resolveText('おはよう\\r\\n元気？'), '早上好\\r\\n你好吗？');
  assert.equal(
    hook.resolveText('\\c0xff;おはよう\\c;\\@\\c0x00;[漢字/かんじ]を読む\\c;'),
    '\\c0xff;早上好\\c;\\@\\c0x00;阅读汉字\\c;',
  );
  assert.equal(hook.resolveText('おはよう\\@未命中'), '早上好\\@未命中');
  assert.equal(hook.resolveText('未命中1\\@未命中2'), null);
  assert.equal(hook.resolveText('おはよう\uffff元気？'), '早上好\uffff你好吗？');

  // Optional byId resolution.
  assert.equal(hook.resolveText('未命中', { script: 'scene\\a.cst', line: 5 }), '指定行译文');
  assert.equal(hook.resolveText('未命中', { id: 9 }), '裸ID译文');

  // Double-translation guard via translatedOutputs.
  assert.equal(hook.resolveText('First'), 'Second');
  assert.equal(
    hook.resolveText('Second'),
    null,
    'previously emitted output must not translate again',
  );
  assert.equal(
    hook.resolveText('First'),
    'Second',
    'original source can still be translated again',
  );
});

test('CP932 JSTextWriter & JSNVTextWriter translate to Simplified Chinese Unicode rows, handle \\s, kinsoku, and opening-quote indent', async () => {
  const profile = 'sdk-4.01-engine-2.6.1.74';
  const hook = NativeTextHook.parse(
    encodeTextHook({
      fontPriority: true,
      speakers: { アリス: '爱丽丝' },
      byText: {
        おはよう: '这们说个没，测试简体中文',
        'A\\sB': '甲\\s乙',
        '「あいうえお。かきくけこ」': '“这是一段用来测试中文自动换行和引号缩进的句子。”',
        '「かきくけこ。」': '「中文角落引号换行测试句子。」',
        '\\r\\r本文テキスト': '\\r\\r这是小说模式正文内容',
      },
    }),
  );

  const glyphs = makeGlyphs(12, 24);
  const runtime = new JSTextRuntime({ profile }, { glyphs, textHook: hook });
  const writer = await runtime.create('cp932');
  try {
    // 1) CP932 -> Simplified Chinese (characters not representable in CP932!).
    const cfg = makeParserConfig(profile, 'cp932', { width: 320, height: 200, size: 24 });
    await writer.configure(cfg);
    await writer.appendEncoded(encodeCP932('おはよう'));
    await writer.draw(0xffffffff);
    assert.equal(extractText(writer.parser), '这们说个没，测试简体中文');
    const visible = writer.parser.rows.filter(textVisible);
    assert.ok(visible.length > 0);
    assert.ok(
      visible.every((r) => r[21] === 1),
      'CP932 translated characters must emit row[21] = 1 Unicode rows',
    );
    assert.equal(writer.parser.displaySpans.length, 0, 'displaySpans cleared for translated text');
    assert.ok(
      writer.frame().rgba.some((v, i) => i % 4 === 3 && v > 0),
      'translated Simplified Chinese must rasterize non-empty pixels',
    );

    // 2) \s in Unicode-scanned CP932 text emits 0x3000 with unicode=1 (NOT 0x8140!).
    await writer.clear();
    await writer.appendEncoded(encodeCP932('A\\sB'));
    await writer.parse();
    const spaceRow = writer.parser.rows.find((r) => r[1] === 0x3000);
    assert.ok(spaceRow, '\\s in Unicode text must emit 0x3000 ideographic space');
    assert.equal(spaceRow[21], 1, '\\s emitted 0x3000 must have row[21] = 1');
    assert.equal(
      writer.parser.rows.some((r) => r[1] === 0x8140),
      false,
      '\\s in Unicode text must NOT emit CP932 0x8140',
    );

    // 3) Chinese kinsoku + opening-quote indent for “ (0x201c) and 「 (0x300c) in CP932 mode!
    const wrapCfg = makeParserConfig(profile, 'cp932', {
      width: 192, // 192 - 24 = 168px wrap edge -> 7 fullwidth chars (168px)
      height: 300,
      size: 24,
      margin: [0, 0, 24, 0],
      move: [0, 8],
      profEnable: 1,
      indent: 1,
    });
    await writer.configure(wrapCfg);
    await writer.clear();
    await writer.appendEncoded(encodeCP932('「あいうえお。かきくけこ」'));
    const linesQuote = extractLines(writer.parser);
    assert.ok(linesQuote.length >= 2, 'long Chinese quote must wrap across multiple lines');
    assert.equal(
      linesQuote.join(''),
      '“这是一段用来测试中文自动换行和引号缩进的句子。”',
      'no characters lost when wrapping Chinese text in CP932 mode',
    );
    assert.ok(
      linesQuote.every((line) => !/^[。，、”」]/.test(line)),
      `gyoto-forbidden Chinese punctuation must not start a wrapped line: ${JSON.stringify(linesQuote)}`,
    );
    const line0First = writer.parser.rows.find((r) => textVisible(r) && r[8] === 0);
    const line1First = writer.parser.rows.find((r) => textVisible(r) && r[8] === 1);
    assert.equal(line0First[4], 0, 'first line starts at margin 0');
    assert.equal(
      line1First[4],
      24,
      'wrapped line under Unicode opening quote “ (0x201c) must indent by 1 glyph width',
    );

    // Also verify 「 (0x300c) opening-quote indent.
    await writer.clear();
    await writer.appendEncoded(encodeCP932('「かきくけこ。」'));
    const linesCorner = extractLines(writer.parser);
    assert.ok(linesCorner.length >= 2);
    const cornerLine1First = writer.parser.rows.find((r) => textVisible(r) && r[8] === 1);
    assert.equal(
      cornerLine1First[4],
      24,
      'wrapped line under Unicode opening quote 「 (0x300c) must indent by 1 glyph width',
    );
  } finally {
    await writer.close();
  }

  // 4) JSNVTextWriter primary (resolveText) + secondary (resolveSpeaker) in CP932 NV mode.
  const nvWriter = await runtime.create('nv');
  try {
    const nvCfg = nvTextConfig(profile, null, { utf8: false });
    await nvWriter.configure(nvCfg);
    await nvWriter.section();
    await nvWriter.appendEncoded(encodeCP932('\\r\\r本文テキスト'));
    await nvWriter.appendSecondaryEncoded(encodeCP932('アリス'));
    await nvWriter.parse();
    assert.equal(extractText(nvWriter.current()), '这是小说模式正文内容');
    assert.equal(extractText(nvWriter.current(true)), '爱丽丝');
    assert.ok(
      nvWriter
        .current()
        .rows.filter(textVisible)
        .every((r) => r[21] === 1),
    );
    assert.ok(
      nvWriter
        .current(true)
        .rows.filter(textVisible)
        .every((r) => r[21] === 1),
    );
  } finally {
    await nvWriter.close();
  }

  // 5) UTF-8 JSTextWriter translates UTF-8 -> UTF-8 cleanly.
  const utf8Runtime = new JSTextRuntime(
    { profile: 'nekopara-vol3-engine-2.6.1.76' },
    { glyphs, textHook: hook },
  );
  const utf8Writer = await utf8Runtime.create('utf8');
  try {
    await utf8Writer.configure(makeParserConfig('nekopara-vol3-engine-2.6.1.76', 'utf8'));
    const returned = await utf8Writer.appendEncoded(utf8Encoder.encode('おはよう'));
    assert.equal(returned, '这们说个没，测试简体中文');
    assert.equal(extractText(utf8Writer.parser), '这们说个没，测试简体中文');
  } finally {
    await utf8Writer.close();
  }
});

test('Sink 2: NativeLegacyTextTask translates CP932 to Unicode rows with 40-byte layout, raster decoding, and Unicode quote indent', async () => {
  const hook = NativeTextHook.parse(
    encodeTextHook({
      fontPriority: true,
      byText: {
        おはよう: '“这是旧版文本测试”',
      },
    }),
  );
  const glyphs = makeGlyphs(10, 20);
  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', {}, { glyphs, textHook: hook });
  try {
    const id = await world.objects.create({ kind: 8, parent: world.main.id, name: 'legacy' });
    const task = world.objects.objects.get(id).implementation;
    assert.ok(task instanceof NativeLegacyTextTask);

    // Configure kind-8 task (width=120, height=120, size=20, flag at offset 60 = 1).
    const cfg = new Uint8Array(world.legacyText.configurationBytes);
    const cv = new DataView(cfg.buffer);
    cv.setInt32(8, 120, true); // width (word 179)
    cv.setInt32(12, 120, true); // height (word 180)
    cv.setInt32(20, 1, true); // output enabled (word 182)
    cv.setInt32(24, 20, true); // font size (word 183)
    cv.setInt32(28, 10, true); // ruby size (word 184)
    cv.setInt32(60, 1, true); // init flag (word 192 -> maxRows set below)
    cv.setInt32(60, 256, true); // max rows (word 192)
    cv.setInt32(64, -1, true); // color (word 193)
    cv.setInt32(68, 0, true); // instant reveal (word 194 = 0)
    cv.setInt32(80, 1, true); // parse escapes (word 197)
    await task.message([world.main.id, 101, 0, 0], { payload: makeMemory(cfg) });
    // Enable opening-quote hanging indent (word 469 = 1 via message 120).
    await task.message([world.main.id, 120, 0, 1]);

    await task.message([world.main.id, 103, 0, 0], {
      payload: makeMemory(encodeCP932('おはよう')),
    });

    // Row wire layout must stay exactly 40 bytes per row.
    assert.equal(task.characters().length, task.text.rows.length * 40);
    // Opening quote “ (0x201c) triggers indent flag w(468) = 1!
    assert.equal(task.text.w(468), 1, 'Unicode opening quote “ must enable legacy indent flag');

    // Verify Unicode characters were rasterized via String.fromCharCode (no mojibake).
    const renderedChars = glyphs.rendered.map((entry) => entry.ch).join('');
    assert.equal(renderedChars, '“这是旧版文本测试”');

    // Verify LegacyTextState snapshot/restore preserves rowUnicode and supports 「 too.
    const snap = task.text.snapshot();
    const restored = new LegacyTextState('cp932');
    restored.restore(snap);
    assert.deepEqual(restored.rowUnicode, task.text.rowUnicode);
    restored.clear();
    restored.w(469, 1);
    restored.appendUnicode('「角括号测试」');
    assert.equal(restored.w(468), 1, 'Unicode opening quote 「 must enable legacy indent flag');
  } finally {
    await world.close();
  }
});

test('Sink 3: NativeDisplayLogs hooks before clean/wrap, wraps Unicode by CJK=2/ASCII=1 columns, and renders in CP932 LOGSTRING without double translation', async () => {
  const hook = NativeTextHook.parse(
    encodeTextHook({
      fontPriority: true,
      speakers: { アリス: '爱丽丝' },
      byText: {
        '\\c0xff;おはよう\\@元気？\\c;': '这是一段简体中文测试ABC123换行内容',
        // Deliberate trap: if LOGSTRING child tries to re-translate wrapped output, it would corrupt!
        '【爱丽丝】这是一段简体中文测试': 'DOUBLE_TRANSLATED_TRAP',
        这是一段简体中文测试ABC123换行内容: 'DOUBLE_TRANSLATED_TRAP_FULL',
      },
    }),
  );

  // 1) Unit test wrapDisplayLog in UTF-8 column-width mode:
  //    CJK = 2 cols, ASCII = 1 col; col = 12 fits "一二三四五六" (6 CJK = 12 cols) on line 0
  //    instead of wrapping early at 4 CJK (12 UTF-8 bytes)!
  const model = {
    config: { col: 12, prof: 0, nameindent: 0, dispName: 0, nameline: 0 },
  };
  const wrapped = wrapDisplayLog(
    utf8Encoder.encode('一二三四五六AB七八'),
    model,
    new Uint8Array(),
    0,
    false,
    'standard',
    utf8Encoder.encode('\u3000'),
    { utf8: true, translated: true },
  );
  assert.deepEqual(
    wrapped.map((r) => utf8Decoder.decode(r.first)),
    ['一二三四五六', 'AB七八'],
    'wrapDisplayLog Unicode mode must count CJK=2 and ASCII=1 columns, not 3-byte UTF-8 length',
  );
  assert.ok(wrapped.every((r) => r.utf8 === true && r.translated === true));

  // 2) Full NativeDisplayLogs.append() + ＠-aware speaker + CP932 FES LOGSTRING end-to-end.
  const glyphs = makeGlyphs(10, 20);
  const fesScript = [
    '#DEFINE',
    'PLANE pl',
    'LOGSTRING log',
    '#OBJECT VRAM POS SIZE PRI DISP PARENT',
    'log 0,0 0,0 100 0 pl',
    '#START',
    'next IDLE',
    '#IDLE',
    'break',
  ].join('\n');

  const world = await defaultFESWorld(
    'sdk-4.01-engine-2.6.1.74',
    { 'screen.fes': utf8Encoder.encode(fesScript) },
    { glyphs, textHook: hook },
  );
  try {
    const h = await loadDefaultFES(world);
    const logHandle = world.displayLogs.create(h.id);
    const logModel = world.displayLogs.get(logHandle);
    logModel.config.col = 30;
    logModel.config.dispName = 1;
    logModel.config.nameline = 0;
    logModel.config.nameindent = 0;

    // Speaker with ＠ prefix ("v01＠アリス") and tagged unsplit dialogue.
    world.displayLogs.append(
      logModel,
      encodeCP932('story'),
      0,
      encodeCP932('v01＠アリス'),
      encodeCP932('\\c0xff;おはよう\\@元気？\\c;'),
      false,
      false,
    );
    assert.ok(logModel.rows.length >= 2, 'long translated log entry wraps into multiple rows');
    const rowStrings = logModel.rows.map((r) => utf8Decoder.decode(r.first));
    assert.ok(
      rowStrings[0].includes('v01＠爱丽丝'),
      `expected ＠-aware speaker translation in row 0, got ${JSON.stringify(rowStrings)}`,
    );
    assert.ok(
      rowStrings.join('').includes('这是一段简体中文测试ABC123换行内容'),
      `expected translated full dialogue across wrapped rows, got ${JSON.stringify(rowStrings)}`,
    );
    assert.ok(logModel.rows.every((r) => r.utf8 === true && r.translated === true));

    // Drive CP932 LOGSTRING FES object with those translated rows.
    const logObj = h.instance.byKey.get('log');
    const fesLog = h.instance.runtime.logs.model(h.instance, logObj);
    fesLog.setCount(2);
    fesLog.setSize(320, 40);
    await fesLog.allocate();
    await fesLog.setDisplayPosition(0, 0, 0);
    await fesLog.setDisplayPosition(1, 0, 40);
    fesLog.bind(logHandle);
    await fesLog.display(1);
    await h.task.tick();
    await h.task.tick();

    const slot0Child = h.instance.runtime.logs.resolveChild(h.instance, logObj.slots[0].main);
    const slot0Task = world.graphics.get(slot0Child.nativeTaskID);
    const slot0Writer = await slot0Task.writer();
    const rendered0 = extractText(slot0Writer.parser);
    assert.equal(
      rendered0,
      rowStrings[0],
      'CP932 LOGSTRING child must render exact translated UTF-8 backlog row without mojibake or double translation',
    );
    assert.ok(
      slot0Writer.parser.rows.filter(textVisible).every((r) => r[21] === 1),
      'CP932 LOGSTRING child rows must be Unicode rows',
    );
    // Verify sourceEvents carries utf8Bytes & translated provenance for reconfigure replay.
    assert.equal(slot0Task.text.sourceEvents.at(-1).utf8Bytes, true);
    assert.equal(slot0Task.text.sourceEvents.at(-1).translated, true);
  } finally {
    await world.close();
  }

  // 3) NativeDisplayLogs.remake() translates remade UTF-8 log rows.
  const remakeFiles = {
    'story.cst': scene([
      [
        [32, 'おはよう'],
        [2, ''],
      ],
    ]),
    'story.cstl': translation(['ja', 'en'], [{ ja: ['', 'おはよう'], en: ['', 'Good morning'] }]),
  };
  const remakeHook = NativeTextHook.parse(
    encodeTextHook({
      byText: { おはよう: '重制后简体中文', 'Good morning': '早安英文对照' },
    }),
  );
  const remakeWorld = await dataWorld('nekopara-vol3-engine-2.6.1.76', remakeFiles, {
    glyphs,
    textHook: remakeHook,
  });
  try {
    remakeWorld.game.readCategory = (name, category) =>
      remakeWorld.game.read(
        category === 'scene' && !/\.[^/\\]+$/.test(name) ? name + '.cst' : name,
      );
    const handle = remakeWorld.displayLogs.create(remakeWorld.main.id);
    const m = remakeWorld.displayLogs.get(handle);
    remakeWorld.displayLogs.append(
      m,
      encodeCP932('story'),
      0,
      new Uint8Array(),
      encodeCP932('x'),
      false,
      false,
    );
    await remakeWorld.displayLogs.remake(m, 'ja', 'en');
    assert.equal(utf8Decoder.decode(m.rows[0].first), '重制后简体中文');
    assert.equal(utf8Decoder.decode(m.rows[0].second), '早安英文对照');
    assert.equal(m.rows[0].translated, true);
    assert.equal(m.rows[0].secondTranslated, true);
  } finally {
    await remakeWorld.close();
  }
});

test('Font priority: CanvasTextGlyphs priorityFamilies ordering, CatSystem2 options, and refreshTitle()', async () => {
  // 1) CanvasTextGlyphs priorityFamilies prepends non-generic ahead of primary & FIXED_TEXT_FAMILY,
  //    retaining primary, FIXED_TEXT_FAMILY, and sans-serif as fallbacks.
  const { ctx, canvas } = makeFakeCanvasContext();
  const ensured = [];
  const glyphs = new CanvasTextGlyphs({
    family: () => 'GameCustomFont',
    priorityFamilies: () => ['Noto Sans CJK SC', 'sans-serif', 'Microsoft YaHei'],
    fallbackFamilies: () => ['FallbackExtra', 'sans-serif'],
    ensureFamily: async (name) => {
      ensured.push(name);
    },
    canvas: () => canvas,
  });
  glyphs.prepare({ face: 'GameFace', height: -24, weight: 400 });
  assert.equal(
    ctx.font,
    `400 24px "Noto Sans CJK SC", "Microsoft YaHei", "GameCustomFont", "FallbackExtra", "${FIXED_TEXT_FAMILY}", sans-serif`,
  );
  await glyphs.ensureFont('GameFace');
  assert.equal(ensured[0], 'Noto Sans CJK SC');
  assert.ok(ensured.includes('GameFace'));

  // 2) CatSystem2 constructor accepts cross-realm textHook, rejects invalid non-null types,
  //    and yields priorityFamilies when overlayFontName is set.
  const hookBytes = encodeTextHook({ fontPriority: true, byText: { TitleJP: '中文标题' } });
  const crossHookBytes = vm.runInNewContext(`(arr) => new Uint8Array(arr)`)(Array.from(hookBytes));
  const dummyCanvas = {
    width: 0,
    height: 0,
    hidden: true,
    getContext: () => ({
      fillStyle: '',
      fillRect() {},
      clearRect() {},
      drawImage() {},
    }),
  };
  const dummyGame = { width: 800, height: 600, overlayFontName: undefined };
  const engine = new CatSystem2({
    game: dummyGame,
    canvas: dummyCanvas,
    audioContext: { state: 'suspended' },
    textHook: crossHookBytes,
  });
  assert.ok(engine.textHook instanceof NativeTextHook);
  assert.equal(engine.textHook.fontPriority, true);
  const priority = engine.textGlyphPriorityFamilies();
  assert.ok(priority.includes(CJK_TEXT_FALLBACKS.gbk[0]));
  assert.ok(priority.includes(CJK_TEXT_FALLBACKS.big5[0]));
  assert.ok(!priority.includes(FIXED_TEXT_FAMILY));
  assert.ok(!priority.includes('sans-serif'));

  // Overlay font takes precedence over textHook fontPriority.
  dummyGame.overlayFontName = 'UserOverlayFont';
  assert.deepEqual(engine.textGlyphPriorityFamilies(), []);

  // Invalid textHook throws TypeError.
  assert.throws(
    () =>
      new CatSystem2({
        game: dummyGame,
        canvas: dummyCanvas,
        audioContext: { state: 'suspended' },
        textHook: 'not-bytes',
      }),
    TypeError,
  );

  // 3) NativeWorld.refreshTitle() resolves title via textHook.
  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', {}, { textHook: hookBytes });
  try {
    world.configuration.fields.application.title = 'TitleJP';
    assert.equal(world.refreshTitle(), '中文标题');
  } finally {
    await world.close();
  }
});

test('FreeType backend: fontPriority forces Canvas2D without mutating config; fontPriority=false falls back per-glyph on missing glyph', () => {
  const profile = 'nekopara-vol3-engine-2.6.1.76';

  // Case A: fontPriority === true forces backend = 0 in font() / rasterFont() without mutating config.
  const priorityHook = NativeTextHook.parse(encodeTextHook({ fontPriority: true }));
  const canvasTracker = makeGlyphs(12, 24);
  let ftAdvanceCalls = 0,
    ftGlyphCalls = 0;
  const ftGlyphs = {
    ...canvasTracker,
    advance: () => {
      ftAdvanceCalls++;
      return 24;
    },
    glyphNative: () => {
      ftGlyphCalls++;
      return null;
    },
  };
  const cfg = makeParserConfig(profile, 'utf8', {
    width: 320,
    height: 120,
    size: 24,
    backend: 1,
    face: 'jp_only.ttf',
  });
  const cfgCopy = cfg.slice();
  const priorityParser = new NativeTextParser({
    profile,
    mode: 'utf8',
    glyphs: ftGlyphs,
    textHook: priorityHook,
    config: cfg,
  });
  priorityParser.appendText('这');
  priorityParser.parse();
  const row = priorityParser.rows.find(textVisible);
  assert.equal(priorityParser.font(row).backend, 0, 'fontPriority forces backend=0 in font()');
  assert.equal(
    priorityParser.rasterFont(row).backend,
    0,
    'fontPriority forces backend=0 in rasterFont()',
  );
  assert.deepEqual(priorityParser.config, cfgCopy, 'binary config buffer must NOT be mutated');
  assert.equal(ftAdvanceCalls, 0, 'FreeType advance must be bypassed when fontPriority=true');
  assert.ok(row[6] > 0, 'Canvas2D width must be non-zero');
  const shapeA = rasterTextGlyph(priorityParser, row);
  assert.equal(ftGlyphCalls, 0, 'FreeType glyphNative must be bypassed when fontPriority=true');
  assert.ok(shapeA.width > 0 && shapeA.height > 0, 'Canvas2D raster must produce visible glyph');

  // Case B: active === true with fontPriority === false uses FreeType for present glyphs
  // and falls back per-glyph to Canvas2D when advance() === 0 or glyphNative() === null.
  const fallbackHook = NativeTextHook.parse(
    encodeTextHook({ fontPriority: false, byText: { a: '这' } }),
  );
  const canvasTrackerB = makeGlyphs(12, 24);
  const ftPresentCode = 'A'.charCodeAt(0);
  const ftGlyphsB = {
    ...canvasTrackerB,
    advance: (_font, code) => (code === ftPresentCode ? 15 : 0),
    glyphNative: (_font, code) =>
      code === ftPresentCode
        ? {
            width: 10,
            height: 18,
            originX: 1,
            originY: 16,
            advanceX: 15,
            alpha: new Uint8Array(180).fill(255),
          }
        : null,
  };
  const fallbackParser = new NativeTextParser({
    profile,
    mode: 'utf8',
    glyphs: ftGlyphsB,
    textHook: fallbackHook,
    config: cfg,
  });
  fallbackParser.appendText('A 这');
  fallbackParser.parse();
  const [rowA, rowSpace, rowMissing] = fallbackParser.rows.filter(textVisible);
  assert.equal(fallbackParser.font(rowA).backend, 1, 'fontPriority=false preserves backend=1');
  assert.equal(rowA[6], 15, 'present FreeType glyph uses FreeType advance');
  assert.equal(rowSpace[6], 0, 'space keeps FreeType advance without Canvas2D fallback');
  assert.equal(
    rowMissing[6],
    24,
    'missing visible non-space glyph falls back to Canvas2D width measurement',
  );

  const shapePresent = rasterTextGlyph(fallbackParser, rowA);
  assert.ok(shapePresent.width > 0);
  assert.equal(
    canvasTrackerB.rendered.some((e) => e.ch === 'A'),
    false,
    'present FreeType glyph must not call Canvas2D glyph()',
  );

  const shapeSpace = rasterTextGlyph(fallbackParser, rowSpace);
  assert.equal(shapeSpace.width, 0, 'space must not trigger Canvas2D missing-glyph fallback');

  const shapeMissing = rasterTextGlyph(fallbackParser, rowMissing);
  assert.ok(shapeMissing.width > 0 && shapeMissing.height > 0);
  assert.equal(
    canvasTrackerB.rendered.some((e) => e.ch === '这'),
    true,
    'missing FreeType glyph must fall back per-glyph to Canvas2D glyph()',
  );

  // Verify prototype integrity: no own method monkey-patching on text classes.
  assert.equal(Object.hasOwn(priorityParser, 'appendUnicodeText'), false);
  assert.equal(Object.hasOwn(priorityParser, 'measureCanvasWidth'), false);
  assert.equal(Object.hasOwn(priorityParser, 'isSpaceRecord'), false);
  assert.equal(typeof nativeTextPublicationWriter, 'function');
});

test('CP932 displaySpans, parser snapshot/restore, NV8 full CR scan, and NativeWorld checkpoint preserve TextHook cleanly', async () => {
  const hookBytes = encodeTextHook({
    fontPriority: true,
    speakers: { アリス: '爱丽丝' },
    byText: {
      猫テスト: '混合编码译文',
      '\\r\\r\\pcCentered JP': '\\r\\r\\pc居中中文',
      おはよう: '早上好',
    },
  });
  const hook = NativeTextHook.parse(hookBytes);
  const glyphs = makeGlyphs(12, 24);

  // 1) CP932/GBK mixed displaySpans decode cleanly before TextHook and clear displaySpans on match.
  const gbkRuntime = new JSTextRuntime(
    { profile: 'sdk-4.01-engine-2.6.1.74' },
    { glyphs, narrowEncoding: 'gbk', textHook: hook },
  );
  const gbkWriter = await gbkRuntime.create('cp932');
  try {
    await gbkWriter.configure(makeParserConfig('sdk-4.01-engine-2.6.1.74', 'cp932'));
    // GBK '猫' (0xC3 0xA8) + CP932 'テスト' (displaySpan offset=2, length=6).
    const cp932Tail = encodeCP932('テスト');
    const mixedBytes = Uint8Array.of(0xc3, 0xa8, ...cp932Tail);
    await gbkWriter.appendEncoded(mixedBytes, [
      { offset: 2, length: cp932Tail.length, encoding: 'cp932' },
    ]);
    assert.equal(extractText(gbkWriter.parser), '混合编码译文');
    assert.equal(gbkWriter.parser.displaySpans.length, 0);
    assert.ok(gbkWriter.parser.rows.filter(textVisible).every((r) => r[21] === 1));

    // Parser snapshot/restore preserves Unicode units and does NOT serialize textHook.
    const parserSnap = gbkWriter.parser.snapshot();
    assert.equal(
      'textHook' in parserSnap,
      false,
      'textHook must not be serialized in parser snapshot',
    );
    const restoredParser = gbkWriter.newParser();
    restoredParser.restore(parserSnap);
    restoredParser.reflow();
    assert.equal(extractText(restoredParser), '混合编码译文');
    assert.ok(restoredParser.rows.filter(textVisible).every((r) => r[21] === 1));
  } finally {
    await gbkWriter.close();
  }

  // 2) NV8 (2.6.1.90 nv8FullCRScan) translates primary + speaker and preserves \r count.
  const nv8Runtime = new JSTextRuntime(
    { profile: 'amakano2-engine-2.6.1.90' },
    { glyphs, textHook: hook },
  );
  const nv8Writer = await nv8Runtime.create('nv8');
  try {
    await nv8Writer.configure(nvTextConfig('amakano2-engine-2.6.1.90', null, { utf8: true }));
    await nv8Writer.section();
    await nv8Writer.appendEncoded(utf8Encoder.encode('\\r\\r\\pcCentered JP'));
    await nv8Writer.appendSecondaryEncoded(utf8Encoder.encode('アリス'));
    await nv8Writer.parse();
    assert.equal(extractText(nv8Writer.current()), '居中中文');
    assert.equal(extractText(nv8Writer.current(true)), '爱丽丝');
    assert.equal(
      nv8Writer.current(true).rows.filter((r) => r[1] === 0).length,
      3,
      'nv8FullCRScan crCount (1 + 2 \\r) must still emit 3 newlines before speaker',
    );
  } finally {
    await nv8Writer.close();
  }

  // 3) NativeWorld checkpoint snapshot does not serialize textHook, and a restored world retains textHook.
  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', {}, { glyphs, textHook: hookBytes });
  try {
    const snap = world.snapshot();
    assert.equal('textHook' in snap, false, 'NativeWorld snapshot must not serialize textHook');
    assert.equal(
      'textHook' in snap.text,
      false,
      'NativeTextService snapshot must not serialize textHook',
    );
    const restored = await dataWorld(
      'sdk-4.01-engine-2.6.1.74',
      {},
      { initialize: false, glyphs, textHook: hookBytes },
    );
    try {
      await restored.restore(snap);
      assert.ok(restored.textHook instanceof NativeTextHook);
      assert.equal(restored.text.textHook, restored.textHook);
      assert.equal(restored.displayLogs.textHook, restored.textHook);
      assert.equal(restored.legacyText.textHook, restored.textHook);
    } finally {
      await restored.close();
    }
  } finally {
    await world.close();
  }
});

test('Issue #55: invalid UTF-8 in key or value across speakers/byId/byText throws RTXTTHK1-prefixed Error with cause', () => {
  const sectionLabels = ['speakers', 'byId', 'byText'];
  const badSamples = [
    Uint8Array.of(0xff),
    Uint8Array.of(0xe3, 0x81), // truncated 3-byte sequence
    Uint8Array.of(0x80), // lone continuation byte
    Uint8Array.of(0xc0, 0xaf), // overlong encoding
    Uint8Array.of(0xed, 0xa0, 0x80), // UTF-16 surrogate
  ];
  for (let s = 0; s < sectionLabels.length; s++) {
    const label = sectionLabels[s];
    for (const field of ['key', 'value']) {
      for (const badBytes of badSamples) {
        const sections = [[], [], []];
        // Put one valid entry at index 0, and the malformed entry at index 1 to verify index reporting.
        sections[s].push([utf8Encoder.encode('ok'), utf8Encoder.encode('正常')]);
        sections[s].push(
          field === 'key'
            ? [badBytes, utf8Encoder.encode('値')]
            : [utf8Encoder.encode('鍵'), badBytes],
        );
        const raw = encodeRawTextHookSections(sections);
        const expectedPattern = new RegExp(`^RTXTTHK1 ${label}\\[1\\] ${field} is invalid UTF-8$`);
        assert.throws(
          () => decodeTextHookBinary(raw),
          (err) => {
            assert.ok(err instanceof Error);
            assert.equal(err.name, 'Error');
            assert.match(err.message, expectedPattern);
            assert.ok(err.cause instanceof TypeError, 'original TextDecoder TypeError preserved');
            return true;
          },
        );
        assert.throws(() => NativeTextHook.parse(raw), { name: 'Error', message: expectedPattern });
      }
    }
  }
});

test('Issue #53: strict fail-fast rejects every malformed RTXTTHK1 table across decode, parse, CatSystem2, and NativeWorld', () => {
  const valid = encodeTextHook({
    speakers: { アリス: '爱丽丝' },
    byId: { '01_01.cst\x000:1': '按坐标译文' },
    byText: { おはよう: '早上好' },
  });

  const makeCountOverflow = () => {
    const buf = encodeTextHook();
    new DataView(buf.buffer).setUint32(16, 2_000_001, true);
    return buf;
  };
  const makeKeyLenOverflow = () => {
    const buf = new Uint8Array(32);
    buf.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
    const v = new DataView(buf.buffer);
    v.setUint32(8, TEXT_HOOK_VERSION, true);
    v.setUint32(16, 1, true); // 1 speaker
    v.setUint32(20, 1024 * 1024 + 1, true); // keyLen > MAX_STRING_BYTES
    return buf;
  };
  const makeValLenOverflow = () => {
    const buf = new Uint8Array(36);
    buf.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
    const v = new DataView(buf.buffer);
    v.setUint32(8, TEXT_HOOK_VERSION, true);
    v.setUint32(16, 1, true); // 1 speaker
    v.setUint32(20, 1, true); // keyLen = 1
    buf[24] = 0x61; // 'a'
    v.setUint32(25, 1024 * 1024 + 1, true); // valLen > MAX_STRING_BYTES
    return buf;
  };
  const makeTruncatedSectionCount = () => {
    // 28 bytes: header(16) + speakers count=1(4) + keyLen=1(4) + 'a'(1) + valLen=0(4) -> truncated before byId count
    const buf = encodeTextHook({ speakers: { a: '' } });
    return buf.subarray(0, buf.length - 2);
  };
  const makeBadMagic = () => {
    const buf = valid.slice();
    buf[0] = 0x58;
    return buf;
  };
  const makeBadVersion = () => {
    const buf = valid.slice();
    new DataView(buf.buffer).setUint32(8, 99, true);
    return buf;
  };
  const makeBadUtf8 = () =>
    encodeRawTextHookSections([[], [], [[utf8Encoder.encode('k'), Uint8Array.of(0xfe, 0xff)]]]);

  const malformedBuffers = [
    ['empty 0-byte Uint8Array', new Uint8Array(0), /^RTXTTHK1 payload size 0 is out of bounds$/],
    ['too short 12 bytes', new Uint8Array(12), /^RTXTTHK1 payload size 12 is out of bounds$/],
    ['too short 27 bytes', new Uint8Array(27), /^RTXTTHK1 payload size 27 is out of bounds$/],
    ['bad magic', makeBadMagic(), /^RTXTTHK1 has invalid magic$/],
    ['bad version', makeBadVersion(), /^RTXTTHK1 unsupported version 99$/],
    [
      'count overflow',
      makeCountOverflow(),
      /^RTXTTHK1 speakers entry count 2000001 exceeds limit$/,
    ],
    [
      'key length overflow',
      makeKeyLenOverflow(),
      /^RTXTTHK1 speakers\[0\] key length .* out of bounds$/,
    ],
    [
      'value length overflow',
      makeValLenOverflow(),
      /^RTXTTHK1 speakers\[0\] value length .* out of bounds$/,
    ],
    [
      'truncated payload',
      valid.subarray(0, valid.length - 1),
      /^RTXTTHK1 .* (out of bounds|truncated)/,
    ],
    ['truncated section count', makeTruncatedSectionCount(), /^RTXTTHK1 truncated reading /],
    ['bad UTF-8 value', makeBadUtf8(), /^RTXTTHK1 byText\[0\] value is invalid UTF-8$/],
    ['trailing bytes', Uint8Array.from([...valid, 0, 1]), /^RTXTTHK1 has 2 trailing bytes$/],
  ];

  const dummyCanvas = {
    width: 0,
    height: 0,
    hidden: true,
    getContext: () => ({ fillStyle: '', fillRect() {}, clearRect() {}, drawImage() {} }),
  };
  const dummyGame = { width: 800, height: 600 };

  for (const [label, bytes, rx] of malformedBuffers) {
    const expected = { name: 'Error', message: rx };
    assert.throws(() => decodeTextHookBinary(bytes), expected, `decodeTextHookBinary: ${label}`);
    assert.throws(() => NativeTextHook.parse(bytes), expected, `NativeTextHook.parse: ${label}`);
    assert.throws(
      () => NativeTextHook.parse(bytes.slice().buffer),
      expected,
      `ArrayBuffer: ${label}`,
    );
    assert.throws(
      () =>
        new CatSystem2({
          game: dummyGame,
          canvas: dummyCanvas,
          audioContext: { state: 'suspended' },
          textHook: bytes,
        }),
      expected,
      `new CatSystem2: ${label}`,
    );
    assert.throws(
      () => new NativeWorld({ textHook: bytes }),
      expected,
      `new NativeWorld: ${label}`,
    );
  }

  // Non-buffer JS types fail fast with TypeError carrying RTXTTHK1 prefix.
  for (const bad of ['RTXTTHK1', 123, true, {}, [0x52, 0x54]]) {
    assert.throws(
      () => normalizeTextHookBytes(bad),
      (err) => err instanceof TypeError && /^RTXTTHK1/.test(err.message),
    );
    assert.throws(
      () => decodeTextHookBinary(bad),
      (err) => err instanceof TypeError && /^RTXTTHK1/.test(err.message),
    );
    assert.throws(
      () => NativeTextHook.parse(bad),
      (err) => err instanceof TypeError && /^RTXTTHK1/.test(err.message),
    );
    assert.throws(
      () =>
        new CatSystem2({
          game: dummyGame,
          canvas: dummyCanvas,
          audioContext: { state: 'suspended' },
          textHook: bad,
        }),
      (err) => err instanceof TypeError && /^RTXTTHK1/.test(err.message),
    );
    assert.throws(
      () => new NativeWorld({ textHook: bad }),
      (err) => err instanceof TypeError && /^RTXTTHK1/.test(err.message),
    );
  }
});

test('Issue #54: collision-safe byId lookup contract and coordinate priority', () => {
  const hook = NativeTextHook.parse(
    encodeTextHook({
      byId: {
        // MTool single-file bare integer keys MUST NOT match CST records with script provenance.
        0: 'WRONG_MTOOL_0',
        1: 'WRONG_MTOOL_1',
        9: 'WRONG_MTOOL_9',
        54: 'WRONG_MTOOL_54',
        500: 'WRONG_MTOOL_500',
        // GalTransl .json keys MUST NOT match CST records from 01_01.cst.
        '01_01.json\x000': 'WRONG_GALTRANSL_BLOCK',
        '01_01.json\x001': 'WRONG_GALTRANSL_LINE',
        '01_01.json\x009': 'WRONG_GALTRANSL_9',
        '01_01.json\x009:2': 'WRONG_GALTRANSL_9_2',
        '01_01.json\x00500': 'WRONG_GALTRANSL_500',
        '01_01.json\x000:54': 'WRONG_GALTRANSL_COORD',
        '01_01.json\x0054': 'WRONG_GALTRANSL_ENTRY',
        // Valid CST keys at varying specificity.
        '01_01.cst\x000:54': '精确块行坐标',
        '01_01.cst\x0054': '偏移表序号坐标',
        '01_01.cst\x000': '单句块坐标',
        '01_01.cst\x001:0': '块1行0',
        '01_01.cst\x001:1': '块1行1',
        '01_01.cst\x001': '不应命中多句块',
        '01_01.cst\x005:19': '说话人精确坐标',
        '01_01.cst\x005': '块5对白不应串到说话人',
        '01_01.cst\x0077': '仅偏移表条目命中',
        'marker_scene\x002:0': '文件标记命中',
      },
    }),
  );

  // 1) Coordinate priority: block:line > entry > block.
  assert.equal(
    hook.resolveText('原文A', {
      script: '01_01', // extensionless script still matches 01_01.cst!
      block: 0,
      line: 54,
      entry: 54,
      kind: 0x20,
      singleDialogueInBlock: true,
    }),
    '精确块行坐标',
  );
  // Falls back to entry when block:line is absent.
  assert.equal(
    hook.resolveText('原文B', {
      script: 'scene\\01_01.CST',
      block: 3,
      line: 2,
      entry: 77,
      kind: 0x20,
      singleDialogueInBlock: true,
    }),
    '仅偏移表条目命中',
  );
  // Falls back to block ONLY when singleDialogueInBlock is true (or line == null).
  assert.equal(
    hook.resolveText('原文C', {
      script: '01_01.cst',
      block: 0,
      line: 99,
      entry: 999,
      kind: 0x20,
      singleDialogueInBlock: true,
    }),
    '单句块坐标',
  );
  assert.equal(
    hook.resolveText('原文D', {
      script: '01_01.cst',
      block: 1,
      line: 2, // not in byId; multi-dialogue block must NOT fall back to 01_01.cst\01!
      entry: 998,
      kind: 0x20,
      singleDialogueInBlock: false,
    }),
    null,
  );
  // Speaker lookup resolves 0x21 block:line, NEVER collides with block dialogue key!
  assert.equal(
    hook.resolveSpeaker('洋輔', {
      script: '01_01.cst',
      block: 5,
      line: 19,
      entry: 112,
      kind: 0x21,
      singleDialogueInBlock: false,
    }),
    '说话人精确坐标',
  );
  assert.equal(
    hook.resolveSpeaker('洋輔', {
      script: '01_01.cst',
      block: 5,
      kind: 0x21,
    }),
    null,
    'speaker lookup must NEVER match bare script\\0block dialogue key',
  );
  assert.equal(
    hook.resolveSpeaker('洋輔', {
      script: '01_01.cst',
      block: 0,
      line: 0,
      entry: 0,
      kind: 0x21,
      singleDialogueInBlock: false,
    }),
    null,
    'speaker at block=0,line=0,entry=0 must NEVER collide with bare block-0 dialogue key script\\00',
  );
  // fileMarker fallback works when script does not match.
  assert.equal(
    hook.resolveText('原文E', {
      script: 'unknown.cst',
      fileMarker: 'marker_scene.cst',
      block: 2,
      line: 0,
      entry: 200,
      kind: 0x20,
    }),
    '文件标记命中',
  );
  // Collision safety: no CST key for block 9 / entry 500 -> MUST NOT match MTool "9"/"500" or GalTransl ".json".
  assert.equal(
    hook.resolveText('未收录原文', {
      script: '01_01.cst',
      block: 9,
      line: 2,
      entry: 500,
      kind: 0x20,
      singleDialogueInBlock: true,
    }),
    null,
  );
  assert.equal(
    hook.resolveText('空脚本名', {
      script: '',
      block: 0,
      line: 1,
      entry: 1,
      kind: 0x20,
    }),
    null,
  );
  // Direct caller API ({ id } and bare { line }) remains 100% intact.
  assert.equal(hook.resolveText('直接ID', { id: 54 }), 'WRONG_MTOOL_54');
  assert.equal(hook.resolveText('直接行号', { line: 1 }), 'WRONG_MTOOL_1');
});

test('Issue #54: end-to-end CST provenance through 0x147/0xde/0x40d -> 0x114/0x115/0x116 -> FES STRING & NVSTRING, 0x266, Legacy, DisplayLogs, and clean checkpoints', async () => {
  const cstBytes = scene([
    [
      [0x21, 'アリス'],
      [0x20, 'はい'],
      [0x02, ''],
    ],
    [
      [0x21, 'アリス'],
      [0x20, 'はい'],
      [0x02, ''],
    ],
    [
      [0x20, '一行目'],
      [0x20, '一行目'],
      [0x02, ''],
    ],
    [
      [0x20, '変数$str50入り'],
      [0x02, ''],
    ],
  ]);

  // Pure byId table — empty byText AND empty speakers!
  const hookBytes = encodeTextHook({
    fontPriority: true,
    byId: {
      '01_01.cst\x000:0': '爱丽丝（序章）',
      '01_01.cst\x000:1': '好的，明白了。',
      '01_01.cst\x001:0': '爱丽丝（回想）',
      '01_01.cst\x001:1': '是的，没错。',
      '01_01.cst\x002:0': '第一行相同原文',
      '01_01.cst\x002:1': '第二行不同译文',
      '01_01.cst\x003:0': '展开后的变量句子',
      // Collision traps that MUST NOT fire:
      0: 'WRONG_MTOOL_0',
      1: 'WRONG_MTOOL_1',
      '01_01.json\x000:1': 'WRONG_GALTRANSL',
    },
  });

  const fesScript = [
    '#DEFINE',
    'PLANE pl',
    'STRING msg',
    'STRING namebox',
    'NVSTRING nv',
    '#OBJECT VRAM POS SIZE PRI DISP PARENT DIV',
    'msg 0,0 0,0 320,120 100 1 pl',
    'namebox 0,128 0,128 200,60 100 1 pl',
    'nv 0,200 0,200 320,160 100 1 pl 120',
    '#START',
    'nv insert',
    'next IDLE',
    '#IDLE',
    'break',
    '#SHOW_ONE',
    'msg str $str1000',
    'namebox str 【$str1001】',
    'nv insert',
    'nv name \\pr$str1001',
    'nv apend $str1000',
    'break',
    '#SHOW_TWO_BATCH',
    'msg clear',
    'msg apend $str1000',
    'msg apend $str1002',
    'break',
  ].join('\n');

  const glyphs = makeGlyphs(12, 24);
  const world = await defaultFESWorld(
    'sdk-4.01-engine-2.6.1.74',
    {
      'screen.fes': encodeCP932(fesScript),
      '01_01.cst': cstBytes,
    },
    { glyphs, textHook: hookBytes },
  );
  try {
    const h = await loadDefaultFES(world);
    const main = world.main;
    const m = main.machine;
    const call = (id, args) =>
      world.runtime.native('main', id, args, m, main, world.runtime.scheduler);
    const bank = world.runtime.stringBank(main, true);
    // Share the script string bank with the loaded FES task (same as native spawnFES).
    world.objects.objects.get(h.id).context.stringBank = main.context.stringBank;
    // Also initialize task-implicit sceneData (0xdb) and direct sceneData handle (0x143).
    await call(0xdb, []);
    const handle = (await call(0x143, [])).value;
    m.writeString('01_01', 256); // extensionless load!
    assert.equal((await call(0x145, [handle, 256])).value, 1);
    assert.equal((await call(0xdc, [256])).value, 1);
    assert.equal(world.runtime.handles.get(handle, 'scene-data').reader.sourceName, '01_01');

    // 1) Read block 0 line 0 (speaker "アリス") & line 1 (dialogue "はい") via 0x147 -> copy via stack -> 0x114.
    assert.ok((await call(0x147, [handle, 512, 0, 1])).value > 0);
    // Simulate KCS strcpy to another address (640) before 0x114!
    const rawLine01 = m.bytes(512, encodeCP932('はい').length + 1).slice();
    m.bytes(640, rawLine01.length).set(rawLine01);
    await call(0x114, [1000, 640]);
    // Read speaker via implicit 0xde -> 0x114.
    assert.ok((await call(0xde, [768, 0, 0])).value > 0);
    await call(0x114, [1001, 768]);
    // Verify 0x115 round-trip back into machine memory preserves provenance.
    assert.equal((await call(0x115, [1000, 896])).value, 1);
    await call(0x114, [1003, 896]);
    assert.equal(bank.getTextSource(1003)?.block, 0);
    assert.equal(bank.getTextSource(1003)?.line, 1);

    const drain = async (ticks = 8) => {
      for (let i = 0; i < ticks; i++) await h.task.tick();
    };
    await drain(2);
    // Run FES #SHOW_ONE: `msg str $str1000`, `namebox str 【$str1001】`, `nv name \pr$str1001`, `nv apend $str1000`.
    h.instance.invoke('SHOW_ONE');
    await drain(8);

    const msgObj = h.instance.byKey.get('msg');
    const nameObj = h.instance.byKey.get('namebox');
    const nvObj = h.instance.byKey.get('nv');
    const msgTask = world.graphics.get(msgObj.nativeTaskID);
    const nameTask = world.graphics.get(nameObj.nativeTaskID);
    const nvTask = world.graphics.get(nvObj.nativeTaskID);

    assert.equal(extractText((await msgTask.writer()).parser), '好的，明白了。');
    assert.equal(
      extractText((await nameTask.writer()).parser),
      '【爱丽丝（序章）】',
      'FES 【$str1001】 wrapper must be preserved around byId speaker hit',
    );
    assert.equal(extractText((await nvTask.writer()).current()), '好的，明白了。');
    assert.equal(extractText((await nvTask.writer()).current(true)), '爱丽丝（序章）');

    // 2) Now load block 1 with IDENTICAL Japanese speaker "アリス" & dialogue "はい" -> DIFFERENT Chinese!
    assert.ok((await call(0x147, [handle, 512, 1, 1])).value > 0);
    await call(0x114, [1000, 512]);
    assert.ok((await call(0x147, [handle, 768, 1, 0])).value > 0);
    await call(0x114, [1001, 768]);
    h.instance.invoke('SHOW_ONE');
    await drain(8);
    assert.equal(
      extractText((await msgTask.writer()).parser),
      '是的，没错。',
      'identical Japanese text at (1,1) must disambiguate from (0,1) via byId',
    );
    assert.equal(
      extractText((await nameTask.writer()).parser),
      '【爱丽丝（回想）】',
      'identical Japanese speaker at (1,0) must disambiguate from (0,0) via byId',
    );

    // 3) Multi-line batched `apend` before a single drive(): two identical "一行目" lines at (2,0) & (2,1).
    assert.ok((await call(0x147, [handle, 512, 2, 0])).value > 0);
    await call(0x114, [1000, 512]);
    assert.ok((await call(0x147, [handle, 576, 2, 1])).value > 0);
    await call(0x114, [1002, 576]);
    h.instance.invoke('SHOW_TWO_BATCH');
    await drain(6);
    assert.equal(
      extractText((await msgTask.writer()).parser),
      '第一行相同原文第二行不同译文',
      'batched multi-line apend must resolve each span independently via its CST byId coordinate',
    );

    // 4) In-place 0x116 expansion on CST text containing `$str50` preserves CST provenance!
    bank.set(50, '太郎');
    assert.ok((await call(0x147, [handle, 512, 3, 0])).value > 0);
    await call(0x116, [512]); // expands "変数$str50入り" -> "変数太郎入り" in place
    await call(0x114, [1000, 512]);
    h.instance.invoke('SHOW_ONE');
    await drain(8);
    assert.equal(extractText((await msgTask.writer()).parser), '展开后的变量句子');

    // 5) Direct 0x266 text append resolves via machine provenance!
    const directTextID = await world.objects.create({ kind: 48, parent: main.id, name: 'direct' });
    const directTask = world.graphics.get(directTextID);
    const defaultPkt = await (await world.text.runtime()).defaultPacket('cp932');
    m.bytes(2048, defaultPkt.length).set(defaultPkt);
    await nativeText(0x264, [directTextID, 2048], m, main, world);
    assert.ok((await call(0x147, [handle, 512, 1, 1])).value > 0);
    await nativeText(0x266, [directTextID, 512], m, main, world);
    assert.equal(
      extractText((await directTask.writer()).parser),
      '是的，没错。',
      '0x266 direct append must resolve via machine CST provenance',
    );

    // 6) NativeLegacyTextTask resolves via 0x7c AND direct message 103!
    const legacyID = await world.objects.create({ kind: 8, parent: main.id, name: 'legacy' });
    const legacyTask = world.objects.objects.get(legacyID).implementation;
    const lcfg = new Uint8Array(world.legacyText.configurationBytes);
    const lcv = new DataView(lcfg.buffer);
    lcv.setInt32(8, 240, true);
    lcv.setInt32(12, 120, true);
    lcv.setInt32(20, 1, true);
    lcv.setInt32(24, 20, true);
    lcv.setInt32(28, 10, true);
    lcv.setInt32(60, 256, true);
    lcv.setInt32(64, -1, true);
    lcv.setInt32(80, 1, true);
    await legacyTask.message([main.id, 101, 0, 0], { payload: makeMemory(lcfg) });
    glyphs.rendered.length = 0;
    assert.ok((await call(0x147, [handle, 512, 0, 1])).value > 0);
    await world.legacyText.apply(0x7c, [legacyID, 512], m, main);
    assert.equal(glyphs.rendered.map((e) => e.ch).join(''), '好的，明白了。');

    glyphs.rendered.length = 0;
    await legacyTask.message([main.id, 104, 0, 0]);
    assert.ok((await call(0x147, [handle, 512, 1, 1])).value > 0);
    await legacyTask.message([main.id, 103, 0, 512], { machine: m });
    assert.equal(glyphs.rendered.map((e) => e.ch).join(''), '是的，没错。');

    // 7) NativeDisplayLogs: 0x2ba (machine provenance), append, rebuild (single + multi-line), and remake!
    const logHandle = world.displayLogs.create(main.id);
    const logModel = world.displayLogs.get(logHandle);
    logModel.config.col = 80;
    logModel.config.dispName = 1;
    logModel.config.nameline = 0;
    assert.ok((await call(0x147, [handle, 512, 0, 0])).value > 0);
    assert.ok((await call(0x147, [handle, 640, 0, 1])).value > 0);
    m.writeString('01_01', 256);
    await world.displayLogs.apply(0x2ba, [logHandle, 256, 0, 512, 640, 0, 0], m, main);
    assert.ok(utf8Decoder.decode(logModel.rows[0].first).includes('爱丽丝（序章）'));
    assert.ok(utf8Decoder.decode(logModel.rows[0].first).includes('好的，明白了。'));

    // rebuild() resolves single-dialogue blocks, speakers, AND multi-line blocks via byId!
    const sceneData = world.runtime.handles.get(handle, 'scene-data');
    sceneData.history.appendPath('01_01', 3);
    world.game.readCategory = (name, category) =>
      world.game.read(category === 'scene' && !/\.[^/\\]+$/.test(name) ? name + '.cst' : name);
    await world.displayLogs.rebuild(logModel, sceneData.history, 'vo', 'p', '', main, false);
    const rebuiltRows = logModel.rows.map((r) => utf8Decoder.decode(r.first));
    assert.ok(
      rebuiltRows.some((r) => r.includes('爱丽丝（序章）') && r.includes('好的，明白了。')),
    );
    assert.ok(rebuiltRows.some((r) => r.includes('爱丽丝（回想）') && r.includes('是的，没错。')));
    assert.ok(rebuiltRows.some((r) => r.includes('第一行相同原文第二行不同译文')));

    // 8) Checkpoint cleanliness: no transient provenance or textHook serialized!
    const bankSnap = bank.snapshot();
    assert.equal(
      'textSources' in bankSnap,
      false,
      'NativeStringBank snapshot must not serialize textSources',
    );
    const restoredBank = new NativeStringBank();
    restoredBank.restore(bankSnap);
    assert.equal(restoredBank.textSources.size, 0);

    const taskSnap = msgTask.snapshot();
    for (const ev of taskSnap.text.sourceEvents) {
      assert.equal(
        'textSource' in ev,
        false,
        'sourceEvents snapshot must not serialize textSource',
      );
      assert.equal(
        'textSourceSpans' in ev,
        false,
        'sourceEvents snapshot must not serialize textSourceSpans',
      );
    }
    const fesSnap = h.instance.runtime.snapshot();
    assert.equal(JSON.stringify(fesSnap).includes('textSource'), false);

    // NativeSceneReader tolerates legacy checkpoints without sourceName, and preserves sourceName when present.
    const readerSnap = sceneData.reader.snapshot();
    assert.equal(readerSnap.sourceName, '01_01');
    const legacySnap = { ...readerSnap };
    delete legacySnap.sourceName;
    const restoredLegacyReader = new NativeSceneData().reader.restore(legacySnap);
    assert.equal(restoredLegacyReader.sourceName, '');
  } finally {
    await world.close();
  }

  // 9) NativeDisplayLogs.remake() with byId (single-line and multi-line blocks in UTF-8 profile).
  const remakeWorld = await dataWorld(
    'nekopara-vol3-engine-2.6.1.76',
    {
      '01_01.cst': cstBytes,
    },
    { glyphs, textHook: hookBytes },
  );
  try {
    remakeWorld.game.readCategory = (name, category) =>
      remakeWorld.game.read(
        category === 'scene' && !/\.[^/\\]+$/.test(name) ? name + '.cst' : name,
      );
    const handle = remakeWorld.displayLogs.create(remakeWorld.main.id);
    const lm = remakeWorld.displayLogs.get(handle);
    remakeWorld.displayLogs.append(
      lm,
      encodeCP932('01_01'),
      0,
      new Uint8Array(),
      encodeCP932('x'),
      false,
      false,
    );
    remakeWorld.displayLogs.append(
      lm,
      encodeCP932('01_01'),
      1,
      new Uint8Array(),
      encodeCP932('x'),
      false,
      false,
    );
    remakeWorld.displayLogs.append(
      lm,
      encodeCP932('01_01'),
      2,
      new Uint8Array(),
      encodeCP932('x'),
      false,
      false,
    );
    await remakeWorld.displayLogs.remake(lm, 'ja', null);
    assert.equal(utf8Decoder.decode(lm.rows[0].first), '好的，明白了。');
    assert.equal(utf8Decoder.decode(lm.rows[1].first), '是的，没错。');
    assert.equal(utf8Decoder.decode(lm.rows[2].first), '第一行相同原文第二行不同译文');

    // 10) UTF-8/localized scene-data opcodes (0x409, 0x40b, 0x40d, 0x40e) record provenance
    //     and STRING8 reconfigure (op=2) replays byId provenance cleanly without checkpoint leaks.
    const main = remakeWorld.main;
    const m = main.machine;
    const call = (id, args) =>
      remakeWorld.runtime.native('main', id, args, m, main, remakeWorld.runtime.scheduler);
    const bank = remakeWorld.runtime.stringBank(main, true);
    await call(0xdb, []);
    const sceneHandle = (await call(0x143, [])).value;
    m.writeString('01_01.cst', 256);
    m.writeString('ja', 320);
    assert.equal((await call(0x145, [sceneHandle, 256])).value, 1);
    assert.equal((await call(0xdc, [256])).value, 1);

    // 0x40d (UTF-8 direct) -> 0x114
    assert.ok((await call(0x40d, [sceneHandle, 512, 0, 1])).value > 0);
    await call(0x114, [1010, 512]);
    assert.equal(bank.getTextSource(1010)?.block, 0);
    assert.equal(bank.getTextSource(1010)?.line, 1);

    // 0x40e (UTF-8 localized direct) -> 0x114
    assert.ok((await call(0x40e, [sceneHandle, 576, 1, 1, 320])).value > 0);
    await call(0x114, [1011, 576]);
    assert.equal(bank.getTextSource(1011)?.block, 1);
    assert.equal(bank.getTextSource(1011)?.line, 1);

    // 0x409 (localized direct) & 0x40b (localized implicit) -> 0x114
    assert.ok((await call(0x409, [sceneHandle, 640, 2, 0, 320])).value > 0);
    await call(0x114, [1012, 640]);
    assert.equal(bank.getTextSource(1012)?.block, 2);
    assert.equal(bank.getTextSource(1012)?.line, 0);

    assert.ok((await call(0x40b, [704, 2, 1, 320])).value > 0);
    await call(0x114, [1013, 704]);
    assert.equal(bank.getTextSource(1013)?.block, 2);
    assert.equal(bank.getTextSource(1013)?.line, 1);

    // STRING8 (kind 63) append + op=2 reconfigure replays byId translation without leaking provenance into snapshot.
    const utf8TextID = await remakeWorld.objects.create({ kind: 63, parent: main.id, name: 'u8' });
    const utf8Task = remakeWorld.graphics.get(utf8TextID);
    const u8Pkt = await (await remakeWorld.text.runtime()).defaultPacket('utf8');
    m.bytes(2048, u8Pkt.length).set(u8Pkt);
    await utf8Task.message([main.id, 470, 0, 2048], { machine: m });
    assert.ok((await call(0x40d, [sceneHandle, 512, 0, 1])).value > 0);
    await utf8Task.message([main.id, 472, 0, 512], { machine: m });
    assert.equal(extractText((await utf8Task.writer()).parser), '好的，明白了。');
    // Reconfigure (op=2, msg 471): must replay byId translation!
    await utf8Task.message([main.id, 471, 0, 2048], { machine: m });
    assert.equal(extractText((await utf8Task.writer()).parser), '好的，明白了。');
    const u8Snap = utf8Task.snapshot();
    for (const ev of u8Snap.text.sourceEvents) {
      assert.equal('textSource' in ev, false);
      assert.equal('textSourceSpans' in ev, false);
    }
  } finally {
    await remakeWorld.close();
  }
});

test('Static boundary guard rejects unprefixed errors, unguarded TextDecoder.decode, and missing provenance forwarding', () => {
  assert.throws(
    () =>
      validateTextHookModule(
        'const d = new TextDecoder("utf-8", { fatal: true }); function f(b) { return d.decode(b); } throw new Error("RTXTTHK1 ok");',
        'bad-decode.mjs',
      ),
    /must be wrapped in try\/catch/,
  );
  assert.throws(
    () =>
      validateTextHookModule(
        'const d = new TextDecoder("utf-8", { fatal: true }); function f(b) { try { return d.decode(b); } catch { throw new Error("missing prefix"); } }',
        'bad-prefix.mjs',
      ),
    /RTXTTHK1-prefixed/,
  );
  assert.throws(
    () => validateTextSinkProvenance('hook.resolveText(decoded);', 'bad-sink.mjs'),
    /must forward provenance options/,
  );
  assert.throws(
    () => validateTextSinkProvenance('hook.resolveSpeaker(decoded);', 'bad-sink2.mjs'),
    /must forward provenance options/,
  );
  // Valid snippets pass cleanly.
  validateTextHookModule(
    'const d = new TextDecoder("utf-8", { fatal: true }); function f(b) { try { return d.decode(b); } catch (cause) { throw new Error(`RTXTTHK1 bad`, { cause }); } }',
    'ok.mjs',
  );
  validateTextSinkProvenance(
    'hook.resolveText(decoded, source); hook.resolveSpeaker(name, source);',
    'ok-sink.mjs',
  );
});

test('Portable checkpoint cold-start restore preserves RTXTTHK1 byId provenance across current dialogue, speaker, string bank, VM memory, reconfigure, and Backlog', async () => {
  // Identical Japanese speakers & lines across different CST blocks/lines — ONLY distinguishable via byId!
  const cstBytes = scene([
    [
      [0x21, 'アリス'],
      [0x20, 'はい'],
      [0x02, ''],
    ],
    [
      [0x21, 'アリス'],
      [0x20, 'はい'],
      [0x02, ''],
    ],
    [
      [0x20, '一行目'],
      [0x20, '一行目'],
      [0x02, ''],
    ],
  ]);

  // Pure byId table (empty byText and empty speakers) plus double-translation traps.
  const hookBytes = encodeTextHook({
    fontPriority: true,
    byId: {
      '01_01.cst\x000:0': '爱丽丝（序章）',
      '01_01.cst\x000:1': '好的，明白了。',
      '01_01.cst\x001:0': '爱丽丝（回想）',
      '01_01.cst\x001:1': '是的，没错。',
      '01_01.cst\x002:0': '第一行相同原文',
      '01_01.cst\x002:1': '第二行不同译文',
    },
    byText: {
      '爱丽丝（序章）': 'DOUBLE_TRAP_SPEAKER_0',
      '爱丽丝（回想）': 'DOUBLE_TRAP_SPEAKER_1',
      '好的，明白了。': 'DOUBLE_TRAP_LINE_0',
      '是的，没错。': 'DOUBLE_TRAP_LINE_1',
    },
  });

  const fesScript = [
    '#DEFINE',
    'PLANE pl',
    'STRING msg',
    'STRING namebox',
    'STRING pending',
    'NVSTRING nv',
    'LOGSTRING log',
    '#OBJECT VRAM POS SIZE PRI DISP PARENT DIV',
    'msg 0,0 0,0 320,120 100 1 pl',
    'namebox 0,128 0,128 200,60 100 1 pl',
    'pending 0,192 0,192 320,60 100 1 pl',
    'nv 0,260 0,260 320,160 100 1 pl 120',
    'log 0,420 0,420 320,40 100 0 pl',
    '#START',
    'nv insert',
    'next IDLE',
    '#IDLE',
    'break',
    '#SHOW_CURRENT',
    'msg str $str1000',
    'namebox str 【$str1001】',
    'nv insert',
    'nv name \\pr$str1001',
    'nv apend $str1000',
    'break',
    '#QUEUE_PENDING',
    'pending str $str1000',
    'break',
  ].join('\n');

  const files = {
    'screen.fes': encodeCP932(fesScript),
    '01_01.cst': cstBytes,
  };
  const profile = 'sdk-4.01-engine-2.6.1.74';

  const makeWorld = async (initialize = true) => {
    const glyphs = makeGlyphs(12, 24);
    const world = await defaultFESWorld(profile, files, {
      initialize,
      glyphs,
      textHook: hookBytes,
    });
    const origReadCategory = world.game.readCategory.bind(world.game);
    world.game.readCategory = (name, category) =>
      category === 'scene'
        ? world.game.read(!/\.[^/\\]+$/.test(name) ? name + '.cst' : name)
        : origReadCategory(name, category);
    return { world, glyphs };
  };

  const { world: sourceWorld } = await makeWorld(true);
  let restoredWorld = null;
  let legacyWorld = null;
  let utf8SourceWorld = null;
  let utf8RestoredWorld = null;
  try {
    // Baseline cleanliness: before any CST byId provenance is recorded, snapshot omits textProvenance.
    const cleanSnap = sourceWorld.snapshot();
    assert.equal('textProvenance' in cleanSnap, false);
    assert.equal('textHook' in cleanSnap, false);

    const h = await loadDefaultFES(sourceWorld);
    const main = sourceWorld.main;
    const m = main.machine;
    const call = (world, id, args) =>
      world.runtime.native(
        'main',
        id,
        args,
        world.main.machine,
        world.main,
        world.runtime.scheduler,
      );
    sourceWorld.runtime.stringBank(main, true);
    sourceWorld.objects.objects.get(h.id).context.stringBank = main.context.stringBank;
    const sceneHandle = (await call(sourceWorld, 0x143, [])).value;
    m.writeString('01_01', 256);
    assert.equal((await call(sourceWorld, 0x145, [sceneHandle, 256])).value, 1);

    // Advance past block 0 (already logged in backlog), then stop mid-dialogue on block 1!
    const logHandle = sourceWorld.displayLogs.create(main.id);
    const logModel = sourceWorld.displayLogs.get(logHandle);
    logModel.config.col = 80;
    logModel.config.dispName = 1;
    logModel.config.nameline = 0;

    // Block 0 -> backlog before checkpoint.
    assert.ok((await call(sourceWorld, 0x147, [sceneHandle, 512, 0, 0])).value > 0);
    assert.ok((await call(sourceWorld, 0x147, [sceneHandle, 640, 0, 1])).value > 0);
    await sourceWorld.displayLogs.apply(0x2ba, [logHandle, 256, 0, 512, 640, 0, 0], m, main);

    // Block 1 -> current dialogue & speaker held in VM memory (512/640) AND string bank ($str1000/$str1001).
    assert.ok((await call(sourceWorld, 0x147, [sceneHandle, 512, 1, 0])).value > 0);
    assert.ok((await call(sourceWorld, 0x147, [sceneHandle, 640, 1, 1])).value > 0);
    await call(sourceWorld, 0x114, [1001, 512]); // speaker (1, 0)
    await call(sourceWorld, 0x114, [1000, 640]); // dialogue (1, 1)

    // Bind LOGSTRING object ahead of checkpoint so we can open backlog after cold-start restore.
    const logObj = h.instance.byKey.get('log');
    const fesLog = h.instance.runtime.logs.model(h.instance, logObj);
    fesLog.setCount(3);
    fesLog.setSize(320, 40);
    await fesLog.allocate();
    await fesLog.setDisplayPosition(0, 0, 0);
    await fesLog.setDisplayPosition(1, 0, 40);
    await fesLog.setDisplayPosition(2, 0, 80);
    fesLog.bind(logHandle);

    const drainTask = async (task, ticks = 8) => {
      for (let i = 0; i < ticks; i++) await task.tick();
    };
    await drainTask(h.task, 2);
    h.instance.invoke('SHOW_CURRENT');
    await drainTask(h.task, 8);

    // Also queue a pending FES STRING command (`pending str $str1000`) WITHOUT driving yet!
    const pendingObj = h.instance.byKey.get('pending');
    await sourceWorld.text.fes.command(h.instance, pendingObj, 'str', ['$str1000'], {
      rawTail: '$str1000',
    });

    // Export portable compressed checkpoint bytes and deserialize cold.
    const worldSnap = sourceWorld.snapshot();
    assert.equal('textHook' in worldSnap, false);
    assert.ok(worldSnap.textProvenance, 'active byId provenance captured in portable sidecar');
    const portableBytes = await serializeCheckpoint(worldSnap);
    const decodedSnap = await deserializeCheckpoint(portableBytes);

    // Cold-start restore into a brand-new NativeWorld + fresh NativeTextHook!
    const restoredBundle = await makeWorld(false);
    restoredWorld = restoredBundle.world;
    await restoredWorld.restore(decodedSnap);

    const restoredFESRecord = restoredWorld.objects.objects.get(h.id);
    const restoredFESTask = restoredFESRecord.implementation;
    const restoredInstance = restoredFESTask.player.instances[0];
    const restoredMsgObj = restoredInstance.byKey.get('msg');
    const restoredNameObj = restoredInstance.byKey.get('namebox');
    const restoredPendingObj = restoredInstance.byKey.get('pending');
    const restoredNVObj = restoredInstance.byKey.get('nv');
    const restoredLogObj = restoredInstance.byKey.get('log');
    const restoredMsgTask = restoredWorld.graphics.get(restoredMsgObj.nativeTaskID);
    const restoredNameTask = restoredWorld.graphics.get(restoredNameObj.nativeTaskID);
    const restoredPendingTask = restoredWorld.graphics.get(restoredPendingObj.nativeTaskID);
    const restoredNVTask = restoredWorld.graphics.get(restoredNVObj.nativeTaskID);

    // (a) Currently displayed dialogue & speaker immediately match block 1's byId translations.
    assert.equal(extractText((await restoredMsgTask.writer()).parser), '是的，没错。');
    assert.equal(extractText((await restoredNameTask.writer()).parser), '【爱丽丝（回想）】');
    assert.equal(extractText((await restoredNVTask.writer()).current()), '是的，没错。');
    assert.equal(extractText((await restoredNVTask.writer()).current(true)), '爱丽丝（回想）');

    // (b) Pending FES STRING (queued before checkpoint, driven post-restore) resolves exact byId!
    await drainTask(restoredFESTask, 6);
    assert.equal(
      extractText((await restoredPendingTask.writer()).parser),
      '是的，没错。',
      'pending FES STRING driven after cold restore must keep byId provenance',
    );

    // (c) Post-restore STRING reconfigure (op=2, e.g. font/layout change) replays sourceEvents with byId!
    await restoredMsgTask.message(
      [restoredInstance.runtimeID, restoredMsgTask.firstMessage + 2, 0, 0],
      { payload: makeMemory(restoredMsgTask.text.config) },
    );
    assert.equal(
      extractText((await restoredMsgTask.writer()).parser),
      '是的，没错。',
      'CP932 STRING op=2 reconfigure after cold restore must replay exact byId translation',
    );

    // (d) Post-restore FES re-render from NativeStringBank ($str1000 / $str1001) keeps exact byId!
    restoredInstance.invoke('SHOW_CURRENT');
    await drainTask(restoredFESTask, 8);
    assert.equal(
      extractText((await restoredMsgTask.writer()).parser),
      '是的，没错。',
      're-rendering dialogue from NativeStringBank post-restore must resolve block 1 byId',
    );
    assert.equal(
      extractText((await restoredNameTask.writer()).parser),
      '【爱丽丝（回想）】',
      're-rendering speaker from NativeStringBank post-restore must resolve block 1 byId',
    );

    // (e) Post-restore KCS VM memory & 0x115 -> 0x2ba appends block 1 to Backlog with exact byId!
    const rm = restoredWorld.main.machine;
    const restoredLogModel = restoredWorld.displayLogs.get(logHandle);
    await restoredWorld.displayLogs.apply(
      0x2ba,
      [logHandle, 256, 1, 512, 640, 0, 0],
      rm,
      restoredWorld.main,
    );
    const allLogRows = restoredLogModel.rows.map((r) => utf8Decoder.decode(r.first));
    assert.ok(
      allLogRows[0].includes('爱丽丝（序章）') && allLogRows[0].includes('好的，明白了。'),
      `pre-checkpoint backlog row 0 must preserve block 0 byId: ${JSON.stringify(allLogRows)}`,
    );
    assert.ok(
      allLogRows[1].includes('爱丽丝（回想）') && allLogRows[1].includes('是的，没错。'),
      `post-restore 0x2ba backlog row 1 must resolve block 1 byId: ${JSON.stringify(allLogRows)}`,
    );

    // (f) Opening Backlog (LOGSTRING) post-restore renders BOTH pre-checkpoint and post-restore rows cleanly!
    const restoredFesLog = restoredInstance.runtime.logs.model(restoredInstance, restoredLogObj);
    await restoredFesLog.display(1);
    await drainTask(restoredFESTask, 6);
    const slot0Child = restoredInstance.runtime.logs.resolveChild(
      restoredInstance,
      restoredLogObj.slots[0].main,
    );
    const slot1Child = restoredInstance.runtime.logs.resolveChild(
      restoredInstance,
      restoredLogObj.slots[1].main,
    );
    assert.equal(
      extractText((await restoredWorld.graphics.get(slot0Child.nativeTaskID).writer()).parser),
      allLogRows[0],
      'LOGSTRING slot 0 must render pre-checkpoint block 0 byId row without double translation',
    );
    assert.equal(
      extractText((await restoredWorld.graphics.get(slot1Child.nativeTaskID).writer()).parser),
      allLogRows[1],
      'LOGSTRING slot 1 must render post-restore block 1 byId row without double translation',
    );

    // (g) Post-restore NativeDisplayLogs.rebuild() resolves all blocks (including multi-line block 2) via byId!
    const restoredSceneData = restoredWorld.runtime.handles.get(sceneHandle, 'scene-data');
    restoredSceneData.history.appendPath('01_01', 3);
    await restoredWorld.displayLogs.rebuild(
      restoredLogModel,
      restoredSceneData.history,
      'vo',
      'p',
      '',
      restoredWorld.main,
      false,
    );
    const rebuiltRows = restoredLogModel.rows.map((r) => utf8Decoder.decode(r.first));
    assert.ok(
      rebuiltRows.some((r) => r.includes('爱丽丝（序章）') && r.includes('好的，明白了。')),
    );
    assert.ok(rebuiltRows.some((r) => r.includes('爱丽丝（回想）') && r.includes('是的，没错。')));
    assert.ok(rebuiltRows.some((r) => r.includes('第一行相同原文第二行不同译文')));

    // (h) Backward compatibility: importing a legacy checkpoint WITHOUT textProvenance succeeds cleanly
    //     and NativeDisplayLogs.append() deterministically hydrates (scene, cstBlock) from loaded scene-data!
    const legacySnap = structuredClone(decodedSnap);
    delete legacySnap.textProvenance;
    const legacyBundle = await makeWorld(false);
    legacyWorld = legacyBundle.world;
    await legacyWorld.restore(legacySnap);
    const legacyLog = legacyWorld.displayLogs.get(logHandle);
    legacyWorld.displayLogs.clear(legacyLog);
    legacyWorld.displayLogs.append(
      legacyLog,
      encodeCP932('01_01'),
      1,
      encodeCP932('アリス'),
      encodeCP932('はい'),
      false,
      false,
    );
    legacyWorld.displayLogs.append(
      legacyLog,
      encodeCP932('01_01'),
      2,
      new Uint8Array(),
      encodeCP932('一行目一行目'),
      false,
      false,
    );
    const legacyRows = legacyLog.rows.map((r) => utf8Decoder.decode(r.first));
    assert.ok(
      legacyRows[0].includes('爱丽丝（回想）') && legacyRows[0].includes('是的，没错。'),
      `legacy checkpoint displayLogs.append must hydrate block 1 byId: ${JSON.stringify(legacyRows)}`,
    );
    assert.equal(
      legacyRows[1],
      '第一行相同原文第二行不同译文',
      'legacy checkpoint displayLogs.append must hydrate multi-line block 2 byId',
    );

    // (i) STRING8 (kind 63 UTF-8) portable checkpoint + post-restore op=2 reconfigure preserves exact byId!
    const u8Glyphs1 = makeGlyphs(12, 24);
    utf8SourceWorld = await dataWorld(
      'nekopara-vol3-engine-2.6.1.76',
      { '01_01.cst': cstBytes },
      { glyphs: u8Glyphs1, textHook: hookBytes },
    );
    const u8Main = utf8SourceWorld.main;
    const u8m = u8Main.machine;
    const u8Scene = (await call(utf8SourceWorld, 0x143, [])).value;
    u8m.writeString('01_01.cst', 256);
    assert.equal((await call(utf8SourceWorld, 0x145, [u8Scene, 256])).value, 1);
    const u8ID = await utf8SourceWorld.objects.create({
      kind: 63,
      parent: u8Main.id,
      name: 'u8-portable',
    });
    const u8Task = utf8SourceWorld.graphics.get(u8ID);
    const u8Pkt = await (await utf8SourceWorld.text.runtime()).defaultPacket('utf8');
    u8m.bytes(2048, u8Pkt.length).set(u8Pkt);
    await u8Task.message([u8Main.id, 470, 0, 2048], { machine: u8m });
    assert.ok((await call(utf8SourceWorld, 0x40d, [u8Scene, 512, 1, 1])).value > 0);
    await u8Task.message([u8Main.id, 472, 0, 512], { machine: u8m });
    assert.equal(extractText((await u8Task.writer()).parser), '是的，没错。');

    const u8Portable = await serializeCheckpoint(utf8SourceWorld.snapshot());
    const u8Glyphs2 = makeGlyphs(12, 24);
    utf8RestoredWorld = await dataWorld(
      'nekopara-vol3-engine-2.6.1.76',
      { '01_01.cst': cstBytes },
      { initialize: false, glyphs: u8Glyphs2, textHook: hookBytes },
    );
    await utf8RestoredWorld.restore(await deserializeCheckpoint(u8Portable));
    const u8RestoredTask = utf8RestoredWorld.graphics.get(u8ID);
    await u8RestoredTask.message([utf8RestoredWorld.main.id, 471, 0, 2048], {
      machine: utf8RestoredWorld.main.machine,
    });
    assert.equal(
      extractText((await u8RestoredTask.writer()).parser),
      '是的，没错。',
      'STRING8 op=2 reconfigure after portable checkpoint cold restore must replay block 1 byId',
    );
  } finally {
    await utf8RestoredWorld?.close({ flushFiles: false });
    await utf8SourceWorld?.close({ flushFiles: false });
    await legacyWorld?.close({ flushFiles: false });
    await restoredWorld?.close({ flushFiles: false });
    await sourceWorld.close({ flushFiles: false });
  }
});
