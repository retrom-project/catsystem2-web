// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cp932LiteralDisplaySpans,
  decodeNarrowBytes,
  detectFESProgramEncoding,
  detectFESTextEncoding,
  encodeNarrowBytes,
} from '../src/native/data-text.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';

const utf8 = (text) => new TextEncoder().encode(text);
const join = (...parts) => Uint8Array.from(parts.flatMap((part) => [...part]));
const parserText = (parser) => {
  parser.parse();
  return parser.rows
    .filter((row) => row[1] > 9 && row[1] !== 65535)
    .map((row) => parser.character(row))
    .join('');
};

test('detectFESTextEncoding and detectFESProgramEncoding classify CP932, GBK, Big5, UTF-8 and pure ASCII accurately', () => {
  // Pure ASCII returns null.
  assert.equal(detectFESTextEncoding(utf8('name apend $str1001'), 'gbk'), null);
  assert.equal(
    detectFESProgramEncoding(parseProgram(utf8('#START\nname apend $str1001\n')), 'gbk'),
    null,
  );

  // Grisaia Rakuen meswnd.fes pattern: only CP932 brackets 0x8179 / 0x817a.
  const cp932Brackets = join(
    utf8('name apend '),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1001'),
    Uint8Array.of(0x81, 0x7a),
  );
  assert.equal(detectFESTextEncoding(cp932Brackets, 'gbk'), 'cp932');
  assert.equal(
    detectFESProgramEncoding(
      parseProgram(join(utf8('#START\n'), cp932Brackets, utf8('\n'))),
      'gbk',
    ),
    'cp932',
  );

  // Secret Game 2 config.fes pattern: CP932 fullwidth Latin only.
  assert.equal(
    detectFESTextEncoding(encodeCP932('str[0] str \\pcＲＥＢＥＬＬＩＯＮＳ'), 'gbk'),
    'cp932',
  );

  // Amakano config_basic.fes pattern: CP932 Japanese kana + kanji.
  assert.equal(
    detectFESTextEncoding(encodeCP932('str[0] str メッセージ速度のサンプルです。'), 'gbk'),
    'cp932',
  );

  // GBK-translated brackets (A1 BE / A1 BF) without any hanzi stay GBK.
  const gbkBrackets = join(
    utf8('name apend '),
    encodeNarrowBytes('【', 'gbk'),
    utf8('$str1001'),
    encodeNarrowBytes('】', 'gbk'),
  );
  assert.equal(detectFESTextEncoding(gbkBrackets, 'gbk'), 'gbk');
  assert.equal(
    detectFESProgramEncoding(parseProgram(join(utf8('#START\n'), gbkBrackets, utf8('\n'))), 'gbk'),
    'gbk',
  );

  // Short GBK hanzi strings including 2-byte and 3-byte UTF-8 coincidences stay GBK.
  assert.equal(
    detectFESTextEncoding(encodeNarrowBytes('translated str 汉化正文', 'gbk'), 'gbk'),
    'gbk',
  );
  assert.equal(detectFESTextEncoding(encodeNarrowBytes('name str 小雪', 'gbk'), 'gbk'), 'gbk');
  assert.equal(detectFESTextEncoding(encodeNarrowBytes('name str 涓颁赴', 'gbk'), 'gbk'), 'gbk');

  // GBK-translated script with leftover CP932 dbgstr lines classifies as GBK (ignores dbgstr).
  const gbkWithCp932Dbg = parseProgram(
    join(
      utf8('#START\n'),
      encodeCP932('dbgstr しすてむボイス\ndbgstr メッセージウィンドウリセット\n'),
      encodeNarrowBytes('str[0] str 消息显示速度示例文字。\n', 'gbk'),
    ),
  );
  assert.equal(detectFESProgramEncoding(gbkWithCp932Dbg, 'gbk'), 'gbk');

  // UTF-8 FES scripts (yukikoi / amakano2+ / nekopara) classify as UTF-8, never GBK or CP932.
  assert.equal(detectFESTextEncoding(utf8('name apend 【$str1001】'), 'gbk'), 'utf8');
  assert.equal(detectFESTextEncoding(utf8('str[0] str 文本显示速度测试文本。'), 'gbk'), 'utf8');
  assert.equal(detectFESTextEncoding(utf8('str layout font 源柔ゴシックX Bold'), 'gbk'), 'utf8');
  const nekoparaStyle = parseProgram(
    utf8(
      '#START\n' +
        "system_str str NEKOPARA\\nThe Nekos' Aromatissé\\nSample\n" +
        'system_str str ネコぱら\\n表示速度のサンプルです。\n' +
        'system_str str 文字顯示速度樣本\n',
    ),
  );
  assert.equal(detectFESProgramEncoding(nekoparaStyle, 'gbk'), 'utf8');

  // Big5-translated vs CP932 scripts under Big5 target.
  const big5Brackets = join(
    utf8('name apend '),
    encodeNarrowBytes('【', 'big5'),
    utf8('$str1001'),
    encodeNarrowBytes('】', 'big5'),
  );
  assert.equal(detectFESTextEncoding(big5Brackets, 'big5'), 'big5');
  assert.equal(detectFESTextEncoding(cp932Brackets, 'big5'), 'cp932');
});

