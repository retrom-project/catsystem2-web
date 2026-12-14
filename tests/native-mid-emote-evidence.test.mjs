// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  extractRuntimeNativeAnchors,
  nativeFESCommonHeadsForExecutable,
  nativeM2LevelMessageForExecutable,
  readEngineVersion,
} from '../src/native/profile.mjs';
import { lookupFESCommonHead } from '../src/native/abi/fes-common-heads.mjs';
import { deriveRuntimeNativeABI, nativeABI } from '../src/native/abi/index.mjs';
import { inspectNativeTables } from '../scripts/extract-native-abi.mjs';
import { readPE } from '../scripts/native-audit.mjs';
import { MID_EMOTE_CODE } from '../src/native/abi/mid-emote-code.mjs';

const root = process.env.CATSYSTEM2_MID_EMOTE_FIXTURES;
const expandedSoundFixture = process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE;
const profiles = {
  58: 'grisaia3-jp-engine-2.6.1.58',
  63: 'rebellions-jp-engine-2.6.1.63',
  67: 'bokutomo-engine-2.6.1.67',
  68: 'harukaze-engine-2.6.1.68',
};
async function original(version) {
  const data = await readFile(join(root, `2.6.1.${version}.exe`));
  assert.equal(
    createHash('sha256').update(data).digest('hex'),
    nativeABI(profiles[version]).executableSha256 ??
      'c8d4d7091347fc35b22b2dc0cb02793671cd726781d8462134ea602b191c729a',
  );
  return data;
}
const proof = (data) => extractRuntimeNativeAnchors(data).midEmote;
const modelSlots = [
  910, 911, 912, 913, 914, 915, 916, 918, 919, 920, 929, 930, 931, 962, 917, 926, 927, 928, 924,
];
const globalSlots = [922, 923, 932, 933];

test(
  'M2 level packets need both current receivers, sound ownership and the level-window contract',
  { skip: !root },
  async () => {
    const data = await original(68),
      profile = profiles[68],
      executable = (bytes) => ({ bytes, sha256: '01'.repeat(32) });
    assert.equal(nativeM2LevelMessageForExecutable(profile, executable(data)), 209);
    assert.equal(
      nativeM2LevelMessageForExecutable(profile, {
        bytes: data,
        sha256: nativeABI(profile).executableSha256,
      }),
      209,
    );
    for (const [va, before, after] of [
      [0x4b367e + 2, 0, 1],
      [0x4b27d4 + 2, 0x68, 0x6c],
      [0x49a314 + 2, 0x80, 0x84],
      [0x4998ba + 2, 0x50, 0x4f],
      [0x4f66d2 + 2, 0x98, 0x94],
      [0x7114df, 0x41, 0x40],
    ]) {
      const copy = field(data, va, before, after),
        evidence = proof(copy);
      assert.equal(evidence.driver, true);
      assert.equal(evidence.soundLevels, false);
      assert.equal(evidence.mainSlots.includes(924), false);
      assert.equal(evidence.mainSlots.includes(928), true);
      assert.equal(nativeM2LevelMessageForExecutable(profile, executable(copy)), null);
    }
    for (const symbol of ['timeGetTime', 'EnterCriticalSection', 'LeaveCriticalSection']) {
      const copy = Buffer.from(data),
        at = copy.indexOf(Buffer.from(symbol + '\0'));
      assert.notEqual(at, -1);
      copy[at] = 88;
      assert.equal(proof(copy).soundLevels, false);
      assert.equal(nativeM2LevelMessageForExecutable(profile, executable(copy)), null);
    }
  },
);

test(
  'global reuse needs the owner, XML fields and actual clipboard report contracts',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const [va, before, after, affected] of [
      [0x453cf9 + 2, 0x28, 0x2c, [922]],
      [0x45404b + 2, 0x28, 0x2c, [923]],
      [0x710c94, 0x6d, 0x78, [922, 923]],
      [0x45376e + 3, 100, 99, [922, 923, 932]],
      [0x449dd4 + 2, 0xf8, 0xfc, [932]],
      [0x443170 + 2, 0x84, 0x80, [933]],
      [0x546a9b + 1, 1, 13, [933]],
      [0x4f8293, 0x7e, 0x7c, [933]],
    ]) {
      const evidence = proof(field(data, va, before, after));
      assert.equal(evidence.driver, true, `global field ${va.toString(16)}`);
      for (const id of globalSlots)
        assert.equal(
          evidence.mainSlots.includes(id),
          !affected.includes(id),
          `global field ${va.toString(16)} slot ${id}`,
        );
      for (const id of modelSlots) assert.equal(evidence.mainSlots.includes(id), true);
    }
    for (const symbol of ['OpenClipboard', 'SetClipboardData', 'MultiByteToWideChar']) {
      const copy = Buffer.from(data),
        at = copy.indexOf(Buffer.from(symbol + '\0'));
      assert.notEqual(at, -1);
      copy[at] = 88;
      const evidence = proof(copy);
      assert.equal(evidence.mainSlots.includes(933), false);
      for (const id of globalSlots.filter((id) => id !== 933))
        assert.equal(evidence.mainSlots.includes(id), true);
    }
    for (const id of globalSlots) {
      const copy = Buffer.from(data);
      copy[slot(copy, id)] ^= 1;
      const evidence = proof(copy);
      assert.equal(evidence.driver, true);
      assert.equal(evidence.mainSlots.includes(id), false);
      for (const other of globalSlots.filter((other) => other !== id))
        assert.equal(evidence.mainSlots.includes(other), true);
    }
  },
);

