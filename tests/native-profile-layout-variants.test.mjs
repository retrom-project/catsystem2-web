// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readPE } from '../scripts/native-audit.mjs';
import { NativeGlobalFile } from '../src/native/persistence.mjs';
import assert from 'node:assert/strict';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';
import {
  selectNativeProfile,
  selectNativeCheckpointProfile,
  verifyNativeExecutableStructure,
  extractRuntimeNativeAnchors,
  readEngineVersion,
} from '../src/native/profile.mjs';
import {
  nativeABI,
  nativeABIByVersion,
  deriveRuntimeNativeABI,
  refineVerifiedNativeABI,
  runtimeNativeABIObservation,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { BlobFile, GameFiles } from '../src/files.mjs';

test('a registered version can contain a separately proven layout instead of inheriting its version ABI', async () => {
  const bytes = structuredTestPE({
    version: '2.6.1.76',
    mainCount: 1024,
    blockSizes: [5628, 60, 28],
    markers: ['FreeType'],
    slotImmediates: { 262: 281, 520: 372 },
  });
  assert.equal(verifyNativeExecutableStructure(bytes, nativeABIByVersion('2.6.1.76')), null);
  const selected = await selectNativeProfile({
    names: () => ['engine.exe'],
    require: async () => bytes,
  });
  assert.match(selected.profile, /^dynamic-engine-2\.6\.1\.76-/);
  assert.equal(selected.executable.abiObservation.route, 'dynamic');
  assert.equal(nativeABI(selected.profile).engineVersion, '2.6.1.76');
  assert.deepEqual(nativeABI(selected.profile).configuration.blockSizes, [5628, 60, 28, 12]);
  assert.equal(nativeABI(selected.profile).tables.main.count, 1024);
  const broken = bytes.slice();
  broken.fill(0, 0xc00, 0xc00 + 1024 * 4);
  await assert.rejects(
    selectNativeProfile({ names: () => ['engine.exe'], require: async () => broken }),
    /unreviewed/,
  );
});

test('ordinary profile admission consumes the selected layer rather than sibling base engines', async () => {
  const original = structuredTestPE({ mainCount: 1009 });
  const translated = original.slice();
  translated[translated.length - 1] = 1;
  const file = (bytes) => new BlobFile(new Blob([bytes]));
  const input = new Map([
    ['main.kcs', file(Uint8Array.of(1))],
    ['engine.exe', file(original)],
    ['second.exe', file(original)],
    ['.retrom/patches/chs/translated.exe', file(translated)],
  ]);
  const base = new GameFiles(input, { enginePath: 'engine.exe' });
  await base.open();
  assert.equal((await selectNativeProfile(base)).executable.name, 'engine.exe');
  const patched = new GameFiles(input, {
    enginePath: 'engine.exe',
    overlayRoots: ['.retrom/patches/chs'],
  });
  await patched.open();
  const selected = await selectNativeProfile(patched);
  assert.equal(selected.executable.name, 'translated.exe');
  assert.deepEqual(selected.executable.bytes, translated);
});

test('verified ABI refinement changes only proved growth and preserves every existing semantic field', () => {
  const base = nativeABI('amakano2-engine-2.6.1.90'),
    bytes = structuredTestPE({
      version: base.engineVersion,
      mainCount: 1076,
      blockSizes: base.configuration.blockSizes.slice(0, 3),
      utf8Marker: base.capabilities.utf8Text,
      scriptNotify570: base.messages.scriptNotifications?.[570] ?? 437,
    }),
    structure = verifyNativeExecutableStructure(bytes, base),
    anchors = extractRuntimeNativeAnchors(bytes);
  assert.ok(structure);
  assert.equal(
    anchors.wrapperEvidence.globalFileGrowthBytes,
    undefined,
    'structural metadata alone is not a semantic growth proof',
  );
  const facts = { executableSha256: 'e9'.repeat(32), structure, anchors };
  assert.equal(refineVerifiedNativeABI(base, facts), base);
  const proved = {
      ...anchors,
      wrapperEvidence: { ...anchors.wrapperEvidence, globalFileGrowthBytes: 0x80000 },
    },
    refined = refineVerifiedNativeABI(base, { ...facts, anchors: proved });
  assert.match(refined.profile, /^dynamic-engine-/);
  assert.equal(refined.globalFile.growthBytes, 0x80000);
  assert.equal(base.globalFile.growthBytes, 0x10000, 'the registered contract stays immutable');
  assert.equal(refined.tables, base.tables, 'the already verified tables are retained directly');
  const before = structuredClone(base),
    after = structuredClone(refined);
  for (const key of ['profile', 'executableSha256']) {
    delete before[key];
    delete after[key];
  }
  after.globalFile.growthBytes = before.globalFile.growthBytes;
  assert.deepEqual(after, before);
  assert.equal(runtimeNativeABIObservation(refined.profile).templateProfile, base.profile);
  const file = new NativeGlobalFile(0, refined.globalFile.growthBytes);
  file.write(1, new Uint8Array(600000));
  assert.equal(file.used, 600008);
  assert.equal(file.capacity, 0x100000);
  assert.throws(
    () => new NativeGlobalFile(0, base.globalFile.growthBytes).write(1, new Uint8Array(600000)),
    /capacity growth/,
  );
  assert.equal(
    refineVerifiedNativeABI(base, {
      ...facts,
      executableSha256: 'ea'.repeat(32),
      anchors: proved,
      structure: { ...structure, mainCount: base.tables.main.count + 1 },
    }),
    base,
  );
});

test(
  'actual growth helpers require the live wrapper, bucket shifts, both increments and copy offsets',
  {
    skip: !process.env.CATSYSTEM2_GLOBAL_FILE_FIXTURE,
  },
  async () => {
    const data = await readFile(process.env.CATSYSTEM2_GLOBAL_FILE_FIXTURE),
      base = nativeABIByVersion(readEngineVersion(data)),
      game = { names: () => ['engine.exe'], require: async () => data },
      expected = extractRuntimeNativeAnchors(data).wrapperEvidence.globalFileGrowthBytes;
    assert.equal(expected, 0x80000);
    assert.ok(verifyNativeExecutableStructure(data, base));
    const selected = await selectNativeProfile(game),
      refined = nativeABI(selected.profile);
    assert.equal(refined.globalFile.growthBytes, 0x80000);
    assert.equal(selected.executable.abiObservation.route, 'structural');
    assert.equal(selected.executable.abiObservation.templateProfile, base.profile);
    const clean = (abi) => {
      const copy = structuredClone(abi);
      delete copy.profile;
      delete copy.executableSha256;
      copy.globalFile.growthBytes = base.globalFile.growthBytes;
      return copy;
    };
    assert.deepEqual(
      clean(refined),
      clean(base),
      'all tables, messages and existing abilities are identical',
    );
    assert.equal((await selectNativeProfile(game, base.profile)).profile, selected.profile);
    const state = { configuration: { profile: selected.profile }, nativeModule: selected.module };
    clearDynamicABIs();
    assert.equal((await selectNativeCheckpointProfile(game, state)).profile, selected.profile);
    assert.equal(
      (await selectNativeCheckpointProfile(game, state, base.profile)).profile,
      selected.profile,
    );
    const pe = readPE(data),
      mutate = (va, before, after) => {
        const copy = Buffer.from(data),
          at = pe.offset(va);
        assert.equal(copy[at], before);
        copy[at] = after;
        return copy;
      };
    for (const [va, before, after] of [
      [0x59ca60, 0x56, 0x57],
      [0x6ea284, 8, 4],
      [0x6eaec3, 19, 16],
      [0x6eaedb, 8, 1],
      [0x6eaf06, 8, 1],
      [0x6eaeed, 4, 8],
      [0x6eaf1d, 8, 4],
    ])
      assert.equal(
        extractRuntimeNativeAnchors(mutate(va, before, after)).wrapperEvidence
          .globalFileGrowthBytes,
        undefined,
        va.toString(16),
      );
    const wrongCallee = Buffer.from(data),
      at = pe.offset(0x6ea297);
    assert.equal(wrongCallee[at], 0xe8);
    wrongCallee.writeInt32LE(0x6ea270 - 0x6ea29c, at + 1);
    assert.equal(
      extractRuntimeNativeAnchors(wrongCallee).wrapperEvidence.globalFileGrowthBytes,
      undefined,
    );
    const changed = Buffer.concat([data, Buffer.of(1)]);
    await assert.rejects(
      () =>
        selectNativeCheckpointProfile(
          {
            names: () => ['engine.exe'],
            require: async () => changed,
          },
          state,
        ),
      /current native profile/,
    );
  },
);

test('early 2.6.1.x Family 4 executable derives shifted sound messages from PE anchors', async () => {
  const bytes = structuredTestPE({
    version: '2.6.1.14',
    mainCount: 770,
    blockSizes: [2856, 56, 28],
    scriptNotify570: 386,
    systemVoiceRows: 32,
    slotImmediates: {
      156: 164,
      262: 256,
      272: 280,
      520: 328,
      571: 389,
      572: 388,
      611: 393,
      690: 406,
    },
  });
  const selected = await selectNativeProfile({
    names: () => ['cs2.exe'],
    require: async () => bytes,
  });
  assert.match(selected.profile, /^dynamic-engine-2\.6\.1\.14-/);
  const abi = nativeABI(selected.profile);
  assert.equal(abi.sound.firstMessage, 162);
  assert.equal(abi.sound.lastMessage, 193);
  assert.equal(abi.sound.delegateFrom, 194);
  assert.equal(abi.messages.root.soundReset, 177);
  assert.equal(abi.text.resourceMessages.first.cp932, 393);
});

test('dynamic ABI derivation wires soundConfigEx, activeFes and expanded 192-byte sound query slots', async () => {
  const sha = '11'.repeat(32);
  const mid67 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.70',
    executableSha256: sha,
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
        soundQuerySlots: Array.from({ length: 26 }, (_, i) => 938 + i),
        history: false,
        activeFes: true,
      },
    },
  });
  assert.ok(mid67);
  assert.equal(mid67.fes.commonHeads.shared.includes('getsndconfex'), true);
  assert.equal(mid67.fes.commonHeads.shared.includes('setsndconfex'), true);
  assert.equal(
    mid67.fes.commonHeads.reviewedBindings.includes('mid-common-lockactive-int32'),
    true,
  );
  assert.equal(mid67.tables.main.entries[938].status, 'declared');
  assert.equal(mid67.tables.main.entries[963].status, 'declared');

  const legacy48 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.48',
    executableSha256: '22'.repeat(32),
    anchors: {
      mainCount: 934,
      blockSizes: [5628, 56, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3204,
      features: {
        string8: false,
        freeType: false,
        m2Plane: true,
        redirectHeads: false,
        soundConfigEx: false,
        viewport: false,
      },
      soundFirst: 170,
      drawEnable: 270,
      particleTaskMessageStart: 298,
      controlFirst: 357,
      scriptNotifications: { 570: 416, 571: 419, 572: 418 },
      textCp932First: 423,
      screenMosaicFirst: 459,
      hasUtf8FromCP932At1063: false,
      midEmote: {
        driver: false,
        mainSlots: [],
        voiceSelector: false,
        pathIndex: false,
        soundQueries: false,
        history: false,
        activeFes: true,
      },
    },
  });
  assert.ok(legacy48);
  assert.equal(
    legacy48.fes.commonHeads.reviewedBindings.includes('engine63-common-lockactive-int32'),
    true,
  );
  assert.equal(
    legacy48.fes.commonHeads.reviewedBindings.includes('engine63-common-resetactive-null'),
    true,
  );
  assert.equal(legacy48.tables.main.entries[287].status, 'declared');
  assert.equal(legacy48.tables.main.entries[288].status, 'declared');
});

