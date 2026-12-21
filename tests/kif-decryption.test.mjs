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
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { ascii, kif, u32 } from './helpers.mjs';
import {
  installationStartup,
  installedScene,
  installedStoryMain,
} from './fixtures/installation-media.mjs';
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

test('explicit base engine supplies V_CODE2 even when another engine sorts first', async () => {
  const file = (bytes) =>
    new BlobFile(new Blob([bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)]));
  for (const overlayRoots of [[], ['.retrom/patches/chs']]) {
    const game = new GameFiles(
      new Map([
        ['a-other.exe', file(peWithVCode2('2.6.1.76', 'OTHER-KEY'))],
        ['z-selected.exe', file(peWithVCode2('2.6.1.76', 'SELECTED-KEY'))],
        [
          'kcs.int',
          file(encryptedKif([['main.kcs', ascii('selected')]], { vcode2: 'SELECTED-KEY' })),
        ],
        ['.retrom/patches/chs/config/note.txt', file(ascii('resource-only overlay'))],
      ]),
      { enginePath: 'z-selected.exe', overlayRoots },
    );
    await game.open();
    assert.equal(new TextDecoder().decode(await game.require('main.kcs')), 'selected');
  }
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

async function readInstalledDialogue(game, expected) {
  const scene = new NativeSceneData();
  assert.equal(
    await scene.load('start.cst', (name, category) => game.readCategory(name, category), null, {
      translations: false,
    }),
    true,
  );
  assert.equal(new TextDecoder('shift_jis').decode(scene.reader.text(0, 0)), expected);
  const profile = 'bokutomo-engine-2.6.1.67',
    random = new ParticleRandom(),
    world = new NativeWorld({
      game,
      profile,
      images: {},
      host: {},
      configuration: new NativeConfiguration({ profile }),
      random,
      motionLibrary: new MotionLibrary(game, { profile, random }),
      storage: { read: async () => null, write: async () => true },
    });
  world.ensureNativeEngine = () => {
    throw new Error('Ordinary startup must not execute a PE');
  };
  try {
    await world.initialize('main.kcs');
    assert.equal(world.main.machine.load(68), 1, 'ordinary main KCS successfully loads the story');
    assert.equal(
      world.main.machine.string(512),
      expected,
      'ordinary KCS receives the actual CST dialogue',
    );
    assert.equal(world.main.machine.string(1024), '', 'continuation waits for the next frame');
    const frame = world.frame;
    await world.tick();
    assert.equal(world.frame, frame + 1);
    assert.equal(
      world.main.machine.string(1024),
      `continued ${expected}`,
      'ordinary frame advances KCS to the next actual CST dialogue',
    );
  } finally {
    await world.close({ flushFiles: false });
  }
}
function installationFixture(extra) {
  const file = (bytes) => new BlobFile(new Blob([Uint8Array.from(bytes)])),
    media = kif([['start.cst', installedScene('readable but uninstalled')]]),
    reads = [],
    mediaFile = (name, bytes) =>
      new RangeFile(bytes.length, async (at, size) => {
        reads.push([name, at, size]);
        return Uint8Array.from(bytes.slice(at, at + size));
      }),
    input = new Map([
      ['startup.xml', file(installationStartup)],
      ['kcs.int', file(kif([['main.kcs', installedStoryMain]]))],
      ['scene.int.FWP', mediaFile('scene.int.FWP', media)],
      ...extra.map(([name, bytes]) => [
        name,
        /\.fwp$/i.test(name) ? mediaFile(name, bytes) : file(bytes),
      ]),
    ]);
  return { game: new GameFiles(input), reads, media };
}

function directoryFiles(input, reads) {
  return [...input].map(([path, file]) => {
    const local = new File([file], path.split('/').at(-1));
    Object.defineProperty(local, 'webkitRelativePath', { value: `installed/${path}` });
    if (/\.fwp$/i.test(path)) {
      const slice = local.slice.bind(local),
        arrayBuffer = local.arrayBuffer.bind(local);
      local.slice = (...args) => {
        reads.push([path, 'slice', ...args]);
        return slice(...args);
      };
      local.arrayBuffer = (...args) => {
        reads.push([path, 'arrayBuffer']);
        return arrayBuffer(...args);
      };
    }
    return local;
  });
}

test('local directory startup and continuation fingerprint installed inputs without reading FWP', async () => {
  const installed = [
      ['startup.xml', Uint8Array.from(installationStartup)],
      ['kcs.int', kif([['main.kcs', installedStoryMain]])],
      ['scene.int', kif([['start.cst', installedScene('local directory story')]])],
    ],
    expected = await sourceIdentity(
      new Map(installed.map(([name, bytes]) => [name, new BlobFile(new Blob([bytes]))])),
    );
  for (const media of [
    [],
    [['scene.int.FWP', kif([['start.cst', installedScene('uninstalled')]])]],
    [['scene.int.FWP', ascii('changed installer payload')]],
    [['other/OPTIONAL.FwP', ascii('renamed installer payload')]],
  ]) {
    const reads = [],
      game = await GameFiles.fromFileList(directoryFiles([...installed, ...media], reads));
    assert.equal(game.identity, undefined, 'the directory input supplies no host identity');
    const identity = await game.fingerprint();
    assert.deepEqual(reads, [], 'default identity must not read installation media');
    assert.equal(identity, expected);
    await readInstalledDialogue(game, 'local directory story');
    assert.equal(await game.fingerprint(), expected, 'cached identity preserves the same inputs');
    assert.deepEqual(reads, [], 'neither hashing nor ordinary VM startup reads FWP bytes');
  }
});

test('local directory missing installed resources rejects before any FWP file read', async () => {
  const reads = [],
    files = directoryFiles(
      [
        ['startup.xml', Uint8Array.from(installationStartup)],
        ['kcs.int', kif([['main.kcs', installedStoryMain]])],
        ['scene.int.FWP', kif([['start.cst', installedScene('uninstalled')]])],
      ],
      reads,
    );
  await assert.rejects(
    GameFiles.fromFileList(files),
    /Missing installed.*scene\.int.*scene\.int\.FWP.*[Ii]nstall.*import/,
  );
  assert.deepEqual(reads, []);
  await assert.rejects(
    GameFiles.fromFileList(files.filter((file) => /\.fwp$/i.test(file.name))),
    /Missing installed.*scene\.int.*scene\.int\.FWP/,
  );
  assert.deepEqual(reads, []);
});

test('explicit mounted identity remains authoritative beside FWP without hashing payloads', async () => {
  const { game: source, reads } = installationFixture([
      ['scene.int', kif([['start.cst', installedScene('host identity story')]])],
    ]),
    identity = 'a'.repeat(64),
    game = new GameFiles(source.input, { identity });
  await game.open();
  assert.equal(await game.fingerprint(), identity);
  await readInstalledDialogue(game, 'host identity story');
  assert.deepEqual(reads, []);
});

test('GameFiles rejects missing installed scene.int before reading a valid FWP story', async () => {
  const { game, reads, media } = installationFixture([]),
    original = await KIFArchive.open(new BlobFile(new Blob([media])), 'authored.int'),
    story = new NativeSceneData();
  assert.equal(
    await story.load('start.cst', () => original.read(original.entries[0]), null, {
      translations: false,
    }),
    true,
  );
  assert.equal(
    new TextDecoder('shift_jis').decode(story.reader.text(0, 0)),
    'readable but uninstalled',
  );
  await assert.rejects(async () => {
    await game.open();
    await readInstalledDialogue(game, 'readable but uninstalled');
  }, /Missing installed.*scene\.int.*scene\.int\.FWP.*[Ii]nstall.*import/);
  assert.deepEqual(reads, [], 'rejects from file names and configured mounts, without opening FWP');
  assert.equal(game.has('scene.int/start.cst'), false);
  assert.equal(game.has('scene.int.FWP'), false);
});

for (const [name, extra, expected] of [
  [
    'installed INT beside FWP',
    [['scene.int', kif([['start.cst', installedScene('installed')]])]],
    'installed',
  ],
  [
    'regular patch INT beside patch FWP',
    [
      ['scene.int', kif([['start.cst', installedScene('base')]])],
      ['patch/scene.int', kif([['start.cst', installedScene('patch')]])],
      ['patch/scene.int.FWP', kif([['start.cst', installedScene('media patch')]])],
    ],
    'patch',
  ],
  [
    'patch FWP cannot override installed INT',
    [
      ['scene.int', kif([['start.cst', installedScene('base')]])],
      ['patch/scene.int.FWP', kif([['start.cst', installedScene('media patch')]])],
    ],
    'base',
  ],
  [
    'UPDATE supplies installed scene resources',
    [['update01.int', kif([['start.cst', installedScene('update')]])]],
    'update',
  ],
  [
    'configured loose installed scene beside FWP',
    [['scene/start.cst', installedScene('loose')]],
    'loose',
  ],
])
  test(`GameFiles preserves ${name}`, async () => {
    const { game, reads } = installationFixture(extra);
    await game.open();
    await readInstalledDialogue(game, expected);
    assert.deepEqual(reads, []);
    assert.deepEqual(game.names('fwp'), []);
    assert.equal(await game.readLoose('scene.int.FWP'), null);
    assert.equal(await game.readNative('scene.int.FWP/start.cst', 3), null);
    assert.ok(game.archives.every((archive) => !/\.fwp$/i.test(archive.name)));
  });

test('GameFiles ignores unrelated optional FWP during ordinary story startup', async () => {
  const { game, reads } = installationFixture([
    [
      'scene.int',
      kif([
        ['start.cst', installedScene('ordinary story')],
        ['bundled.FWP', ascii('installer data')],
      ]),
    ],
    ['bonus.int.FWP', kif([['start.cst', installedScene('optional media')]])],
    ['patch/notes.FWP', ascii('not a runtime resource')],
  ]);
  await game.open();
  await readInstalledDialogue(game, 'ordinary story');
  assert.deepEqual(reads, []);
  assert.deepEqual(game.names('fwp'), []);
  for (const name of ['bonus.int.FWP', 'notes.FWP', 'bundled.FWP']) {
    assert.equal(game.has(name), false);
    assert.equal(await game.readNative(name, 3), null);
  }
});

for (const marker of ['scene.int.FWP', 'config.int.FWP', 'kcs.int.FWP'])
  test(`GameFiles does not use ${marker} as a playable root marker`, async () => {
    const { game: source, reads } = installationFixture([
        ['scene.int', kif([['start.cst', installedScene('nested installed')]])],
      ]),
      game = new GameFiles(
        new Map(
          [...source.input].map(([path, file]) => [
            /\.fwp$/i.test(path) ? marker : `wrapped/${path}`,
            file,
          ]),
        ),
      );
    await game.open();
    await readInstalledDialogue(game, 'nested installed');
    assert.deepEqual(reads, []);
    assert.equal(game.has('scene.int.FWP'), false);
  });

test('GameFiles starts an ordinary installed story without any FWP input', async () => {
  const { game } = installationFixture([
    ['scene.int', kif([['start.cst', installedScene('ordinary installed story')]])],
  ]);
  game.input.delete('scene.int.FWP');
  await game.open();
  await readInstalledDialogue(game, 'ordinary installed story');
});

test('GameFiles preserves a nested loose installed layout beside installation media', async () => {
  const { game: source, reads } = installationFixture([
    ['kcs/main.kcs', installedStoryMain],
    ['scene/start.cst', installedScene('nested loose')],
  ]);
  source.input.delete('kcs.int');
  const game = new GameFiles(
    new Map([...source.input].map(([path, file]) => [`wrapped/${path}`, file])),
  );
  await game.open();
  await readInstalledDialogue(game, 'nested loose');
  assert.deepEqual(reads, []);
});

test('GameFiles rejects FWP-only input instead of reporting a playable archive', async () => {
  const { game, reads } = installationFixture([]);
  game.input.delete('startup.xml');
  game.input.delete('kcs.int');
  await assert.rejects(
    game.open(),
    /Missing installed.*scene\.int.*scene\.int\.FWP.*[Ii]nstall.*import/,
  );
  assert.deepEqual(reads, []);
  assert.deepEqual(game.archives, []);
});

test('GameFiles keeps archive list aliases distinct from configured loose startup aliases', async () => {
  const file = (bytes) =>
      new BlobFile(new Blob([bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)])),
    startupWithMounts = ascii(
      '<?xml version="1.0" encoding="utf-8"?><document><SCREEN><v_width>800</v_width><v_height>600</v_height></SCREEN><INT><int00><name>scene</name><int>scene.int</int><dir>override</dir><ext>cst</ext></int00><int01><name>leak</name><int>leak.int</int><dir>a.lst</dir><ext>cst</ext></int01></INT></document>',
    );

  // Archive/list entries stay distinct from a temporary loose startup alias.
  const game = new GameFiles(
    new Map([
      ['startup.xml', file(startupWithMounts)],
      ['scene.int', file(kif([['mic01.cst', ascii('from-archive')]]))],
      ['patch/override/mic01.cst', file(ascii('from-patch'))],
      ['a.lst', file(ascii('/scene.int\n'))],
      ['b.lst', file(ascii('a.lst\n'))],
    ]),
  );
  await game.open();
  assert.equal(new TextDecoder().decode(await game.require('a.lst/mic01.cst')), 'from-archive');
  assert.equal(game.looseQualifiedKeys.has('a.lst/mic01.cst'), false);
  assert.equal(game.has('b.lst/mic01.cst'), false);
  assert.equal(game.has('leak.int/mic01.cst'), false);
  assert.equal(new TextDecoder().decode(await game.require('scene.int/mic01.cst')), 'from-patch');
  assert.equal(game.looseQualifiedKeys.has('scene.int/mic01.cst'), true);

  const restored = game.withStartup(null);
  assert.equal(
    new TextDecoder().decode(await restored.require('scene.int/mic01.cst')),
    'from-archive',
  );
  assert.equal(restored.looseQualifiedKeys.has('scene.int/mic01.cst'), false);
});

