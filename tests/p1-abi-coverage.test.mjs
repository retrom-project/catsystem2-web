// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nativeABI,
  deriveRuntimeNativeABI,
  runtimeNativeABIObservation,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import {
  nativeMidEmoteEvidence,
  nativeEarlyTextTaskKind47Evidence,
} from '../src/native/abi/mid-emote-evidence.mjs';
import { nativeBitmapBlurPreservesBase } from '../src/native/abi/wrapper-evidence.mjs';
import {
  SCREEN_EFFECT_EXTRA_CODE,
  PLANE_EFFECT_CODE,
  EARLY_TASK_FACTORY_CODE,
  EXPANDED_SOUND_CODE,
  MID_EMOTE_CODE,
} from '../src/native/abi/mid-emote-code.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { NativeSoundConfiguration } from '../src/native/sound-config.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';
import { selectNativeProfile } from '../src/native/profile.mjs';

async function makeWorld(profile, { files = new Map(), soundXml = null } = {}) {
  const world = await dataWorld(
    profile,
    {},
    {
      storage: {
        size: async (name) => files.get(name)?.length ?? null,
        read: async (name) => files.get(name) ?? null,
        write: async (name, bytes) => {
          files.set(name, new Uint8Array(bytes));
          return true;
        },
        remove: async (name) => files.delete(name),
      },
    },
  );
  if (soundXml) {
    const doc = parseNativeXML(new TextEncoder().encode(soundXml), nativeABI(profile).xmlEncoding);
    world.runtime.services.soundConfiguration = new NativeSoundConfiguration({
      profile,
      document: doc,
      loaded: true,
      filename: 'soundconf.xml',
    });
  }
  return world;
}

/**
 * Assemble a ContractReader pattern into a synthetic image buffer at `at`,
 * substituting `@c(role)`, `@d(role)`, and `@u(role)` tokens from `values`.
 */
