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
import { CatSystem2 } from '../src/engine.mjs';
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
import { dataWorld } from './fixtures/data-world.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { scene } from './fixtures/fes-log-model.mjs';
import { translation } from './helpers.mjs';

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8');

function encodeTextHook({ fontPriority = false, speakers = {}, byId = {}, byText = {} } = {}) {
  const sections = [speakers, byId, byText].map((record) =>
    Object.entries(record).map(([key, val]) => [utf8Encoder.encode(key), utf8Encoder.encode(val)]),
  );
  let total = 16;
  for (const entries of sections) {
    total += 4;
    for (const [k, v] of entries) total += 8 + k.byteLength + v.byteLength;
  }
  const out = new Uint8Array(total);
  out.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, TEXT_HOOK_VERSION, true);
  view.setUint32(12, fontPriority ? TEXT_HOOK_FLAG_FONT_PRIORITY : 0, true);
  let pos = 16;
  for (const entries of sections) {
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
