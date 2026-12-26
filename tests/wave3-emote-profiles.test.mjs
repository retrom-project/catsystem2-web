// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATIVE_ABIS,
  nativeABI,
  nativeABIByVersion,
  abiForEngineVersion,
  validateABI,
  deriveRuntimeNativeABI,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { extractRuntimeNativeAnchors, selectNativeProfile } from '../src/native/profile.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { M2Task, M2PlaceholderTask } from '../src/native/emote-task.mjs';
import { memoryGame } from './helpers.mjs';

/**
 * Construct a self-contained synthetic 32-bit PE carrying real x86 dispatch
 * code, RTTI vtables (`kcTaskM2Plane`, `kcTaskSound`), optional `emotedriver.dll`
 * import directory or static E-mote strings, and VS_VERSION_INFO.
 */
function syntheticEmotePE({
  version = '2.6.1.74',
  mainCount = 1009,
  blockSizes = [5628, 60, 28],
  linkage = 'dll', // 'dll' | 'static' | 'none'
  loadMessage = 498,
  pauseDelta = 14, // 14 for 2.6.1.68+, 13 for 2.6.1.48
  maxCase = 22,
  include965 = true,
  include966 = true,
  stub925 = false,
  mismatch933Global = false,
  corruptSwitchTable = false,
  includeFesM2 = true,
  soundFirstStop = 179, // slot 156 immediate (soundFirst + 2)
  drawEnable = 281,
  particleFirst = 310,
  controlFirst = 372,
  notify570 = 437,
  notify571 = 440,
  notify572 = 439,
  textCp932First = 444,
  screenMosaicFirst = 481,
  noopJsSlots = true,
  extraMarkers = [],
} = {}) {
  const imageBase = 0x100000,
    textRva = 0x1000,
    textRaw = 0x400,
    textSize = 0x2000,
    dataRva = 0x3000,
    dataRaw = 0x2400,
    dataSize = 0x3000,
    rsrcRva = 0x6000,
    rsrcRaw = 0x5400,
    rsrcSize = 0x200,
    bytes = new Uint8Array(rsrcRaw + rsrcSize),
    view = new DataView(bytes.buffer),
    u16 = (at, v) => view.setUint16(at, v, true),
    u32 = (at, v) => view.setUint32(at, v, true),
    i32 = (at, v) => view.setInt32(at, v, true),
    codeVA = (raw) => (imageBase + textRva + raw - textRaw) >>> 0,
    dataVA = (raw) => (imageBase + dataRva + raw - dataRaw) >>> 0,
    dataRVA = (raw) => (dataRva + raw - dataRaw) >>> 0,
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
  // Resource directory entry (index 2 -> opt + 96 + 16)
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

  // Slot 0 noop handler: mov eax, 2; ret 0x10
  const noopRaw = allocCode();
  codeAt = putHex(noopRaw, 'b802000000c21000');
  const noopVA = codeVA(noopRaw);

  // Separate non-noop default handler so only explicitly noop slots share slot 0 VA
  const nonNoopRaw = allocCode();
  codeAt = putHex(nonNoopRaw, '90b802000000c21000');
  const nonNoopVA = codeVA(nonNoopRaw);

  // Helper callee for global bridges
  const bridgeCalleeRaw = allocCode();
  codeAt = putHex(bridgeCalleeRaw, 'c3');

  // Fill tables in .data: main (at +0), generic (45 at +0x1200), p1 (44 at +0x1400), p2 (51 at +0x1400 + 184)
  for (let i = 0; i < mainCount; i++) u32(dataRaw + i * 4, i === 0 ? noopVA : nonNoopVA);
  u32(dataRaw + mainCount * 4, 0);
  for (let i = 0; i < 45; i++) u32(dataRaw + 0x1200 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1200 + 45 * 4, 0);
  for (let i = 0; i < 44; i++) u32(dataRaw + 0x1400 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1400 + 44 * 4, 0);
  for (let i = 0; i < 51; i++) u32(dataRaw + 0x1400 + 184 + i * 4, nonNoopVA);
  u32(dataRaw + 0x1400 + 184 + 51 * 4, 0);

  if (noopJsSlots) {
    for (const jsSlot of [974, 975, 976, 1006]) {
      if (jsSlot < mainCount) u32(dataRaw + jsSlot * 4, noopVA);
    }
  }

  const setSlot = (slot, writer) => {
    if (slot >= mainCount) return;
    const start = allocCode();
    u32(dataRaw + slot * 4, codeVA(start));
    codeAt = writer(start);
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

  // Anchor slots for extractRuntimeNativeAnchors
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
  emitPushSlots(156, [soundFirstStop]);
  emitPushSlots(262, [drawEnable]);
  emitPushSlots(272, [particleFirst]);
  emitPushSlots(520, [controlFirst]);
  emitPushSlots(570, [notify570]);
  emitPushSlots(571, [notify571]);
  emitPushSlots(572, [notify572]);
  emitPushSlots(611, [textCp932First]);
  emitPushSlots(690, [screenMosaicFirst]);

  // Slot 925: return 1 (or stub 0)
  setSlot(925, (at) =>
    putHex(
      at,
      stub925 ? '8b442410c70000000000b801000000c21000' : '8b442410c70001000000b801000000c21000',
    ),
  );

  // M2 message slots 906..931, optional 965, 966
  const pauseMsg = loadMessage + pauseDelta;
  const m2SlotPushes = [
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
  ];
  if (include965) m2SlotPushes.push([965, [pauseMsg + 9]]);
  if (include966) m2SlotPushes.push([966, [loadMessage + 7]]);
  for (const [slot, values] of m2SlotPushes) emitPushSlots(slot, values);

  // Global bridge slots 922, 923, 932, 933
  const globalM2Raw = dataRaw + 0x1a00,
    globalOtherRaw = dataRaw + 0x1a04;
  const emitBridge = (slot, globalRaw) => {
    setSlot(slot, (at) => {
      let p = putHex(at, '8b0d');
      u32(p, dataVA(globalRaw));
      p += 4;
      p = putHex(p, '85c97405e8');
      i32(p, codeVA(bridgeCalleeRaw) - codeVA(p + 4));
      p += 4;
      return putHex(p, 'b802000000c21000');
    });
  };
  emitBridge(922, globalM2Raw);
  emitBridge(923, globalM2Raw);
  emitBridge(932, globalM2Raw);
  setSlot(933, (at) => {
    let p = putHex(at, '8b0d');
    u32(p, dataVA(mismatch933Global ? globalOtherRaw : globalM2Raw));
    p += 4;
    return putHex(p, '85c9b802000000c21000');
  });

  // kcTaskM2Plane::Message (vtable[7]) + extended jump table
  const switchCaseRaw = allocCode();
  codeAt = putHex(switchCaseRaw, '33c0c21800');
  const switchTableRaw = allocCode();
  for (let i = 0; i <= maxCase; i++) u32(switchTableRaw + i * 4, codeVA(switchCaseRaw));
  if (corruptSwitchTable) u32(switchTableRaw + 4, 0xdeadbeef);
  codeAt = switchTableRaw + (maxCase + 1) * 4;

  const m2RecvRaw = allocCode();
  const extRaw = m2RecvRaw + 0x20;
  // cmp eax, loadMessage; jg extRaw; ret 0x18
  let rp = m2RecvRaw;
  bytes[rp++] = 0x3d;
  u32(rp, loadMessage);
  rp += 4;
  bytes[rp++] = 0x7f;
  bytes[rp] = extRaw - (rp + 1);
  rp += 1;
  putHex(rp, 'c21800');
  // extRaw: lea ecx, [eax - (loadMessage + 1)]; cmp ecx, maxCase; ja ret; jmp [ecx*4 + switchTableVA]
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

  // kcTaskM2Plane::Tick (vtable[2]) with an early return followed by isPlaying + levelArrayMessage pushes
  const m2TickRaw = allocCode();
  let tp = m2TickRaw;
  const body1 = m2TickRaw + 0x10;
  const body2 = m2TickRaw + 0x24;
  // test eax, eax; jnz body1; mov eax, 1; ret 8
  bytes[tp++] = 0x85;
  bytes[tp++] = 0xc0;
  bytes[tp++] = 0x75;
  bytes[tp] = body1 - (tp + 1);
  tp += 1;
  putHex(tp, 'b801000000c20800');
  // body1: push (soundFirstStop + 4); test eax, eax; jnz body2; ret 8
  tp = body1;
  bytes[tp++] = 0x68;
  u32(tp, soundFirstStop + 4);
  tp += 4;
  bytes[tp++] = 0x85;
  bytes[tp++] = 0xc0;
  bytes[tp++] = 0x75;
  bytes[tp] = body2 - (tp + 1);
  tp += 1;
  putHex(tp, 'c20800');
  // body2: push (soundFirstStop + 32); ret 8
  tp = body2;
  bytes[tp++] = 0x68;
  u32(tp, soundFirstStop + 32);
  tp += 4;
  codeAt = putHex(tp, 'c20800');

  // FES M2PLANE snippet: push 0x36; push 1; nop; push loadMessage; ret
  if (includeFesM2) {
    const fesRaw = allocCode();
    let fp = putHex(fesRaw, '6a366a01909068');
    u32(fp, loadMessage);
    fp += 4;
    codeAt = putHex(fp, 'c3');
  }

  // RTTI vtables in .data: kcTaskM2Plane and kcTaskSound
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

  // Optional DLL import directory for emotedriver.dll -> ?EmoteCreate@@YAPAVIEmoteDevice@@ABUInitParam@1@@Z
  if (linkage === 'dll') {
    const impRaw = dataRaw + 0x1e00,
      dllNameRaw = dataRaw + 0x1e40,
      oftRaw = dataRaw + 0x1e60,
      iatRaw = dataRaw + 0x1e70,
      hintNameRaw = dataRaw + 0x1e80;
    // Import directory entry (index 1 -> opt + 104)
    u32(opt + 104, dataRVA(impRaw));
    u32(opt + 108, 40);
    u32(impRaw, dataRVA(oftRaw));
    u32(impRaw + 12, dataRVA(dllNameRaw));
    u32(impRaw + 16, dataRVA(iatRaw));
    ascii(dllNameRaw, 'emotedriver.dll');
    u32(oftRaw, dataRVA(hintNameRaw));
    u32(iatRaw, dataRVA(hintNameRaw));
    u16(hintNameRaw, 0);
    ascii(hintNameRaw + 2, '?EmoteCreate@@YAPAVIEmoteDevice@@ABUInitParam@1@@Z');
  }

  // Markers in .data
  let markerAt = dataRaw + 0x2000;
  const markers = [
    ...(linkage === 'static' ? ['.?AVPSBObject@@', 'm2view.cnf', 'm2setting.xml'] : []),
    ...extraMarkers,
  ];
  for (const m of markers) {
    ascii(markerAt, m);
    markerAt += m.length + 1;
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

function createTestWorld(profile, executable = null) {
  const game = memoryGame({});
  return new NativeWorld({
    game,
    images: {},
    host: { nativeWindowAction: async () => 1 },
    profile,
    ...(executable ? { executable } : {}),
    motionLibrary: new MotionLibrary(),
    random: new ParticleRandom(),
    configuration: new NativeConfiguration({ profile }),
    storage: { read: async () => null, write: async () => true },
  });
}

test('abi.fes.utf8MessageBox is enabled for >= 2.6.1.90 static and dynamic ABIs and validated strictly', () => {
  clearDynamicABIs();
  for (const profile of [
    'amakano-engine-2.6.1.73',
    'sdk-4.01-engine-2.6.1.74',
    'amakano-ss-plus-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'island-engine-2.6.1.80',
  ]) {
    assert.equal(nativeABI(profile).fes.utf8MessageBox, undefined, profile);
  }
  assert.equal(nativeABI('amakano2-engine-2.6.1.90').fes.utf8MessageBox, true);
  assert.equal(nativeABI('witchgarden-engine-2.6.1.92').fes.utf8MessageBox, true);

  const utf8Anchors = {
    mainCount: 1080,
    blockSizes: [5628, 72, 32, 12],
    systemVoiceRows: 48,
    systemVoiceQueryWordIndex: null,
    features: {
      string8: true,
      freeType: true,
      m2Plane: true,
      redirectHeads: true,
      soundConfigEx: true,
      viewport: true,
    },
    soundFirst: 181,
    drawEnable: 286,
    particleTaskMessageStart: 314,
    controlFirst: 377,
    scriptNotifications: { 570: 442, 571: 445, 572: 444 },
    textCp932First: 449,
    screenMosaicFirst: 507,
    hasUtf8FromCP932At1063: true,
  };
  const dyn85 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.85',
    executableSha256: '11'.repeat(32),
    anchors: utf8Anchors,
  });
  const dyn90 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.90',
    executableSha256: '22'.repeat(32),
    anchors: utf8Anchors,
  });
  const dyn95 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.95',
    executableSha256: '33'.repeat(32),
    anchors: utf8Anchors,
  });
  assert.equal(dyn85.fes.utf8MessageBox, undefined);
  assert.equal(dyn90.fes.utf8MessageBox, true);
  assert.equal(dyn95.fes.utf8MessageBox, true);

  for (const badValue of [1, 'true', null]) {
    const broken = structuredClone(nativeABI('amakano2-engine-2.6.1.90'));
    broken.fes.utf8MessageBox = badValue;
    assert.throws(() => validateABI(broken), /UTF-8 message box policy/);
  }
});