function emitPattern(bytes, view, vaFromRaw, at, pattern, values = {}) {
  let cursor = at;
  for (const token of pattern.split(' ')) {
    const m = /^@([cdu])\((\w+)\)$/.exec(token);
    if (m) {
      const kind = m[1],
        name = m[2],
        value = Object.hasOwn(values, name) ? values[name] : vaFromRaw(0x200);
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

function makeSyntheticPEImage(mainCount = 1000) {
  const imageBase = 0x400000;
  const size = 0x10000;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  const mainRaw = 0x8000;
  const codeStart = 0x1000;
  const codeEnd = 0x7000;
  const vaFromRaw = (raw) => (imageBase + raw) >>> 0;
  const rawFromVA = (va) => {
    const off = va - imageBase;
    return off >= 0 && off < size ? off : -1;
  };
  const isCodeVA = (va) => va >= vaFromRaw(codeStart) && va < vaFromRaw(codeEnd);
  const isImageVA = (va) => va >= imageBase && va < imageBase + size;
  const setSlot = (slot, raw) => view.setUint32(mainRaw + slot * 4, vaFromRaw(raw), true);
  // Point every slot initially at a distinct non-noop stub at codeStart.
  bytes[codeStart] = 0xc3;
  for (let i = 0; i < mainCount; i++) setSlot(i, codeStart);
  const inspection = {
    main: { va: vaFromRaw(mainRaw), rawOffset: mainRaw, count: mainCount },
    slotOffset: (slot) =>
      slot >= 0 && slot < mainCount ? rawFromVA(view.getUint32(mainRaw + slot * 4, true)) : -1,
    rawFromVA,
    vaFromRaw,
    isCodeVA,
    isImageVA,
  };
  return { bytes, view, inspection, vaFromRaw, setSlot };
}

test('P1 Task 1: 2.6.1.70 (996 slots) dynamic ABI promotes all 15 sscript.kcs slots with live handlers and channels', async (t) => {
  const abi = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.70',
    executableSha256: 'a1'.repeat(32),
    anchors: {
      mainCount: 996,
      blockSizes: [5628, 60, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3204,
      features: {
        string8: false,
        freeType: true,
        m2Plane: true,
        redirectHeads: true,
        soundConfigEx: true,
        viewport: false,
      },
      soundFirst: 179,
      drawEnable: 279,
      particleTaskMessageStart: 307,
      controlFirst: 370,
      scriptNotifications: { 570: 435, 571: 438, 572: 437 },
      textCp932First: 442,
      screenMosaicFirst: 479,
      hasUtf8FromCP932At1063: false,
      midEmote: {
        driver: false,
        soundLevels: false,
        mainSlots: [],
        voiceSelector: false,
        pathIndex: false,
        soundQueries: false,
        soundQuerySlots: Array.from({ length: 26 }, (_, i) => 938 + i),
        soundEffectiveVolumeSlots: [964, 995],
        sceneCheckpoints: true,
        canonicalHistory: true,
        canonicalScenePaths: true,
        canonicalScenePathSlots: [979, 981, 982, 993],
        screenEffectExtraBase: 383,
        planeEffect: true,
        globalFileRemoveFile: true,
        reservedMainSlots: [965, 966, 974, 975, 976],
        soundKeyQueries: [],
        history: false,
        activeFes: true,
      },
    },
  });
  assert.ok(abi);
  const expectedDeclared = [
    [964, 'sound.effectiveVolume', 1],
    [967, 'screenEffect.command3C7', 7],
    [968, 'screenEffect.command3C8', 2],
    [969, 'screenEffect.command3C9', 1],
    [970, 'screenEffect.command3CA', 1],
    [971, 'screenEffect.command3CB', 10],
    [972, 'screenEffect.command3CC', 2],
    [979, 'scene.pathExtra', 2],
    [981, 'scene.copyExtra', 2],
    [982, 'scene.lastPathIndex', 1],
    [988, 'movie.planeEffectLoad', 2],
    [989, 'movie.planeEffectBorrow', 1],
    [990, 'globalFile.removeFile', 1],
    [993, 'scene.copyPath', 2],
    [995, 'sound.effectiveVoiceVolume', 1],
  ];
  for (const [slot, name, words] of expectedDeclared) {
    const entry = abi.tables.main.entries[slot];
    assert.equal(entry.status, 'declared', `slot ${slot} declared`);
    assert.equal(entry.name, name, `slot ${slot} name`);
    assert.equal(entry.signature.argumentWords, words, `slot ${slot} arity`);
  }
  for (const slot of [965, 966, 974, 975, 976])
    assert.equal(abi.tables.main.entries[slot].status, 'reserved', `slot ${slot} reserved`);
  for (const slot of [973, 983, 984, 985, 986, 987])
    assert.equal(abi.tables.main.entries[slot].status, 'unknown', `slot ${slot} stays unknown`);

  // Screen channel includes 390..395 <-> 383..388 (offset -7 / +7) and float args.
  assert.deepEqual(
    abi.messages.channels.screen.raw.find((r) => r.min === 390),
    { min: 390, max: 395, offset: -7 },
  );
  assert.deepEqual(
    abi.messages.channels.screen.canonical.find((r) => r.min === 383),
    { min: 383, max: 388, offset: 7 },
  );
  assert.deepEqual(abi.graphics.screenEffectFloatArguments[967], [2, 3, 4, 5, 6]);
  assert.deepEqual(abi.graphics.screenEffectFloatArguments[971], [4, 5, 6, 8, 9]);

  // planeMovie channel maps 43..44 -> -2 and 87..88 -> -2.
  assert.deepEqual(abi.messages.channels.planeMovie.raw, [
    { min: 43, max: 44, offset: -2 },
    { min: 87, max: 88, offset: -2 },
  ]);
  assert.deepEqual(abi.messages.channels.planeMovie.canonical, [
    { min: 41, max: 42, offset: 2 },
    { min: 85, max: 86, offset: 2 },
  ]);

  // 2.6.1.70 (soundFirst=179 -> raw 177) verified message ranges & channels.
  assert.equal(abi.sound.firstMessage, 177);
  assert.equal(abi.sound.lastMessage, 216);
  assert.equal(abi.sound.delegateFrom, 217);
  assert.deepEqual(abi.messages.movieInput, { query: 32, gate: 141 });
  assert.equal(abi.messages.tilePlaneCommand, 44);
  assert.deepEqual(abi.messages.channels.planeMesh.raw, [
    { min: 83, max: 83, offset: -2, kinds: [2] },
  ]);
  assert.deepEqual(abi.messages.channels.planeMesh.canonical, [
    { min: 81, max: 81, offset: 2, kinds: [2] },
  ]);
  assert.deepEqual(
    abi.messages.channels.control.raw.find((r) => r.min === 64),
    { min: 64, max: 65, offset: -2, kinds: [40, 41, 42] },
  );
  assert.deepEqual(
    abi.messages.channels.sound.canonical.find((r) => r.min === 216),
    { min: 216, max: 216, offset: 2 },
  );
  assert.deepEqual(
    abi.messages.channels.sound.raw.find((r) => r.min === 218),
    { min: 218, max: 218, offset: -2 },
  );

  // Verify live NativeWorld handler wiring and execution.
  const files = new Map([['deleteme.dat', Uint8Array.of(1, 2, 3)]]);
  const soundXml =
    '<?xml version="1.0" encoding="Shift_JIS"?><document>' +
    '<MASTER><volume>80</volume><play>1</play><sysplay>1</sysplay><mute>0</mute></MASTER>' +
    '<PART><voice><head>vo_</head><mastervol>100</mastervol><volume>50</volume><voicevol>25</voicevol><mute>0</mute></voice></PART>' +
    '</document>';
  const world = await makeWorld(abi.profile, { files, soundXml });
  t.after(async () => {
    await world.close({ flushFiles: false });
    clearDynamicABIs();
  });
  const rootId = world.main.id;
  const planeId = await world.objects.create({ kind: 2, parent: rootId, name: 'plane' });
  const machine = world.main.machine;
  machine.writeString('vo_hero.ogg', 64);
  machine.writeString('deleteme.dat', 128);
  const task = world.main;

  // Every promoted declared slot is live (either registered handler or built-in runtime dispatcher).
  for (const [slot] of expectedDeclared) {
    if (!world.runtime.handlers.has(`main:${slot}`)) {
      const reply = await world.runtime.native(
        'main',
        slot,
        [0, 0].slice(0, abi.tables.main.entries[slot].signature.argumentWords),
        machine,
        task,
      );
      assert.ok(
        reply && typeof reply.control === 'number',
        `built-in live handler for main:${slot}`,
      );
    }
  }

  // Sound effective volume & voice volume
  assert.deepEqual(await world.runtime.native('main', 964, [64], machine, task), {
    control: 1,
    value: 40,
  });
  assert.deepEqual(await world.runtime.native('main', 995, [64], machine, task), {
    control: 1,
    value: 20,
  });

  // Reserved no-op plugin slots return control 2 cleanly without throwing.
  for (const slot of [965, 966, 974, 975, 976])
    assert.deepEqual(await world.runtime.native('main', slot, [0, 0], machine, task), {
      control: 2,
    });

  // Scene path slots (979, 981, 982, 993) handle null scene handles cleanly through live dispatcher.
  assert.deepEqual(await world.runtime.native('main', 979, [0, 0], machine, task), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(await world.runtime.native('main', 981, [0, 0], machine, task), { control: 2 });
  assert.deepEqual(await world.runtime.native('main', 982, [0], machine, task), {
    control: 1,
    value: 0xffffffff,
  });
  assert.deepEqual(await world.runtime.native('main', 993, [0, 0], machine, task), { control: 2 });

  // Screen effect extra slots & plane effect slots handle zero targets cleanly.
  assert.deepEqual(await world.runtime.native('main', 967, [0, 0, 0, 0, 0, 0, 0], machine, task), {
    control: 2,
  });
  assert.deepEqual(await world.runtime.native('main', 968, [0, 1], machine, task), { control: 2 });
  assert.deepEqual(await world.runtime.native('main', 969, [0], machine, task), { control: 2 });
  assert.deepEqual(await world.runtime.native('main', 970, [0], machine, task), { control: 2 });
  assert.deepEqual(
    await world.runtime.native('main', 971, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], machine, task),
    { control: 2 },
  );
  assert.deepEqual(await world.runtime.native('main', 972, [0, 1], machine, task), { control: 2 });
  assert.deepEqual(await world.runtime.native('main', 988, [0, 64], machine, task), { control: 2 });
  assert.deepEqual(await world.runtime.native('main', 989, [planeId], machine, task), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(await world.runtime.native('main', 990, [128], machine, task), { control: 2 });
  assert.equal(files.has('deleteme.dat'), false, 'globalFile.removeFile deleted target file');
  assert.equal(runtimeNativeABIObservation(abi.profile).route, 'dynamic');
});

test('P1 Task 1: 2.6.1.68 (988 slots) promotes 979/981/982 without 993 and keeps unproved slots guarded', (t) => {
  t.after(() => clearDynamicABIs());
  const abi68 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.68',
    executableSha256: 'b2'.repeat(32),
    anchors: {
      mainCount: 988,
      blockSizes: [5628, 60, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3204,
      features: {
        string8: false,
        freeType: true,
        m2Plane: true,
        redirectHeads: true,
        soundConfigEx: true,
        viewport: false,
      },
      soundFirst: 177,
      drawEnable: 276,
      particleTaskMessageStart: 304,
      controlFirst: 367,
      scriptNotifications: { 570: 432, 571: 435, 572: 434 },
      textCp932First: 439,
      screenMosaicFirst: 476,
      hasUtf8FromCP932At1063: false,
      midEmote: {
        driver: false,
        soundLevels: false,
        mainSlots: [],
        voiceSelector: false,
        pathIndex: false,
        soundQueries: false,
        soundQuerySlots: Array.from({ length: 26 }, (_, i) => 938 + i),
        soundEffectiveVolumeSlots: [964],
        canonicalHistory: true,
        canonicalScenePathSlots: [979, 981, 982],
        screenEffectExtraBase: 380,
        reservedMainSlots: [965, 966, 974, 975, 976],
        soundKeyQueries: [],
        history: false,
        activeFes: true,
      },
    },
  });
  assert.ok(abi68);
  assert.equal(abi68.tables.main.count, 988);
  for (const slot of [964, 967, 968, 969, 970, 971, 972, 979, 981, 982])
    assert.equal(abi68.tables.main.entries[slot].status, 'declared', `2.6.1.68 slot ${slot}`);
  for (const slot of [965, 966, 974, 975, 976])
    assert.equal(abi68.tables.main.entries[slot].status, 'reserved', `2.6.1.68 slot ${slot}`);
  assert.deepEqual(
    abi68.messages.channels.screen.raw.find((r) => r.min === 390),
    { min: 390, max: 395, offset: -10 },
  );
  // planeEffect not proved -> planeMovie retains base engine67 mapping (43->-2, 87->-3).
  assert.deepEqual(abi68.messages.channels.planeMovie.raw, [
    { min: 43, max: 43, offset: -2 },
    { min: 87, max: 87, offset: -3 },
  ]);

  // Fail-closed guard: screenEffectExtraBase drifting by +1 rejects 967..972 and screen 390..395.
  const drifted = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.68',
    executableSha256: 'c3'.repeat(32),
    anchors: {
      mainCount: 988,
      blockSizes: [5628, 60, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3204,
      features: {
        string8: false,
        freeType: true,
        m2Plane: true,
        redirectHeads: true,
      },
      soundFirst: 177,
      drawEnable: 276,
      particleTaskMessageStart: 304,
      controlFirst: 367,
      scriptNotifications: { 570: 432, 571: 435, 572: 434 },
      textCp932First: 439,
      screenMosaicFirst: 476,
      hasUtf8FromCP932At1063: false,
      midEmote: {
        driver: false,
        mainSlots: [],
        voiceSelector: false,
        pathIndex: false,
        soundQueries: false,
        screenEffectExtraBase: 381, // drift: expected 380
        history: false,
        activeFes: false,
      },
    },
  });
  assert.ok(drifted);
  for (const slot of [964, 965, 966, 967, 968, 969, 970, 971, 972, 974, 975, 976, 979, 981, 982])
    assert.equal(drifted.tables.main.entries[slot].status, 'unknown', `unproved slot ${slot}`);
  assert.equal(
    drifted.messages.channels.screen.raw.some((r) => r.min === 390),
    false,
  );
});

test('P1 Task 1: ContractReader binary detectors prove screenEffectExtra, planeEffect and reserved no-ops fail-closed', () => {
  const { bytes, view, inspection, vaFromRaw, setSlot } = makeSyntheticPEImage(996);
  const enc = new TextEncoder();
  const putStr = (raw, str) => {
    const b = enc.encode(str);
    bytes.set(b, raw);
    bytes[raw + b.length] = 0;
    return vaFromRaw(raw);
  };
  const cookieVA = vaFromRaw(0x9000),
    checkCookieVA = vaFromRaw(0x1100),
    formatVA = vaFromRaw(0x1200),
    formatBufVA = vaFromRaw(0x9100),
    resOwnerVA = vaFromRaw(0x9200),
    resolveVA = vaFromRaw(0x1300),
    movieTagVA = putStr(0x9300, 'movie'),
    veffTagVA = putStr(0x9310, 'veff');

  // Helper stubs inside code section
  bytes[0x1100] = 0xc3;
  bytes[0x1300] = 0xc3;
  emitPattern(bytes, view, vaFromRaw, 0x1200, MID_EMOTE_CODE.format, { _: vaFromRaw(0x1100) });

  // Slot 0 and reserved plugin slots share mov eax, 2; ret 0x10
  const noopRaw = 0x1400;
  emitPattern(bytes, view, vaFromRaw, noopRaw, 'b802000000c21000');
  for (const s of [0, 965, 966, 974, 975, 976]) setSlot(s, noopRaw);

  // Screen effect extra slots 967..972 with consecutive messages 383..388
  let cur = 0x2000;
  for (let i = 0; i < 6; i++) {
    const slot = 967 + i;
    setSlot(slot, cur);
    cur = emitPattern(bytes, view, vaFromRaw, cur, SCREEN_EFFECT_EXTRA_CODE[`main${slot}`], {
      _: checkCookieVA,
      [`screenMsg${slot}`]: 383 + i,
    });
    // Ensure @d(_) security cookie points to image data VA.
    void cookieVA;
  }

  // Plane movie & plane effect wrappers (701, 702, 988, 989)
  const planeRoles = {
    _: checkCookieVA,
    formatBuffer: formatBufVA,
    format: formatVA,
    planeEffectResources: resOwnerVA,
    planeEffectResolve: resolveVA,
    planeMovieTag: movieTagVA,
    planeEffectTag: veffTagVA,
  };
  for (const slot of [701, 702, 988, 989]) {
    setSlot(slot, cur);
    cur = emitPattern(bytes, view, vaFromRaw, cur, PLANE_EFFECT_CODE[`main${slot}`], planeRoles);
  }

  const evidence = nativeMidEmoteEvidence(bytes, inspection);
  assert.ok(evidence);
  assert.equal(evidence.screenEffectExtraBase, 383);
  assert.equal(evidence.planeEffect, true);
  assert.deepEqual(evidence.reservedMainSlots, [965, 966, 974, 975, 976]);

  // Mutating slot 972's message ID breaks consecutiveness -> screenEffectExtraBase becomes undefined.
  const brokenScreen = bytes.slice();
  const off972 = inspection.slotOffset(972);
  brokenScreen[off972 + 27] ^= 1;
  assert.equal(nativeMidEmoteEvidence(brokenScreen, inspection)?.screenEffectExtraBase, undefined);

  // Mutating "veff" literal to "vefx" rejects planeEffect.
  const brokenPlane = bytes.slice();
  brokenPlane[0x9313] = 0x78;
  assert.equal(nativeMidEmoteEvidence(brokenPlane, inspection)?.planeEffect, undefined);

  // Changing slot 974 to point to a non-noop handler excludes only 974 from reservedMainSlots.
  const brokenReserved = bytes.slice();
  new DataView(brokenReserved.buffer).setUint32(
    inspection.main.rawOffset + 974 * 4,
    vaFromRaw(0x1100),
    true,
  );
  assert.deepEqual(
    nativeMidEmoteEvidence(brokenReserved, inspection)?.reservedMainSlots,
    [965, 966, 975, 976],
  );
});

test('P1 Task 2: early 2.5.3.15/2.5.3.19/2.6.1.14/2.6.1.23 declare debugDlg and sceneList slots with live handlers', async (t) => {
  const worlds = [];
  t.after(async () => {
    for (const w of worlds) await w.close({ flushFiles: false });
    clearDynamicABIs();
  });
  // Derived 2.5.3.15 (703 slots)
  const pe15 = structuredTestPE({
    version: '2.5.3.15',
    mainCount: 703,
    blockSizes: [2856, 52, 28],
    systemVoiceRows: 32,
    scriptNotify570: 383,
    slotImmediates: {
      156: 165,
      262: 257,
      272: 278,
      520: 325,
      571: 386,
      572: 385,
      611: 390,
      690: 403,
    },
  });
  const selected15 = await selectNativeProfile({
    names: () => ['engine.exe'],
    require: async () => pe15,
  });
  // Derived 2.6.1.14 (770 slots, earlyTextTaskKind47)
  const abi14 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.14',
    executableSha256: 'd4'.repeat(32),
    anchors: {
      mainCount: 770,
      blockSizes: [2856, 56, 28, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: -3211,
      features: { string8: false, freeType: false, m2Plane: false, redirectHeads: false },
      soundFirst: 164,
      drawEnable: 256,
      particleTaskMessageStart: 277,
      controlFirst: 328,
      scriptNotifications: { 570: 386, 571: 389, 572: 388 },
      textCp932First: 393,
      screenMosaicFirst: 406,
      legacy23DisplayLogLimitSlot: 0x2fe,
      earlyTextTaskKind47: true,
      hasUtf8FromCP932At1063: false,
    },
  });
  assert.ok(abi14);
  assert.equal(abi14.text.cp932TaskKind, 47);
  assert.deepEqual(abi14.text.remainingTaskKinds, [47]);
  assert.equal(abi14.text.resourceMessages.first.nv, null);

  const profiles = [
    selected15.profile,
    'utatemeguri-engine-2.5.3.19',
    abi14.profile,
    'grisaia-jp-engine-2.6.1.23',
  ];
  const expectedSlots = [
    [279, 'debugDlg.open', 1],
    [280, 'debugDlg.setVisible', 2],
    [281, 'debugDlg.setVariableInfo', 2],
    [282, 'debugDlg.setString', 2],
    [283, 'debugDlg.clear', 1],
    [287, 'sceneList.open', 1],
    [288, 'sceneList.setVisible', 2],
  ];
  for (const profile of profiles) {
    const abi = nativeABI(profile);
    for (const [slot, name, words] of expectedSlots) {
      const entry = abi.tables.main.entries[slot];
      assert.equal(entry.status, 'declared', `${profile} slot ${slot}`);
      assert.equal(entry.name, name, `${profile} slot ${slot} name`);
      assert.equal(entry.signature.argumentWords, words, `${profile} slot ${slot} arity`);
    }
    const world = await makeWorld(profile);
    worlds.push(world);
    const rootId = world.main.id;
    const dbgId = await world.objects.create({ kind: 32, parent: rootId, name: 'debug' });
    const listId = await world.objects.create({ kind: 33, parent: rootId, name: 'list' });
    const machine = world.main.machine;
    machine.writeString('info', 64);
    const task = world.main;
    assert.deepEqual(await world.runtime.native('main', 0x117, [dbgId], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x118, [dbgId, 1], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x119, [dbgId, 0], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x11a, [dbgId, 64], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x11b, [dbgId], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x11f, [listId], machine, task), {
      control: 2,
    });
    assert.deepEqual(await world.runtime.native('main', 0x120, [listId, 1], machine, task), {
      control: 2,
    });
  }
});

