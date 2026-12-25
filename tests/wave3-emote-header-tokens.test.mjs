// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import {
  NATIVE_ABIS,
  nativeABI,
  abiForEngineVersion,
  validateABI,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { extractRuntimeNativeAnchors, selectNativeProfile } from '../src/native/profile.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { HTTPFile } from '../src/files.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { M2ScenePreparation } from '../src/native/emote-scene-preparation.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { memoryGame } from './helpers.mjs';

/**
 * Construct a minimal synthetic 32-bit PE carrying a real x86 M2 comma-splitter
 * near a `m2psb` code xref, plus optional static-link 2.6.1.48 or modern 2.6.1.92
 * dispatch anchors.
 */
function syntheticHeaderTokenPE({
  version = '2.6.1.48',
  mainCount = 934,
  blockSizes = [5628, 56, 28],
  splitterTokens = [3], // [] | [2] | [3] | [2, 3]
  splitterReg = 5, // 5 = ebp, 6 = esi, 7 = edi
  includeM2psbXref = true,
  includeJge = true,
  mismatchZeroedReg = false,
  modernUtf8 = false,
} = {}) {
  const imageBase = 0x100000,
    textRva = 0x1000,
    textRaw = 0x400,
    textSize = 0x2000,
    dataRva = 0x3000,
    dataRaw = 0x2400,
    dataSize = 0x3400,
    rsrcRva = 0x7000,
    rsrcRaw = 0x5800,
    rsrcSize = 0x200,
    bytes = new Uint8Array(rsrcRaw + rsrcSize),
    view = new DataView(bytes.buffer),
    u16 = (at, v) => view.setUint16(at, v, true),
    u32 = (at, v) => view.setUint32(at, v, true),
    i32 = (at, v) => view.setInt32(at, v, true),
    codeVA = (raw) => (imageBase + textRva + raw - textRaw) >>> 0,
    dataVA = (raw) => (imageBase + dataRva + raw - dataRaw) >>> 0,
    ascii = (at, text) => {
      for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
      bytes[at + text.length] = 0;
    },
    putHex = (at, hex) => {
      const clean = hex.replace(/\s+/g, '');
      for (let i = 0; i < clean.length; i += 2)
        bytes[at + i / 2] = parseInt(clean.slice(i, i + 2), 16);
      return at + clean.length / 2;
    };

  ascii(0, 'MZ');
  u32(0x3c, 0x80);
  bytes.set([0x50, 0x45, 0x00, 0x00], 0x80);
  u16(0x80 + 6, 3);
  u16(0x80 + 20, 224);
  const opt = 0x80 + 24;
  u16(opt, 0x10b);
  u32(opt + 28, imageBase);
  u32(opt + 96 + 16, rsrcRva);
  u32(opt + 96 + 20, rsrcSize);
  const writeSec = (idx, name, vsize, rva, rsize, roff, flags) => {
    const at = opt + 224 + idx * 40;
    for (let i = 0; i < name.length; i++) bytes[at + i] = name.charCodeAt(i);
    u32(at + 8, vsize);
    u32(at + 12, rva);
    u32(at + 16, rsize);
    u32(at + 20, roff);
    u32(at + 36, flags);
  };
  writeSec(0, '.text', textSize, textRva, textSize, textRaw, 0x60000020);
  writeSec(1, '.data', dataSize, dataRva, dataSize, dataRaw, 0xc0000040);
  writeSec(2, '.rsrc', rsrcSize, rsrcRva, rsrcSize, rsrcRaw, 0x40000040);

  let codeAt = textRaw + 0x10;
  const allocCode = (align = 16) => {
    codeAt = (codeAt + align - 1) & ~(align - 1);
    return codeAt;
  };
  const noopRaw = allocCode();
  codeAt = putHex(noopRaw, 'b802000000c21000');
  const nonNoopRaw = allocCode();
  codeAt = putHex(nonNoopRaw, '90b802000000c21000');
  const helperRaw = allocCode();
  codeAt = putHex(helperRaw, 'c3');

  const noopVA = codeVA(noopRaw),
    nonNoopVA = codeVA(nonNoopRaw),
    helperVA = codeVA(helperRaw);

  for (let i = 0; i < mainCount; i++) u32(dataRaw + i * 4, i === 0 ? noopVA : nonNoopVA);
  u32(dataRaw + mainCount * 4, 0);
  for (let i = 0; i < 45; i++) u32(dataRaw + 0x1300 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1300 + 45 * 4, 0);
  for (let i = 0; i < 44; i++) u32(dataRaw + 0x1500 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1500 + 44 * 4, 0);
  for (let i = 0; i < 51; i++) u32(dataRaw + 0x1500 + 184 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1500 + 184 + 51 * 4, 0);

  const setSlot = (slot, writer) => {
    if (slot >= mainCount) return;
    const start = allocCode();
    u32(dataRaw + slot * 4, codeVA(start));
    codeAt = writer(start);
  };
  const emitPushSlots = (slot, values) => {
    setSlot(slot, (at) => {
      let p = at;
      for (const value of values) {
        bytes[p++] = 0x68;
        u32(p, value);
        p += 4;
      }
      return putHex(p, 'b802000000c21000');
    });
  };

  // Slot 360: block sizes
  setSlot(360, (at) => {
    let p = at;
    for (const sz of blockSizes) {
      if (sz <= 127) {
        bytes[p++] = 0x6a;
        bytes[p++] = sz;
      } else {
        bytes[p++] = 0x68;
        u32(p, sz);
        p += 4;
      }
    }
    return putHex(p, 'c21000');
  });

  if (modernUtf8) {
    emitPushSlots(156, [182]);
    emitPushSlots(262, [292]);
    emitPushSlots(272, [321]);
    emitPushSlots(520, [383]);
    emitPushSlots(570, [448]);
    emitPushSlots(571, [451]);
    emitPushSlots(572, [450]);
    emitPushSlots(611, [455]);
    emitPushSlots(690, [516]);
  } else {
    emitPushSlots(156, [170]);
    emitPushSlots(262, [269]);
    emitPushSlots(272, [298]);
    emitPushSlots(520, [360]);
    emitPushSlots(570, [418]);
    emitPushSlots(571, [421]);
    emitPushSlots(572, [420]);
    emitPushSlots(611, [425]);
    emitPushSlots(690, [461]);

    // Static-link 2.6.1.48 E-mote dispatch evidence
    setSlot(925, (at) => putHex(at, '8b442410c70001000000b801000000c21000'));
    const loadMessage = 477,
      pauseMsg = loadMessage + 13,
      maxCase = 19;
    for (const [slot, values] of [
      [906, [loadMessage]],
      [907, [loadMessage + 2]],
      [908, [loadMessage + 3]],
      [909, [loadMessage + 4]],
      [910, [loadMessage + 5]],
      [911, [loadMessage + 6]],
      [912, [loadMessage + 6]],
      [913, [loadMessage + 6]],
      [914, [loadMessage + 8]],
      [915, [loadMessage + 8]],
      [916, [loadMessage + 8]],
      [917, [loadMessage + 9]],
      [918, [loadMessage + 11]],
      [919, [loadMessage + 12]],
      [920, [pauseMsg]],
      [921, [pauseMsg + 1, pauseMsg]],
      [924, [pauseMsg + 2]],
      [926, [loadMessage + 10]],
      [927, [pauseMsg + 3]],
      [928, [pauseMsg + 4]],
      [929, [pauseMsg + 5]],
      [930, [pauseMsg + 6]],
      [931, [pauseMsg + 7]],
    ])
      emitPushSlots(slot, values);

    const globalM2Raw = dataRaw + 0x1a00;
    for (const slot of [922, 923, 932]) {
      setSlot(slot, (at) => {
        let p = putHex(at, '8b0d');
        u32(p, dataVA(globalM2Raw));
        p += 4;
        p = putHex(p, '85c97405e8');
        i32(p, helperVA - codeVA(p + 4));
        p += 4;
        return putHex(p, 'b802000000c21000');
      });
    }
    setSlot(933, (at) => {
      let p = putHex(at, '8b0d');
      u32(p, dataVA(globalM2Raw));
      p += 4;
      return putHex(p, '85c9b802000000c21000');
    });

    const switchCaseRaw = allocCode();
    codeAt = putHex(switchCaseRaw, '33c0c21800');
    const switchTableRaw = allocCode();
    for (let i = 0; i <= maxCase; i++) u32(switchTableRaw + i * 4, codeVA(switchCaseRaw));
    codeAt = switchTableRaw + (maxCase + 1) * 4;

    const m2RecvRaw = allocCode(),
      extRaw = m2RecvRaw + 0x20;
    let rp = m2RecvRaw;
    bytes[rp++] = 0x3d;
    u32(rp, loadMessage);
    rp += 4;
    bytes[rp++] = 0x7f;
    bytes[rp] = extRaw - (rp + 1);
    rp += 1;
    putHex(rp, 'c21800');
    let ep = extRaw;
    ep = putHex(ep, '8d88');
    u32(ep, -(loadMessage + 1) >>> 0);
    ep += 4;
    bytes[ep++] = 0x83;
    bytes[ep++] = 0xf9;
    bytes[ep++] = maxCase;
    ep = putHex(ep, 'ff248d');
    u32(ep, codeVA(switchTableRaw));
    ep += 4;
    codeAt = putHex(ep, 'c21800');

    const m2TickRaw = allocCode();
    let tp = m2TickRaw;
    bytes[tp++] = 0x68;
    u32(tp, 174);
    tp += 4;
    bytes[tp++] = 0x68;
    u32(tp, 202);
    tp += 4;
    codeAt = putHex(tp, 'c20800');

    const fesRaw = allocCode();
    let fp = putHex(fesRaw, '6a366a01909068');
    u32(fp, loadMessage);
    fp += 4;
    codeAt = putHex(fp, 'c3');

    const writeVtable = (baseOff, className, methods) => {
      const typeRaw = dataRaw + baseOff,
        locatorRaw = dataRaw + baseOff + 0x40,
        vtableRaw = dataRaw + baseOff + 0x60;
      ascii(typeRaw + 8, className);
      u32(locatorRaw + 12, dataVA(typeRaw));
      u32(vtableRaw, dataVA(locatorRaw));
      for (let i = 0; i < 8; i++) u32(vtableRaw + 4 + i * 4, methods[i] ?? nonNoopVA);
    };
    writeVtable(0x1b00, '.?AVkcTaskM2Plane@@', { 2: codeVA(m2TickRaw), 7: codeVA(m2RecvRaw) });
    writeVtable(0x1c00, '.?AVkcTaskSound@@', { 7: nonNoopVA });
  }

  // Data markers including "m2psb" and ","
  const m2psbRaw = dataRaw + 0x2000;
  ascii(m2psbRaw, 'm2psb');
  const commaRaw = dataRaw + 0x2010;
  ascii(commaRaw, ',');
  let markerAt = dataRaw + 0x2020;
  const markers = modernUtf8
    ? ['STRING8', 'FreeType', 'M2PLANE', '_redirect']
    : ['.?AVPSBObject@@', 'm2view.cnf', 'm2setting.xml', 'M2PLANE', '_redirect'];
  for (const m of markers) {
    ascii(markerAt, m);
    markerAt += m.length + 1;
  }

  // Emit `push "m2psb"` anchor and nearby comma-splitter function(s)
  if (includeM2psbXref) {
    const loadRaw = allocCode();
    let p = loadRaw;
    bytes[p++] = 0x68;
    u32(p, dataVA(m2psbRaw));
    p += 4;
    codeAt = putHex(p, 'c3');
  }
  for (const tokenCount of splitterTokens) {
    const splitFnRaw = allocCode();
    let p = splitFnRaw;
    // push ","
    bytes[p++] = 0x68;
    u32(p, dataVA(commaRaw));
    p += 4;
    // push eax; call helper
    bytes[p++] = 0x50;
    bytes[p++] = 0xe8;
    i32(p, helperVA - codeVA(p + 4));
    p += 4;
    // xor reg, reg
    const zeroReg = mismatchZeroedReg ? (splitterReg + 1) & 7 : splitterReg;
    bytes[p++] = 0x33;
    bytes[p++] = 0xc0 | (zeroReg << 3) | zeroReg;
    // push reg; call helper
    bytes[p++] = 0x50 + zeroReg;
    bytes[p++] = 0xe8;
    i32(p, helperVA - codeVA(p + 4));
    p += 4;
    // add esp, 0x14; test eax, eax; jz +0x10
    p = putHex(p, '83c41485c07410');
    // cmp splitterReg, tokenCount
    bytes[p++] = 0x83;
    bytes[p++] = 0xf8 | splitterReg;
    bytes[p++] = tokenCount;
    // jge +4 (or nop if disabled for negative control)
    if (includeJge) p = putHex(p, '7d04');
    else p = putHex(p, '9090');
    codeAt = putHex(p, '90909090c3');
  }

  // VS_VERSION_INFO in .rsrc
  for (const [at, id, target] of [
    [0, 16, 0x80000018],
    [24, 1, 0x80000030],
    [48, 0, 72],
  ]) {
    u16(rsrcRaw + at + 14, 1);
    u32(rsrcRaw + at + 16, id);
    u32(rsrcRaw + at + 20, target);
  }
  u32(rsrcRaw + 72, rsrcRva + 88);
  u32(rsrcRaw + 76, 92);
  u16(rsrcRaw + 88, 92);
  u16(rsrcRaw + 90, 52);
  Array.from('VS_VERSION_INFO').forEach((ch, idx) => u16(rsrcRaw + 94 + idx * 2, ch.charCodeAt(0)));
  u32(rsrcRaw + 128, 0xfeef04bd);
  u32(rsrcRaw + 132, 0x10000);
  const [a, b, c, d] = version.split('.').map(Number);
  u32(rsrcRaw + 136, (a << 16) | b);
  u32(rsrcRaw + 140, (c << 16) | d);
  return bytes;
}

