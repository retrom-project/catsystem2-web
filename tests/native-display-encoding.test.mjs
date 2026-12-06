// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeTextParser } from '../src/native/text-parser.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { NativeStringBank } from '../src/native/string-bank.mjs';
import { NativeScriptReplacements } from '../src/native/script-replacement.mjs';
import { encodeNarrowBytes } from '../src/native/data-text.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { replaceFESMacros, replaceFESMacrosDisplay } from '../src/fes/source.mjs';
import { serializeStringBank, importStringBank } from '../src/native/persistence.mjs';

const ascii = (text) => new TextEncoder().encode(text);
const join = (...parts) => Uint8Array.from(parts.flatMap((part) => [...part]));
const parserText = (parser) => {
  parser.parse();
  return parser.rows
    .filter((row) => row[1] > 9 && row[1] !== 65535)
    .map((row) => parser.character(row))
    .join('');
};

test('narrow font-name records retain CP932 independently from localized display text', () => {
  const name = 'ＭＳ ゴシック',
    parser = new NativeTextParser({
      profile: 'grisaia-jp-engine-2.6.1.23',
      narrowEncoding: 'gbk',
    });
  parser.config.set(encodeCP932(name), 128);
  const before = parser.config.slice();
  assert.equal(parser.font(new Int32Array(22)).face, name);
  assert.deepEqual(parser.config, before);
  assert.equal(parser.narrowEncoding, 'gbk');
});

test('bank display provenance follows exact expansion, aliases and cold checkpoints without changing raw bytes', () => {
  const bank = new NativeStringBank(),
    font = encodeCP932('ＭＳ ゴシック');
  bank.set(7, 'ＭＳ ゴシック');
  bank.copy(9, 7);
  bank.setBytes(10, encodeNarrowBytes('中文', 'gbk'));
  const source = ascii('[$str9] $str10 $str7');
  const expanded = bank.expandDisplayBytes(source);
  assert.deepEqual(expanded.bytes, bank.expandBytes(source));
  assert.deepEqual(expanded.spans, [
    { offset: 1, length: font.length, encoding: 'cp932' },
    { offset: font.length + 8, length: font.length, encoding: 'cp932' },
  ]);
  assert.deepEqual(bank.getBytes(7), font);
  const restored = new NativeStringBank();
  restored.restore(bank.snapshot());
  assert.deepEqual(restored.expandDisplayBytes(source), expanded);
  const saved = serializeStringBank(bank),
    untagged = new NativeStringBank();
  for (const [key, bytes] of bank.entries) untagged.setBytes(key, bytes);
  assert.deepEqual(serializeStringBank(untagged), saved, 'GAME_SAVE contains only original bytes');
  importStringBank(restored, saved);
  assert.deepEqual(restored.getBytes(7), font);
  assert.deepEqual(
    restored.expandDisplayBytes(source).spans,
    [],
    'native save import does not invent producer metadata',
  );
  bank.setBytes(9, encodeNarrowBytes('覆盖', 'gbk'));
  assert.deepEqual(bank.expandDisplayBytes(ascii('$str9')).spans, []);
  assert.deepEqual(bank.getBytes(7), font);
});

test('macro emission moves only retained source provenance and never tags replacement bytes', () => {
  const bank = new NativeStringBank();
  bank.set(1, 'ゴシック');
  const input = bank.expandDisplayBytes(
      ascii('A "$str1' + String.fromCharCode(92, 34) + '$str1" /* ignored */ A'),
    ),
    macros = new Map([['A', encodeCP932('漢')]]),
    literals = { string: 'unescape-quote', character: 'wrap-raw' },
    output = replaceFESMacrosDisplay(input.bytes, macros, input.spans, literals);
  assert.deepEqual(output.bytes, replaceFESMacros(input.bytes, macros, literals));
  assert.deepEqual(output.spans, [
    { offset: 4, length: 8, encoding: 'cp932' },
    { offset: 13, length: 8, encoding: 'cp932' },
  ]);
});