test('startup.xml out-of-namespace <dir> entries keep archives mounted without path-escape throws', async () => {
  const xml =
    '<?xml version="1.0" encoding="utf-8"?><document><APP><title>Escape Test</title></APP><INT>' +
    '<int00><name>image</name><int>image.int</int><ext>hg3</ext><dir>..\\..\\game\\image</dir></int00>' +
    '<int01><name>config</name><int>config.int</int><ext>xml</ext><dir>config</dir></int01>' +
    '</INT></document>';
  const file = (bytes) => new BlobFile(new Blob([bytes]));
  const input = new Map([
    ['main.kcs', file(Uint8Array.of(1))],
    ['config/startup.xml', file(new TextEncoder().encode(xml))],
    ['config/other.xml', file(new TextEncoder().encode('<ok/>'))],
  ]);
  const game = new GameFiles(input);
  await game.open();
  assert.equal(game.title, 'Escape Test');
  assert.deepEqual(game.ignoredStartupDirectories, [
    { archive: 'image.int', directory: '..\\..\\game\\image' },
  ]);
  const candidates = game.nativeSearch.candidates('probe.hg3', 3);
  assert.equal(
    candidates.some((c) => c.kind === 'loose' && c.path.includes('..')),
    false,
  );
});

test('deriveRuntimeNativeABI remaps pre-2.6.1.23 selectionDatabase and displayLog.setBlockLimit tail slots', () => {
  const abi = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.14',
    executableSha256: '4'.repeat(64),
    anchors: {
      mainCount: 770,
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
      hasUtf8FromCP932At1063: false,
    },
  });
  assert.ok(abi);
  assert.equal(abi.tables.main.entries[0x2f8].canonicalID, 0x30b);
  assert.equal(abi.tables.main.entries[0x2f8].name, 'selectionDatabase.create');
  assert.equal(abi.tables.main.entries[0x2fe].canonicalID, 0x311);
  assert.equal(abi.tables.main.entries[0x2fe].name, 'displayLog.setBlockLimit');
  assert.equal(abi.tables.main.entries[0x2ff].canonicalID, 0x312);
  assert.equal(abi.tables.main.entries[0x300].canonicalID, 0x313);
  assert.equal(abi.tables.main.entries[0x301].canonicalID, 0x314);
});

