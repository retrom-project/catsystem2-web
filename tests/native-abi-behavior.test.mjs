// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  NATIVE_ABIS,
  nativeABI,
  nativeABIBehavior,
  validateABI,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import {
  readEngineVersion,
  selectNativeProfile,
  selectNativeCheckpointProfile,
  verifyNativeExecutableStructure,
  extractRuntimeNativeAnchors,
} from '../src/native/profile.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { applyNativePreferences, serializeNativePreferences } from '../src/native/preferences.mjs';
import { NativeFESConfiguration } from '../src/native/fes-config.mjs';
import { readNativeStartupVCode2 } from '../src/native/startup-resources.mjs';
import { MotionInstance } from '../src/motion/instance.mjs';
import { MotionManager } from '../src/motion/manager.mjs';
import { encodeMotionRecords } from '../src/motion/checkpoint.mjs';
import { nativeMotion } from '../src/native/motion.mjs';
import { NativeMovies, nativeSingletonMovie } from '../src/native/movie.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { encodeDisplayLog, decodeDisplayLog } from '../src/native/text-log.mjs';
import { startupVersionImage, startupXML } from './fixtures/ordinary-startup.mjs';

for (const profile of Object.keys(NATIVE_ABIS)) {
  test(`normal ABI configuration layout does not require original Engine addresses: ${profile}`, () => {
    const abi = structuredClone(nativeABI(profile));
    delete abi.configuration.memory;
    delete abi.text.configurationLayout.ownerOffset;
    assert.strictEqual(validateABI(abi), abi);
    for (const change of [
      (value) => {
        delete value.text.configurationLayout.bytes;
      },
      (value) => {
        value.text.configurationLayout.bytes += 4;
      },
      (value) => {
        value.text.configurationLayout.keyStride = 1;
      },
      (value) => {
        value.text.configurationLayout.fontBytes = 0;
      },
      (value) => {
        value.text.configurationLayout.encoding = 'UTF-8';
      },
      (value) => {
        value.configuration.blockSizes[0] = 4;
      },
      (value) => {
        value.configuration.blockSizes[1]++;
      },
    ]) {
      const invalid = structuredClone(abi);
      change(invalid);
      assert.throws(() => validateABI(invalid), /Invalid ABI behavior data/);
    }
    assert.equal(Object.hasOwn(abi.configuration, 'memory'), false);
    assert.equal(Object.hasOwn(abi.text.configurationLayout, 'ownerOffset'), false);
  });
}

test('normal ABI configuration validates compact messages independently of voice and key layouts', () => {
  const abi = structuredClone(nativeABI('rebellions-jp-engine-2.6.1.63')),
    { configuration, text } = abi;
  configuration.blockSizes[1] = 56;
  configuration.defaults.message = configuration.defaults.message.slice(0, 14);
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of [
    [5628, 56, 32, 12],
    [5632, 56, 28, 12],
    [5628, 60, 28, 12],
  ]) {
    const malformed = structuredClone(abi);
    malformed.configuration.blockSizes = invalid;
    assert.throws(() => validateABI(malformed), /Invalid ABI (behavior data|normal configuration)/);
  }

  configuration.blockSizes = [2856, 56, 28, 12];
  configuration.systemVoiceRows = 32;
  Object.assign(configuration.defaults.voiceRecords, {
    count: 32,
    stride: 88,
    playWhenNamed: true,
  });
  Object.assign(text.configurationLayout, { keyRows: 64, keyStride: 28, bytes: 3992 });
  assert.strictEqual(validateABI(abi), abi);

  for (const change of [
    (value) => (value.configuration.blockSizes[0] += 4),
    (value) => (value.configuration.blockSizes[1] += 4),
    (value) => {
      value.configuration.blockSizes[1] = 60;
      value.configuration.defaults.message.push(0);
    },
    (value) => (value.configuration.defaults.voiceRecords.firstByte = 24),
    (value) => (value.configuration.defaults.voiceRecords.count = 48),
    (value) => (value.configuration.defaults.voiceRecords.stride = 116),
    (value) => (value.configuration.defaults.voiceRecords.playWhenNamed = 1),
    (value) => value.configuration.defaults.message.push(0),
    (value) => (value.configuration.systemVoiceRows = 31),
    (value) => (value.configuration.keyHide = true),
    (value) => (value.text.configurationLayout.keyRows = null),
    (value) => (value.text.configurationLayout.keyStride += 4),
    (value) => (value.text.configurationLayout.bytes += 4),
  ]) {
    const invalid = structuredClone(abi);
    change(invalid);
    assert.throws(() => validateABI(invalid), /Invalid ABI (behavior data|normal configuration)/);
  }
  configuration.defaults.voiceRecords.playWhenNamed = false;
  assert.strictEqual(validateABI(abi), abi);
  delete configuration.defaults.voiceRecords.playWhenNamed;
  assert.strictEqual(validateABI(abi), abi);
});

function versionImage(version) {
  const bytes = new Uint8Array(1024),
    view = new DataView(bytes.buffer),
    u16 = (at, value) => view.setUint16(at, value, true),
    u32 = (at, value) => view.setUint32(at, value, true);
  bytes.set([77, 90]);
  u32(60, 128);
  bytes.set([80, 69, 0, 0], 128);
  u16(134, 1);
  u16(148, 224);
  u16(152, 0x10b);
  u32(264, 4096);
  u32(268, 256);
  u32(384, 256);
  u32(388, 4096);
  u32(392, 256);
  u32(396, 512);
  for (const [at, name, target] of [
    [0, 16, 0x80000018],
    [24, 1, 0x80000030],
    [48, 1041, 72],
  ]) {
    u16(512 + at + 14, 1);
    u32(512 + at + 16, name);
    u32(512 + at + 20, target);
  }
  u32(584, 4096 + 88);
  u32(588, 92);
  u16(600, 92);
  u16(602, 52);
  Array.from('VS_VERSION_INFO').forEach((character, index) =>
    u16(606 + index * 2, character.charCodeAt(0)),
  );
  u32(640, 0xfeef04bd);
  u32(644, 0x10000);
  const [a, b, c, d] = version.split('.').map(Number);
  u32(648, (a << 16) | b);
  u32(652, (c << 16) | d);
  return bytes;
}

