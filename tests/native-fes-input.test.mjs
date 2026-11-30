// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESInput } from '../src/native/fes-input.mjs';
import { NativeInput } from '../src/native/input.mjs';
import { NativeObjects } from '../src/native/objects.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { installNativeGraphics } from '../src/native/graphics.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import { memoryGame } from './helpers.mjs';
import { FESObjectCollection } from '../src/native/fes-object-collection.mjs';
import { FESImages } from '../src/native/fes-image-driver.mjs';
import { defaultFESWorld, loadDefaultFES, drawPixels } from './fixtures/default-fes-world.mjs';

async function fixture(source) {
  const objects = new NativeObjects(),
    game = memoryGame({ 'screen.fes': new TextEncoder().encode(source) }),
    world = {
      profile: 'nekopara-vol3-engine-2.6.1.76',
      objects,
      game,
      configuration: {
        fields: {
          texture: {
            size: Uint32Array.of(1024, 1024),
            grid: Uint32Array.of(1, 1),
            bppY: Uint32Array.of(0, 1),
            bpp: 32,
            areas: Array.from({ length: 8 }, (_, i) =>
              Uint32Array.from(i ? [0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff] : [0, 0, 1, 1]),
            ),
          },
        },
      },
      runtime: { handles: new NativeHandles(), register() {} },
      base: () => ({
        message: ([, id]) => {
          if (id === 3) return 1;
          throw new Error(`Unexpected engine message ${id}`);
        },
      }),
    };
  world.input = new NativeInput({
    dispatch: (id, message, w, l) => world.sendEngine(id, 1, message, w, l),
  });
  world.inputFor = () => world.input;
  world.input.pointer(0, 0, 1);
  world.sendEngine = (id, sender, message, w, l, context = {}) =>
    objects.objects.get(id).implementation.message([sender, message, w, l], context);
  world.nativeTaskID = (id) => id;
  world.sendNativeEngine = (...args) => world.sendEngine(...args);
  installNativeGraphics(world);
  objects.register(1, () => ({
    message() {
      return 1;
    },
  }));
  const root = await objects.create({ kind: 1 });
  objects.register(34, (record) => {
    const input = new FESInput(record, world);
    return { input, player: null, message: (words, context) => input.message(words, context) };
  });
  const owner = await objects.create({ kind: 34, parent: root }),
    record = objects.objects.get(owner),
    player = new FESPlayer(game, {}),
    input = record.implementation.input;
  await player.start('screen');
  player.root.runtimeID = owner;
  record.implementation.player = player;
  await input.tick();
  await player.step();
  await input.sync();
  return { world, owner, record, player, input };
}

test('FES low button and every object own separate native tasks with independent priorities and bounds', async () => {
  const { world, input, owner, player } = await fixture(
    '#DEFINE\nBUTTON a[2]\n#OBJECT POS SIZE PRI ENABLE DISP\na[0] 10,20 30,40 7 1 1\na[1] 60,20 30,40 9 0 0\n#START\nnext WAIT\n#WAIT\n',
  );
  const low = world.objects.objects.get(input.state.lowButton);
  assert.deepEqual([low.kind, low.parent, world.input.get(low.id).priority], [6, owner, 1]);
  assert.equal(input.state.buttons.length, 2);
  const a = input.state.buttons.map(([key, id]) => ({
    key,
    task: world.objects.objects.get(id),
    region: world.input.get(id),
  }));
  assert.deepEqual(
    a.map((v) => [
      v.task.kind,
      v.task.parent,
      v.region.priority,
      v.region.bounds,
      v.region.enabled,
    ]),
    [
      [6, owner, 107, [10, 20, 40, 60], 1],
      [6, owner, 109, [60, 20, 90, 60], 0],
    ],
  );
  assert.equal(player.root.byKey.get('a[0]').nativeInputTaskID, a[0].task.id);
  await input.priority(400);
  assert.equal(world.input.get(low.id).priority, 400);
  await input.priority(-1);
  assert.equal(world.input.get(low.id).priority, 1);
});

