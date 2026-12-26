// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nativeABI,
  nativeABIBehavior,
  validateABI,
  deriveRuntimeNativeABI,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { lookupFESCommonHead } from '../src/native/abi/fes-common-heads.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import {
  nativeMidActiveFESEvidence,
  nativeMidEmoteEvidence,
} from '../src/native/abi/mid-emote-evidence.mjs';
import { UnsupportedKCSNative } from '../src/native/runtime.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

const bytesOf = (text) => new TextEncoder().encode(text);

function floatBits(value) {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, value, true);
  return view.getUint32(0, true);
}

function emitPattern(bytes, view, vaFromRaw, at, pattern, values = {}) {
  let cursor = at;
  for (const token of pattern.split(' ')) {
    const match = /^@([cdu])\((\w+)\)$/.exec(token);
    if (match) {
      const [, kind, name] = match;
      const value = Object.hasOwn(values, name) ? values[name] : vaFromRaw(0x200);
      if (kind === 'c') {
        const nextVA = vaFromRaw(cursor + 4);
        view.setInt32(cursor, (value - nextVA) | 0, true);
      } else {
        view.setUint32(cursor, value >>> 0, true);
      }
      cursor += 4;
    } else {
      for (let i = 0; i < token.length; i += 2)
        bytes[cursor++] = parseInt(token.slice(i, i + 2), 16);
    }
  }
  return cursor;
}

function makeSyntheticFPOActivePE({
  lockQueue = 'bc05',
  resetQueue = 'bc05',
  rec = 'e408',
  maxCase = '2a',
  lockOff = 'e808',
  planeResetMsg = '59',
  resetHead = null,
  includeLockHead = true,
  lockFieldOff = '9c030000',
} = {}) {
  const imageBase = 0x100000;
  const size = 0x10000;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  const codeStart = 0x1000;
  const codeEnd = 0x7000;
  const vaFromRaw = (raw) => (imageBase + raw) >>> 0;
  const rawFromVA = (va) => {
    const off = va - imageBase;
    return off >= 0 && off < size ? off : -1;
  };
  const isCodeVA = (va) => va >= vaFromRaw(codeStart) && va < vaFromRaw(codeEnd);
  const isImageVA = (va) => va >= imageBase && va < imageBase + size;
  const inspection = {
    imageBase,
    main: { va: vaFromRaw(0x8000), rawOffset: 0x8000, count: 938 },
    slotOffset: () => -1,
    rawFromVA,
    vaFromRaw,
    isCodeVA,
    isImageVA,
  };

  const helperVA = vaFromRaw(0x1080);
  bytes[0x1080] = 0xc3;
  const cookieVA = vaFromRaw(0x9000);

  // MSVC RTTI for .?AVkcTaskFEScript@@ -> COL -> vtable with 8 code pointers (slot 2 = tick).
  const typeDescRaw = 0x9100;
  bytes.set(bytesOf('.?AVkcTaskFEScript@@\0'), typeDescRaw + 8);
  const colRaw = 0x9140;
  view.setUint32(colRaw + 12, vaFromRaw(typeDescRaw), true);
  const vtableRaw = 0x9180;
  view.setUint32(vtableRaw - 4, vaFromRaw(colRaw), true);
  const tickRaw = 0x2000;
  for (let i = 0; i < 8; i++)
    view.setUint32(vtableRaw + i * 4, i === 2 ? vaFromRaw(tickRaw) : helperVA, true);

  const appendRaw = 0x1200;
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    appendRaw,
    '568bf18b461c4039461477076a01e8 @c(_) 8b4614578b7e18037e1c3bc777022bf88b4e10833cb90075106a14e8 @c(_) 8b561083c4048904ba8b46108b04b85f85c074208b4c24088b1189108b51048950048b51088950088b510c89500c8b4910894810ff461c5ec20400',
    { _: helperVA },
  );

  const lockHandlerRaw = 0x1500;
  const resetHandlerRaw = 0x1700;
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    lockHandlerRaw,
    `81ec18040000a1 @d(cookie) 33c489842414040000538b9c242c040000568bb42424040000578d44240c6a145033ffe8 @c(_) 83c4088d4c2420518b0e6a0153e8 @c(_) 85c0740f8b4e248d54242052e8 @c(_) 8bf88b8e${lockQueue}00008d44240c50c744241016000000897c2414c744241800000000c744241c00000000c744242000000000e8 @c(appendActiveRecordLegacy) 8b8c24200400005f5e5b33ccb8fdffffffe8 @c(_) 81c418040000c21400`,
    { cookie: cookieVA, _: helperVA, appendActiveRecordLegacy: vaFromRaw(appendRaw) },
  );
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    resetHandlerRaw,
    `83ec148b4c24188b89${resetQueue}000033c08944240489442408894424108d042450c74424040b000000c744241024000000e8 @c(appendActiveRecordLegacy) 33c083c414c21400`,
    { appendActiveRecordLegacy: vaFromRaw(appendRaw) },
  );

  const headTableRaw = 0x9300;
  if (includeLockHead) {
    bytes.set(bytesOf('lockactive\0'), headTableRaw);
    view.setUint32(headTableRaw + 32, vaFromRaw(lockHandlerRaw), true);
  }
  bytes.set(bytesOf('resetactive\0'), headTableRaw + 36);
  view.setUint32(headTableRaw + 36 + 32, vaFromRaw(resetHandlerRaw), true);

  const casesRaw = 0x9500;
  const resetCaseRaw = 0x2200;
  const lockCaseRaw = 0x2300;
  for (let i = 0; i < 44; i++) view.setUint32(casesRaw + i * 4, helperVA, true);
  view.setUint32(casesRaw + 11 * 4, vaFromRaw(resetCaseRaw), true);
  view.setUint32(casesRaw + 22 * 4, vaFromRaw(lockCaseRaw), true);

  emitPattern(
    bytes,
    view,
    vaFromRaw,
    tickRaw + 0x40,
    `8b8424${rec}000083f8${maxCase}0f87 @c(_) ff2485 @d(activeCases)`,
    { _: helperVA, activeCases: vaFromRaw(casesRaw) },
  );
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    resetCaseRaw,
    resetHead ??
      `8b9c24f40800008bcee8 @c(_) 80bee0010000008dbee0010000743b8b96a00100008b068d4c241c518b4e046a016a006a006a${planeResetMsg}528b5010518bceffd2`,
    { _: helperVA },
  );
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    lockCaseRaw,
    `8b8c24${lockOff}0000898e${lockFieldOff}e9 @c(_)`,
    { _: helperVA },
  );

  return { bytes, inspection };
}