test('production ABI selection requires reviewed PE bytes even with an explicit profile', async () => {
  const sdk = versionImage('2.6.1.74'),
    unknown = versionImage('2.6.1.99'),
    source = (records) => ({
      names: () => Object.keys(records),
      require: async (name) => records[name],
    }),
    profile = 'sdk-4.01-engine-2.6.1.74';
  assert.equal(readEngineVersion(sdk), '2.6.1.74');
  for (const explicit of [undefined, profile]) {
    await assert.rejects(
      selectNativeProfile(source({ 'authored.exe': sdk }), explicit),
      /authored.exe.*2.6.1.74.*SHA-256 [0-9a-f]{64}.*unreviewed/,
    );
    await assert.rejects(
      selectNativeProfile(source({ 'unknown.exe': unknown }), explicit),
      /unknown.exe.*2.6.1.99.*sha256.*unreviewed/,
    );
    await assert.rejects(
      selectNativeProfile(source({ 'broken.exe': new Uint8Array([77, 90]) }), explicit),
      /broken.exe.*version unreadable.*SHA-256/,
    );
  }
  await assert.rejects(selectNativeProfile(source({})), /unique reviewed/);
  for (const name of ['unregistered', 'toString', 'constructor', '__proto__'])
    await assert.rejects(selectNativeProfile(source({}), name), /Unregistered.*ABI/);
  assert.deepEqual(await selectNativeProfile(source({}), profile), {
    profile,
    module: null,
    executable: null,
  });
});

