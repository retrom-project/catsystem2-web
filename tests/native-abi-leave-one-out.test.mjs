// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATIVE_ABIS,
  clearDynamicABIs,
  deriveRuntimeNativeABI,
  nativeABI,
  runtimeNativeABIObservation,
  validateABI,
} from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { NativeABIObservations } from '../src/native/abi/observation.mjs';
import { extractRuntimeNativeAnchors, readEngineVersion } from '../src/native/profile.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';

function syntheticSha(index) {
  return `f0${index.toString(16).padStart(2, '0')}`.repeat(16);
}

// Representative builds spanning all 5 dynamic PE anchor families (2.5.3.19 through 2.6.1.92).
const LEAVE_ONE_OUT_CASES = [
  // Family 5: Legacy 52-byte (2.5.x)
  {
    profile: 'utatemeguri-engine-2.5.3.19',
    version: '2.5.3.19',
    mainCount: 704,
    blockSizes: [2856, 52, 28],
    systemVoiceRows: 32,
    sysIdx: -2959,
    soundFirst: 165,
    drawEnable: 257,
    particleFirst: 278,
    controlFirst: 325,
    notify: { 570: 383, 571: 386, 572: 385 },
    textCp932First: 390,
    screenMosaicFirst: 403,
    utf8Marker: false,
    markers: [],
    checkAreaCanonical: [257, 258, 273],
    checkScreenCanonical: [377, 388, 516, 522],
  },
  // Family 4A: Legacy 56-byte (2.6.1.23)
  {
    profile: 'grisaia-jp-engine-2.6.1.23',
    version: '2.6.1.23',
    mainCount: 869,
    blockSizes: [2856, 56, 28],
    systemVoiceRows: 32,
    sysIdx: -2555,
    soundFirst: 168,
    drawEnable: 260,
    particleFirst: 286,
    controlFirst: 342,
    notify: { 570: 400, 571: 403, 572: 402 },
    textCp932First: 407,
    screenMosaicFirst: 438,
    utf8Marker: false,
    markers: [],
    checkAreaCanonical: [257, 258, 273],
    checkScreenCanonical: [377, 388, 516, 522],
  },
  // Family 4B: Legacy 56-byte (2.6.1.37, 32 voices)
  {
    profile: 'grisaia2-jp-engine-2.6.1.37',
    version: '2.6.1.37',
    mainCount: 882,
    blockSizes: [2856, 56, 28],
    systemVoiceRows: 32,
    sysIdx: -2797,
    soundFirst: 170,
    drawEnable: 264,
    particleFirst: 293,
    controlFirst: 353,
    notify: { 570: 411, 571: 414, 572: 413 },
    textCp932First: 418,
    screenMosaicFirst: 453,
    utf8Marker: false,
    markers: [],
    checkAreaCanonical: [257, 260, 278],
    checkScreenCanonical: [377, 388, 516, 523],
  },
  // Family 4B: Legacy 56-byte (2.6.1.39, 48 compact voices)
  {
    profile: 'futsuuno-engine-2.6.1.39',
    version: '2.6.1.39',
    mainCount: 884,
    blockSizes: [4264, 56, 28],
    systemVoiceRows: 48,
    sysIdx: -3277,
    soundFirst: 170,
    drawEnable: 264,
    particleFirst: 293,
    controlFirst: 355,
    notify: { 570: 413, 571: 416, 572: 415 },
    textCp932First: 420,
    screenMosaicFirst: 455,
    utf8Marker: false,
    markers: [],
    checkAreaCanonical: [257, 260, 278],
    checkScreenCanonical: [377, 388, 516, 523],
  },
  // Family 4B: Legacy 56-byte (2.6.1.58, 5628-byte voices)
  {
    profile: 'grisaia3-jp-engine-2.6.1.58',
    version: '2.6.1.58',
    mainCount: 935,
    blockSizes: [5628, 56, 28],
    systemVoiceRows: 48,
    sysIdx: -4198,
    soundFirst: 170,
    drawEnable: 269,
    particleFirst: 298,
    controlFirst: 360,
    notify: { 570: 418, 571: 421, 572: 420 },
    textCp932First: 425,
    screenMosaicFirst: 461,
    utf8Marker: false,
    markers: [],
    checkAreaCanonical: [257, 260, 278],
    checkScreenCanonical: [377, 388, 516, 523],
  },
  // Family 3A: Mid-era FreeType 60-byte (2.6.1.63)
  {
    profile: 'rebellions-jp-engine-2.6.1.63',
    version: '2.6.1.63',
    mainCount: 938,
    blockSizes: [5628, 60, 28],
    systemVoiceRows: 48,
    sysIdx: -4425,
    soundFirst: 175,
    drawEnable: 274,
    particleFirst: 303,
    controlFirst: 365,
    notify: { 570: 423, 571: 426, 572: 425 },
    textCp932First: 430,
    screenMosaicFirst: 466,
    utf8Marker: false,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 260, 278],
    checkScreenCanonical: [377, 388, 516, 523],
  },
  // Family 3B: Mid-era FreeType 60-byte (2.6.1.67)
  {
    profile: 'bokutomo-engine-2.6.1.67',
    version: '2.6.1.67',
    mainCount: 938,
    blockSizes: [5628, 60, 28],
    systemVoiceRows: 48,
    sysIdx: -4426,
    soundFirst: 176,
    drawEnable: 275,
    particleFirst: 304,
    controlFirst: 366,
    notify: { 570: 424, 571: 427, 572: 426 },
    textCp932First: 431,
    screenMosaicFirst: 468,
    utf8Marker: false,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 260, 275],
    checkScreenCanonical: [377, 388, 516, 523],
  },
  // Family 2: Modern CP932 / SDK-4.01 (2.6.1.74)
  {
    profile: 'sdk-4.01-engine-2.6.1.74',
    version: '2.6.1.74',
    mainCount: 1009,
    blockSizes: [5628, 60, 28],
    systemVoiceRows: 48,
    sysIdx: null,
    soundFirst: 179,
    drawEnable: 281,
    particleFirst: 310,
    controlFirst: 372,
    notify: { 570: 437, 571: 440, 572: 439 },
    textCp932First: 444,
    screenMosaicFirst: 481,
    utf8Marker: false,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 278],
    checkScreenCanonical: [377, 395, 516, 523],
  },
  // Family 1A: Modern UTF-8 (2.6.1.76)
  {
    profile: 'nekopara-vol3-engine-2.6.1.76',
    version: '2.6.1.76',
    mainCount: 1055,
    blockSizes: [5628, 72, 32],
    systemVoiceRows: 48,
    sysIdx: null,
    soundFirst: 181,
    drawEnable: 286,
    particleFirst: 315,
    controlFirst: 377,
    notify: { 570: 442, 571: 445, 572: 444 },
    textCp932First: 449,
    screenMosaicFirst: 507,
    utf8Marker: true,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 278],
    checkScreenCanonical: [377, 395, 516, 523],
  },
  // Family 1B: Modern UTF-8 (2.6.1.80)
  {
    profile: 'island-engine-2.6.1.80',
    version: '2.6.1.80',
    mainCount: 1065,
    blockSizes: [5628, 72, 32],
    systemVoiceRows: 48,
    sysIdx: null,
    soundFirst: 181,
    drawEnable: 286,
    particleFirst: 315,
    controlFirst: 377,
    notify: { 570: 442, 571: 445, 572: 444 },
    textCp932First: 449,
    screenMosaicFirst: 507,
    utf8Marker: true,
    utf8FromCP932At1063: true,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 278],
    checkScreenCanonical: [377, 395, 516, 523],
  },
  // Family 1C: Modern UTF-8 shifted bands (2.6.1.90)
  {
    profile: 'amakano2-engine-2.6.1.90',
    version: '2.6.1.90',
    mainCount: 1080,
    blockSizes: [5628, 72, 32],
    systemVoiceRows: 48,
    sysIdx: null,
    soundFirst: 182,
    drawEnable: 292,
    particleFirst: 321,
    controlFirst: 383,
    notify: { 570: 448, 571: 451, 572: 450 },
    textCp932First: 455,
    screenMosaicFirst: 516,
    utf8Marker: true,
    utf8FromCP932At1063: true,
    markers: ['FreeType'],
    checkAreaCanonical: [257, 278],
    checkScreenCanonical: [377, 395, 516, 523],
  },
  // Family 1D: Modern UTF-8 shifted bands + TIPS (2.6.1.92)
  {
    profile: 'witchgarden-engine-2.6.1.92',
    version: '2.6.1.92',
    mainCount: 1087,
    blockSizes: [5628, 72, 32],
    systemVoiceRows: 48,
    sysIdx: null,
    soundFirst: 182,
    drawEnable: 292,
    particleFirst: 321,
    controlFirst: 383,
    notify: { 570: 448, 571: 451, 572: 450 },
    textCp932First: 455,
    screenMosaicFirst: 516,
    utf8Marker: true,
    utf8FromCP932At1063: true,
    markers: ['FreeType', 'TIPS'],
    checkAreaCanonical: [257, 278],
    checkScreenCanonical: [377, 395, 516, 523],
  },
];

