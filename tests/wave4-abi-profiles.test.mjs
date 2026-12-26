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
import { validateNativeSignature } from '../src/native/abi/signature.mjs';
import { nativeMidActiveFESEvidence } from '../src/native/abi/mid-emote-evidence.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { NativeSoundConfiguration } from '../src/native/sound-config.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';

const bytesOf = (text) => new TextEncoder().encode(text);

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

function makeSyntheticLegacyActivePE({
  lockQueue = '9c05',
  resetQueue = '9c05',
  rec = 'bc08',
  maxCase = '26',
  lockOff = 'c008',
  resetHead = '8b9c24cc0800008bcee8 @c(_) 80bee0010000008dbee001000074398b96a00100008b068d4c2424518b4e046a0155556a57528b5010518bceffd2',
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
    main: { va: vaFromRaw(0x8000), rawOffset: 0x8000, count: 884 },
    slotOffset: () => -1,
    rawFromVA,
    vaFromRaw,
    isCodeVA,
    isImageVA,
  };

  // Stub helper target and data cookie inside synthetic image.
  const helperVA = vaFromRaw(0x1080);
  bytes[0x1080] = 0xc3;
  const cookieVA = vaFromRaw(0x9000);

  // MSVC RTTI for .?AVkcTaskFEScript@@ -> COL -> vtable with 8 code pointers (slot 2 = tick).
  const typeDescRaw = 0x9100;
  bytes.set(bytesOf('.?AVkcTaskFEScript@@\0'), typeDescRaw + 8);
  const colRaw = 0x9140;
  view.setUint32(colRaw, 0, true);
  view.setUint32(colRaw + 4, 0, true);
  view.setUint32(colRaw + 8, 0, true);
  view.setUint32(colRaw + 12, vaFromRaw(typeDescRaw), true);
  const vtableRaw = 0x9180;
  view.setUint32(vtableRaw - 4, vaFromRaw(colRaw), true);
  const tickRaw = 0x2000;
  for (let i = 0; i < 8; i++)
    view.setUint32(vtableRaw + i * 4, i === 2 ? vaFromRaw(tickRaw) : helperVA, true);

  // Legacy appendActiveRecord helper.
  const appendRaw = 0x1200;
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    appendRaw,
    '568bf18b461c4039461477076a01e8 @c(_) 8b4614578b7e18037e1c3bc777022bf88b4e10833cb90075106a14e8 @c(_) 8b561083c4048904ba8b46108b04b85f85c074208b4c24088b1189108b51048950048b51088950088b510c89500c8b4910894810ff461c5ec20400',
    { _: helperVA },
  );

  // Common head table entries for lockactive and resetactive (32-byte padded name + 4-byte fn VA).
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

  // Tick switch table + case 11 (resetactive) + case 22 (lockactive).
  const casesRaw = 0x9500;
  const resetCaseRaw = 0x2200;
  const lockCaseRaw = 0x2300;
  for (let i = 0; i < 40; i++) view.setUint32(casesRaw + i * 4, helperVA, true);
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
  emitPattern(bytes, view, vaFromRaw, resetCaseRaw, resetHead, { _: helperVA });
  emitPattern(
    bytes,
    view,
    vaFromRaw,
    lockCaseRaw,
    `8b8c24${lockOff}0000898e${lockFieldOff}e9 @c(_)`,
    {
      _: helperVA,
    },
  );

  return { bytes, inspection };
}

test('Bug #2: 2.6.1.37/39/58 enable activeFes lockactive/resetactive while 2.5.3.19 omits lockactive', () => {
  for (const profile of [
    'grisaia2-jp-engine-2.6.1.37',
    'futsuuno-engine-2.6.1.39',
    'grisaia3-jp-engine-2.6.1.58',
  ]) {
    const abi = nativeABI(profile);
    assert.deepEqual(abi.fes.commonHeads.reviewedBindings, [
      'engine63-common-wait-owned-parameters',
      'engine63-common-resetactive-null',
      'engine63-common-lockactive-int32',
    ]);
    assert.equal(
      lookupFESCommonHead(abi.fes.commonHeads, bytesOf('lockactive')).entry.dispatchBinding,
      'active-lock-int32',
      profile,
    );
    assert.equal(
      lookupFESCommonHead(abi.fes.commonHeads, bytesOf('resetactive')).entry.dispatchBinding,
      'active-reference-null',
      profile,
    );
  }

  const abi19 = nativeABI('utatemeguri-engine-2.5.3.19');
  assert.equal(lookupFESCommonHead(abi19.fes.commonHeads, bytesOf('lockactive')).kind, 'absent');
  assert.equal(
    abi19.fes.commonHeads.reviewedBindings.some((id) => id.includes('lockactive')),
    false,
  );
});

