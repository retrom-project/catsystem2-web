// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readTextCharacterMap,
  decodeNarrowBytes,
  decodeNarrowUnit,
  encodeNarrowBytes,
} from '../src/native/data-text.mjs';
import { NativeTextParser } from '../src/native/text-parser.mjs';
import { NativeTextFonts } from '../src/native/font-backend.mjs';
import { NativeTextTask } from '../src/native/text-task.mjs';
import { plainNativeText } from '../src/native/text-scanner.mjs';
import { cleanDisplayLog, wrapDisplayLog } from '../src/native/text-log.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { textCodepageBytes } from './fixtures/text-codepage.mjs';
import { scene } from './fixtures/fes-log-model.mjs';

const profile = 'grisaia-jp-engine-2.6.1.23';
const source = Uint8Array.of(0x92, 0x5a, 0x92, 0x7c, 0x89, 0x83, 65);
const glyphs = {
  measure: (_font, text) => ({ width: text.length * 16, height: 16, ascent: 12, descent: 4 }),
  glyph: () => ({
    width: 0,
    height: 0,
    originX: 0,
    originY: 0,
    advanceX: 16,
    alpha: new Uint8Array(),
  }),
};

test('mapped narrow input preserves legal high single bytes beside paired and ASCII text', () => {
  const map = readTextCharacterMap(
    textCodepageBytes([
      [0xb1, 0xff71],
      [0x80, 0x20ac],
      [0x8140, 0xff71],
      [0x925a, 0x6d77],
    ]),
  );
  const kana = Uint8Array.of(0xb1, 0x92, 0x5a, 65),
    euro = Uint8Array.of(0x80, 0x92, 0x5a, 65);
  assert.equal(decodeNarrowBytes(kana, 'cp932', map), 'ｱ海A');
  assert.deepEqual(encodeNarrowBytes('ｱ海A', 'cp932', map), kana);
  assert.equal(decodeNarrowBytes(euro, 'gbk', map), '€海A');
  assert.deepEqual(encodeNarrowBytes('€海A', 'gbk', map), euro);
  assert.deepEqual(encodeNarrowBytes('ASCII', 'cp932', map), new TextEncoder().encode('ASCII'));
});

test('static LE display tables accept sparse and PUA data, reject invalid dimensions, ASCII and surrogates', () => {
  const bytes = textCodepageBytes([
      [0x925a, 0x6d77],
      [0x927c, 0xe123],
    ]),
    map = readTextCharacterMap(bytes);
  assert.equal(map[0x925a], 0x6d77);
  assert.equal(map[0x927c], 0xe123);
  assert.equal(map[0x8140], 0);
  assert.equal(decodeNarrowUnit(0x8140, 'big5', map), '\ufffd');
  assert.equal(decodeNarrowUnit(0, 'big5', map), '\0');
  for (const invalid of [
    bytes.subarray(0, -2),
    new Uint8Array(131074),
    textCodepageBytes([[65, 66]]),
    textCodepageBytes([[0x925a, 0xd800]]),
  ])
    assert.throws(() => readTextCharacterMap(invalid), /codepage/i);
  bytes.fill(0);
  assert.equal(map[0x925a], 0x6d77);
});