test('2.6.1.73 and 2.6.1.74 commercial E-mote ABIs enable native M2 while SDK 4.01 2.6.1.74 remains placeholder', () => {
  const abi73 = nativeABI('amakano-engine-2.6.1.73');
  assert.equal(abi73.tables.main.count, 1003);
  assert.equal(abi73.plugins.emoteDriver, 'native');
  assert.equal(abi73.plugins.requiredRenderer, true);
  assert.equal(abi73.capabilities.emoteFes, true);
  assert.equal(abi73.capabilities.embeddedJavaScript, false);
  for (const id of [...Array.from({ length: 28 }, (_, i) => 906 + i), 965, 966])
    assert.equal(abi73.tables.main.entries[id].status, 'recovered', `2.6.1.73 slot ${id}`);
  for (const id of [974, 975, 976])
    assert.equal(abi73.tables.main.entries[id].status, 'reserved', `2.6.1.73 JS slot ${id}`);

  const abi74Commercial = nativeABI('amakano-ss-plus-engine-2.6.1.74');
  assert.equal(NATIVE_ABIS['amakano-ss-plus-engine-2.6.1.74'], abi74Commercial);
  assert.equal(abi74Commercial.engineVersion, '2.6.1.74');
  assert.equal(abi74Commercial.tables.main.count, 1024);
  assert.equal(abi74Commercial.plugins.emoteDriver, 'native');
  assert.equal(abi74Commercial.plugins.requiredRenderer, true);
  assert.equal(abi74Commercial.capabilities.emoteFes, true);
  assert.equal(abi74Commercial.capabilities.embeddedJavaScript, false);
  assert.equal(abi74Commercial.capabilities.recordQueues, true);
  assert.equal(abi74Commercial.capabilities.effekseerTask, true);
  for (const id of [
    ...Array.from({ length: 28 }, (_, i) => 906 + i),
    965,
    966,
    1010,
    1011,
    1012,
    1013,
    1014,
    1015,
    1016,
    1017,
  ])
    assert.equal(
      abi74Commercial.tables.main.entries[id].status,
      'recovered',
      `2.6.1.74 commercial slot ${id}`,
    );
  for (const id of [974, 975, 976, 1006])
    assert.equal(
      abi74Commercial.tables.main.entries[id].status,
      'reserved',
      `2.6.1.74 commercial JS slot ${id}`,
    );
  for (const id of [1009, 1018, 1019, 1020, 1021, 1022, 1023])
    assert.equal(
      abi74Commercial.tables.main.entries[id].status,
      'unknown',
      `2.6.1.74 commercial tail slot ${id}`,
    );

  // Default 2.6.1.74 lookup remains SDK 4.01 placeholder
  const abi74Sdk = nativeABI('sdk-4.01-engine-2.6.1.74');
  assert.equal(nativeABIByVersion('2.6.1.74'), abi74Sdk);
  assert.equal(abiForEngineVersion('2.6.1.74'), abi74Sdk);
  assert.equal(abi74Sdk.tables.main.count, 1009);
  assert.equal(abi74Sdk.plugins.emoteDriver, 'placeholder');
  assert.equal(abi74Sdk.plugins.requiredRenderer, false);
  assert.equal(abi74Sdk.capabilities.emoteFes, false);
  assert.equal(abi74Sdk.capabilities.embeddedJavaScript, true);
  assert.equal(abi74Sdk.tables.main.entries[909].status, 'constant-zero');
  assert.equal(abi74Sdk.tables.main.entries[925].status, 'constant-zero');
  assert.equal(abi74Sdk.tables.main.entries[906].status, 'reserved');
});