function uncompressedCST(blocks) {
  const lines = blocks.flat(),
    strings = [],
    offsets = [];
  for (const [kind, text] of lines) {
    offsets.push(strings.length);
    strings.push(1, kind, ...encodeCP932(text), 0);
  }
  const body = new Uint8Array(16 + blocks.length * 8 + lines.length * 4 + strings.length),
    view = new DataView(body.buffer);
  const header = [
    body.length - 16,
    blocks.length,
    blocks.length * 8,
    blocks.length * 8 + lines.length * 4,
  ];
  header.forEach((value, i) => view.setUint32(i * 4, value, true));
  let start = 0;
  blocks.forEach((block, i) => {
    view.setUint32(16 + i * 8, block.length, true);
    view.setUint32(20 + i * 8, start, true);
    start += block.length;
  });
  offsets.forEach((offset, i) => view.setUint32(16 + blocks.length * 8 + i * 4, offset, true));
  body.set(strings, 16 + header[3]);
  const file = new Uint8Array(16 + body.length),
    fileView = new DataView(file.buffer);
  file.set(new TextEncoder().encode('CatScene'));
  fileView.setUint32(8, 0, true);
  fileView.setUint32(12, body.length, true);
  file.set(body, 16);
  return file;
}

function witchGardenProfileFiles() {
  return new Map([
    ['m2view.cnf', '#profile\ncf01l cf01l.pfl\ncb03 cb03.pfl\n'],
    [
      'cf01l.pfl',
      [
        '#charaname',
        '1\tbody_parts\tcf01l_00',
        '#motname',
        '1\t0\t全身変形基礎\tcf01l.dif\tbody_cf01.dif',
        '1\t1\t待機モーション2\tcf01l_alt.dif\tbody_cf01.dif',
        '1\talt\t待機モーション3\tcf01l_alt.dif',
      ].join('\r\n'),
    ],
    [
      'cb03.pfl',
      '#charaname\n1\tbody_parts00\tcb03_00\na\tbody_parts01\tcb03_01\n#motname\n1\t0\t全身変形基礎\tcf01l.dif\na\t0\t全身変形基礎\tcf01l.dif\n',
    ],
    [
      'cf01l.dif',
      [
        '#dif',
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '9',
        '#pattern',
        '%1 0',
        'cheek 0',
        '%1 1',
        'cheek 10',
        '%2 1',
        'mouth 1',
        '%2 6',
        'mouth 6',
        '%3 1',
        'eye 1',
        '%3 6',
        'eye 6',
        '%4 1',
        'brow 1',
        '%5 0',
        'tear 0',
        '%5 1',
        'tear 1',
        '%6 0',
        'sleepy 0',
        '%6 1',
        'sleepy 1',
        '%7 0',
        'monocle 0',
        '%7 1',
        'monocle 1',
        '%9 0',
        'arm 0',
        '%9 1',
        'arm 1',
      ].join('\n'),
    ],
    ['cf01l_alt.dif', '#defval\nalt_motion_dif 1\n'],
    ['body_cf01.dif', '#defval\nbody_loaded 1\n'],
  ]);
}

