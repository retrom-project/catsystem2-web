// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeSceneReader } from '../src/native/scene-data.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { detectSceneTextEncodingFromChunks, encodeNarrowBytes } from '../src/native/data-text.mjs';
import { CatSystem2, detectGameSceneTextEncoding } from '../src/engine.mjs';
import { GameFiles, BlobFile } from '../src/files.mjs';
import { kif } from './helpers.mjs';
import {
  ordinaryStartupGame,
  StartupCanvas,
  startupEnvironment,
} from './fixtures/ordinary-startup.mjs';

function cst(records) {
  const strings = [],
    offsets = [];
  for (const [kind, bytes] of records) {
    offsets.push(strings.length);
    strings.push(1, kind, ...bytes, 0);
  }
  const pool = 24 + records.length * 4,
    body = new Uint8Array(pool + strings.length),
    view = new DataView(body.buffer);
  [body.length - 16, 1, 8, pool - 16, records.length, 0].forEach((n, i) =>
    view.setUint32(i * 4, n, true),
  );
  offsets.forEach((n, i) => view.setUint32(24 + i * 4, n, true));
  body.set(strings, pool);
  const file = new Uint8Array(16 + body.length),
    outer = new DataView(file.buffer);
  file.set(new TextEncoder().encode('CatScene'));
  outer.setUint32(12, body.length, true);
  file.set(body, 16);
  return file;
}

test('CST UTF-8 display reads honor GBK while commands and source markers keep CP932', async () => {
  const reader = new NativeSceneReader(),
    records = [
      [0x20, encodeNarrowBytes('中文正文', 'gbk')],
      [0x21, encodeNarrowBytes('角色名', 'gbk')],
      [0x30, encodeCP932('next 日本語')],
      [0xf0, encodeCP932('原本の名前')],
    ],
    file = cst(records),
    before = file.slice(),
    decode = new TextDecoder();
  assert.equal(await reader.load(file), true);
  for (const [index, expected] of ['中文正文', '角色名', 'next 日本語', '原本の名前'].entries())
    assert.equal(
      decode.decode(reader.text(0, index, { toUTF8: true, textEncoding: 'gbk' })),
      expected,
    );
  assert.deepEqual(reader.text(0, 0), records[0][1]);
  assert.deepEqual(file, before);
});

test('CST UTF-8 display conversion accepts an instance map without changing command bytes', async () => {
  const reader = new NativeSceneReader(),
    map = new Uint16Array(65536);
  map[0x925a] = 0x6d77;
  await reader.load(cst([[0x20, Uint8Array.of(0x92, 0x5a)]]));
  assert.equal(
    new TextDecoder().decode(
      reader.text(0, 0, { toUTF8: true, textEncoding: 'big5', textCharacterMap: map }),
    ),
    '海',
  );
});

test('explicit UTF8 scene sources pass display bytes strictly while commands and markers retain CP932', async () => {
  const reader = new NativeSceneReader(),
    utf8 = new TextEncoder(),
    records = [
      [0x20, utf8.encode('中文正文♪')],
      [0x21, utf8.encode('角色名')],
      [0x30, encodeCP932('next 日本語')],
      [0xf0, encodeCP932('原本の名前')],
    ],
    file = cst(records),
    original = file.slice();
  await reader.load(file);
  for (const [index, expected] of ['中文正文♪', '角色名', 'next 日本語', '原本の名前'].entries())
    assert.equal(
      new TextDecoder().decode(reader.text(0, index, { toUTF8: true, textEncoding: 'utf8' })),
      expected,
    );
  assert.deepEqual(reader.text(0, 0, { toUTF8: true, textEncoding: 'utf8' }), records[0][1]);
  assert.deepEqual(reader.text(0, 2), records[2][1]);
  assert.deepEqual(file, original);
});

test('explicit GBK is retained for bytes that are also valid UTF8, and invalid UTF8 is rejected', async () => {
  const reader = new NativeSceneReader();
  await reader.load(
    cst([
      [0x20, Uint8Array.of(0xc2, 0xa9)],
      [0x20, Uint8Array.of(0xe4, 0xb8)],
    ]),
  );
  assert.equal(
    new TextDecoder().decode(reader.text(0, 0, { toUTF8: true, textEncoding: 'gbk' })),
    '漏',
  );
  assert.equal(
    new TextDecoder().decode(reader.text(0, 0, { toUTF8: true, textEncoding: 'utf8' })),
    '©',
  );
  assert.throws(
    () => reader.text(0, 1, { toUTF8: true, textEncoding: 'utf8' }),
    /UTF-8|encoded data/i,
  );
});