test('native FES hover, press and release preserve the object task mapping and dispatch distinct events', async () => {
  const { world, input, player } = await fixture(
    '#DEFINE\nBUTTON a[2]\n#OBJECT POS SIZE ENABLE DISP\na[0] 10,20 30,40 1 1\na[1] 60,20 30,40 1 1\n#START\nnext WAIT\n#WAIT\n#a.FOCUS\n$1=@+10\n#a.PUSH_L\n$2=@+20\n#a.RELEASE_L\n$3=@+30\n#a.UNFOCUS\n$4=@+40\n',
  );
  world.input.pointer(15, 25);
  await world.input.hover();
  assert.deepEqual(input.state.focus, { nameBytes: new TextEncoder().encode('a'), index: 0 });
  assert.equal(player.globals[1], 10);
  world.input.source = 2;
  const a0 = input.state.buttons[0][1],
    a1 = input.state.buttons[1][1];
  await world.graphics.send(a0, 1, 4, 0, 1);
  assert.equal(player.globals[2], 20);
  // A release retains the object pressed even after another object gains focus.
  await input.message([a1, 64, a1, 1]);
  await world.graphics.send(a0, 1, 4, 0, 0);
  assert.equal(player.globals[3], 30);
  assert.deepEqual(input.state.focus, { nameBytes: new TextEncoder().encode('a'), index: 1 });
  assert.equal(player.globals[4], 40);
});

test('native image buttons expose the registered input bounds for navigation and public geometry', async () => {
  const { world, player, input } = await fixture(
    '#DEFINE\nBUTTON a\n#OBJECT POS SIZE ENABLE DISP\na 10,20 30,40 1 1\n#START\nnext WAIT\n#WAIT\n',
  );
  const object = player.root.byKey.get('a');
  player.nativeImages = { supports: (value) => value === object };
  object.x = 0;
  object.y = 0;
  assert.deepEqual(player.root.rect(object), { x: 10, y: 20, w: 30, h: 40 });
  await input.warp(object);
  assert.deepEqual([world.input.x, world.input.y], [10, 20]);
});

test('native KEYBLOCK input searches adjacent cells and does not invent geometric keyboard links', async () => {
  const { world, input, player } = await fixture(
    '#KEYBLOCK\n0 2,2 -1,-1,-1,-1\n#DEFINE\nBUTTON a[3]\n#OBJECT POS SIZE ENABLE DISP KEYBLOCK\na[0] 10,10 20,20 1 1 0,0,0\na[1] 40,10 20,20 0 1 0,1,0\na[2] 40,40 20,20 1 1 0,1,1\n#START\na[0] noact\nnext WAIT\n#WAIT\n',
  );
  await input.move('right');
  assert.deepEqual(input.state.focus, { nameBytes: new TextEncoder().encode('a'), index: 0 });
  await input.move('right');
  assert.deepEqual(input.state.focus, { nameBytes: new TextEncoder().encode('a'), index: 2 });
  assert.deepEqual(player.mouse, { x: 40, y: 40 });
  assert.deepEqual([world.input.x, world.input.y], [40, 40]);
  assert.equal(player.root.pushRight, player.root.byKey.get('a[0]').handle);
  assert.equal(await input.move('right'), false);
});