test('P1 Task 2: kind 46 mesListTask and raw 0x23b forwarding obey cp932TaskKind === 47 with zero cross-build collisions', async (t) => {
  const worlds = [];
  t.after(async () => {
    for (const w of worlds) await w.close({ flushFiles: false });
    clearDynamicABIs();
  });
  const abi14 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.14',
    executableSha256: 'e5'.repeat(32),
    anchors: {
      mainCount: 770,
      blockSizes: [2856, 56, 28, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: -3211,
      features: { string8: false, freeType: false, m2Plane: false, redirectHeads: false },
      soundFirst: 164,
      drawEnable: 256,
      particleTaskMessageStart: 277,
      controlFirst: 328,
      scriptNotifications: { 570: 386, 571: 389, 572: 388 },
      textCp932First: 393,
      screenMosaicFirst: 406,
      earlyTextTaskKind47: true,
      hasUtf8FromCP932At1063: false,
    },
  });
  assert.ok(abi14);

  // Early builds (cp932TaskKind === 47): kind 46 is mesListTask; kind 47 is kcTaskStringPlane2.
  for (const profile of ['utatemeguri-engine-2.5.3.19', abi14.profile]) {
    const world = await makeWorld(profile);
    worlds.push(world);
    const rootId = world.main.id;
    const mesListId = await world.objects.create({
      kind: 46,
      parent: rootId,
      name: 'scene meslist',
    });
    const textId = await world.objects.create({
      kind: 47,
      parent: rootId,
      name: 'text plane',
    });
    const machine = world.main.machine;
    const task = world.main;

    // 0x23a / 0x23b (with non-memory raw word) / 0x23c succeed on kind 46.
    assert.deepEqual(await world.runtime.native('main', 0x23a, [mesListId], machine, task), {
      control: 2,
    });
    assert.deepEqual(
      await world.runtime.native('main', 0x23b, [mesListId, 0x12345678], machine, task),
      { control: 2 },
    );
    assert.deepEqual(await world.runtime.native('main', 0x23c, [mesListId], machine, task), {
      control: 2,
    });
    assert.equal(world.objects.objects.get(mesListId).implementation.snapshot().initialized, true);

    // Cross-kind guard: kind 47 is NOT mesListTask on cp932TaskKind === 47 builds.
    await assert.rejects(
      world.runtime.native('main', 0x23b, [textId, 1], machine, task),
      /qualified Top or Script recipient/,
    );
  }

  // 2.6.1.23+ builds (cp932TaskKind !== 47): kind 46 is NOT registered; kind 47 is mesListTask.
  for (const profile of ['grisaia-jp-engine-2.6.1.23', 'sdk-4.01-engine-2.6.1.74']) {
    const world = await makeWorld(profile);
    worlds.push(world);
    const rootId = world.main.id;
    await assert.rejects(
      world.objects.create({ kind: 46, parent: rootId, name: 'change snd' }),
      /Native task kind 46 has not been implemented/,
    );
    const mesListId = await world.objects.create({
      kind: 47,
      parent: rootId,
      name: 'scene meslist',
    });
    const machine = world.main.machine;
    const task = world.main;
    assert.deepEqual(await world.runtime.native('main', 0x23a, [mesListId], machine, task), {
      control: 2,
    });
    assert.deepEqual(
      await world.runtime.native('main', 0x23b, [mesListId, 0x87654321], machine, task),
      { control: 2 },
    );
    assert.deepEqual(await world.runtime.native('main', 0x23c, [mesListId], machine, task), {
      control: 2,
    });
  }
});