function structuredTestPE({
  version = '2.6.1.74',
  mainCount = 1012,
  blockSizes = [5628, 60, 28],
  scriptNotify570 = 437,
  utf8Marker = false,
  wrapperName = null,
  markers = [],
  slotImmediates = {},
  systemVoiceRows = null,
  sysplayDisp = null,
  queryDisp = null,
  utf8FromCP932At1063 = false,
} = {}) {
  const imageBase = 0x100000,
    textRva = 0x1000,
    textRaw = 0x400,
    textSize = 0x800,
    dataRva = 0x2000,
    dataRaw = 0xc00,
    dataSize = 0x2000,
    rsrcRva = 0x4000,
    rsrcRaw = 0x2c00,
    rsrcSize = 0x200,
    bytes = new Uint8Array(rsrcRaw + rsrcSize),
    view = new DataView(bytes.buffer),
    u16 = (at, v) => view.setUint16(at, v, true),
    u32 = (at, v) => view.setUint32(at, v, true),
    i32 = (at, v) => view.setInt32(at, v, true),
    ascii = (at, text) => {
      for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
    };
  ascii(0, 'MZ');
  u32(0x3c, 0x80);
  ascii(0x80, 'PE\0\0');
  const sectionCount = wrapperName ? 4 : 3;
  u16(0x80 + 6, sectionCount);
  u16(0x80 + 20, 224);
  const opt = 0x80 + 24;
  u16(opt, 0x10b);
  u32(opt + 28, imageBase);
  u32(opt + 96 + 16, rsrcRva);
  u32(opt + 96 + 20, rsrcSize);
  const writeSec = (idx, name, vsize, rva, rsize, roff, flags) => {
    const at = opt + 224 + idx * 40;
    ascii(at, name);
    u32(at + 8, vsize);
    u32(at + 12, rva);
    u32(at + 16, rsize);
    u32(at + 20, roff);
    u32(at + 36, flags);
  };
  writeSec(0, '.text', textSize, textRva, textSize, textRaw, 0x60000020);
  writeSec(1, '.data', dataSize, dataRva, dataSize, dataRaw, 0xc0000040);
  writeSec(2, '.rsrc', rsrcSize, rsrcRva, rsrcSize, rsrcRaw, 0x40000040);
  if (wrapperName) writeSec(3, wrapperName, 0x100, 0x5000, 0, rsrcRaw + rsrcSize, 0x40000040);
  // Default dummy handler at .text + 0x10: ret 0x10
  const defaultHandlerVA = imageBase + textRva + 0x10;
  bytes.set([0xc2, 0x10, 0x00], textRaw + 0x10);
  // Slot 360 handler at .text + 0x40: push b0; push b1; push b2; ret 0x10
  const handler360VA = imageBase + textRva + 0x40;
  let p = textRaw + 0x40;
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
  bytes.set([0xc2, 0x10, 0x00], p);
  // Slot 570 handler at .text + 0x80: push notify; ret 0x10
  const handler570VA = imageBase + textRva + 0x80;
  p = textRaw + 0x80;
  bytes[p++] = 0x68;
  u32(p, scriptNotify570);
  p += 4;
  bytes.set([0xc2, 0x10, 0x00], p);
  // Write 4 NULL-terminated tables in .data: main (at +0), generic (45, at +0x1200), p1 (44, at +0x1400), p2 (51, at +0x1400 + 184)
  for (let i = 0; i < mainCount; i++) u32(dataRaw + i * 4, defaultHandlerVA);
  if (360 < mainCount) u32(dataRaw + 360 * 4, handler360VA);
  if (570 < mainCount) u32(dataRaw + 570 * 4, handler570VA);
  let stubCursor = 0xc0;
  const emitSlot = (slot, writer) => {
    if (slot >= mainCount) return;
    const va = imageBase + textRva + stubCursor;
    u32(dataRaw + slot * 4, va);
    const next = writer(textRaw + stubCursor);
    stubCursor = (next - textRaw + 15) & ~15;
  };
  for (const [slotText, imm] of Object.entries(slotImmediates)) {
    const slot = Number(slotText);
    emitSlot(slot, (at) => {
      bytes[at] = 0x68;
      u32(at + 1, imm);
      bytes.set([0xc2, 0x10, 0x00], at + 5);
      return at + 8;
    });
  }
  if (systemVoiceRows !== null) {
    emitSlot(583, (at) => {
      bytes.set([0x83, 0xf8, systemVoiceRows, 0xc2, 0x10, 0x00], at);
      return at + 6;
    });
  }
  if (sysplayDisp !== null) {
    emitSlot(582, (at) => {
      // mov eax, [ecx + eax*4 + disp32]; ret 0x10
      bytes.set([0x8b, 0x84, 0x81], at);
      i32(at + 3, sysplayDisp);
      bytes.set([0xc2, 0x10, 0x00], at + 7);
      return at + 10;
    });
  }
  if (queryDisp !== null) {
    emitSlot(589, (at) => {
      // mov eax, [ecx + disp32]; mov edx, [ecx + disp32 + 4]; ret 0x10
      bytes.set([0x8b, 0x81], at);
      i32(at + 2, queryDisp);
      bytes.set([0x8b, 0x91], at + 6);
      i32(at + 8, queryDisp + 4);
      bytes.set([0xc2, 0x10, 0x00], at + 12);
      return at + 15;
    });
  }
  if (utf8FromCP932At1063 && mainCount > 1063) {
    emitSlot(1063, (at) => {
      // mov ecx, [esp+4]; push 0x100; nop pad to 48 bytes; ret 0x10
      bytes.set([0x8b, 0x4c, 0x24, 0x04, 0x68], at);
      u32(at + 5, 0x100);
      bytes.set([0xc2, 0x10, 0x00], at + 9);
      return at + 52;
    });
  }
  u32(dataRaw + mainCount * 4, 0);
  for (let i = 0; i < 45; i++) u32(dataRaw + 0x1200 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1200 + 45 * 4, 0);
  for (let i = 0; i < 44; i++) u32(dataRaw + 0x1400 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1400 + 44 * 4, 0);
  for (let i = 0; i < 51; i++) u32(dataRaw + 0x1400 + 184 + i * 4, defaultHandlerVA);
  u32(dataRaw + 0x1400 + 184 + 51 * 4, 0);
  let markerAt = dataRaw + 0x1c00;
  for (const marker of [...(utf8Marker ? ['STRING8'] : []), ...markers]) {
    ascii(markerAt, `${marker}\0`);
    markerAt += marker.length + 1;
  }
  // Write VS_VERSION_INFO in .rsrc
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

test('verified version structure fallback admits structurally valid unreviewed EXEs and rejects mismatches', async () => {
  const source = (records) => ({
      names: () => Object.keys(records),
      require: async (name) => records[name],
    }),
    valid74 = structuredTestPE({
      version: '2.6.1.74',
      mainCount: 1009,
      blockSizes: [5628, 60, 28],
      scriptNotify570: 437,
    }),
    valid80 = structuredTestPE({
      version: '2.6.1.80',
      mainCount: 1065,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
    });
  assert.deepEqual(
    verifyNativeExecutableStructure(valid74, nativeABI('sdk-4.01-engine-2.6.1.74')),
    {
      mainCount: 1009,
      blockSizes: [5628, 60, 28, 12],
    },
  );
  const selected74 = await selectNativeProfile(source({ 'cs2_open.exe': valid74 }));
  assert.equal(selected74.profile, 'sdk-4.01-engine-2.6.1.74');
  assert.equal(selected74.executable.name, 'cs2_open.exe');
  const selected80 = await selectNativeProfile(source({ 'cs2.exe': valid80 }));
  assert.equal(selected80.profile, 'island-engine-2.6.1.80');
  // Localized fallback filename wins tie-breaker over base fallback at the same depth.
  const localizedPick = await selectNativeProfile(
    source({ 'cs2.exe': valid74, 'cs2_chs.exe': valid74 }),
  );
  assert.equal(localizedPick.executable.name, 'cs2_chs.exe');
  // Reject mismatched blockSizes, script notification, UTF-8 marker, count drift, or wrapper sections.
  for (const bad of [
    structuredTestPE({ version: '2.6.1.74', blockSizes: [2856, 56, 28] }),
    structuredTestPE({ version: '2.6.1.74', scriptNotify570: 424 }),
    structuredTestPE({ version: '2.6.1.74', utf8Marker: true }),
    structuredTestPE({ version: '2.6.1.74', mainCount: 900 }),
    structuredTestPE({ version: '2.6.1.74', wrapperName: '.bind' }),
  ]) {
    assert.equal(verifyNativeExecutableStructure(bad, nativeABI('sdk-4.01-engine-2.6.1.74')), null);
    await assert.rejects(
      selectNativeProfile(source({ 'bad.exe': bad })),
      /bad\.exe.*2\.6\.1\.74.*unreviewed executable fingerprint/,
    );
  }
});

test('reviewed ABI services expose independent capabilities and serializable layouts', () => {
  const sdk = nativeABI('sdk-4.01-engine-2.6.1.74'),
    game = nativeABI('nekopara-vol3-engine-2.6.1.76');
  assert.deepEqual([sdk.sound.banks, game.sound.banks], [32, 64]);
  assert.deepEqual(
    [sdk.graphics.textureCapsPolicy, game.graphics.textureCapsPolicy],
    ['virtual-d3d9', 'virtual-d3d9'],
  );
  assert.deepEqual(
    [sdk.graphics.texturedBoundsQuery, game.graphics.texturedBoundsQuery],
    ['model-and-pages', 'model-and-pages'],
  );
  assert.deepEqual([sdk.messages.tilePlaneCommand, game.messages.tilePlaneCommand], [44, 46]);
  assert.deepEqual([sdk.layouts.memoryFile.wide, game.layouts.memoryFile.wide], [false, true]);
  assert.deepEqual(
    [sdk.layouts.motionCheckpoint.nameBytes, game.layouts.motionCheckpoint.nameBytes],
    [32, 64],
  );
  assert.deepEqual([sdk.sound.controlBytes, game.sound.controlBytes], [120, 140]);
  assert.deepEqual(
    [sdk.text.resourceMessages.first.cp932, game.text.resourceMessages.first.cp932],
    [444, 449],
  );
  assert.deepEqual(
    [sdk.text.resourceMessages.first.nv, game.text.resourceMessages.first.nv],
    [463, 489],
  );
  for (const abi of [sdk, game]) {
    assert.deepEqual(validateABI(JSON.parse(JSON.stringify(abi))), abi);
    assert.ok(Object.isFrozen(abi.configuration.memory.scalarFields));
    const missingTextureCaps = structuredClone(abi);
    delete missingTextureCaps.graphics.textureCapsPolicy;
    assert.throws(() => validateABI(missingTextureCaps), /behavior data/);
    const invalidTextureCaps = structuredClone(abi);
    invalidTextureCaps.graphics.textureCapsPolicy = 'unregistered';
    assert.throws(() => validateABI(invalidTextureCaps), /behavior data/);
    const missingTexturedQuery = structuredClone(abi);
    delete missingTexturedQuery.graphics.texturedBoundsQuery;
    assert.throws(() => validateABI(missingTexturedQuery), /behavior data/);
    const invalidTexturedQuery = structuredClone(abi);
    invalidTexturedQuery.graphics.texturedBoundsQuery = 'unregistered';
    assert.throws(() => validateABI(invalidTexturedQuery), /behavior data/);
    const missingCapability = structuredClone(abi);
    delete missingCapability.capabilities.steam;
    assert.throws(() => validateABI(missingCapability), /behavior data/);
    const missing = structuredClone(abi);
    delete missing.text;
    assert.throws(() => validateABI(missing), /behavior data/);
    const rule = structuredClone(abi);
    rule.messages.channels.base.canonical.push({ min: 10, max: 1, offset: 2 });
    assert.throws(() => validateABI(rule), /message rule/);
    const executable = structuredClone(abi);
    executable.text.transform = () => {};
    assert.throws(() => validateABI(executable), /plain data/);
  }
  assert.equal(nativeABI(sdk.profile).plugins.emoteDriver, 'placeholder');
  assert.equal(game.capabilities.embeddedJavaScript, false);
});

const sdkGoldens = {
  'control/canonical': 'e3230052a1bee7ac07b825ae89fcab481b31a07e31a07afd603c186caa08211e',
  // Stage7 corrects only the independently verified kind34 inverse (331→326).
  'control/raw': 'b21fd23310916477247949f10f8ec54a280232a3681e2bb3c01a81b820120c29',
  'screen/canonical': '9abb84a23c969ed05acf4b228aa5d45e8d382a6548e1c276bd1e70165cd76b07',
  'screen/raw': '7a87eba2e58a8dcf328bd71216772670c52abd1a77bffba6297286729851076c',
  'area/canonical': '7e52f3e717f6eb5c7f7bd06712112cdd43f881826e76c048084ffaeaecff77d8',
  'area/raw': 'd061722e9cd46fdd0f862b6fac6d164aca9a63555d4c3cbdbe49b978f7fb1e09',
};
const identityGolden = '3d117551a52e0dbfcd62466d43977057af5a48f35cb71f98998f67780a3e9cc8';

test('ABI message data retains every original control, screen and area boundary for both versions', () => {
  // These complete transport hashes are the two captured version corpora,
  // not a default for every independently registered engine.
  for (const profile of ['sdk-4.01-engine-2.6.1.74', 'nekopara-vol3-engine-2.6.1.76'])
    for (const [key, golden] of Object.entries(sdkGoldens)) {
      const abi = nativeABI(profile);
      const [channel, direction] = key.split('/'),
        bytes = Buffer.alloc(71 * 605 * 4);
      let index = 0;
      for (let kind = 0; kind <= 70; kind++)
        for (let message = -4; message <= 600; message++)
          bytes.writeInt32LE(
            mapABIMessage(abi.profile, channel, direction, message, kind),
            index++ * 4,
          );
      const expected = abi.engineVersion === '2.6.1.74' ? golden : identityGolden;
      assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, `${abi.id}/${key}`);
    }
  assert.throws(
    () => mapABIMessage(Object.keys(NATIVE_ABIS)[0], 'missing', 'raw', 0),
    /Unknown ABI message/,
  );
});

