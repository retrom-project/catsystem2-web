// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { findNativeXML } from '../src/native/xml.mjs';
import {
  isStartupIniBytes,
  parseStartupIni,
  parseSetupIni,
  extractIniKeyBytes,
} from '../src/native/startup-ini.mjs';
import { GameFiles, KIFArchive } from '../src/files.mjs';
import { NativeResources } from '../src/native/resources.mjs';

function readable(bytes) {
  return {
    size: bytes.length,
    async read(offset = 0, length = bytes.length - offset) {
      return bytes.subarray(offset, offset + length);
    },
  };
}

function makeUnencryptedKif(entries, stride) {
  const nameBytes = stride - 8;
  const headerSize = 8 + entries.length * stride;
  const totalSize = headerSize + entries.reduce((sum, e) => sum + e.data.length, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  out.set([0x4b, 0x49, 0x46, 0x00], 0);
  view.setUint32(4, entries.length, true);
  let cursor = headerSize;
  entries.forEach((entry, i) => {
    const at = 8 + i * stride;
    out.set(encodeCP932(entry.name).subarray(0, nameBytes - 1), at);
    view.setUint32(at + nameBytes, cursor, true);
    view.setUint32(at + nameBytes + 4, entry.data.length, true);
    out.set(entry.data, cursor);
    cursor += entry.data.length;
  });
  return out;
}

test('parseStartupIni converts Shift_JIS startup.ini into NativeXMLNode tree', () => {
  const ini = encodeCP932(
    [
      '# comment line',
      '; semicolon comment',
      '// slash comment',
      '[GENERAL]',
      'screensaver=1',
      'gamemode=debug',
      '[SCREEN]',
      'width=800',
      'height=600',
      'fps=60',
      '[APP]',
      'title=テスト作品',
      'v_code=TESTCODE',
      '[SCRIPT]',
      'start=kcs.int/main_h.kcs',
      '[GAME]',
      'wndcolor=2288394835',
      'enabledrag=0',
      '[FONT]',
      'face=ＭＳ ゴシック',
      'fontshadowtype=1',
      '[TEXTURE]',
      'size_x=256',
      'size_y=256',
      'vt_x=8',
      'vt_y=16',
      'sx_0=0',
      'sy_0=0',
      'dx_0=8',
      'dy_0=8',
      'bpp32y=0',
      'bpp16y=12',
      'bpp=32',
      '[VOICE]',
      'voice00=BGM',
      'mastervol00=45',
      'voice02=ヒロイン',
      'mastervol02=100',
      'vol_master=100',
      'vol_bgm=40',
      'vol_se=90',
      'vol_voice=100',
      'vol_play=20',
      '[SYSTEMVOICE]',
      'name00=ヒロイン',
      'play00=1',
      '[INT]',
      'need00=0',
      'int00=image.int',
      'ext00=hg2',
      'dir00=image',
      'int01=kcs.int',
      'ext01=kcs',
      'dir01=kcs',
      '[KEYCUSTOMIZE]',
      'key00_name=決定',
      'key00_keyboard1=13',
      'key00_keyboard2=90',
      'key00_mouse1=1',
      'key00_mouse2=7',
      'key00_joypad1=5',
      'key00_joypad2=0',
      'key00_rep_keyboard1=1',
      'key00_rep_keyboard2=0',
      '',
    ].join('\r\n'),
  );

  assert.equal(isStartupIniBytes(ini), true);
  assert.equal(
    isStartupIniBytes(encodeCP932('<?xml version="1.0" encoding="Shift_JIS"?><a/>')),
    false,
  );

  const rawTitle = extractIniKeyBytes(ini, 'APP', 'title');
  assert.deepEqual(rawTitle, encodeCP932('テスト作品'));

  const doc = parseStartupIni(ini);
  assert.equal(doc.name, 'document');
  assert.equal(findNativeXML(doc, 'APP/title')?.text, 'テスト作品');
  assert.equal(findNativeXML(doc, 'APP/v_code')?.text, 'TESTCODE');
  assert.equal(findNativeXML(doc, 'SCREEN/v_width')?.text, '800');
  assert.equal(findNativeXML(doc, 'SCREEN/v_height')?.text, '600');
  assert.equal(findNativeXML(doc, 'SCRIPT/start')?.text, 'kcs.int/main_h.kcs');
  assert.equal(doc.value('SCRIPT', 'start'), 'kcs.int/main_h.kcs');
  assert.equal(findNativeXML(doc, 'GAME/wndcolor')?.text, '2288394835');
  assert.equal(findNativeXML(doc, 'FONT/face/f00')?.text, 'ＭＳ ゴシック');
  assert.equal(findNativeXML(doc, 'TEXTURE/size/x')?.text, '256');
  assert.equal(findNativeXML(doc, 'TEXTURE/vt/y')?.text, '16');
  assert.equal(findNativeXML(doc, 'TEXTURE/area00/dx')?.text, '8');
  assert.equal(findNativeXML(doc, 'VOICE/v00/voice')?.text, 'BGM');
  assert.equal(findNativeXML(doc, 'VOICE/v00/mastervol')?.text, '45');
  assert.equal(findNativeXML(doc, 'VOICE/v02/voice')?.text, 'ヒロイン');
  assert.equal(findNativeXML(doc, 'VOICE/vol/bgm')?.text, '40');
  assert.equal(findNativeXML(doc, 'SYSTEMVOICE/ch00/name')?.text, 'ヒロイン');
  assert.equal(findNativeXML(doc, 'SYSTEMVOICE/ch00/play')?.text, '1');
  assert.equal(findNativeXML(doc, 'KEYCUSTOMIZE/key00/name')?.text, '決定');
  assert.equal(findNativeXML(doc, 'KEYCUSTOMIZE/key00/keyboard1')?.text, '13');
  assert.equal(findNativeXML(doc, 'KEYCUSTOMIZE/key00/rep_keyboard1')?.text, '1');

  const resources = new NativeResources(doc);
  assert.equal(resources.entries[0].name, 'image');
  assert.equal(resources.entries[0].archive, 'image.int');
  assert.equal(resources.entries[0].extension, 'hg2');
  assert.equal(resources.resolve('bg01', 'image'), 'image.int/bg01.hg2');
  assert.equal(resources.resolve('main_h', 'kcs'), 'kcs.int/main_h.kcs');
});

test('parseSetupIni converts legacy setup.ini into preference XML paths', () => {
  const ini = encodeCP932(
    [
      '[SCREEN]',
      'fullscreen=1',
      '[SOUND]',
      'vol_master=80',
      'vol_bgm=50',
      'vol_se=60',
      'vol_voice=90',
      'vol_play=30',
      'cont_voice=1',
      'play02=0',
      '[MESSAGE]',
      'speed=3',
      'char=7',
      '[EFFECT]',
      'help=0',
      'dramatic=1',
      '[WINDOW]',
      'wndcolor=4076896511',
      'enabledrag=0',
      'drawwnd=1',
      '[FONT]',
      'face=ＭＳ Ｐゴシック',
      'bold=1',
      '[KEYCUSTOMIZE]',
      'key00=1,13,90,1,7,5,0,1,0,0,0,0,0',
    ].join('\r\n'),
  );
  const doc = parseSetupIni(ini);
  assert.equal(findNativeXML(doc, 'WINDOW/fullscreen')?.text, '1');
  assert.equal(findNativeXML(doc, 'VOICE/vol_bgm')?.text, '50');
  assert.equal(findNativeXML(doc, 'VOICE/play02')?.text, '0');
  assert.equal(findNativeXML(doc, 'MESSAGE/CHAR')?.text, '7');
  assert.equal(findNativeXML(doc, 'EFFECT/dramatic')?.text, '1');
  assert.equal(findNativeXML(doc, 'GAME/wndcolor')?.text, '4076896511');
  assert.equal(findNativeXML(doc, 'FONT/face')?.text, 'ＭＳ Ｐゴシック');
  assert.equal(findNativeXML(doc, 'KEY/kb2_00')?.text, '90');
  assert.equal(findNativeXML(doc, 'KEY/kb1r_00')?.text, '1');
});

test('KIFArchive.open handles 1-entry unencrypted stride-40 archive with payload bytes at offset 72..79', async () => {
  // Craft a payload whose bytes at file offset 72..79 (payload offset 24..31)
  // happen to look like a valid stride-72 offset/size (e.g., offset=80, size=64).
  const payload = new Uint8Array(256).fill(0xaa);
  const pView = new DataView(payload.buffer);
  pView.setUint32(24, 80, true);
  pView.setUint32(28, 64, true);

  const kif40 = makeUnencryptedKif([{ name: 'op.mpg', data: payload }], 40);
  const archive = await KIFArchive.open(readable(kif40), 'movie.int');
  assert.equal(archive.entries.length, 1);
  assert.equal(archive.entries[0].name, 'op.mpg');
  assert.equal(archive.entries[0].offset, 48);
  assert.equal(archive.entries[0].size, 256);

  // Confirm stride-72 still opens cleanly when valid.
  const kif72 = makeUnencryptedKif([{ name: 'op.mpg', data: payload }], 72);
  const archive72 = await KIFArchive.open(readable(kif72), 'movie72.int');
  assert.equal(archive72.entries.length, 1);
  assert.equal(archive72.entries[0].offset, 80);
  assert.equal(archive72.entries[0].size, 256);
});

test('GameFiles loads startup.ini and gives startup.xml precedence', async () => {
  const kcsInt = makeUnencryptedKif([{ name: 'main.kcs', data: new Uint8Array([1, 2, 3, 4]) }], 40);
  const ini = encodeCP932(
    [
      '[SCREEN]',
      'width=800',
      'height=600',
      '[APP]',
      'title=INIタイトル',
      '[INT]',
      'int00=kcs.int',
      'ext00=kcs',
    ].join('\r\n'),
  );
  const gameIni = new GameFiles(
    new Map([
      ['startup.ini', readable(ini)],
      ['kcs.int', readable(kcsInt)],
    ]),
  );
  await gameIni.open();
  assert.equal(gameIni.width, 800);
  assert.equal(gameIni.height, 600);
  assert.equal(gameIni.title, 'INIタイトル');
  assert.equal(gameIni.nativeResources?.entries[0].name, 'kcs');

  // startup.xml takes precedence when both exist
  const xml = encodeCP932(
    '<?xml version="1.0" encoding="Shift_JIS"?><document><SCREEN><v_width>1024</v_width><v_height>768</v_height></SCREEN><APP><title>XMLタイトル</title></APP></document>',
  );
  const gameBoth = new GameFiles(
    new Map([
      ['startup.ini', readable(ini)],
      ['startup.xml', readable(xml)],
      ['kcs.int', readable(kcsInt)],
    ]),
  );
  await gameBoth.open();
  assert.equal(gameBoth.width, 1024);
  assert.equal(gameBoth.height, 768);
  assert.equal(gameBoth.title, 'XMLタイトル');
});
