// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { BlobFile, GameFiles } from '../src/files.mjs';
import { kif } from './helpers.mjs';
import { textCodepageBytes } from './fixtures/text-codepage.mjs';

const text = (value) => new TextEncoder().encode(value);
const string = (bytes) => bytes && new TextDecoder().decode(bytes);
const chs = '.retrom/patches/chs';
const alternate = '.retrom/patches/alternate';
const startup = text(
  '<?xml version="1.0" encoding="UTF-8"?><document><INT><int00><name>data</name><int>data.int</int><dir>data</dir></int00></INT></document>',
);

function input(extra = {}) {
  const entries = {
    'startup.xml': startup,
    'main.kcs': text('base script'),
    'data.int': kif([
      ['same.bin', text('base')],
      ['only-base.bin', text('base-only')],
    ]),
    'engine.exe': text('base engine'),
    'other.exe': text('other engine'),
    ...extra,
  };
  return new Map(
    Object.entries(entries).map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))]),
  );
}

test('reserved metadata and inactive overlays never enter base reads, entry selection or identity', async () => {
  const base = new GameFiles(input());
  await base.open();
  const files = input({
    '.retrom/launches/chs.json': text('metadata is not a game file'),
    [`${chs}/data.int`]: kif([['same.bin', text('inactive')]]),
    [`${chs}/engine.exe`]: text('inactive engine'),
    [`${chs}/data/inactive.bin`]: text('inactive loose'),
  });
  const forbidden = {
    size: 12,
    read: () => {
      throw new Error('INACTIVE_READ');
    },
  };
  files.set(`${alternate}/config.int`, forbidden);
  const original = new GameFiles(files);
  await original.open();
  assert.equal(string(await original.readNative('data.int/same.bin')), 'base');
  assert.equal(await original.read('inactive.bin'), null);
  assert.equal(await original.read('.retrom/launches/chs.json'), null);
  assert.equal(await original.fingerprint(), await base.fingerprint());
  assert.deepEqual(original.nativeExecutableNames().sort(), ['engine.exe', 'other.exe']);
});

test('selected loose resources precede every selected archive, then original archives', async () => {
  const game = new GameFiles(
    input({
      'update99.int': kif([['same.bin', text('base update')]]),
      [`${chs}/extra.int`]: kif([
        ['same.bin', text('overlay archive')],
        ['archive-only.bin', text('overlay-only')],
      ]),
      [`${chs}/data/same.bin`]: text('overlay loose'),
      [`${chs}/config/extra.xml`]: text('overlay configuration'),
      [`${alternate}/extra.int`]: kif([['same.bin', text('unselected')]]),
    }),
    { overlayRoots: [chs] },
  );
  await game.open();
  assert.equal(string(await game.read('data.int/same.bin')), 'overlay loose');
  assert.equal(string(await game.readNative('data.int/same.bin')), 'overlay loose');
  assert.equal(string(await game.readNative('data.int/archive-only.bin')), 'overlay-only');
  assert.equal(string(await game.readNative('data.int/only-base.bin')), 'base-only');
  assert.equal(string(await game.readArchive('data.int/same.bin')), 'overlay archive');
  assert.equal(string(await game.readLoose('config/extra.xml')), 'overlay configuration');
});

test('ordered roots prioritize loose resources across layers and keep archive fallback', async () => {
  const game = new GameFiles(
    input({
      [`${chs}/extra.int`]: kif([
        ['same.bin', text('first archive')],
        ['first.bin', text('first')],
      ]),
      [`${alternate}/data/same.bin`]: text('second loose'),
      [`${alternate}/extra.int`]: kif([['second.bin', text('second')]]),
    }),
    { overlayRoots: [chs, alternate] },
  );
  await game.open();
  assert.equal(string(await game.readNative('data.int/same.bin')), 'second loose');
  assert.equal(string(await game.readNative('data.int/first.bin')), 'first');
  assert.equal(string(await game.readNative('data.int/second.bin')), 'second');
});

test('a selected layer supplies its engine candidates and otherwise preserves explicit base choice', async () => {
  const files = input({
    [`${chs}/translated.exe`]: text('translated engine'),
    [`${alternate}/unused.exe`]: text('unused engine'),
  });
  const original = new GameFiles(files, { enginePath: 'engine.exe' });
  await original.open();
  assert.deepEqual(original.nativeExecutableNames(), ['engine.exe']);
  const patched = new GameFiles(files, { overlayRoots: [chs], enginePath: 'engine.exe' });
  await patched.open();
  assert.deepEqual(patched.nativeExecutableNames(), ['translated.exe']);
  assert.equal(string(await patched.require('translated.exe')), 'translated engine');
  assert.equal(await original.read('translated.exe'), null);
});

test('nested project roots rebase overlays once and preserve archive member encoding', async () => {
  const files = new Map(
    [
      ...input({
        [`${chs}/data.int`]: kif([['voice.bin', text('localized')]]),
      }),
    ].map(([path, file]) => [`project/${path}`, file]),
  );
  files.set('.retrom/patches/inactive/startup.xml', new BlobFile(new Blob([startup])));
  files.set('.retrom/patches/inactive/data.int', new BlobFile(new Blob([kif([])])));
  const game = new GameFiles(files, { overlayRoots: [chs], enginePath: 'engine.exe' });
  await game.open();
  assert.equal(string(await game.readNative('data.int/voice.bin')), 'localized');
  assert.deepEqual(game.nativeExecutableNames(), ['engine.exe']);
  assert.equal(string(await game.readNative('data.int/only-base.bin')), 'base-only');
});