test('P1 Task 2: nativeEarlyTextTaskKind47Evidence proves kind 46/47 RTTI factory wiring fail-closed', () => {
  const { bytes, view, inspection, vaFromRaw } = makeSyntheticPEImage(770);
  const enc = new TextEncoder();
  const buildRTTI = (rttiName, strRaw, locatorRaw, vtableRaw) => {
    // TypeDescriptor at strRaw - 8
    const b = enc.encode(rttiName);
    bytes.set(b, strRaw);
    bytes[strRaw + b.length] = 0;
    const typeVA = vaFromRaw(strRaw - 8);
    // CompleteObjectLocator: 3 zero dwords then typeVA at +12
    view.setUint32(locatorRaw + 12, typeVA, true);
    // vtable[-1] = locatorVA, vtable[0..7] = valid code VAs
    view.setUint32(vtableRaw - 4, vaFromRaw(locatorRaw), true);
    for (let i = 0; i < 8; i++) view.setUint32(vtableRaw + i * 4, vaFromRaw(0x1000), true);
    return vaFromRaw(vtableRaw);
  };
  const mesVtableVA = buildRTTI('.?AVkcTaskMesList@@', 0x9008, 0x9100, 0x9204);
  const str2VtableVA = buildRTTI('.?AVkcTaskStringPlane2@@', 0x9048, 0x9120, 0x9244);

  const factoryCasesRaw = 0x9400;
  const case46Raw = 0x2200,
    case47Raw = 0x2300,
    mesCtorRaw = 0x2400,
    str2CtorRaw = 0x2500;
  view.setUint32(factoryCasesRaw + 46 * 4, vaFromRaw(case46Raw), true);
  view.setUint32(factoryCasesRaw + 47 * 4, vaFromRaw(case47Raw), true);

  emitPattern(bytes, view, vaFromRaw, 0x2000, EARLY_TASK_FACTORY_CODE.factory47, {
    earlyTaskLookup: vaFromRaw(0x1000),
    _: vaFromRaw(0x1000),
    earlyFactoryCases: vaFromRaw(factoryCasesRaw),
  });
  emitPattern(bytes, view, vaFromRaw, case46Raw, EARLY_TASK_FACTORY_CODE.case46MesList, {
    earlyTaskAllocator: vaFromRaw(0x9500),
    earlyTaskAlloc: vaFromRaw(0x1000),
    earlyMesListCtor: vaFromRaw(mesCtorRaw),
  });
  emitPattern(bytes, view, vaFromRaw, case47Raw, EARLY_TASK_FACTORY_CODE.case47StringPlane2, {
    earlyTaskAllocator: vaFromRaw(0x9500),
    earlyTaskAlloc: vaFromRaw(0x1000),
    earlyStringPlane2Ctor: vaFromRaw(str2CtorRaw),
  });
  emitPattern(bytes, view, vaFromRaw, mesCtorRaw + 16, EARLY_TASK_FACTORY_CODE.vtableStore, {
    expectedVtable: mesVtableVA,
  });
  emitPattern(bytes, view, vaFromRaw, str2CtorRaw + 12, EARLY_TASK_FACTORY_CODE.vtableStore, {
    expectedVtable: str2VtableVA,
  });

  assert.equal(nativeEarlyTextTaskKind47Evidence(bytes, inspection), true);

  // Swapping vtable stored in case 46 ctor fails closed.
  const swapped = bytes.slice();
  new DataView(swapped.buffer).setUint32(mesCtorRaw + 18, str2VtableVA, true);
  assert.equal(nativeEarlyTextTaskKind47Evidence(swapped, inspection), false);

  // Changing switch bound from 0x2f (47) to 0x35 (53, 2.6.1.23) fails closed.
  const modernBound = bytes.slice();
  modernBound[0x2000 + 36] = 0x35;
  assert.equal(nativeEarlyTextTaskKind47Evidence(modernBound, inspection), false);
});

