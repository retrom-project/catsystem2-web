// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BlobFile,
  GameFiles,
  KIFArchive,
  RangeFile,
  captureArchiveRange,
  hasMountedRangeBacking,
  matchesArchiveRange,
} from '../src/files.mjs';
import { NativeMT19937 } from '../src/ppi/random.mjs';
import { readNativeStartupVCode2 } from '../src/native/startup-resources.mjs';
import { selectNativeProfile } from '../src/native/profile.mjs';
import { encodeCP932 } from '../src/kcs.mjs';
import { sourceIdentity } from '../src/identity.mjs';
import { ascii, kif, u32 } from './helpers.mjs';
import { startupVersionImage } from './fixtures/ordinary-startup.mjs';

// Independent Blowfish-LE32 encryption helper for authored test KIF fixtures.
const blowfishVectors = JSON.parse(
  await readFile(new URL('./fixtures/startup-blowfish/vectors.json', import.meta.url)),
);
const startupBlowfishSource = await readFile(
  new URL('../src/native/startup-blowfish.mjs', import.meta.url),
  'utf8',
);
const piHexMatch = startupBlowfishSource.match(/const piHex =\s*([\s\S]*?);/);
const piHex = piHexMatch[1].replace(/['+\s]/g, '');
const BLOWFISH_INITIAL = Uint32Array.from(piHex.match(/.{8}/g), (word) =>
  Number.parseInt(word, 16),
);

class AuthoredBlowfishEncryptor {
  constructor(key) {
    this.p = new Uint32Array(BLOWFISH_INITIAL.subarray(0, 18));
    this.s = new Uint32Array(BLOWFISH_INITIAL.subarray(18));
    let keyAt = 0;
    for (let i = 0; i < 18; i++) {
      let word = 0;
      for (let byte = 0; byte < 4; byte++) {
        word = (word << 8) | key[keyAt];
        keyAt = (keyAt + 1) % key.length;
      }
      this.p[i] ^= word;
    }
    let left = 0,
      right = 0;
    for (const table of [this.p, this.s])
      for (let i = 0; i < table.length; i += 2) {
        [left, right] = this.encryptBlock(left, right);
        table[i] = left;
        table[i + 1] = right;
      }
  }
  round(value) {
    const s = this.s;
    return (
      (((s[value >>> 24] + s[256 + ((value >>> 16) & 255)]) ^ s[512 + ((value >>> 8) & 255)]) +
        s[768 + (value & 255)]) >>>
      0
    );
  }
  encryptBlock(left, right) {
    for (let i = 0; i < 16; i++) {
      left = (left ^ this.p[i]) >>> 0;
      right = (right ^ this.round(left)) >>> 0;
      [left, right] = [right, left];
    }
    return [(right ^ this.p[17]) >>> 0, (left ^ this.p[16]) >>> 0];
  }
  encryptAligned(bytes) {
    const out = Uint8Array.from(bytes),
      view = new DataView(out.buffer, out.byteOffset, out.byteLength),
      aligned = out.length & ~7;
    for (let at = 0; at < aligned; at += 8) {
      const [left, right] = this.encryptBlock(
        view.getUint32(at, true),
        view.getUint32(at + 4, true),
      );
      view.setUint32(at, left, true);
      view.setUint32(at + 4, right, true);
    }
    return out;
  }
}

const KIF_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function kifHash(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit++)
      crc = ((crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0)) >>> 0;
    crc = ~crc >>> 0;
  }
  return crc >>> 0;
}

function encryptKifFilename(nameBytes, v2Hash, index) {
  const k = new NativeMT19937((v2Hash + index) >>> 0).nextUint32(),
    baseShift = ((k >>> 24) + ((k >>> 16) & 0xff) + ((k >>> 8) & 0xff) + (k & 0xff)) & 0xff,
    out = new Uint8Array(64);
  for (let j = 0; j < nameBytes.length; j++) {
    const c = nameBytes[j],
      p = c >= 0x61 && c <= 0x7a ? c - 0x61 : c >= 0x41 && c <= 0x5a ? c - 0x41 + 26 : -1;
    out[j] =
      p >= 0 ? KIF_ALPHA.charCodeAt((((51 - ((baseShift + j) % 52) - p) % 52) + 52) % 52) : c;
  }
  return out;
}