function makeSyntheticInlineCommonHeadsPE({
  keywords,
  nonCodePointerAt = -1,
  strayKeywords = [],
} = {}) {
  const imageBase = 0x100000;
  const size = 0x10000;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  const codeStart = 0x1000;
  const codeEnd = 0x4000;
  const vaFromRaw = (raw) => (imageBase + raw) >>> 0;
  const rawFromVA = (va) => {
    const off = va - imageBase;
    return off >= 0 && off < size ? off : -1;
  };
  const isCodeVA = (va) => va >= vaFromRaw(codeStart) && va < vaFromRaw(codeEnd);
  const isImageVA = (va) => va >= imageBase && va < imageBase + size;
  const inspection = {
    imageBase,
    main: { va: vaFromRaw(0x6000), rawOffset: 0x6000, count: 988 },
    slotOffset: () => -1,
    rawFromVA,
    vaFromRaw,
    isCodeVA,
    isImageVA,
  };

  const handlerVA = vaFromRaw(0x1100);
  bytes[0x1100] = 0xc3;
  const dataVA = vaFromRaw(0x9000);

  const tableRaw = 0xa000;
  for (let i = 0; i < keywords.length; i++) {
    const entryRaw = tableRaw + i * 36;
    bytes.set(bytesOf(`${keywords[i]}\0`), entryRaw);
    view.setUint32(entryRaw + 32, i === nonCodePointerAt ? dataVA : handlerVA, true);
  }

  let strayCursor = 0x8000;
  for (const kw of strayKeywords) {
    const encoded = bytesOf(`${kw}\0`);
    bytes.set(encoded, strayCursor);
    strayCursor += encoded.length + 4;
  }

  return { bytes, inspection };
}