test('explicit UTF8 initializes a separate scene codec and Chinese fallback without changing narrow resource semantics', async () => {
  const environment = startupEnvironment();
  let player;
  try {
    const profile = 'nekopara-vol3-engine-2.6.1.76',
      game = await ordinaryStartupGame(profile, { sound: false });
    player = new CatSystem2({
      game,
      nativeProfile: profile,
      textEncoding: 'utf8',
      canvas: new StartupCanvas(),
      audioContext: { currentTime: 0, close: async () => {} },
      randomSeed: 17,
    });
    await player.initialize({ gameSave: null });
    assert.equal(player.narrowEncoding, 'cp932');
    assert.equal(player.sceneTextEncoding, 'utf8');
    assert.equal(player.world.narrowEncoding, 'cp932');
    assert.equal(player.world.sceneTextEncoding, 'utf8');
    assert.ok(player.textGlyphFallbackFamilies().includes('Noto Sans CJK SC'));
    assert.ok(player.textGlyphFallbackFamilies().includes('Noto Sans CJK TC'));
  } finally {
    await player?.dispose();
    environment.restore();
  }
});

test('explicit UTF8 rejects a native ABI without a UTF8 text core', async () => {
  const environment = startupEnvironment();
  let player;
  try {
    const profile = 'grisaia-jp-engine-2.6.1.23',
      game = await ordinaryStartupGame(profile, { sound: false });
    player = new CatSystem2({
      game,
      nativeProfile: profile,
      textEncoding: 'utf8',
      canvas: new StartupCanvas(),
      audioContext: { currentTime: 0, close: async () => {} },
    });
    await assert.rejects(
      player.initialize({ gameSave: null }),
      /does not support UTF-8 scene text/,
    );
    assert.equal(player.world, undefined);
  } finally {
    await player?.dispose();
    environment.restore();
  }
});

const memSource = (bytes) => ({
  size: bytes.length,
  read: async (offset = 0, length = bytes.length - offset) =>
    bytes.subarray(offset, offset + length),
});

test('detectSceneTextEncodingFromChunks classifies UTF-8, GBK, and CP932 without false positives', () => {
  const utf8 = new TextEncoder();
  const utf8Cn = [
    utf8.encode('「早上好，今天天气真不错。我们一起去学校吧！」'),
    utf8.encode('「这是简体中文的测试台词，用于验证自动编码检测。」'),
  ];
  assert.equal(detectSceneTextEncodingFromChunks(utf8Cn), 'utf8');

  const utf8Jp = [
    utf8.encode('「おはようございます。今日はいい天気ですね。学校へ行きましょう！」'),
  ];
  assert.equal(detectSceneTextEncodingFromChunks(utf8Jp), 'utf8');

  const gbkCn = [
    encodeNarrowBytes('「早上好，今天天气真不错。我们一起去学校吧！」', 'gbk'),
    encodeNarrowBytes('「这是简体中文的测试台词，用于验证自动编码检测。」', 'gbk'),
  ];
  assert.equal(detectSceneTextEncodingFromChunks(gbkCn), 'gbk');

  // GBK bytes that coincidentally decode as valid 2-byte UTF-8 ("小雪" -> "Сѩ") classify as GBK, never UTF-8.
  const xiaoxue = Uint8Array.from([0xd0, 0xa1, 0xd1, 0xa9]);
  assert.equal(detectSceneTextEncodingFromChunks(Array.from({ length: 10 }, () => xiaoxue)), 'gbk');

  const sjisJp = [
    encodeCP932('「おはようございます。今日はいい天気ですね。学校へ行きましょう！」'),
    encodeCP932('「放課後は部活のあとに駅前の喫茶店へ寄ろうと思います。」'),
  ];
  assert.equal(detectSceneTextEncodingFromChunks(sjisJp), 'cp932');

  assert.equal(detectSceneTextEncodingFromChunks([utf8.encode('ASCII only line 12345')]), 'cp932');
});

