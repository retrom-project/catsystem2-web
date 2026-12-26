// SPDX-License-Identifier: MPL-2.0
// Zero-asset synthetic regression tests for Wave 1 bytecode static audit fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { abiForEngineVersion, deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { lookupFESCommonHead } from '../src/native/abi/fes-common-heads.mjs';
import { isLocalizedExecutableName } from '../src/native/profile.mjs';
import { NativeConfiguration, nativeConfiguration } from '../src/native/config.mjs';
import { NativeFESConfiguration } from '../src/native/fes-config.mjs';
import { serializeNativePreferences, applyNativePreferences } from '../src/native/preferences.mjs';
import { NativeMovies, nativeMovie } from '../src/native/movie.mjs';
import { NativeDatabase, nativeDatabase } from '../src/native/database.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { FESCoordinator } from '../src/native/fes-coordinator.mjs';
import { FESStringDriver, initializeFESString } from '../src/native/fes-string-driver.mjs';
import { JSTextRuntime } from '../src/native/text-core.mjs';
import { NativeTextTask } from '../src/native/text-task.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { encodeNativeCP932 } from '../src/native/cp932.mjs';
import { EFFEKSEER_FRAME_EXECUTOR } from '../src/effekseer/world.mjs';
import { kcsProgram } from './helpers.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

const utf8 = (text) => new TextEncoder().encode(text);

function buildSyntheticKCDB(columns, rows) {
  const stride = columns.reduce((sum, col) => sum + col.size, 0);
  const body = new Uint8Array(4 + columns.length * 24 + 8 + rows.length * stride);
  const view = new DataView(body.buffer);
  view.setUint32(0, columns.length, true);
  let colAt = 4;
  for (const col of columns) {
    body.set(utf8(col.name).subarray(0, 15), colAt);
    view.setUint32(colAt + 16, col.type ?? 1, true);
    view.setUint32(colAt + 20, col.size, true);
    colAt += 24;
  }
  view.setUint32(colAt, rows.length, true);
  view.setUint32(colAt + 4, stride, true);
  let rowAt = colAt + 8;
  for (const row of rows) {
    let fieldAt = rowAt;
    for (const col of columns) {
      const val = row[col.name];
      if (typeof val === 'number') view.setUint32(fieldAt, val >>> 0, true);
      else if (val instanceof Uint8Array) body.set(val.subarray(0, col.size - 1), fieldAt);
      else if (typeof val === 'string')
        body.set(encodeCP932(val).subarray(0, col.size - 1), fieldAt);
      fieldAt += col.size;
    }
    rowAt += stride;
  }
  const compressed = new Uint8Array(deflateSync(body));
  const out = new Uint8Array(12 + compressed.length);
  out.set(utf8('KCDB'), 0);
  const outView = new DataView(out.buffer);
  outView.setUint32(4, compressed.length, true);
  outView.setUint32(8, body.length, true);
  out.set(compressed, 12);
  return out;
}

test('isLocalizedExecutableName identifies chinesize localized executables cleanly', () => {
  assert.equal(isLocalizedExecutableName('Game_chinesize.exe'), true);
  assert.equal(isLocalizedExecutableName('chinesize.exe'), true);
  assert.equal(isLocalizedExecutableName('Game_CHS.exe'), true);
  assert.equal(isLocalizedExecutableName('Game.exe'), false);
});