function encryptedKif(entries, { vcode2 = 'TEST-VCODE2', seed = 0x12345678, keyIndex = 0 } = {}) {
  const codeBytes = typeof vcode2 === 'string' ? new TextEncoder().encode(vcode2) : vcode2,
    v2Hash = kifHash(codeBytes),
    fileKey = new NativeMT19937(seed).nextUint32(),
    keyBytes = new Uint8Array(4);
  new DataView(keyBytes.buffer).setUint32(0, fileKey, true);
  const cipher = new AuthoredBlowfishEncryptor(keyBytes),
    count = entries.length + 1,
    dataStart = 8 + count * 72,
    table = [],
    payloads = [];
  let offset = dataStart,
    entryPos = 0;
  for (let i = 0; i < count; i++) {
    if (i === keyIndex) {
      const keyName = ascii('__key__.dat');
      table.push(...keyName, ...Array(64 - keyName.length).fill(0), ...u32(0), ...u32(seed));
      continue;
    }
    const [name, rawBytes] = entries[entryPos++],
      nameBytes = typeof name === 'string' ? encodeCP932(name) : name,
      encName = encryptKifFilename(nameBytes, v2Hash, i),
      pair = new Uint8Array(8),
      pairView = new DataView(pair.buffer);
    pairView.setUint32(0, offset, true);
    pairView.setUint32(4, rawBytes.length, true);
    const encPair = cipher.encryptAligned(pair),
      encView = new DataView(encPair.buffer),
      storedOffset = (encView.getUint32(0, true) - i) >>> 0,
      storedSize = encView.getUint32(4, true);
    table.push(...encName, ...u32(storedOffset), ...u32(storedSize));
    payloads.push(cipher.encryptAligned(rawBytes));
    offset += rawBytes.length;
  }
  const totalData = payloads.reduce((sum, item) => sum + item.length, 0),
    result = new Uint8Array(dataStart + totalData);
  result.set([...ascii('KIF\0'), ...u32(count), ...table], 0);
  let cursor = dataStart;
  for (const chunk of payloads) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  return result;
}

function peWithVCode2(version, vcode2, keyText = null) {
  const keyBytes = keyText
      ? new TextEncoder().encode(keyText)
      : new TextEncoder().encode('open_cs2'),
    plain = new Uint8Array(Math.ceil((vcode2.length + 1) / 8) * 8);
  plain.set(new TextEncoder().encode(vcode2));
  const encrypted = new AuthoredBlowfishEncryptor(keyBytes).encryptAligned(plain),
    resources = [{ type: 'V_CODE2', name: 'DATA', bytes: encrypted }];
  if (keyText) {
    const xorKey = Uint8Array.from(keyBytes, (b) => b ^ 0xcd);
    resources.push({ type: 'KEY_CODE', name: 'KEY', bytes: xorKey });
  }
  return startupVersionImage(version, resources);
}

test('KIFArchive decrypts encrypted archives including Shift_JIS filenames and non-8-byte tails', async () => {
  const payloads = [
    ['empty.bin', new Uint8Array(0)],
    ['short.bin', Uint8Array.of(10, 20, 30, 40, 50)],
    ['exact8.bin', Uint8Array.from({ length: 8 }, (_, i) => i + 1)],
    ['unaligned19.bin', Uint8Array.from({ length: 19 }, (_, i) => (i * 13 + 7) & 255)],
    ['MIXED_Case_01.ogg', Uint8Array.from({ length: 67 }, (_, i) => (i * 31 + 5) & 255)],
    ['キーコード_由美子.txt', Uint8Array.from({ length: 29 }, (_, i) => (i * 17 + 3) & 255)],
  ];
  for (const keyIndex of [0, 3]) {
    const bytes = encryptedKif(payloads, { vcode2: 'AMN-TEST01', seed: 0x58dc9d13, keyIndex }),
      archive = await KIFArchive.open(new BlobFile(new Blob([bytes])), 'test.int', {
        vcode2: 'AMN-TEST01',
      });
    assert.equal(archive.encrypted, true);
    assert.equal(archive.entries.length, payloads.length);
    for (let i = 0; i < payloads.length; i++) {
      assert.equal(archive.entries[i].name, payloads[i][0]);
      assert.deepEqual(await archive.read(archive.entries[i]), payloads[i][1]);
    }
  }
});