test('the .63 and .67 cursor and window announcements have individually registered receivers', () => {
  for (const [profile, scriptForward, soundBaseOnly] of [
    ['rebellions-jp-engine-2.6.1.63', [9, 10, 22], [20, 21, 22, 158]],
    ['bokutomo-engine-2.6.1.67', [4, 9, 10, 18, 19, 20, 21, 22, 64, 65, 446], [20, 21, 22, 158]],
  ]) {
    for (const direction of ['canonical', 'raw']) {
      assert.equal(mapABIMessage(profile, 'sound', direction, 22), 22);
      assert.throws(() => mapABIMessage(profile, 'sound', direction, 25), /Unreviewed ABI message/);
    }
    for (const message of [20, 21, 158]) {
      assert.equal(mapABIMessage(profile, 'sound', 'canonical', message), message);
      assert.throws(
        () => mapABIMessage(profile, 'sound', 'raw', message),
        /Unreviewed ABI message/,
      );
    }
    for (const [field, expected] of [
      ['soundBaseOnly', soundBaseOnly],
      ['scriptForward', scriptForward],
    ]) {
      assert.deepEqual(nativeABIBehavior(profile, 'messages.' + field), expected);
      for (const words of [22, [22, 22], [-1], [0x100000000]]) {
        const invalid = structuredClone(nativeABI(profile));
        invalid.messages[field] = words;
        assert.throws(() => validateABI(invalid), /Invalid ABI message policy/);
      }
    }
    assert.equal(nativeABI(profile).fes.frameDecodeResources, true);
  }
});

test('the optional Sound same-ID policy accepts only booleans', () => {
  const abi = structuredClone(nativeABI('sdk-4.01-engine-2.6.1.74')),
    field = 'sameIdAllowsUnconfiguredSoundTree';
  assert.equal(abi.sound[field], true);
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of [null, 0, 1, 'true', []]) {
    abi.sound[field] = invalid;
    assert.throws(() => validateABI(abi), /Invalid ABI Sound same-ID policy/);
  }
  abi.sound[field] = false;
  assert.strictEqual(validateABI(abi), abi);
  delete abi.sound[field];
  assert.strictEqual(validateABI(abi), abi);
});

test('an optional loose startup path names a relative XML file', () => {
  const abi = structuredClone(nativeABI('rebellions-jp-engine-2.6.1.63'));
  assert.strictEqual(validateABI(abi), abi);
  abi.startup.loosePath = 'config/startup.xml';
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of ['', '/startup.xml', '../startup.xml', 'config//startup.xml', 1, null]) {
    abi.startup.loosePath = invalid;
    assert.throws(() => validateABI(abi), /Invalid ABI loose startup path/);
  }
});

test('the optional Sound loop-point end policy accepts only reviewed values', () => {
  const abi = structuredClone(nativeABI('rebellions-jp-engine-2.6.1.63'));
  assert.equal(abi.sound.loopPointEndPolicy, 'strict-order');
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of [null, true, 'unreviewed']) {
    abi.sound.loopPointEndPolicy = invalid;
    assert.throws(() => validateABI(abi), /Invalid ABI Sound loop-point end policy/);
  }
  abi.sound.loopPointEndPolicy = 'allow-unordered';
  assert.strictEqual(validateABI(abi), abi);
  delete abi.sound.loopPointEndPolicy;
  assert.strictEqual(validateABI(abi), abi);
});