test('deriveRuntimeNativeABI supports uniform shifted Modern CP932 channels and rejects drift', () => {
  const anchors = {
    mainCount: 1003,
    blockSizes: [5628, 60, 28, 12],
    systemVoiceRows: 48,
    systemVoiceQueryWordIndex: -3277,
    features: { string8: false, freeType: true },
    drawEnable: 282,
    soundFirst: 180,
    particleTaskMessageStart: 310,
    controlFirst: 373,
    scriptNotifications: { 570: 438, 571: 441, 572: 440 },
    textCp932First: 445,
    screenMosaicFirst: 482,
  };
  const abi = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.76',
    executableSha256: '1'.repeat(64),
    anchors,
  });
  assert.ok(abi, 'expected shifted Modern CP932 ABI to derive');
  assert.equal(abi.xmlEncoding, 'Shift_JIS');
  assert.equal(abi.sound.firstMessage, 178);
  assert.equal(abi.particle.taskMessageStart, 310);
  assert.equal(abi.text.resourceMessages.first.cp932, 445);
  assert.equal(abi.messages.root.soundReset, 193);
  assert.equal(abi.messages.scriptNotifications[570], 438);
  // Messages <= 29 stay unshifted; messages >= 31 shift by +1 relative to engine74 (base offset -2 -> -1).
  assert.equal(mapABIMessage(abi.profile, 'base', 'raw', 13, 0), 13);
  assert.equal(mapABIMessage(abi.profile, 'base', 'raw', 29, 0), 29);
  assert.equal(mapABIMessage(abi.profile, 'base', 'raw', 47, 0), 46);
  assert.equal(mapABIMessage(abi.profile, 'base', 'canonical', 46, 0), 47);
  assert.equal(mapABIMessage(abi.profile, 'draw', 'raw', 212, 0), 211);
  assert.equal(mapABIMessage(abi.profile, 'area', 'raw', 257, 26), 253);
  assert.equal(mapABIMessage(abi.profile, 'drawCommand', 'canonical', 282, 0), 286);
  assert.equal(mapABIMessage(abi.profile, 'sound', 'raw', 179, 0), 178);
  assert.equal(mapABIMessage(abi.profile, 'sound', 'canonical', 178, 0), 179);
  assert.equal(mapABIMessage(abi.profile, 'screen', 'raw', 516, 39), 491);
  assert.equal(mapABIMessage(abi.profile, 'screen', 'canonical', 491, 39), 516);
  assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 353, 40), 349);
  assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 349, 40), 353);
  // Non-uniform delta must still fail closed.
  assert.equal(
    deriveRuntimeNativeABI({
      engineVersion: '2.6.1.76',
      executableSha256: '2'.repeat(64),
      anchors: { ...anchors, soundFirst: 181 },
    }),
    null,
  );
});

test('deriveRuntimeNativeABI promotes 2.6.1.25 extended database and math slots with null policies', () => {
  const abi25 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.25',
    executableSha256: '3'.repeat(64),
    anchors: {
      mainCount: 876,
      blockSizes: [2856, 56, 28, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: -3277,
      features: { string8: false, freeType: false },
      drawEnable: 268,
      soundFirst: 168,
      particleTaskMessageStart: 295,
      controlFirst: 359,
      scriptNotifications: { 570: 410, 571: 413, 572: 412 },
      textCp932First: 417,
      screenMosaicFirst: 461,
    },
  });
  assert.ok(abi25);
  assert.equal(abi25.tables.main.count, 876);
  for (let id = 869; id <= 875; id++)
    assert.equal(abi25.tables.main.entries[id].status, 'declared', `slot ${id}`);
  assert.equal(abi25.database.nullExportPolicy, 'reject-unwritten');
  assert.equal(abi25.database.nullImportPolicy, 'reject-unwritten');
  assert.equal(Object.hasOwn(abi25.unreviewed ?? {}, 'database.nullExportPolicy'), false);
});