test('selectNativeProfile disambiguates translation launchers and same-version canonical cs2.exe while rejecting conflicts', async () => {
  const base34 = structuredTestPE({
    version: '2.6.1.34',
    mainCount: 882,
    blockSizes: [2856, 56, 28],
    scriptNotify570: 410,
    systemVoiceRows: 32,
    slotImmediates: {
      156: 170,
      262: 264,
      272: 288,
      520: 353,
      571: 413,
      572: 412,
      611: 418,
      690: 453,
    },
  });
  const sibling34 = base34.slice();
  sibling34[0x400] ^= 0x90; // distinct sha256, identical version/structure
  const base35 = structuredTestPE({
    version: '2.6.1.35',
    mainCount: 882,
    blockSizes: [2856, 56, 28],
    scriptNotify570: 410,
    systemVoiceRows: 32,
    slotImmediates: {
      156: 170,
      262: 264,
      272: 288,
      520: 353,
      571: 413,
      572: 412,
      611: 418,
      690: 453,
    },
  });

  // Translation launchers (翻译 / 机翻) are uniquely preferred over base EXEs.
  for (const [baseName, launcherName] of [
    ['eiyuutanP.exe', 'GPT-4.0翻译启动.exe'],
    ['cs2.exe', '机翻启动.exe'],
  ]) {
    const selected = await selectNativeProfile({
      names: () => [baseName, launcherName],
      require: async (name) => (name === launcherName ? sibling34 : base34),
    });
    assert.equal(selected.executable.name, launcherName);
  }

  // Same-version non-localized pair resolves to canonical cs2.exe.
  const canonical = await selectNativeProfile({
    names: () => ['cs2.exe', '真夏の小さな恋物語.exe'],
    require: async (name) => (name === 'cs2.exe' ? base34 : sibling34),
  });
  assert.equal(canonical.executable.name, 'cs2.exe');

  // Two non-canonical non-localized EXEs still fail closed.
  await assert.rejects(
    selectNativeProfile({
      names: () => ['alpha.exe', 'beta.exe'],
      require: async (name) => (name === 'alpha.exe' ? base34 : sibling34),
    }),
    /unique reviewed/,
  );

  // Conflicting engine versions still fail closed even when one is cs2.exe.
  await assert.rejects(
    selectNativeProfile({
      names: () => ['cs2.exe', 'other.exe'],
      require: async (name) => (name === 'cs2.exe' ? base34 : base35),
    }),
    /unique reviewed/,
  );
});

