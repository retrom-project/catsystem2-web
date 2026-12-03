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
  for (const profile of [
    'grisaia3-jp-engine-2.6.1.58',
    'rebellions-jp-engine-2.6.1.63',
    'bokutomo-engine-2.6.1.67',
  ]) {
    assert.equal(
      lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytes('lockactive')).entry
        .dispatchBinding,
      null,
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