function base40Keywords(extras = [], { includeWait = true } = {}) {
  const core = ['automove', 'baseimg', 'if', ...(includeWait ? ['wait'] : [])];
  const fillers = Array.from({ length: 40 }, (_, i) => `cmd_${String(i).padStart(2, '0')}`);
  return [...core, ...fillers, ...extras];
}

// ---------------------------------------------------------------------------
// Gap #1: 2.6.1.67 bokutomo-engine-2.6.1.67 SCROLL (40) & SLIDER (42)
// ---------------------------------------------------------------------------

test('Gap #1: bokutomo-engine-2.6.1.67 declares SCROLL (40), SCROLL2 (41), and SLIDER (42) with verified -11 message rules', async () => {
  const profile = 'bokutomo-engine-2.6.1.67';
  const abi = nativeABI(profile);
  assert.strictEqual(validateABI(abi), abi);
  assert.deepEqual(abi.fes.controlResources.kinds, [40, 41, 42]);
  assert.deepEqual(nativeABIBehavior(profile, 'fes.controlResources').kinds, [40, 41, 42]);

  // Kind 40 (SCROLL): canonical 353..358 <-> raw 342..347 (offset -11 / +11).
  for (let canonical = 353; canonical <= 358; canonical++) {
    assert.equal(mapABIMessage(profile, 'control', 'raw', canonical, 40), canonical - 11);
    assert.equal(mapABIMessage(profile, 'control', 'canonical', canonical - 11, 40), canonical);
  }
  // Kind 41 (SCROLL2): canonical 368..376 <-> raw 357..365 (offset -11 / +11).
  for (let canonical = 368; canonical <= 376; canonical++) {
    assert.equal(mapABIMessage(profile, 'control', 'raw', canonical, 41), canonical - 11);
    assert.equal(mapABIMessage(profile, 'control', 'canonical', canonical - 11, 41), canonical);
  }
  // Kind 42 (SLIDER): canonical 359..367 <-> raw 348..356 (offset -11 / +11).
  for (let canonical = 359; canonical <= 367; canonical++) {
    assert.equal(mapABIMessage(profile, 'control', 'raw', canonical, 42), canonical - 11);
    assert.equal(mapABIMessage(profile, 'control', 'canonical', canonical - 11, 42), canonical);
  }
  // Shared input messages across all three control kinds.
  for (const kind of [40, 41, 42]) {
    for (const id of [6, 9, 10]) {
      assert.equal(mapABIMessage(profile, 'control', 'raw', id, kind), id);
      assert.equal(mapABIMessage(profile, 'control', 'canonical', id, kind), id);
    }
    assert.equal(mapABIMessage(profile, 'control', 'raw', 64, kind), 61);
    assert.equal(mapABIMessage(profile, 'control', 'raw', 65, kind), 62);
    assert.equal(mapABIMessage(profile, 'control', 'canonical', 61, kind), 64);
    assert.equal(mapABIMessage(profile, 'control', 'canonical', 62, kind), 65);
  }
  // Cross-kind message isolation remains strict.
  assert.throws(() => mapABIMessage(profile, 'control', 'canonical', 357, 40));
  assert.throws(() => mapABIMessage(profile, 'control', 'canonical', 357, 42));
  assert.throws(() => mapABIMessage(profile, 'control', 'canonical', 342, 41));
  assert.throws(() => mapABIMessage(profile, 'control', 'canonical', 348, 40));

  const world = await dataWorld(profile);
  try {
    const before = world.objects.objects.size;
    for (const kind of [40, 41, 42]) {
      const id = await world.objects.create({ kind, parent: world.main.id });
      assert.equal(world.objects.objects.get(id).kind, kind);
      await world.objects.release(id);
    }
    assert.equal(world.objects.objects.size, before);
  } finally {
    await world.close();
  }
});

// ---------------------------------------------------------------------------
// Gap #3 (ABI side): FPO activeFes Variant 3 + inline common-head extraction
// ---------------------------------------------------------------------------