test('encrypted KIF supports arbitrary random-access range reads, cancellation, and archive witnesses', async () => {
  const payload = Uint8Array.from({ length: 29 }, (_, i) => (i * 23 + 11) & 255),
    bytes = encryptedKif([['stream.bin', payload]], { vcode2: 'RANGE-KEY', seed: 0x2468ace0 }),
    reads = [],
    backing = new RangeFile(bytes.length, (at, count) => {
      reads.push([at, count]);
      return bytes.slice(at, at + count);
    }),
    exe = peWithVCode2('2.6.1.76', 'RANGE-KEY', 'customKey'),
    game = new GameFiles(
      new Map([
        ['game.exe', new BlobFile(new Blob([exe]))],
        ['data.int', backing],
      ]),
    );
  await game.open();
  const hit = game.lookup('stream.bin');
  assert.ok(hit);
  assert.equal(hit.offset, 0);
  assert.equal(hit.size, payload.length);
  assert.equal(hasMountedRangeBacking(hit.file), true);
  const range = captureArchiveRange(hit, game.nativeSearch);
  assert.ok(range);
  assert.equal(matchesArchiveRange(range, hit, game.nativeSearch), true);
  assert.equal(matchesArchiveRange(range, hit, {}), false);

  // Test every subrange boundary: full, mid-block, cross-block, crossing encrypted->plaintext tail, tail-only, empty.
  for (const [at, count] of [
    [0, 29],
    [0, 0],
    [29, 0],
    [0, 5],
    [3, 10],
    [8, 8],
    [7, 10],
    [20, 9],
    [24, 5],
    [25, 3],
    [28, 1],
  ]) {
    assert.deepEqual(await hit.file.read(at, count), payload.slice(at, at + count));
  }
  await assert.rejects(hit.file.read(-1, 1), /bounds/);
  await assert.rejects(hit.file.read(25, 5), /bounds/);
  const controller = new AbortController();
  controller.abort(new Error('canceled'));
  await assert.rejects(hit.file.read(0, 8, controller.signal), /canceled/);
  // Tail-only read [25, 28) reads exact 3 bytes without touching block [16, 24).
  const beforeTail = reads.length;
  assert.deepEqual(await hit.file.read(25, 3), payload.slice(25, 28));
  assert.equal(reads.length, beforeTail + 1);
  assert.equal(reads.at(-1)[1], 3);
});

