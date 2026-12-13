// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeNarrowBytes,
  decodeNarrowUnit,
  detectNarrowEncodingFromBytes,
  encodeNarrowBytes,
  narrowPairPolicy,
  narrowPunctuation,
  normalizeNarrowEncoding,
} from '../src/native/data-text.mjs';
import { kif } from './helpers.mjs';
import { NativeTextParser } from '../src/native/text-parser.mjs';
import { plainNativeText, scanNativeText } from '../src/native/text-scanner.mjs';
import { NativeTextFonts } from '../src/native/font-backend.mjs';
import { LegacyTextState } from '../src/native/legacy-text-state.mjs';
import {
  CanvasTextGlyphs,
  CJK_TEXT_FALLBACKS,
  FIXED_TEXT_FAMILY,
} from '../src/render/native-text.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { FESCoordinator } from '../src/native/fes-coordinator.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { GameFiles } from '../src/files.mjs';

// GBK bytes for "「这是中文测试。」"
const GBK_SAMPLE = Uint8Array.from([
  0xa1,
  0xb8, // 「
  0xd5,
  0xe2, // 这
  0xca,
  0xc7, // 是
  0xd6,
  0xd0, // 中
  0xce,
  0xc4, // 文
  0xb2,
  0xe2, // 测
  0xca,
  0xd4, // 试
  0xa1,
  0xa3, // 。
  0xa1,
  0xb9, // 」
]);

// Big5 bytes for "中文測試"
const BIG5_SAMPLE = Uint8Array.from([
  0xa4,
  0xa4, // 中
  0xa4,
  0xe5, // 文
  0xb4,
  0xfa, // 測
  0xb8,
  0xd5, // 試
]);

test('narrow encoding helpers decode CP932, GBK and Big5 cleanly', () => {
  assert.equal(normalizeNarrowEncoding(), 'cp932');
  assert.equal(normalizeNarrowEncoding('GBK'), 'gbk');
  assert.equal(normalizeNarrowEncoding('big5'), 'big5');
  assert.throws(() => normalizeNarrowEncoding('latin1'), /Unsupported narrow text encoding/);

  assert.equal(decodeNarrowBytes(GBK_SAMPLE, 'gbk'), '「这是中文测试。」');
  assert.equal(decodeNarrowUnit(0xd5e2, 'gbk'), '这');
  assert.equal(decodeNarrowUnit(0xa1b8, 'gbk'), '「');
  assert.equal(decodeNarrowBytes(BIG5_SAMPLE, 'big5'), '中文測試');
  assert.equal(decodeNarrowUnit(0xb4fa, 'big5'), '測');
  assert.equal(decodeNarrowBytes(encodeCP932('日本語'), 'cp932'), '日本語');

  assert.equal(narrowPairPolicy('cp932', 'standard'), 'standard');
  assert.equal(narrowPairPolicy('cp932', 'wide'), 'wide');
  assert.equal(narrowPairPolicy('gbk', 'standard'), 'wide');
  assert.equal(narrowPairPolicy('big5', 'standard'), 'wide');

  assert.deepEqual(narrowPunctuation('cp932'), {
    space: 0x8140,
    period: 0x8142,
    quoteOpen: 0x8175,
  });
  assert.deepEqual(narrowPunctuation('gbk'), { space: 0xa1a1, period: 0xa1a3, quoteOpen: 0xa1b8 });
  assert.deepEqual(narrowPunctuation('big5'), { space: 0xa140, period: 0xa143, quoteOpen: 0xa175 });
});

test('GBK narrow encoding detector distinguishes GBK Chinese from CP932 Japanese without false positives', () => {
  const repeatedGbk = new Uint8Array(GBK_SAMPLE.length * 4);
  for (let i = 0; i < 4; i++) repeatedGbk.set(GBK_SAMPLE, i * GBK_SAMPLE.length);
  assert.equal(detectNarrowEncodingFromBytes(repeatedGbk), 'gbk');

  const jpDialogue = encodeCP932(
    '「おはようございます。今日はいい天気ですね。学校へ行きましょう！」'.repeat(3),
  );
  assert.equal(detectNarrowEncodingFromBytes(jpDialogue), 'cp932');

  assert.equal(
    detectNarrowEncodingFromBytes(new TextEncoder().encode('Hello world 12345')),
    'cp932',
  );
  assert.equal(detectNarrowEncodingFromBytes(GBK_SAMPLE), 'cp932');
});