test('the optional Sound load message format accepts the filename request', () => {
  const abi = structuredClone(nativeABI('rebellions-jp-engine-2.6.1.63'));
  assert.strictEqual(validateABI(abi), abi);
  abi.sound.loadMessageFormat = 'filename';
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of [null, true, 1, 'packet', '']) {
    abi.sound.loadMessageFormat = invalid;
    assert.throws(() => validateABI(abi), /Invalid ABI Sound load message format/);
  }
});

test('the optional FES definition diagnostic policy accepts only booleans', () => {
  const abi = structuredClone(nativeABI('nekopara-vol3-engine-2.6.1.76')),
    field = 'definitionMissIsDiagnostic';
  assert.equal(abi.fes[field], true);
  assert.strictEqual(validateABI(abi), abi);
  for (const invalid of [null, 1, 'true']) {
    abi.fes[field] = invalid;
    assert.throws(() => validateABI(abi), /Invalid ABI FES definition diagnostic policy/);
  }
  abi.fes[field] = false;
  assert.strictEqual(validateABI(abi), abi);
  delete abi.fes[field];
  assert.strictEqual(validateABI(abi), abi);
});

test('normal Root ABI protocol fields are strict while original field offsets remain separate', () => {
  for (const registered of Object.values(NATIVE_ABIS)) {
    const normal = structuredClone(registered);
    delete normal.messages.root.field;
    assert.equal(validateABI(normal), normal);
    for (const field of ['start', 'captionWide', 'soundReset']) {
      const missing = structuredClone(normal);
      delete missing.messages.root[field];
      assert.throws(() => validateABI(missing), /Root protocol/);
    }
    for (const [field, value] of [
      ['start', -1],
      ['start', 0x100000000],
      ['start', 30.5],
      ['captionWide', 0],
      ['captionWide', null],
      ['soundReset', -1],
      ['soundReset', 0x100000000],
      ['soundReset', 192.5],
    ]) {
      const invalid = structuredClone(normal);
      invalid.messages.root[field] = value;
      assert.throws(() => validateABI(invalid), /Root protocol/);
    }
  }
});

for (const profile of Object.keys(NATIVE_ABIS)) {
  test(`normal ABI keeps original-only structure layouts optional: ${profile}`, () => {
    const abi = structuredClone(nativeABI(profile));
    if (abi.layouts === null) {
      assert.throws(() => nativeABIBehavior(profile, 'layouts'), /Unreviewed ABI behavior/);
      assert.equal(typeof abi.unreviewed.layouts, 'string');
    } else {
      for (const name of ['motionCheckpoint', 'memoryFile', 'systemInformation'])
        delete abi.layouts[name];
      assert.ok(abi.layouts.textCores, 'reviewed normal text layout remains present');
    }
    assert.strictEqual(validateABI(abi), abi);
    assert.equal(abi.tables.main.entries.length, nativeABI(profile).tables.main.entries.length);
    assert.throws(() => nativeABI('cs2-unregistered-own-layout'), /Unregistered CatSystem2 ABI/);
  });
}

test('finite old ABI normal requirements reject missing data and do not invent unknown capabilities', () => {
  for (const profile of ['rebellions-jp-engine-2.6.1.63', 'bokutomo-engine-2.6.1.67']) {
    const abi = nativeABI(profile);
    assert.deepEqual(validateABI(structuredClone(abi)), abi);
    for (const path of [
      'language.storage',
      'plugins.requiredRenderer',
      'graphics.texturedBoundsQuery',
    ])
      assert.throws(() => nativeABIBehavior(profile, path), /Unreviewed ABI behavior/);
    assert.deepEqual(
      nativeABIBehavior(profile, 'fes.controlResources').kinds,
      abi.engineVersion === '2.6.1.63' ? [40, 41, 42] : [41],
    );
    for (const mutate of [
      (data) => {
        delete data.startup.applicationServices;
      },
      (data) => {
        data.startup.applicationServices = ['root-script'];
      },
      (data) => {
        data.startup.applicationServices.push('textures');
      },
      (data) => {
        delete data.configuration.defaults.font;
      },
      (data) => {
        data.configuration.defaults.window.pop();
      },
      (data) => {
        data.sound.legacyVolumeAliases.bgm = 3;
      },
      (data) => {
        delete data.unreviewed['capabilities.steam'];
      },
      (data) => {
        data.capabilities.steam = false;
      },
    ]) {
      const invalid = structuredClone(abi);
      mutate(invalid);
      assert.throws(() => validateABI(invalid), /Invalid ABI/);
    }
    assert.equal(abi.capabilities.steam, null);
    assert.equal(typeof abi.unreviewed['capabilities.steam'], 'string');
    assert.equal(abi.tables.main.entries[688].status, 'unknown');
  }
});

test('2.5.3.19 compact MESSAGE config block shifts words 9..12 without log_limit', () => {
  const profile = 'utatemeguri-engine-2.5.3.19';
  const abi = nativeABI(profile);
  assert.deepEqual(abi.configuration.blockSizes, [2856, 52, 28, 12]);
  assert.equal(abi.text.cp932TaskKind, 47);
  assert.deepEqual(abi.fes.controlResources.kinds, [40, 42]);
  assert.equal(mapABIMessage(profile, 'control', 'raw', 353, 40), 313);
  assert.equal(mapABIMessage(profile, 'control', 'canonical', 313, 40), 353);
  assert.equal(mapABIMessage(profile, 'control', 'canonical', 364, 42), 324);

  const config = new NativeConfiguration({ profile });
  assert.equal(config.blocks[1].length, 52);
  assert.equal(
    applyNativePreferences(
      config,
      startupXML(
        profile,
        '<MESSAGE><enable_read>1</enable_read><read_color>1</read_color><skipspeed>1</skipspeed><contskip>1</contskip></MESSAGE>',
      ),
    ),
    true,
  );
  const view = new DataView(config.blocks[1].buffer, config.blocks[1].byteOffset, 52);
  assert.equal(view.getInt32(36, true), 1);
  assert.equal(view.getInt32(40, true), 1);
  assert.equal(view.getInt32(44, true), 1);
  assert.equal(view.getInt32(48, true), 1);
  const xml = new TextDecoder('shift_jis').decode(serializeNativePreferences(config));
  assert.match(xml, /<skipspeed>1<\/skipspeed>/);
  assert.match(xml, /<contskip>1<\/contskip>/);

  const fesConfig = new NativeFESConfiguration({ configuration: config });
  assert.equal(fesConfig.get('enable_readcol'), 1);
  assert.equal(fesConfig.get('contskip'), 1);
  fesConfig.set('readcol', 0);
  assert.equal(view.getInt32(40, true), 0);
});