test('3-token M2 header resolves Witchs Garden cf01l,1,0,1,6,1,1,0,0,1,0,1 without left-shifting expression digits', async () => {
  const texts = witchGardenProfileFiles();
  const threeToken = new EmoteProfiles(texts, { programHeaderTokens: 3 });
  const twoToken = new EmoteProfiles(texts, { programHeaderTokens: 2 });

  const pose3 = threeToken.pose('cf01l,1,0,1,6,1,1,0,0,1,0,1');
  assert.equal(pose3.model, 'cf01l_00');
  assert.equal(pose3.character, 'body_parts');
  assert.equal(pose3.motion, '全身変形基礎');
  assert.equal(pose3.idle, '全身変形基礎');
  assert.deepEqual(pose3.codes, {
    1: '1',
    2: '6',
    3: '1',
    4: '1',
    5: '0',
    6: '0',
    7: '1',
    9: '1',
  });
  assert.equal(pose3.variables.cheek, 10);
  assert.equal(pose3.variables.mouth, 6);
  assert.equal(pose3.variables.eye, 1);
  assert.equal(pose3.variables.tear, 0);
  assert.equal(pose3.variables.sleepy, 0);
  assert.equal(pose3.variables.monocle, 1);
  assert.equal(pose3.variables.arm, 1);
  assert.equal(pose3.variables.body_loaded, 1);

  // Contrast: 2-token mode treats fields[2] ("0") as %1, shifting every digit left by 1
  const pose2 = twoToken.pose('cf01l,1,0,1,6,1,1,0,0,1,0,1');
  assert.equal(pose2.codes[1], '0');
  assert.equal(pose2.codes[2], '1');
  assert.equal(pose2.codes[3], '6');
  assert.equal(pose2.codes[5], '1');
  assert.equal(pose2.codes[6], '0');
  assert.equal(pose2.codes[7], '0');

  // 3-token explicit non-zero motion key in fields[2] selects matching #motname entry
  const pose3Mot1 = threeToken.pose('cf01l,1,1,1,6');
  assert.equal(pose3Mot1.motion, '待機モーション2');
  assert.equal(pose3Mot1.variables.alt_motion_dif, 1);

  // 3-token missing fields[2] defaults motion key to "0"
  const pose3Short = threeToken.pose('cf01l,1');
  assert.equal(pose3Short.model, 'cf01l_00');
  assert.equal(pose3Short.motion, '全身変形基礎');
  assert.deepEqual(pose3Short.requestedCodes, {});

  // 3-token with explicit ":idle" overrides idle motion while preserving fields[2] for motion dif
  const pose3Colon = threeToken.pose('cf01l,1,0,1,6:alt');
  assert.equal(pose3Colon.motion, '待機モーション3');
  assert.equal(pose3Colon.variables.cheek, 10);
  assert.equal(pose3Colon.variables.mouth, 6);

  // EmoteProfiles.load isolates cached instances by programHeaderTokens on the same game.index
  const game = memoryGame(
    Object.fromEntries([...texts.entries()].map(([k, v]) => [k, new TextEncoder().encode(v)])),
  );
  const loaded2 = await EmoteProfiles.load(game, { programHeaderTokens: 2 });
  const loaded3 = await EmoteProfiles.load(game, { programHeaderTokens: 3 });
  assert.notEqual(loaded2, loaded3);
  assert.equal(loaded2.programHeaderTokens, 2);
  assert.equal(loaded3.programHeaderTokens, 3);
  assert.equal(loaded3.pose('cf01l,1,0,1,6,1,1,0,0,1,0,1').variables.monocle, 1);

  assert.throws(() => new EmoteProfiles(texts, { programHeaderTokens: 4 }), RangeError);
  assert.throws(() => threeToken.pose('cf01l,1,0', [], { headerTokens: 1 }), RangeError);
});