test('NativeTextParser, scanner, plainNativeText, FreeType code mapping and LegacyTextState honor GBK narrow encoding', () => {
  const glyphs = {
    measure: () => ({ width: 20, height: 20, ascent: 16, descent: 4 }),
    glyph: () => ({
      width: 0,
      height: 0,
      originX: 0,
      originY: 0,
      advanceX: 20,
      alpha: new Uint8Array(),
    }),
  };
  const parser = new NativeTextParser({
    profile: 'grisaia3-jp-engine-2.6.1.58',
    mode: 'cp932',
    narrowEncoding: 'gbk',
    glyphs,
  });
  parser.append(GBK_SAMPLE);
  parser.parse();
  const decoded = parser.rows.map((r) => parser.character(r)).join('');
  assert.equal(decoded, '「这是中文测试。」');

  // \s emits the GBK fullwidth space 0xA1A1 rather than CP932 0x8140.
  const scanned = scanNativeText(Uint8Array.from([0x5c, 0x73]), {
    narrowEncoding: 'gbk',
  });
  assert.equal(scanned.records[0].code, 0xa1a1);

  // plainNativeText preserves GBK multi-byte units while stripping ruby syntax.
  const rubyBytes = Uint8Array.from([0x5b, 0xd5, 0xe2, 0xca, 0xc7, 0x2f, 0x7a, 0x68, 0x5d]);
  const plain = plainNativeText(rubyBytes, false, 'wide', 'narrow', 'gbk');
  assert.equal(decodeNarrowBytes(plain, 'gbk'), '这是');

  // FreeType narrow code-unit decoder maps GBK units to Unicode codepoints.
  const fonts = new NativeTextFonts(glyphs, null, 'grisaia3-jp-engine-2.6.1.58', 'gbk');
  assert.equal(fonts.code(0xd5e2), '这'.charCodeAt(0));
  assert.equal(fonts.code(0xa1b8), '「'.charCodeAt(0));

  // Legacy Task 8 state recognizes GBK opening quote 「 (0xA1B8) for indent.
  const legacy = new LegacyTextState('gbk');
  const cfg = new Uint8Array(1116);
  const view = new DataView(cfg.buffer);
  view.setInt32(8, 600, true); // width (word 179)
  view.setInt32(12, 200, true); // height (word 180)
  view.setInt32(24, 24, true); // size (word 183)
  view.setInt32(60, 128, true); // max rows (word 192)
  legacy.configure(cfg);
  legacy.w(469, 1); // enable opening quote indent
  legacy.append(GBK_SAMPLE, 'wide');
  assert.equal(legacy.w(468), 1);
  assert.equal(legacy.rows.length, 9);
  assert.equal(decodeNarrowUnit(legacy.rows[1][0], 'gbk'), '这');
});