test('cp932LiteralDisplaySpans covers double-byte pairs with ASCII trail bytes and skips ASCII runs', () => {
  // 'name apend 【$str1001】' where 【=81 79 (trail 'y'), 】=81 7a (trail 'z').
  const line = join(
    utf8('name apend '),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1001'),
    Uint8Array.of(0x81, 0x7a),
  );
  assert.deepEqual(cp932LiteralDisplaySpans(line), [
    { offset: 11, length: 2, encoding: 'cp932' },
    { offset: 21, length: 2, encoding: 'cp932' },
  ]);

  // CP932 characters with 0x5C backslash trail bytes ('表'=95 5C, 'ソ'=83 5C) stay paired and stop at NUL.
  const withBackslashTrail = join(encodeCP932('A表ソB'), Uint8Array.of(0, 0x81, 0x79));
  assert.deepEqual(cp932LiteralDisplaySpans(withBackslashTrail), [
    { offset: 1, length: 4, encoding: 'cp932' },
  ]);
});

test('CP932 FES literal brackets combine cleanly with GBK $str1001 (【幸】 and 【ＴＶ】) across STRING, NVSTRING and cold checkpoints', async (t) => {
  const profile = 'grisaia3-jp-engine-2.6.1.58';
  const source = join(
    utf8(
      '#DEFINE\n' +
        'STRING name\n' +
        'STRING tvname\n' +
        'STRING sample\n' +
        'NVSTRING novel\n' +
        '#OBJECT SIZE DIV\n' +
        'name 240,32 0\n' +
        'tvname 240,32 0\n' +
        'sample 400,32 0\n' +
        'novel 320,64 100\n' +
        '#START\n' +
        'name apend ',
    ),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1001'),
    Uint8Array.of(0x81, 0x7a),
    utf8('\ntvname str '),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1002'),
    Uint8Array.of(0x81, 0x7a),
    utf8('\nsample str '),
    encodeCP932('メッセージ速度のサンプルです。'),
    utf8('\nnovel insert\nnovel name '),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1001'),
    Uint8Array.of(0x81, 0x7a),
    utf8('\nnext IDLE\n#IDLE\n'),
  );
  const world = await defaultFESWorld(profile, { 'screen.fes': source }, { narrowEncoding: 'gbk' });
  t.after(() => world.close());

  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  bank.setBytes(1001, encodeNarrowBytes('幸', 'gbk'));
  bank.setBytes(1002, encodeNarrowBytes('ＴＶ', 'gbk'));

  const h = await loadDefaultFES(world);
  assert.equal(h.instance.runtime.scriptNarrowEncoding, 'cp932');
  await h.task.tick();

  const checkRendered = async (targetWorld, rootInstance) => {
    const expected = [
      ['name', '【幸】'],
      ['tvname', '【ＴＶ】'],
      ['sample', 'メッセージ速度のサンプルです。'],
    ];
    for (const [key, text] of expected) {
      const obj = rootInstance.collection.lookup(key, 0);
      const writer = await targetWorld.graphics.get(obj.nativeTaskID).writer();
      assert.equal(parserText(writer.parser), text, key);
    }
    const novel = rootInstance.collection.lookup('novel', 0);
    const novelWriter = await targetWorld.graphics.get(novel.nativeTaskID).writer();
    assert.equal(parserText(novelWriter.current(true)), '【幸】', 'NVSTRING secondary name');
  };

  await checkRendered(world, h.instance);

  // Verify cold checkpoint snapshot/restore preserves mixed CP932 + GBK display provenance.
  const fresh = await defaultFESWorld(profile, {}, { initialize: false, narrowEncoding: 'gbk' });
  t.after(() => fresh.close());
  await fresh.restore(structuredClone(world.snapshot()));
  const restoredRoot = fresh.objects.objects.get(h.id).implementation.player.root;
  assert.equal(restoredRoot.runtime.scriptNarrowEncoding, 'cp932');
  await checkRendered(fresh, restoredRoot);
});

