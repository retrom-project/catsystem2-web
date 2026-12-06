// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFontNames, readFontNamesFromFile } from '../src/formats/font.mjs';
import { EngineHost } from '../src/host.mjs';
import { CanvasRenderer } from '../src/render/canvas.mjs';
import { GameFiles, BlobFile } from '../src/files.mjs';

function fontFixture({ codePages } = {}) {
  const names = [
      [1, 'Authored Gothic'],
      [4, '原作ゴシック Medium'],
      [16, 'Authored Sans'],
    ],
    texts = names.map(([, text]) =>
      Uint8Array.from([...text].flatMap((c) => [c.charCodeAt(0) >>> 8, c.charCodeAt(0) & 255])),
    ),
    size = 6 + names.length * 12 + texts.reduce((sum, text) => sum + text.length, 0),
    os2Size = codePages === undefined ? 6 : 86,
    bytes = new Uint8Array(44 + size + os2Size),
    view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  bytes.set(new TextEncoder().encode('name'), 12);
  view.setUint32(20, 44);
  view.setUint32(24, size);
  bytes.set(new TextEncoder().encode('OS/2'), 28);
  view.setUint32(36, 44 + size);
  view.setUint32(40, os2Size);
  view.setUint16(46, names.length);
  view.setUint16(48, 6 + names.length * 12);
  let offset = 0;
  for (let i = 0; i < names.length; i++) {
    const at = 50 + i * 12;
    [3, 1, 0x411, names[i][0], texts[i].length, offset].forEach((word, n) =>
      view.setUint16(at + n * 2, word),
    );
    bytes.set(texts[i], 44 + 6 + names.length * 12 + offset);
    offset += texts[i].length;
  }
  view.setUint16(44 + size + 4, 500);
  if (codePages !== undefined) {
    view.setUint16(44 + size, 1);
    view.setUint32(44 + size + 78, codePages);
  }
  return bytes;
}
test('font selection reads localized family, full and typographic names with its real weight', () => {
  assert.deepEqual(readFontNames(fontFixture()).names, [
    'Authored Gothic',
    '原作ゴシック Medium',
    'Authored Sans',
  ]);
  assert.equal(readFontNames(fontFixture()).weight, 500);
});
test('Windows font enumeration uses the mounted face code page', () => {
  assert.equal(readFontNames(fontFixture({ codePages: 0x20001 })).windows.charset, 128);
  assert.equal(readFontNames(fontFixture({ codePages: 1 })).windows.charset, 0);
  assert.equal(readFontNames(fontFixture()).windows.charset, 1);
});
test('font name records cannot read outside their declared table', () => {
  const bytes = fontFixture();
  new DataView(bytes.buffer).setUint16(58, 65535);
  assert.throws(() => readFontNames(bytes), /record exceeds/);
});

test('readFontNamesFromFile preserves full table slices when tables share an offset across >128 KiB span', async () => {
  const fileSize = 210000,
    buf = new Uint8Array(fileSize),
    dv = new DataView(buf.buffer);
  dv.setUint32(0, 0x00010000);
  dv.setUint16(4, 3);
  buf.set([0x6e, 0x61, 0x6d, 0x65], 12);
  dv.setUint32(20, 200000);
  dv.setUint32(24, 200);
  buf.set([0x4f, 0x53, 0x2f, 0x32], 28);
  dv.setUint32(36, 200000);
  dv.setUint32(40, 86);
  buf.set([0x68, 0x65, 0x61, 0x64], 44);
  dv.setUint32(52, 100);
  dv.setUint32(56, 20);
  dv.setUint16(200000, 0);
  dv.setUint16(200002, 1);
  dv.setUint16(200004, 150);
  dv.setUint16(200006, 1);
  dv.setUint16(200008, 0);
  dv.setUint16(200010, 0);
  dv.setUint16(200012, 1);
  dv.setUint16(200014, 4);
  dv.setUint16(200016, 0);
  buf.set([84, 101, 115, 116], 200150);
  const direct = readFontNames(buf),
    fromFile = await readFontNamesFromFile(
      { size: fileSize, read: async (at, count) => buf.slice(at, at + count) },
      0,
      fileSize,
    );
  assert.deepEqual(fromFile, direct);
});

test('EngineHost.nativeTextGlyphs wires lazy font loading and CanvasRenderer.directContext has no side effects', async () => {
  const ensured = [];
  const host = new EngineHost({
    steam: null,
    renderer: {
      fonts: new Map([['myfont', 'cat_myfont']]),
      ensureFontLoaded: async (name) => ensured.push(name),
    },
    textGlyphFallbackFamilies: () => ['cat_fallback'],
  });
  await host.nativeTextGlyphs().ensureFont('myfont');
  assert.deepEqual(ensured, ['myfont', 'cat_fallback']);

  let drawCalls = 0;
  const renderer = new CanvasRenderer({ width: 10, height: 10, getContext: () => null }, {});
  assert.equal(renderer.directContext, null);
  renderer.context = {
    drawImage() {
      drawCalls++;
    },
  };
  renderer._buffer = {};
  renderer.present();
  assert.equal(drawCalls, 1);
});

test('the declared overlay font remains primary when a later base sans font is mounted', async () => {
  const bytes = fontFixture();
  const game = {
    overlayFontName: 'patch-font.ttf',
    names: (extension) => (extension === 'ttf' ? ['patch-font.ttf', 'base-sans.ttf'] : []),
    require: async () => bytes,
  };
  const renderer = new CanvasRenderer({ width: 10, height: 10, getContext: () => null }, {});
  await renderer.loadFonts(game);
  assert.equal(renderer.defaultFont, renderer.fonts.get('patch-font.ttf'));
  assert.notEqual(renderer.defaultFont, renderer.fonts.get('base-sans.ttf'));
  assert.equal(renderer.pendingFonts.size, 2, 'selection keeps lazy font reads and fallback faces');
});

test('a preferred font binds metadata and lazy bytes to its declared layer when active layers share its name', async () => {
  const first = '.retrom/patches/first',
    second = '.retrom/patches/second',
    firstBytes = fontFixture({ codePages: 1 }),
    secondBytes = fontFixture({ codePages: 0x20001 }),
    game = new GameFiles(
      new Map([
        ['main.kcs', new BlobFile(new Blob(['authored']))],
        [`${first}/shared.ttf`, new BlobFile(new Blob([firstBytes]))],
        [`${second}/shared.ttf`, new BlobFile(new Blob([secondBytes]))],
      ]),
      { overlayRoots: [first, second], overlayFontPath: `${second}/shared.ttf` },
    );
  await game.open();
  assert.deepEqual(
    await game.require('shared.ttf'),
    firstBytes,
    'ordinary resource lookup retains layer precedence',
  );
  const renderer = new CanvasRenderer({ width: 10, height: 10, getContext: () => null }, {});
  await renderer.loadFonts(game);
  assert.equal(renderer.fontMetadata[0].windows.charset, 128);
  let loaded;
  const saved = new Map(
    ['FontFace', 'document'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  Object.defineProperty(globalThis, 'FontFace', {
    configurable: true,
    value: class {
      constructor(_family, bytes) {
        loaded = bytes;
      }
      async load() {
        return this;
      }
    },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { fonts: { add() {} } },
  });
  try {
    await renderer.ensureFontLoaded(renderer.defaultFont);
    assert.deepEqual(loaded, secondBytes);
  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