test('FES task messages resolve native button numbers in the receiving Top namespace', async () => {
  const { world, input, player } = await fixture(
    '#DEFINE\nBUTTON a\n#OBJECT POS SIZE ENABLE DISP\na 10,10 20,20 1 1\n#START\nnext WAIT\n#WAIT\n#a.FOCUS\n$1=7\n#a.TOUCH\n$2=9\n',
  );
  const id = input.state.buttons[0][1],
    nativeID = id + 4096;
  world.resolveTaskID = (value, receiver) => {
    assert.equal(receiver, input.record.id);
    return value === nativeID ? id : null;
  };
  await input.message([nativeID, 64, nativeID, 1], { nativeSenderWorldID: id });
  assert.deepEqual(input.state.focus, { nameBytes: new TextEncoder().encode('a'), index: 0 });
  assert.equal(player.globals[1], 7);
  await input.message([nativeID, 65, nativeID, 0], { nativeSenderWorldID: id });
  assert.equal(player.globals[2], 9);
  await input.message([nativeID, 64, nativeID + 1, 1], { nativeSenderWorldID: id });
  assert.equal(input.state.focus, null);
});

test('FES input checkpoint retains task identities and closing removes its registrations', async () => {
  const { world, input, record } = await fixture(
    '#DEFINE\nBUTTON a\n#OBJECT POS SIZE ENABLE DISP\na 10,10 20,20 1 1\n#START\nnext WAIT\n#WAIT\n',
  );
  const saved = input.snapshot(),
    fresh = new FESInput(record, world);
  fresh.restore(saved);
  assert.deepEqual(fresh.snapshot(), saved);
  assert.notEqual(fresh.state.buttons, saved.buttons);
  await fresh.close();
  assert.equal(world.input.regions.length, 0);
});

test('sendbtn controls the native propagation result when an input event has no script handler', async () => {
  const { world, player, input } = await fixture(
    '#DEFINE\nBUTTON a\n#OBJECT POS SIZE ENABLE DISP\na 10,10 20,20 1 1\n#START\nnext WAIT\n#WAIT\n',
  );
  const id = input.state.buttons[0][1];
  await input.focus('a');
  player.root.execute('sendbtn 0');
  assert.equal(await world.graphics.send(id, 1, 4, 0, 1), 0);
  player.root.execute('sendbtn 1');
  assert.equal(await world.graphics.send(id, 1, 4, 0, 1), 1);
  const saved = player.snapshot();
  assert.equal(saved.root.inputPropagation, 1);
});

test('FES sleep hides retained entries and plane tasks while preserving authored display and input state', async () => {
  const source =
      '#DEFINE\nBUTTON a\nCIMAGE red\nPLANE panel\n#OBJECT POS SIZE ENABLE DISP PRI\na 0,0 2,2 1 1 100\n#OBJECT SIZE COLOR DISP PRI\nred 2,2 4294901760 1 60000\n#OBJECT SIZE DISP\npanel 2,2 1\n#START\nnext WAIT\n#WAIT\n#_FES_SLEEP_\n$1=7\nbreak\n#_FES_WAKE_\n$1=9\nbreak\n',
    world = await defaultFESWorld('nekopara-vol3-engine-2.6.1.76', {
      'screen.fes': new TextEncoder().encode(source),
    });
  try {
    const h = await loadDefaultFES(world);
    await world.sendEngine(h.id, world.main.id, 333);
    const { player, input } = h.task,
      panel = h.instance.byKey.get('panel'),
      buttonID = input.state.buttons[0][1];
    assert.deepEqual([...(await drawPixels(world, h.surface)).subarray(0, 4)], [255, 0, 0, 255]);
    const record = world.objects.objects.get(h.id);
    await world.graphics.setFESSleep(record, player, 1);
    assert.equal(player.globals[1], 7);
    assert.equal(h.instance.byKey.get('red').disp, true);
    assert.equal(h.instance.byKey.get('a').enable, true);
    assert.equal(world.inputFor(h.id).get(buttonID).enabled, 0);
    assert.equal(world.graphics.get(panel.nativeTaskID).state.shown, false);
    assert.equal(input.snapshot().sleeping, true);
    assert.deepEqual([...(await drawPixels(world, h.surface)).subarray(0, 4)], [0, 0, 0, 0]);
    await world.graphics.setFESSleep(record, player, 0);
    assert.equal(player.globals[1], 9);
    assert.equal(world.inputFor(h.id).get(buttonID).enabled, 1);
    assert.equal(world.graphics.get(panel.nativeTaskID).state.shown, true);
    assert.deepEqual([...(await drawPixels(world, h.surface)).subarray(0, 4)], [255, 0, 0, 255]);
    assert.equal(world.nativeEngine, undefined);
  } finally {
    await world.close();
  }
});