test('NativeWorld instantiates M2Task and slot 925 == 1 for commercial 2.6.1.73/74 vs M2PlaceholderTask for SDK 4.01', async () => {
  for (const profile of ['amakano-engine-2.6.1.73', 'amakano-ss-plus-engine-2.6.1.74']) {
    const world = createTestWorld(profile);
    try {
      const id = await world.objects.create({ kind: 54, parent: null, name: 'M2Plane' });
      assert.ok(
        world.objects.objects.get(id).implementation instanceof M2Task,
        `${profile} kind 54 must be M2Task`,
      );
      const reply925 = await world.runtime.dispatchNative(
        'main',
        925,
        [],
        null,
        { id: 0 },
        world.runtime.scheduler,
      );
      assert.equal(reply925.control, 1);
      assert.equal(reply925.value, 1);
    } finally {
      await world.close();
    }
  }

  const sdkWorld = createTestWorld('sdk-4.01-engine-2.6.1.74');
  try {
    const id = await sdkWorld.objects.create({ kind: 54, parent: null, name: 'M2Placeholder' });
    assert.ok(sdkWorld.objects.objects.get(id).implementation instanceof M2PlaceholderTask);
    const reply925 = await sdkWorld.runtime.dispatchNative(
      'main',
      925,
      [],
      null,
      { id: 0 },
      sdkWorld.runtime.scheduler,
    );
    assert.equal(reply925.control, 1);
    assert.equal(reply925.value, 0);
  } finally {
    await sdkWorld.close();
  }
});