test('CanvasTextGlyphs keeps JP font identical by default and composes CJK fallback chains when configured', () => {
  const makeContext = () => ({ font: '' });
  const jpCtx = makeContext();
  const jpGlyphs = new CanvasTextGlyphs({
    canvas: () => ({ getContext: () => jpCtx }),
  });
  jpGlyphs.prepare({ face: 'MS Gothic', height: -24, weight: 400, italic: 0 });
  assert.equal(jpCtx.font, `400 24px "${FIXED_TEXT_FAMILY}"`);

  const gbkCtx = makeContext();
  const gbkGlyphs = new CanvasTextGlyphs({
    family: () => undefined,
    fallbackFamilies: () => CJK_TEXT_FALLBACKS.gbk,
    canvas: () => ({ getContext: () => gbkCtx }),
  });
  gbkGlyphs.prepare({ face: 'SimHei', height: -24, weight: 700, italic: 0 });
  assert.ok(gbkCtx.font.startsWith('700 24px "Noto Sans CJK SC",'));
  assert.ok(gbkCtx.font.includes('"Droid Sans Fallback"'));
  assert.ok(gbkCtx.font.endsWith(`"${FIXED_TEXT_FAMILY}", "Droid Sans Fallback", sans-serif`));

  const bundledCtx = makeContext();
  const bundledGlyphs = new CanvasTextGlyphs({
    family: (name) => (name === 'CustomCN' ? 'cat_custom_cn' : undefined),
    fallbackFamilies: () => ['cat_default_cn', ...CJK_TEXT_FALLBACKS.gbk],
    canvas: () => ({ getContext: () => bundledCtx }),
  });
  bundledGlyphs.prepare({ face: 'CustomCN', height: -20, weight: 400, italic: 0 });
  assert.ok(bundledCtx.font.startsWith('400 20px "cat_custom_cn", "cat_default_cn",'));
});

test('NativeConfiguration matches Chinese primary LCID when startup declares 1028 for cn', () => {
  const startup = parseNativeXML(
    new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>
<document>
  <language>
    <default>0</default>
    <L00><code>1033</code><prefix>en</prefix><lang>English</lang></L00>
    <L01><code>1041</code><prefix>jp</prefix><lang>日本語</lang></L01>
    <L02><code>1028</code><prefix>cn</prefix><lang>簡体中文</lang></L02>
  </language>
</document>`),
    'utf-8',
  );
  // zh-CN (0x0804) falls back to primary Chinese LCID match (1028 / 0x0404 -> cn at index 2).
  const zhCN = new NativeConfiguration({
    profile: 'nekopara-vol3-engine-2.6.1.76',
    startup,
    uiLanguage: 0x0804,
  });
  assert.equal(zhCN.language.ui, 2);
  assert.equal(zhCN.language.main, 2);
  assert.equal(zhCN.language.default, 2);

  // Exact match still takes precedence when both 0x0404 and 0x0804 exist.
  const dualStartup = parseNativeXML(
    new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>
<document>
  <language>
    <default>0</default>
    <L00><code>1028</code><prefix>tw</prefix><lang>繁體中文</lang></L00>
    <L01><code>2052</code><prefix>cn</prefix><lang>简体中文</lang></L01>
  </language>
</document>`),
    'utf-8',
  );
  const exact = new NativeConfiguration({
    profile: 'nekopara-vol3-engine-2.6.1.76',
    startup: dualStartup,
    uiLanguage: 0x0804,
  });
  assert.equal(exact.language.ui, 1);
  assert.equal(exact.language.main, 1);

  // Unrelated browser locale preserves startup default (0 = en).
  const french = new NativeConfiguration({
    profile: 'nekopara-vol3-engine-2.6.1.76',
    startup,
    uiLanguage: 0x040c,
  });
  assert.equal(french.language.ui, 0);
  assert.equal(french.language.main, 0);
});

