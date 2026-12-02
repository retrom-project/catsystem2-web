// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRuntimeNativeABI, nativeABI } from '../src/native/abi/index.mjs';
import { floatBits, encodeCP932 } from '../src/kcs.mjs';
import { NativeDictionary } from '../src/native/dictionary.mjs';
import { BrowserNativeClipboard } from '../src/native/clipboard-browser.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import {
  emoteM2SequenceFiles,
  emoteM2Programs,
  emoteM2LipFiles,
} from './fixtures/emote-m2-sequences.mjs';
import { kcsProgram } from './helpers.mjs';

const extra = [
  910, 911, 912, 913, 914, 915, 916, 918, 919, 920, 929, 930, 931, 962, 917, 926, 927, 928, 924,
];
const globalSlots = [922, 923, 932, 933];
let sequence = 100;
function derived(mainSlots = [...extra, ...globalSlots]) {
  return deriveRuntimeNativeABI({
    engineVersion: '2.6.9.117',
    executableSha256: (++sequence).toString(16).padStart(8, '0') + '0'.repeat(56),
    anchors: {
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
      midEmote: {
        driver: true,
        soundLevels: true,
        mainSlots,
        voiceSelector: false,
        pathIndex: false,
        soundQueries: false,
        history: false,
        activeFes: false,
      },
    },
  });
}

test('model subcontracts promote their own slots without granting the other E-mote entries', () => {
  const exact = nativeABI('harukaze-engine-2.6.1.68'),
    fallback = derived([]);
  for (const id of [...extra, ...globalSlots]) {
    const abi = derived([id]);
    assert.equal(abi.tables.main.entries[id].name, exact.tables.main.entries[id].name);
    assert.deepEqual(
      abi.tables.main.entries[id].signature,
      exact.tables.main.entries[id].signature,
    );
    for (const other of [...extra, ...globalSlots].filter((other) => other !== id))
      assert.deepEqual(abi.tables.main.entries[other], fallback.tables.main.entries[other]);
  }
});