function kif40(entries) {
  const count = entries.length,
    dataStart = 8 + count * 40,
    table = [],
    payloads = [];
  let offset = dataStart;
  for (const [name, data] of entries) {
    const rawName = new Uint8Array(32);
    rawName.set(encodeCP932(name).subarray(0, 31));
    const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
    table.push(...rawName, ...u32(offset), ...u32(bytes.length));
    payloads.push(bytes);
    offset += bytes.length;
  }
  const result = new Uint8Array(offset);
  result.set([...ascii('KIF\0'), ...u32(count), ...table], 0);
  let cursor = dataStart;
  for (const chunk of payloads) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  return result;
}

function encryptedKif40(entries, { vcode2, seed = 0xeb3138ec } = {}) {
  const count = entries.length + 1,
    dataStart = 8 + count * 40,
    v2Hash = kifHash(new TextEncoder().encode(vcode2)),
    fileKey = new NativeMT19937(seed).nextUint32(),
    keyBytes = new Uint8Array(4);
  new DataView(keyBytes.buffer).setUint32(0, fileKey, true);
  const cipher = new AuthoredBlowfishEncryptor(keyBytes),
    table = [],
    payloads = [];
  const keyName = new Uint8Array(32);
  keyName.set(ascii('__key__.dat'));
  table.push(...keyName, ...u32(0), ...u32(seed));
  let offset = dataStart;
  for (let i = 1; i < count; i++) {
    const [name, data] = entries[i - 1],
      rawBytes = data instanceof Uint8Array ? data : Uint8Array.from(data),
      nameBytes = typeof name === 'string' ? encodeCP932(name) : name,
      encName = encryptKifFilename(nameBytes, v2Hash, i).subarray(0, 32);
    const pair = new Uint8Array(8),
      pairView = new DataView(pair.buffer);
    pairView.setUint32(0, offset, true);
    pairView.setUint32(4, rawBytes.length, true);
    const encPair = cipher.encryptAligned(pair),
      encView = new DataView(encPair.buffer);
    table.push(
      ...encName,
      ...u32((encView.getUint32(0, true) - i) >>> 0),
      ...u32(encView.getUint32(4, true)),
    );
    payloads.push(cipher.encryptAligned(rawBytes));
    offset += rawBytes.length;
  }
  const result = new Uint8Array(offset);
  result.set([...ascii('KIF\0'), ...u32(count), ...table], 0);
  let cursor = dataStart;
  for (const chunk of payloads) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  return result;
}

