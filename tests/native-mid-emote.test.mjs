// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeABI, deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';
import { lookupFESCommonHead } from '../src/native/abi/fes-common-heads.mjs';
import { FESCoordinator } from '../src/native/fes-coordinator.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { emoteM2SequenceFiles, emoteM2Programs } from './fixtures/emote-m2-sequences.mjs';
import { kcsProgram } from './helpers.mjs';
import { nativeFESCommonHeadsForExecutable } from '../src/native/profile.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { NativeSoundConfiguration } from '../src/native/sound-config.mjs';
import { parseXML } from '../src/xml.mjs';
import { encodeDisplayLog } from '../src/native/text-log.mjs';

const bytes = (text) => new TextEncoder().encode(text);

const anchors = {
  mainCount: 972,
  blockSizes: [5628, 60, 28, 12],
  systemVoiceRows: 48,
  systemVoiceQueryWordIndex: -4426,
  features: { string8: false, freeType: true, m2Plane: true, redirectHeads: true },
  soundFirst: 177,
  drawEnable: 276,
  particleTaskMessageStart: 304,
  controlFirst: 367,
  scriptNotifications: { 570: 425, 571: 428, 572: 427 },
  textCp932First: 432,
  screenMosaicFirst: 469,
  hasUtf8FromCP932At1063: false,
};
let sequence = 0;
const derive = (evidence) =>
  deriveRuntimeNativeABI({
    engineVersion: '2.6.9.117',
    executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
    anchors: { ...anchors, midEmote: evidence },
  });
const proved = {
  driver: true,
  mainSlots: [906, 907, 908, 909, 921, 925],
  voiceSelector: true,
  pathIndex: true,
  soundQueries: true,
  soundKeyQueries: [955, 958, 960],
  history: true,
  activeFes: true,
};

test('independent mid-era contracts promote only proved slots and keep unrelated functions protected', () => {
  const abi = derive(proved),
    exact = nativeABI('harukaze-engine-2.6.1.68');
  assert.equal(abi.plugins.emoteDriver, 'native');
  assert.equal(abi.startup.applicationServices.includes('m2'), true);
  for (const id of [
    906, 907, 908, 909, 921, 925, 938, 939, 942, 943, 944, 946, 949, 953, 954, 955, 958, 960, 961,
    966, 967, 969, 971,
  ]) {
    const got = abi.tables.main.entries[id],
      expected = exact.tables.main.entries[id];
    assert.equal(got.name, expected.name, `slot ${id}`);
    assert.equal(got.canonicalID, expected.canonicalID);
    assert.deepEqual(got.signature, expected.signature);
  }
  const fallback = derive(null);
  for (const id of [
    910, 911, 922, 923, 926, 927, 928, 933, 940, 941, 945, 947, 948, 950, 962, 968, 970,
  ]) {
    assert.deepEqual(
      abi.tables.main.entries[id],
      fallback.tables.main.entries[id],
      `unproved slot ${id}`,
    );
  }
  assert.equal(fallback.plugins.emoteDriver, null);
  assert.equal(fallback.tables.main.entries[925].status, 'constant-zero');
  assert.equal(fallback.tables.main.entries[969].status, 'unknown');
  assert.equal(
    derive({ ...proved, soundKeyQueries: [955, 958] }).tables.main.entries[960].status,
    'unknown',
  );
  assert.equal(
    derive({ ...proved, soundQueries: false }).tables.main.entries[960].status,
    'unknown',
  );
  assert.equal(derive({ ...proved, pathIndex: false }).tables.main.entries[971].status, 'unknown');
  for (const evidence of [
    { ...proved, voiceSelector: false },
    { ...proved, driver: false },
  ])
    assert.equal(derive(evidence).tables.main.entries[961].status, 'unknown');
  const onlySound = derive({
    ...proved,
    driver: false,
    mainSlots: [],
    history: false,
    activeFes: false,
  });
  assert.equal(onlySound.plugins.emoteDriver, null);
  assert.equal(onlySound.tables.main.entries[943].name, 'sound.filename.volume');
  assert.equal(onlySound.tables.main.entries[969].status, 'unknown');
  assert.equal(
    lookupFESCommonHead(onlySound.fes.commonHeads, bytes('lockactive')).entry.dispatchBinding,
    null,
  );
});