test('CP932 FES strvar brackets ($str1005/$str1006) render cleanly with GBK $str1001 while preserving GBK copies and input_text', async (t) => {
  const profile = 'amakano-engine-2.6.1.73';
  const source = join(
    utf8(
      '#DEFINE\n' +
        'STRING name\n' +
        'STRING copied\n' +
        'STRING formatted\n' +
        '#OBJECT SIZE\n' +
        'name 240,32\n' +
        'copied 240,32\n' +
        'formatted 320,32\n' +
        '#START\n' +
        'strvar 1005 ',
    ),
    Uint8Array.of(0x81, 0x79),
    utf8('\nstrvar 1006 '),
    Uint8Array.of(0x81, 0x7a),
    utf8('\nstrvar 1007 $str1001\nstrvar 1008 '),
    encodeCP932('第%d章'),
    utf8(
      ' 2\nname apend \\pc$str1005$str1001$str1006\ncopied str $str1007\nformatted str $str1008\nnext IDLE\n#IDLE\n',
    ),
  );
  const world = await defaultFESWorld(profile, { 'screen.fes': source }, { narrowEncoding: 'gbk' });
  t.after(() => world.close());

  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  bank.setBytes(1001, encodeNarrowBytes('幸', 'gbk'));

  const h = await loadDefaultFES(world);
  await h.task.tick();

  for (const [key, expected] of [
    ['name', '【幸】'],
    ['copied', '幸'],
    ['formatted', '第2章'],
  ]) {
    const obj = h.instance.collection.lookup(key, 0);
    const writer = await world.graphics.get(obj.nativeTaskID).writer();
    assert.equal(parserText(writer.parser), expected, key);
  }
  assert.deepEqual(bank.displaySpans.get(1005), [{ offset: 0, length: 2, encoding: 'cp932' }]);
  assert.deepEqual(bank.displaySpans.get(1006), [{ offset: 0, length: 2, encoding: 'cp932' }]);
  assert.equal(
    bank.displaySpans.has(1007),
    false,
    'GBK string copied through strvar stays untagged GBK',
  );
});

test('GBK-translated FES literals combined with GBK $str1001 stay GBK with no double-reinterpretation', async (t) => {
  const profile = 'grisaia3-jp-engine-2.6.1.58';
  const source = join(
    utf8('#DEFINE\nSTRING name\nSTRING sample\n#OBJECT SIZE\nname 240,32\nsample 400,32\n#START\n'),
    encodeCP932('dbgstr しすてむボイス\n'),
    utf8('name apend '),
    encodeNarrowBytes('【', 'gbk'),
    utf8('$str1001'),
    encodeNarrowBytes('】', 'gbk'),
    utf8('\nsample str '),
    encodeNarrowBytes('消息显示速度示例文字。', 'gbk'),
    utf8('\nnext IDLE\n#IDLE\n'),
  );
  const world = await defaultFESWorld(profile, { 'screen.fes': source }, { narrowEncoding: 'gbk' });
  t.after(() => world.close());

  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  bank.setBytes(1001, encodeNarrowBytes('幸', 'gbk'));

  const h = await loadDefaultFES(world);
  assert.equal(h.instance.runtime.scriptNarrowEncoding, 'gbk');
  await h.task.tick();

  const nameObj = h.instance.collection.lookup('name', 0);
  const nameWriter = await world.graphics.get(nameObj.nativeTaskID).writer();
  assert.equal(parserText(nameWriter.parser), '【幸】');
  assert.deepEqual(nameObj.nativeTextState.sourceDisplaySpans, []);

  const sampleObj = h.instance.collection.lookup('sample', 0);
  const sampleWriter = await world.graphics.get(sampleObj.nativeTaskID).writer();
  assert.equal(parserText(sampleWriter.parser), '消息显示速度示例文字。');
  assert.deepEqual(sampleObj.nativeTextState.sourceDisplaySpans, []);
  assert.equal(
    decodeNarrowBytes(sampleObj.nativeTextState.source, 'gbk'),
    '消息显示速度示例文字。',
  );
});

