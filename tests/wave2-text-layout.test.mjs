// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { NativeTextParser, parserDefaults } from '../src/native/text-parser.mjs';
import { textVisible } from '../src/native/text-layout.mjs';
import { JSTextRuntime } from '../src/native/text-core.mjs';
import { nvTextConfig } from '../src/native/text-config.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';

function makeGlyphs(narrowWidth = 14, wideWidth = 28) {
  return {
    measure: (font, text) => {
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth;
      let width = 0;
      for (const ch of text) {
        const code = ch.charCodeAt(0);
        if (code === 32) width += Math.round(narrowWidth * 0.6);
        else if (code < 128) width += narrowWidth;
        else width += size;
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
      if (code === 32) return Math.round(narrowWidth * 0.6);
      return code < 128 ? narrowWidth : size;
    },
    glyph: (font) => {
      const size = Math.abs(font?.height ?? wideWidth) || wideWidth;
      return {
        width: narrowWidth,
        height: size,
        originX: 0,
        originY: Math.round(size * 0.8),
        advanceX: narrowWidth,
        advanceY: 0,
        alpha: new Uint8Array(narrowWidth * size).fill(255),
      };
    },
  };
}

function makeParserConfig(
  profile,
  mode,
  {
    width = 600,
    height = 400,
    size = 28,
    margin = [0, 0, 48, 0],
    move = [0, 12],
    profEnable = 1,
    profmode = 0,
    fixed = 0,
  } = {},
) {
  const cfg = parserDefaults(profile, mode);
  const v = new DataView(cfg.buffer);
  v.setInt32(4, width, true);
  v.setInt32(8, height, true);
  for (let i = 0; i < 5; i++) v.setInt32(24 + i * 4, size, true);
  for (let i = 0; i < 4; i++) v.setInt32(64 + i * 4, margin[i], true);
  v.setInt32(80, move[0], true);
  v.setInt32(84, move[1], true);
  v.setInt32(100, 1, true); // parse escapes
  v.setInt32(104, profEnable, true);
  const utf8 = mode === 'utf8' || mode === 'nv8';
  const tail = 128 + (utf8 ? 128 : nativeABI(profile).text.settingsCharacterBytes === 2 ? 64 : 32);
  v.setInt32(tail + 12, fixed, true);
  if (utf8 && cfg.length >= 284) v.setInt32(280, profmode, true);
  return cfg;
}

function extractLines(parser) {
  parser.parse();
  const byLine = new Map();
  for (const r of parser.rows) {
    if (!textVisible(r)) continue;
    const line = r[8];
    const ch = parser.character(r);
    byLine.set(line, (byLine.get(line) ?? '') + ch);
  }
  const maxLine = Math.max(-1, ...byLine.keys());
  const out = [];
  for (let i = 0; i <= maxLine; i++) out.push(byLine.get(i) ?? '');
  return out;
}

for (const profile of ['amakano2-engine-2.6.1.90', 'witchgarden-engine-2.6.1.92']) {
  test(`${profile} (utf8): bare \\r after \\cd/\\c escapes advances 6 vertical lines before \\pc centered text`, () => {
    const glyphs = makeGlyphs(14, 32);
    const cfg = makeParserConfig(profile, 'utf8', {
      width: 1280,
      height: 720,
      size: 32,
      margin: [120, 40, 120, 40],
      move: [0, 20],
      profEnable: 1,
      profmode: 1,
    });
    const parser = new NativeTextParser({ profile, mode: 'utf8', glyphs, config: cfg });
    const sample =
      "\\cd0xffffe2b0;\\c0xffffe2b0;\\r\\r\\r\\r\\r\\r\\pcIt's cold, slippery, and there's nothing to eat.";
    parser.appendText(sample);
    parser.parse();

    const visible = parser.rows.filter(textVisible);
    assert.ok(visible.length > 0, 'expected visible text records');

    // Control tokens (\r and \pc) must have 0 width in 2.6.1.90+ UTF-8 so centering is exact.
    const controlRows = parser.rows.filter((r) => !textVisible(r));
    assert.equal(
      controlRows.filter((r) => r[1] === 8).length,
      6,
      'expected 6 bare \\r (token 8) records',
    );
    for (const ctrl of controlRows) {
      assert.equal(ctrl[6], 0, `control token ${ctrl[1]} must have zero width`);
    }

    // 6 empty \r lines advance y by 6 * (32 + 20) = 312px from top margin 40 -> y = 352.
    const expectedY = 40 + 6 * (32 + 20);
    assert.equal(visible[0][8], 6, 'centered text must sit on lineID 6 after 6 \\r breaks');
    assert.equal(visible[0][5], expectedY, 'centered text y must advance 6 vertical lines');
    assert.equal(parser.lineCount(), 7, 'lineCount must count all 6 \\r breaks + text line');

    // Verify horizontal \pc centering within [120, 1280 - 120].
    const firstX = visible[0][4];
    const last = visible.at(-1);
    const rightEdge = last[4] + last[6];
    const leftGap = firstX - 120;
    const rightGap = 1280 - 120 - rightEdge;
    assert.ok(
      Math.abs(leftGap - rightGap) <= 1,
      `expected balanced \\pc centering, got leftGap=${leftGap} rightGap=${rightGap}`,
    );
  });
}

test('2.6.1.90 NV8: preserves all \\r tokens without stripping, resets pendingCR on section(), and tracks full-buffer \\r count', async () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const glyphs = makeGlyphs(14, 32);
  const runtime = new JSTextRuntime({ profile }, { glyphs });
  const writer = await runtime.create('nv8');
  try {
    const cfg = nvTextConfig(profile, null, { utf8: true });
    const v = new DataView(cfg.buffer);
    v.setInt32(0, 1280, true);
    v.setInt32(4, 720, true);
    // Main section config starts at offset 24.
    const mainCfg = makeParserConfig(profile, 'utf8', {
      width: 1280,
      height: 720,
      size: 32,
      margin: [120, 40, 120, 40],
      move: [0, 20],
      profEnable: 1,
      profmode: 1,
    });
    cfg.set(mainCfg, 24);
    await writer.configure(cfg);
    await writer.section();

    // Leading \r\r\r\r\r\r must NOT strip 5 of them in 2.6.1.90 NV8.
    await writer.append('\\r\\r\\r\\r\\r\\r\\pcCentered line');
    await writer.parse();
    const firstParser = writer.current();
    const crTokens = firstParser.rows.filter((r) => r[1] === 8);
    assert.equal(crTokens.length, 6, 'all 6 leading \\r tokens must be retained in 2.6.1.90 NV8');
    const firstVisible = firstParser.rows.find(textVisible);
    assert.equal(
      firstVisible[5],
      40 + 6 * (32 + 20),
      'leading \\r\\r\\r\\r\\r\\r must advance 6 lines',
    );

    // section() must reset pendingCR so a speaker name in the NEXT section gets no spurious \n.
    await writer.section();
    await writer.appendSecondary('Speaker');
    await writer.parse();
    const subRows = writer.current(true).rows;
    assert.equal(
      subRows.filter((r) => r[1] === 0).length,
      0,
      'section() must clear pendingCR so next section secondary text has no spurious \\n',
    );

    // Mid-text \r\r in 2.6.1.90 NV8 sets pendingCR with crCount = 1 + 2 = 3.
    await writer.section();
    await writer.append('Hello\\r\\rWorld');
    await writer.appendSecondary('Name');
    await writer.parse();
    assert.equal(
      writer.current(true).rows.filter((r) => r[1] === 0).length,
      3,
      'mid-text \\r\\r in 2.6.1.90 NV8 increments crCount from 1 to 3 before secondary append',
    );
  } finally {
    await writer.close();
  }
});