test('proved key queries distinguish current volume, master volume and mute through real Script calls', async (t) => {
  const abi = derive(proved),
    selectors = ['VOICE', 'Leaf', 'Unset', 'missing', '表', 'voice.ogg', 'ABCDEFGHIJKLMNOPQ'],
    configuration = new NativeSoundConfiguration({
      profile: abi.profile,
      document: parseXML(
        '<document><PART><voice><volume>31</volume><mastervol>47</mastervol><mute>7</mute><part><Leaf><volume>23</volume><mastervol>37</mastervol><mute>3</mute></Leaf><表><volume>61</volume><mastervol>19</mastervol><mute>9</mute></表></part></voice><Unset><volume>-1</volume><mastervol>-1</mastervol><mute>-1</mute></Unset><abcdefghijklmnopq><volume>13</volume><mastervol>29</mastervol><mute>0</mute></abcdefghijklmnopq></PART></document>',
      ),
    }),
    before = configuration.snapshot(),
    world = await dataWorld(
      abi.profile,
      {
        'keys.kcs': kcsProgram(
          selectors
            .flatMap((_, i) =>
              [955, 958, 960].flatMap((id, j) => [
                [37, 512 + i * 64],
                [43, id, 4],
                [38, 80 + (i * 3 + j) * 4],
              ]),
            )
            .concat([[59]]),
          selectors.map((text, i) => [512 + i * 64, text]),
        ),
      },
      { soundConfiguration: configuration },
    );
  t.after(() => world.close({ flushFiles: false }));
  const task = await world.spawnScript('keys.kcs');
  await world.runtime.scheduler.execute(task);
  assert.deepEqual(
    Array.from({ length: selectors.length * 3 }, (_, i) => task.machine.load(80 + i * 4)),
    [
      31, 47, 7, 23, 37, 3, 0xffffffff, 0xffffffff, 0, 100, 100, 100, 61, 19, 9, 100, 100, 100, 13,
      29, 0,
    ],
  );
  assert.deepEqual(configuration.snapshot(), before);
  assert.equal(
    world.runtime.abiObservations.snapshot().records.find((r) => r.id === 960).evidence
      .midEmoteContract.group,
    'soundKeyQueries',
  );
  await world.objects.release(task.id);
});

test('a derived kind54 owns the existing model lifecycle and exposes its proved support query through a real VM', async () => {
  const abi = derive(proved),
    world = await dataWorld(
      abi.profile,
      {
        ...emoteM2SequenceFiles(),
        'probe.kcs': kcsProgram([[43, 925, 0], [38, 64], [59]]),
        'finish.kcs': kcsProgram([[37, [0x13, 64]], [43, 908, 4], [59]]),
        'load.kcs': kcsProgram([
          [37, 0x12345678],
          [37, [0x13, 68]],
          [37, [0x13, 64]],
          [37, 0],
          [43, 906, 12],
          [38, 72],
          [59],
        ]),
        'voice.kcs': kcsProgram([
          [37, 0x12345678],
          [37, [0x13, 68]],
          [37, [0x13, 64]],
          [37, 7],
          [37, 9],
          [43, 961, 16],
          [38, 72],
          [59],
        ]),
        'path-index.kcs': kcsProgram([[37, [0x13, 64]], [43, 971, 4], [38, 72], [59]]),
      },
      { initialize: false },
    );
  world.game.width = world.game.height = 64;
  world.game.resolveCategory = (name, category) => (category === 'm2psb' ? name + '.psb' : name);
  world.game.readCategory = (name, category) =>
    world.game.read(world.game.resolveCategory(name, category));
  world.game.requireCategory = (name, category) =>
    world.game.require(world.game.resolveCategory(name, category));
  try {
    await world.initialize('case.kcs');
    const id = await world.objects.create({ kind: 54, parent: world.root }),
      task = world.graphics.get(id);
    const loader = await world.spawnScript('load.kcs');
    loader.machine.store(64, 128);
    loader.machine.store(68, world.nativeTaskID(id));
    loader.machine.writeString(emoteM2Programs[0], 128);
    await world.runtime.scheduler.execute(loader);
    assert.equal(loader.machine.halted, true);
    assert.equal(
      loader.machine.load(72),
      0x12345678,
      'control2 consumes arguments and leaves no result word',
    );
    loader.machine.writeString('changed after the native call', 128);
    assert.equal(
      task.program,
      emoteM2Programs[0],
      'the model owns its program after the VM buffer changes',
    );
    assert.equal(task.model.pose.model, 'authored');
    assert.equal(world.m2.tasks.get(id), task);
    const selector = await world.spawnScript('voice.kcs');
    selector.machine.store(64, 128);
    selector.machine.store(68, world.nativeTaskID(id));
    selector.machine.writeString('authored-selector', 128);
    await world.runtime.scheduler.execute(selector);
    assert.equal(selector.machine.load(72), 0x12345678);
    assert.equal(selector.machine.halted, true);
    selector.machine.writeString('changed after the selector call', 128);
    assert.equal(task.m2.voiceName, 'authored-selector');
    assert.equal(task.m2.voiceBank, 7);
    assert.equal(task.m2.voiceFlags, 9);
    const program = await world.spawnScript('probe.kcs');
    await world.runtime.scheduler.execute(program);
    assert.equal(program.machine.load(64), 1);
    assert.equal(program.machine.halted, true);
    const finish = await world.spawnScript('finish.kcs');
    finish.machine.store(64, world.nativeTaskID(id));
    await world.runtime.scheduler.execute(finish);
    assert.equal(finish.machine.halted, true);
    assert.ok(
      task.model.finishHold,
      'the real time/skip wrapper reaches the existing model finish operation',
    );
    assert.equal(task.model.busy, false);
    for (const count of [0, 1, 3]) {
      const scene = new NativeSceneData(),
        query = await world.spawnScript('path-index.kcs');
      for (let i = 0; i < count; i++) scene.history.appendPath(`scene-${i}`, i);
      query.machine.store(64, world.runtime.handles.add('scene-data', scene));
      await world.runtime.scheduler.execute(query);
      assert.equal(query.machine.load(72) | 0, count - 1);
      assert.equal(query.machine.halted, true);
    }
    const nullQuery = await world.spawnScript('path-index.kcs');
    nullQuery.machine.store(64, 0);
    await world.runtime.scheduler.execute(nullQuery);
    assert.equal(nullQuery.machine.load(72) | 0, -1);
    task.unloadModel();
    assert.equal(task.model, null);
    assert.equal(world.m2.documents.size, 0);
  } finally {
    await world.close({ flushFiles: false });
  }
  const fallback = await dataWorld(derive(null).profile, {}, { initialize: false });
  try {
    await assert.rejects(fallback.objects.create({ kind: 54 }), /reviewed|unreviewed/i);
  } finally {
    await fallback.close({ flushFiles: false });
  }
  assert.equal(nativeABI('sdk-4.01-engine-2.6.1.74').plugins.emoteDriver, 'placeholder');
});