test('mapped Big5 display decodes native wide pairs without rewriting command bytes or ordinary codecs', () => {
  const map = readTextCharacterMap(textCodepageBytes()),
    original = source.slice();
  assert.equal(decodeNarrowBytes(source, 'big5', map), '海響坂A');
  assert.equal(decodeNarrowUnit(0x8983, 'big5', map), '坂');
  assert.deepEqual(encodeNarrowBytes('海響坂A', 'big5', map), source);
  assert.notEqual(decodeNarrowBytes(source, 'big5'), '海響坂A');
  assert.deepEqual(plainNativeText(source, false, 'wide', 'narrow', 'big5'), source);
  const parser = new NativeTextParser({
    profile,
    narrowEncoding: 'big5',
    textCharacterMap: map,
    glyphs,
  });
  parser.append(source);
  parser.parse();
  assert.equal(
    parser.rows
      .filter((row) => row[1] >= 0)
      .map((row) => parser.character(row))
      .join(''),
    '海響坂A',
  );
  assert.equal(
    new NativeTextFonts(glyphs, { textCharacterMap: map, narrowEncoding: 'big5' }, profile).code(
      0x925a,
    ),
    0x6d77,
  );
  assert.equal(
    new NativeTextFonts(glyphs, { textCharacterMap: map, narrowEncoding: 'big5' }, profile).code(
      0x925a,
      true,
    ),
    0x925a,
  );
  assert.deepEqual(source, original);
  assert.deepEqual(parser.source, original);
  const unicodeRow = new Int32Array(22);
  unicodeRow[1] = 0x925a;
  unicodeRow[21] = 1;
  assert.equal(parser.character(unicodeRow), String.fromCharCode(0x925a));
  const logBytes = Uint8Array.of(0xa1, 0x5c, 110);
  assert.deepEqual(cleanDisplayLog(logBytes, false, 'wide'), logBytes);
});

test('two Worlds and an ordinary World keep their own display maps in runtime parsers and task strings', async () => {
  const firstMap = readTextCharacterMap(textCodepageBytes()),
    secondMap = readTextCharacterMap(textCodepageBytes([[0x925a, 0x6e56]]));
  const worlds = await Promise.all([
    dataWorld(profile, {}, { narrowEncoding: 'big5', textCharacterMap: firstMap, glyphs }),
    dataWorld(profile, {}, { narrowEncoding: 'big5', textCharacterMap: secondMap, glyphs }),
    dataWorld(profile, {}, { narrowEncoding: 'big5', glyphs }),
  ]);
  try {
    firstMap[0x925a] = 0x4e00;
    const output = [];
    for (const world of worlds) {
      const runtime = await world.text.runtime(),
        writer = await runtime.create('cp932');
      const row = new Int32Array(22);
      row[1] = 0x925a;
      output.push(writer.parser.character(row));
      const task = new NativeTextTask(world.text, { kind: 48 });
      task.readBytes = () => Uint8Array.of(0x92, 0x5a);
      assert.equal(task.readString({}, 0), output.at(-1));
    }
    assert.deepEqual(output.slice(0, 2), ['海', '湖']);
    assert.equal(output[2], decodeNarrowUnit(0x925a, 'big5'));
    assert.equal(worlds[0].legacyText.textCharacterMap[0x925a], 0x6d77);
    assert.equal(worlds[1].legacyText.textCharacterMap[0x925a], 0x6e56);
    assert.equal(worlds[2].textCharacterMap, undefined);
  } finally {
    await Promise.all(worlds.map((world) => world.close()));
  }
});