test('2.6.1.74 CP932 NV & 2.6.1.76 UTF-8 preserve legacy \\r behavior (no regression on frozen ABI)', async () => {
  const glyphs = makeGlyphs(14, 24);
  // 2.6.1.76 UTF-8 must NOT treat token 8 as a line break.
  const cfg76 = makeParserConfig('nekopara-vol3-engine-2.6.1.76', 'utf8', {
    width: 800,
    height: 600,
    size: 24,
    margin: [20, 40, 20, 0],
    move: [0, 10],
  });
  const p76 = new NativeTextParser({
    profile: 'nekopara-vol3-engine-2.6.1.76',
    mode: 'utf8',
    glyphs,
    config: cfg76,
  });
  p76.appendText('\\r\\r\\rHello');
  p76.parse();
  const vis76 = p76.rows.find(textVisible);
  assert.equal(vis76[8], 0, '2.6.1.76 UTF-8 keeps \\r on line 0');
  assert.equal(vis76[5], 40, '2.6.1.76 UTF-8 does not advance y on bare \\r');
  assert.equal(p76.lineCount(), 1, '2.6.1.76 UTF-8 lineCount does not count token 8');

  // 2.6.1.74 CP932 NV still strips (count - 1) * 2 leading \r bytes.
  const rt74 = new JSTextRuntime({ profile: 'sdk-4.01-engine-2.6.1.74' }, { glyphs });
  const w74 = await rt74.create('nv');
  try {
    await w74.configure(nvTextConfig('sdk-4.01-engine-2.6.1.74', null, { utf8: false }));
    await w74.section();
    await w74.append('\\r\\r\\rX');
    await w74.parse();
    assert.equal(
      w74.current().rows.filter((r) => r[1] === 8).length,
      1,
      '2.6.1.74 CP932 NV preserves legacy leading-\\r strip',
    );
  } finally {
    await w74.close();
  }
});