test('overlay roots, font selection and base engine choices fail closed', async () => {
  for (const overlayRoots of [
    [chs, chs],
    ['../outside'],
    ['patch'],
    ['/absolute'],
    ['.retrom/launches/x'],
  ]) {
    await assert.rejects(async () => new GameFiles(input(), { overlayRoots }).open(), /overlay/i);
  }
  await assert.rejects(
    async () => new GameFiles(input(), { overlayRoots: [chs] }).open(),
    /overlay/i,
  );
  await assert.rejects(
    async () => new GameFiles(input(), { enginePath: 'missing.exe' }).open(),
    /executable/i,
  );
  await assert.rejects(
    async () =>
      new GameFiles(input({ [`${chs}/font.ttf`]: text('font') }), {
        overlayRoots: [chs],
        overlayFontPath: `${alternate}/font.ttf`,
      }).open(),
    /font/i,
  );
});

test('only the selected overlay codepage is read, while base and inactive data remain untouched', async () => {
  const bytes = textCodepageBytes(),
    files = input({ [`${chs}/metadata/codepage.bin`]: bytes });
  let reads = 0;
  const forbidden = {
    size: 131072,
    read: () => {
      throw new Error('INACTIVE_CODEPAGE_READ');
    },
  };
  files.set('base-codepage.bin', forbidden);
  files.set(`${alternate}/metadata/codepage.bin`, forbidden);
  const selected = files.get(`${chs}/metadata/codepage.bin`);
  files.set(`${chs}/metadata/codepage.bin`, {
    size: selected.size,
    read: async (...args) => {
      reads++;
      return selected.read(...args);
    },
  });
  const original = new GameFiles(files);
  await original.open();
  assert.equal(reads, 0);
  assert.equal(original.textCharacterMap, undefined);
  const patched = new GameFiles(files, {
    overlayRoots: [chs],
    textCodepagePath: `${chs}/metadata/codepage.bin`,
  });
  await patched.open();
  assert.equal(reads, 1);
  assert.equal(patched.textCharacterMap[0x925a], 0x6d77);
  assert.deepEqual(bytes, textCodepageBytes());
});

test('codepage selection rejects base, inactive, missing and incorrectly sized resources', async () => {
  for (const textCodepagePath of [
    'base-codepage.bin',
    `${alternate}/codepage.bin`,
    '../codepage.bin',
  ])
    assert.throws(
      () => new GameFiles(input(), { overlayRoots: [chs], textCodepagePath }),
      /codepage/i,
    );
  for (const entries of [
    { [`${chs}/other.bin`]: text('present') },
    { [`${chs}/codepage.bin`]: text('short') },
  ]) {
    const game = new GameFiles(input(entries), {
      overlayRoots: [chs],
      textCodepagePath: `${chs}/codepage.bin`,
    });
    await assert.rejects(game.open(), /codepage/i);
  }
});

test('an explicitly selected font must exist in that layer even when another layer has the same name', async () => {
  const game = new GameFiles(
    input({
      [`${chs}/font.ttf`]: text('first font'),
      [`${alternate}/other.ttf`]: text('second font'),
    }),
    { overlayRoots: [chs, alternate], overlayFontPath: `${alternate}/font.ttf` },
  );
  await assert.rejects(game.open(), /Selected overlay font is not mounted/);
});

test('textCharacterMap enables CJK glyph fallbacks for CP932 substitution patches without an overlay font', async () => {
  const { CatSystem2 } = await import('../src/engine.mjs');
  const { CJK_TEXT_FALLBACKS } = await import('../src/render/native-text.mjs');
  const game = new GameFiles(
    input({ [`${chs}/metadata/codepage.bin`]: textCodepageBytes() }),
    { overlayRoots: [chs], textCodepagePath: `${chs}/metadata/codepage.bin` },
  );
  await game.open();
  const canvas = { width: 0, height: 0, hidden: false, getContext: () => null };
  const audioContext = {
    createGain: () => ({ gain: { value: 1 }, connect() {} }),
    destination: {},
  };
  const engine = new CatSystem2({ game, canvas, audioContext, textEncoding: 'cp932' });
  engine.narrowEncoding = 'cp932';
  const fallbacks = engine.textGlyphFallbackFamilies();
  assert.ok(fallbacks.includes(CJK_TEXT_FALLBACKS.gbk[0]));
  assert.ok(fallbacks.includes(CJK_TEXT_FALLBACKS.big5[0]));

  // Without textCharacterMap, pure CP932 without overlay font keeps empty fallbacks.
  const plainGame = new GameFiles(input());
  await plainGame.open();
  const plainEngine = new CatSystem2({
    game: plainGame,
    canvas,
    audioContext,
    textEncoding: 'cp932',
  });
  plainEngine.narrowEncoding = 'cp932';
  assert.deepEqual(plainEngine.textGlyphFallbackFamilies(), []);
});