test('Bug #2: nativeMidActiveFESEvidence proves legacy +0x59c and +0x5bc layouts and rejects mismatches', () => {
  const layout39 = makeSyntheticLegacyActivePE();
  assert.equal(nativeMidActiveFESEvidence(layout39.bytes, layout39.inspection), true);

  const layout58 = makeSyntheticLegacyActivePE({
    lockQueue: 'bc05',
    resetQueue: 'bc05',
    rec: 'dc08',
    maxCase: '28',
    lockOff: 'e008',
    resetHead:
      '8b9c24ec0800008bcee8 @c(_) 80bee0010000008dbee0010000743b8b96a00100008b068d4c2420518b4e046a016a006a006a57528b5010518bceffd2',
  });
  assert.equal(nativeMidActiveFESEvidence(layout58.bytes, layout58.inspection), true);

  // Mismatched active-queue offset between lockactive (+0x59c) and resetactive (+0x5bc) fails closed.
  const mismatchedQueue = makeSyntheticLegacyActivePE({
    lockQueue: '9c05',
    resetQueue: 'bc05',
  });
  assert.equal(
    nativeMidActiveFESEvidence(mismatchedQueue.bytes, mismatchedQueue.inspection),
    false,
  );

  // Missing lockactive head (as in 2.5.3.19) fails closed.
  const noLockHead = makeSyntheticLegacyActivePE({ includeLockHead: false });
  assert.equal(nativeMidActiveFESEvidence(noLockHead.bytes, noLockHead.inspection), false);

  // Drifted lock field offset in tick case 22 fails closed.
  const driftedLock = makeSyntheticLegacyActivePE({ lockFieldOff: 'a0030000' });
  assert.equal(nativeMidActiveFESEvidence(driftedLock.bytes, driftedLock.inspection), false);
});

test('Bug #2: dynamic 2.6.1.39-era Family 4 ABI threads structural activeFes proof cleanly', (t) => {
  t.after(() => clearDynamicABIs());
  const makeDynamic39 = (shaByte, activeFes) =>
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.39',
      executableSha256: shaByte.repeat(32),
      anchors: {
        mainCount: 884,
        blockSizes: [4264, 56, 28, 12],
        systemVoiceRows: 48,
        systemVoiceQueryWordIndex: -3277,
        features: {
          string8: false,
          freeType: false,
          m2Plane: false,
          redirectHeads: false,
        },
        soundFirst: 170,
        drawEnable: 264,
        particleTaskMessageStart: 292,
        controlFirst: 355,
        scriptNotifications: { 570: 413, 571: 416, 572: 415 },
        textCp932First: 420,
        screenMosaicFirst: 455,
        hasUtf8FromCP932At1063: false,
        midEmote: {
          driver: false,
          mainSlots: [],
          voiceSelector: false,
          pathIndex: false,
          soundQueries: false,
          history: false,
          activeFes,
        },
      },
    });

  const proved = makeDynamic39('3a', true);
  assert.ok(proved);
  assert.equal(
    lookupFESCommonHead(proved.fes.commonHeads, bytesOf('lockactive')).entry.dispatchBinding,
    'active-lock-int32',
  );
  assert.equal(
    lookupFESCommonHead(proved.fes.commonHeads, bytesOf('resetactive')).entry.dispatchBinding,
    'active-reference-null',
  );

  const unproved = makeDynamic39('3b', false);
  assert.ok(unproved);
  assert.equal(
    lookupFESCommonHead(unproved.fes.commonHeads, bytesOf('lockactive')).entry.dispatchBinding,
    null,
  );
});

