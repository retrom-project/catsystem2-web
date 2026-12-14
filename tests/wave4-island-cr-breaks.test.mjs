// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { NativeTextParser, parserDefaults } from '../src/native/text-parser.mjs';
import { textVisible } from '../src/native/text-layout.mjs';
import { JSTextRuntime } from '../src/native/text-core.mjs';
import { nvTextConfig } from '../src/native/text-config.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { translation } from './helpers.mjs';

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
    width = 1280,
    height = 720,
    size = 28,
    margin = [0, 8, 48, 0],
    move = [0, 8],
    profEnable = 1,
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
  return cfg;
}

function makeCST(blocks) {
  const lines = blocks.flat();
  const strings = [];
  const offsets = [];
  for (const [kind, text] of lines) {
    offsets.push(strings.length);
    strings.push(1, kind, ...encodeCP932(text), 0);
  }
  const body = new Uint8Array(16 + blocks.length * 8 + lines.length * 4 + strings.length);
  const view = new DataView(body.buffer);
  const header = [
    body.length - 16,
    blocks.length,
    blocks.length * 8,
    blocks.length * 8 + lines.length * 4,
  ];
  header.forEach((value, i) => view.setUint32(i * 4, value, true));
  let start = 0;
  blocks.forEach((block, i) => {
    view.setUint32(16 + i * 8, block.length, true);
    view.setUint32(20 + i * 8, start, true);
    start += block.length;
  });
  offsets.forEach((offset, i) => view.setUint32(16 + blocks.length * 8 + i * 4, offset, true));
  body.set(strings, 16 + header[3]);
  const payload = deflateSync(body);
  const file = new Uint8Array(16 + payload.length);
  const fileView = new DataView(file.buffer);
  file.set(new TextEncoder().encode('CatScene'));
  fileView.setUint32(8, payload.length, true);
  fileView.setUint32(12, body.length, true);
  file.set(payload, 16);
  return file;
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

test('island-engine-2.6.1.80 (utf8 & nv8): crBreaksLine honors bare \\r vertical breaks despite maxOperation=19', () => {
  const profile = 'island-engine-2.6.1.80';
  const abi = nativeABI(profile);
  assert.equal(abi.text.resourceMessages.maxOperation, 19);
  assert.equal(abi.text.utf8CrBreaksLine, true);

  const glyphs = makeGlyphs(14, 28);
  for (const [mode, breaks, margin, move, sample] of [
    ['nv8', 6, [0, 12, 48, 0], [0, 15], '\\cd0xffffff;\\r\\r\\r\\r\\r\\r\\pc这是岛屿的开端。'],
    [
      'utf8',
      10,
      [0, 8, 48, 0],
      [0, 8],
      '\\cd0xffffff;\\r\\r\\r\\r\\r\\r\\r\\r\\r\\r\\pcEND: Butterfly Effect',
    ],
  ]) {
    const cfg = makeParserConfig(profile, mode, {
      width: 1280,
      height: 720,
      size: 28,
      margin,
      move,
    });
    const parser = new NativeTextParser({ profile, mode, glyphs, config: cfg });
    assert.equal(parser.crBreaksLine, true, `${mode} must enable crBreaksLine on 2.6.1.80`);
    assert.ok(
      parser.profiles[0].has(8213),
      `${mode} on 2.6.1.80 must load utf8FullTextProfiles (including U+2015)`,
    );

    parser.appendText(sample);
    parser.parse();

    const controls = parser.rows.filter((r) => !textVisible(r));
    assert.equal(
      controls.filter((r) => r[1] === 8).length,
      breaks,
      `${mode}: expected ${breaks} token-8 \\r records`,
    );
    for (const ctrl of controls) {
      assert.equal(ctrl[6], 0, `${mode}: control token ${ctrl[1]} must have 0 width`);
    }

    const visible = parser.rows.filter(textVisible);
    assert.ok(visible.length > 0);
    assert.equal(visible[0][8], breaks, `${mode}: text must sit on lineID ${breaks}`);
    assert.equal(
      visible[0][5],
      margin[1] + breaks * (28 + move[1]),
      `${mode}: text y must advance by ${breaks} vertical lines`,
    );
    assert.equal(parser.lineCount(), breaks + 1, `${mode}: lineCount must count bare \\r breaks`);

    const leftGap = visible[0][4] - margin[0];
    const last = visible.at(-1);
    const rightGap = 1280 - margin[2] - (last[4] + last[6]);
    assert.ok(
      Math.abs(leftGap - rightGap) <= 1,
      `${mode}: expected balanced \\pc centering, got leftGap=${leftGap} rightGap=${rightGap}`,
    );
  }
});

test('island-engine-2.6.1.80 NV8: nv8FullCRScan preserves all leading \\r tokens and tracks pendingCR cleanly', async () => {
  const profile = 'island-engine-2.6.1.80';
  const glyphs = makeGlyphs(14, 28);
  const runtime = new JSTextRuntime({ profile }, { glyphs });
  const writer = await runtime.create('nv8');
  try {
    assert.equal(writer.nv8FullCRScan, true, '2.6.1.80 NV8 must enable nv8FullCRScan');

    const cfg = nvTextConfig(profile, null, { utf8: true });
    const v = new DataView(cfg.buffer);
    v.setInt32(0, 1280, true);
    v.setInt32(4, 720, true);
    cfg.set(
      makeParserConfig(profile, 'utf8', {
        width: 1280,
        height: 720,
        size: 28,
        margin: [0, 12, 48, 0],
        move: [0, 15],
      }),
      24,
    );
    await writer.configure(cfg);
    await writer.section();

    await writer.append('\\r\\r\\r\\r\\r\\r\\pc开场居中独白');
    await writer.parse();
    const first = writer.current();
    assert.equal(
      first.rows.filter((r) => r[1] === 8).length,
      6,
      'all 6 leading \\r tokens must be retained without legacy stripping',
    );
    const firstVisible = first.rows.find(textVisible);
    assert.equal(firstVisible[8], 6);
    assert.equal(firstVisible[5], 12 + 6 * (28 + 15));

    // section() must reset pendingCR so a speaker name in the next section receives no spurious \n.
    await writer.section();
    await writer.appendSecondary('凛音');
    await writer.parse();
    assert.equal(
      writer.current(true).rows.filter((r) => r[1] === 0).length,
      0,
      'section() must reset pendingCR before next section secondary text',
    );

    // Mid-text \r\r increments crCount from 1 to 3 before secondary append.
    await writer.section();
    await writer.append('前文\\r\\r后文');
    await writer.appendSecondary('切那');
    await writer.parse();
    assert.equal(
      writer.current(true).rows.filter((r) => r[1] === 0).length,
      3,
      'mid-text \\r\\r in 2.6.1.80 NV8 increments crCount from 1 to 3',
    );
  } finally {
    await writer.close();
  }
});

test('island-engine-2.6.1.80 end-to-end FES NVSTRING8 (novelwnd) & STRING8 (mes_nownd) honor bare \\r vertical offsets', async () => {
  const profile = 'island-engine-2.6.1.80';
  const glyphs = makeGlyphs(14, 28);

  const cases = [
    {
      name: 'NVSTRING8 (novelwnd.fes)',
      keyword: 'NVSTRING8',
      margin: [0, 12, 48, 0],
      move: [0, 15],
      breaks: 6,
      commands: 'str insert\nstr apend \\cd0xffffff;\\r\\r\\r\\r\\r\\r\\pc沉睡在孤岛的梦境中。',
    },
    {
      name: 'STRING8 (mes_nownd.fes)',
      keyword: 'STRING8',
      margin: [0, 8, 48, 0],
      move: [0, 8],
      breaks: 10,
      commands:
        'str apend \\cd0xffffff;\\r\\r\\r\\r\\r\\r\\r\\r\\r\\r\\pcＥＮＤ『崭新的世界，真正的自己』',
    },
  ];

  for (const c of cases) {
    const script = [
      '#DEFINE',
      'PLANE pl',
      `${c.keyword} str`,
      '#OBJECT VRAM POS SIZE PRI DISP PARENT',
      'str 0,0 1280,720 60200 1 pl',
      '#START',
      'str reset',
      'str layout view 1280 720',
      'str layout size 18 22 28 36 42',
      `str layout margin ${c.margin.join(' ')}`,
      `str layout move ${c.move.join(' ')}`,
      'str layout scrolltype 0',
      'str layout indent 1',
      'str layout fontfix 0',
      c.commands,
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
      const writer = await world.graphics.get(str.nativeTaskID).writer();
      const parser = c.keyword === 'NVSTRING8' ? writer.current() : writer.parser;
      assert.ok(parser, `${c.name}: expected active parser`);
      const visible = parser.rows.filter(textVisible);
      assert.ok(visible.length > 0, `${c.name}: expected visible glyphs`);
      assert.equal(
        visible[0][8],
        c.breaks,
        `${c.name}: expected lineID ${c.breaks} after ${c.breaks} \\r breaks`,
      );
      assert.equal(
        visible[0][5],
        c.margin[1] + c.breaks * (28 + c.move[1]),
        `${c.name}: expected y offset ${c.margin[1] + c.breaks * (28 + c.move[1])}`,
      );
      assert.equal(parser.lineCount(), c.breaks + 1, `${c.name}: lineCount must include \\r lines`);
    } finally {
      await world.close();
    }
  }
});

test('island-engine-2.6.1.80 CSTL 0x1F joining: \\r\\x1f\\r\\x1f\\pc vertical offset, \\n\\x1f multi-line join, and mixed \\r+\\n', async () => {
  const profile = 'island-engine-2.6.1.80';
  const glyphs = makeGlyphs(14, 28);
  const cstBytes = makeCST([
    [[0x20, 'placeholder0']],
    [[0x20, 'placeholder1']],
    [[0x20, 'placeholder2']],
  ]);
  const cstlBytes = translation(
    ['cn', 'jp'],
    [
      {
        cn: ['', '\\r\x1f'.repeat(9) + '\\pcＥＮＤ　『蝴蝶效应』'],
        jp: ['', '\\r\x1f'.repeat(9) + '\\pcＥＮＤ　『バタフライ・エフェクト』'],
      },
      {
        cn: ['', '『谢谢①\\n\x1f以后每天都能见面了呢①』'],
        jp: ['', '『ありがとう①\\n\x1fこれからも毎日会えるね①』'],
      },
      {
        cn: [
          '',
          '\\r\x1f'.repeat(8) + '\\pc是一场即使超出了肉体的极限\\n也仍然无法分出胜负的壮烈战斗。',
        ],
        jp: [
          '',
          '\\r\x1f'.repeat(8) + '\\pc肉体の限界を超えてもなお\\n決着の付かない壮絶なつばぜり合い。',
        ],
      },
    ],
  );

  const scene = new NativeSceneData({ languages: ['cn', 'jp'] });
  const files = new Map([
    ['island.cst', cstBytes],
    ['island.cstl', cstlBytes],
  ]);
  await scene.load('island.cst', async (name) => files.get(name) ?? null);

  // 1) \r\x1f * 9 + \pc... joins 0x1F with "" -> 9 vertical \r breaks in both STRING8 and NVSTRING8.
  const endBytes = scene.reader.text(0, 0, { language: 'cn', toUTF8: true });
  assert.equal(
    new TextDecoder().decode(endBytes),
    '\\r'.repeat(9) + '\\pcＥＮＤ　『蝴蝶效应』',
    'CSTL 0x1F segments must join with empty string',
  );

  const runtime = new JSTextRuntime({ profile }, { glyphs });
  const str8 = await runtime.create('utf8');
  const nv8 = await runtime.create('nv8');
  try {
    const strCfg = makeParserConfig(profile, 'utf8', {
      width: 1280,
      height: 720,
      size: 28,
      margin: [0, 8, 48, 0],
      move: [0, 8],
    });
    await str8.configure(strCfg);
    await str8.appendEncoded(endBytes);
    await str8.parse();
    const strVis = str8.parser.rows.find(textVisible);
    assert.equal(strVis[8], 9, 'STRING8 CSTL 9x \\r\\x1f must land on line 9');
    assert.equal(strVis[5], 8 + 9 * (28 + 8), 'STRING8 CSTL 9x \\r\\x1f y offset');
    assert.equal(await str8.lineCount(), 10);

    const nvCfg = nvTextConfig(profile, null, { utf8: true });
    new DataView(nvCfg.buffer).setInt32(0, 1280, true);
    new DataView(nvCfg.buffer).setInt32(4, 720, true);
    nvCfg.set(
      makeParserConfig(profile, 'utf8', {
        width: 1280,
        height: 720,
        size: 28,
        margin: [0, 12, 48, 0],
        move: [0, 15],
      }),
      24,
    );
    await nv8.configure(nvCfg);
    await nv8.section();
    await nv8.appendEncoded(endBytes);
    await nv8.parse();
    const nvVis = nv8.current().rows.find(textVisible);
    assert.equal(nvVis[8], 9, 'NVSTRING8 CSTL 9x \\r\\x1f must land on line 9');
    assert.equal(nvVis[5], 12 + 9 * (28 + 15), 'NVSTRING8 CSTL 9x \\r\\x1f y offset');

    // 2) \n\x1f multi-line CN entry must join with "" (NOT \n) -> exact 2 lines, no blank line.
    const multiBytes = scene.reader.text(1, 0, { language: 'cn', toUTF8: true });
    assert.equal(
      new TextDecoder().decode(multiBytes),
      '『谢谢①\\n以后每天都能见面了呢①』',
      '\\n\\x1f must join with empty string without duplicating newline',
    );
    await str8.clear();
    await str8.appendEncoded(multiBytes);
    await str8.parse();
    assert.equal(await str8.lineCount(), 2, '\\n\\x1f must produce exactly 2 lines');
    assert.deepEqual(extractLines(str8.parser), ['『谢谢①', '以后每天都能见面了呢①』']);

    // 3) Mixed 8x \r\x1f + \n two-line centered narration -> lines 8 and 9, lineCount 10.
    const mixedBytes = scene.reader.text(2, 0, { language: 'cn', toUTF8: true });
    await str8.clear();
    await str8.appendEncoded(mixedBytes);
    await str8.parse();
    assert.equal(await str8.lineCount(), 10);
    const mixedLines = extractLines(str8.parser);
    assert.equal(mixedLines.length, 10);
    assert.equal(mixedLines[8], '是一场即使超出了肉体的极限');
    assert.equal(mixedLines[9], '也仍然无法分出胜负的壮烈战斗。');
  } finally {
    await str8.close();
    await nv8.close();
  }
});

test('island-engine-2.6.1.80 UTF-8 profileEncoded walks every UTF-16 unit (step=1) while 2.6.1.76 keeps step=3', async () => {
  const glyphs = makeGlyphs(14, 24);
  const sample = new TextEncoder().encode('あいうえおか');

  const rt80 = new JSTextRuntime({ profile: 'island-engine-2.6.1.80' }, { glyphs });
  const w80 = await rt80.create('utf8');
  const rt76 = new JSTextRuntime({ profile: 'nekopara-vol3-engine-2.6.1.76' }, { glyphs });
  const w76 = await rt76.create('utf8');
  try {
    await w80.resourceMessage(19, 1, 0);
    await w80.profileEncoded(1, sample);
    assert.deepEqual(
      [...w80.parser.profiles[1]],
      [...'あいうえおか'].map((ch) => ch.charCodeAt(0)),
      '2.6.1.80 UTF-8 profileEncoded must add every UTF-16 code unit (step=1)',
    );

    await w76.resourceMessage(19, 1, 0);
    await w76.profileEncoded(1, sample);
    assert.deepEqual(
      [...w76.parser.profiles[1]],
      ['あ'.charCodeAt(0), 'え'.charCodeAt(0)],
      '2.6.1.76 UTF-8 profileEncoded must preserve legacy step=3 walk',
    );
  } finally {
    await w80.close();
    await w76.close();
  }
});

test('island-engine-2.6.1.80 CP932 (utfMode=0) and 2.6.1.76 UTF-8 preserve legacy bare \\r non-regression', async () => {
  const glyphs = makeGlyphs(14, 24);

  // 1) 2.6.1.80 CP932 STRING / NVSTRING (e.g. utfMode=0 games) must remain completely unaffected.
  const cfg80Cp = makeParserConfig('island-engine-2.6.1.80', 'cp932', {
    width: 800,
    height: 600,
    size: 24,
    margin: [20, 40, 20, 0],
    move: [0, 10],
  });
  const p80Cp = new NativeTextParser({
    profile: 'island-engine-2.6.1.80',
    mode: 'cp932',
    glyphs,
    config: cfg80Cp,
  });
  assert.equal(p80Cp.crBreaksLine, false, '2.6.1.80 CP932 must not enable crBreaksLine');
  p80Cp.appendText('\\r\\r\\rHello');
  p80Cp.parse();
  const vis80Cp = p80Cp.rows.find(textVisible);
  assert.equal(vis80Cp[8], 0, '2.6.1.80 CP932 keeps bare \\r on line 0');
  assert.equal(vis80Cp[5], 40, '2.6.1.80 CP932 does not advance y on bare \\r');
  assert.equal(p80Cp.lineCount(), 1, '2.6.1.80 CP932 lineCount ignores bare \\r');

  const rt80 = new JSTextRuntime({ profile: 'island-engine-2.6.1.80' }, { glyphs });
  const w80Nv = await rt80.create('nv');
  try {
    assert.equal(w80Nv.nv8FullCRScan, false, '2.6.1.80 CP932 NV must keep nv8FullCRScan=false');
    await w80Nv.configure(nvTextConfig('island-engine-2.6.1.80', null, { utf8: false }));
    await w80Nv.section();
    await w80Nv.append('\\r\\r\\rX');
    await w80Nv.parse();
    assert.equal(
      w80Nv.current().rows.filter((r) => r[1] === 8).length,
      1,
      '2.6.1.80 CP932 NV preserves legacy (count - 1) * 2 leading-\\r strip',
    );
  } finally {
    await w80Nv.close();
  }

  // 2) 2.6.1.76 UTF-8 (STRING8 & NVSTRING8) must preserve legacy bare \r non-regression.
  assert.ok(
    !nativeABI('nekopara-vol3-engine-2.6.1.76').text.utf8CrBreaksLine,
    '2.6.1.76 must keep utf8CrBreaksLine falsy',
  );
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
  assert.equal(p76.crBreaksLine, false, '2.6.1.76 UTF-8 must keep crBreaksLine=false');
  p76.appendText('\\r\\r\\rHello');
  p76.parse();
  const vis76 = p76.rows.find(textVisible);
  assert.equal(vis76[8], 0, '2.6.1.76 UTF-8 keeps bare \\r on line 0');
  assert.equal(vis76[5], 40, '2.6.1.76 UTF-8 does not advance y on bare \\r');
  assert.equal(p76.lineCount(), 1, '2.6.1.76 UTF-8 lineCount ignores bare \\r');

  const rt76 = new JSTextRuntime({ profile: 'nekopara-vol3-engine-2.6.1.76' }, { glyphs });
  const w76Nv8 = await rt76.create('nv8');
  try {
    assert.equal(w76Nv8.nv8FullCRScan, false, '2.6.1.76 NV8 must keep nv8FullCRScan=false');
    await w76Nv8.configure(nvTextConfig('nekopara-vol3-engine-2.6.1.76', null, { utf8: true }));
    await w76Nv8.section();
    await w76Nv8.append('\\r\\r\\rX');
    await w76Nv8.parse();
    assert.equal(
      w76Nv8.current().rows.filter((r) => r[1] === 8).length,
      1,
      '2.6.1.76 NV8 preserves legacy (count - 1) * 2 leading-\\r strip',
    );
  } finally {
    await w76Nv8.close();
  }
});