test(
  'dead code cannot replace the receiver’s actual extended-dispatch branch',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      receiver = pe.offset(0x4f6750),
      dispatch = pe.offset(0x4f6b3f),
      block = data.subarray(dispatch, dispatch + 22);
    const broken = field(data, 0x4f6b47, 22, 0);
    for (const delta of [2800, 3000, 3200, 3400, 3600, 3800]) {
      const copy = Buffer.from(broken);
      block.copy(copy, receiver + delta);
      const evidence = proof(copy);
      assert.equal(evidence.driver, true);
      assert.equal(evidence.soundLevels, true);
      assert.equal(evidence.voiceSelector, false);
      for (const id of modelSlots)
        assert.equal(evidence.mainSlots.includes(id), false, `decoy ${delta} slot ${id}`);
      for (const id of globalSlots) assert.equal(evidence.mainSlots.includes(id), true);
    }
  },
);

test(
  'every newly reached owned-string leaf is proved before granting its dependent ability',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const [va, before] of [
      [0x430250, 0x55],
      [0x4300e0, 0x56],
      [0x42fed0, 0x53],
    ]) {
      const evidence = proof(field(data, va, before, 0xc3));
      assert.equal(evidence.driver, true);
      assert.equal(evidence.soundLevels, false);
      for (const id of [
        911,
        912,
        913,
        914,
        915,
        916,
        917,
        920,
        924,
        926,
        927,
        928,
        929,
        ...globalSlots,
      ])
        assert.equal(evidence.mainSlots.includes(id), false, `leaf ${va.toString(16)} slot ${id}`);
      for (const id of [910, 918, 919, 930, 931, 962])
        assert.equal(
          evidence.mainSlots.includes(id),
          true,
          `independent leaf ${va.toString(16)} slot ${id}`,
        );
    }
  },
);

test('model ability proof does not select a version-resource label', { skip: !root }, async () => {
  const data = await original(68),
    copy = Buffer.from(data),
    signature = Buffer.from('bd04effe', 'hex');
  let count = 0;
  for (let at = copy.indexOf(signature); at >= 0; at = copy.indexOf(signature, at + 4)) {
    for (const delta of [8, 16]) {
      copy.writeUInt32LE((2 << 16) | 6, at + delta);
      copy.writeUInt32LE((9 << 16) | 117, at + delta + 4);
    }
    count++;
  }
  assert.ok(count > 0);
  assert.equal(readEngineVersion(copy), '2.6.9.117');
  assert.deepEqual(proof(copy), proof(data));
  const abi = deriveRuntimeNativeABI({
    engineVersion: readEngineVersion(copy),
    executableSha256: createHash('sha256').update(copy).digest('hex'),
    anchors: extractRuntimeNativeAnchors(copy),
  });
  assert.equal(abi.plugins.emoteDriver, 'native');
  for (const id of modelSlots) assert.equal(abi.tables.main.entries[id].status, 'declared');
});
function change(data, before, after) {
  const copy = Buffer.from(data),
    needle = Buffer.from(before, 'hex'),
    at = copy.indexOf(needle);
  assert.notEqual(at, -1, 'mutation must address a real native contract');
  Buffer.from(after, 'hex').copy(copy, at);
  return copy;
}
function slot(data, id) {
  const pe = readPE(data),
    main = inspectNativeTables(data).tables.find((table) => table.name === 'main');
  return pe.offset(Number(main.entries[id].handlerVA));
}

function field(data, va, before, after) {
  const copy = Buffer.from(data),
    at = readPE(data).offset(va);
  assert.equal(copy[at], before, 'the negative must address the reviewed native field');
  copy[at] = after;
  return copy;
}

test(
  'model subcontracts require their real switch target, controller fields, data and returns',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data);
    for (const [va, before, after, affected] of [
      [0x459341 + 2, 8, 4, [910]],
      [0x4426cb + 4, 0x28, 0x2c, [911, 912, 913]],
      [0x442a2e + 4, 0x2c, 0x28, [914, 915, 916]],
      [0x449656 + 2, 0x28, 0x2c, [918]],
      [0x4f7493 + 2, 0xc8, 0xc4, [919]],
      [0x463dcb + 2, 0xd0, 0xcc, [920]],
      [0x449d69 + 2, 0x28, 0x2c, [929]],
      [0x449daf + 2, 0x24, 0x28, [930]],
      [0x449456 + 2, 0x94, 0x98, [931]],
      [0x7111e8 + 2, 0x80, 0, [962, 917]],
      [0x4518ff + 2, 0x14, 0x10, [917]],
      [0x4519c9 + 2, 0x5c, 0x58, [926]],
      [0x449c45 + 2, 0x40, 0x44, [927]],
      [0x449cc5 + 2, 0x44, 0x40, [928]],
      [0x4f6f84 + 1, 0xcf, 0xce, [924]],
      [0x710c30, 0x2c, 0x3b, [917, 926]],
      [0x710c1c, 0x24, 0x40, [917, 926]],
      [0x4f717f, 0x33, 0x31, []],
    ]) {
      const evidence = proof(field(data, va, before, after));
      assert.equal(evidence.driver, true);
      for (const id of modelSlots)
        assert.equal(
          evidence.mainSlots.includes(id),
          affected.length ? !affected.includes(id) : false,
          `field ${va.toString(16)} slot ${id}`,
        );
    }
    const wrongTarget = Buffer.from(data);
    wrongTarget.writeUInt32LE(0x4f6d19, pe.offset(0x4f7234) + (492 - 487) * 4);
    const evidence = proof(wrongTarget);
    for (const id of [911, 912, 913]) assert.equal(evidence.mainSlots.includes(id), false);
    assert.equal(evidence.mainSlots.includes(914), true);
    for (const id of modelSlots) {
      const brokenWrapper = Buffer.from(data),
        at = slot(data, id);
      brokenWrapper[at] ^= 1;
      const got = proof(brokenWrapper);
      assert.equal(got.driver, true);
      assert.equal(got.mainSlots.includes(id), false);
      for (const other of modelSlots.filter((other) => other !== id))
        assert.equal(got.mainSlots.includes(other), true);
    }
  },
);