test('VM calls to unproved cold-load and key-query tails retain the existing unknown-slot protection', async () => {
  for (const [id, words, missing] of [
    [955, 1, 'soundKeyQueries'],
    [958, 1, 'soundKeyQueries'],
    [960, 1, 'soundKeyQueries'],
    [961, 4, 'voiceSelector'],
    [971, 1, 'pathIndex'],
  ]) {
    const abi = derive({ ...proved, [missing]: missing === 'soundKeyQueries' ? [] : false }),
      world = await dataWorld(
        abi.profile,
        {
          'unproved.kcs': kcsProgram([
            ...Array.from({ length: words }, () => [37, 0]),
            [43, id, words * 4],
            [59],
          ]),
        },
        { initialize: false },
      );
    try {
      await world.initialize('case.kcs');
      const task = await world.spawnScript('unproved.kcs');
      await assert.rejects(world.runtime.scheduler.execute(task), /Unsupported.*native/i);
    } finally {
      await world.close({ flushFiles: false });
    }
  }
});

test('reviewed mid-era active records reuse the existing signed lock and null reference handlers', () => {
  const registration = nativeABI('harukaze-engine-2.6.1.68').fes.commonHeads,
    coordinator = Object.create(FESCoordinator.prototype);
  coordinator.pendingRecords = [];
  coordinator.instance = {
    argumentBytes: (value) => value,
    operandValue: (value) => Number(new TextDecoder().decode(value)),
  };
  assert.equal(
    lookupFESCommonHead(registration, bytes('lockactive')).entry.dispatchBinding,
    'active-lock-int32',
  );
  assert.equal(
    lookupFESCommonHead(registration, bytes('resetactive')).entry.dispatchBinding,
    'active-reference-null',
  );
  assert.equal(coordinator.lockActive([bytes('-7')]), -3);
  assert.equal(coordinator.lockActive([]), -3);
  assert.equal(coordinator.resetActive(), 0);
  assert.deepEqual(coordinator.pendingRecords, [
    { operation: 'active-lock', value: -7 },
    { operation: 'active-lock', value: 0 },
    { operation: 'active-reference', reference: null },
  ]);
  assert.equal(
    lookupFESCommonHead(
      nativeABI('utatemeguri-engine-2.5.3.19').fes.commonHeads,
      bytes('lockactive'),
    ).kind,
    'absent',
  );
  for (const profile of [
    'grisaia2-jp-engine-2.6.1.37',
    'futsuuno-engine-2.6.1.39',
    'grisaia3-jp-engine-2.6.1.58',
    'rebellions-jp-engine-2.6.1.63',
    'bokutomo-engine-2.6.1.67',
  ]) {
    assert.equal(
      lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytes('lockactive')).entry
        .dispatchBinding,
      'active-lock-int32',
    );
    assert.equal(
      lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytes('resetactive')).entry
        .dispatchBinding,
      'active-reference-null',
    );
  }
});

test('unproved structural executables retain the previous common binding despite a forged observation', () => {
  const profile = 'harukaze-engine-2.6.1.68',
    before = nativeABI(profile).fes.commonHeads,
    registration = nativeFESCommonHeadsForExecutable(profile, {
      name: 'unknown.exe',
      bytes: new Uint8Array(64),
      abiObservation: {
        route: 'structural',
        executableSha256: '0'.repeat(64),
        anchors: { ...anchors, midEmote: proved },
      },
    });
  for (const name of ['lockactive', 'resetactive']) {
    assert.equal(lookupFESCommonHead(registration, bytes(name)).entry.dispatchBinding, null);
    assert.notEqual(lookupFESCommonHead(before, bytes(name)).entry.dispatchBinding, null);
  }
  assert.equal(
    lookupFESCommonHead(registration, bytes('wait')).entry.dispatchBinding,
    'native-wait',
  );
  const coordinator = Object.create(FESCoordinator.prototype);
  coordinator.world = { profile, fesCommonHeads: registration };
  coordinator.instance = { argumentBytes: (value) => value };
  assert.throws(
    () => coordinator.commonHead(bytes('lockactive'), [], bytes('lockactive')),
    /handler is pending: lockactive/,
  );
  assert.equal(
    nativeFESCommonHeadsForExecutable(profile, null),
    before,
    'explicit reviewed profile stays a valid authored contract',
  );
});