test('reviewed 2.6.1.92 builds disambiguate Witchs Garden (3-token) vs Amakano2+ (2-token) and validate policy strictly', () => {
  const wg92 = nativeABI('witchgarden-engine-2.6.1.92');
  const amakano2Plus92 = nativeABI('amakano2-plus-engine-2.6.1.92');
  assert.equal(NATIVE_ABIS['witchgarden-engine-2.6.1.92'], wg92);
  assert.equal(NATIVE_ABIS['amakano2-plus-engine-2.6.1.92'], amakano2Plus92);
  assert.equal(abiForEngineVersion('2.6.1.92'), wg92);

  assert.equal(
    wg92.executableSha256,
    '25e982fc8148c4d9d064b9a3948caad806fba8d4ecab9987211a2426b102efb1',
  );
  assert.equal(wg92.plugins.emoteProgramHeaderTokens, 3);
  assert.equal(
    amakano2Plus92.executableSha256,
    '69a06b969d65ae2a52e9ca86da2044d441cb9b7e3d394fcf58ca60f21b76e1f1',
  );
  assert.equal(amakano2Plus92.plugins.emoteProgramHeaderTokens, 2);

  for (const profile of [
    'harukaze-engine-2.6.1.68',
    'amakano-engine-2.6.1.73',
    'amakano-ss-plus-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'amakano2-engine-2.6.1.90',
  ]) {
    assert.equal(nativeABI(profile).plugins.emoteProgramHeaderTokens ?? 2, 2, profile);
  }

  for (const badValue of [0, 1, 4, '3', null]) {
    const broken = structuredClone(wg92);
    broken.plugins.emoteProgramHeaderTokens = badValue;
    assert.throws(() => validateABI(broken), /E-mote program header token policy/);
  }
});