test(
  'key mute reuse needs the exact key record, recursive lookup, normalization and result contract',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      wrongLookup = Buffer.from(data),
      wrongByteCompare = Buffer.from(data),
      wrongFoundReturn = Buffer.from(data);
    wrongLookup.writeInt32LE(0x599790 - (0x596aa0 + 5), pe.offset(0x596aa0) + 1);
    wrongByteCompare.writeInt32LE(0x547300 - (0x43e3f4 + 5), pe.offset(0x43e3f4) + 1);
    assert.equal(
      data.subarray(pe.offset(0x599a2e), pe.offset(0x599a2e) + 2).toString('hex'),
      '8bc6',
    );
    wrongFoundReturn.set([0x33, 0xc0], pe.offset(0x599a2e));
    for (const copy of [
      field(data, 0x4f7c0b, 1, 2),
      field(data, 0x596ab0, 0xa8, 0xa4),
      field(data, 0x596aab, 100, 99),
      field(data, 0x596ab8, 0xff, 0),
      field(data, 0x599a22, 0x10, 0x34),
      field(data, 0x599a8a, 0xb8, 0xb4),
      field(data, 0x54724b, 0xef, 0xfc),
      field(data, 0x603de5, 0xbf, 0xc0),
      field(data, 0x4300a8, 0x10, 0x14),
      wrongLookup,
      wrongByteCompare,
      wrongFoundReturn,
    ]) {
      const anchors = extractRuntimeNativeAnchors(copy);
      assert.equal(anchors.midEmote.soundKeyQueries.includes(960), false);
      assert.equal(anchors.midEmote.driver, true);
      const abi = deriveRuntimeNativeABI({
        engineVersion: '2.6.1.68',
        executableSha256: createHash('sha256').update(copy).digest('hex'),
        anchors,
      });
      assert.equal(abi.tables.main.entries[960].status, 'unknown');
      assert.equal(abi.tables.main.entries[961].name, 'emote.message547');
    }
  },
);

test(
  'volume and master-volume key getters qualify separately and cannot exchange fields or defaults',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const [id, va, fieldVA, expected, other] of [
      [955, 0x596670, 0x5966f0, 0x98, 0x80],
      [958, 0x5968b0, 0x596930, 0x80, 0x98],
    ]) {
      const swappedGetter = Buffer.from(data),
        wrapper = slot(data, id);
      const callVA = id === 955 ? 0x4f7cff : 0x4f7bbf;
      swappedGetter.writeInt32LE((id === 955 ? 0x5968b0 : 0x596670) - (callVA + 5), wrapper + 0x20);
      for (const copy of [
        field(data, fieldVA, expected, other),
        field(data, va + 0x76, 100, 99),
        swappedGetter,
      ]) {
        const anchors = extractRuntimeNativeAnchors(copy),
          keys = anchors.midEmote.soundKeyQueries;
        assert.equal(keys.includes(id), false);
        assert.deepEqual(
          keys,
          [955, 958, 960].filter((slot) => slot !== id),
        );
        const abi = deriveRuntimeNativeABI({
          engineVersion: '2.6.1.68',
          executableSha256: createHash('sha256').update(copy).digest('hex'),
          anchors,
        });
        assert.equal(abi.tables.main.entries[id].status, 'unknown');
      }
    }
  },
);

test(
  'cold-load selector reuse requires its packet, dispatch table, controller and selector owner contracts',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      wrongDispatch = Buffer.from(data);
    wrongDispatch.writeUInt32LE(0x4f70f0, pe.offset(0x4f7234) + (509 - 487) * 4);
    for (const copy of [
      field(data, 0x4f8beb, 0xfd, 0xfc),
      field(data, 0x44fecf + 2, 8, 4),
      field(data, 0x44a235, 0xec, 0xe8),
      field(data, 0x44a242, 0x20, 0x24),
      wrongDispatch,
    ]) {
      const anchors = extractRuntimeNativeAnchors(copy);
      assert.equal(anchors.midEmote.driver, true, 'the independent core M2 group remains proved');
      assert.equal(anchors.midEmote.voiceSelector, false);
      const derived = deriveRuntimeNativeABI({
        engineVersion: '2.6.1.68',
        executableSha256: createHash('sha256').update(copy).digest('hex'),
        anchors,
      });
      assert.equal(derived.tables.main.entries[961].status, 'unknown');
      assert.equal(derived.tables.main.entries[909].name, 'emote.message528');
    }
  },
);

test(
  'last-path query requires the append count layout, getter subtraction and null sentinel',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const copy of [
      field(data, 0x5a8962, 4, 8),
      field(data, 0x5a896d, 4, 8),
      field(data, 0x5a896e, 0x48, 0x90),
      field(data, 0x5a8897, 4, 8),
      field(data, 0x50c8fd, 0xff, 0),
    ]) {
      const anchors = extractRuntimeNativeAnchors(copy);
      assert.equal(anchors.midEmote.pathIndex, false);
      assert.equal(anchors.midEmote.driver, true);
      assert.equal(anchors.midEmote.history, true);
      const derived = deriveRuntimeNativeABI({
        engineVersion: '2.6.1.68',
        executableSha256: createHash('sha256').update(copy).digest('hex'),
        anchors,
      });
      assert.equal(derived.tables.main.entries[971].status, 'unknown');
      assert.equal(derived.tables.main.entries[969].name, 'scene.messageCount');
    }
  },
);