test('expandedSoundQueries accepts GBK-patched soundCP932Pair upper bounds (0xFE) and fails closed on mutations', () => {
  const { bytes, view, inspection, vaFromRaw, setSlot } = makeSyntheticPEImage(996);
  let cursor = 0x1100;
  const place = (pattern, values = {}) => {
    const start = cursor;
    cursor = (emitPattern(bytes, view, vaFromRaw, cursor, pattern, values) + 15) & ~15;
    return vaFromRaw(start);
  };
  const soundOwner = vaFromRaw(0x9000);
  const formatBuffer = vaFromRaw(0x9100);
  const noopCode = vaFromRaw(0x1000);
  const loadedField = 0x20c1c;

  // Root getters 938..942 (pre-2.6.1.74 192-byte node deltas).
  const rootDefs = [
    ['expandedLoaded', loadedField, 938],
    ['expandedVolume', loadedField + 0xcc, 939],
    ['expandedPlay', loadedField + 0xd0, 940],
    ['expandedSysplay', loadedField + 0xd4, 941],
    ['expandedMute', loadedField + 0xe0, 942],
  ];
  for (const [role, fieldOff, slot] of rootDefs) {
    const getterPat = role === 'expandedMute' ? '8b81 @u(m) 33c983f8ff0f44c1c3' : '8b81 @u(m) c3';
    const getterVA = place(getterPat, { m: fieldOff });
    const stubRaw = cursor;
    place(MID_EMOTE_CODE.main939.replace('masterVolume', role), { soundOwner, [role]: getterVA });
    setSlot(slot, stubRaw);
  }

  // Shared helpers (soundCP932Pair offset recorded for in-place patching).
  const formatVA = place(MID_EMOTE_CODE.format, { _: noopCode });
  const keyBytesCompareVA = place(MID_EMOTE_CODE.keyBytesCompare);
  const keyStringCompareVA = place(MID_EMOTE_CODE.keyStringCompare, {
    keyBytesCompare: keyBytesCompareVA,
    _: noopCode,
  });
  const lowerSoundByteVA = place(MID_EMOTE_CODE.lowerSoundByte, { _: noopCode });
  const pairRaw = cursor;
  const pairVA = place(MID_EMOTE_CODE.soundCP932Pair);
  const lowerSoundKeyVA = place(MID_EMOTE_CODE.lowerSoundKey, {
    soundCP932Pair: pairVA,
    lowerSoundByte: lowerSoundByteVA,
  });

  // Pre-2.6.1.74 192-byte node lookups, matchers, and 21 getters (943..963).
  const fields = [0x9c, 0xa0, 0xa4, 0x80, 0xa8, 0xac, 0xb0];
  const lookupPat = EXPANDED_SOUND_CODE.lookup
    .replaceAll('b89d829753', 'b8abaaaa2a')
    .replaceAll('c1fa06', 'c1fa05')
    .replaceAll('81c7c4000000', '81c7c0000000');
  const patch192 = (s) =>
    s
      .replaceAll('b89d829753', 'b8abaaaa2a')
      .replaceAll('c1fa06', 'c1fa05')
      .replaceAll('81c7c4000000', '81c7c0000000')
      .replaceAll('8eb8000000', '8eb4000000')
      .replaceAll('8ebc000000', '8eb8000000')
      .replaceAll('86b8000000', '86b4000000');
  const namespaces = [
    ['Filename', 943, patch192(EXPANDED_SOUND_CODE.filenameMatch)],
    ['Type', 950, patch192(EXPANDED_SOUND_CODE.typeMatch)],
    ['Key', 957, patch192(EXPANDED_SOUND_CODE.keyMatch)],
  ];
  for (const [ns, first, matchPat] of namespaces) {
    const matcherName = `expanded${ns}Match`;
    const matchRaw = cursor;
    const matchVA = vaFromRaw(matchRaw);
    place(matchPat, {
      [matcherName]: matchVA,
      expandedRecordMatch: matchVA,
      keyStringCompare: keyStringCompareVA,
      _: noopCode,
    });
    const lookupVA = place(lookupPat.replaceAll('expandedRecordMatch', matcherName), {
      [matcherName]: matchVA,
      lowerSoundKey: lowerSoundKeyVA,
      expandedPartsBegin: loadedField + 0x24,
      expandedPartsEnd: loadedField + 0x28,
      _: noopCode,
    });
    for (const [idx, member] of fields.entries()) {
      const role = `expanded${ns}${idx}`;
      const w = new DataView(new ArrayBuffer(4));
      w.setUint32(0, member, true);
      const memberHex = [...new Uint8Array(w.buffer)]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('');
      const value =
        idx === 6
          ? `85c075058d7064eb0e8bb0${memberHex}33c083feff0f44f0`
          : idx === 5
            ? `85c0750583ceffeb068bb0${memberHex}`
            : `be${idx === 1 || idx === 2 ? '01000000' : '64000000'}85c074068bb0${memberHex}`;
      const getterVA = place(
        MID_EMOTE_CODE.filenameVolume
          .replace('filenameLookup', 'lookup')
          .replace('be6400000085c074068bb098000000', value),
        { lookup: lookupVA, _: noopCode },
      );
      const stubRaw = cursor;
      place(MID_EMOTE_CODE.main943.replace('filenameVolume', role), {
        soundOwner,
        formatBuffer,
        format: formatVA,
        [role]: getterVA,
      });
      setSlot(first + idx, stubRaw);
    }
  }

  const expected26 = Array.from({ length: 26 }, (_, i) => 938 + i);

  // 1. Original CP932 pair helper proves all 26 expanded sound query slots.
  assert.deepEqual(nativeMidEmoteEvidence(bytes, inspection).soundQuerySlots, expected26);

  // 2. Standard GBK binary localization patch (4 upper bounds 0x9F/0xEF/0x7E/0xFC -> 0xFE) also proves all 26 slots.
  const gbkBytes = bytes.slice();
  emitPattern(
    gbkBytes,
    new DataView(gbkBytes.buffer),
    vaFromRaw,
    pairRaw,
    MID_EMOTE_CODE.soundGBKPair,
  );
  assert.deepEqual(nativeMidEmoteEvidence(gbkBytes, inspection).soundQuerySlots, expected26);

  // 3. Any unexpected mutation in the GBK pair helper fails closed.
  const broken = gbkBytes.slice();
  broken[pairRaw + 17] = 0xfd;
  assert.equal(nativeMidEmoteEvidence(broken, inspection).soundQuerySlots, undefined);
});