test('unreviewed 2.6.1.74 DLL E-mote PE avoids placeholder downgrade and dynamically enables native M2', async () => {
  for (const mainCount of [1009, 1024]) {
    clearDynamicABIs();
    const bytes = syntheticEmotePE({
      version: '2.6.1.74',
      mainCount,
      linkage: 'dll',
      loadMessage: 498,
      pauseDelta: 14,
      maxCase: 22,
      include965: true,
      include966: true,
      soundFirstStop: 179,
      noopJsSlots: true,
    });
    const anchors = extractRuntimeNativeAnchors(bytes);
    assert.ok(anchors?.midEmote?.nativeEmote);
    assert.equal(anchors.midEmote.nativeEmote.linkage, 'dll');
    assert.equal(anchors.midEmote.nativeEmote.loadMessage, 498);
    assert.equal(anchors.midEmote.nativeEmote.maxMessage, 521);
    assert.equal(anchors.midEmote.nativeEmote.mainSlots.length, 30);
    assert.equal(anchors.midEmote.nativeEmote.fesM2, true);
    assert.equal(anchors.midEmote.nativeEmote.levelArrayMessage, 211);

    const selected = await selectNativeProfile({
      names: () => ['commercial_m2.exe'],
      require: async () => bytes,
    });
    assert.match(selected.profile, /^dynamic-engine-2\.6\.1\.74-/);
    const abi = nativeABI(selected.profile);
    assert.equal(abi.plugins.emoteDriver, 'native');
    assert.equal(abi.plugins.requiredRenderer, true);
    assert.equal(abi.capabilities.emoteFes, true);
    assert.equal(abi.capabilities.embeddedJavaScript, false);
    assert.equal(abi.tables.main.entries[906].status, 'declared');
    assert.equal(abi.tables.main.entries[925].status, 'declared');
    assert.equal(abi.tables.main.entries[965].status, 'declared');
    assert.equal(abi.tables.main.entries[966].status, 'declared');
    assert.equal(abi.tables.main.entries[974].status, 'reserved');
    assert.equal(abi.tables.main.entries[1006].status, 'reserved');
  }

  // Negative controls on 2.6.1.74 (mainCount 1009): must stay SDK 4.01 placeholder
  for (const overrides of [
    { stub925: true },
    { linkage: 'none' },
    { corruptSwitchTable: true },
    { mismatch933Global: true },
  ]) {
    clearDynamicABIs();
    const bytes = syntheticEmotePE({
      version: '2.6.1.74',
      mainCount: 1009,
      linkage: 'dll',
      loadMessage: 498,
      pauseDelta: 14,
      maxCase: 22,
      ...overrides,
    });
    const anchors = extractRuntimeNativeAnchors(bytes);
    assert.equal(anchors.midEmote.nativeEmote, undefined);
    const selected = await selectNativeProfile({
      names: () => ['sdk_like.exe'],
      require: async () => bytes,
    });
    assert.equal(nativeABI(selected.profile).plugins.emoteDriver, 'placeholder');
    assert.equal(nativeABI(selected.profile).capabilities.emoteFes, false);
  }
});