test(
  'busy and model lookup receivers must keep their actual member and traversal contracts',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const copy of [field(data, 0x44fee9, 0x20, 0x24), field(data, 0x451f77, 0x14, 0x18)]) {
      const anchors = extractRuntimeNativeAnchors(copy);
      assert.equal(anchors.midEmote.driver, false);
      const derived = deriveRuntimeNativeABI({
        engineVersion: '2.6.1.68',
        executableSha256: createHash('sha256').update(copy).digest('hex'),
        anchors,
      });
      assert.equal(derived.plugins.emoteDriver, null);
      assert.equal(derived.tables.main.entries[909].status, 'constant-zero');
    }
  },
);

test(
  'history promotion requires the real record layout and complete 28-byte append, not an entry prefix or another stack-balanced queue',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      wrongQueue = Buffer.from(data),
      missingAppend = Buffer.from(data);
    wrongQueue.writeInt32LE(0x5de410 - (0x5aa492 + 5), pe.offset(0x5aa492) + 1);
    assert.equal(data[pe.offset(0x5aa492)], 0xe8);
    missingAppend.fill(0x90, pe.offset(0x5aa492), pe.offset(0x5aa492) + 5);
    for (const copy of [
      field(data, 0x5aa48c, 0x50, 0x4c),
      wrongQueue,
      missingAppend,
      field(data, 0x5acd11, 0x10, 0x14),
    ]) {
      const anchors = extractRuntimeNativeAnchors(copy);
      assert.equal(anchors.midEmote.history, false);
      const derived = deriveRuntimeNativeABI({
        engineVersion: '2.6.1.68',
        executableSha256: createHash('sha256').update(copy).digest('hex'),
        anchors,
      });
      assert.equal(derived.tables.main.entries[966].status, 'unknown');
      assert.equal(anchors.midEmote.driver, true, 'independent M2 proof remains intact');
    }
  },
);

test(
  'the active queue pop validates both successful return paths as well as the empty path',
  { skip: !root },
  async () => {
    const copy = field(await original(68), 0x5c2355, 1, 0),
      anchors = extractRuntimeNativeAnchors(copy);
    assert.equal(anchors.midEmote.activeFes, false);
    assert.equal(anchors.midEmote.driver, true);
    const registration = nativeFESCommonHeadsForExecutable(profiles[68], {
      name: 'unknown.exe',
      bytes: copy,
    });
    assert.equal(
      lookupFESCommonHead(registration, Buffer.from('lockactive')).entry.dispatchBinding,
      null,
    );
  },
);

test(
  'original mid-era native group is reusable without either registry, while the three marker-bearing stub builds remain protected',
  { skip: !root },
  async () => {
    for (const version of [58, 63, 67]) {
      const data = await original(version),
        anchors = extractRuntimeNativeAnchors(data);
      assert.equal(anchors.features.m2Plane, true);
      assert.equal(anchors.midEmote.driver, false);
      assert.deepEqual(anchors.midEmote.mainSlots, []);
    }
    const data = await original(68),
      anchors = extractRuntimeNativeAnchors(data);
    assert.deepEqual(anchors.midEmote, {
      driver: true,
      soundLevels: true,
      mainSlots: [...Array.from({ length: 28 }, (_, i) => 906 + i), 962],
      voiceSelector: true,
      pathIndex: true,
      soundQueries: true,
      extraCommonHeads: [
        'getsndconfex',
        'm2_getconf',
        'm2_resetview',
        'm2_setconf',
        'm2_waiteff',
        'psversion',
        'setsndconfex',
        'sysvoiceex',
      ],
      soundKeyQueries: [955, 958, 960],
      history: true,
      activeFes: true,
    });
    const derived = deriveRuntimeNativeABI({
      engineVersion: '2.6.1.68',
      executableSha256: 'fe'.repeat(32),
      anchors,
    });
    assert.equal(derived.plugins.emoteDriver, 'native');
    assert.notEqual(derived.profile, profiles[68]);
    for (const id of [
      906, 907, 908, 909, 921, 925, 938, 939, 942, 943, 944, 946, 949, 953, 954, 955, 958, 960, 961,
      966, 967, 969, 971,
    ]) {
      const expected = nativeABI(profiles[68]).tables.main.entries[id],
        got = derived.tables.main.entries[id];
      assert.equal(got.name, expected.name);
      assert.equal(got.canonicalID, expected.canonicalID);
      assert.deepEqual(got.signature, expected.signature);
    }
  },
);

test(
  'native receiver, creation, import, ownership and wrapper conflicts cannot open the M2 capability',
  { skip: !root },
  async () => {
    const data = await original(68);
    for (const [name, before, after] of [
      [
        'support result',
        '8b442410c70001000000b801000000c21000',
        '8b442410c70000000000b801000000c21000',
      ],
      ['busy packet', '6a006a0068ea010000ff30ff7104ff5210', '6a006a0068eb010000ff30ff7104ff5210'],
      [
        'object layout',
        'c787840300000000003fc78788030000ffffffff',
        'c787880300000000003fc78788030000ffffffff',
      ],
      ['factory kind', '6a366a0150508bcfff5210', '6a356a0150508bcfff5210'],
      [
        'owned model release',
        '558bec8b5508538d5914568b338bce8b460480780d00',
        '558bec8b5508538d5918568b338bce8b460480780d00',
      ],
    ]) {
      const got = proof(change(data, before, after));
      assert.equal(got.driver, false, name);
      assert.deepEqual(got.mainSlots, [], name);
    }
    const missingImport = Buffer.from(data),
      importAt = missingImport.indexOf(Buffer.from('?EmoteCreate@@'));
    assert.notEqual(importAt, -1);
    missingImport[importAt + 1] = 88;
    assert.equal(proof(missingImport).driver, false);
    const activeConflict = proof(
      change(data, 'c745ec0b000000c745f000000000', 'c745ec0e000000c745f000000000'),
    );
    assert.equal(activeConflict.activeFes, false);
    assert.equal(
      activeConflict.driver,
      true,
      'independent common-head conflict does not erase M2 proof',
    );
    const receiverConflict = change(data, '89839c030000e931f9ffff', '8983a0030000e931f9ffff');
    assert.equal(
      proof(receiverConflict).activeFes,
      false,
      'the record receiver must agree with the producer',
    );
    const fpoReceiverConflict = change(await original(67), '898e9c030000', '898ea0030000');
    assert.equal(proof(await original(67)).activeFes, true);
    assert.equal(proof(fpoReceiverConflict).activeFes, false);
    for (const source of [fpoReceiverConflict, receiverConflict]) {
      const registration = nativeFESCommonHeadsForExecutable(profiles[68], {
        name: 'same-version-unregistered.exe',
        bytes: source,
      });
      assert.equal(
        lookupFESCommonHead(registration, Buffer.from('lockactive')).entry.dispatchBinding,
        null,
      );
    }
    const registration = nativeFESCommonHeadsForExecutable(profiles[68], {
      name: 'unregistered.exe',
      bytes: data,
      sha256: 'f'.repeat(64),
    });
    assert.equal(
      lookupFESCommonHead(registration, Buffer.from('lockactive')).entry.dispatchBinding,
      'active-lock-int32',
    );
  },
);