test('structural PE detector proves 2-token vs 3-token M2 headers generically across 2.6.1.48 dynamic and 2.6.1.92 verified builds', async () => {
  // 1. Static-link 2.6.1.48 with 3-token splitter -> dynamic ABI + live M2Owner wiring
  clearDynamicABIs();
  const pe48 = syntheticHeaderTokenPE({
    version: '2.6.1.48',
    mainCount: 934,
    blockSizes: [5628, 56, 28],
    splitterTokens: [3],
    splitterReg: 5, // ebp
  });
  const anchors48 = extractRuntimeNativeAnchors(pe48);
  assert.equal(anchors48?.midEmote?.emoteProgramHeaderTokens, 3);
  const sel48 = await selectNativeProfile({
    names: () => ['cs2.exe'],
    require: async () => pe48,
  });
  assert.equal(nativeABI(sel48.profile).plugins.emoteProgramHeaderTokens, 3);

  const world = new NativeWorld({
    game: memoryGame(
      Object.fromEntries(
        [...witchGardenProfileFiles().entries()].map(([k, v]) => [k, new TextEncoder().encode(v)]),
      ),
    ),
    images: {},
    host: { nativeWindowAction: async () => 1 },
    profile: sel48.profile,
    executable: sel48.executable,
    motionLibrary: new MotionLibrary(),
    random: new ParticleRandom(),
    configuration: new NativeConfiguration({ profile: sel48.profile }),
    storage: { read: async () => null, write: async () => true },
  });
  try {
    await world.m2.initialize();
    assert.equal(world.m2.profiles.programHeaderTokens, 3);
    const pose = world.m2.profiles.pose('cf01l,1,0,1,6,1,1,0,0,1,0,1');
    assert.equal(pose.variables.monocle, 1);
    assert.equal(pose.variables.tear, 0);
    assert.equal(pose.variables.sleepy, 0);
    assert.equal(pose.variables.cheek, 10);
  } finally {
    await world.close({ flushFiles: false });
  }

  // 2. Unreviewed 2.6.1.92 2-token PE refines witchgarden-engine-2.6.1.92 (3) down to 2
  clearDynamicABIs();
  const pe92Two = syntheticHeaderTokenPE({
    version: '2.6.1.92',
    mainCount: 1087,
    blockSizes: [5628, 72, 32],
    splitterTokens: [2],
    splitterReg: 6, // esi
    modernUtf8: true,
  });
  assert.equal(extractRuntimeNativeAnchors(pe92Two)?.midEmote?.emoteProgramHeaderTokens, 2);
  const sel92Two = await selectNativeProfile({
    names: () => ['amakano2plus_unreviewed.exe'],
    require: async () => pe92Two,
  });
  assert.match(sel92Two.profile, /^dynamic-engine-2\.6\.1\.92-.*-verified$/);
  assert.equal(nativeABI(sel92Two.profile).plugins.emoteProgramHeaderTokens, 2);

  // 3. Unreviewed 2.6.1.92 3-token PE keeps 3
  clearDynamicABIs();
  const pe92Three = syntheticHeaderTokenPE({
    version: '2.6.1.92',
    mainCount: 1087,
    blockSizes: [5628, 72, 32],
    splitterTokens: [3],
    splitterReg: 6, // esi
    modernUtf8: true,
  });
  assert.equal(extractRuntimeNativeAnchors(pe92Three)?.midEmote?.emoteProgramHeaderTokens, 3);
  const sel92Three = await selectNativeProfile({
    names: () => ['witchgarden_unreviewed.exe'],
    require: async () => pe92Three,
  });
  assert.equal(nativeABI(sel92Three.profile).plugins.emoteProgramHeaderTokens, 3);

  // 4. Negative controls: missing m2psb xref, missing jge, non-zeroed reg, or conflicting 2+3 splitters
  for (const overrides of [
    { includeM2psbXref: false },
    { includeJge: false },
    { mismatchZeroedReg: true },
    { splitterTokens: [2, 3] },
    { splitterTokens: [] },
  ]) {
    const neg = syntheticHeaderTokenPE({
      version: '2.6.1.92',
      mainCount: 1087,
      blockSizes: [5628, 72, 32],
      splitterTokens: [3],
      modernUtf8: true,
      ...overrides,
    });
    assert.equal(extractRuntimeNativeAnchors(neg)?.midEmote?.emoteProgramHeaderTokens, undefined);
  }
});