test('global commands load preferences, explicitly reconfigure live models and copy a report through VM calls', async () => {
  const files = emoteM2LipFiles(),
    saved = new Map(),
    programs = new Map(),
    calls = [],
    writes = [],
    world = await dataWorld(derived().profile, files, {
      initialize: false,
      storage: {
        read: async (name) => saved.get(name) ?? null,
        write: async (name, bytes) => {
          saved.set(name, bytes.slice());
          return true;
        },
      },
    });
  world.game.width = world.game.height = 64;
  world.game.resolveCategory = (name, category) => (category === 'm2psb' ? name + '.psb' : name);
  world.game.readCategory = (name, category) =>
    world.game.read(world.game.resolveCategory(name, category));
  world.game.requireCategory = (name, category) =>
    world.game.require(world.game.resolveCategory(name, category));
  const read = world.runtime.read;
  world.runtime.read = (name, ...args) =>
    programs.has(name)
      ? Promise.resolve(programs.get(name))
      : read.call(world.runtime, name, ...args);
  const clipboard = new BrowserNativeClipboard({
    clipboard: { writeText: async (text) => writes.push(text) },
  });
  for (const method of ['open', 'empty', 'write', 'close']) {
    const original = clipboard[method].bind(clipboard);
    clipboard[method] = (...args) => {
      calls.push([method, ...args]);
      return original(...args);
    };
  }
  world.runtime.services.nativeClipboard = clipboard;
  let sequence = 0;
  async function call(id, args = [], strings = []) {
    const name = `global-${++sequence}.kcs`;
    programs.set(
      name,
      kcsProgram(
        [
          [37, 0xfeedbeef],
          ...args.map((word) => [37, word]),
          [43, id, args.length * 4],
          [38, 80],
          [59],
        ],
        strings,
      ),
    );
    const script = await world.spawnScript(name);
    await world.runtime.scheduler.execute(script);
    assert.equal(script.machine.halted, true);
    assert.equal(script.machine.load(80), 0xfeedbeef);
  }
  try {
    await world.initialize('case.kcs');
    await call(933);
    assert.deepEqual(calls, [], 'an empty report never opens or empties a clipboard');
    const id = await world.objects.create({ kind: 54, parent: world.root }),
      target = world.nativeTaskID(id),
      actor = world.graphics.get(id);
    await call(906, [target, 128, 0], [[128, 'aa01,1,1:0']]);
    const model = actor.model,
      document = model.document;
    model.update(1);
    model.update(4);
    const entry = model.external.lip.entries[0];
    assert.ok(entry);
    entry.playing = true;
    entry.frames = 10;
    entry.start = 7;
    await call(928, [target, 1]);
    assert.equal(entry.playing, false);
    assert.equal(entry.frames, 0);
    assert.equal(entry.start, 0, 'repeated enable restarts the native lip state');

    const levelCalls = [];
    let playing = true;
    world.sound.audio = {
      channels: new Map(),
      nativePlaying: () => playing,
      nativeLevels: (key, count) => {
        levelCalls.push([key, count]);
        return Array(count).fill(700);
      },
    };
    await call(924, [target, 1, 0]);
    assert.equal(world.sound.device[0].property, 1);
    await actor.tick();
    assert.equal(levelCalls.length, 1);
    assert.equal(levelCalls[0][1], 80);
    assert.equal(entry.playing, true, 'qualified Sound209 feeds the existing lip controller');
    await call(928, [target, 0]);
    assert.equal(model.external.lip.previousLevel, 0, 'native disable clears the cached envelope');
    await call(928, [target, 1]);
    await actor.tick();
    assert.equal(
      entry.playing,
      true,
      'the same 80-item high window restarts lip flow after re-enable',
    );
    assert.equal(levelCalls.length, 2);
    playing = false;
    await actor.tick();
    assert.equal(entry.playing, false);
    for (const raw of [219, 220, 221]) assert.equal(await actor.soundMessage(raw), undefined);
    world.sound.m2LevelArrayMessage = null;
    assert.equal(
      await actor.soundMessage(213),
      undefined,
      'missing packet proof retains the old protection',
    );
    assert.equal(levelCalls.length, 2);
    world.sound.audio = null;

    saved.set(
      'm2setting.xml',
      new TextEncoder().encode(
        '<?xml version="1.0" encoding="UTF-8"?><document><aa><eff><blink>0</blink><lip>0</lip></eff><inertia><lv>37</lv></inertia></aa></document>',
      ),
    );
    await call(922);
    assert.equal(world.m2.configuration.models.get('aa').fade, 0);
    assert.equal(world.m2.configuration.models.get('aa').level, 37);
    assert.equal(world.m2.configuration.interleave, 1);
    assert.equal(
      model.external.blink.enabled,
      true,
      'loading preferences does not apply them to existing models',
    );
    await call(932);
    assert.equal(actor.model, model);
    assert.equal(model.document, document);
    assert.equal(world.m2.documents.get('authored').document, document);
    assert.equal(model.external.blink.enabled, false);
    assert.equal(model.external.lip.enabled, false);
    world.m2.configuration.models.get('aa').motion = 0xffffffff;
    await call(923);
    const xml = new TextDecoder().decode(saved.get('m2setting.xml'));
    assert.ok(xml.includes('<motion>-1</motion>'));
    assert.ok(xml.includes('<eff_to_fade>0</eff_to_fade>'));
    assert.ok(!xml.includes('<lv>37</lv>'), 'the native writer omits the per-model inertia level');

    model.animation.setVariable('v0', 1.25);
    model.animation.update(0);
    const before = structuredClone(model.snapshot());
    await call(933);
    const expected = `[BANK ID : ${target | 0}]\r\nファイル,authored\r\nキャラクタ,body\r\nモーション,base\r\nv0,1.250000\r\n\r\n`;
    assert.deepEqual(writes, ['', expected]);
    assert.deepEqual(
      calls.map(([method]) => method),
      ['open', 'empty', 'write', 'write', 'close'],
    );
    assert.deepEqual(
      model.snapshot(),
      before,
      'reporting does not tick, render or mutate controllers',
    );
    calls.length = writes.length = 0;
    clipboard.clipboard = {
      writeText: async () => {
        throw Error('permission denied');
      },
    };
    await call(933);
    assert.equal(clipboard.opened, false);
    assert.equal(calls.at(-1)[0], 'close');
    calls.length = 0;
    world.runtime.services.nativeClipboard = undefined;
    await call(933);
    assert.deepEqual(calls, []);
    world.runtime.services.nativeClipboard = clipboard;
    actor.unloadModel();
    await call(933);
    assert.deepEqual(calls, []);
  } finally {
    world.sound.audio = null;
    await world.close({ flushFiles: false });
  }
});