test('extractRuntimeNativeAnchors recovers deep slot 690 screenMosaicFirst when cross-checked by slot 691', async () => {
  const make26118 = (slot690Imm, slot691Imm) => {
    const bytes = structuredTestPE({
      version: '2.6.1.18',
      mainCount: 845,
      blockSizes: [2856, 56, 28],
      scriptNotify570: 392,
      systemVoiceRows: 32,
      slotImmediates: {
        156: 164,
        262: 256,
        272: 280,
        520: 334,
        571: 395,
        572: 394,
        611: 399,
        691: slot691Imm,
      },
    });
    // Place slot 690 handler at .text + 0x500 with 200 NOPs before `push slot690Imm; ret 0x10`
    // so the 140-byte fast scan misses and the slot-691 cross-checked wide scan must succeed.
    const view = new DataView(bytes.buffer);
    const stubOffset = 0x500;
    const raw = 0x400 + stubOffset;
    bytes.fill(0x90, raw, raw + 200);
    bytes[raw + 200] = 0x68;
    view.setUint32(raw + 201, slot690Imm, true);
    bytes.set([0xc2, 0x10, 0x00], raw + 205);
    view.setUint32(0xc00 + 690 * 4, 0x101000 + stubOffset, true);
    return bytes;
  };

  const valid = make26118(412, 413);
  const anchors = extractRuntimeNativeAnchors(valid);
  assert.equal(anchors?.screenMosaicFirst, 412);
  const selected = await selectNativeProfile({
    names: () => ['CS2.EXE'],
    require: async () => valid,
  });
  assert.match(selected.profile, /^dynamic-engine-2\.6\.1\.18-/);

  // Fail closed when slot 690 and slot 691 disagree.
  const mismatch = make26118(410, 413);
  assert.equal(extractRuntimeNativeAnchors(mismatch)?.screenMosaicFirst, null);
  await assert.rejects(
    selectNativeProfile({ names: () => ['CS2.EXE'], require: async () => mismatch }),
    /unique reviewed/,
  );
});