test('promoted ABI slots and common bindings match binary-verified versions', () => {
  assert.equal(abiForEngineVersion('2.6.1.23').tables.main.entries[628].status, 'recovered');
  for (const id of [441, 628])
    assert.equal(abiForEngineVersion('2.6.1.63').tables.main.entries[id].status, 'recovered');
  for (const id of [441, 628, 879, 880, 881])
    assert.equal(abiForEngineVersion('2.6.1.67').tables.main.entries[id].status, 'recovered');
  for (const id of [576, 629, 689])
    assert.equal(abiForEngineVersion('2.6.1.74').tables.main.entries[id].status, 'recovered');
  assert.equal(abiForEngineVersion('2.6.1.76').tables.main.entries[629].status, 'recovered');
  for (const id of [1014, 1015, 1016, 1017])
    assert.equal(abiForEngineVersion('2.6.1.76').tables.main.entries[id].status, 'declared');
  for (const ver of ['2.6.1.90', '2.6.1.92']) {
    const abi = abiForEngineVersion(ver);
    assert.equal(abi.configuration.sceneSkip, true);
    assert.equal(abi.text.resourceMessages.maxOperation, 20);
    assert.equal(abi.tables.main.entries[1077].status, 'recovered');
    assert.equal(abi.tables.main.entries[1078].status, 'recovered');
  }
  const abi92 = abiForEngineVersion('2.6.1.92');
  for (const id of [1083, 1084, 1085, 1086])
    assert.equal(abi92.tables.main.entries[id].status, 'recovered');
  const heads23 = abiForEngineVersion('2.6.1.23').fes.commonHeads;
  assert.equal(
    lookupFESCommonHead(heads23, utf8('resetactive')).entry.dispatchBinding,
    'active-reference-null',
  );
  assert.equal(
    lookupFESCommonHead(heads23, utf8('lockactive')).entry.dispatchBinding,
    'active-lock-int32',
  );
});

test('use_sceneskip works across KCS 0x435/0x436, FES getconf/setconf, XML preferences, and gating', () => {
  const cfg90 = new NativeConfiguration({ profile: abiForEngineVersion('2.6.1.90').profile });
  assert.equal(cfg90.getField('scene.useSceneSkip'), 0);
  // Raw uint32 stored without clamping.
  assert.deepEqual(nativeConfiguration(0x435, [5], null, { configuration: cfg90 }), {
    control: 2,
  });
  assert.deepEqual(nativeConfiguration(0x436, [], null, { configuration: cfg90 }), {
    control: 1,
    value: 5,
  });

  const fesCfg90 = new NativeFESConfiguration({ configuration: cfg90 });
  assert.equal(fesCfg90.recognized('use_sceneskip'), true);
  assert.equal(fesCfg90.get('use_sceneskip'), 5);
  assert.equal(fesCfg90.set('use_sceneskip', 1), true);
  assert.equal(cfg90.getField('scene.useSceneSkip'), 1);

  // XML round-trip preserves GAME/use_scene_skip.
  const xmlBytes = serializeNativePreferences(cfg90);
  assert.match(new TextDecoder().decode(xmlBytes), /<use_scene_skip>1<\/use_scene_skip>/);
  const cfg90Reload = new NativeConfiguration({ profile: abiForEngineVersion('2.6.1.90').profile });
  assert.equal(cfg90Reload.getField('scene.useSceneSkip'), 0);
  assert.equal(applyNativePreferences(cfg90Reload, xmlBytes), true);
  assert.equal(cfg90Reload.getField('scene.useSceneSkip'), 1);

  // Older ABIs without sceneSkip remain gated off.
  const cfg76 = new NativeConfiguration({ profile: abiForEngineVersion('2.6.1.76').profile });
  assert.equal(cfg76.getField('scene.useSceneSkip'), undefined);
  assert.equal(nativeConfiguration(0x436, [], null, { configuration: cfg76 }), undefined);
  assert.equal(
    new NativeFESConfiguration({ configuration: cfg76 }).recognized('use_sceneskip'),
    false,
  );
});