test('readNativeStartupVCode2 falls back to V_CODE/DATA when V_CODE2 is absent', () => {
  const vectors = JSON.parse(
    readFileSync(new URL('./fixtures/startup-blowfish/vectors.json', import.meta.url), 'utf8'),
  );
  const hex = (s) => Uint8Array.from(Buffer.from(s, 'hex'));
  const v1 = vectors.authored.find((entry) => {
    const raw = hex(entry.plainLEHex);
    const end = raw.indexOf(0);
    return end > 0 && raw.subarray(0, end).every((b) => b >= 0x20 && b <= 0x7e);
  });
  assert.ok(v1);
  const keyRes = Uint8Array.from([...hex(v1.keyHex), 0], (b) => b ^ 0xcd);
  const rawPlain = hex(v1.plainLEHex);
  const end = rawPlain.indexOf(0);
  const plainBytes = end < 0 ? rawPlain : rawPlain.subarray(0, end);
  assert.ok(plainBytes.length > 0);
  const peV1Only = startupVersionImage('2.5.3.19', [
    { type: 'KEY_CODE', name: 'KEY', bytes: keyRes },
    { type: 'V_CODE', name: 'DATA', bytes: hex(v1.cipherLEHex) },
  ]);
  assert.deepEqual(readNativeStartupVCode2(peV1Only), plainBytes);

  const peBoth = startupVersionImage('2.6.1.76', [
    { type: 'KEY_CODE', name: 'KEY', bytes: keyRes },
    { type: 'V_CODE', name: 'DATA', bytes: new Uint8Array(16) },
    { type: 'V_CODE2', name: 'DATA', bytes: hex(v1.cipherLEHex) },
  ]);
  assert.deepEqual(readNativeStartupVCode2(peBoth), plainBytes);
});

test('2.5.3.19 MotionInstance uses compact 0x8c layout with registers at offset 152', () => {
  const minimalScript = {
    code: new Uint8Array([0]),
    codeSize: 1,
    data: new Uint8Array(16),
    stackSize: 64,
    entry: 0,
    version: 1,
  };
  const instance = new MotionInstance(minimalScript, {
    profile: 'utatemeguri-engine-2.5.3.19',
    registers: [42],
  });
  assert.equal(instance.layout.objectSize, 0x8c);
  assert.equal(instance.layout.frame, 140);
  assert.equal(instance.layout.active, 144);
  assert.equal(instance.layout.skip, 148);
  assert.equal(instance.layout.registers, 152);
  assert.equal(instance.layout.sharedSize, 1188);
  assert.equal(instance.shared.length, 1188);
  assert.equal(instance.view.getFloat32(152, true), 42);
  assert.equal(instance.object.length, 0x90);
});