test('KIFArchive opens legacy 40-byte plain and encrypted archives including payload key-name collisions', async () => {
  const plainBytes = kif40([
    ['hse001.wav', ascii('RIFF0001')],
    ['bgm01.ogg', ascii('OggS-test-stream')],
  ]);
  const plain = await KIFArchive.open(new BlobFile(new Blob([plainBytes])), 'hse.int');
  assert.equal(plain.encrypted, false);
  assert.deepEqual(
    plain.entries.map((e) => e.name),
    ['hse001.wav', 'bgm01.ogg'],
  );
  assert.equal(new TextDecoder().decode(await plain.read(plain.entries[1])), 'OggS-test-stream');

  // Construct a 9-entry (count=9: key + 8 files) encrypted KIF-40 where offset 8 + 9*40
  // aligns with a 72-byte boundary (9*40 = 5*72), then place "__key__.dat\0" inside an
  // unused padding gap at that exact offset to verify stride 72 falls back cleanly to stride 40.
  const entries = Array.from({ length: 8 }, (_, idx) => [
    `track0${idx + 1}.ogg`,
    Uint8Array.from({ length: 24 }, (_, j) => (idx * 17 + j) & 255),
  ]);
  const encBytes = encryptedKif40(entries, { vcode2: 'TSUNABAN-LM', seed: 0xeb3138ec });
  const keyStamp = ascii('__key__.dat\0');
  // Put "__key__.dat\0" at 8 + 6*72 = 440 inside a padded region after the 40-byte TOC
  // (after shifting payload offsets by +64? Simpler: place it at 8 + 8*72 = 584 which is
  // after all 8*24 = 192 bytes of payload: 8 + 360 + 192 = 560 < 584 < 8 + 9*72 = 656!).
  const padded = new Uint8Array(8 + 9 * 72 + 16);
  padded.set(encBytes);
  padded.set(keyStamp, 8 + 8 * 72);
  const enc = await KIFArchive.open(new BlobFile(new Blob([padded])), 'bgm.int', {
    vcode2: 'TSUNABAN-LM',
  });
  assert.equal(enc.encrypted, true);
  assert.equal(enc.entries.length, 8);
  assert.equal(enc.entries[0].name, 'track01.ogg');
  assert.deepEqual(await enc.read(enc.entries[0]), entries[0][1]);
});