test('2.6.1.90 FES NVSTRING8: layout profmode/prof_enable/fontfix/scrolltype + font preserves profmode and renders 6 \\r breaks', async () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const glyphs = makeGlyphs(14, 32);
  const script = [
    '#DEFINE',
    'PLANE pl',
    'NVSTRING8 str',
    '#OBJECT VRAM POS SIZE PRI DISP PARENT',
    'str 0,0 1280,720 60300 1 pl',
    '#START',
    'str reset',
    'str layout view 1280 720',
    'str layout margin 120 40 120 40',
    'str layout size 32',
    'str layout move 0 20',
    'str layout profmode 1',
    'str layout prof_enable 1',
    'str layout fontfix 0',
    'str layout scrolltype 0',
    'str layout font Arial',
    'str insert',
    "str apend \\cd0xffffe2b0;\\c0xffffe2b0;\\r\\r\\r\\r\\r\\r\\pcIt's cold, slippery, and dark.",
    'str draw -1',
    'str skip',
    'next IDLE',
    '#IDLE',
    'break',
  ].join('\n');

  const world = await defaultFESWorld(
    profile,
    { 'screen.fes': new TextEncoder().encode(script) },
    { glyphs },
  );
  try {
    const h = await loadDefaultFES(world);
    await h.task.tick();
    await h.task.tick();
    const str = h.instance.byKey.get('str');
    const state = h.instance.runtime.strings.state(str);
    const nvView = new DataView(state.nv.buffer, state.nv.byteOffset, state.nv.byteLength);
    // Main NVSTRING8 config starts at byte 24; tail = 256; profmode = 280; backend = 276; fontfix = 268.
    assert.equal(nvView.getInt32(24 + 0, true), 0, 'scrolltype written to offset 0');
    assert.equal(nvView.getInt32(24 + 104, true), 1, 'prof_enable written to offset 104');
    assert.equal(nvView.getInt32(24 + 268, true), 0, 'fontfix written to tail + 12 (268)');
    assert.equal(nvView.getInt32(24 + 276, true), 0, 'setFont writes backend to tail + 20 (276)');
    assert.equal(
      nvView.getInt32(24 + 280, true),
      1,
      'profmode at tail + 24 (280) must survive str layout font',
    );
    // Sub NVSTRING8 config starts at byte 24 + 284 + 16 = 324 and mirrors all tail fields.
    assert.equal(nvView.getInt32(324 + 280, true), 1, 'sub config receives profmode=1');

    // Trigger configurationChanged and confirm NVSTRING8 tail offsets do not clobber profmode.
    h.instance.runtime.strings.configurationChanged(str);
    assert.equal(
      nvView.getInt32(24 + 280, true),
      1,
      'configurationChanged must not clobber NVSTRING8 profmode at tail + 24',
    );

    const writer = await world.graphics.get(str.nativeTaskID).writer();
    const parser = writer.current();
    assert.ok(parser, 'NVSTRING8 must have an active main section parser');
    assert.equal(parser.c(73), 1, 'NVSTRING8 section parser receives profmode=1');
    const visible = parser.rows.filter(textVisible);
    assert.equal(visible[0][8], 6, 'FES NVSTRING8 text sits on line 6 after 6 \\r breaks');
    assert.equal(visible[0][5], 40 + 6 * (32 + 20), 'FES NVSTRING8 text y advances 6 lines');
  } finally {
    await world.close();
  }
});