test('FES mouse variables use its Top input outside-window gate and virtual coordinate outputs', async () => {
  const { world, input, player } = await fixture('#START\nnext WAIT\n#WAIT\n'),
    secondary = new NativeInput({
      services: { screenToVirtual: (x, y) => [2 * x - 8, y / 2 - 3] },
    });
  world.input.pointer(99, 99, 1);
  world.inputFor = (id) => {
    assert.equal(id, input.record.id);
    return secondary;
  };
  secondary.pointer(12, 20, 1);
  await input.updateMouse();
  assert.deepEqual(player.mouse, { x: 16, y: 7 });
  secondary.pointer(12, 20, 0);
  await input.updateMouse();
  assert.deepEqual(player.mouse, { x: -2147483648, y: -2147483648 });
});

test('canonical input bindings retain raw tuples before root assignment and clean only the destroyed child', async () => {
  const collection = new FESObjectCollection({ create: (identity) => ({ ...identity }) }),
    firstName = Uint8Array.of(0x81),
    secondName = Uint8Array.of(0x82),
    first = collection.create('BUTTON', firstName, 2, { enqueue: false }),
    second = collection.create('BUTTON', secondName, 1, { enqueue: false })[0],
    record = { id: 44, implementation: { player: null } },
    regions = [11, 12, 13, 14].map((id) => ({ id, bounds: [id, 2, id + 3, 6], active: false })),
    pointer = [],
    destroyed = [],
    released = [],
    nativeInput = {
      regions,
      get: (id) => regions.find((r) => r.id === id),
      pointer: (...point) => pointer.push(point),
    },
    tasks = new Map([
      [44, record],
      ...[11, 12, 13, 14].map((id) => [id, { id, kind: 6, parent: 44 }]),
    ]),
    world = {
      graphics: { images: {} },
      inputFor: (id) => {
        assert.equal(id, 44);
        return nativeInput;
      },
      objects: {
        objects: tasks,
        async destroy(id, owner) {
          assert.equal(owner, 44);
          destroyed.push(id);
          tasks.delete(id);
        },
        async release(id) {
          released.push(id);
          tasks.delete(id);
        },
      },
      async sendEngine(id, owner, message) {
        assert.deepEqual([owner, message], [44, 3]);
        tasks.delete(id);
      },
    },
    input = new FESInput(record, world),
    firstRef = collection.reference(first[0]);
  first[0].nativeInputTaskID = 11;
  input.registerObject(firstRef, 11);
  first[0].nativeInputTaskID = 12;
  const latestFirstRef = collection.reference(first[0]);
  input.registerObject(latestFirstRef, 12);
  second.nativeInputTaskID = 13;
  input.registerObject(collection.reference(second), 13);
  first[1].nativeInputTaskID = 14;
  input.registerObject(collection.reference(first[1]), 14);
  assert.equal(
    input.state.buttons.length,
    3,
    'Raw aliases and signed indices do not share a binding',
  );
  firstRef.nameBytes[0] = 63;
  const borrowed = input.state.buttons.find(([, id]) => id === 12)[0];
  assert.notEqual(borrowed.nameBytes, latestFirstRef.nameBytes);
  latestFirstRef.nameBytes[0] = 63;
  assert.deepEqual(borrowed, { nameBytes: firstName, index: 0 });
  assert.deepEqual(input.bounds(first[0]), [12, 2, 15, 6]);
  const saved = input.snapshot(),
    fresh = new FESInput(record, world);
  fresh.restore(saved); // player/root are still absent here.
  assert.notEqual(fresh.state.buttons, saved.buttons);
  saved.buttons.find(([, id]) => id === 12)[0].nameBytes[0] = 63;
  assert.deepEqual(fresh.state.buttons.find(([, id]) => id === 12)[0], {
    nameBytes: firstName,
    index: 0,
  });
  assert.deepEqual(fresh.bounds(first[1]), [14, 2, 17, 6]);
  const instance = {
      runtimeID: 44,
      collection,
      objects: collection.objects,
      rect(object) {
        const b = fresh.bounds(object);
        return { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] };
      },
    },
    player = { root: instance, nativeInput: fresh };
  record.implementation.player = player;
  await fresh.warp(first[1]);
  assert.deepEqual(pointer, [[14, 2]]);
  assert.equal(nativeInput.get(14).active, true);
  assert.equal(nativeInput.get(13).active, false);
  const images = new FESImages(world, {
    cacheFor: () => null,
    lookup: (owner, ref) => owner.collection.lookup(ref.nameBytes, ref.index),
  });
  images.removeBinding = async () => {};
  images.replace = async () => {};
  images.closeObject = async () => {};
  const old = {
    nativeType: 6,
    key: first[0].key,
    nativeInputTaskID: 11,
    imageResource: { owner: 44, closed: false },
  };
  await images.close(old);
  assert.deepEqual(destroyed, [11]);
  assert.ok(
    fresh.state.buttons.some(([, id]) => id === 12),
    'Closing an old child keeps the latest tuple binding',
  );
  first[0].imageResource = { owner: 44, closed: false };
  await images.close(first[0]);
  assert.deepEqual(destroyed, [11, 12]);
  assert.deepEqual(
    fresh.state.buttons.map(([, id]) => id),
    [13, 14],
  );
  const entry = { image: null, buttonTaskID: 13 };
  await images.cleanupEntry({ ...instance, player }, entry);
  assert.equal(entry.buttonTaskID, null);
  assert.deepEqual(
    fresh.state.buttons.map(([, id]) => id),
    [14],
  );
  await fresh.close();
  assert.deepEqual(released, [14]);
});