test('GameFiles reads V_CODE2 lazily from PE resources, supports mixed plain/encrypted KIFs and patch precedence', async () => {
  const defaultVec = blowfishVectors.authored.find((entry) => entry.name === 'default-public-key'),
    defaultExe = startupVersionImage('2.6.1.76', [
      {
        type: 'V_CODE2',
        name: 'DATA',
        bytes: Uint8Array.from(Buffer.from(defaultVec.cipherLEHex, 'hex')),
      },
    ]);
  assert.equal(new TextDecoder().decode(readNativeStartupVCode2(defaultExe)), 'VC1');

  const exe = peWithVCode2('2.6.1.76', 'GAME-KEY-2', 'windmill'),
    helperExe = Uint8Array.of(0x4d, 0x5a, 0x00, 0x00),
    baseEnc = encryptedKif(
      [
        ['hello.txt', new TextEncoder().encode('base-encrypted')],
        ['only_base.txt', new TextEncoder().encode('from-base')],
      ],
      { vcode2: 'GAME-KEY-2', seed: 0x11112222 },
    ),
    plainUpdate = kif([['hello.txt', new TextEncoder().encode('from-update01')]]),
    patchEnc = encryptedKif([['only_base.txt', new TextEncoder().encode('patch-encrypted')]], {
      vcode2: 'GAME-KEY-2',
      seed: 0x33334444,
    }),
    game = new GameFiles(
      new Map([
        ['bootmenu.exe', new BlobFile(new Blob([helperExe]))],
        ['game.exe', new BlobFile(new Blob([exe]))],
        ['config/startup.xml', new BlobFile(new Blob([new TextEncoder().encode('<root/>')]))],
        [
          'backup/config/startup.xml',
          new BlobFile(new Blob([new TextEncoder().encode('<backup/>')])),
        ],
        ['backup/scene.int', new BlobFile(new Blob([kif([['0000.cst', ascii('backup-cst')]])]))],
        ['scene.int', new BlobFile(new Blob([kif([['0000.cst', ascii('root-cst')]])]))],
        ['base.int', new BlobFile(new Blob([baseEnc]))],
        ['update01.int', new BlobFile(new Blob([plainUpdate]))],
        ['patch/base.int', new BlobFile(new Blob([patchEnc]))],
      ]),
    );
  await game.open();
  assert.equal(new TextDecoder().decode(await game.require('only_base.txt')), 'patch-encrypted');
  assert.equal(new TextDecoder().decode(await game.require('0000.cst')), 'root-cst');
  assert.equal(new TextDecoder().decode(await game.require('startup.xml')), '<root/>');
  assert.equal(
    new TextDecoder().decode(await game.readNative('base.int/hello.txt')),
    'from-update01',
  );

  // Duplicate __key__.dat rejects explicitly.
  const dup = kif([
    ['__key__.dat', new Uint8Array()],
    ['__key__.dat', new Uint8Array()],
  ]);
  await assert.rejects(
    KIFArchive.open(new BlobFile(new Blob([dup])), 'dup.int', { vcode2: 'GAME-KEY-2' }),
    /duplicate __key__\.dat/,
  );
});

test('GameFiles rebases setup/ game root without altering content identity', async () => {
  const file = (bytes) => new BlobFile(new Blob([bytes])),
    input = new Map([
      ['bootmenu.exe', file(Uint8Array.of(1, 2, 3))],
      ['pcm_a.int', file(kif([['stray.ogg', ascii('stray')]]))],
      ['setup/game.exe', file(peWithVCode2('2.6.1.74', 'SETUP-V2'))],
      [
        'setup/config/startup.xml',
        file(new TextEncoder().encode('<root><title>SetupGame</title></root>')),
      ],
      [
        'setup/scene.int',
        file(encryptedKif([['start.cst', ascii('setup-scene')]], { vcode2: 'SETUP-V2' })),
      ],
    ]),
    expectedIdentity = await sourceIdentity(input),
    game = new GameFiles(input);
  await game.open();
  assert.equal(await game.fingerprint(), expectedIdentity);
  assert.equal(game.title, 'SetupGame');
  assert.equal(
    new TextDecoder().decode(await game.readLoose('config/startup.xml')),
    '<root><title>SetupGame</title></root>',
  );
  assert.equal(new TextDecoder().decode(await game.require('scene.int/start.cst')), 'setup-scene');
  assert.deepEqual(game.names('exe'), ['game.exe']);
  assert.equal(game.has('stray.ogg'), false);
});

test('selectNativeProfile still rejects unreviewed or unreadable EXEs when no reviewed build exists', async () => {
  const unreviewed = startupVersionImage('2.6.1.23'),
    source = (records) => ({
      names: () => Object.keys(records),
      require: async (name) => records[name],
    });
  await assert.rejects(
    selectNativeProfile(source({ 'patch.exe': unreviewed })),
    /patch\.exe.*2\.6\.1\.23.*unreviewed executable fingerprint/,
  );
  await assert.rejects(
    selectNativeProfile(source({ 'broken.exe': Uint8Array.of(77, 90) })),
    /broken\.exe.*version unreadable/,
  );
});