test('runtime dynamic ABI derivation supports all unregistered CS2 families and cold checkpoint restore', async () => {
  const source = (records) => ({
    names: () => Object.keys(records),
    require: async (name) => records[name],
  });
  const families = [
    {
      name: 'modern-utf8-2.6.1.95',
      pe: structuredTestPE({
        version: '2.6.1.95',
        mainCount: 1091,
        blockSizes: [5628, 72, 32],
        utf8Marker: true,
        slotImmediates: { 262: 292 },
        utf8FromCP932At1063: true,
      }),
      check: (abi) => {
        assert.equal(abi.capabilities.utf8Text, true);
        assert.equal(abi.tables.main.count, 1091);
        assert.equal(abi.tables.main.entries[1063].status, 'declared');
        assert.deepEqual(abi.configuration.blockSizes, [5628, 72, 32, 12]);
      },
    },
    {
      name: 'sdk401-2.6.1.75',
      pe: structuredTestPE({
        version: '2.6.1.75',
        mainCount: 1012,
        blockSizes: [5628, 60, 28],
        slotImmediates: { 262: 281, 520: 372 },
      }),
      check: (abi) => {
        assert.equal(abi.capabilities.utf8Text, false);
        assert.equal(abi.tables.main.count, 1012);
        assert.deepEqual(abi.configuration.blockSizes, [5628, 60, 28, 12]);
      },
    },
    {
      name: 'mid-engine63-2.6.1.64',
      pe: structuredTestPE({
        version: '2.6.1.64',
        mainCount: 940,
        blockSizes: [5628, 60, 28],
        markers: ['FreeType'],
        systemVoiceRows: 48,
        scriptNotify570: 423,
        slotImmediates: {
          156: 175,
          262: 274,
          272: 303,
          520: 365,
          571: 426,
          572: 425,
          611: 430,
          690: 466,
        },
        sysplayDisp: 0x8000,
        queryDisp: 0x3ad4,
      }),
      check: (abi) => {
        assert.equal(abi.sound.firstMessage, 173);
        assert.equal(abi.text.characterLengthPairs, 'wide');
        assert.equal(abi.text.resourceMessages.first.cp932, 430);
        assert.equal(abi.text.resourceMessages.first.nv, 448);
        assert.equal(abi.text.resourceMessages.maxOperation, 17);
        assert.equal(abi.tables.main.entries[879].name, 'draw.bindAnimationSound');
        assert.equal(mapABIMessage(abi.profile, 'screen', 'raw', 516), 475);
      },
    },
    {
      name: 'mid-freetype-2.6.1.69',
      pe: structuredTestPE({
        version: '2.6.1.69',
        mainCount: 976,
        blockSizes: [5628, 60, 28],
        markers: ['FreeType'],
        scriptNotify570: 426,
        slotImmediates: {
          156: 178,
          262: 277,
          272: 306,
          520: 368,
          571: 429,
          572: 428,
          611: 433,
          690: 470,
        },
        sysplayDisp: 0x8000,
        queryDisp: 0x4000,
      }),
      check: (abi) => {
        assert.equal(abi.sound.firstMessage, 176);
        assert.equal(abi.particle.taskMessageStart, 305);
        assert.equal(abi.text.resourceMessages.first.cp932, 433);
        assert.equal(abi.configuration.systemVoiceQueryWordIndex, -4096);
        assert.deepEqual(abi.messages.scriptNotifications, { 570: 426, 571: 429, 572: 428 });
      },
    },
    {
      name: 'legacy63-2.6.1.41',
      pe: structuredTestPE({
        version: '2.6.1.41',
        mainCount: 888,
        blockSizes: [4264, 56, 28],
        systemVoiceRows: 48,
        scriptNotify570: 413,
        slotImmediates: {
          156: 170,
          262: 264,
          272: 293,
          520: 355,
          571: 416,
          572: 415,
          611: 420,
          690: 455,
        },
        sysplayDisp: 0x6000,
        queryDisp: 0x2ccc,
      }),
      check: (abi) => {
        assert.equal(abi.sound.firstMessage, 168);
        assert.equal(abi.configuration.systemVoiceRows, 48);
        assert.equal(abi.configuration.systemVoiceQueryWordIndex, -3277);
        assert.equal(abi.text.resourceMessages.first.cp932, 420);
        assert.equal(abi.text.resourceMessages.first.nv, 437);
      },
    },
    {
      name: 'legacy23-2.6.1.24',
      pe: structuredTestPE({
        version: '2.6.1.24',
        mainCount: 870,
        blockSizes: [2856, 56, 28],
        systemVoiceRows: 32,
        scriptNotify570: 400,
        slotImmediates: {
          156: 168,
          262: 260,
          272: 289,
          520: 344,
          571: 403,
          572: 402,
          611: 407,
          690: 439,
        },
      }),
      check: (abi) => {
        assert.equal(abi.sound.firstMessage, 166);
        assert.deepEqual(abi.configuration.blockSizes, [2856, 56, 28, 12]);
        assert.equal(abi.text.resourceMessages.first.cp932, 407);
        assert.equal(mapABIMessage(abi.profile, 'screen', 'raw', 516), 448);
        assert.equal(mapABIMessage(abi.profile, 'screen', 'canonical', 448), 516);
        assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 353, 40), 324);
        assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 324, 40), 353);
      },
    },
    {
      name: 'legacy19-2.5.3.15',
      pe: structuredTestPE({
        version: '2.5.3.15',
        mainCount: 704,
        blockSizes: [2856, 52, 28],
        systemVoiceRows: 32,
        scriptNotify570: 383,
        slotImmediates: {
          156: 165,
          262: 257,
          272: 278,
          520: 323,
          571: 386,
          572: 385,
          611: 390,
          690: 403,
        },
      }),
      check: (abi) => {
        assert.equal(abi.sound.firstMessage, 163);
        assert.equal(abi.text.cp932TaskKind, 47);
        assert.equal(abi.motion.compactStateBytes, 0x8c);
        assert.deepEqual(abi.configuration.blockSizes, [2856, 52, 28, 12]);
        assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 353, 40), 311);
        assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 311, 40), 353);
        assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 317, 42), 359);
        assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 359, 42), 317);
      },
    },
  ];

  try {
    for (const family of families) {
      clearDynamicABIs();
      const game = source({ [`${family.name}.exe`]: family.pe });
      const selected = await selectNativeProfile(game);
      assert.match(selected.profile, /^dynamic-engine-2\.(?:5|6)\.\d+\.\d+-[0-9a-f]{8}$/);
      const abi = nativeABI(selected.profile);
      family.check(abi);

      // Verify NativeConfiguration and motion checkpoint layout lookup work for dynamic profile
      const cfg = new NativeConfiguration({ profile: selected.profile });
      assert.deepEqual(
        cfg.blocks.map((b) => b.length),
        abi.configuration.blockSizes,
      );
      const motBytes = encodeMotionRecords({ profile: selected.profile, records: new Map() }, 0);
      assert.equal(motBytes.length, 8);

      // Simulate cold reload: wipe dynamicABIs, then restore via selectNativeCheckpointProfile!
      const checkpointState = {
        configuration: { profile: selected.profile },
        nativeModule: selected.module,
      };
      clearDynamicABIs();
      assert.throws(() => nativeABI(selected.profile), /Unregistered CatSystem2 ABI/);
      const restored = await selectNativeCheckpointProfile(game, checkpointState);
      assert.equal(restored.profile, selected.profile);
      assert.strictEqual(nativeABI(restored.profile).engineVersion, abi.engineVersion);

      // Explicit profile mismatch still fails closed
      await assert.rejects(
        selectNativeProfile(game, 'grisaia-jp-engine-2.6.1.23'),
        /does not match requested profile/,
      );
    }
  } finally {
    clearDynamicABIs();
  }
});