test('FES formatted strings retain custom bytes while dialogs display and edit through the instance map', async () => {
  const encoder = new TextEncoder(),
    map = readTextCharacterMap(textCodepageBytes()),
    parts = [
      encoder.encode('#START\nstrvar 11 '),
      Uint8Array.of(0x92, 0x5a),
      encoder.encode('\nstrvar 10 '),
      Uint8Array.of(0x89, 0x83),
      encoder.encode('_%02d 7\ninput_text -1 11 10 8 1\nwait\nmessagebox -1 0 '),
      Uint8Array.of(0x92, 0x5a),
      encoder.encode(' $str10\nexit 0\n'),
    ],
    fesBytes = Uint8Array.from(parts.flatMap((part) => [...part])),
    original = fesBytes.slice();
  for (const edited of [false, true]) {
    const actions = [],
      world = await dataWorld(
        'amakano-engine-2.6.1.73',
        { 'mapped.fes': fesBytes },
        { narrowEncoding: 'big5', textCharacterMap: map },
      );
    world.host.nativeWindowAction = async (action) => {
      actions.push(action);
      return action.type === 'fes-input-text' ? (edited ? '響' : action.defaultText) : 1;
    };
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      implementation = world.objects.objects.get(id).implementation,
      bank = world.runtime.stringBank(world.main);
    try {
      await implementation.load('mapped.fes', world.main);
      for (let tick = 0; tick < 6 && implementation.player.root.finished === null; tick++)
        await implementation.tick();
      assert.equal(actions.length, 2);
      assert.equal(actions[0].caption, '海');
      assert.equal(actions[0].defaultText, '坂_07');
      assert.equal(actions[1].caption, '海');
      assert.equal(actions[1].message, edited ? '響' : '坂_07');
      assert.deepEqual(bank.getBytes(11), Uint8Array.of(0x92, 0x5a));
      assert.deepEqual(
        bank.getBytes(10),
        edited ? Uint8Array.of(0x92, 0x7c) : Uint8Array.of(0x89, 0x83, 95, 48, 55),
      );
      assert.deepEqual(fesBytes, original);
    } finally {
      await world.close();
    }
  }
});

test('UTF8 backlog rebuild and remake decode only displayed scene text with the World map', async () => {
  const cst = scene([[[32, 'AB']]]);
  cst.set([0x92, 0x5a], cst.length - 3);
  const original = cst.slice(),
    world = await dataWorld(
      profile,
      { 'history.cst': cst },
      { narrowEncoding: 'big5', textCharacterMap: readTextCharacterMap(textCodepageBytes()) },
    );
  try {
    const handle = world.displayLogs.create(world.main.id),
      model = world.displayLogs.get(handle);
    model.config.nameindent = 2;
    await world.displayLogs.rebuild(
      model,
      { path: [{ scene: 'history.cst', value: 1 }] },
      'voice',
      'paragraph',
      '',
      world.main,
      true,
    );
    assert.equal(model.rows.map((row) => new TextDecoder().decode(row.first)).join(''), '\u3000海');
    await world.displayLogs.remake(model, 'first', 'second');
    assert.equal(new TextDecoder().decode(model.rows[0].first), '海');
    assert.equal(new TextDecoder().decode(model.rows[0].second), '海');
    assert.deepEqual(cst, original);
  } finally {
    await world.close();
  }
});

test('World log padding uses its codec and map while the pure wrapper keeps original CP932 bytes', async () => {
  const config = { dispName: false, nameline: false, nameindent: 4, col: 80, prof: 0 };
  assert.deepEqual(
    wrapDisplayLog(Uint8Array.of(88), { config }, new Uint8Array(), 0, false)[0].first,
    Uint8Array.of(0x81, 0x40, 0x81, 0x40, 88),
  );
  const customMap = readTextCharacterMap(textCodepageBytes([[0x9250, 0x3000]]));
  for (const [narrowEncoding, textCharacterMap, space] of [
    ['cp932', undefined, [0x81, 0x40]],
    ['gbk', undefined, [0xa1, 0xa1]],
    ['big5', undefined, [0xa1, 0x40]],
    ['big5', customMap, [0x92, 0x50]],
  ]) {
    const world = await dataWorld(profile, {}, { narrowEncoding, textCharacterMap });
    try {
      const handle = world.displayLogs.create(world.main.id),
        model = world.displayLogs.get(handle);
      Object.assign(model.config, config);
      world.displayLogs.append(
        model,
        new TextEncoder().encode('scene'),
        0,
        new Uint8Array(),
        Uint8Array.of(88),
        false,
        false,
      );
      assert.deepEqual(model.rows[0].first, Uint8Array.of(...space, ...space, 88));
      assert.equal(
        decodeNarrowBytes(model.rows[0].first, narrowEncoding, textCharacterMap),
        '\u3000\u3000X',
      );
    } finally {
      await world.close();
    }
  }
});