test('proved model commands run through ordinary VM calls and mutate the owned model', async () => {
  const files = emoteM2SequenceFiles();
  files['authored.pfl'] = new TextEncoder().encode(
    '#charaname\n1 body authored\n#motname\n1 0 base authored.dif body.dif\n',
  );
  files['body.dif'] = new TextEncoder().encode(
    '#dif\n1 body\n2 empty\n#pattern\n%1 1 default\nv0 0\n%1 2\nv0 10\n#chain\n1 linear 10\n',
  );
  const gamePrograms = new Map(),
    world = await dataWorld(derived().profile, files, { initialize: false });
  world.game.width = world.game.height = 64;
  world.game.resolveCategory = (name, category) => (category === 'm2psb' ? name + '.psb' : name);
  world.game.readCategory = (name, category) =>
    world.game.read(world.game.resolveCategory(name, category));
  world.game.requireCategory = (name, category) =>
    world.game.require(world.game.resolveCategory(name, category));
  const read = world.runtime.read;
  world.runtime.read = (name, ...args) =>
    gamePrograms.has(name)
      ? Promise.resolve(gamePrograms.get(name))
      : read.call(world.runtime, name, ...args);
  try {
    await world.initialize('case.kcs');
    const id = await world.objects.create({ kind: 54, parent: world.root }),
      actor = world.graphics.get(id),
      target = world.nativeTaskID(id);
    let calls = 0;
    const dictionary = new NativeDictionary();
    dictionary.set(encodeCP932('v0'), floatBits(0.5));
    const handle = world.runtime.handles.add('dictionary', dictionary);
    async function call(id, args, strings = []) {
      const name = `model-${++calls}.kcs`;
      gamePrograms.set(
        name,
        kcsProgram(
          [
            [37, 0x12345678],
            ...args.map((word) => [37, word]),
            [43, id, args.length * 4],
            [38, 80],
            [59],
          ],
          strings,
        ),
      );
      const task = await world.spawnScript(name);
      await world.runtime.scheduler.execute(task);
      assert.equal(task.machine.halted, true);
      assert.equal(task.machine.load(80), 0x12345678, `control two at ${id}`);
      return task;
    }
    await call(927, [target, 0]);
    await call(928, [target, 0]);
    await call(918, [target, 17]);
    await call(931, [target, 9]);
    const empty = await call(926, [target, 128], [[128, 'untouched']]);
    assert.equal(empty.machine.string(128), '');
    assert.equal(actor.m2.blink, true);
    assert.equal(actor.m2.lip, true);
    assert.equal(actor.m2.mode, 0);
    assert.equal(actor.m2.fadeFrames, null);
    await call(906, [target, 128, 0], [[128, emoteM2Programs[0]]]);
    assert.equal(world.m2.tasks.get(id), actor);
    for (const [slot, args] of [
      [911, [target, floatBits(2)]],
      [912, [target, 128, floatBits(3)]],
      [913, [target, handle]],
    ]) {
      await call(slot, args, [[128, 'v0']]);
      assert.equal(actor.model.variables.speed, 2);
      if (slot !== 911)
        assert.equal(actor.model.variables.speeds.get('v0'), slot === 912 ? 3 : 0.5);
    }
    await call(914, [target, floatBits(2)]);
    await call(915, [target, 128, floatBits(3)], [[128, 'v0']]);
    await call(916, [target, handle]);
    assert.equal(actor.model.variables.scale, 2);
    assert.equal(actor.model.variables.scales.get('v0'), 0.5);
    // Even an unrelated key resets every scale; frame speeds survive.
    dictionary.entries.clear();
    dictionary.set(encodeCP932('unrelated'), 0);
    await call(962, [target, handle]);
    for (const variables of [actor.model.variables, actor.model.bodyVariables]) {
      assert.equal(variables.speed, 2);
      assert.equal(variables.speeds.get('v0'), 0.5);
      assert.equal(variables.scale, 1);
      assert.equal(variables.scales.size, 0);
    }
    const attrs = await call(910, [target, 0, 512, 520, 532]);
    assert.deepEqual(
      [512, 520, 532].map((at) => attrs.machine.load(at)),
      [123, 456, 7],
    );
    await call(918, [target, 0xffffffff]);
    assert.equal(actor.m2.mode, 0xffffffff);
    await call(919, [target, 13, 29, 71]);
    assert.deepEqual(actor.m2.tone, [13, 29, 71]);
    await call(920, [target, 128, 1], [[128, 'v0']]);
    await call(929, [target, 128], [[128, 'missing-spline']]);
    await call(930, [target]);
    const initialBody = await call(926, [target, 128]);
    assert.equal(initialBody.machine.string(128), '1,$');
    await call(917, [target, 128, 0], [[128, '2']]);
    assert.equal(actor.model.bodyVariables.targets.get('v0'), 10);
    assert.equal(actor.model.bodyVariables.activeTransitions.size, 0);
    assert.equal(
      actor.model.animation.controls.transition.find((entry) => entry.label === 'v0').controller
        .value[0],
      10,
    );
    await call(917, [target, 128, 0], [[128, '1']]);
    await call(917, [target, 128, 1], [[128, '2']]);
    assert.equal(actor.model.bodyVariables.activeTransitions.has('v0'), true);
    await call(917, [target, 128, 1], [[128, '$']]);
    const selectedBody = await call(926, [target, 128]);
    assert.equal(selectedBody.machine.string(128), '2,$');
    await call(927, [target, 0]);
    await call(928, [target, 0]);
    assert.equal(actor.model.external.blink.enabled, false);
    assert.equal(actor.model.external.lip.enabled, false);
    await call(927, [target, 1]);
    await call(928, [target, 1]);
    assert.equal(actor.model.external.blink.enabled, true);
    assert.equal(actor.model.external.lip.enabled, true);
    assert.ok(world.sound.primary(id));
    world.sound.audio = { channels: new Map() };
    await call(924, [target, 1, 0]);
    assert.equal(world.sound.device[0].property, 1);
    assert.equal(actor.m2.soundEnabled, true);
    await call(924, [target, 0, 0]);
    assert.equal(world.sound.device[0].property, 0);
    assert.equal(actor.model.external.lip.samples, null);
    const model = actor.model;
    model.update(10);
    await call(931, [target, 4]);
    assert.equal(actor.model, model);
    assert.notEqual(actor.oldModel, model);
    assert.equal(model.fadeFrames, 4);
    assert.equal(model.readyFrame, 15);
    assert.equal(world.m2.documents.size, 1, 'retained fade source shares its immutable document');
    await world.objects.destroy(id);
    await world.objects.release(id);
    assert.equal(world.m2.tasks.has(id), false);
    assert.equal(world.m2.documents.size, 0);
    const records = world.runtime.abiObservations.snapshot().records;
    for (const slot of extra)
      assert.equal(records.find((r) => r.id === slot).evidence.midEmoteContract.group, 'mainSlots');
  } finally {
    world.sound.audio = null;
    await world.close({ flushFiles: false });
  }
});
