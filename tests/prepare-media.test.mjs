// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareMedia } from '../scripts/prepare-media.mjs';
import { NativeMT19937 } from '../src/ppi/random.mjs';
import { encodeCP932 } from '../src/kcs.mjs';
import { ascii, kif, u32 } from './helpers.mjs';
import { startupVersionImage } from './fixtures/ordinary-startup.mjs';

const startupBlowfishSource = await readFile(
  new URL('../src/native/startup-blowfish.mjs', import.meta.url),
  'utf8',
);
const piHex = startupBlowfishSource.match(/const piHex =\s*([\s\S]*?);/)[1].replace(/['+\s]/g, '');
const BLOWFISH_INITIAL = Uint32Array.from(piHex.match(/.{8}/g), (w) => Number.parseInt(w, 16));
const KIF_ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

class TestBlowfishEncryptor {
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
  round(v) {
    const s = this.s;
    return (
      (((s[v >>> 24] + s[256 + ((v >>> 16) & 255)]) ^ s[512 + ((v >>> 8) & 255)]) +
        s[768 + (v & 255)]) >>>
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

function encryptedKif(entries, { vcode2, seed = 0x13572468 } = {}) {
  const codeBytes = new TextEncoder().encode(vcode2),
    v2Hash = kifHash(codeBytes),
    fileKey = new NativeMT19937(seed).nextUint32(),
    keyBytes = new Uint8Array(4);
  new DataView(keyBytes.buffer).setUint32(0, fileKey, true);
  const cipher = new TestBlowfishEncryptor(keyBytes),
    count = entries.length + 1,
    dataStart = 8 + count * 72,
    table = [],
    payloads = [];
  const keyName = ascii('__key__.dat');
  table.push(...keyName, ...Array(64 - keyName.length).fill(0), ...u32(0), ...u32(seed));
  let offset = dataStart;
  for (let i = 1; i < count; i++) {
    const [name, rawBytes] = entries[i - 1],
      encName = encryptKifFilename(encodeCP932(name), v2Hash, i),
      pair = new Uint8Array(8),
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

function peWithVCode2(version, vcode2) {
  const keyBytes = new TextEncoder().encode('open_cs2'),
    plain = new Uint8Array(Math.ceil((vcode2.length + 1) / 8) * 8);
  plain.set(new TextEncoder().encode(vcode2));
  const encrypted = new TestBlowfishEncryptor(keyBytes).encryptAligned(plain);
  return startupVersionImage(version, [{ type: 'V_CODE2', name: 'DATA', bytes: encrypted }]);
}

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function makeTinyVideo(outPath, format, color) {
  const args = [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=32x32:r=25:d=0.2`,
    ...(format === 'wmv'
      ? ['-c:v', 'wmv2']
      : format === 'mpg'
        ? ['-c:v', 'mpeg1video']
        : ['-c:v', 'mpeg4']),
    outPath,
  ];
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test(
  'prepareMedia extracts and transcodes loose, plain KIF, and V_CODE2 encrypted KIF videos',
  { skip: !hasFfmpeg() },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'cs2-prepare-media-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const gameDir = join(dir, 'game');
    const outDir = join(dir, 'out');
    await mkdir(join(gameDir, 'movie'), { recursive: true });

    const looseMpg = join(dir, 'loose.mpg');
    const plainWmv = join(dir, 'plain.wmv');
    const encAvi1 = join(dir, 'enc1.avi');
    const encAvi2 = join(dir, 'enc2.avi');
    makeTinyVideo(looseMpg, 'mpg', 'red');
    makeTinyVideo(plainWmv, 'wmv', 'blue');
    makeTinyVideo(encAvi1, 'avi', 'green');
    makeTinyVideo(encAvi2, 'avi', 'yellow');

    const looseBytes = await readFile(looseMpg);
    const plainBytes = await readFile(plainWmv);
    const enc1Bytes = await readFile(encAvi1);
    const enc2Bytes = await readFile(encAvi2);

    await writeFile(join(gameDir, 'game.exe'), peWithVCode2('2.6.1.76', 'MEDIA-KEY-1'));
    await writeFile(join(gameDir, 'movie', 'loose.mpg'), looseBytes);
    await writeFile(join(gameDir, 'movie_plain.int'), kif([['intro.wmv', plainBytes]]));
    await writeFile(
      join(gameDir, 'movie_enc.int'),
      encryptedKif(
        [
          ['ed1.avi', enc1Bytes],
          ['ed2.avi', enc2Bytes],
        ],
        { vcode2: 'MEDIA-KEY-1', seed: 0x24681357 },
      ),
    );

    const first = await prepareMedia(gameDir, { outputRoot: outDir, quiet: true });
    assert.equal(first.videos, 4);
    const provenance = JSON.parse(await readFile(join(outDir, 'provenance.json'), 'utf8'));
    assert.equal(provenance.sourceIdentity, first.sourceIdentity);
    assert.equal(provenance.records.length, 4);

    const bySourceSha = new Map(provenance.records.map((r) => [r.sourceSha256, r]));
    for (const [label, expectedBytes, expectedName] of [
      ['loose', looseBytes, 'movie/loose.mpg'],
      ['plain', plainBytes, 'movie_plain.int/intro.wmv'],
      ['enc1', enc1Bytes, 'movie_enc.int/ed1.avi'],
      ['enc2', enc2Bytes, 'movie_enc.int/ed2.avi'],
    ]) {
      const rec = bySourceSha.get(sha256(expectedBytes));
      assert.ok(rec, `missing prepared record for ${label}`);
      assert.equal(rec.sourceSize, expectedBytes.length);
      assert.ok(rec.sources.includes(expectedName), `${label} missing qualified source`);
      assert.equal(rec.mime, 'video/mp4');
      const mp4 = await readFile(join(outDir, rec.output));
      assert.equal(sha256(mp4), rec.outputSha256);
      assert.equal(mp4.subarray(4, 8).toString('ascii'), 'ftyp');
    }

    // Second run reuses verified cached outputs identically.
    const second = await prepareMedia(gameDir, { outputRoot: outDir, quiet: true });
    assert.deepEqual(second.records, first.records);
  },
);

test(
  'prepareMedia deduplicates identical copies across locations and avoids output collisions for duplicate stems and Shift_JIS encrypted KIF names',
  { skip: !hasFfmpeg() },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'cs2-prepare-media-dup-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const gameDir = join(dir, 'game');
    const outDir = join(dir, 'out');
    await mkdir(join(gameDir, 'movie'), { recursive: true });

    const clipA = join(dir, 'a.mpg');
    const clipB = join(dir, 'b.mpg');
    makeTinyVideo(clipA, 'mpg', 'red');
    makeTinyVideo(clipB, 'mpg', 'blue');

    // Append 3 trailing bytes to clipA to verify odd (size % 8 !== 0) encrypted KIF plaintext tail.
    const bytesA = Buffer.concat([await readFile(clipA), Buffer.from([0, 0, 0])]);
    const bytesB = await readFile(clipB);

    await writeFile(join(gameDir, 'game.exe'), peWithVCode2('2.6.1.76', 'MEDIA-KEY-2'));
    await writeFile(join(gameDir, 'movie', 'op.mpg'), bytesA);
    await writeFile(
      join(gameDir, 'movie.int'),
      encryptedKif(
        [
          ['op.mpg', bytesA],
          ['動画.mpg', bytesB],
        ],
        { vcode2: 'MEDIA-KEY-2', seed: 0x35792468 },
      ),
    );
    await writeFile(join(gameDir, 'update00.int'), kif([['op.mpg', bytesB]]));

    const res = await prepareMedia(gameDir, { outputRoot: outDir, quiet: true });
    assert.equal(res.videos, 2, 'identical clips across archives/loose files must deduplicate');
    assert.equal(new Set(res.records.map((r) => r.output.toLowerCase())).size, 2);

    const recA = res.records.find((r) => r.sourceSha256 === sha256(bytesA));
    const recB = res.records.find((r) => r.sourceSha256 === sha256(bytesB));
    assert.ok(recA && recB);
    assert.ok(recA.sources.includes('movie/op.mpg'));
    assert.ok(recA.sources.includes('movie.int/op.mpg'));
    assert.ok(recB.sources.includes('movie.int/動画.mpg'));
    assert.ok(recB.sources.includes('update00.int/op.mpg'));
  },
);