test('M2ScenePreparation preloads both numeric and alphabetic keys from 3-token mpl lines', async (t) => {
  const workerBefore = globalThis.Worker;
  let pending = Promise.withResolvers();
  globalThis.Worker = class {
    postMessage({ bytes, length }) {
      assert.equal(bytes.length, 65536);
      pending.resolve(() => this.onmessage?.({ data: { expanded: new Uint8Array(length) } }));
    }
    terminate() {}
  };
  t.after(() => {
    if (workerBefore === undefined) delete globalThis.Worker;
    else globalThis.Worker = workerBefore;
  });

  const profiles = new EmoteProfiles(witchGardenProfileFiles(), { programHeaderTokens: 3 });
  const sceneBytes = uncompressedCST([
    [[0x30, 'mpl 1 cf01l,1,0,1,6,1,1,0,0,1,0,1']],
    [[0x30, 'mpl 1 cb03,a,0,1,6,1']],
  ]);
  const scene = new NativeSceneData(),
    packed = new Uint8Array(16 + 65536);
  await scene.reader.load(sceneBytes);
  packed.set([80, 83, 90, 0]);
  const header = new DataView(packed.buffer);
  header.setUint32(4, 65536, true);
  header.setUint32(8, 8 * 1024 * 1024, true);

  const sceneFile = new HTTPFile('http://localhost/scene', sceneBytes.length, 0),
    modelFile = new HTTPFile('http://localhost/model', packed.length, 0),
    reads = [];
  const owner = {
    profiles,
    documents: new Map(),
    world: {
      profile: 'nekopara-vol3-engine-2.6.1.76',
      prepareSceneWorkers: true,
      runtime: { handles: { records: new Map([[1, { type: 'scene-data', value: scene }]]) } },
      resourceCache: { pending: 0, entries: [] },
      game: {
        resolveCategory: (name) => name,
        nativeCandidates(name) {
          const file = name === 'active' ? sceneFile : modelFile;
          return [{ hit: { file, offset: 0, size: file.size } }];
        },
        async requireCategory(name, category) {
          reads.push([name, category]);
          return name === 'active' ? sceneBytes : packed;
        },
      },
    },
  };

  const preparation = new M2ScenePreparation(owner);
  scene.history.appendPath('active', 0);
  preparation.resume();
  (await pending.promise)();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), [
    ['active', 'scene'],
    ['cf01l_00', 'm2psb'],
  ]);
  assert.equal(preparation.take('cf01l_00')?.packed, packed);

  pending = Promise.withResolvers();
  scene.history.appendPath('active', 1);
  preparation.resume();
  (await pending.promise)();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), [
    ['active', 'scene'],
    ['cb03_01', 'm2psb'],
  ]);
  assert.equal(preparation.take('cb03_01')?.packed, packed);
});
