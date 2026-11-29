// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  describeEmoteDriver,
  diagnoseMountedEmoteDriver,
  extractEmotePSBKey,
} from '../src/emote/driver-identity.mjs';
import { decryptPSBBody } from '../src/formats/psb.mjs';
test('unverified E-mote driver metadata warns once and continues the same JS implementation', async () => {
  const bytes = new Uint8Array([22, 45, 13]),
    warnings = [],
    warn = (message) => warnings.push(message);
  const identity = await describeEmoteDriver(bytes, { name: 'new/emotedriver.dll', warn });
  assert.equal(identity.implementation, 'emote-js');
  assert.equal(identity.build, 'unknown');
  assert.ok(warnings[0].includes(identity.sha256));
  assert.match(warnings[0], /emotedriver\.dll.*build=unknown.*continuing with emote-js/);
  await describeEmoteDriver(bytes, { name: 'new/emotedriver.dll', warn });
  assert.equal(warnings.length, 1);
  const known = new Uint8Array([12, 33]),
    sha = createHash('sha256').update(known).digest('hex');
  await describeEmoteDriver(known, { verified: [sha], warn });
  assert.equal(warnings.length, 1);
});
test('optional driver inspection reads a mounted identity but never requires a DLL or loads an image', async () => {
  const reads = [],
    game = {
      names: () => ['other.dll', 'path/emotedriver.dll'],
      read: async (name) => {
        reads.push(name);
        return new Uint8Array([32, 24]);
      },
    };
  await diagnoseMountedEmoteDriver(game, { warn: () => {} });
  assert.deepEqual(reads, ['path/emotedriver.dll']);
  await diagnoseMountedEmoteDriver({
    names: () => [],
    read: () => assert.fail('No driver should be required'),
  });
});

test('extractEmotePSBKey reads the decimal xorshift128 seed from a synthetic PE and decryptPSBBody reverses it', () => {
  const pe = new Uint8Array(0x400),
    view = new DataView(pe.buffer);
  view.setUint16(0, 0x5a4d, true);
  view.setUint32(60, 0x80, true);
  view.setUint32(0x80, 0x4550, true);
  view.setUint16(0x80 + 6, 2, true); // 2 sections (.text, .rdata)
  view.setUint16(0x80 + 20, 0xe0, true); // PE32 optional header size
  view.setUint16(0x80 + 24, 0x10b, true); // PE32 magic
  view.setUint32(0x80 + 24 + 28, 0x10000000, true); // imageBase
  const sec0 = 0x80 + 24 + 0xe0;
  view.setUint32(sec0 + 8, 0x100, true);
  view.setUint32(sec0 + 12, 0x1000, true);
  view.setUint32(sec0 + 16, 0x100, true);
  view.setUint32(sec0 + 20, 0x200, true);
  const sec1 = sec0 + 40;
  view.setUint32(sec1 + 8, 0x100, true);
  view.setUint32(sec1 + 12, 0x2000, true);
  view.setUint32(sec1 + 16, 0x100, true);
  view.setUint32(sec1 + 20, 0x300, true);
  const seed = '246813579';
  pe.set(new TextEncoder().encode(seed + '\0'), 0x320);
  pe[0x210] = 0x68; // push imm32
  view.setUint32(0x211, 0x10002020, true); // VA of seed string in .rdata
  view.setUint32(0x220, 123456789, true);
  view.setUint32(0x228, 362436069, true);
  view.setUint32(0x230, 521288629, true);

  const extracted = extractEmotePSBKey(pe);
  assert.equal(extracted, 246813579);
  assert.equal(extractEmotePSBKey(new Uint8Array(64)), null);

  // Build a synthetic PSB v2 buffer whose [start..end) begins with a plain array tag (13).
  const plain = new Uint8Array(64),
    pview = new DataView(plain.buffer);
  pview.setUint32(0, 0x50534200, false); // "PSB\0"
  pview.setUint16(4, 2, true); // version 2
  pview.setUint16(6, 0, true); // flags 0
  pview.setUint32(12, 40, true); // start
  pview.setUint32(24, 56, true); // end
  plain[40] = 13; // valid unencrypted array tag
  for (let i = 41; i < 56; i++) plain[i] = i & 0xff;
  // Plain PSB is returned untouched.
  assert.deepEqual(decryptPSBBody(plain, extracted), plain);

  // Encrypt [40..56) with the same xorshift128 stream and verify decryptPSBBody recovers plain.
  const encrypted = plain.slice();
  let x = 123456789,
    y = 362436069,
    z = 521288629,
    w = extracted >>> 0,
    current = 0;
  for (let i = 40; i < 56; i++) {
    if (current === 0) {
      const t = (x ^ (x << 11)) >>> 0;
      x = y;
      y = z;
      z = w;
      w = (w ^ (w >>> 19) ^ t ^ (t >>> 8)) >>> 0;
      current = w;
    }
    encrypted[i] ^= current & 0xff;
    current >>>= 8;
  }
  assert.notEqual(encrypted[40], 13);
  assert.deepEqual(decryptPSBBody(encrypted, extracted), plain);
});