test('2.6.1.48 statically-linked E-mote PE is generically detected and enables native M2 with exact level message', async () => {
  clearDynamicABIs();
  const bytes = syntheticEmotePE({
    version: '2.6.1.48',
    mainCount: 934,
    blockSizes: [5628, 56, 28],
    linkage: 'static',
    loadMessage: 477,
    pauseDelta: 13,
    maxCase: 19,
    include965: false,
    include966: false,
    soundFirstStop: 170,
    drawEnable: 269,
    particleFirst: 298,
    controlFirst: 360,
    notify570: 418,
    notify571: 421,
    notify572: 420,
    textCp932First: 425,
    screenMosaicFirst: 461,
    noopJsSlots: false,
    extraMarkers: ['M2PLANE', '_redirect'],
  });

  const anchors = extractRuntimeNativeAnchors(bytes);
  assert.ok(anchors?.midEmote?.nativeEmote);
  assert.equal(anchors.midEmote.nativeEmote.linkage, 'static');
  assert.equal(anchors.midEmote.nativeEmote.loadMessage, 477);
  assert.equal(anchors.midEmote.nativeEmote.maxMessage, 497);
  assert.equal(anchors.midEmote.nativeEmote.mainSlots.length, 28);
  assert.equal(anchors.midEmote.nativeEmote.fesM2, true);
  assert.equal(anchors.midEmote.nativeEmote.levelArrayMessage, 202);

  const selected = await selectNativeProfile({
    names: () => ['cs2.exe'],
    require: async () => bytes,
  });
  assert.match(selected.profile, /^dynamic-engine-2\.6\.1\.48-/);
  const abi = nativeABI(selected.profile);
  assert.equal(abi.plugins.emoteDriver, 'native');
  assert.equal(abi.plugins.requiredRenderer, true);
  assert.equal(abi.capabilities.emoteFes, true);
  assert.equal(abi.sound.m2LevelArrayMessage, 202);
  assert.ok(abi.startup.applicationServices.includes('m2'));
  assert.equal(Object.hasOwn(abi.unreviewed ?? {}, 'plugins.emoteDriver'), false);
  assert.equal(Object.hasOwn(abi.unreviewed ?? {}, 'plugins.requiredRenderer'), false);
  assert.equal(Object.hasOwn(abi.unreviewed ?? {}, 'capabilities.emoteFes'), false);
  for (let slot = 906; slot <= 933; slot++)
    assert.equal(abi.tables.main.entries[slot].status, 'declared', `2.6.1.48 slot ${slot}`);

  const world = createTestWorld(selected.profile, selected.executable);
  try {
    const id = await world.objects.create({ kind: 54, parent: null, name: 'M2Plane' });
    assert.ok(world.objects.objects.get(id).implementation instanceof M2Task);
    assert.equal(world.sound.m2LevelArrayMessage, 202);
    const reply925 = await world.runtime.dispatchNative(
      'main',
      925,
      [],
      null,
      { id: 0 },
      world.runtime.scheduler,
    );
    assert.equal(reply925.control, 1);
    assert.equal(reply925.value, 1);
  } finally {
    await world.close();
  }

  // Negative controls on 2.6.1.48: missing static markers, stubbed 925, bad switch or mismatched 933 global keep emoteDriver === null
  for (const overrides of [
    { linkage: 'none', extraMarkers: ['M2PLANE', '_redirect', 'm2view.cnf'] },
    { stub925: true },
    { corruptSwitchTable: true },
    { mismatch933Global: true },
  ]) {
    clearDynamicABIs();
    const broken = syntheticEmotePE({
      version: '2.6.1.48',
      mainCount: 934,
      blockSizes: [5628, 56, 28],
      linkage: 'static',
      loadMessage: 477,
      pauseDelta: 13,
      maxCase: 19,
      include965: false,
      include966: false,
      soundFirstStop: 170,
      drawEnable: 269,
      particleFirst: 298,
      controlFirst: 360,
      notify570: 418,
      notify571: 421,
      notify572: 420,
      textCp932First: 425,
      screenMosaicFirst: 461,
      noopJsSlots: false,
      extraMarkers: ['M2PLANE', '_redirect'],
      ...overrides,
    });
    const brokenAnchors = extractRuntimeNativeAnchors(broken);
    assert.equal(brokenAnchors.midEmote.nativeEmote, undefined);
    const selBroken = await selectNativeProfile({
      names: () => ['cs2.exe'],
      require: async () => broken,
    });
    const abiBroken = nativeABI(selBroken.profile);
    assert.equal(abiBroken.plugins.emoteDriver, null);
    assert.equal(abiBroken.capabilities.emoteFes, null);
    assert.equal(abiBroken.tables.main.entries[925].status, 'constant-zero');
  }
});