test('Gap #3: nativeMidActiveFESEvidence proves FPO +0x5bc/maxCase 0x2a/plane 0x59 layout and fails closed on drift', () => {
  const valid = makeSyntheticFPOActivePE();
  assert.equal(nativeMidActiveFESEvidence(valid.bytes, valid.inspection), true);

  const mismatchedQueue = makeSyntheticFPOActivePE({ lockQueue: 'bc05', resetQueue: '9c05' });
  assert.equal(
    nativeMidActiveFESEvidence(mismatchedQueue.bytes, mismatchedQueue.inspection),
    false,
  );

  const wrongMaxCase = makeSyntheticFPOActivePE({ maxCase: '29' });
  assert.equal(nativeMidActiveFESEvidence(wrongMaxCase.bytes, wrongMaxCase.inspection), false);

  const wrongPlaneResetMsg = makeSyntheticFPOActivePE({ planeResetMsg: '57' });
  assert.equal(
    nativeMidActiveFESEvidence(wrongPlaneResetMsg.bytes, wrongPlaneResetMsg.inspection),
    false,
  );

  const driftedLockField = makeSyntheticFPOActivePE({ lockFieldOff: 'a0030000' });
  assert.equal(
    nativeMidActiveFESEvidence(driftedLockField.bytes, driftedLockField.inspection),
    false,
  );

  const missingLockHead = makeSyntheticFPOActivePE({ includeLockHead: false });
  assert.equal(
    nativeMidActiveFESEvidence(missingLockHead.bytes, missingLockHead.inspection),
    false,
  );
});

test('Gap #3: nativeMidEmoteEvidence extracts verified 36-byte inline common heads and fails closed on invalid tables', () => {
  const harukazeExtras = [
    'getsndconfex',
    'm2_getconf',
    'm2_resetview',
    'm2_setconf',
    'm2_waiteff',
    'psversion',
    'setsndconfex',
    'sysvoiceex',
  ];
  const harukazePE = makeSyntheticInlineCommonHeadsPE({
    keywords: base40Keywords(harukazeExtras),
  });
  assert.deepEqual(
    nativeMidEmoteEvidence(harukazePE.bytes, harukazePE.inspection).extraCommonHeads,
    harukazeExtras,
  );

  const late68Extras = [
    'cursormove',
    'getsndconfex',
    'inputdevice',
    'opensiteenc',
    'psversion',
    'saveget_date',
    'setsndconfex',
    'sysvoiceex',
  ];
  const late68PE = makeSyntheticInlineCommonHeadsPE({
    keywords: base40Keywords(late68Extras),
  });
  assert.deepEqual(
    nativeMidEmoteEvidence(late68PE.bytes, late68PE.inspection).extraCommonHeads,
    late68Extras,
  );

  // < 40 entries fails closed.
  const tooSmall = makeSyntheticInlineCommonHeadsPE({
    keywords: ['automove', 'baseimg', 'if', 'wait', 'psversion', 'cursormove'],
  });
  assert.equal(
    nativeMidEmoteEvidence(tooSmall.bytes, tooSmall.inspection).extraCommonHeads,
    undefined,
  );

  // Missing core anchor ('wait') fails closed.
  const missingWait = makeSyntheticInlineCommonHeadsPE({
    keywords: base40Keywords(['psversion', 'opensiteenc'], { includeWait: false }),
  });
  assert.equal(
    nativeMidEmoteEvidence(missingWait.bytes, missingWait.inspection).extraCommonHeads,
    undefined,
  );

  // Non-code handler pointer breaks the contiguous table before the extras.
  const badPtrIndex = 44;
  const nonCodePtr = makeSyntheticInlineCommonHeadsPE({
    keywords: base40Keywords(['psversion', 'opensiteenc']),
    nonCodePointerAt: badPtrIndex,
  });
  assert.equal(
    nativeMidEmoteEvidence(nonCodePtr.bytes, nonCodePtr.inspection).extraCommonHeads,
    undefined,
  );

  // Stray ASCII keyword strings outside a valid 36-byte table are ignored.
  const strayOnly = makeSyntheticInlineCommonHeadsPE({
    keywords: [],
    strayKeywords: ['automove', 'baseimg', 'if', 'wait', 'psversion', 'opensiteenc', 'cursormove'],
  });
  assert.equal(
    nativeMidEmoteEvidence(strayOnly.bytes, strayOnly.inspection).extraCommonHeads,
    undefined,
  );
});