test('GameFiles.applyStartup and NativeConfiguration decode GBK startup.xml titles without breaking Shift_JIS or UTF-8', () => {
  const wrapStartup = (encoding, titleBytes, fontBytes = encodeCP932('ＭＳ ゴシック')) => {
    const head = new TextEncoder().encode(
      `<?xml version="1.0" encoding="${encoding}"?>\r\n<document><APP><title>`,
    );
    const mid = new TextEncoder().encode('</title></APP><FONT><name>');
    const tail = new TextEncoder().encode('</name></FONT></document>');
    const out = new Uint8Array(
      head.length + titleBytes.length + mid.length + fontBytes.length + tail.length,
    );
    let at = 0;
    for (const part of [head, titleBytes, mid, fontBytes, tail]) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  };
  const emptySources = {
    archives: new Map(),
    loose: new Map(),
    directories: new Map(),
    lists: new Map(),
    overrides: [],
  };

  // GBK title bytes ("中文标题Demo") inside Shift_JIS-declared startup.xml with Shift_JIS font name.
  const gbkTitleBytes = Uint8Array.from([
    0xd6, 0xd0, 0xce, 0xc4, 0xb1, 0xea, 0xcc, 0xe2, 0x44, 0x65, 0x6d, 0x6f,
  ]);
  const gbkStartup = wrapStartup('Shift_JIS', gbkTitleBytes);
  const gbkGame = new GameFiles(new Map());
  gbkGame.applyStartup(gbkStartup, emptySources);
  assert.equal(gbkGame.title, '中文标题Demo');
  const gbkConfig = new NativeConfiguration({
    profile: 'amakano-engine-2.6.1.73',
    startup: parseNativeXML(gbkStartup, 'shift_jis'),
    narrowEncoding: 'gbk',
  });
  assert.equal(gbkConfig.fields.application.title, '中文标题Demo');

  // Re-decoding via applyStartupTitleEncoding handles even 1-char GBK titles once narrowEncoding is known.
  const shortGbkStartup = wrapStartup('Shift_JIS', Uint8Array.from([0xd6, 0xd0]));
  const shortGame = new GameFiles(new Map());
  shortGame.applyStartup(shortGbkStartup, emptySources);
  shortGame.applyStartupTitleEncoding('gbk');
  assert.equal(shortGame.title, '中');

  // Shift_JIS title stays Shift_JIS.
  const sjisStartup = wrapStartup('Shift_JIS', encodeCP932('春風センセーション！'));
  const sjisGame = new GameFiles(new Map());
  sjisGame.applyStartup(sjisStartup, emptySources);
  assert.equal(sjisGame.title, '春風センセーション！');
  const sjisConfig = new NativeConfiguration({
    profile: 'harukaze-engine-2.6.1.68',
    startup: parseNativeXML(sjisStartup, 'shift_jis'),
  });
  assert.equal(sjisConfig.fields.application.title, '春風センセーション！');

  // UTF-8 title stays UTF-8.
  const utf8Startup = wrapStartup(
    'UTF-8',
    new TextEncoder().encode('幸福2 樱花盛典'),
    new TextEncoder().encode('Noto Sans'),
  );
  const utf8Game = new GameFiles(new Map());
  utf8Game.applyStartup(utf8Startup, emptySources);
  assert.equal(utf8Game.title, '幸福2 樱花盛典');
});

test('encodeNarrowBytes round-trips CP932, GBK and Big5 strings', () => {
  const gbk = encodeNarrowBytes('「这是中文测试。」', 'gbk');
  assert.deepEqual(gbk, GBK_SAMPLE);
  assert.equal(decodeNarrowBytes(gbk, 'gbk'), '「这是中文测试。」');

  const big5 = encodeNarrowBytes('中文測試', 'big5');
  assert.deepEqual(big5, BIG5_SAMPLE);
  assert.equal(decodeNarrowBytes(big5, 'big5'), '中文測試');

  const cp932 = encodeNarrowBytes('春風ABC', 'cp932');
  assert.deepEqual(cp932, encodeCP932('春風ABC'));
});

test('GameFiles.resolveCategory and readCategory prioritize update*.int overrides and locate update-only entries', async () => {
  const payload = new TextEncoder().encode('overlay-scene');
  const patchedStart = new TextEncoder().encode('patched-start');
  const memSource = (bytes) => ({
    size: bytes.length,
    read: async (offset = 0, length = bytes.length - offset) =>
      bytes.subarray(offset, offset + length),
  });
  const startup = new TextEncoder().encode(
    '<?xml version="1.0" encoding="UTF-8"?><document><INT><int00><name>scene</name><int>scene.int</int><ext>cst</ext><dir>scene</dir></int00></INT></document>',
  );
  const game = new GameFiles(
    new Map([
      ['startup.xml', memSource(startup)],
      [
        'scene.int',
        memSource(
          kif([
            ['start.cst', new TextEncoder().encode('base-scene')],
            ['onlybase.cst', new TextEncoder().encode('base-only')],
          ]),
        ),
      ],
      [
        'update00.int',
        memSource(
          kif([
            ['start.cst', patchedStart],
            ['OP01.cst', payload],
          ]),
        ),
      ],
    ]),
  );
  await game.open();
  assert.equal(game.resolveCategory('start.cst', 'scene'), 'scene.int/start.cst');
  assert.equal(game.resolveCategory('op01.cst', 'scene'), 'scene.int/op01.cst');
  assert.deepEqual(await game.readCategory('start.cst', 'scene'), patchedStart);
  assert.deepEqual(await game.readCategory('op01.cst', 'scene'), payload);
  assert.deepEqual(await game.require('scene.int/op01.cst'), payload);
  assert.deepEqual(
    await game.readCategory('onlybase.cst', 'scene'),
    new TextEncoder().encode('base-only'),
  );
});