test('nativeBitmapBlurPreservesBase distinguishes pre-2.6.1.70 and 2.6.1.70+ CBitmap::Blur dispatchers', () => {
  const { bytes, view, inspection, vaFromRaw, setSlot } = makeSyntheticPEImage(600);
  const slotRaw = 0x1100;
  const dispRaw = 0x1200;
  // Slot 0x21a wrapper: call dispRaw; ret 0x10
  bytes[slotRaw] = 0xe8;
  view.setInt32(slotRaw + 1, vaFromRaw(dispRaw) - vaFromRaw(slotRaw + 5), true);
  bytes.set([0xc2, 0x10, 0x00], slotRaw + 5);
  setSlot(0x21a, slotRaw);

  // Pre-2.6.1.70 dispatcher (like 2.6.1.58 0x53e020): cmp eax, 3 / cmp eax, 4 without baseX/baseY adds.
  const pre70 = bytes.slice();
  pre70.set(
    [
      0x8b,
      0x41,
      0x18, // mov eax, [ecx+0x18]
      0x83,
      0xf8,
      0x03, // cmp eax, 3
      0x74,
      0x06, // je +6
      0x83,
      0xf8,
      0x04, // cmp eax, 4
      0x74,
      0x01, // je +1
      0xc2,
      0x08,
      0x00, // ret 8
    ],
    dispRaw,
  );
  assert.equal(nativeBitmapBlurPreservesBase(pre70, inspection), true);

  // 2.6.1.70+ dispatcher (like 2.6.1.70 0x5422e0): cmp [esi+0x18], 3/4 + add [esi+0x30], ebp + add [esi+0x34], ecx.
  const post70 = bytes.slice();
  post70.set(
    [
      0x83,
      0x7e,
      0x18,
      0x03, // cmp dword ptr [esi+0x18], 3
      0x83,
      0x7e,
      0x18,
      0x04, // cmp dword ptr [esi+0x18], 4
      0x01,
      0x6e,
      0x30, // add [esi+0x30], ebp
      0x01,
      0x4e,
      0x34, // add [esi+0x34], ecx
      0xc2,
      0x08,
      0x00, // ret 8
    ],
    dispRaw,
  );
  assert.equal(nativeBitmapBlurPreservesBase(post70, inspection), false);
});