test('Gap #3: dynamic 2.6.1.68/70 Family 3 ABIs bind activeFes and verified common-head tiers accurately', (t) => {
  t.after(() => clearDynamicABIs());
  const makeDynamicMid = ({ engineVersion, shaByte, mainCount, activeFes, extraCommonHeads }) =>
    deriveRuntimeNativeABI({
      engineVersion,
      executableSha256: shaByte.repeat(32),
      anchors: {
        mainCount,
        blockSizes: [5628, 60, 28, 12],
        systemVoiceRows: 48,
        systemVoiceQueryWordIndex: -3277,
        features: {
          string8: false,
          freeType: true,
          m2Plane: false,
          redirectHeads: false,
        },
        soundFirst: 177,
        drawEnable: 276,
        particleTaskMessageStart: 304,
        controlFirst: 367,
        scriptNotifications: { 570: 425, 571: 428, 572: 427 },
        textCp932First: 432,
        screenMosaicFirst: 469,
        hasUtf8FromCP932At1063: false,
        midEmote: {
          driver: false,
          mainSlots: [],
          voiceSelector: false,
          pathIndex: false,
          soundQueries: false,
          soundKeyQueries: [],
          history: false,
          activeFes,
          ...(extraCommonHeads ? { extraCommonHeads } : {}),
        },
      },
    });

  // Harukaze Trial shape: 2.6.1.68 mainCount=938, 110 heads, proved FPO activeFes.
  const harukazeTrial = makeDynamicMid({
    engineVersion: '2.6.1.68',
    shaByte: 'a1',
    mainCount: 938,
    activeFes: true,
  });
  assert.ok(harukazeTrial);
  assert.strictEqual(validateABI(harukazeTrial), harukazeTrial);
  assert.equal(
    lookupFESCommonHead(harukazeTrial.fes.commonHeads, bytesOf('lockactive')).entry.dispatchBinding,
    'active-lock-int32',
  );
  assert.equal(
    lookupFESCommonHead(harukazeTrial.fes.commonHeads, bytesOf('resetactive')).entry
      .dispatchBinding,
    'active-reference-null',
  );
  assert.equal(
    lookupFESCommonHead(harukazeTrial.fes.commonHeads, bytesOf('psversion')).kind,
    'absent',
  );

  // Unproved activeFes fails closed while preserving verified common-head tier.
  const unprovedActive = makeDynamicMid({
    engineVersion: '2.6.1.68',
    shaByte: 'a2',
    mainCount: 938,
    activeFes: false,
  });
  assert.ok(unprovedActive);
  assert.equal(
    lookupFESCommonHead(unprovedActive.fes.commonHeads, bytesOf('lockactive')).entry
      .dispatchBinding,
    null,
  );
  assert.equal(
    lookupFESCommonHead(unprovedActive.fes.commonHeads, bytesOf('resetactive')).entry
      .dispatchBinding,
    null,
  );

  // Late 2.6.1.68 (Hatsumira Trial, mainCount=988) & 2.6.1.70 (Unlucky Rebirth Trial, mainCount=996).
  const lateExtras = [
    'cursormove',
    'getsndconfex',
    'inputdevice',
    'opensiteenc',
    'psversion',
    'saveget_date',
    'setsndconfex',
    'sysvoiceex',
  ];
  for (const [engineVersion, shaByte, mainCount] of [
    ['2.6.1.68', 'a3', 988],
    ['2.6.1.70', 'a4', 996],
  ]) {
    const derived = makeDynamicMid({
      engineVersion,
      shaByte,
      mainCount,
      activeFes: true,
      extraCommonHeads: lateExtras,
    });
    assert.ok(derived, engineVersion);
    assert.strictEqual(validateABI(derived), derived);
    for (const kw of lateExtras) {
      const hit = lookupFESCommonHead(derived.fes.commonHeads, bytesOf(kw));
      assert.equal(hit.kind, 'present', `${engineVersion} ${kw}`);
      assert.equal(hit.entry.dispatchBinding, null, `${engineVersion} ${kw}`);
    }
    assert.equal(
      lookupFESCommonHead(derived.fes.commonHeads, bytesOf('replacespace')).kind,
      'absent',
      engineVersion,
    );
    assert.equal(
      lookupFESCommonHead(derived.fes.commonHeads, bytesOf('lockactive')).entry.dispatchBinding,
      'active-lock-int32',
      engineVersion,
    );
  }
});