test('UTF-8 STRING8 and utfMode=1 mode remain unaffected even when narrowEncoding is gbk', async (t) => {
  // 1. Mixed script with both narrow CP932 STRING and UTF-8 STRING8 in a GBK world.
  const profile = 'nekopara-vol3-engine-2.6.1.76';
  const mixedSource = join(
    utf8(
      '#DEFINE\n' +
        'STRING narrow_name\n' +
        'STRING8 utf8_name\n' +
        '#OBJECT SIZE\n' +
        'narrow_name 240,32\n' +
        'utf8_name 240,32\n' +
        '#START\n' +
        'narrow_name apend ',
    ),
    Uint8Array.of(0x81, 0x79),
    utf8('$str1001'),
    Uint8Array.of(0x81, 0x7a),
    utf8('\nutf8_name str $str44 【测试】\nnext IDLE\n#IDLE\n'),
  );
  const world = await defaultFESWorld(
    profile,
    { 'screen.fes': mixedSource },
    { narrowEncoding: 'gbk' },
  );
  t.after(() => world.close());

  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  bank.setBytes(1001, encodeNarrowBytes('幸', 'gbk'));
  bank.set(44, 'ＭＳ ゴシック');

  const h = await loadDefaultFES(world);
  await h.task.tick();

  const narrowObj = h.instance.collection.lookup('narrow_name', 0);
  const narrowWriter = await world.graphics.get(narrowObj.nativeTaskID).writer();
  assert.equal(parserText(narrowWriter.parser), '【幸】');

  const utf8Obj = h.instance.collection.lookup('utf8_name', 0);
  const utf8Writer = await world.graphics.get(utf8Obj.nativeTaskID).writer();
  assert.equal(parserText(utf8Writer.parser), 'ＭＳ ゴシック 【测试】');

  // 2. utfMode=1 promotes STRING -> STRING8 and never tags FES literals as CP932.
  const utfModeWorld = await defaultFESWorld(
    'island-engine-2.6.1.80',
    {
      'screen.fes': utf8(
        '#DEFINE\nSTRING promoted\n#OBJECT SIZE\npromoted 240,32\n#START\npromoted apend 【$str1001】\nnext IDLE\n#IDLE\n',
      ),
    },
    {
      narrowEncoding: 'gbk',
      startup: parseNativeXML(
        utf8(
          '<?xml version="1.0" encoding="utf-8"?><document><APP><title>UTF8</title><utfmode>1</utfmode></APP></document>',
        ),
        'utf-8',
      ),
    },
  );
  t.after(() => utfModeWorld.close());

  const utfBank = utfModeWorld.runtime.stringBank(
    utfModeWorld.objects.objects.get(utfModeWorld.main.id),
  );
  utfBank.setBytes(1001, utf8('幸'));

  const hUtf = await loadDefaultFES(utfModeWorld);
  await hUtf.task.tick();

  const promotedObj = hUtf.instance.collection.lookup('promoted', 0);
  assert.equal(promotedObj.nativeType, 37);
  assert.deepEqual(promotedObj.nativeTextState.sourceDisplaySpans, []);
  const promotedWriter = await utfModeWorld.graphics.get(promotedObj.nativeTaskID).writer();
  assert.equal(parserText(promotedWriter.parser), '【幸】');
});

test('CP932 FES input_text keeps user-entered GBK text untagged and CP932 works under Big5 narrowEncoding', async (t) => {
  const cp932InputScript = join(
    utf8('#DEFINE\nSTRING label\n#OBJECT SIZE\nlabel 240,32\n#START\nstrvar 11 '),
    encodeCP932('名前を入力'),
    utf8('\nstrvar 10 '),
    encodeCP932('勇希'),
    utf8('\ninput_text 0 11 10 8 1\nwait\nlabel str '),
    Uint8Array.of(0x81, 0x79),
    utf8('$str10'),
    Uint8Array.of(0x81, 0x7a),
    utf8('\nnext IDLE\n#IDLE\n'),
  );
  const world = await defaultFESWorld(
    'amakano-engine-2.6.1.73',
    { 'screen.fes': cp932InputScript },
    { narrowEncoding: 'gbk' },
  );
  t.after(() => world.close());
  world.host.inputText = async () => '小明';
  const h = await loadDefaultFES(world);
  for (let i = 0; i < 6 && h.instance.label !== 'IDLE'; i++) await h.task.tick();
  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  assert.equal(decodeNarrowBytes(bank.getBytes(10), 'gbk'), '小明');
  assert.equal(
    bank.displaySpans.has(10),
    false,
    'input_text GBK bytes must not inherit CP932 spans',
  );
  const labelObj = h.instance.collection.lookup('label', 0);
  const labelWriter = await world.graphics.get(labelObj.nativeTaskID).writer();
  assert.equal(parserText(labelWriter.parser), '【小明】');

  // Big5 narrowEncoding with CP932 FES brackets + Big5 $str1001.
  const big5World = await defaultFESWorld(
    'grisaia3-jp-engine-2.6.1.58',
    {
      'screen.fes': join(
        utf8('#DEFINE\nSTRING name\n#OBJECT SIZE\nname 240,32\n#START\nname apend '),
        Uint8Array.of(0x81, 0x79),
        utf8('$str1001'),
        Uint8Array.of(0x81, 0x7a),
        utf8('\nnext IDLE\n#IDLE\n'),
      ),
    },
    { narrowEncoding: 'big5' },
  );
  t.after(() => big5World.close());
  const big5Bank = big5World.runtime.stringBank(big5World.objects.objects.get(big5World.main.id));
  big5Bank.setBytes(1001, encodeNarrowBytes('測試', 'big5'));
  const hBig5 = await loadDefaultFES(big5World);
  await hBig5.task.tick();
  const big5Obj = hBig5.instance.collection.lookup('name', 0);
  const big5Writer = await big5World.graphics.get(big5Obj.nativeTaskID).writer();
  assert.equal(parserText(big5Writer.parser), '【測試】');
});