test('GameFiles merges split-root setup/ base archives while preserving root patches and .retrom overlays', async () => {
  const file = (bytes) =>
    new BlobFile(new Blob([bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)]));
  const overlayFile = file(ascii('overlay-scene'));
  const input = new Map([
    ['cs21.exe', file(peWithVCode2('2.6.1.92', 'SPLIT-V2'))],
    [
      'config/startup.xml',
      file(new TextEncoder().encode('<document><APP><title>RootTitle</title></APP></document>')),
    ],
    ['update03.int', file(kif([['01.cst', ascii('root-update-cn')]]))],
    ['.retrom/patches/chs/scene/extra.cst', overlayFile],
    ['setup/cs2.exe', file(Uint8Array.of(0x4d, 0x5a, 0x00, 0x00))],
    [
      'setup/config/startup.xml',
      file(new TextEncoder().encode('<document><APP><title>SetupTitle</title></APP></document>')),
    ],
    [
      'setup/kcs.int',
      file(encryptedKif([['main.kcs', ascii('base-main-kcs')]], { vcode2: 'SPLIT-V2' })),
    ],
    [
      'setup/scene.int',
      file(encryptedKif([['01.cst', ascii('base-jp')]], { vcode2: 'SPLIT-V2' })),
    ],
  ]);
  const game = new GameFiles(input, { overlayRoots: ['.retrom/patches/chs'] });
  await game.open();
  assert.equal(game.title, 'RootTitle');
  assert.equal(new TextDecoder().decode(await game.require('kcs.int/main.kcs')), 'base-main-kcs');
  assert.equal(new TextDecoder().decode(await game.readNative('01.cst')), 'root-update-cn');
  assert.equal(new TextDecoder().decode(await game.require('extra.cst')), 'overlay-scene');
  assert.ok(game.names('exe').includes('cs21.exe'));
});