test('Bug #4: harukaze-engine-2.6.1.68 declares controlResources.kinds [40, 41, 42], includes getsndconfex/setsndconfex, and creates SCROLL/SCROLL2/SLIDER controls', async (t) => {
  const profile = 'harukaze-engine-2.6.1.68';
  assert.deepEqual(nativeABI(profile).fes.controlResources.kinds, [40, 41, 42]);
  assert.deepEqual(nativeABIBehavior(profile, 'fes.controlResources').kinds, [40, 41, 42]);
  assert.deepEqual(nativeABI('bokutomo-engine-2.6.1.67').fes.controlResources.kinds, [40, 41, 42]);

  assert.equal(
    lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytesOf('getsndconfex')).kind,
    'present',
  );
  assert.equal(
    lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytesOf('setsndconfex')).kind,
    'present',
  );
  assert.equal(
    lookupFESCommonHead(
      nativeABI('bokutomo-engine-2.6.1.67').fes.commonHeads,
      bytesOf('getsndconfex'),
    ).kind,
    'absent',
  );

  assert.equal(mapABIMessage(profile, 'control', 'raw', 353, 40), 343);
  assert.equal(mapABIMessage(profile, 'control', 'raw', 368, 41), 358);
  assert.equal(mapABIMessage(profile, 'control', 'raw', 359, 42), 349);

  const world = await dataWorld(profile, {});
  t.after(async () => {
    await world.close({ flushFiles: false });
  });
  const soundXml =
    '<?xml version="1.0" encoding="Shift_JIS"?><document>' +
    '<MASTER><volume>80</volume><play>1</play><sysplay>1</sysplay><mute>0</mute></MASTER>' +
    '</document>';
  world.fesSoundConfiguration.soundConfiguration = new NativeSoundConfiguration({
    profile,
    document: parseNativeXML(bytesOf(soundXml), nativeABI(profile).xmlEncoding),
    loaded: true,
    filename: 'soundconf.xml',
  });
  assert.equal(world.fesSoundConfiguration.get(['volume', 'master']), 80);
  assert.equal(world.fesSoundConfiguration.set(['volume', 'master'], 55), true);
  assert.equal(world.fesSoundConfiguration.get(['volume', 'master']), 55);

  for (const kind of [40, 41, 42]) {
    const id = await world.objects.create({ kind, parent: world.main.id });
    assert.equal(world.objects.objects.get(id).kind, kind);
    await world.objects.release(id);
  }
});