test('Gap #3 (Step 0): verified static ABI presence matrix for psversion, opensiteenc, cursormove, and fw_*', () => {
  const fwCommands = [
    'fw_init',
    'fw_destroy',
    'fw_auth',
    'fw_hash',
    'fw_limitpos',
    'fw_activate',
    'fw_status',
    'fw_actcode',
    'fw_uniquecode',
  ];
  const matrix = [
    [
      'utatemeguri-engine-2.5.3.19',
      { fw: false, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'grisaia-jp-engine-2.6.1.23',
      { fw: true, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'grisaia2-jp-engine-2.6.1.37',
      { fw: true, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'grisaia3-jp-engine-2.6.1.58',
      { fw: true, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'rebellions-jp-engine-2.6.1.63',
      { fw: true, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'bokutomo-engine-2.6.1.67',
      { fw: true, psversion: false, opensiteenc: false, cursormove: false },
    ],
    [
      'harukaze-engine-2.6.1.68',
      { fw: true, psversion: true, opensiteenc: false, cursormove: false },
    ],
    ['amakano-engine-2.6.1.73', { fw: true, psversion: true, opensiteenc: true, cursormove: true }],
    [
      'sdk-4.01-engine-2.6.1.74',
      { fw: true, psversion: true, opensiteenc: true, cursormove: true },
    ],
    [
      'nekopara-vol3-engine-2.6.1.76',
      { fw: true, psversion: true, opensiteenc: true, cursormove: true },
    ],
    ['island-engine-2.6.1.80', { fw: true, psversion: true, opensiteenc: true, cursormove: true }],
    [
      'amakano2-engine-2.6.1.90',
      { fw: true, psversion: true, opensiteenc: true, cursormove: true },
    ],
    [
      'witchgarden-engine-2.6.1.92',
      { fw: true, psversion: true, opensiteenc: true, cursormove: true },
    ],
  ];

  for (const [profile, expected] of matrix) {
    const common = nativeABI(profile).fes.commonHeads;
    for (const kw of fwCommands) {
      const hit = lookupFESCommonHead(common, bytesOf(kw));
      assert.equal(hit.kind, expected.fw ? 'present' : 'absent', `${profile} ${kw}`);
      if (expected.fw) assert.equal(hit.entry.dispatchBinding, null, `${profile} ${kw}`);
    }
    for (const kw of ['psversion', 'opensiteenc', 'cursormove']) {
      const hit = lookupFESCommonHead(common, bytesOf(kw));
      assert.equal(hit.kind, expected[kw] ? 'present' : 'absent', `${profile} ${kw}`);
      if (expected[kw]) assert.equal(hit.entry.dispatchBinding, null, `${profile} ${kw}`);
    }
  }
});

// ---------------------------------------------------------------------------
// Gap #4: 2.5.3.15 / 2.5.3.19 main slot table & affine draw wrappers 626/627
// ---------------------------------------------------------------------------

test('Gap #4: 2.5.3.19 and dynamic 2.5.3.15 recover affine draw slots 626/627 and mark unimplemented 3D/Network slots unknown', (t) => {
  t.after(() => clearDynamicABIs());
  const abi19 = nativeABI('utatemeguri-engine-2.5.3.19');
  const abi15 = deriveRuntimeNativeABI({
    engineVersion: '2.5.3.15',
    executableSha256: 'b5'.repeat(32),
    anchors: {
      mainCount: 703,
      blockSizes: [2856, 52, 28, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: -3277,
      features: {
        string8: false,
        freeType: false,
        m2Plane: false,
        redirectHeads: false,
      },
      soundFirst: 162,
      drawEnable: 251,
      particleTaskMessageStart: 277,
      controlFirst: 342,
      scriptNotifications: { 570: 389, 571: 392, 572: 391 },
      textCp932First: 396,
      screenMosaicFirst: 431,
      hasUtf8FromCP932At1063: false,
    },
  });
  assert.ok(abi15);
  assert.strictEqual(validateABI(abi15), abi15);

  const networkSlots = Array.from({ length: 23 }, (_, i) => 169 + i);
  const dead3DViewSlots = [544, 545, 546, 553, 559, 562, 563, 573, 574];
  const live3DViewSlots = [
    543, 547, 548, 550, 551, 552, 554, 555, 556, 560, 561, 578, 579, 580, 581, 642, 643, 644, 652,
    656, 660, 661, 670, 671, 672, 673, 686, 687,
  ];
  const baseReserved = [0, 2, 3, 141, 429, 439, 464];
  const expectedReserved19 = [...baseReserved, ...dead3DViewSlots].sort((a, b) => a - b);
  const expectedConstZero = [236, 432, 575];

  for (const [label, abi, expectedReserved, expectedUnknown3D] of [
    ['2.5.3.19', abi19, expectedReserved19, live3DViewSlots],
    ['2.5.3.15', abi15, baseReserved, [...live3DViewSlots, ...dead3DViewSlots]],
  ]) {
    const entries = abi.tables.main.entries;
    assert.equal(entries[626].status, 'recovered', label);
    assert.equal(entries[626].canonicalID, 257, label);
    assert.equal(entries[626].signature.argumentWords, 12, label);
    assert.deepEqual(entries[626].signature.controlCodes, [2], label);
    assert.equal(entries[626].signature.resultWritten, false, label);

    assert.equal(entries[627].status, 'recovered', label);
    assert.equal(entries[627].canonicalID, 259, label);
    assert.equal(entries[627].signature.argumentWords, 12, label);
    assert.deepEqual(entries[627].signature.controlCodes, [2], label);
    assert.equal(entries[627].signature.resultWritten, false, label);

    for (const id of [...networkSlots, ...expectedUnknown3D]) {
      assert.equal(entries[id].status, 'unknown', `${label} slot ${id} must be unknown`);
    }
    assert.deepEqual(
      entries.filter((e) => e.status === 'reserved').map((e) => e.id),
      expectedReserved,
      `${label} reserved slots`,
    );
    assert.deepEqual(
      entries.filter((e) => e.status === 'constant-zero').map((e) => e.id),
      expectedConstZero,
      `${label} constant-zero slots`,
    );
  }

  // 2.6.1.23 baseline table remains unchanged.
  const entries23 = nativeABI('grisaia-jp-engine-2.6.1.23').tables.main.entries;
  assert.equal(entries23.filter((e) => e.status === 'reserved').length, 57);
  assert.equal(entries23.filter((e) => e.status === 'constant-zero').length, 17);
});

test('Gap #4: 2.5.3.19 runtime dispatches main:626/627 as 12-arg affine Draw mode 1, preserves 8-arg main:257/259, and rejects unknown slots', async () => {
  const world = await dataWorld('utatemeguri-engine-2.5.3.19');
  try {
    const task = world.main;
    const machine = task.machine;
    const drawID = await world.objects.create({ kind: 15, parent: task.id });
    const draw = world.graphics.drawTasks.get(drawID);
    assert.ok(draw);

    // Initialize renderer (main:0x100 -> 256).
    const initReply = await world.runtime.native(
      'main',
      0x100,
      [drawID, 320, 240],
      machine,
      task,
      world.runtime.scheduler,
    );
    assert.equal(initReply.control, 2);

    const bmpA = world.graphics.images.create(32, 24, drawID);
    const bmpB = world.graphics.images.create(16, 16, drawID);

    // 12-arg affine transform upsert via main:626 (0x272 -> canonical 257).
    const reply626 = await world.runtime.native(
      'main',
      626,
      [
        drawID,
        10,
        bmpA,
        floatBits(12.5),
        floatBits(-4.25),
        floatBits(16),
        floatBits(12),
        floatBits(0.5),
        floatBits(1.5),
        floatBits(2.0),
        300, // unsigned > 255 clamps to 255
        1,
      ],
      machine,
      task,
      world.runtime.scheduler,
    );
    assert.equal(reply626.control, 2);
    const entry10 = draw.entry((10 << 16) | task.id);
    assert.ok(entry10);
    assert.equal(entry10.layer, 10);
    assert.equal(
      world.graphics.images.get(entry10.image).dataHandle,
      world.graphics.images.get(bmpA).dataHandle,
    );
    assert.deepEqual(entry10.position, [12.5, -4.25]);
    assert.deepEqual(entry10.base, [16, 12]);
    assert.equal(entry10.rotation, 0.5);
    assert.deepEqual(entry10.scale, [1.5, 2.0]);
    assert.equal(entry10.alpha, 255);
    assert.equal(entry10.visible, true);
    assert.equal(entry10.mode, 1);

    // 12-arg affine transform upsert via main:627 (0x273 -> canonical 259), with unsigned overflow alpha & visible=0.
    const reply627 = await world.runtime.native(
      'main',
      627,
      [
        drawID,
        11,
        bmpB,
        floatBits(100),
        floatBits(50),
        floatBits(8),
        floatBits(8),
        floatBits(-0.25),
        floatBits(0.75),
        floatBits(0.5),
        0xffffffff, // unsigned clamp -> 255
        0,
      ],
      machine,
      task,
      world.runtime.scheduler,
    );
    assert.equal(reply627.control, 2);
    const entry11 = draw.entry((11 << 16) | task.id);
    assert.ok(entry11);
    assert.equal(entry11.layer, 11);
    assert.equal(
      world.graphics.images.get(entry11.image).dataHandle,
      world.graphics.images.get(bmpB).dataHandle,
    );
    assert.deepEqual(entry11.position, [100, 50]);
    assert.deepEqual(entry11.base, [8, 8]);
    assert.equal(entry11.rotation, -0.25);
    assert.deepEqual(entry11.scale, [0.75, 0.5]);
    assert.equal(entry11.alpha, 255);
    assert.equal(entry11.visible, false);
    assert.equal(entry11.mode, 1);

    // Compact 8-arg main:257 (0x101) & main:259 (0x103) continue using integer compact mode 0.
    const reply257 = await world.runtime.native(
      'main',
      257,
      [drawID, 20, bmpA, -12, 34, 180, 1, 0],
      machine,
      task,
      world.runtime.scheduler,
    );
    assert.equal(reply257.control, 2);
    const entry20 = draw.entry((20 << 16) | task.id);
    assert.ok(entry20);
    assert.equal(entry20.layer, 20);
    assert.deepEqual(entry20.position, [-12, 34]);
    assert.deepEqual(entry20.base, [0, 0]);
    assert.equal(entry20.rotation, 0);
    assert.deepEqual(entry20.scale, [1, 1]);
    assert.equal(entry20.alpha, 180);
    assert.equal(entry20.visible, true);
    assert.equal(entry20.mode, 0);

    const reply259 = await world.runtime.native(
      'main',
      259,
      [drawID, 21, bmpB, 5, 6, 400, 1, 0],
      machine,
      task,
      world.runtime.scheduler,
    );
    assert.equal(reply259.control, 2);
    const entry21 = draw.entry((21 << 16) | task.id);
    assert.ok(entry21);
    assert.equal(entry21.layer, 21);
    assert.deepEqual(entry21.position, [5, 6]);
    assert.equal(entry21.alpha, 255);
    assert.equal(entry21.mode, 0);

    // Unimplemented 3DView / Network slots reject honestly as UnsupportedKCSNative.
    for (const unknownSlot of [543, 550, 551, 169]) {
      assert.throws(
        () =>
          world.runtime.native('main', unknownSlot, [0], machine, task, world.runtime.scheduler),
        UnsupportedKCSNative,
      );
    }
  } finally {
    await world.close();
  }
});