test(
  'same wrapper shape with a different sound lookup or scene receiver does not reuse the alias',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      source = slot(data, 943),
      target = slot(data, 949),
      sound = Buffer.from(data);
    // Both wrappers have the same formatter, packet shape and getter return. Only
    // the getter's full lookup/field contract distinguishes filename from type.
    const sourceVA = pe.sections.find(
      (s) => source >= s.rawOffset && source < s.rawOffset + s.rawSize,
    );
    const getter = sourceVA.va + source - sourceVA.rawOffset + 35 + data.readInt32LE(source + 31);
    const targetVA = pe.sections.find(
      (s) => target >= s.rawOffset && target < s.rawOffset + s.rawSize,
    );
    sound.writeInt32LE(getter - (targetVA.va + target - targetVA.rawOffset + 35), target + 31);
    assert.equal(proof(sound).soundQueries, false);
    assert.equal(proof(sound).driver, true);
    const scene = Buffer.from(data),
      at = slot(data, 969);
    scene[at + 36] ^= 16;
    assert.equal(proof(scene).history, false);
    assert.equal(proof(scene).driver, true);
  },
);

test(
  'native capability proof survives an image relocation rather than selecting the original fingerprint or addresses',
  { skip: !root },
  async () => {
    const data = await original(68),
      pe = readPE(data),
      copy = Buffer.from(data),
      optional = data.readUInt32LE(60) + 24,
      delta = 0x100000;
    const valid = (value) =>
      pe.sections.some(
        (section) => value >= section.va && value < section.va + section.virtualSize,
      );
    const words = new Set(),
      literalWords = new Set(
        Object.entries(MID_EMOTE_CODE)
          .filter(([name, hex]) => name.includes('Literal') && /^[0-9a-f]{8}$/.test(hex))
          .map(([, hex]) => Buffer.from(hex, 'hex'))
          .filter(
            (bytes) =>
              bytes[3] === 0 &&
              [...bytes.subarray(0, 3)].every((byte) => byte >= 32 && byte <= 126),
          )
          .map((bytes) => bytes.readUInt32LE(0)),
      );
    // This immutable PE has stripped relocation records. Rebase actual absolute
    // instruction operands and pointer tables offline; relative branches stay put.
    const assembly = execFileSync(
      'objdump',
      ['-d', '-w', '-M', 'intel', join(root, '2.6.1.68.exe')],
      { encoding: 'utf8', maxBuffer: 80_000_000 },
    );
    for (const line of assembly.split('\n')) {
      const parts = line.split('\t');
      if (parts.length < 3 || !/^\s*[0-9a-f]+:$/.test(parts[0])) continue;
      const address = parseInt(parts[0], 16),
        body = Buffer.from(
          parts[1]
            .trim()
            .split(/ +/)
            .map((v) => parseInt(v, 16)),
        );
      if (
        body[0] === 232 ||
        body[0] === 233 ||
        (body[0] === 15 && body[1] >= 128 && body[1] <= 143)
      )
        continue;
      for (const literal of parts[2].matchAll(/0x[0-9a-f]+/g)) {
        const value = Number(literal[0]);
        if (!valid(value)) continue;
        for (let i = 0; i + 4 <= body.length; i++) {
          if (body.readUInt32LE(i) !== value) continue;
          words.add(pe.offset(address) + i);
          if (parts[2].startsWith('jmp')) {
            let table = pe.offset(value);
            while (table + 4 <= data.length && pe.executable(data.readUInt32LE(table))) {
              words.add(table);
              table += 4;
            }
          }
        }
      }
    }
    for (const section of pe.sections.filter(
      (section) => !section.executable && ['.data', '.rdata'].includes(section.name),
    )) {
      for (let at = section.rawOffset; at + 4 <= section.rawOffset + section.rawSize; at += 4)
        if (valid(data.readUInt32LE(at))) {
          const ascii = (byte) => byte >= 32 && byte <= 126;
          if (
            literalWords.has(data.readUInt32LE(at)) ||
            (data[at + 3] === 0 &&
              ascii(data[at - 1]) &&
              [...data.subarray(at, at + 3)].every(ascii))
          )
            continue;
          words.add(at);
        }
    }
    assert.ok(words.size > 1000);
    for (const at of words) copy.writeUInt32LE(data.readUInt32LE(at) + delta, at);
    copy.writeUInt32LE(pe.imageBase + delta, optional + 28);
    assert.deepEqual(proof(copy), proof(data));
  },
);