test('SCRIPT replacements retain unchanged display spans and leave newly authored bytes untagged', () => {
  const bank = new NativeStringBank(),
    rules = new NativeScriptReplacements();
  bank.set(1, 'ゴシック');
  const input = bank.expandDisplayBytes(ascii('a$str1b'));
  rules.add(ascii('a'), ascii('prefix'));
  rules.add(encodeCP932('シ'), encodeNarrowBytes('汉', 'gbk'));
  const output = rules.applyDisplay(input.bytes, input.spans);
  assert.deepEqual(output.bytes, rules.apply(input.bytes));
  assert.deepEqual(output.spans, [
    { offset: 6, length: 2, encoding: 'cp932' },
    { offset: 10, length: 4, encoding: 'cp932' },
  ]);
});

test('one narrow parser displays mixed GBK text and explicit CP932 source without altering its raw source', () => {
  const glyphs = { measure: (_font, text) => ({ width: text.length * 4 }) },
    parser = new NativeTextParser({
      profile: 'grisaia-jp-engine-2.6.1.23',
      narrowEncoding: 'gbk',
      glyphs,
    }),
    before = encodeNarrowBytes('中文', 'gbk'),
    font = encodeCP932('ＭＳ ｱゴシック'),
    bytes = join(before, font, encodeNarrowBytes('追加', 'gbk')),
    spans = [{ offset: before.length, length: font.length, encoding: 'cp932' }];
  parser.append(bytes, spans);
  assert.equal(parserText(parser), '中文ＭＳ ｱゴシック追加');
  assert.deepEqual(parser.source, bytes);
  assert.equal(parser.narrowEncoding, 'gbk');
  assert.equal(parser.utf8, false, 'the old ABI never acquires an unsupported UTF8 task');
  const restored = new NativeTextParser({ profile: parser.profile, glyphs });
  restored.restore(parser.snapshot());
  assert.equal(parserText(restored), parserText(parser));
  restored.configure(restored.config);
  assert.equal(parserText(restored), parserText(parser));
});

test('tagged CP932 glyphs bypass the per-World Big5 map and retain native single-byte metrics', () => {
  const map = Uint16Array.from({ length: 65536 }, (_, code) => (code < 128 ? code : 0)),
    measured = [],
    glyphs = {
      measure: (font, text) => (measured.push([font, text]), { width: 4 }),
      advance: (font, code) => (measured.push([font, code]), 4),
    },
    parser = new NativeTextParser({
      profile: 'grisaia-jp-engine-2.6.1.23',
      narrowEncoding: 'big5',
      textCharacterMap: map,
      glyphs,
    }),
    source = join(Uint8Array.of(0x92, 0x5a), encodeCP932('ｱゴ'));
  map[0x925a] = '海'.charCodeAt(0);
  parser.append(source, [{ offset: 2, length: source.length - 2, encoding: 'cp932' }]);
  assert.equal(parserText(parser), '海ｱゴ');
  const rows = parser.rows.filter((row) => row[1] > 9 && row[1] !== 65535);
  assert.ok(parser.rasterFont(rows[1]).fixedCellWidth < parser.rasterFont(rows[2]).fixedCellWidth);
  const config = parser.config.slice();
  new DataView(config.buffer).setInt32(180, 1, true);
  parser.configure(config);
  assert.deepEqual(
    measured.slice(-3).map(([font, code]) => [font.unicode, code]),
    [
      [false, 0x925a],
      [true, 'ｱ'.charCodeAt(0)],
      [true, 'ゴ'.charCodeAt(0)],
    ],
  );
  const other = new NativeTextParser({ profile: parser.profile, narrowEncoding: 'gbk', glyphs });
  other.append(encodeNarrowBytes('中文', 'gbk'));
  assert.equal(parserText(other), '中文');
});