test('independent expanded sound evidence uses canonical query identities and preserves all unproved slots', () => {
  const soundQuerySlots = Array.from({ length: 26 }, (_, i) => 938 + i);
  const evidence = {
    ...proved,
    driver: false,
    mainSlots: [],
    soundQueries: false,
    soundKeyQueries: [],
    soundQuerySlots,
  };
  const abi = derive(evidence),
    baseline = derive({ ...evidence, soundQuerySlots: [] }),
    canonical = nativeABI('nekopara-vol3-engine-2.6.1.76');
  for (const id of soundQuerySlots) {
    assert.equal(
      abi.tables.main.entries[id].name,
      canonical.tables.main.entries[id].name,
      `slot ${id}`,
    );
    assert.equal(abi.tables.main.entries[id].canonicalID ?? id, id);
    assert.deepEqual(
      abi.tables.main.entries[id].signature,
      canonical.tables.main.entries[id].signature,
    );
  }
  for (const id of [933, 964, 965, 968, 970])
    assert.deepEqual(abi.tables.main.entries[id], baseline.tables.main.entries[id]);
  assert.equal(baseline.tables.main.entries[938].status, 'unknown');
  assert.equal(abi.plugins.emoteDriver, null);
});

test('proved CGL header layouts reach Main458 while an unproved reader retains its exact width', async (t) => {
  const supported = derive({ ...proved, driver: false, headerCGLists: true }),
    guarded = derive(null);
  assert.deepEqual(supported.gallery.listVariantWidth, [64, 256]);
  assert.equal(guarded.gallery.listVariantWidth, 64);
  const list = (width, filename) => {
    const prefix = width === 256 ? 4 : 0,
      bytes = new Uint8Array(prefix + 12 + 72 + width),
      view = new DataView(bytes.buffer),
      encoder = new TextEncoder();
    if (prefix) view.setUint32(0, 0x004c4743, true);
    view.setUint32(prefix + 8, 1, true);
    bytes.set(encoder.encode('Opening'), prefix + 16);
    view.setUint32(prefix + 12 + 68, 1, true);
    bytes.set(encoder.encode(filename), prefix + 12 + 72);
    return bytes;
  };
  const wideName = 'image_' + 'x'.repeat(90) + ',0',
    files = { 'wide.dat': list(256, wideName), 'legacy.dat': list(64, 'image,0') },
    wideWorld = await dataWorld(supported.profile, files),
    oldWorld = await dataWorld(guarded.profile, files);
  t.after(async () => {
    await wideWorld.close({ flushFiles: false });
    await oldWorld.close({ flushFiles: false });
  });
  const load = async (world, name, handle) => {
    world.main.machine.writeString(name, 64);
    return world.runtime.native('main', 458, [handle, 64], world.main.machine, world.main);
  };
  const create = async (world) =>
    (await world.runtime.native('main', 419, [], world.main.machine, world.main)).value;
  const wide = await create(wideWorld),
    old = await create(oldWorld);
  assert.equal((await load(wideWorld, 'wide.dat', wide)).control, 2);
  assert.equal(
    wideWorld.runtime.handles.get(wide, 'cg-registration').list.groups[0].variants[0],
    wideName,
  );
  await load(wideWorld, 'legacy.dat', wide);
  assert.equal(wideWorld.runtime.handles.get(wide, 'cg-registration').list.variantWidth, 64);
  await assert.rejects(
    () => load(oldWorld, 'wide.dat', old),
    /variant width 256 does not match 64/,
  );
  await load(oldWorld, 'legacy.dat', old);
  assert.equal(oldWorld.runtime.handles.get(old, 'cg-registration').list.variantWidth, 64);
});