test('GameFiles skips non-KIF auxiliary .int files while still validating KIF archives', async () => {
  const file = (bytes) => new BlobFile(new Blob([bytes])),
    game = new GameFiles(
      new Map([
        ['scene.int', file(kif([['start.cst', ascii('ok')]]))],
        ['aux_evb.int', file(ascii('EVB\0enigma-virtual-box-bundle'))],
        ['marker.int', file(ascii('short'))],
      ]),
    );
  await game.open();
  assert.equal(new TextDecoder().decode(await game.require('scene.int/start.cst')), 'ok');
  assert.equal(game.archives.length, 1);
});

test('GameFiles prefers alphanumeric V_CODE2 tokens over garbled DRM-wrapped executables', async () => {
  const file = (bytes) => new BlobFile(new Blob([bytes])),
    game = new GameFiles(
      new Map([
        ['_wrapped.exe', file(peWithVCode2('2.6.1.90', '!&r\\ {sX4'))],
        ['clean.exe', file(peWithVCode2('2.6.1.90', 'WM-4MQSZ0CM'))],
        ['kcs.int', file(encryptedKif([['main.kcs', ascii('ok-kcs')]], { vcode2: 'WM-4MQSZ0CM' }))],
      ]),
    );
  await game.open();
  assert.equal(new TextDecoder().decode(await game.require('kcs.int/main.kcs')), 'ok-kcs');
});

test('GameFiles opens .int.FWP KIF archives under logical .int names and prefers exact .int when both exist', async () => {
  const file = (bytes) => new BlobFile(new Blob([bytes])),
    fwpOnly = new GameFiles(
      new Map([
        ['scene.int.FWP', file(kif([['mic01.cst', ascii('from-fwp')]]))],
        ['not_kif.int.FWP', file(ascii('plain-non-kif-file'))],
      ]),
    );
  await fwpOnly.open();
  assert.equal(new TextDecoder().decode(await fwpOnly.require('mic01.cst')), 'from-fwp');
  assert.equal(new TextDecoder().decode(await fwpOnly.require('scene.int/mic01.cst')), 'from-fwp');
  assert.equal(new TextDecoder().decode(await fwpOnly.require('scene/mic01.cst')), 'from-fwp');
  assert.equal(
    new TextDecoder().decode(await fwpOnly.readNative('scene.int/mic01.cst', 3)),
    'from-fwp',
  );
  assert.equal(fwpOnly.archives.length, 1);
  assert.equal(fwpOnly.has('not_kif.int.fwp'), false);
  assert.equal(fwpOnly.looseIndex.has('not_kif.int.fwp'), false);

  const both = new GameFiles(
    new Map([
      ['scene.int.FWP', file(kif([['mic01.cst', ascii('from-fwp')]]))],
      ['scene.int', file(kif([['mic01.cst', ascii('from-int')]]))],
    ]),
  );
  await both.open();
  assert.equal(new TextDecoder().decode(await both.require('scene.int/mic01.cst')), 'from-int');

  const patchBoth = new GameFiles(
    new Map([
      ['scene.int', file(kif([['mic01.cst', ascii('base-int')]]))],
      ['patch/scene.int', file(kif([['mic01.cst', ascii('patch-int')]]))],
      ['patch/scene.int.FWP', file(kif([['mic01.cst', ascii('patch-fwp')]]))],
    ]),
  );
  await patchBoth.open();
  assert.equal(
    new TextDecoder().decode(await patchBoth.require('scene.int/mic01.cst')),
    'patch-int',
  );
  assert.equal(
    new TextDecoder().decode(await patchBoth.readNative('scene.int/mic01.cst', 3)),
    'patch-int',
  );

  const patchFwpOnly = new GameFiles(
    new Map([
      ['scene.int', file(kif([['mic01.cst', ascii('base-int')]]))],
      ['patch/scene.int.FWP', file(kif([['mic01.cst', ascii('patch-fwp')]]))],
    ]),
  );
  await patchFwpOnly.open();
  assert.equal(
    new TextDecoder().decode(await patchFwpOnly.require('scene.int/mic01.cst')),
    'patch-fwp',
  );
});