test('decodeStartupTitle respects Shift_JIS XML declaration even when GBK bytes are valid UTF-8 and skips comments/prefix tags', () => {
  const emptySources = {
    archives: new Map(),
    loose: new Map(),
    directories: new Set(),
    lists: new Map(),
    overrides: [],
  };
  // "小雪" in GBK is [0xd0, 0xa1, 0xd1, 0xa9], which is coincidentally valid UTF-8 ("Сѩ").
  const xiaoxueGbk = Uint8Array.from([0xd0, 0xa1, 0xd1, 0xa9]);
  assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(xiaoxueGbk), 'Сѩ');
  const head = new TextEncoder().encode(
    '<?xml version="1.0" encoding="Shift_JIS"?><document><APP><!-- <title>comment</title> --><title_ex>wrong</title_ex><title>',
  );
  const tail = new TextEncoder().encode(
    '</title></APP><SCREEN><v_width>800</v_width></SCREEN></document>',
  );
  const startup = new Uint8Array(head.length + xiaoxueGbk.length + tail.length);
  startup.set(head, 0);
  startup.set(xiaoxueGbk, head.length);
  startup.set(tail, head.length + xiaoxueGbk.length);
  const game = new GameFiles(new Map());
  game.applyStartup(startup, emptySources);
  game.applyStartupTitleEncoding('gbk');
  assert.equal(game.title, '小雪');
});

test('startup.xml <APP><utfmode>1</utfmode> promotes FES STRING/LOGSTRING to STRING8/LOGSTRING8 on UTF-8 ABIs', () => {
  const xml = (utfmode) =>
    new TextEncoder().encode(
      `<?xml version="1.0" encoding="utf-8"?><document><APP><title>Radio</title><utfmode>${utfmode}</utfmode></APP></document>`,
    );
  const utfOn = new NativeConfiguration({
    profile: 'island-engine-2.6.1.80',
    startup: parseNativeXML(xml(1), 'utf-8'),
  });
  const utfOff = new NativeConfiguration({
    profile: 'island-engine-2.6.1.80',
    startup: parseNativeXML(xml(0), 'utf-8'),
  });
  const legacy = new NativeConfiguration({
    profile: 'sdk-4.01-engine-2.6.1.74',
    startup: parseNativeXML(xml(1), 'utf-8'),
  });
  assert.equal(utfOn.fields.application.utfMode, 1);
  assert.equal(utfOff.fields.application.utfMode, 0);
  const resolve = (world, type) =>
    FESCoordinator.prototype.effectiveDeclarationType.call({ world }, type);
  assert.equal(
    resolve({ profile: 'island-engine-2.6.1.80', configuration: utfOn }, 'STRING'),
    'STRING8',
  );
  assert.equal(
    resolve({ profile: 'island-engine-2.6.1.80', configuration: utfOn }, 'LOGSTRING'),
    'LOGSTRING8',
  );
  assert.equal(
    resolve({ profile: 'island-engine-2.6.1.80', configuration: utfOn }, 'PLANE'),
    'PLANE',
  );
  assert.equal(
    resolve({ profile: 'island-engine-2.6.1.80', configuration: utfOff }, 'STRING'),
    'STRING',
  );
  assert.equal(
    resolve({ profile: 'sdk-4.01-engine-2.6.1.74', configuration: legacy }, 'STRING'),
    'STRING',
  );
});