test('Bug 4 (profmode=1): English word-boundary wrapping handles overhang pull-in and whitespace rollback', () => {
  const profile = 'amakano2-engine-2.6.1.90';
  // Fixed 10px/char for ASCII letters and 10px for space makes exact pixel math crystal clear.
  const mono10 = {
    measure: (_font, text) => ({
      width: text.length * 10,
      height: 24,
      ascent: 20,
      descent: 4,
      averageWidth: 10,
      maximumWidth: 10,
    }),
    advance: () => 10,
    glyph: () => ({
      width: 10,
      height: 24,
      originX: 0,
      originY: 20,
      advanceX: 10,
      advanceY: 0,
      alpha: new Uint8Array(240).fill(255),
    }),
  };

  // Text box: width=130, left=0, right=48 -> wrap edge at x=82 (fits 8 chars = 80px),
  // overhang budget = 130 - 80 = 50px (fits up to 49px remainder, i.e. 4 chars).
  // 1) "do it with my hand":
  //    8 chars = "do it wi" (80px), next is "th " (30px < 50px budget) -> pulls "th " onto line 0!
  const cfg1 = makeParserConfig(profile, 'utf8', {
    width: 130,
    height: 200,
    size: 24,
    margin: [0, 0, 48, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 1,
  });
  const p1 = new NativeTextParser({ profile, mode: 'utf8', glyphs: mono10, config: cfg1 });
  p1.appendText('do it with my hand');
  assert.deepEqual(
    extractLines(p1).map((s) => s.trimEnd()),
    ['do it with', 'my hand'],
    'word remainder fitting inside right-margin overhang must stay glued on line 0',
  );

  // 2) "buses are never on time":
  //    Wrap edge at x=112 (width=160, right=48 -> fits 11 chars = "buses are n", 110px, budget=50px).
  //    Remainder "ever " = 50px >= 50px budget -> rolls back to space after "are"!
  const cfg2 = makeParserConfig(profile, 'utf8', {
    width: 160,
    height: 200,
    size: 24,
    margin: [0, 0, 48, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 1,
  });
  const p2 = new NativeTextParser({ profile, mode: 'utf8', glyphs: mono10, config: cfg2 });
  p2.appendText('buses are never on time');
  assert.deepEqual(
    extractLines(p2).map((s) => s.trimEnd()),
    ['buses are', 'never on time'],
    'word remainder exceeding overhang budget must roll back to preceding space',
  );

  // 3) "seriously nothing good":
  //    Wrap edge at x=122 (width=170, right=48 -> fits 12 chars = "seriously no", 120px, budget=50px).
  //    Remainder "thing " = 60px >= 50px budget -> rolls back to space after "seriously"!
  const cfg3 = makeParserConfig(profile, 'utf8', {
    width: 170,
    height: 200,
    size: 24,
    margin: [0, 0, 48, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 1,
  });
  const p3 = new NativeTextParser({ profile, mode: 'utf8', glyphs: mono10, config: cfg3 });
  p3.appendText('seriously nothing good');
  assert.deepEqual(
    extractLines(p3).map((s) => s.trimEnd()),
    ['seriously', 'nothing good'],
    'broken word must roll back after "seriously"',
  );

  // 4) Same inputs with profmode=0 wrap mid-word (legacy character wrap).
  const cfgOff = makeParserConfig(profile, 'utf8', {
    width: 160,
    height: 200,
    size: 24,
    margin: [0, 0, 48, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 0,
  });
  const pOff = new NativeTextParser({ profile, mode: 'utf8', glyphs: mono10, config: cfgOff });
  pOff.appendText('buses are never on time');
  assert.equal(
    extractLines(pOff)[0],
    'buses are n',
    'profmode=0 preserves native character-level wrapping',
  );
});

test('Bug 4 (profmode=1): overlong unbreakable token, mixed JP/EN, and Japanese kinsoku preservation', () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const glyphs = makeGlyphs(10, 24);

  // Overlong single word with no spaces must terminate cleanly and preserve all characters.
  const cfgLong = makeParserConfig(profile, 'utf8', {
    width: 140,
    height: 400,
    size: 24,
    margin: [0, 0, 40, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 1,
  });
  const pLong = new NativeTextParser({ profile, mode: 'utf8', glyphs, config: cfgLong });
  const token = 'Supercalifragilisticexpialidocious';
  pLong.appendText(token);
  const longLines = extractLines(pLong);
  assert.ok(longLines.length > 1, 'overlong single token must wrap across lines');
  assert.equal(longLines.join(''), token, 'every glyph of overlong token must be preserved');

  // Mixed JP/EN text: English word does not split mid-word under profmode=1.
  const cfgMix = makeParserConfig(profile, 'utf8', {
    width: 240,
    height: 300,
    size: 24,
    margin: [0, 0, 40, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 1,
  });
  const pMix = new NativeTextParser({ profile, mode: 'utf8', glyphs, config: cfgMix });
  pMix.appendText('雪恋交融 winter morning');
  const mixLines = extractLines(pMix).map((s) => s.trimEnd());
  assert.ok(
    mixLines.every((line) => !line.endsWith('wint') && !line.endsWith('morn')),
    `expected no mid-word split in mixed JP/EN text, got ${JSON.stringify(mixLines)}`,
  );
  assert.equal(
    mixLines.join(' ').replace(/\s+/g, ' '),
    '雪恋交融 winter morning',
    'mixed JP/EN text preserves full content',
  );

  // Japanese kinsoku with profmode=0 keeps closing punctuation / repeated ellipsis / opening bracket rules.
  const cfgJp = makeParserConfig(profile, 'utf8', {
    width: 170,
    height: 300,
    size: 24,
    margin: [0, 0, 48, 0],
    move: [0, 6],
    profEnable: 1,
    profmode: 0,
  });
  const pJp = new NativeTextParser({ profile, mode: 'utf8', glyphs, config: cfgJp });
  // 5 kanji = 120px <= 122px (170 - 48); '。' (24px) fits in 50px right-margin overhang!
  pJp.appendText('あいうえお。かきくけこ');
  const jpLines = extractLines(pJp);
  assert.equal(jpLines[0], 'あいうえお。', 'gyoto-forbidden period stays on line 0');
  assert.equal(jpLines[1], 'かきくけこ', 'next Japanese line starts after period');

  // Gyomatsu-forbidden opening bracket '「' rolls to next line instead of dangling at line end.
  const pOpen = new NativeTextParser({ profile, mode: 'utf8', glyphs, config: cfgJp });
  pOpen.appendText('あいうえ「かきくけこ」');
  const openLines = extractLines(pOpen);
  assert.equal(openLines[0], 'あいうえ', 'gyomatsu-forbidden 「 rolls off end of line 0');
  assert.ok(openLines[1].startsWith('「'), 'line 1 starts with 「');
});

test('Bug 4 end-to-end FES STRING8 & NVSTRING8: str layout profmode 1 wraps English cleanly on word boundaries', async () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const mono10 = {
    measure: (_font, text) => ({
      width: text.length * 10,
      height: 24,
      ascent: 20,
      descent: 4,
      averageWidth: 10,
      maximumWidth: 10,
    }),
    advance: () => 10,
    glyph: () => ({
      width: 10,
      height: 24,
      originX: 0,
      originY: 20,
      advanceX: 10,
      advanceY: 0,
      alpha: new Uint8Array(240).fill(255),
    }),
  };

  for (const [keyword, textCmd] of [
    ['STRING8', 'str str buses are never on time'],
    ['NVSTRING8', 'str insert\nstr apend buses are never on time'],
  ]) {
    const script = [
      '#DEFINE',
      'PLANE pl',
      `${keyword} str`,
      '#OBJECT VRAM POS SIZE PRI DISP PARENT',
      'str 0,0 160,200 60300 1 pl',
      '#START',
      'str reset',
      'str layout view 160 200',
      'str layout margin 0 0 48 0',
      'str layout size 24',
      'str layout move 0 6',
      'str layout profmode 1',
      'str layout prof_enable 1',
      'str layout fontfix 0',
      textCmd,
      'str draw -1',
      'str skip',
      'next IDLE',
      '#IDLE',
      'break',
    ].join('\n');

    const world = await defaultFESWorld(
      profile,
      { 'screen.fes': new TextEncoder().encode(script) },
      { glyphs: mono10 },
    );
    try {
      const h = await loadDefaultFES(world);
      await h.task.tick();
      await h.task.tick();
      const str = h.instance.byKey.get('str');
      const writer = await world.graphics.get(str.nativeTaskID).writer();
      const parser = keyword === 'NVSTRING8' ? writer.current() : writer.parser;
      assert.deepEqual(
        extractLines(parser).map((s) => s.trimEnd()),
        ['buses are', 'never on time'],
        `${keyword} with str layout profmode 1 must wrap on word boundaries`,
      );
    } finally {
      await world.close();
    }
  }
});

test('UTF-8 layoutText and kinsoku match Unicode U+3000 instead of CP932 0x8140', () => {
  const glyphs = makeGlyphs(14, 28);
  const withIndent = (profile, opts = {}) => {
    const cfg = makeParserConfig(profile, 'utf8', {
      width: 1000,
      height: 300,
      size: 28,
      margin: [0, 13, 60, 0],
      move: [0, 13],
      profEnable: 1,
      profmode: 0,
      ...opts,
    });
    new DataView(cfg.buffer).setInt32(108, 1, true); // c(30): layout indent = 1
    return cfg;
  };

  // 1. 2.6.1.92 (crBreaksLine=true): quoted dialogue with `\n` + U+3000 zeroes leading U+3000 so
  //    continuation lines align with the first character after `「` instead of double-indenting.
  const p92Quote = new NativeTextParser({
    profile: 'amakano2-plus-engine-2.6.1.92',
    mode: 'utf8',
    glyphs,
    config: withIndent('amakano2-plus-engine-2.6.1.92'),
  });
  p92Quote.appendText('「嗯，大家都理解了真正的我……\\n\u3000我就不用像以前那样伪装自己了」');
  p92Quote.parse();
  const qVis = p92Quote.rows.filter(textVisible);
  const enChar = qVis.find((r) => p92Quote.character(r) === '嗯');
  const leadSpace = qVis.find((r) => r[1] === 0x3000);
  const woChar = qVis.find((r) => p92Quote.character(r) === '我' && r[8] === 1);
  assert.ok(enChar && leadSpace && woChar);
  assert.equal(leadSpace[6], 0, 'leading U+3000 under active quote indent must zero width');
  assert.equal(woChar[4], enChar[4], 'line 2 first character must align directly under 嗯');

  // 2. 2.6.1.92 (crBreaksLine=true): mid-line U+3000 keeps full width, and narration without
  //    opening quote (indentOffset === 0) preserves explicit `\n` + U+3000 paragraph indentation.
  const p92Mid = new NativeTextParser({
    profile: 'amakano2-plus-engine-2.6.1.92',
    mode: 'utf8',
    glyphs,
    config: withIndent('amakano2-plus-engine-2.6.1.92'),
  });
  p92Mid.appendText('「你好\u3000世界」');
  p92Mid.parse();
  assert.equal(
    p92Mid.rows.find((r) => r[1] === 0x3000)[6],
    28,
    'mid-line U+3000 must retain full glyph width',
  );

  const p92Narr = new NativeTextParser({
    profile: 'amakano2-plus-engine-2.6.1.92',
    mode: 'utf8',
    glyphs,
    config: withIndent('amakano2-plus-engine-2.6.1.92'),
  });
  p92Narr.appendText('第一行。\\n\u3000第二行。');
  p92Narr.parse();
  const nSpace = p92Narr.rows.find((r) => r[1] === 0x3000);
  const nSecond = p92Narr.rows.find((r) => p92Narr.character(r) === '第' && r[8] === 1);
  assert.equal(nSpace[6], 28, 'narration without quote indent keeps explicit U+3000 width');
  assert.equal(nSecond[4], 28, 'narration line 2 keeps single U+3000 indent');

  // 3. 2.6.1.76 (crBreaksLine=false): UTF-8 leading U+3000 on line 2 zeroes width.
  const p76 = new NativeTextParser({
    profile: 'nekopara-vol3-engine-2.6.1.76',
    mode: 'utf8',
    glyphs,
    config: withIndent('nekopara-vol3-engine-2.6.1.76'),
  });
  p76.appendText('「第一行\\n\u3000第二行」');
  p76.parse();
  const v76 = p76.rows.filter(textVisible);
  const first76 = v76.find((r) => p76.character(r) === '第' && r[8] === 0);
  const second76 = v76.find((r) => p76.character(r) === '第' && r[8] === 1);
  assert.equal(v76.find((r) => r[1] === 0x3000)[6], 0);
  assert.equal(second76[4], first76[4]);

  // 4. UTF-8 kinsoku recognizes U+3000 as a hanging space rather than pulling back the prior char.
  const pKinsoku = new NativeTextParser({
    profile: 'amakano2-plus-engine-2.6.1.92',
    mode: 'utf8',
    glyphs,
    config: makeParserConfig('amakano2-plus-engine-2.6.1.92', 'utf8', {
      width: 140,
      height: 300,
      size: 28,
      margin: [0, 0, 28, 0], // usable width = 112px = exactly 4 fullwidth chars; remaining budget = 28px
      move: [0, 6],
      profEnable: 1,
      profmode: 0,
    }),
  });
  pKinsoku.appendText('あいうえ\u3000かきくけ');
  const kLines = extractLines(pKinsoku);
  assert.equal(kLines[0], 'あいうえ\u3000', 'trailing U+3000 hangs on line 0 without pulling え');
  assert.equal(kLines[1], 'かきくけ');
});