test('proved history transfers preserve modern header/strings/extra through real persistence calls and cold restoration', async (t) => {
  const supported = derive({
      ...proved,
      driver: false,
      history: false,
      modernHistoryRecords: true,
    }),
    guarded = derive(null);
  assert.equal(supported.scene.legacyHistoryRecords, false);
  assert.equal(guarded.scene.legacyHistoryRecords, true);
  const files = { 'idle.kcs': kcsProgram([[59]]) },
    world = await dataWorld(supported.profile, files),
    oldWorld = await dataWorld(guarded.profile, files);
  let fresh;
  t.after(async () => {
    await world.close({ flushFiles: false });
    await oldWorld.close({ flushFiles: false });
    await fresh?.close({ flushFiles: false });
  });
  const writer = await world.spawnScript('idle.kcs', {
      parent: world.main.id,
      initialExecute: false,
    }),
    reader = await world.spawnScript('idle.kcs', { parent: world.main.id, initialExecute: false }),
    source = world.runtime.sceneData(writer, true),
    destination = world.runtime.sceneData(reader, true),
    m = world.main.machine,
    call = (id, args) => world.runtime.native('main', id, args, m, world.main),
    file = (await call(238, [0x80000001])).value;
  source.history.markSeen('main', 9);
  source.history.appendPath('main', 7);
  source.history.setString(0, 1, 2, Uint8Array.of(65, 66));
  source.history.path[0].extra = Uint8Array.of(1, 2, 3);
  const sourceID = world.nativeTaskID(writer.id),
    destinationID = world.nativeTaskID(reader.id);
  assert.deepEqual(await call(239, [file, 10, sourceID, 0, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(239, [file, 11, sourceID, 1, 1]), { control: 1, value: 1 });
  const css = world.runtime.handles.get(file, 'global-file'),
    seen = css.read(10),
    path = css.read(11);
  assert.equal(seen.length, 52);
  assert.equal(path.length, 4 + 48 + 72 + 3);
  assert.deepEqual([...seen.subarray(0, 4)], [0, 0, 0, 0]);
  assert.deepEqual(await call(249, [file, 10, destinationID, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(249, [file, 11, destinationID, 1]), { control: 1, value: 1 });
  assert.deepEqual(destination.history.encode('seen', true), seen);
  assert.deepEqual(destination.history.encode('path', true), path);
  await call(219, []);
  assert.deepEqual(await call(234, [sourceID]), { control: 1, value: 1 });
  assert.deepEqual(world.runtime.sceneData(world.main).history.encode('seen', true), seen);
  assert.deepEqual(world.runtime.sceneData(world.main).history.encode('path', true), path);
  const sourceHandle = world.runtime.handles.add('scene-data', source),
    destinationHandle = world.runtime.handles.add('scene-data', destination);
  assert.deepEqual(await call(385, [file, 12, sourceHandle, 1, 1]), { control: 1, value: 1 });
  assert.deepEqual(await call(386, [file, 12, destinationHandle, 1]), { control: 1, value: 1 });
  css.write(13, seen.subarray(0, 51));
  await assert.rejects(async () => call(249, [file, 13, destinationID, 0]), /range/);
  const legacy = source.history.encode('seen', false, true);
  css.write(14, legacy);
  await call(249, [file, 14, destinationID, 0]);
  assert.equal(destination.history.seenValue('main'), 9);
  fresh = await dataWorld(supported.profile, files, { initialize: false });
  await fresh.restore(structuredClone(world.snapshot()));
  const freshReader = fresh.runtime.scheduler.tasks.get(reader.id),
    freshMain = fresh.main;
  assert.deepEqual(
    await fresh.runtime.native(
      'main',
      249,
      [file, 11, fresh.nativeTaskID(reader.id), 1],
      freshMain.machine,
      freshMain,
    ),
    { control: 1, value: 1 },
  );
  assert.deepEqual(fresh.runtime.sceneData(freshReader).history.encode('path', true), path);
  const oldReader = await oldWorld.spawnScript('idle.kcs', {
      parent: oldWorld.main.id,
      initialExecute: false,
    }),
    oldData = oldWorld.runtime.sceneData(oldReader, true),
    oldMain = oldWorld.main,
    oldCall = (id, args) => oldWorld.runtime.native('main', id, args, oldMain.machine, oldMain),
    oldFile = (await oldCall(238, [0x80000001])).value;
  oldWorld.runtime.handles.get(oldFile, 'global-file').write(10, seen);
  await assert.rejects(
    async () => oldCall(249, [oldFile, 10, oldWorld.nativeTaskID(oldReader.id), 0]),
    /range 40\+648 exceeds 52/,
  );
  assert.deepEqual(oldData.history.seen, []);
});

test('proved Main1002 executes configured byte replacements through a real VM and keeps other builds protected', async (t) => {
  const make = (enabled) =>
      deriveRuntimeNativeABI({
        engineVersion: '2.6.9.117',
        executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
        anchors: {
          ...anchors,
          mainCount: 1024,
          midEmote: { ...proved, driver: false, scriptReplacements: enabled },
        },
      }),
    abi = make(true),
    guarded = make(false),
    startup = parseXML(
      '<SCRIPT><replace>' +
        '<r00><find>b</find><rep>c</rep></r00>' +
        '<r01><find>a</find><rep>b</rep></r01><r02><find>a</find><rep>wrong</rep></r02>' +
        '<r03><find>x</find></r03><r04><find>c</find><rep>d</rep></r04>' +
        '</replace></SCRIPT>',
    ),
    sentinel = 0x76543210,
    program = kcsProgram(
      [[37, sentinel], [37, 512], [37, 256], [43, 1002, 8], [59]],
      [[256, 'aba']],
    ),
    files = { 'replacement.kcs': program },
    world = await dataWorld(abi.profile, files, { startup }),
    unproved = await dataWorld(guarded.profile, files, { startup });
  let fresh;
  t.after(async () => {
    await world.close({ flushFiles: false });
    await unproved.close({ flushFiles: false });
    await fresh?.close({ flushFiles: false });
  });
  assert.equal(guarded.tables.main.entries[1002].status, 'unknown');
  const run = async (target) => {
    const task = await target.spawnScript('replacement.kcs', {
      parent: target.main.id,
      initialExecute: false,
    });
    task.machine.bytes(512, 6).fill(0xa5);
    await target.runtime.scheduler.execute(task);
    assert.equal(task.machine.pop(), sentinel, 'void control2 leaves the prior result word intact');
    assert.equal(task.machine.string(512), 'ccc');
    assert.deepEqual([...task.machine.bytes(512, 6)], [99, 99, 99, 0, 0, 0xa5]);
    task.machine.writeString('aba', 256);
    assert.deepEqual(await target.runtime.native('main', 1002, [256, 256], task.machine, task), {
      control: 2,
    });
    assert.equal(
      task.machine.string(256),
      'ccc',
      'source/destination alias preserves the source snapshot',
    );
  };
  await run(world);
  fresh = await dataWorld(abi.profile, files, { startup, initialize: false });
  await fresh.restore(structuredClone(world.snapshot()));
  await run(fresh);
  const unknown = await unproved.spawnScript('replacement.kcs', {
    parent: unproved.main.id,
    initialExecute: false,
  });
  await assert.rejects(() => unproved.runtime.scheduler.execute(unknown), /Unsupported.*0x3ea/);
});

test('proved scene checkpoints retain selected banks, byte-sized chains and cold World ownership', async (t) => {
  const makeABI = (enabled) =>
      deriveRuntimeNativeABI({
        engineVersion: '2.6.9.117',
        executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
        anchors: {
          ...anchors,
          mainCount: 1024,
          midEmote: { ...proved, driver: false, sceneCheckpoints: enabled },
        },
      }),
    abi = makeABI(true),
    guarded = makeABI(false),
    files = {
      'localstr.xml': bytes(
        `<?xml version="1.0" encoding="${abi.xmlEncoding}"?><document><localstr>4,9</localstr></document>`,
      ),
    },
    makeWorld = async (profile, initialize = false) => {
      const world = await dataWorld(profile, files, { initialize });
      world.configuration.variableRanges.local.fill(0);
      world.configuration.variableRanges.local.set([2, 2]);
      return world;
    },
    world = await makeWorld(abi.profile),
    unproved = await makeWorld(guarded.profile);
  let fresh;
  t.after(async () => {
    await world.close({ flushFiles: false });
    await unproved.close({ flushFiles: false });
    await fresh?.close({ flushFiles: false });
  });
  for (const target of [world, unproved]) await target.initialize('case.kcs');
  const task = world.main,
    machine = task.machine,
    call = (id, args = []) => world.runtime.native('main', id, args, machine, task);
  await call(209, [64]);
  const scene = (await call(323)).value,
    data = world.runtime.handles.get(scene, 'scene-data'),
    variables = world.runtime.variableBank(task, false),
    strings = world.runtime.stringBank(task, false);
  machine.writeString('localstr.xml', 64);
  data.history.appendPath('first', 11);
  variables.set(2, 123);
  variables.set(3, 456);
  variables.set(5, 789);
  strings.setBytes(4, Uint8Array.of(0x81, 0xff));
  strings.set(9, 'selected');
  strings.set(99, 'outside');
  assert.deepEqual(await call(991, [scene, 10, 64]), { control: 2 });
  const initial = data.history.path[0].extra.slice(),
    initialHeader = new DataView(initial.buffer);
  assert.equal(initialHeader.getUint32(0, true), 0);
  assert.equal(initialHeader.getUint32(8, true), 16, 'two [id,value] records use byte units');
  assert.equal(initialHeader.getUint32(16, true), 10);
  variables.set(2, 888);
  strings.set(4, 'newer');
  assert.deepEqual(await call(991, [scene, 30, 64]), { control: 2 });
  const chained = data.history.path[0].extra,
    header = new DataView(chained.buffer);
  assert.equal(header.getUint32(0, true), header.getUint32(4, true));
  assert.deepEqual(chained.subarray(header.getUint32(0, true)), initial);
  fresh = await makeWorld(abi.profile);
  await fresh.restore(structuredClone(world.snapshot()));
  const ft = fresh.main,
    fm = ft.machine,
    invoke = (id, args) => fresh.runtime.native('main', id, args, fm, ft),
    fb = fresh.runtime.variableBank(ft, false),
    fs = fresh.runtime.stringBank(ft, false);
  fb.set(2, 0);
  fb.set(3, 0);
  fb.set(5, 999);
  fs.set(4, 'mutated');
  fs.set(99, 'retained');
  fm.store(1024, 0);
  fm.store(1028, 15);
  assert.deepEqual(await invoke(992, [scene, 1024, 1028, 64]), { control: 1, value: 1 });
  assert.deepEqual([fm.load(1024), fm.load(1028)], [0, 10]);
  assert.deepEqual([fb.get(2), fb.get(3), fb.get(5)], [123, 456, 999]);
  assert.deepEqual(fs.getBytes(4), Uint8Array.of(0x81, 0xff));
  assert.equal(fs.get(9), 'selected');
  assert.equal(fs.get(99), 'retained');
  assert.equal(variables.get(2), 888, 'fresh World restoration owns its banks');
  assert.deepEqual(await invoke(994, [scene, 0, 30]), { control: 2 });
  const history = fresh.runtime.handles.get(scene, 'scene-data').history;
  assert.deepEqual(history.path[0].extra, initial, 'prune retains only the older checkpoint');
  const broken = new Uint8Array(20);
  new DataView(broken.buffer).setUint32(0, 1000, true);
  new DataView(broken.buffer).setUint32(16, 100, true);
  history.path[0].extra = broken;
  fm.store(1028, 0);
  await assert.rejects(() => invoke(992, [scene, 1024, 1028, 64]), /crosses its allocation/);
  for (const id of [991, 992, 994]) {
    assert.equal(guarded.tables.main.entries[id].status, 'unknown');
    await assert.rejects(
      async () =>
        unproved.runtime.native('main', id, [0, 0, 0, 0], unproved.main.machine, unproved.main),
      /Unsupported/,
    );
  }
});

test('proved canonical log and scene paths preserve raw transfers, metadata copy and cold ownership', async (t) => {
  const makeABI = (enabled) =>
      deriveRuntimeNativeABI({
        engineVersion: '2.6.9.117',
        executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
        anchors: {
          ...anchors,
          mainCount: 1024,
          midEmote: {
            ...proved,
            driver: false,
            canonicalHistory: enabled,
            canonicalScenePaths: enabled,
          },
        },
      }),
    abi = makeABI(true),
    guarded = makeABI(false),
    world = await dataWorld(abi.profile),
    unproved = await dataWorld(guarded.profile);
  let fresh;
  t.after(async () => {
    await world.close({ flushFiles: false });
    await unproved.close({ flushFiles: false });
    await fresh?.close({ flushFiles: false });
  });
  const task = world.main,
    m = task.machine,
    call = (id, args = []) => world.runtime.native('main', id, args, m, task),
    log = (await call(696)).value,
    source = (await call(323)).value,
    destination = (await call(323)).value,
    original = world.runtime.handles.get(source, 'scene-data'),
    copied = world.runtime.handles.get(destination, 'scene-data');
  m.writeString('first', 64);
  m.writeString('speaker', 128);
  m.writeString('message', 256);
  assert.deepEqual(await call(977, [log, 64, 10, 128, 256, 3, 1, 7]), { control: 2 });
  const model = world.runtime.handles.get(log, 'display-log');
  assert.equal(model.blocks.length, 1);
  const encodedLog = encodeDisplayLog(model),
    logHeader = new DataView(encodedLog.buffer);
  assert.equal(logHeader.getUint32(8, true) - logHeader.getUint32(4, true), 4 + 28);
  assert.deepEqual(model.blocks[0].slice(0, 3), [7, 0, 10]);
  original.history.appendPath('first', 10);
  original.history.markSeen('first', 10);
  assert.deepEqual(await call(982, [source]), { control: 1, value: 0 });
  const file = (await call(238, [0xabc])).value,
    payload = world.runtime.handles.get(file, 'global-file');
  payload.write(13, Uint8Array.of(1, 2, 3, 4));
  assert.deepEqual(await call(978, [source, file]), { control: 2 });
  const readback = (await call(979, [source, 0])).value,
    bytesBack = world.runtime.handles.get(readback, 'global-file');
  assert.deepEqual(bytesBack.raw(), payload.raw());
  assert.equal(bytesBack.growthBytes, abi.globalFile.growthBytes);
  bytesBack.write(13, Uint8Array.of(9));
  assert.deepEqual(payload.read(13), Uint8Array.of(1, 2, 3, 4));
  copied.history.appendPath('old', 2);
  assert.deepEqual(await call(993, [destination, source]), { control: 2 });
  assert.deepEqual(
    copied.history.path.map(({ scene, value }) => [scene, value]),
    [['first', 10]],
  );
  assert.equal(copied.history.path[0].extra, null, 'metadata copying does not borrow extra data');
  assert.deepEqual(await call(981, [destination, source]), { control: 2 });
  assert.deepEqual(copied.history.path[0].extra, original.history.path[0].extra);
  copied.history.path[0].extra[0] ^= 255;
  assert.notEqual(copied.history.path[0].extra[0], original.history.path[0].extra[0]);
  assert.deepEqual(await call(980, [source]), { control: 1, value: 0 });
  fresh = await dataWorld(abi.profile, {}, { initialize: false });
  await fresh.restore(structuredClone(world.snapshot()));
  const ft = fresh.main,
    invoke = (id, args) => fresh.runtime.native('main', id, args, ft.machine, ft);
  assert.deepEqual(await invoke(982, [source]), { control: 1, value: 0 });
  const coldRead = (await invoke(979, [source, 0])).value;
  assert.deepEqual(fresh.runtime.handles.get(coldRead, 'global-file').raw(), payload.raw());
  assert.deepEqual(await invoke(993, [source, source]), { control: 2 });
  assert.deepEqual(await invoke(982, [source]), { control: 1, value: 0xffffffff });
  assert.equal(original.history.path.length, 1, 'cold self-copy cannot mutate the source World');
  for (const id of [977, 978, 979, 980, 981, 982, 993]) {
    assert.equal(guarded.tables.main.entries[id].status, 'unknown');
    await assert.rejects(
      async () => unproved.runtime.native('main', id, [0, 0], unproved.main.machine, unproved.main),
      /Unsupported/,
    );
  }
});

test('proved sound filename identities keep recursive prefix order, defaults and cold sound ownership', async (t) => {
  const makeABI = (enabled) =>
      deriveRuntimeNativeABI({
        engineVersion: '2.6.9.117',
        executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
        anchors: {
          ...anchors,
          mainCount: 1024,
          midEmote: { ...proved, driver: false, soundFilenameIdentities: enabled },
        },
      }),
    abi = makeABI(true),
    guarded = makeABI(false),
    queries = ['VOICE_01.ogg', 'C_line.ogg', '表_line.ogg', 'U_line.ogg', 'missing.ogg'],
    files = {
      'identities.kcs': kcsProgram(
        queries
          .flatMap((_, i) =>
            [1000, 1001].flatMap((id, j) => [
              [37, 512 + i * 64],
              [43, id, 4],
              [38, 80 + (i * 2 + j) * 4],
            ]),
          )
          .concat([[59]]),
        queries.map((query, i) => [512 + i * 64, query]),
      ),
    },
    sound = new NativeSoundConfiguration({
      profile: abi.profile,
      document: parseXML(
        '<document><PART><voice><id>4</id><sameid>9</sameid><head>VOICE_</head>' +
          '<part><child><id>2</id><sameid>15</sameid><head>C_</head></child>' +
          '<mb><id>6</id><sameid>-7</sameid><head>表_</head></mb>' +
          '<unset><head>U_</head></unset></part></voice>' +
          '<later><id>99</id><sameid>99</sameid><head>VOICE_</head></later>' +
          '</PART></document>',
      ),
    }),
    before = sound.snapshot(),
    world = await dataWorld(abi.profile, files, { soundConfiguration: sound }),
    empty = await dataWorld(abi.profile),
    unproved = await dataWorld(guarded.profile);
  let fresh;
  t.after(async () => {
    await world.close({ flushFiles: false });
    await empty.close({ flushFiles: false });
    await unproved.close({ flushFiles: false });
    await fresh?.close({ flushFiles: false });
  });
  const run = async (target) => {
    const task = await target.spawnScript('identities.kcs', {
      parent: target.main.id,
      initialExecute: false,
    });
    await target.runtime.scheduler.execute(task);
    assert.deepEqual(
      Array.from({ length: 10 }, (_, i) => task.machine.load(80 + i * 4)),
      [9, 4, 15, 2, -7 >>> 0, 6, 0, 0xffffffff, 0, 0xffffffff],
    );
    for (const id of [1000, 1001])
      assert.equal(
        target.runtime.abiObservations.snapshot().records.find((r) => r.id === id).evidence
          .midEmoteContract.group,
        'soundFilenameIdentities',
      );
  };
  await run(world);
  assert.deepEqual(sound.snapshot(), before);
  fresh = await dataWorld(abi.profile, files, { initialize: false });
  await fresh.restore(structuredClone(world.snapshot()));
  await run(fresh);
  for (const [id, value] of [
    [1000, 0],
    [1001, 0xffffffff],
  ]) {
    empty.main.machine.writeString('VOICE_01.ogg', 64);
    assert.deepEqual(await empty.runtime.native('main', id, [64], empty.main.machine, empty.main), {
      control: 1,
      value,
    });
    assert.equal(guarded.tables.main.entries[id].status, 'unknown');
    await assert.rejects(
      async () => unproved.runtime.native('main', id, [64], unproved.main.machine, unproved.main),
      /Unsupported/,
    );
  }
  empty.soundConfiguration.filename = 'missing.xml';
  await assert.rejects(
    async () => empty.runtime.native('main', 1000, [64], empty.main.machine, empty.main),
    /not initialized by a parsed document/,
  );
});

test('2.6.1.70 two-arg scene checkpoint prune (994) removes trailing path entries without mutating entry extra or value', async (t) => {
  const abi = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.70',
    executableSha256: (++sequence).toString(16).padStart(8, '0') + '7'.repeat(56),
    anchors: {
      ...anchors,
      mainCount: 996,
      midEmote: {
        ...proved,
        driver: false,
        sceneCheckpoints: true,
        sceneCheckpointsTwoArgs: true,
      },
    },
  });
  assert.ok(abi);
  assert.equal(abi.scene.pruneCheckpointsTwoArgs, true);
  assert.equal(abi.tables.main.entries[991].status, 'declared');
  assert.equal(abi.tables.main.entries[992].status, 'declared');
  assert.equal(abi.tables.main.entries[994].status, 'declared');
  assert.equal(abi.tables.main.entries[994].signature.argumentWords, 2);
  assert.equal(abi.tables.main.entries[994].parameters.length, 2);

  const world = await dataWorld(abi.profile, {});
  t.after(() => world.close({ flushFiles: false }));
  const task = world.main,
    machine = task.machine,
    call = (id, args = []) => world.runtime.native('main', id, args, machine, task);
  const scene = (await call(323)).value,
    data = world.runtime.handles.get(scene, 'scene-data');
  data.history.appendPath('a', 11);
  data.history.appendPath('b', 22);
  data.history.appendPath('c', 33);
  data.history.path[0].extra = Uint8Array.of(1, 2, 3, 4);
  data.history.path[1].extra = Uint8Array.of(5, 6, 7, 8);

  // Two-arg 994 rejects 3-arg invocation when argumentsReadFrame is absent.
  await assert.rejects(() => call(994, [scene, 0, 15]), /invalid arguments/);

  // Pruning at index 1 keeps [0, 1] and leaves path[1].value and path[1].extra intact.
  assert.deepEqual(await call(994, [scene, 1]), { control: 2 });
  assert.equal(data.history.path.length, 2);
  assert.equal(data.history.path[1].value, 22);
  assert.deepEqual(data.history.path[1].extra, Uint8Array.of(5, 6, 7, 8));

  // Out-of-bounds index leaves path intact; negative index behaves as index 0.
  assert.deepEqual(await call(994, [scene, 9]), { control: 2 });
  assert.equal(data.history.path.length, 2);
  assert.deepEqual(await call(994, [scene, 0xffffffff]), { control: 2 });
  assert.equal(data.history.path.length, 1);
  assert.equal(data.history.path[0].value, 11);
  assert.deepEqual(data.history.path[0].extra, Uint8Array.of(1, 2, 3, 4));
  // Null handle returns control 2 without throwing.
  assert.deepEqual(await call(994, [0, 0]), { control: 2 });
});