test('FES fontcom, getconf, alias expansion and translated literals keep their own display codecs', async (t) => {
  const profile = 'nekopara-vol3-engine-2.6.1.76',
    name = 'ＭＳ ゴシック',
    prefix = ascii(
      '#DEFINE\nSTRING enumlabel\nSTRING currentlabel\nSTRING translated\nSTRING8 utf8label\n#OBJECT SIZE\nenumlabel 124,24\ncurrentlabel 124,24\ntranslated 124,24\nutf8label 124,24\n#START\nfontcom init\nfontcom get 0 44\nstrvar get 45 44\ngetconf 46 font\nfontcom default 47\nenumlabel layout font $str45\nLABEL str $str45\nif (1) currentlabel str $str46\nutf8label str $str44 ',
    ),
    source = join(
      prefix,
      ascii('中文'),
      ascii('\ntranslated str '),
      encodeNarrowBytes('汉化正文', 'gbk'),
      ascii('\nnext IDLE\n#IDLE\n'),
    ),
    world = await defaultFESWorld(profile, { 'screen.fes': source }, { narrowEncoding: 'gbk' });
  t.after(() => world.close());
  world.configuration.setField('font.name', name);
  world.host.nativeFontFamilies = () => [
    { face: name, fullName: name, charset: 128, pitchAndFamily: 1 },
  ];
  world.host.nativeDefaultFontBytes = () => encodeCP932(name);
  const h = await loadDefaultFES(world);
  h.instance.macros.set('LABEL', ascii('enumlabel'));
  await h.task.tick();
  const bank = world.runtime.stringBank(world.objects.objects.get(world.main.id));
  assert.deepEqual(bank.getBytes(44), encodeCP932(name));
  assert.deepEqual(bank.getBytes(45), encodeCP932(name));
  assert.deepEqual(bank.getBytes(46), encodeCP932(name));
  assert.deepEqual(bank.getBytes(47), encodeCP932(name));
  assert.equal(h.instance.argumentDisplayBytes(ascii('$str45')).spans.length, 1);
  const expectedLabels = [
    ['enumlabel', name],
    ['currentlabel', name],
    ['translated', '汉化正文'],
    ['utf8label', name + ' 中文'],
  ];
  for (const [key, expected] of expectedLabels) {
    const object = h.instance.collection.lookup(key, 0),
      writer = await world.graphics.get(object.nativeTaskID).writer();
    assert.equal(
      parserText(writer.parser),
      expected,
      key + ':' + JSON.stringify(object.nativeTextState.sourceDisplaySpans),
    );
    if (key === 'enumlabel') assert.equal(writer.parser.font(writer.parser.rows[0]).face, name);
  }
  assert.equal(world.narrowEncoding, 'gbk');
  const utf8Task = world.graphics.get(h.instance.collection.lookup('utf8label', 0).nativeTaskID),
    utf8Writer = await utf8Task.writer(),
    before = utf8Writer.parser.source.slice(),
    packet = utf8Task.text.config,
    packetView = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  assert.equal(utf8Task.text.source, name + ' 中文');
  await utf8Task.message([world.main.id, utf8Task.firstMessage + 2, 0, 0], {
    payload: {
      load: (at) => packetView.getUint32(at, true),
      bytes: (at, size) => packet.subarray(at, at + size),
    },
  });
  assert.equal(parserText(utf8Writer.parser), name + ' 中文');
  assert.deepEqual(
    utf8Writer.parser.source,
    before,
    'STRING8 reconfigure replays original bytes and tags',
  );
  const fresh = await defaultFESWorld(profile, {}, { initialize: false, narrowEncoding: 'gbk' });
  t.after(() => fresh.close());
  fresh.host.nativeFontFamilies = () => {
    throw new Error('cold restore must not enumerate fonts');
  };
  await fresh.restore(structuredClone(world.snapshot()));
  const instance = fresh.objects.objects.get(h.id).implementation.player.root;
  for (const [key, expected] of expectedLabels) {
    const object = instance.collection.lookup(key, 0),
      writer = await fresh.graphics.get(object.nativeTaskID).writer();
    assert.equal(parserText(writer.parser), expected, 'cold restored ' + key);
    assert.deepEqual(
      object.nativeTextState.source,
      h.instance.collection.lookup(key, 0).nativeTextState.source,
    );
  }
  assert.deepEqual(
    fresh.runtime.stringBank(fresh.objects.objects.get(fresh.main.id)).snapshot(),
    bank.snapshot(),
  );
});