test('Effekseer KCS main:1014..1017 forward canonical 569..572 with frame executor and tolerate 0 target', async (t) => {
  const profile = abiForEngineVersion('2.6.1.76').profile;
  const received = [];
  const fakeTask = {
    async message(words, context) {
      received.push({
        id: words[1],
        l: words[3],
        filename: context.payload?.string?.() ?? null,
        hasExecutor:
          Boolean(context.executorEntry) &&
          world.dispatchContext.executorID(context.executorEntry) === EFFEKSEER_FRAME_EXECUTOR,
      });
      return 0;
    },
    async close() {},
  };
  const world = await dataWorld(profile);
  t.after(() => world.close({ flushFiles: false }));
  const efkID = await world.objects.create({ kind: 61, parent: world.root, creator: world.root });
  world.objects.objects.get(efkID).implementation.message = fakeTask.message;
  const targetWord = world.nativeTaskID(efkID);
  const program = kcsProgram(
    [
      // target = 0 should safely no-op across all four commands
      [37, 0],
      [37, 512],
      [43, 0x3f6, 8],
      [37, 0],
      [43, 0x3f7, 4],
      [37, 0],
      [37, 7],
      [43, 0x3f8, 8],
      [37, 0],
      [43, 0x3f9, 4],
      // target = live kind61 task
      [37, targetWord],
      [37, 512],
      [43, 0x3f6, 8],
      [37, targetWord],
      [37, 3],
      [43, 0x3f8, 8],
      [37, targetWord],
      [43, 0x3f9, 4],
      [37, targetWord],
      [43, 0x3f7, 4],
      [59],
    ],
    [[512, 'fx/spark.efk']],
  );
  const origRead = world.game.read.bind(world.game);
  world.game.read = async (name) => (name === 'efk.kcs' ? program : origRead(name));
  const script = await world.spawnScript('efk.kcs');
  await world.runtime.scheduler.execute(script);
  assert.deepEqual(received, [
    { id: 569, l: 0, filename: 'fx/spark.efk', hasExecutor: false },
    { id: 571, l: 3, filename: null, hasExecutor: true },
    { id: 572, l: 0, filename: null, hasExecutor: false },
    { id: 570, l: 0, filename: null, hasExecutor: false },
  ]);
  await world.objects.release(script.id);
});