test(
  'expanded sound records prove modern query slots without inheriting mid-era aliases',
  { skip: !expandedSoundFixture },
  async () => {
    const data = await readFile(expandedSoundFixture),
      expected = Array.from({ length: 26 }, (_, i) => 938 + i);
    const anchors = extractRuntimeNativeAnchors(data);
    assert.deepEqual(anchors.midEmote.soundQuerySlots, expected);
    assert.equal(anchors.midEmote.soundQueries, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: readEngineVersion(data),
      executableSha256: 'fe'.repeat(32),
      anchors,
    });
    const canonical = nativeABI('nekopara-vol3-engine-2.6.1.76');
    for (const id of expected) {
      assert.equal(
        abi.tables.main.entries[id].name,
        canonical.tables.main.entries[id].name,
        `slot ${id}`,
      );
      assert.equal(abi.tables.main.entries[id].canonicalID ?? id, id, `canonical ${id}`);
      assert.deepEqual(
        abi.tables.main.entries[id].signature,
        canonical.tables.main.entries[id].signature,
      );
    }
    // Each mutation breaks a separate owner/lookup/member relationship while
    // leaving the PE, version and ordinary main wrapper tables intact.
    for (const [va, before, after] of [
      [0x69ca32, 0x4c, 0x50],
      [0x69e8c0 + 128, 0xa0, 0xa4],
      [0x6a2a90 + 76, 0x74, 0x78],
    ])
      assert.deepEqual(proof(field(data, va, before, after)).soundQuerySlots ?? [], []);
    const lookup = readPE(data),
      codeRaw = (va) => {
        const section = lookup.sections.find((s) => va >= s.va && va < s.va + s.rawSize);
        return section.rawOffset + va - section.va;
      };
    const wrongLookup = Buffer.from(data),
      call = codeRaw(0x69ee70);
    assert.equal(wrongLookup[call], 0xe8);
    wrongLookup.writeInt32LE(0x6a2a90 - 0x69ee75, call + 1);
    assert.deepEqual(proof(wrongLookup).soundQuerySlots ?? [], []);
    const wrongStride = Buffer.from(data),
      start = codeRaw(0x6a2b60),
      stride = wrongStride.indexOf(Buffer.from('81c7c4000000', 'hex'), start);
    assert.ok(stride >= start && stride < start + 187);
    wrongStride[stride + 2] = 0xc0;
    assert.deepEqual(proof(wrongStride).soundQuerySlots ?? [], []);
  },
);

