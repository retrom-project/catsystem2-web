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
  soundQueries: true,
  history: true,
  activeFes: true,
};

test('independent mid-era contracts promote only proved slots and keep unrelated functions protected', () => {
  const abi = derive(proved),
    exact = nativeABI('harukaze-engine-2.6.1.68');
  assert.equal(abi.plugins.emoteDriver, 'native');
  assert.equal(abi.startup.applicationServices.includes('m2'), true);
  for (const id of [
    906, 907, 908, 909, 921, 925, 938, 939, 942, 943, 944, 946, 949, 953, 954, 966, 967, 969,
  ]) {
    const got = abi.tables.main.entries[id],
      expected = exact.tables.main.entries[id];
    assert.equal(got.name, expected.name, `slot ${id}`);
    assert.equal(got.canonicalID, expected.canonicalID);
    assert.deepEqual(got.signature, expected.signature);
  }
  const fallback = derive(null);
  for (const id of [
    910, 911, 922, 923, 926, 927, 928, 933, 940, 941, 945, 947, 948, 950, 961, 962, 968, 970, 971,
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