test('Bug #2 follow-up: 2.6.1.63 and 2.6.1.67 families declare imageCompositeBlendTypes and imageOwnerBlendTypes 0..5', async (t) => {
  for (const profile of [
    'grisaia2-jp-engine-2.6.1.37',
    'futsuuno-engine-2.6.1.39',
    'grisaia3-jp-engine-2.6.1.58',
    'rebellions-jp-engine-2.6.1.63',
    'bokutomo-engine-2.6.1.67',
    'harukaze-engine-2.6.1.68',
  ]) {
    const abi = nativeABI(profile);
    assert.deepEqual(abi.graphics.imageCompositeBlendTypes, [0, 1, 2, 3, 4, 5], profile);
    assert.deepEqual(abi.graphics.imageOwnerBlendTypes, [0, 1, 2, 3, 4, 5], profile);
  }

  // Minimal 3x2 32-bit HG3 with cptype=2 (additive blendType=2).
  const hg3Blend2 = Buffer.from(
    'SEctMwwAAAAAAwAAAAAAAAAAAABzdGRpbmZvADgAAAAoAAAAAwAAAAIAAAAgAAAAAAAAAAAAAAADAAAAAgAAAAEAAAAAAAAAAAAAAGltZzAwMDAAXQAAAE0AAAAAAAAAAgAAACAAAAAXAAAAFQAAAA0AAAB4nOM+cEAzVdX83y+mc/zGjw+av9TIcjhwwAEAfgUK1nicY+RgYK4xPCDOXLOTIR4AEM8DKGNwdHlwZQAAAAAAAAQAAAACAAAA',
    'base64',
  );
  const world = await dataWorld('futsuuno-engine-2.6.1.39', {
    'cd01_1.hg3': hg3Blend2,
    'cd01_01.hg3': hg3Blend2,
  });
  t.after(async () => {
    await world.close({ flushFiles: false });
  });
  const call = (id, args) =>
    world.runtime.native('main', id, args, world.main.machine, world.main, world.runtime.scheduler);
  world.main.machine.writeString('cd01_01.hg3', 128);
  world.main.machine.writeString('cd01,1,1.hg3', 192);

  // Selector composition (main:0x1cc -> image-composite.mjs) succeeds with 32-bit cptype=2 HG3 on 2.6.1.39.
  const composed = await call(0x1cc, [192]);
  assert.equal(composed.control, 1);
  assert.ok(composed.value > 0);
  await world.graphics.images.release(composed.value);

  // Image-owner blend (0x2de) succeeds with blendType=2 and still rejects out-of-range blendType=6.
  const srcOwner = (await call(0x2c6, [128])).value;
  const dstOwner = (await call(0x2dd, [3, 2])).value;
  assert.ok(srcOwner > 0 && dstOwner > 0);
  const srcBitmap = world.graphics.images.get(world.imageOwners.get(srcOwner).bitmap);
  assert.equal(srcBitmap.state.blendType, 2);
  const blendReply = await call(0x2de, [srcOwner, 0, 0, 3, 2, dstOwner, 0, 0, 255, 0]);
  assert.equal(blendReply.control, 2);

  srcBitmap.state.blendType = 6;
  await assert.rejects(
    () => call(0x2de, [srcOwner, 0, 0, 3, 2, dstOwner, 0, 0, 255, 0]),
    /reviewed scalar pixel format/,
  );
});

test('Bug #3 ABI flag: utf8CrBreaksLine is true on 2.6.1.80+ and dynamic >= 2.6.1.80, false on 2.6.1.76', (t) => {
  t.after(() => clearDynamicABIs());
  for (const profile of [
    'island-engine-2.6.1.80',
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
    'amakano2-plus-engine-2.6.1.92',
  ])
    assert.equal(nativeABI(profile).text.utf8CrBreaksLine, true, profile);

  for (const profile of [
    'nekopara-vol3-engine-2.6.1.76',
    'sdk-4.01-engine-2.6.1.74',
    'amakano-engine-2.6.1.73',
    'harukaze-engine-2.6.1.68',
  ])
    assert.equal(Boolean(nativeABI(profile).text.utf8CrBreaksLine), false, profile);

  const makeModernDynamic = (engineVersion, mainCount, shaByte) =>
    deriveRuntimeNativeABI({
      engineVersion,
      executableSha256: shaByte.repeat(32),
      anchors: {
        mainCount,
        blockSizes: [5628, 72, 32, 12],
        systemVoiceRows: 48,
        systemVoiceQueryWordIndex: -4200,
        features: {
          string8: true,
          freeType: true,
          m2Plane: true,
          redirectHeads: true,
        },
        soundFirst: 181,
        drawEnable: 286,
        particleTaskMessageStart: 314,
        controlFirst: 377,
        scriptNotifications: { 570: 440, 571: 443, 572: 442 },
        textCp932First: 449,
        screenMosaicFirst: 486,
        hasUtf8FromCP932At1063: mainCount > 1063,
        midEmote: null,
      },
    });

  assert.equal(Boolean(makeModernDynamic('2.6.1.76', 1055, '76').text.utf8CrBreaksLine), false);
  assert.equal(makeModernDynamic('2.6.1.80', 1065, '80').text.utf8CrBreaksLine, true);
  assert.equal(makeModernDynamic('2.6.1.90', 1080, '90').text.utf8CrBreaksLine, true);
  assert.equal(makeModernDynamic('2.6.1.78', 1065, '78').text.utf8CrBreaksLine, true);

  // validateABI enforces optional boolean type for abi.text.utf8CrBreaksLine.
  const validFalse = structuredClone(nativeABI('island-engine-2.6.1.80'));
  validFalse.text.utf8CrBreaksLine = false;
  assert.strictEqual(validateABI(validFalse), validFalse);

  for (const bad of [1, 'true', null]) {
    const invalid = structuredClone(nativeABI('island-engine-2.6.1.80'));
    invalid.text.utf8CrBreaksLine = bad;
    assert.throws(() => validateABI(invalid), /UTF-8 CR line-break/);
  }
});