test('FESInput clears stale NativeInput active flag when a focused button is disabled so re-enabling re-focuses it', async () => {
  const regions = new Map([
    [101, { owner: 101, bounds: [10, 10, 100, 50], active: 1, enabled: 0 }],
  ]);
  const nativeInput = {
    changed: false,
    keys: new Uint32Array(320),
    get: (id) => regions.get(id) ?? null,
    async message(id, w, l, context) {
      if (id === 152) return 0;
      if (id === 125) {
        context.payload.store(w, 20);
        context.payload.store(l, 20);
        return 0;
      }
      return 0;
    },
  };
  const button = {
    type: 'BUTTON',
    nativeType: 6,
    baseName: 'btdata',
    index: 0,
    key: 'btdata[0]',
    enable: 0,
    deleted: false,
    nativeInputTaskID: 101,
  };
  const instance = {
    runtime: {},
    objects: [button],
    collection: {
      reference: () => ({ nameBytes: Uint8Array.from([98, 116, 100, 97, 116, 97]), index: 0 }),
      lookup: () => button,
    },
  };
  const record = { id: 50, parent: 1, state: 'running', implementation: {} };
  const player = { root: instance, mouse: { x: 0, y: 0 } };
  record.implementation.player = player;
  const world = {
    game: { width: 1280, height: 720 },
    inputFor: () => nativeInput,
    objects: { objects: new Map([[50, record]]), create: async () => 999 },
    graphics: { send: async () => 0 },
  };
  const input = new FESInput(record, world);
  input.state.lowButton = 999;
  input.state.focus = instance.collection.reference(button);

  await input.tick();

  assert.equal(input.state.focus, null);
  assert.equal(regions.get(101).active, 0);
  assert.equal(nativeInput.changed, true);
});