test(
  'header CGL layout proof requires both loader branches, live group stride and owned wrappers/imports',
  { skip: !process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE },
  async () => {
    const data = await readFile(process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE);
    assert.equal(proof(data).headerCGLists, true);
    for (const [va, before, after] of [
      [0x609697, 0x0f, 0x90],
      [0x6ff36e, 4, 3],
      [0x6ff373, 0x43, 0x42],
      [0x6ff37b, 4, 8],
      [0x6ff387, 4, 8],
      [0x6ff39c, 1, 2],
      [0x6ff3c9, 0x40, 0x20],
      [0x6ff7c6, 0x0c, 0x10],
    ]) {
      const broken = proof(field(data, va, before, after));
      assert.equal(broken.headerCGLists ?? false, false, va.toString(16));
      assert.equal(broken.soundQuerySlots.length, 26, 'independent sound proof remains intact');
    }
    const pe = readPE(data),
      wrongLoader = Buffer.from(data),
      wrongImport = Buffer.from(data);
    assert.equal(data[pe.offset(0x609714)], 0xe8);
    wrongLoader.writeInt32LE(0x6ff730 - 0x609719, pe.offset(0x609714) + 1);
    assert.equal(proof(wrongLoader).headerCGLists ?? false, false);
    assert.equal(wrongImport.readUInt32LE(pe.offset(0x64ca64)), 0x8052b0);
    wrongImport.writeUInt32LE(0x8052b8, pe.offset(0x64ca64));
    assert.equal(proof(wrongImport).headerCGLists ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: 'c9'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    assert.deepEqual(abi.gallery.listVariantWidth, [64, 256]);
  },
);

test(
  'modern scene history proof owns size/header units, both record branches and numbered-string stride',
  { skip: !process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE },
  async () => {
    const data = await readFile(process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE);
    assert.equal(proof(data).modernHistoryRecords, true);
    for (const [va, before, after] of [
      [0x6b27ec, 0x30, 0x28],
      [0x6b286a, 0, 1],
      [0x6b291e, 0, 1],
      [0x6b2a09, 0x85, 0x84],
      [0x6b2a14, 4, 8],
      [0x6b2a17, 4, 8],
      [0x6b2a98, 0xce, 0xcf],
      [0x6b6d6a, 0x48, 0x40],
    ]) {
      const broken = proof(field(data, va, before, after));
      assert.equal(broken.modernHistoryRecords ?? false, false, va.toString(16));
      assert.equal(broken.headerCGLists, true, 'independent CGL proof remains intact');
      assert.equal(broken.soundQuerySlots.length, 26, 'independent sound proof remains intact');
    }
    for (const id of [234, 239, 249, 385, 386]) {
      const broken = Buffer.from(data);
      broken[slot(data, id)] ^= 1;
      assert.equal(proof(broken).modernHistoryRecords ?? false, false, 'wrapper ' + id);
    }
    const pe = readPE(data),
      wrongConsumer = Buffer.from(data);
    assert.equal(wrongConsumer[pe.offset(0x600b1c)], 0xe8);
    wrongConsumer.writeInt32LE(0x6b27d0 - 0x600b21, pe.offset(0x600b1c) + 1);
    assert.equal(proof(wrongConsumer).modernHistoryRecords ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: 'd9'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    assert.equal(abi.scene.legacyHistoryRecords, false);
  },
);

test(
  'configured SCRIPT replacement needs its live singleton, producer, ordered map and byte algorithm',
  {
    skip: !process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE,
  },
  async () => {
    const data = await readFile(process.env.CATSYSTEM2_EXPANDED_SOUND_FIXTURE);
    assert.equal(proof(data).scriptReplacements, true);
    for (const [va, before, after] of [
      [0x69b842, 0x58, 0x5c],
      [0x64ecb8, 0x66, 0x90],
      [0x562ca3, 0x95, 0x94],
      [0x6a5efc, 0x84, 0x85],
      [0x829ff8, 0x72, 0x73],
      [0x82a030, 0x53, 0x73],
      [0x82a010, 0x66, 0x46],
      [0x82a04c, 0x72, 0x52],
    ]) {
      const broken = proof(field(data, va, before, after));
      assert.equal(broken.scriptReplacements ?? false, false, va.toString(16));
      assert.equal(broken.headerCGLists, true);
      assert.equal(broken.modernHistoryRecords, true);
    }
    const pe = readPE(data),
      wrongOwner = Buffer.from(data),
      wrongLoader = Buffer.from(data),
      wrapper = slot(data, 1002),
      marker = Buffer.alloc(4);
    marker.writeUInt32LE(0xa71b20);
    const ownerAt = wrongOwner.indexOf(marker, wrapper);
    assert.ok(ownerAt >= wrapper && ownerAt < wrapper + 59);
    wrongOwner.writeUInt32LE(0xa6fb70, ownerAt);
    assert.equal(proof(wrongOwner).scriptReplacements ?? false, false);
    assert.equal(wrongLoader[pe.offset(0x69aaaa)], 0xe8);
    wrongLoader.writeInt32LE(0x6a4ff0 - 0x69aaaf, pe.offset(0x69aaaa) + 1);
    assert.equal(proof(wrongLoader).scriptReplacements ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: 'eb'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    assert.equal(abi.tables.main.entries[1002].name, 'script.replaceConfigured');
    assert.equal(abi.tables.main.entries[1002].signature.resultWritten, false);
    assert.equal(abi.tables.main.entries[1002].signature.argumentWords, 2);
    assert.equal(abi.tables.main.entries[999].status, 'unknown');
  },
);

test(
  'scene checkpoint slots require coherent selectors, producer/consumer headers and bank codecs',
  { skip: !expandedSoundFixture },
  async () => {
    const data = await readFile(expandedSoundFixture);
    assert.equal(proof(data).sceneCheckpoints, true);
    for (const id of [991, 992, 994]) {
      const broken = Buffer.from(data);
      broken[slot(data, id)] ^= 1;
      assert.equal(proof(broken).sceneCheckpoints ?? false, false, 'wrapper ' + id);
    }
    for (const [va, before, after] of [
      [0x577be8, 20, 24],
      [0x577bf5, 0xd0, 0xd1],
      [0x577d30, 20, 24],
      [0x577d6e, 8, 4],
      [0x6b7700, 8, 4],
      [0x577e85, 0x7c, 0x7e],
      [0x829e6c, 0x6c, 0x67],
      [0x829eb0, 0x47, 0x67],
      [0x8e29d8, 0x6c, 0x67],
    ]) {
      const broken = proof(field(data, va, before, after));
      assert.equal(broken.sceneCheckpoints ?? false, false, va.toString(16));
      assert.equal(broken.scriptReplacements, true, 'independent replacement proof stays intact');
    }
    const pe = readPE(data),
      wrongOwner = Buffer.from(data),
      wrongAppend = Buffer.from(data);
    assert.equal(wrongOwner.readUInt32LE(pe.offset(0x69c278)), 0xa71b24);
    wrongOwner.writeUInt32LE(0xa71b28, pe.offset(0x69c278));
    assert.equal(proof(wrongOwner).sceneCheckpoints ?? false, false);
    assert.equal(wrongAppend[pe.offset(0x5fcc73)], 0xe8);
    wrongAppend.writeInt32LE(0x577c60 - 0x5fcc78, pe.offset(0x5fcc73) + 1);
    assert.equal(proof(wrongAppend).sceneCheckpoints ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: readEngineVersion(data),
      executableSha256: 'ec'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    for (const [id, name, words, written] of [
      [991, 'scene.appendCheckpoint', 3, false],
      [992, 'scene.restoreCheckpoint', 4, true],
      [994, 'scene.pruneCheckpoints', 3, false],
    ]) {
      assert.equal(abi.tables.main.entries[id].name, name);
      assert.equal(abi.tables.main.entries[id].signature.argumentWords, words);
      assert.equal(abi.tables.main.entries[id].signature.resultWritten, written);
    }
    assert.equal(abi.tables.main.entries[993].name, 'scene.copyPath');
  },
);

test(
  'canonical display history and scene path slots prove their own modern extra layouts',
  { skip: !expandedSoundFixture },
  async () => {
    const data = await readFile(expandedSoundFixture);
    assert.equal(proof(data).canonicalHistory, true);
    assert.equal(proof(data).canonicalScenePaths, true);
    for (const id of [977, 978, 980]) {
      const broken = Buffer.from(data);
      broken[slot(data, id)] ^= 1;
      assert.equal(proof(broken).canonicalHistory ?? false, false, 'history wrapper ' + id);
      assert.equal(proof(broken).canonicalScenePaths, true);
    }
    for (const id of [979, 981, 982, 993]) {
      const broken = Buffer.from(data);
      broken[slot(data, id)] ^= 1;
      assert.equal(proof(broken).canonicalScenePaths ?? false, false, 'path wrapper ' + id);
      assert.equal(proof(broken).canonicalHistory, true);
    }
    for (const [va, before, after, capability] of [
      [0x6b4077, 28, 24, 'canonicalHistory'],
      [0x6fa5ff, 16, 12, 'canonicalHistory'],
      [0x6b3561, 56, 48, 'canonicalScenePaths'],
      [0x6b3219, 0, 1, 'canonicalScenePaths'],
      [0x6b30a8, 0x34, 0x30, 'canonicalScenePaths'],
      [0x6fa671, 8, 12, 'canonicalScenePaths'],
      [0x5fc58d, 255, 0, 'canonicalScenePaths'],
    ])
      assert.equal(proof(field(data, va, before, after))[capability] ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: readEngineVersion(data),
      executableSha256: 'ed'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    for (const [id, name] of [
      [977, 'displayLog.appendPath'],
      [978, 'scene.setPathExtra'],
      [979, 'scene.pathExtra'],
      [980, 'scene.messageCount'],
      [981, 'scene.copyExtra'],
      [982, 'scene.lastPathIndex'],
      [993, 'scene.copyPath'],
    ])
      assert.equal(abi.tables.main.entries[id].name, name);
    assert.equal(abi.scene.behavior.messageCountTypeSideEffects, true);
    assert.equal(abi.tables.main.entries[976].status, 'unknown');
    assert.equal(abi.tables.main.entries[990].status, 'unknown');
  },
);

test(
  'sound filename identities require both exact getters, recursive lookup and the same XML-owned records',
  { skip: !expandedSoundFixture },
  async () => {
    const data = await readFile(expandedSoundFixture);
    assert.equal(proof(data).soundFilenameIdentities, true);
    for (const id of [1000, 1001]) {
      const broken = Buffer.from(data);
      broken[slot(data, id)] ^= 1;
      assert.equal(proof(broken).soundFilenameIdentities ?? false, false, 'wrapper ' + id);
    }
    for (const [va, before, after] of [
      [0x69fdcf, 0x9c, 0x98], // sameid consumer
      [0x69fe90, 0x30, 0x34], // id consumer
      [0x69fdca, 0xf6, 0xff], // sameid miss must produce zero
      [0x69fe8b, 0xff, 0], // id miss must produce -1
      [0x6a119b, 0x9c, 0x98], // sameid producer
      [0x6a0a73, 0x30, 0x34], // id producer
      [0x829500, 0x73, 0x78], // XML sameid tag
      [0x8294a8, 0x69, 0x78], // XML id tag
      [0x6a05f7, 0x70, 0x74], // loader must append to the queried vector
      [0x527a89, 0x20, 0x24], // load gate's actual singleton
      [0x64e660, 0x56, 0x57], // complete signed/hex integer parser
    ]) {
      const broken = proof(field(data, va, before, after));
      assert.equal(broken.soundFilenameIdentities ?? false, false, va.toString(16));
      assert.equal(broken.soundQuerySlots.length, 26, 'independent existing queries remain proved');
    }
    const wrongLookup = Buffer.from(data),
      at = readPE(data).offset(0x69fdc0);
    assert.equal(wrongLookup[at], 0xe8);
    wrongLookup.writeInt32LE(0x6a2b60 - 0x69fdc5, at + 1);
    assert.equal(proof(wrongLookup).soundFilenameIdentities ?? false, false);
    const wrongProducer = Buffer.from(data),
      producerCall = readPE(data).offset(0x6a05ea);
    wrongProducer.writeInt32LE(0x6a1550 - 0x6a05ef, producerCall + 1);
    assert.equal(proof(wrongProducer).soundFilenameIdentities ?? false, false);
    const wrongXMLLookup = Buffer.from(data),
      xmlCall = readPE(data).offset(0x6a9ff5);
    assert.equal(wrongXMLLookup[xmlCall], 0xe8);
    assert.equal(0x6a9ffa + wrongXMLLookup.readInt32LE(xmlCall + 1), 0x6aaf30);
    wrongXMLLookup.writeInt32LE(0x6aa2a0 - 0x6a9ffa, xmlCall + 1);
    assert.equal(proof(wrongXMLLookup).soundFilenameIdentities ?? false, false);
    // Keep every producer call coherently bound to one valid code address.
    // The different SSO constructor has a different argument/ownership contract;
    // code-range checks and cross-call identity alone must not grant the ability.
    const wrongStringAssign = Buffer.from(data);
    for (const va of [
      0x6a0129, 0x6a01cc, 0x6a023a, 0x6a0395, 0x6a03d8, 0x6a094e, 0x6a09c8, 0x6a0a25, 0x6a0ac6,
      0x6a0b44, 0x6a0ba1, 0x6a0c2a, 0x6a0c87, 0x6a0d28, 0x6a0da4, 0x6a0e01, 0x6a0ea5, 0x6a0f49,
    ]) {
      const call = readPE(data).offset(va);
      assert.equal(wrongStringAssign[call], 0xe8);
      assert.equal(va + 5 + wrongStringAssign.readInt32LE(call + 1), 0x5193e0);
      wrongStringAssign.writeInt32LE(0x519250 - va - 5, call + 1);
    }
    assert.equal(proof(wrongStringAssign).soundFilenameIdentities ?? false, false);
    const abi = deriveRuntimeNativeABI({
      engineVersion: readEngineVersion(data),
      executableSha256: 'ec'.repeat(32),
      anchors: extractRuntimeNativeAnchors(data),
    });
    for (const [id, name] of [
      [1000, 'sound.sameIdForFilename'],
      [1001, 'sound.idForFilename'],
    ]) {
      assert.equal(abi.tables.main.entries[id].name, name);
      assert.equal(abi.tables.main.entries[id].signature.argumentWords, 1);
      assert.equal(abi.tables.main.entries[id].signature.resultWritten, true);
    }
    assert.equal(abi.sound.sameIdAllowsUnconfiguredSoundTree, true);
    assert.equal(abi.tables.main.entries[999].status, 'unknown');
  },
);