test('Movie KCS 0x43b..0x43d control pause, resume, and playback rate', async () => {
  const handles = new NativeHandles();
  const events = [];
  const fakeSession = {
    pos: 1230000n,
    async open() {
      return true;
    },
    async play() {
      events.push('play');
      return true;
    },
    async stop() {
      events.push('stop');
      return true;
    },
    async pause() {
      events.push('pause');
      return true;
    },
    async resume() {
      events.push('resume');
      return true;
    },
    setRate(rate) {
      events.push(`rate:${rate}`);
    },
    position() {
      return this.pos;
    },
    configure() {},
    activate() {},
    async close() {},
  };
  const movies = new NativeMovies({
    handles,
    create: async () => fakeSession,
    inputGate: async () => {},
    cursorGate: () => {},
    cursorVisible: () => {},
    dimensions: () => [1280, 720],
  });
  const handle = await movies.open('intro.mpg', 1);
  assert.ok(handle > 0);
  assert.equal(await movies.play(handle, 0), 1);
  assert.deepEqual(await nativeMovie(0x43b, [handle], null, { id: 1 }, movies), {
    control: 1,
    value: 1,
  });
  assert.equal(movies.get(handle).paused, true);
  // Repeated pause while prepared+running still returns 1.
  assert.deepEqual(await nativeMovie(0x43b, [handle], null, { id: 1 }, movies), {
    control: 1,
    value: 1,
  });
  assert.deepEqual(await nativeMovie(0x43c, [handle], null, { id: 1 }, movies), {
    control: 1,
    value: 1,
  });
  assert.equal(movies.get(handle).paused, false);
  assert.deepEqual(await nativeMovie(0x43d, [handle, 150], null, { id: 1 }, movies), {
    control: 1,
    value: 1,
  });
  assert.equal(movies.get(handle).rate, 150);
  // NULL handle writes 0 and returns control = 1 across 0x43b..0x43d.
  assert.deepEqual(await nativeMovie(0x43b, [0], null, { id: 1 }, movies), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(await nativeMovie(0x43c, [0], null, { id: 1 }, movies), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(await nativeMovie(0x43d, [0, 150], null, { id: 1 }, movies), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(events, ['play', 'pause', 'pause', 'resume', 'rate:150']);
  // Stopped (not running) movie returns 0 for pause/resume.
  assert.equal(await movies.stop(handle), 1);
  assert.deepEqual(await nativeMovie(0x43b, [handle], null, { id: 1 }, movies), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(await nativeMovie(0x43c, [handle], null, { id: 1 }, movies), {
    control: 1,
    value: 0,
  });
  await movies.closeHandle(handle, 1);
});

test('NativeDatabase reload (0x43e) and FES dic_* commands match binary semantics', async () => {
  const columns = [
    { name: 'ID', type: 0, size: 4 },
    { name: 'INDEX', type: 1, size: 32 },
    { name: 'TITLE', type: 1, size: 32 },
    { name: 'TITLE_S', type: 1, size: 32 },
    { name: 'IND1', type: 1, size: 64 },
    { name: 'IND2', type: 1, size: 64 },
  ];
  const initialKCDB = buildSyntheticKCDB(columns, [
    {
      ID: 1,
      INDEX: 'beta',
      TITLE: 'Beta Full',
      TITLE_S: 'Beta',
      IND1: 'Line1\\nLine2',
      IND2: 'Second',
    },
    {
      ID: 2,
      INDEX: 'alpha',
      TITLE: 'Alpha Full',
      TITLE_S: 'Alpha',
      IND1: 'EntryA',
      IND2: '',
    },
  ]);
  const updatedKCDB = buildSyntheticKCDB(columns, [
    {
      ID: 1,
      INDEX: 'beta',
      TITLE: 'Beta Reloaded',
      TITLE_S: 'BetaR',
      IND1: 'Updated1\\nUpdated2',
      IND2: 'UpdatedSecond',
    },
    {
      ID: 2,
      INDEX: 'alpha',
      TITLE: 'Alpha Reloaded',
      TITLE_S: 'AlphaR',
      IND1: 'EntryAReloaded',
      IND2: '',
    },
  ]);

  let currentKCDB = initialKCDB;
  const handles = new NativeHandles();
  handles.registerType('database', {
    snapshot: (db) => db.snapshot(),
    restore: (s) => s,
  });
  const db = new NativeDatabase();
  db.filename = 'glossary.dat';
  db.setFormatting(utf8('<br>'), utf8('|'), utf8('>'));
  await db.load(currentKCDB);
  const dbHandle = handles.add('database', db);

  // Set flag bits on beta (bit 0) and alpha (bit 0)
  db.set(utf8('beta'), 0);
  db.set(utf8('alpha'), 0);
  assert.equal(db.appear(utf8('beta')), 1);
  assert.equal(db.maxAppear(utf8('beta')), 3);
  assert.equal(db.maxAppear(utf8('alpha')), 1);
  assert.equal(db.id(utf8('alpha')), 1);
  assert.equal(db.id(utf8('beta')), 2);
  assert.equal(db.id(utf8('missing')), 0);

  // Invoke 0x43e (database.reload): updates text while preserving flags
  currentKCDB = updatedKCDB;
  const reloadReply = await nativeDatabase(
    0x43e,
    [dbHandle],
    { nativeArgument: () => 0 },
    {
      handles,
      read: async () => currentKCDB,
    },
  );
  assert.deepEqual(reloadReply, { control: 2 });
  assert.equal(db.appear(utf8('beta')), 1);
  assert.deepEqual(db.update(utf8('beta')), { isNew: 1, bits: 1 });
  assert.equal(new TextDecoder().decode(db.title(utf8('beta')).title), 'Beta Reloaded');
  assert.equal(new TextDecoder().decode(db.ind(utf8('beta'))), '>Updated1<br>Updated2|');

  // Exercise all 8 dic_* commands + bitcount/cursormove/vram_get/fps_*/m2_* via FESCoordinator.commonHead
  const globals = new Map();
  const strings = new Map();
  const pendingRecords = [];
  let resetViewCalls = 0;
  const fakeM2Obj = { nativeType: 33, nativeM2Playing: true };
  const coordinator = Object.create(FESCoordinator.prototype);
  coordinator.world = {
    profile: abiForEngineVersion('2.6.1.92').profile,
    fesCommonHeads: abiForEngineVersion('2.6.1.92').fes.commonHeads,
    configuration: { screen: { fps: 60 } },
    fpsDisplayEnabled: false,
    m2: { resetView: () => resetViewCalls++ },
    runtime: { handles },
  };
  coordinator.platform = { closed: false };
  coordinator.pendingRecords = pendingRecords;
  coordinator.collection = {
    lookup: (name) => (new TextDecoder().decode(name) === 'm2char' ? fakeM2Obj : null),
    selection: (name) => (new TextDecoder().decode(name) === 'm2char' ? [fakeM2Obj] : []),
  };
  coordinator.instance = {
    waitParameters: { frameThreshold: 0, reference: null },
    argumentBytes: (value) => value,
    operandValue: (value) => Number(new TextDecoder().decode(value)) | 0,
    setGlobal: (index, value) => globals.set(index, value),
    keySkipEnabled: false,
    skipControl: false,
    skipPressed: false,
    commandDelayUntil: null,
  };
  coordinator.writeString = (index, bytes) => strings.set(index, new TextDecoder().decode(bytes));
  const callCommon = (head, ...args) =>
    coordinator.commonHead(utf8(head), args.map(utf8), utf8([head, ...args].join(' ')));

  callCommon('dic_find', String(dbHandle), '10', '1', '0', 'a', 'z');
  assert.equal(globals.get(10), 1);
  assert.equal(strings.get(1), 'alpha');

  callCommon('dic_find', String(dbHandle), '11', '2', '0', 'b', 'b');
  assert.equal(globals.get(11), 1);
  assert.equal(strings.get(2), 'beta');

  callCommon('dic_appear', String(dbHandle), '12', 'beta');
  assert.equal(globals.get(12), 1);

  callCommon('dic_max_appear', String(dbHandle), '13', 'beta');
  assert.equal(globals.get(13), 3);

  callCommon('dic_id', String(dbHandle), '14', 'beta');
  assert.equal(globals.get(14), 2);

  callCommon('dic_title', String(dbHandle), '3', '4', 'beta');
  assert.equal(strings.get(3), 'Beta Reloaded');
  assert.equal(strings.get(4), 'BetaR');

  callCommon('dic_ind', String(dbHandle), '5', 'beta');
  assert.equal(strings.get(5), '>Updated1<br>Updated2|');

  callCommon('dic_update', String(dbHandle), '15', '16', 'beta');
  assert.equal(globals.get(15), 1);
  assert.equal(globals.get(16), 1);

  callCommon('dic_update_clear', String(dbHandle), 'beta');
  callCommon('dic_update', String(dbHandle), '15', '16', 'beta');
  assert.equal(globals.get(15), 0);
  assert.equal(globals.get(16), 0);

  callCommon('dic_update_clear', String(dbHandle));
  callCommon('dic_update', String(dbHandle), '17', '18', 'alpha');
  assert.equal(globals.get(17), 0);
  assert.equal(globals.get(18), 0);

  // NULL handle is safe across dic_*
  callCommon('dic_appear', '0', '19', 'beta');
  assert.equal(globals.get(19), 0);

  // bitcount, cursormove, vram_get, fps_enable, fps_get, m2_resetview, m2_waiteff
  callCommon('bitcount', '20', String(0b10110101));
  assert.equal(globals.get(20), 5);
  callCommon('bitcount', '21', '-1');
  assert.equal(globals.get(21), 32);

  callCommon('cursormove', '320', '240');
  assert.deepEqual(pendingRecords, [{ operation: 'auto-move', x: 320, y: 240 }]);

  callCommon('vram_get', '22', '23');
  assert.equal(globals.get(22), 256);
  assert.equal(globals.get(23), 256);

  callCommon('fps_enable', '1');
  assert.equal(coordinator.world.fpsDisplayEnabled, true);
  callCommon('fps_get', '24', '25');
  assert.equal(globals.get(24), 60);
  assert.equal(globals.get(25), 60);

  callCommon('m2_resetview');
  assert.equal(resetViewCalls, 1);

  assert.deepEqual(callCommon('m2_waiteff', 'm2char'), { binding: 'native-wait', word: -5 });
  coordinator.instance.commandDelayUntil = -5;
  assert.equal(await coordinator.pollWait(), false);
  fakeM2Obj.nativeM2Playing = false;
  assert.equal(await coordinator.pollWait(), true);
  assert.equal(coordinator.instance.commandDelayUntil, null);
});

test('STRING8 drawarea (op 20) and strsj (CP932 to UTF-8) work end-to-end', async () => {
  const profile = abiForEngineVersion('2.6.1.90').profile;
  const config = new NativeConfiguration({ profile });
  const textRuntime = new JSTextRuntime(
    { profile },
    {
      glyphs: {
        ready: async () => {},
        prepareConfiguration: async () => {},
        measure: (_font, ch) => ({ width: ch.charCodeAt(0) > 127 ? 20 : 10, height: 20 }),
        advance: () => 20,
        close: () => {},
        snapshot: () => [],
        restore: () => {},
      },
    },
  );
  const writer = await textRuntime.create('utf8');
  await writer.append('Hello');
  const [w, h] = await writer.drawArea();
  assert.ok(w > 0 && h > 0, `expected positive drawArea, got [${w}, ${h}]`);

  // NativeTextTask op 20 stores drawArea into memory[w] and memory[l]
  const stored = new Map();
  const fakeTask = Object.create(NativeTextTask.prototype);
  fakeTask.record = { kind: 63, id: 10 };
  fakeTask.world = { profile };
  fakeTask.service = {
    publications: new Map(),
    flushingPublication: null,
    runtime: async () => textRuntime,
  };
  fakeTask.text = { writer: writer.pointer, output: 0 };
  const first = fakeTask.firstMessage;
  await fakeTask.message([1, first + 20, 0, 4], {
    payload: { store: (at, val) => stored.set(at, val) },
  });
  assert.deepEqual([stored.get(0), stored.get(4)], [w, h]);

  // FESStringDriver strsj converts CP932 bytes to UTF-8 and drawarea outputs globals
  const driver = new FESStringDriver(
    { profile, configuration: config },
    { cacheFor: () => ({}), lookup: () => null, imageDataFor: () => null },
  );
  const obj = initializeFESString(
    { nativeType: 37, handle: 1 },
    { profile, configuration: config },
  );
  const outGlobals = new Map();
  const fakeInstance = {
    player: { host: {} },
    setGlobal: (idx, val) => outGlobals.set(idx, val),
    value: (v) => Number(v) | 0,
  };
  const sjisBytes = encodeNativeCP932('日本語');
  await driver.command(fakeInstance, obj, 'strsj', [], { inputBytes: sjisBytes });
  assert.equal(new TextDecoder('utf-8').decode(obj.nativeTextState.source), '日本語');
  obj.nativeTextState.drawArea = [w, h];
  await driver.command(fakeInstance, obj, 'drawarea', [5, 6]);
  assert.equal(outGlobals.get(5), w);
  assert.equal(outGlobals.get(6), h);
  await driver.command(fakeInstance, obj, 'drawarea', [-1, 7]);
  assert.equal(outGlobals.has(-1), false);
  assert.equal(outGlobals.get(7), h);
  await textRuntime.close();
});