function buildCasePE(spec) {
  const queryDisp = spec.sysIdx !== null ? 0x2000 : null;
  const sysplayDisp = spec.sysIdx !== null ? 0x2000 - spec.sysIdx * 4 : null;
  return structuredTestPE({
    version: spec.version,
    mainCount: spec.mainCount,
    blockSizes: spec.blockSizes,
    scriptNotify570: spec.notify[570],
    utf8Marker: spec.utf8Marker,
    markers: spec.markers,
    systemVoiceRows: spec.systemVoiceRows,
    sysplayDisp,
    queryDisp,
    utf8FromCP932At1063: Boolean(spec.utf8FromCP932At1063),
    slotImmediates: {
      156: spec.soundFirst,
      262: spec.drawEnable,
      272: spec.particleFirst,
      520: spec.controlFirst,
      571: spec.notify[571],
      572: spec.notify[572],
      611: spec.textCp932First,
      690: spec.screenMosaicFirst,
    },
  });
}

test('Leave-One-Out synthetic PE32 cross-validation agrees 100% with static profiles across all 5 anchor families (2.5.3.19..2.6.1.92)', (t) => {
  t.after(() => clearDynamicABIs());

  for (let i = 0; i < LEAVE_ONE_OUT_CASES.length; i++) {
    const spec = LEAVE_ONE_OUT_CASES[i];
    const staticABI = NATIVE_ABIS[spec.profile];
    assert.ok(staticABI, `expected static profile ${spec.profile}`);

    const peBytes = buildCasePE(spec);
    assert.equal(readEngineVersion(peBytes), spec.version, `${spec.profile}: PE version resource`);

    const anchors = extractRuntimeNativeAnchors(peBytes);
    assert.ok(anchors, `${spec.profile}: extractRuntimeNativeAnchors must succeed on valid PE32`);
    assert.equal(anchors.mainCount, spec.mainCount);
    assert.deepEqual(anchors.blockSizes, [...spec.blockSizes, 12]);
    assert.equal(anchors.soundFirst, spec.soundFirst);
    assert.equal(anchors.drawEnable, spec.drawEnable);
    assert.equal(anchors.controlFirst, spec.controlFirst);
    assert.equal(anchors.textCp932First, spec.textCp932First);
    assert.equal(anchors.screenMosaicFirst, spec.screenMosaicFirst);

    const sha = syntheticSha(i + 1);
    const derived = deriveRuntimeNativeABI({
      engineVersion: spec.version,
      executableSha256: sha,
      anchors,
    });
    assert.ok(derived, `${spec.profile}: deriveRuntimeNativeABI must derive a valid dynamic ABI`);
    assert.doesNotThrow(() => validateABI(derived), `${spec.profile}: derived ABI validates`);
    assert.equal(
      runtimeNativeABIObservation(derived.profile)?.route,
      'dynamic',
      `${spec.profile}: observation route must be dynamic`,
    );
    assert.equal(nativeABI(derived.profile), derived);

    // 1. Table dimensions & version identity.
    assert.equal(derived.engineVersion, staticABI.engineVersion);
    assert.equal(derived.tables.main.count, staticABI.tables.main.count);
    assert.equal(derived.tables.generic.count, staticABI.tables.generic.count);
    assert.equal(derived.tables['particle-v1'].count, staticABI.tables['particle-v1'].count);
    assert.equal(derived.tables['particle-v2'].count, staticABI.tables['particle-v2'].count);

    // 2. Configuration block & text layout offsets.
    assert.deepEqual(derived.configuration.blockSizes, staticABI.configuration.blockSizes);
    assert.equal(
      derived.text.settingsCharacterBytes,
      staticABI.text.settingsCharacterBytes,
      `${spec.profile}: settingsCharacterBytes`,
    );
    assert.equal(
      derived.text.configurationLayout.encoding,
      staticABI.text.configurationLayout.encoding,
    );
    assert.equal(
      derived.text.configurationLayout.fontBytes,
      staticABI.text.configurationLayout.fontBytes,
    );
    assert.equal(
      derived.text.configurationLayout.keyNameBytes,
      staticABI.text.configurationLayout.keyNameBytes,
    );
    assert.equal(
      derived.text.configurationLayout.keyStride,
      staticABI.text.configurationLayout.keyStride,
    );
    assert.equal(derived.text.configurationLayout.bytes, staticABI.text.configurationLayout.bytes);
    assert.equal(
      Boolean(derived.capabilities.utf8Text),
      Boolean(staticABI.capabilities.utf8Text),
      `${spec.profile}: utf8Text capability`,
    );
    if (spec.sysIdx !== null) {
      assert.equal(
        derived.configuration.systemVoiceQueryWordIndex,
        staticABI.configuration.systemVoiceQueryWordIndex,
        `${spec.profile}: systemVoiceQueryWordIndex`,
      );
    }

    // 3. Message bands (sound, particle, text, notifications, area, screen).
    assert.equal(derived.sound.firstMessage, staticABI.sound.firstMessage);
    if (staticABI.particle.taskMessageStart !== undefined) {
      assert.equal(derived.particle.taskMessageStart, staticABI.particle.taskMessageStart);
    }
    assert.equal(
      derived.text.resourceMessages.first.cp932,
      staticABI.text.resourceMessages.first.cp932,
    );
    if (staticABI.messages.scriptNotifications) {
      assert.deepEqual(
        derived.messages.scriptNotifications,
        staticABI.messages.scriptNotifications,
        `${spec.profile}: scriptNotifications`,
      );
    }
    for (const msg of spec.checkAreaCanonical) {
      assert.equal(
        mapABIMessage(derived.profile, 'area', 'raw', msg),
        mapABIMessage(staticABI.profile, 'area', 'raw', msg),
        `${spec.profile}: area message ${msg} mapping`,
      );
    }
    for (const msg of spec.checkScreenCanonical) {
      assert.equal(
        mapABIMessage(derived.profile, 'screen', 'raw', msg),
        mapABIMessage(staticABI.profile, 'screen', 'raw', msg),
        `${spec.profile}: screen message ${msg} mapping`,
      );
    }

    // 4. Core recovered main-table semantics agreement & fail-closed guard preservation.
    let sharedRecovered = 0;
    for (let slot = 0; slot < staticABI.tables.main.count; slot++) {
      const staticEntry = staticABI.tables.main.entries[slot];
      const derivedEntry = derived.tables.main.entries[slot];
      assert.ok(derivedEntry, `${spec.profile}: missing derived main slot ${slot}`);
      if (staticEntry.status === 'unknown') {
        assert.notEqual(
          derivedEntry.status,
          'recovered',
          `${spec.profile}: static unknown slot ${slot} must never be silently promoted to recovered`,
        );
      }
      if (staticEntry.status === 'recovered' && derivedEntry.status === 'recovered') {
        sharedRecovered++;
        assert.equal(derivedEntry.name, staticEntry.name, `${spec.profile}: slot ${slot} name`);
        assert.equal(
          derivedEntry.canonicalID ?? slot,
          staticEntry.canonicalID ?? slot,
          `${spec.profile}: slot ${slot} canonicalID`,
        );
        assert.equal(
          derivedEntry.signature.argumentWords,
          staticEntry.signature.argumentWords,
          `${spec.profile}: slot ${slot} argumentWords`,
        );
        assert.deepEqual(
          derivedEntry.controlCodes,
          staticEntry.controlCodes,
          `${spec.profile}: slot ${slot} controlCodes`,
        );
      }
    }
    assert.ok(
      sharedRecovered >= 600,
      `${spec.profile}: expected broad recovered slot overlap (got ${sharedRecovered})`,
    );
  }
});