test('detectGameSceneTextEncoding prioritizes active overlay and update*.int .cst files over base scene.int', async () => {
  const utf8 = new TextEncoder();
  const startup = utf8.encode(
    '<?xml version="1.0" encoding="UTF-8"?><document><INT><int00><name>scene</name><int>scene.int</int><ext>cst</ext><dir>scene</dir></int00></INT></document>',
  );
  const jpCst = cst([
    [0x21, encodeCP932('主人公')],
    [0x20, encodeCP932('「おはようございます。今日はいい天気ですね。学校へ行きましょう！」')],
    [0x20, encodeCP932('「放課後は駅前の喫茶店へ寄ってから帰りましょう。」')],
  ]);
  const utf8Cst = cst([
    [0x21, utf8.encode('主角')],
    [0x20, utf8.encode('「早上好，今天天气真不错。我们一起去学校吧！」')],
    [0x20, utf8.encode('「这是简体中文的测试台词，用于验证自动编码检测。」')],
  ]);
  const gbkCst = cst([
    [0x21, encodeNarrowBytes('主角', 'gbk')],
    [0x20, encodeNarrowBytes('「早上好，今天天气真不错。我们一起去学校吧！」', 'gbk')],
    [0x20, encodeNarrowBytes('「这是简体中文的测试台词，用于验证自动编码检测。」', 'gbk')],
  ]);
  const commandOnlyCst = cst([
    [0x30, encodeCP932('bg 0 bg001')],
    [0x30, encodeCP932('wait 60')],
  ]);
  const baseSceneEntries = Array.from({ length: 10 }, (_, i) => [`0${i}_base.cst`, jpCst]);

  // 1. UTF-8 overlay archive sorting alphabetically after base scenes wins via overlay tier.
  const utf8OverlayGame = new GameFiles(
    new Map([
      ['startup.xml', memSource(startup)],
      ['scene.int', memSource(kif(baseSceneEntries))],
      [
        '.retrom/patches/cn/update04.int',
        memSource(
          kif([
            ['00_boot.cst', commandOnlyCst],
            ['zz_patch.cst', utf8Cst],
          ]),
        ),
      ],
    ]),
    { overlayRoots: ['.retrom/patches/cn'] },
  );
  await utf8OverlayGame.open();
  assert.equal(await detectGameSceneTextEncoding(utf8OverlayGame), 'utf8');

  // 2. Loose GBK overlay .cst wins over JP base scene.int.
  const gbkOverlayGame = new GameFiles(
    new Map([
      ['startup.xml', memSource(startup)],
      ['scene.int', memSource(kif(baseSceneEntries))],
      ['.retrom/patches/cn/scene/zz_patch.cst', memSource(gbkCst)],
    ]),
    { overlayRoots: ['.retrom/patches/cn'] },
  );
  await gbkOverlayGame.open();
  assert.equal(await detectGameSceneTextEncoding(gbkOverlayGame), 'gbk');

  // 3. Base update05.int override archive wins over JP base scene.int.
  const updateOverrideGame = new GameFiles(
    new Map([
      ['startup.xml', memSource(startup)],
      ['scene.int', memSource(kif(baseSceneEntries))],
      ['update05.int', memSource(kif([['zz_patch.cst', gbkCst]]))],
    ]),
  );
  await updateOverrideGame.open();
  assert.equal(await detectGameSceneTextEncoding(updateOverrideGame), 'gbk');

  // 4. Unpatched JP base stays cp932.
  const jpGame = new GameFiles(
    new Map([
      ['startup.xml', memSource(startup)],
      ['scene.int', memSource(kif(baseSceneEntries))],
    ]),
  );
  await jpGame.open();
  assert.equal(await detectGameSceneTextEncoding(jpGame), 'cp932');
});

test('CatSystem2 textEncoding="auto" auto-detects UTF-8 overlay scenes on UTF-8 ABIs and enables CJK fallbacks', async () => {
  const environment = startupEnvironment();
  let player;
  try {
    const profile = 'nekopara-vol3-engine-2.6.1.76',
      utf8 = new TextEncoder(),
      template = await ordinaryStartupGame(profile, { sound: false }),
      utf8Cst = cst([
        [0x21, utf8.encode('女主角')],
        [0x20, utf8.encode('「早上好，今天天气真不错。我们一起去学校吧！」')],
        [0x20, utf8.encode('「这是简体中文的测试台词，用于验证自动编码检测。」')],
      ]),
      input = new Map(template.input);
    input.set(
      '.retrom/patches/cn/update04.int',
      new BlobFile(new Blob([kif([['zz_patch.cst', utf8Cst]])])),
    );
    const game = new GameFiles(input, { overlayRoots: ['.retrom/patches/cn'] });
    await game.open();
    player = new CatSystem2({
      game,
      nativeProfile: profile,
      textEncoding: 'auto',
      canvas: new StartupCanvas(),
      audioContext: { currentTime: 0, close: async () => {} },
      randomSeed: 17,
    });
    await player.initialize({ gameSave: null });
    assert.equal(player.narrowEncoding, 'cp932');
    assert.equal(player.sceneTextEncoding, 'utf8');
    assert.equal(player.world.sceneTextEncoding, 'utf8');
    assert.ok(player.textGlyphFallbackFamilies().includes('Noto Sans CJK SC'));
  } finally {
    await player?.dispose();
    environment.restore();
  }
});