test('GameFiles keeps .int.FWP archive entries out of looseQualifiedKeys and recognizes .int.FWP in root resolution', async () => {
  const file = (bytes) =>
      new BlobFile(new Blob([bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)])),
    startupWithMounts = ascii(
      '<?xml version="1.0" encoding="utf-8"?><document><SCREEN><v_width>800</v_width><v_height>600</v_height></SCREEN><INT><int00><name>scene</name><int>scene.int</int><dir>override</dir><ext>cst</ext></int00><int01><name>leak</name><int>leak.int</int><dir>a.lst</dir><ext>cst</ext></int01></INT></document>',
    );

  // 1. .lst aliases to .int.FWP entries must not be classified as loose files,
  //    and restoring a startup override over a .int.FWP entry must clear looseQualifiedKeys.
  const game = new GameFiles(
    new Map([
      ['startup.xml', file(startupWithMounts)],
      ['scene.int.FWP', file(kif([['mic01.cst', ascii('from-fwp')]]))],
      ['patch/override/mic01.cst', file(ascii('from-patch'))],
      ['a.lst', file(ascii('/scene.int\n'))],
      ['b.lst', file(ascii('a.lst\n'))],
    ]),
  );
  await game.open();
  assert.equal(new TextDecoder().decode(await game.require('a.lst/mic01.cst')), 'from-fwp');
  assert.equal(game.looseQualifiedKeys.has('a.lst/mic01.cst'), false);
  assert.equal(game.has('b.lst/mic01.cst'), false);
  assert.equal(game.has('leak.int/mic01.cst'), false);
  assert.equal(new TextDecoder().decode(await game.require('scene.int/mic01.cst')), 'from-patch');
  assert.equal(game.looseQualifiedKeys.has('scene.int/mic01.cst'), true);

  const restored = game.withStartup(null);
  assert.equal(new TextDecoder().decode(await restored.require('scene.int/mic01.cst')), 'from-fwp');
  assert.equal(restored.looseQualifiedKeys.has('scene.int/mic01.cst'), false);

  // 2. Nested game root containing startup.xml + only .int.FWP archives must rebase to root.
  const nested = new GameFiles(
    new Map([
      ['wrapped/startup.xml', file(ascii('<startup><title>Nested FWP</title></startup>'))],
      ['wrapped/scene.int.FWP', file(kif([['mic01.cst', ascii('nested-fwp')]]))],
    ]),
  );
  await nested.open();
  assert.equal(nested.title, 'Nested FWP');
  assert.equal(new TextDecoder().decode(await nested.require('scene.int/mic01.cst')), 'nested-fwp');

  // 3. Root scene.int.FWP / config.int.FWP / kcs.int.FWP counts as a root marker and prevents rebasing.
  for (const marker of ['scene.int.FWP', 'config.int.FWP', 'kcs.int.FWP']) {
    const rootMarker = new GameFiles(
      new Map([
        [marker, file(kif([['mic01.cst', ascii('root-fwp')]]))],
        ['decoy/startup.xml', file(ascii('<startup><title>Decoy</title></startup>'))],
        ['decoy/other.int', file(kif([['other.cst', ascii('decoy')]]))],
      ]),
    );
    await rootMarker.open();
    const logical = marker.replace(/\.fwp$/i, '').toLowerCase();
    assert.equal(
      new TextDecoder().decode(await rootMarker.require(`${logical}/mic01.cst`)),
      'root-fwp',
    );
    assert.equal(rootMarker.has('other.int/other.cst'), false);
    assert.equal(rootMarker.has('decoy/other.int/other.cst'), true);
  }
});