test('Bug #5 ABI semantics: main slot 1062 (0x426) is language.expandPlaceholder(mode, char* inOutBuf)', (t) => {
  t.after(() => clearDynamicABIs());
  for (const profile of [
    'island-engine-2.6.1.80',
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
    'amakano2-plus-engine-2.6.1.92',
  ]) {
    const abi = nativeABI(profile);
    const entry = abi.tables.main.entries[1062];
    assert.equal(entry.status, 'recovered', profile);
    assert.equal(entry.name, 'language.expandPlaceholder', profile);
    assert.equal(entry.family, 'language', profile);
    assert.equal(entry.evidence, 'reviewed-pe-2.6.1.80-92-language-expand-placeholder', profile);
    assert.deepEqual(entry.observedArgumentWords, [2], profile);
    assert.equal(entry.signature.argumentWords, 2, profile);
    assert.deepEqual(entry.signature.controlCodes, [2], profile);
    assert.equal(entry.signature.resultWritten, false, profile);
    assert.deepEqual(entry.signature.result, { description: 'void', kind: 'void' }, profile);
    assert.equal(entry.signature.parameters.length, 2, profile);
    assert.equal(entry.signature.parameters[0].name, 'mode', profile);
    assert.deepEqual(
      entry.signature.parameters[0].type,
      { bits: 32, kind: 'integer', signed: true },
      profile,
    );
    assert.equal(entry.signature.parameters[1].name, 'inOutBuf', profile);
    assert.deepEqual(
      entry.signature.parameters[1].type,
      {
        addressSpace: 'vm',
        direction: 'inout',
        kind: 'pointer',
        target: {
          bits: 8,
          encoding: 'bytes',
          kind: 'character',
        },
      },
      profile,
    );
    validateNativeSignature(entry.signature);
    validateABI(structuredClone(abi));
  }
});

test('FES restoreEventContext ABI policy is false on <= 2.6.1.14 / 2.5.x and true/default on >= 2.6.1.18', (t) => {
  t.after(() => clearDynamicABIs());
  assert.equal(nativeABI('utatemeguri-engine-2.5.3.19').fes.restoreEventContext, false);
  for (const profile of [
    'grisaia-jp-engine-2.6.1.23',
    'rebellions-jp-engine-2.6.1.63',
    'sdk-4.01-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'amakano2-plus-engine-2.6.1.92',
  ])
    assert.notEqual(nativeABI(profile).fes.restoreEventContext, false, profile);

  const makeLegacy23 = (engineVersion, mainCount, shaByte) =>
    deriveRuntimeNativeABI({
      engineVersion,
      executableSha256: shaByte.repeat(32),
      anchors: {
        mainCount,
        blockSizes: [2856, 56, 28, 12],
        systemVoiceRows: 32,
        systemVoiceQueryWordIndex: -3211,
        features: {
          string8: false,
          freeType: false,
          m2Plane: false,
          redirectHeads: false,
        },
        soundFirst: 162,
        drawEnable: 232,
        particleTaskMessageStart: 277,
        controlFirst: 353,
        scriptNotifications: { 570: 383, 571: 386, 572: 385 },
        textCp932First: 390,
        screenMosaicFirst: 447,
        legacy23DisplayLogLimitSlot: 0x2fe,
      },
    });

  assert.equal(makeLegacy23('2.6.1.14', 770, '14').fes.restoreEventContext, false);
  assert.notEqual(makeLegacy23('2.6.1.18', 845, '18').fes.restoreEventContext, false);

  for (const bad of [1, 'false', null]) {
    const invalid = structuredClone(nativeABI('utatemeguri-engine-2.5.3.19'));
    invalid.fes.restoreEventContext = bad;
    assert.throws(() => validateABI(invalid), /event context restore/);
  }
});