test('Leave-One-Out fail-fast gate rejects packed, corrupted, truncated, and anchor-drifted PE32 inputs', (t) => {
  t.after(() => clearDynamicABIs());
  const validSpec = LEAVE_ONE_OUT_CASES.find((c) => c.profile === 'sdk-4.01-engine-2.6.1.74');
  const validPE = buildCasePE(validSpec);

  // 1. Packed / wrapper section names must fail closed.
  for (const wrapperName of ['.bind', '.enigma1', '.vmp0', 'UPX0', '.adata']) {
    const wrapped = structuredTestPE({
      version: validSpec.version,
      mainCount: validSpec.mainCount,
      blockSizes: validSpec.blockSizes,
      scriptNotify570: validSpec.notify[570],
      wrapperName,
      slotImmediates: {
        156: validSpec.soundFirst,
        262: validSpec.drawEnable,
        272: validSpec.particleFirst,
        520: validSpec.controlFirst,
        571: validSpec.notify[571],
        572: validSpec.notify[572],
        611: validSpec.textCp932First,
        690: validSpec.screenMosaicFirst,
      },
    });
    assert.equal(
      extractRuntimeNativeAnchors(wrapped),
      null,
      `wrapped section ${wrapperName} must fail closed`,
    );
  }

  // 2. Corrupted PE headers / truncated binaries must return null cleanly without wrong offsets.
  const badMZ = validPE.slice();
  badMZ[0] = 0x00;
  assert.equal(extractRuntimeNativeAnchors(badMZ), null);

  const badPESig = validPE.slice();
  badPESig[0x80] = 0x58;
  assert.equal(extractRuntimeNativeAnchors(badPESig), null);

  const pe32Plus = validPE.slice();
  new DataView(pe32Plus.buffer).setUint16(0x80 + 24, 0x20b, true);
  assert.equal(extractRuntimeNativeAnchors(pe32Plus), null);

  assert.equal(extractRuntimeNativeAnchors(validPE.subarray(0, 128)), null);
  assert.equal(extractRuntimeNativeAnchors(new Uint8Array(0)), null);

  // 3. Undersized main dispatch table (< 600 slots) fails closed.
  const tinyTable = structuredTestPE({
    version: validSpec.version,
    mainCount: 400,
    blockSizes: validSpec.blockSizes,
  });
  assert.equal(extractRuntimeNativeAnchors(tinyTable), null);

  // 4. Tampered configuration blockSizes / systemVoiceRows mismatch / drifted message anchors fail closed.
  const validAnchors = extractRuntimeNativeAnchors(validPE);
  assert.ok(validAnchors);

  // Tampered blockSizes[1] (invalid message config size).
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.74',
      executableSha256: syntheticSha(90),
      anchors: { ...validAnchors, blockSizes: [5628, 68, 28, 12] },
    }),
    null,
    'unreviewed blockSizes[1]=68 must fail closed',
  );

  // Tampered blockSizes[3] !== 12.
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.74',
      executableSha256: syntheticSha(91),
      anchors: { ...validAnchors, blockSizes: [5628, 60, 28, 16] },
    }),
    null,
    'invalid blockSizes[3]=16 must fail closed',
  );

  // Inconsistent Modern CP932 soundFirst drift outside mid-era band fails closed.
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.74',
      executableSha256: syntheticSha(92),
      anchors: { ...validAnchors, soundFirst: validAnchors.soundFirst + 3 },
    }),
    null,
    'uncorroborated Modern CP932 soundFirst drift must fail closed',
  );

  // Out-of-bounds Modern UTF-8 controlFirst / textCp932First fail closed.
  const utf8Spec = LEAVE_ONE_OUT_CASES.find((c) => c.profile === 'nekopara-vol3-engine-2.6.1.76');
  const utf8Anchors = extractRuntimeNativeAnchors(buildCasePE(utf8Spec));
  assert.ok(utf8Anchors);
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: syntheticSha(93),
      anchors: { ...utf8Anchors, controlFirst: 410 },
    }),
    null,
    'out-of-range Modern UTF-8 controlFirst must fail closed',
  );
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: syntheticSha(97),
      anchors: { ...utf8Anchors, textCp932First: 490 },
    }),
    null,
    'out-of-range Modern UTF-8 textCp932First must fail closed',
  );

  // Subtle uncorroborated single-anchor drift must NOT guess a band shift and must
  // surface as an explicit conflicting-anchor observation in NativeABIObservations.
  const observeSlot = (abi, slotId) => {
    const obs = new NativeABIObservations(abi, runtimeNativeABIObservation(abi.profile));
    const machine = { pc: 0, debug: { file: 'synthetic.kcs', line: 1, sourceInitialized: true } };
    const task = { id: 1, name: 'synthetic.kcs', machine };
    const scheduler = { tasks: new Map([[1, task]]) };
    const entry = abi.tables.main.entries[slotId];
    return obs.begin('main', entry, machine, task, scheduler, { pc: 0, id: slotId }, {});
  };

  const driftedControl = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.76',
    executableSha256: syntheticSha(98),
    anchors: { ...utf8Anchors, controlFirst: utf8Anchors.controlFirst + 3 },
  });
  assert.ok(driftedControl);
  assert.equal(
    mapABIMessage(driftedControl.profile, 'screen', 'raw', 377),
    377,
    'uncorroborated single-anchor controlFirst drift must not guess a shifted midDelta',
  );
  const controlRecord = observeSlot(driftedControl, 520);
  assert.equal(controlRecord.wouldBlock, true);
  assert.ok(controlRecord.reasons.includes('conflicting-anchor'));
  assert.deepEqual(
    controlRecord.evidence.anchors.filter((a) => a.status === 'conflict').map((a) => a.name),
    ['controlFirst'],
  );

  const driftedText = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.76',
    executableSha256: syntheticSha(99),
    anchors: { ...utf8Anchors, textCp932First: utf8Anchors.textCp932First + 2 },
  });
  assert.ok(driftedText);
  assert.equal(
    driftedText.text.resourceMessages.first.cp932,
    449,
    'uncorroborated single-anchor textCp932First drift must not guess a shifted midDelta',
  );
  const textRecord = observeSlot(driftedText, 611);
  assert.equal(textRecord.wouldBlock, true);
  assert.ok(textRecord.reasons.includes('conflicting-anchor'));
  assert.deepEqual(
    textRecord.evidence.anchors.filter((a) => a.status === 'conflict').map((a) => a.name),
    ['textCp932First'],
  );

  // Version/layout contradiction: 2.5.x blockSizes[1]=52 under 2.6.1.76 engineVersion.
  const anchors25 = extractRuntimeNativeAnchors(buildCasePE(LEAVE_ONE_OUT_CASES[0]));
  assert.ok(anchors25);
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: syntheticSha(94),
      anchors: anchors25,
    }),
    null,
    '52-byte 2.5.x layout under 2.6.1.76 version must fail closed',
  );

  // systemVoiceRows mismatch on 2.5.3.19 (expects 32, tampered to 48).
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.5.3.19',
      executableSha256: syntheticSha(95),
      anchors: { ...anchors25, systemVoiceRows: 48 },
    }),
    null,
    'mismatched systemVoiceRows on 2.5.3.19 must fail closed',
  );

  // Unsupported major engine version & malformed SHA-256 fail closed.
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '3.0.0.1',
      executableSha256: syntheticSha(96),
      anchors: validAnchors,
    }),
    null,
  );
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.74',
      executableSha256: 'not-a-sha256',
      anchors: validAnchors,
    }),
    null,
  );
});