test('runtime dynamic ABI derivation fails closed on wrapped, out-of-range, or inconsistent EXEs', async () => {
  const source = (records) => ({
    names: () => Object.keys(records),
    require: async (name) => records[name],
  });
  try {
    clearDynamicABIs();
    // 1. Wrapped sections (.bind, .enigma1, .vmp0, UPX0) rejected
    for (const wrapperName of ['.bind', '.enigma1', '.vmp0', 'UPX0']) {
      const wrapped = structuredTestPE({
        version: '2.6.1.95',
        mainCount: 1091,
        blockSizes: [5628, 72, 32],
        utf8Marker: true,
        wrapperName,
      });
      assert.equal(extractRuntimeNativeAnchors(wrapped), null);
      await assert.rejects(
        selectNativeProfile(source({ 'wrapped.exe': wrapped })),
        /unique reviewed/,
      );
    }

    // 2. Out-of-range major/minor version rejected
    for (const badVersion of ['1.9.0.1', '3.0.0.1']) {
      const badVerPE = structuredTestPE({
        version: badVersion,
        mainCount: 1091,
        blockSizes: [5628, 72, 32],
        utf8Marker: true,
      });
      await assert.rejects(selectNativeProfile(source({ 'bad.exe': badVerPE })), /unique reviewed/);
    }

    // 3. Inconsistent systemVoiceRows vs blockSizes[0] rejected (4264 requires 48 rows, not 32)
    const inconsistentVoice = structuredTestPE({
      version: '2.6.1.41',
      mainCount: 888,
      blockSizes: [4264, 56, 28],
      systemVoiceRows: 32,
      scriptNotify570: 413,
      slotImmediates: {
        156: 170,
        262: 264,
        272: 293,
        520: 355,
        571: 416,
        572: 415,
        611: 420,
        690: 455,
      },
    });
    await assert.rejects(
      selectNativeProfile(source({ 'inconsistent.exe': inconsistentVoice })),
      /unique reviewed/,
    );

    // 4. Missing message offsets on legacy build rejected
    const incompleteLegacy = structuredTestPE({
      version: '2.6.1.41',
      mainCount: 888,
      blockSizes: [4264, 56, 28],
      systemVoiceRows: 48,
    });
    await assert.rejects(
      selectNativeProfile(source({ 'incomplete.exe': incompleteLegacy })),
      /unique reviewed/,
    );

    // 5. Inconsistent modern/SDK-4.01/mid-era anchors fail closed
    const badModernVoice = structuredTestPE({
      version: '2.6.1.95',
      mainCount: 1091,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      systemVoiceRows: 32,
      slotImmediates: { 156: 182, 262: 292, 520: 383, 611: 455 },
    });
    await assert.rejects(
      selectNativeProfile(source({ 'bad-modern-voice.exe': badModernVoice })),
      /unique reviewed/,
    );
    const badModernSound = structuredTestPE({
      version: '2.6.1.95',
      mainCount: 1091,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      systemVoiceRows: 48,
      slotImmediates: { 156: 150, 262: 292, 520: 200 },
    });
    await assert.rejects(
      selectNativeProfile(source({ 'bad-modern-sound.exe': badModernSound })),
      /unique reviewed/,
    );
    const badSdk401 = structuredTestPE({
      version: '2.6.1.75',
      mainCount: 1012,
      blockSizes: [5628, 60, 28],
      systemVoiceRows: 48,
      scriptNotify570: 400,
      slotImmediates: { 156: 170, 262: 281, 520: 372, 611: 400 },
    });
    await assert.rejects(
      selectNativeProfile(source({ 'bad-sdk401.exe': badSdk401 })),
      /unique reviewed/,
    );

    // 6. Cold checkpoint restore rejects mismatched EXE
    const peA = structuredTestPE({
      version: '2.6.1.95',
      mainCount: 1091,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      slotImmediates: { 262: 292 },
    });
    const peB = structuredTestPE({
      version: '2.6.1.96',
      mainCount: 1091,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      slotImmediates: { 262: 292 },
    });
    const selA = await selectNativeProfile(source({ 'game.exe': peA }));
    clearDynamicABIs();
    await assert.rejects(
      selectNativeCheckpointProfile(source({ 'game.exe': peB }), {
        configuration: { profile: selA.profile },
        nativeModule: selA.module,
      }),
      /Unregistered CatSystem2 ABI|Checkpoint does not match/,
    );
  } finally {
    clearDynamicABIs();
  }
});

test('2.5.3.19 compact motion setState preserves display word and singleton movie survives checkpoint restore', async () => {
  assert.equal(
    nativeABIBehavior('utatemeguri-engine-2.5.3.19', 'capabilities.windowBaseAccelerators'),
    true,
  );
  const manager = new MotionManager({ profile: 'utatemeguri-engine-2.5.3.19' });
  const memory = new Uint8Array(256);
  const machine = { bytes: (at, length) => memory.subarray(at, at + length) };
  nativeMotion(0x12b, [1, 0, 12, 24, 36, 100, 0xffffffff, 112, 124], machine, {
    profile: 'utatemeguri-engine-2.5.3.19',
    motion: { get: () => manager, with: (_handle, fn) => fn(manager) },
  });
  assert.equal(new DataView(manager.base.buffer).getInt32(0x8c, true), 1);

  const makeAdapter = () => ({
    open: async () => true,
    play: async () => true,
    stop: async () => true,
    seek: async () => {},
    close: async () => {},
    configure: () => {},
    activate: () => {},
    position: () => 0n,
  });
  const makeMovies = (handles) =>
    new NativeMovies({
      handles,
      create: async () => makeAdapter(),
      disabled: () => false,
      active: () => true,
      audio: () => ({ mute: false, factor: 100 }),
      dimensions: () => [800, 600],
      cursorGate: () => {},
      cursorVisible: () => {},
      inputGate: async () => {},
    });
  const handles1 = new NativeHandles();
  const movies1 = makeMovies(handles1);
  assert.equal(
    (await nativeSingletonMovie(0x109, [0], {}, { id: 7 }, movies1, () => 'op.mpg')).value,
    1,
  );
  assert.equal((await nativeSingletonMovie(0x10a, [], {}, { id: 7 }, movies1, () => '')).value, 1);
  const movieSnap = movies1.snapshot();
  const handleSnap = handles1.snapshot();

  const handles2 = new NativeHandles();
  handles2.restore(handleSnap);
  const movies2 = makeMovies(handles2);
  await movies2.restore(movieSnap);
  assert.equal((await nativeSingletonMovie(0x10d, [], {}, { id: 7 }, movies2, () => '')).value, 1);
  assert.equal((await nativeSingletonMovie(0x10c, [], {}, { id: 7 }, movies2, () => '')).value, 1);
  assert.equal(movies2.sessions.size, 0);
});

test('all registered ABIs route shifted window events 20, 21, and active close/title preparation 158 through sound canonical channel', () => {
  for (const [profile, abi] of Object.entries(NATIVE_ABIS)) {
    const cursorVisibility = abi.messages.cursorVisibility ?? 22,
      eventShift = cursorVisibility - 22;
    assert.equal(
      mapABIMessage(profile, 'sound', 'canonical', 21 + eventShift),
      21,
      `${profile} must map shifted return-to-title event ${21 + eventShift} to canonical 21`,
    );
    assert.doesNotThrow(
      () => mapABIMessage(profile, 'sound', 'canonical', 20 + eventShift),
      `${profile} must accept shifted config event ${20 + eventShift}`,
    );
    const sends158 =
      abi.messages.windowClosePreparation !== false ||
      abi.messages.windowTitleConfirmation?.prepare !== false;
    if (sends158) {
      assert.equal(
        mapABIMessage(profile, 'sound', 'canonical', 158),
        158,
        `${profile} must accept window preparation event 158`,
      );
    }
  }
});

test('encodeDisplayLog pads 7-word blocks when serializing 8-word display log records', () => {
  const encoded = encodeDisplayLog(
    {
      blockBase: 0,
      rowBase: 0,
      scenes: [Uint8Array.of(0x61)],
      blocks: [[0, 0, 1, 0, 0, 0xffffffff, 7]],
      rows: [{ tag: 0, first: Uint8Array.of(0x62), second: new Uint8Array() }],
      speakers: [],
    },
    8,
  );
  const decoded = decodeDisplayLog(encoded, 8);
  assert.deepEqual(decoded.blocks, [[0, 0, 1, 0, 0, 0xffffffff, 7, 0xffffffff]]);
});