test('commercial 2.6.1.74 registers recordQueue/effekseer handlers and dynamic FES M2 proof is independent', async () => {
  const world = createTestWorld('amakano-ss-plus-engine-2.6.1.74');
  try {
    for (const id of [1010, 1011, 1012, 1013, 1014, 1015, 1016, 1017]) {
      assert.ok(
        world.runtime.handlers.has(`main:${id}`),
        `amakano-ss-plus-engine-2.6.1.74 must register main:${id}`,
      );
    }
  } finally {
    await world.close();
  }

  // Unreviewed 2.6.1.73 DLL E-mote PE resolves native E-mote
  clearDynamicABIs();
  const pe73 = syntheticEmotePE({
    version: '2.6.1.73',
    mainCount: 1003,
    linkage: 'dll',
    loadMessage: 498,
    pauseDelta: 14,
    maxCase: 22,
    include965: true,
    include966: true,
    soundFirstStop: 179,
    noopJsSlots: true,
  });
  const sel73 = await selectNativeProfile({
    names: () => ['commercial73.exe'],
    require: async () => pe73,
  });
  assert.equal(nativeABI(sel73.profile).plugins.emoteDriver, 'native');
  assert.equal(nativeABI(sel73.profile).capabilities.emoteFes, true);
  assert.equal(nativeABI(sel73.profile).capabilities.embeddedJavaScript, false);

  // Without FES M2PLANE kind-54 load dispatch, dynamic synthesis keeps emoteFes === false
  clearDynamicABIs();
  const noFesM2 = syntheticEmotePE({
    version: '2.6.1.74',
    mainCount: 1024,
    linkage: 'dll',
    loadMessage: 498,
    pauseDelta: 14,
    maxCase: 22,
    includeFesM2: false,
  });
  const selNoFes = await selectNativeProfile({
    names: () => ['m2_no_fes.exe'],
    require: async () => noFesM2,
  });
  assert.equal(nativeABI(selNoFes.profile).plugins.emoteDriver, 'native');
  assert.equal(nativeABI(selNoFes.profile).capabilities.emoteFes, false);
});
