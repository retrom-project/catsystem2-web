// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import { kcsProgram } from './helpers.mjs';
import {
  loadEmotionDefinition,
  resolveEmotionDefinition,
} from '../src/native/emotion-definition.mjs';

const profile = 'amakano2-engine-2.6.1.90';
const xml = (body) =>
  new TextEncoder().encode(
    '<?xml version="1.0" encoding="UTF-8"?><document>' + body + '</document>',
  );
const definition = xml(
  '<size><texscale>54</texscale><s01><id>4</id><prefix>ll</prefix><scale>100</scale></s01><s02><id>2</id><prefix>m</prefix><scale>56</scale></s02></size><ch><c01><id>7</id><p01><id>3</id><table>actor.xml</table></p01></c01></ch><emocon><stop><label>stop_label</label></stop><em01><id>28</id><name>em_13</name><label>test_label</label><pos><x>-120</x><y>-100</y></pos><scale>100</scale><tex><half>1</half><l>texture_full</l><s>texture_half</s></tex></em01></emocon>',
);
const actor = xml(
  '<em01><id>28</id><name>em_13</name><offset><x>-7</x><y>11</y></offset><scale>88</scale></em01>',
);
const resolveCode = (size = 4, x = 0, y = 0) => [
  [37, 256],
  [37, size],
  [37, x],
  [37, y],
  [37, 32],
  [37, 36],
  [37, 40],
  [37, 512],
  [43, 1056, 32],
];
const files = (code) => ({
  'case.kcs': kcsProgram(code.concat([[59]]), [[256, 'em_13']]),
  'config.int/emodef.xml': definition,
  'config.int/actor.xml': actor,
});

test('ordinary Script VM loads the emotion definition and resolves the actual texture and output words', async (t) => {
  const world = await dataWorld(profile, files([[43, 1055, 0], ...resolveCode()]), {
    initialize: false,
  });
  t.after(() => world.close({ flushFiles: false }));
  const task = await world.runtime.spawn('case.kcs');
  await world.runtime.scheduler.execute(task);
  assert.equal(task.machine.string(512), 'texture_full');
  assert.deepEqual(
    [32, 36, 40].map((at) => task.machine.load(at) | 0),
    [-120, -100, 54],
  );
});

test('emotion queries retain caller scope, native controls, missing-output rules and checkpoint ownership', async (t) => {
  const input = files([[43, 1055, 0], ...resolveCode(2, -7, 11)]),
    world = await dataWorld(profile, input, { initialize: false });
  t.after(() => world.close({ flushFiles: false }));
  const task = await world.runtime.spawn('case.kcs');
  await world.runtime.scheduler.execute(task);
  const m = task.machine,
    call = (id, args = [], owner = task) => world.runtime.native('main', id, args, m, owner);
  assert.deepEqual(
    [32, 36, 40].map((at) => m.load(at) | 0),
    [-71, -49, 60],
  );
  assert.equal(m.string(512), 'texture_half');
  assert.deepEqual(await call(1057), { control: 1, value: 1 });
  for (const [id, args, expected] of [
    [1058, [0, 512], 'em_13'],
    [1059, [0, 512], 'test_label'],
    [1060, [512], 'stop_label'],
    [1058, [0xffffffff, 512], ''],
  ]) {
    assert.deepEqual(await call(id, args), { control: 2 });
    assert.equal(m.string(512), expected);
  }
  await call(1061, [7, 3, 28, 32, 36]);
  assert.deepEqual([m.load(32) | 0, m.load(36) | 0], [-7, 11]);
  await call(1061, [7, 4, 28, 32, 36]);
  assert.deepEqual([m.load(32), m.load(36)], [0, 0]);
  m.store(40, 0x12345678);
  m.writeString('EM_13', 256);
  await call(1056, [256, 4, 0, 0, 32, 36, 40, 512]);
  assert.deepEqual([m.load(32), m.load(36), m.load(40)], [0, 0, 0x12345678]);
  assert.equal(m.string(512), 'dummy');
  const another = await world.runtime.spawn('case.kcs');
  assert.deepEqual(await call(1057, [], another), { control: 1, value: 0 });
  const state = world.runtime.snapshot(),
    fresh = await dataWorld(profile, input, { initialize: false });
  t.after(() => fresh.close({ flushFiles: false }));
  await fresh.runtime.restore(state);
  const restored = fresh.runtime.scheduler.tasks.get(task.id);
  assert.deepEqual(await fresh.runtime.native('main', 1057, [], restored.machine, restored), {
    control: 1,
    value: 1,
  });
  assert.deepEqual(restored.context.emotionDefinition, task.context.emotionDefinition);
  restored.context.emotionDefinition.emotions[0].name = 'changed';
  assert.equal(task.context.emotionDefinition.emotions[0].name, 'em_13');
  world.game.read = async () => null;
  await call(1055);
  assert.deepEqual(await call(1057), { control: 1, value: 0 });
  await call(1060, [512]);
  assert.equal(
    m.string(512),
    'stop_label',
    'failed reload clears vectors but retains the original owned stop string',
  );
});

test('emotion tables stop at the first sequence gap and retain native defaults and signed arithmetic', async () => {
  const resources = files([]),
    state = await loadEmotionDefinition(
      async (name) => resources[name] ?? null,
      undefined,
      'UTF-8',
    );
  assert.deepEqual(resolveEmotionDefinition(state, 'em_13', 4, -7, 11), {
    x: -127,
    y: -89,
    scale: 54,
    texture: 'texture_full',
  });
  assert.equal(resolveEmotionDefinition(state, 'em_13', 99, 0, 0), null);
  const minimal = xml(
    '<size><s01><prefix>s</prefix></s01><s03><prefix>unreachable</prefix></s03></size><emocon><em01><id>0</id><name>zero</name></em01><em03><id>2</id><name>gap</name></em03></emocon>',
  );
  const defaults = await loadEmotionDefinition(async () => minimal, undefined, 'UTF-8');
  assert.equal(defaults.sizes.length, 1);
  assert.equal(defaults.emotions.length, 1);
  assert.deepEqual(resolveEmotionDefinition(defaults, 'zero', 100, 0, 0), {
    x: 100,
    y: 100,
    scale: -1,
    texture: '',
  });
  defaults.sizes[0].scale = 0x7fffffff;
  defaults.emotions[0].x = 2;
  assert.equal(
    resolveEmotionDefinition(defaults, 'zero', 100, 0, 0).x,
    0,
    'signed multiply wraps before division',
  );
  const invalid = await loadEmotionDefinition(
    async () => new TextEncoder().encode('<document>'),
    state,
    'UTF-8',
  );
  assert.deepEqual(invalid, {
    textureScale: 54,
    sizes: [],
    characters: [],
    emotions: [],
    stop: 'stop_label',
  });
});

test('replacing a Script program retains that Script emotion tables without loading them again', async (t) => {
  const world = await dataWorld(profile, {
    ...files([[43, 1055, 0], ...resolveCode()]),
    'next.kcs': kcsProgram(resolveCode().concat([[59]]), [[256, 'em_13']]),
  });
  t.after(() => world.close({ flushFiles: false }));
  const record = world.objects.objects.get(world.main.id),
    before = structuredClone(world.main.context.emotionDefinition);
  await record.implementation.loadScript('next.kcs', { initialExecute: true });
  assert.deepEqual(world.main.context.emotionDefinition, before);
  assert.equal(world.main.machine.string(512), 'texture_full');
  assert.equal(world.runtime.calls.get('main:1055'), 1);
});
