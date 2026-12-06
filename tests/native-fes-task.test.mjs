// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { NativeWorld } from '../web/transitional-entry.mjs';
import { NativeWorld as BrowserWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { NATIVE_UNWRITTEN_WORD } from '../src/native/engine-message.mjs';
import { nativeFES } from '../src/native/fes.mjs';
import { decodeNarrowBytes, encodeNarrowBytes } from '../src/native/data-text.mjs';
import { memoryGame, u32, kcsProgram, kif, hg3 } from './helpers.mjs';
import { GameFiles } from '../src/files.mjs';
import { deriveRuntimeNativeABI, clearDynamicABIs, nativeABI } from '../src/native/abi/index.mjs';

function mainScript() {
  const code = Uint8Array.from([
    37,
    0x23,
    ...u32(8),
    43,
    0x23,
    ...u32(0xd1),
    0x23,
    ...u32(4),
    43,
    0x23,
    ...u32(0x41),
    0x23,
    ...u32(0),
    59,
  ]);
  return Uint8Array.from([
    ...[
      0x0053434b,
      2,
      0,
      52,
      code.length,
      52 + code.length,
      0,
      0,
      512,
      1024,
      52 + code.length,
      0,
      code.length * 2,
    ].flatMap(u32),
    ...deflateSync(code),
  ]);
}
function fixture(profile, extraFiles = {}, World = NativeWorld) {
  const game = memoryGame({
      'main.kcs': mainScript(),
      'authored.fes': new TextEncoder().encode('#START\n\\0=19\nresult 0xfedcba98\nexit 7\n'),
      ...extraFiles,
    }),
    random = new ParticleRandom();
  return new World({
    game,
    images: {},
    host: {},
    profile,
    random,
    configuration: new NativeConfiguration({ profile }),
    storage: {
      read: (name) => game.read(name),
      write: async () => true,
      remove: async () => true,
      stat: async () => null,
    },
    motionLibrary: new MotionLibrary(game, { profile, random }),
  });
}

test('an initialized empty FES Core receives a missing notification without creating a script', async () => {
  const profile = 'amakano2-engine-2.6.1.90',
    world = fixture(profile, {}, BrowserWorld);
  let fresh;
  try {
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      target = world.objects.objects.get(id).implementation;
    world.main.machine.writeString('RS_COMMAND', 64);
    await assert.rejects(world.sendEngine(id, world.main.id, 337, 0, 64), /loaded interpreter/);
    await target.initialize(0);
    await assert.rejects(
      world.sendEngine(id, world.main.id, 337, 0, 0x7fffff00),
      /memory|mapped|address|range/i,
    );
    const before = target.snapshot(),
      pc = world.main.machine.pc;
    assert.equal(await world.sendEngine(id, world.main.id, 337, 0, 64), NATIVE_UNWRITTEN_WORD);
    assert.equal(target.player.root, null);
    assert.equal(world.main.machine.pc, pc);
    assert.deepEqual(target.snapshot(), before);
    fresh = fixture(profile, {}, BrowserWorld);
    await fresh.restore(structuredClone(world.snapshot()));
    assert.equal(await fresh.sendEngine(id, fresh.main.id, 337, 0, 64), NATIVE_UNWRITTEN_WORD);
    assert.equal(fresh.objects.objects.get(id).implementation.player.root, null);
    await target.closeInterpreter();
    await assert.rejects(world.sendEngine(id, world.main.id, 337, 0, 64), /loaded interpreter/);
  } finally {
    await fresh?.close();
    await world.close();
  }
});

for (const [profile, World] of [
  ['nekopara-vol3-engine-2.6.1.76', NativeWorld],
  ['sdk-4.01-engine-2.6.1.74', NativeWorld],
  ['grisaia-jp-engine-2.6.1.23', BrowserWorld],
])
  test(`${profile} FES save entries export and restore the selected private bank`, () =>
    verifyFESBankSave(profile, World));

async function verifyFESBankSave(profile, World) {
  const files = {
      'saved.fes': new TextEncoder().encode('#START\nnext WAIT\n#WAIT\n#_LOAD_\nnext WAIT\n'),
    },
    world = fixture(profile, files, World),
    invoke = (w, id, args) => w.runtime.native('main', id, args, w.main.machine, w.main),
    ok = { control: 1, value: 1 },
    miss = { control: 1, value: 0 };
  let fresh;
  try {
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      nativeID = world.nativeTaskID(id),
      file = (await invoke(world, 0xee, [0])).value;
    assert.deepEqual(await invoke(world, 0x289, [0, 22, nativeID]), miss);
    assert.deepEqual(await invoke(world, 0x289, [file, 22, nativeID]), miss);
    world.main.machine.writeString('saved', 64);
    await invoke(world, 0x1bf, [nativeID, 64]);
    const fes = world.objects.objects.get(id),
      key = fes.context.fesVariableContextKey,
      bank = world.runtime.variableBank(world.main);
    bank.registerContext(world.main.id);
    bank.selectContext(world.main.id);
    const selected = bank.context(world.main.id).words;
    selected[0] = 0xfedcba98;
    selected[511] = 0x12345678;
    bank.context(key).words[0] = 31;
    assert.deepEqual(await invoke(world, 0x289, [file, 22, nativeID]), ok);
    const store = world.runtime.handles.get(file, 'global-file'),
      bytes = store.read(22);
    assert.equal(bytes.length, 2048);
    assert.deepEqual(bytes, new Uint8Array(selected.buffer));
    store.write(23, Uint8Array.of(0x12, 0x34, 0x56));
    selected.fill(0);
    fresh = fixture(profile, files, World);
    await fresh.restore(structuredClone(world.snapshot()));
    const restored = fresh.objects.objects.get(id).implementation,
      restoredBank = fresh.runtime.variableBank(fresh.main);
    assert.deepEqual(await invoke(fresh, 0x28a, [file, 24, nativeID]), miss);
    assert.deepEqual(await invoke(fresh, 0x28a, [file, 22, nativeID]), ok);
    assert.equal(restoredBank.selectedContext, fresh.main.id);
    assert.equal(restoredBank.context(fresh.main.id).words[0], 0xfedcba98);
    assert.equal(restoredBank.context(fresh.main.id).words[511], 0x12345678);
    assert.equal(restoredBank.context(key).words[0], 31);
    assert.equal(restored.player.root.label, '_LOAD_');
    assert.deepEqual(await invoke(fresh, 0x28a, [file, 23, nativeID]), ok);
    assert.equal(restoredBank.context(fresh.main.id).words[0], 0xfe563412);
    assert.equal(restoredBank.context(fresh.main.id).words[511], 0x12345678);
  } finally {
    await fresh?.close();
    await world.close();
  }
}

for (const profile of ['nekopara-vol3-engine-2.6.1.76', 'sdk-4.01-engine-2.6.1.74']) {
  test(`${profile} execfes allocates an independent private bank context for each child interpreter`, async () => {
    const world = fixture(profile, {
      'parent.fes': new TextEncoder().encode('#START\n\\0=19\nexecfes child 3\nnext WAIT\n#WAIT\n'),
      'child.fes': new TextEncoder().encode('#START\n\\1=\\0+100\nnext WAIT\n#WAIT\n'),
    });
    let restored;
    try {
      await world.initialize('main.kcs');
      const id = await world.objects.create({ kind: 34, parent: world.main.id }),
        parent = world.objects.objects.get(id).implementation;
      await parent.load('parent', world.main);
      await parent.tick();
      const childID = parent.player.root.childTaskID,
        child = world.objects.objects.get(childID).implementation,
        parentKey = parent.player.root.nativeVariableContextKey,
        childKey = child.player.root.nativeVariableContextKey;
      assert.notEqual(parentKey, childKey);
      assert.equal(parent.player.root.local(0), 19);
      assert.equal(child.player.root.local(0), 3);
      assert.equal(child.player.root.local(1), 103);
      parent.player.root.setLocal(0, 52);
      assert.equal(child.player.root.local(0), 3);
      restored = fixture(profile, {
        'parent.fes': await world.game.read('parent.fes'),
        'child.fes': await world.game.read('child.fes'),
      });
      await restored.restore(structuredClone(world.snapshot()));
      assert.equal(restored.objects.objects.get(id).implementation.player.root.local(0), 52);
      assert.equal(restored.objects.objects.get(childID).implementation.player.root.local(0), 3);
      await world.objects.release(childID);
      assert.equal(world.runtime.variableBank(world.main).context(childKey), null);
      assert.equal(parent.player.root.local(0), 52);
    } finally {
      await restored?.close();
      await world.close();
    }
  });
  test(`${profile} FES sound retains its Top receiver through task-tree destruction`, async () => {
    const world = fixture(profile, {
      'sound.fes': new TextEncoder().encode(
        '#DEFINE\nSOUND sound\n#OBJECT CHANNEL\nsound 0\n#START\nnext WAIT\n#WAIT\n',
      ),
    });
    try {
      await world.initialize('main.kcs');
      const id = await world.objects.create({ kind: 34, parent: world.main.id }),
        task = world.objects.objects.get(id).implementation;
      await world.sendEngine(id, world.main.id, 331, 0, world.main.context.variableBank);
      await task.loadSource('sound');
      const instance = task.player.root,
        object = instance.byKey.get('sound'),
        soundID = world.engineMessages.closestTop(id).implementation.sound,
        nativeID = world.nativeTaskID(soundID),
        state = world.fesSound.state(instance, object);
      assert.equal(task.player.nativeSoundTaskID, nativeID);
      assert.equal(task.snapshot().soundTaskID, nativeID);
      state.set('playOption', 1);
      const candidate = fixture(profile, { 'sound.fes': await world.game.read('sound.fes') });
      try {
        await candidate.restore(structuredClone(world.snapshot()));
        const restored = candidate.objects.objects.get(id).implementation;
        assert.equal(restored.player.nativeSoundTaskID, nativeID);
      } finally {
        await candidate.close();
      }
      await world.objects.release(soundID);
      await world.fesSound.destructionRequested(instance, object);
      await world.fesSound.close(instance, object);
      state.set('playing', 1);
      await assert.rejects(world.fesSound.busy(instance, object), /initialized 32-bit output/);
    } finally {
      await world.close();
    }
  });
  test(`${profile} FES start initializes before a missing or empty source fails with exit code -2`, async () => {
    const world = fixture(profile);
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      record = world.objects.objects.get(id),
      call = (args) =>
        world.runtime.native(
          'main',
          0x1bf,
          args,
          world.main.machine,
          world.main,
          world.runtime.scheduler,
        );
    try {
      for (const source of ['', 'missing.fes']) {
        world.main.machine.writeString(source, 64);
        const reply = await call([world.nativeTaskID(id), 64]);
        assert.equal(reply.control, 2);
        assert.equal(record.exitCode, -2);
        assert.ok(record.implementation.player);
        assert.equal(record.implementation.player.root, null);
        assert.ok(
          world.runtime.variableBank(world.main).context(record.context.fesVariableContextKey),
        );
        assert.equal(
          await world.sendEngine(id, world.main.id, 340, 511, 0x89abcdef),
          NATIVE_UNWRITTEN_WORD,
        );
        assert.equal(await world.sendEngine(id, world.main.id, 341, 511), 0x89abcdef);
        const candidate = fixture(profile);
        try {
          await candidate.restore(structuredClone(world.snapshot()));
          assert.equal(await candidate.sendEngine(id, candidate.main.id, 341, 511), 0x89abcdef);
        } finally {
          await candidate.close();
        }
      }
      world.main.machine.writeString('authored.fes', 64);
      await call([world.nativeTaskID(id), 64]);
      assert.equal(record.exitCode, -1);
      assert.equal(record.implementation.player.root.local(0), 0);
      await world.sendEngine(id, world.main.id, 342, 0, 7);
      await nativeFES(448, [world.nativeTaskID(id)], world.main.machine, world.main, world);
      assert.equal(record.implementation.player.root.local(0), 0);
      await world.sendEngine(id, world.main.id, 342, 0, 0);
      await record.implementation.tick();
      assert.equal(record.implementation.player.root.local(0), 19);
      assert.equal(record.exitCode, 7);
      assert.equal(
        (await nativeFES(0x29b, [world.nativeTaskID(id)], world.main.machine, world.main, world))
          .value,
        0xfedcba98,
      );
      await nativeFES(0x29c, [world.nativeTaskID(id)], world.main.machine, world.main, world);
      assert.equal(
        (await nativeFES(0x29b, [world.nativeTaskID(id)], world.main.machine, world.main, world))
          .value,
        0,
      );
    } finally {
      await world.close();
    }
  });
  test(`${profile} FES context copies retain names and scalar/bulk messages use their distinct selection boundaries`, async () => {
    const world = fixture(profile);
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      record = world.objects.objects.get(id),
      main = world.main,
      bank = world.runtime.variableBank(main),
      call = (native, args) => nativeFES(native, args, main.machine, main, world);
    try {
      const uninitialized = await world.sendEngine(id, main.id, 352, 0, 7);
      assert.equal(uninitialized, NATIVE_UNWRITTEN_WORD);
      main.machine.writeString('authored.fes', 64);
      await call(0x1bf, [world.nativeTaskID(id), 64]);
      const key = record.context.fesVariableContextKey,
        fes = bank.context(key);
      // This fixture's main initialized its bank after being loaded, so it
      // has no private context yet. A copy may not invent one.
      fes.words[0] = 9;
      await call(0x299, [world.nativeTaskID(id)]);
      assert.equal(fes.words[0], 9);
      bank.registerContext(main.id);
      const script = bank.context(main.id);
      script.words[0] = 0x10203040;
      script.names.set('authored-script-name', 17);
      fes.words[0] = 9;
      fes.names.set('authored-fes-name', 23);
      bank.selectContext(main.id);
      await call(0x299, [world.nativeTaskID(id)]);
      assert.equal(fes.words[0], 0x10203040);
      assert.deepEqual([...fes.names], [['authored-fes-name', 23]]);
      assert.equal(bank.selectedContext, main.id);
      fes.words[511] = 0xfedcba98;
      await call(0x29a, [world.nativeTaskID(id)]);
      assert.equal(script.words[511], 0xfedcba98);
      assert.deepEqual([...script.names], [['authored-script-name', 17]]);
      fes.words[0] = 19;
      script.words[0] = 0x12345678;
      const data = new Uint8Array(2048),
        view = new DataView(data.buffer),
        payload = { bytes: (_at, size) => data.subarray(0, size) };
      await world.sendEngine(id, main.id, 343, 2048, 1, { payload });
      assert.equal(view.getUint32(0, true), 0x12345678);
      assert.equal(bank.selectedContext, main.id);
      data.set([0xab, 0xcd, 0xef]);
      assert.equal(
        await world.sendEngine(id, main.id, 344, 3, 1, { payload }),
        NATIVE_UNWRITTEN_WORD,
      );
      assert.equal(script.words[0], 0x12efcdab);
      assert.equal(fes.words[0], 19);
      assert.equal(await world.sendEngine(id, main.id, 341, 0), 19);
      assert.equal(bank.selectedContext, key);
      main.machine.writeString('AuthoredValue', 128);
      await call(0x298, [world.nativeTaskID(id), 128, 0x34567890]);
      assert.equal(bank.getName('AuthoredValue'), 0x34567890);
      const context = {};
      assert.equal(
        await record.implementation.message([main.nativeID, 342, 0, 0], context),
        NATIVE_UNWRITTEN_WORD,
      );
      assert.equal(context.nativeUnhandled, true);
    } finally {
      await world.close();
    }
  });

  test(`${profile} FES image-data cache retains a new key once and preserves pointer ownership`, async () => {
    const world = fixture(profile);
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      task = world.objects.objects.get(id).implementation,
      buffers = world.runtime.imageDataBuffers,
      first = buffers.createPointer(Uint8Array.of(1, 2, 3)),
      second = buffers.createPointer(Uint8Array.of(4, 5)),
      handles = [buffers.handle(first), buffers.handle(second)];
    world.ensureNativeEngine = () => {
      throw new Error('FES cache tried to create a PE engine');
    };
    try {
      world.main.machine.writeString('AuthoredCachedImage', 64);
      for (const handle of [handles[0], handles[0], handles[1]])
        await nativeFES(
          0x2e2,
          [world.nativeTaskID(id), 64, handle],
          world.main.machine,
          world.main,
          world,
        );
      assert.equal(buffers.words(first)[3], 2);
      assert.equal(buffers.words(second)[3], 1);
      assert.equal(await task.imageData('AuthoredCachedImage'), first);
      assert.equal(buffers.words(first)[3], 3, 'data lookup grants one caller-owned reference');
      buffers.releasePointer(first);
      assert.deepEqual(task.snapshot().imageCache, [['AuthoredCachedImage', first]]);
      await world.objects.release(id);
      assert.equal(buffers.words(first)[3], 1);
      assert.equal(buffers.words(second)[3], 1);
    } finally {
      await world.close();
    }
  });
  test(`${profile} FES execkcs shares its parent's live string bank and preserves borrowed ownership`, async () => {
    const world = fixture(profile, {
      'launch.fes': new TextEncoder().encode(
        '#START\nexeckcs child.kcs\nnext WAIT\n#WAIT\nwait 1\nnext WAIT\n',
      ),
      'child.kcs': kcsProgram(
        [
          [37, 801],
          [37, 128],
          [43, 0x115, 8],
          [37, 803],
          [37, 256],
          [43, 0x114, 8],
          [43, 0x41, 0],
          [59],
        ],
        [[256, 'written-by-child']],
      ),
    });
    await world.initialize('main.kcs');
    const mainBank = world.runtime.stringBank(world.main),
      id = await world.objects.create({ kind: 34, parent: world.main.id }),
      implementation = world.objects.objects.get(id).implementation;
    try {
      mainBank.set(801, 'AuthoredParentText');
      mainBank.dirty = false;
      await implementation.load('launch.fes', world.main);
      await implementation.tick();
      const root = implementation.player.root,
        child = world.runtime.scheduler.tasks.get(root.kcsTaskID),
        childRecord = world.objects.objects.get(child.id);
      assert.equal(childRecord.parent, id);
      assert.equal(child.context.stringBank, world.main.context.stringBank);
      assert.equal(child.machine.string(128), 'AuthoredParentText');
      assert.equal(world.runtime.stringBank(child), mainBank);
      assert.equal(implementation.player.strings[803], 'written-by-child');
      assert.equal(mainBank.dirty, true);
      await world.objects.release(child.id);
      assert.equal(
        world.runtime.handles.get(world.main.context.stringBank, 'string-bank'),
        mainBank,
      );
      assert.equal(mainBank.get(803), 'written-by-child');
    } finally {
      await world.close();
    }
  });

  test(`${profile} FES getexvar and setexvar share the task dictionary with KCS 0x372/0x373`, async () => {
    const world = fixture(profile, {
      'exvar.fes': new TextEncoder().encode(
        [
          '#START',
          'getexvar from_kcs 0',
          'getexvar missing_key 1',
          'setexvar from_fes 100+23',
          'setexvar zero_default',
          'setexvar neg_val -42',
          'getexvar from_fes 2',
          'getexvar zero_default 3',
          'getexvar neg_val 4',
          'getexvar from_fes 99',
          'setexvar',
          'getexvar only_one_arg',
          'exit 0',
          '',
        ].join('\n'),
      ),
    });
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      implementation = world.objects.objects.get(id).implementation,
      bank = world.runtime.variableBank(world.main);
    try {
      bank.set(1, 999);
      await implementation.load('exvar.fes', world.main);
      world.main.machine.writeString('from_kcs', 64);
      await nativeFES(
        0x372,
        [world.nativeTaskID(id), 64, 777],
        world.main.machine,
        world.main,
        world,
      );
      await implementation.tick();
      assert.equal(bank.get(0) | 0, 777);
      assert.equal(bank.get(1) | 0, 0);
      assert.equal(bank.get(2) | 0, 123);
      assert.equal(bank.get(3) | 0, 0);
      assert.equal(bank.get(4) | 0, -42);
      world.main.machine.writeString('from_fes', 128);
      const reply = await nativeFES(
        0x373,
        [world.nativeTaskID(id), 128],
        world.main.machine,
        world.main,
        world,
      );
      assert.equal(reply.value | 0, 123);
    } finally {
      await world.close();
    }
  });

  test(`${profile} FES input_text reads title/default from string bank, writes result var and awaits window action`, async () => {
    const actions = [];
    const world = fixture(profile, {
      'input.fes': new TextEncoder().encode(
        [
          '#START',
          'strvar 11 EnterName',
          'strvar 10 DefaultHero',
          'input_text 0 11 10 12 1',
          'wait',
          'if ($0==1)',
          'input_text 1 11 10 12 1',
          'wait',
          'endif',
          'exit 0',
          '',
        ].join('\n'),
      ),
    });
    let callCount = 0;
    world.host.nativeWindowAction = async (action) => {
      actions.push(action);
      callCount++;
      return callCount === 1 ? 'ChosenHero' : null;
    };
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      implementation = world.objects.objects.get(id).implementation,
      bank = world.runtime.variableBank(world.main),
      strings = world.runtime.stringBank(world.main);
    try {
      await implementation.load('input.fes', world.main);
      for (let i = 0; i < 6 && implementation.player.root.finished === null; i++)
        await implementation.tick();
      assert.equal(actions.length, 2);
      assert.equal(actions[0].type, 'fes-input-text');
      assert.equal(actions[0].caption, 'EnterName');
      assert.equal(actions[0].defaultText, 'DefaultHero');
      assert.equal(actions[0].maxLength, 12);
      assert.equal(actions[0].allowCancel, true);
      assert.equal(actions[1].defaultText, 'ChosenHero');
      assert.equal(bank.get(0) | 0, 1);
      assert.equal(bank.get(1) | 0, 0);
      assert.equal(strings.get(10), 'ChosenHero');
    } finally {
      await world.close();
    }
  });
}

test('harukaze 2.6.1.68 native FES supports isdebug, touch_enable/touch_kill, malformed #OBJECT trailing operators, and canonical 0x8f bindSharedData', async () => {
  const profile = 'harukaze-engine-2.6.1.68';
  const world = fixture(
    profile,
    {
      'quirks.fes': new TextEncoder().encode(
        [
          '#OBJECT',
          'RECT 0 1948,970^',
          '#START',
          '$0=99',
          'isdebug 0',
          'touch_enable 1',
          'touch_kill',
          'exit 0',
          '',
        ].join('\n'),
      ),
    },
    BrowserWorld,
  );
  await world.initialize('main.kcs');
  const id = await world.objects.create({ kind: 34, parent: world.main.id }),
    implementation = world.objects.objects.get(id).implementation,
    bank = world.runtime.variableBank(world.main);
  try {
    await implementation.load('quirks.fes', world.main);
    await implementation.tick();
    assert.equal(bank.get(0) | 0, 0);
    assert.equal(implementation.player.root.finished, 0);
    // main 0x8f (bindSharedData) must send canonical 171 rather than hitting 2.6.1.68 taskQueries raw 171->175.
    const child = await world.objects.create({ kind: 12, parent: world.main.id });
    world.main.machine.writeString('main.kcs', 64);
    const shared = await world.runtime.native(
      'main',
      0x8f,
      [world.nativeTaskID(child), 64, 1],
      world.main.machine,
      world.main,
      world.runtime.scheduler,
    );
    assert.equal(shared.control, 4);
  } finally {
    await world.close();
  }
});

test('GBK FES strvar, input_text, and messagebox preserve GBK string-bank bytes without Shift_JIS mojibake', async () => {
  const profile = 'amakano-engine-2.6.1.73';
  const captionGbk = encodeNarrowBytes('输入姓氏', 'gbk');
  const defaultGbk = encodeNarrowBytes('须贺川', 'gbk');
  const fesBytes = (() => {
    const parts = [
      new TextEncoder().encode('#START\nstrvar 11 '),
      captionGbk,
      new TextEncoder().encode('\nstrvar 10 '),
      defaultGbk,
      new TextEncoder().encode('\ninput_text 0 11 10 8 1\nwait\nmessagebox 1 0 '),
      captionGbk,
      new TextEncoder().encode(' $str10 '),
      encodeNarrowBytes('作为名字吗？', 'gbk'),
      new TextEncoder().encode('\nexit 0\n'),
    ];
    const total = parts.reduce((sum, p) => sum + p.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  })();
  const actions = [];
  const game = memoryGame({ 'main.kcs': mainScript(), 'gbk.fes': fesBytes });
  const world = new BrowserWorld({
    game,
    images: {},
    host: {
      nativeWindowAction: async (action) => {
        actions.push(action);
        return action.type === 'fes-input-text' ? '田中' : 1;
      },
    },
    profile,
    narrowEncoding: 'gbk',
    random: new ParticleRandom(),
    configuration: new NativeConfiguration({ profile, narrowEncoding: 'gbk' }),
    storage: {
      read: (name) => game.read(name),
      write: async () => {},
      exists: async () => false,
      delete: async () => false,
    },
    motionLibrary: new MotionLibrary(),
  });
  await world.initialize('main.kcs');
  const id = await world.objects.create({ kind: 34, parent: world.main.id }),
    implementation = world.objects.objects.get(id).implementation,
    strings = world.runtime.stringBank(world.main);
  try {
    await implementation.load('gbk.fes', world.main);
    for (let i = 0; i < 6 && implementation.player.root.finished === null; i++)
      await implementation.tick();
    assert.equal(actions.length, 2);
    assert.equal(actions[0].type, 'fes-input-text');
    assert.equal(actions[0].caption, '输入姓氏');
    assert.equal(actions[0].defaultText, '须贺川');
    assert.equal(actions[1].type, 'fes-message-box');
    assert.equal(actions[1].caption, '输入姓氏');
    assert.equal(actions[1].message, '田中 作为名字吗？');
    assert.equal(decodeNarrowBytes(strings.getBytes(10), 'gbk'), '田中');
  } finally {
    await world.close();
  }
});

test('modern 2.6.1.90/92 natives (0x41f..0x426, 0x42e..0x432, 0x437) and send_message unwritten word mapping', async () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const world = fixture(profile);
  await world.initialize('main.kcs');
  const main = world.main,
    call = (id, args = []) =>
      world.runtime.native('main', id, args, main.machine, main, world.runtime.scheduler);
  try {
    // 0x45 send_message maps NATIVE_UNWRITTEN_WORD to 0.
    const idleTask = await world.objects.create({ kind: 1, parent: main.id });
    const sent = await call(0x45, [world.nativeTaskID(idleTask), 9999, 0, 0]);
    assert.equal(sent.control, 1);
    assert.equal(sent.value, 0);

    // 0x41f..0x426 emodef + sound.setCharacterRule stubs
    assert.equal((await call(0x41f, [0])).control, 2);
    assert.equal((await call(0x421, [0])).value, 0);
    assert.equal((await call(0x425, [])).control, 2);
    assert.equal((await call(0x426, [0, 0])).control, 2);

    // 0x432 script.setFlag64 sets scriptStringDirty = 1 on calling script task.
    const record = world.objects.objects.get(main.id);
    record.scriptStringDirty = 0;
    assert.equal((await call(0x432, [])).control, 2);
    assert.equal(record.scriptStringDirty, 1);

    // 0x437 language.getSelection returns ui (0), main (1), sub (2) or 0.
    assert.equal((await call(0x437, [0])).control, 1);
    assert.equal((await call(0x437, [1])).control, 1);
    assert.equal((await call(0x437, [2])).control, 1);
    assert.equal((await call(0x437, [9])).value, 0);

    // 0x42e..0x431 streaming sound load variants are registered and callable.
    main.machine.writeString('missing.ogg', 128);
    assert.equal((await call(0x42e, [0, 128, 0, 0, 0])).control, 1);
    assert.equal((await call(0x431, [0, 128, 0, 0, 0, 0])).control, 1);
  } finally {
    await world.close();
  }
});

test('NativeFESTask.loadSource loads FES files added only in update*.int overlays', async () => {
  const profile = 'amakano2-engine-2.6.1.90';
  const mem = (bytes) => ({
    size: bytes.length,
    read: async (offset = 0, length = bytes.length - offset) =>
      bytes.subarray(offset, offset + length),
  });
  const startup = new TextEncoder().encode(
    '<?xml version="1.0" encoding="UTF-8"?><document><INT>' +
      '<int00><name>kcs</name><int>kcs.int</int><ext>kcs</ext><dir>kcs</dir></int00>' +
      '<int01><name>fes</name><int>fes.int</int><ext>fes</ext><dir>fes</dir></int01>' +
      '</INT></document>',
  );
  const game = new GameFiles(
    new Map([
      ['startup.xml', mem(startup)],
      ['kcs.int', mem(kif([['main.kcs', mainScript()]]))],
      ['fes.int', mem(kif([['base.fes', new TextEncoder().encode('#START\nexit 0\n')]]))],
      ['update00.int', mem(kif([['patchonly.fes', new TextEncoder().encode('#START\nexit 7\n')]]))],
    ]),
  );
  await game.open();
  const world = new BrowserWorld({
    game,
    images: {},
    host: {},
    profile,
    random: new ParticleRandom(),
    configuration: new NativeConfiguration({ profile }),
    storage: {
      read: (name) => game.read(name),
      write: async () => {},
      exists: async () => false,
      delete: async () => false,
    },
    motionLibrary: new MotionLibrary(),
  });
  await world.initialize('main.kcs');
  const id = await world.objects.create({ kind: 34, parent: world.main.id }),
    implementation = world.objects.objects.get(id).implementation;
  try {
    assert.equal(await implementation.load('patchonly', world.main), true);
    await implementation.tick();
    assert.equal(world.objects.objects.get(id).exitCode, 7);
  } finally {
    await world.close();
  }
});

test('2.6.1.63 and 2.6.1.67 FES decode resolves button HG3 origins before btn lock 1', async () => {
  const buttonHg3 = (ox, oy, width, height) => {
    const rgba = new Uint8Array(width * height * 4).fill(255),
      bytes = hg3(width, height, rgba),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // stdinfo payload starts at byte 36: w, h, bpp, ox, oy, cw, ch, alphaHint, bx, by
    view.setInt32(36 + 12, ox, true);
    view.setInt32(36 + 16, oy, true);
    view.setInt32(36 + 20, 1280, true);
    view.setInt32(36 + 24, 212, true);
    view.setInt32(36 + 32, ox, true);
    view.setInt32(36 + 36, oy, true);
    return bytes;
  };
  const fesSource = [
    '#DEFINE',
    'PLANE pl',
    'BUTTON btn',
    '#OBJECT SIZE VRAM DISP PRI',
    'pl 1280,212 0,0 1 1000',
    '#OBJECT FILE ID.0 DISP PL PARENT ENABLE PRI',
    'btn toolbar.hg3 0 1 pl pl 1 100',
    '#START',
    'pl pos 0 508',
    'decode',
    'next LOCK',
    '#LOCK',
    'btn lock 1',
    'next WAIT',
    '#WAIT',
  ].join('\r\n');
  for (const profile of ['rebellions-jp-engine-2.6.1.63', 'bokutomo-engine-2.6.1.67']) {
    const game = memoryGame({
      'main.kcs': kcsProgram([[59]]),
      'toolbar.hg3': buttonHg3(724, 187, 55, 21),
      'toolbar.fes': new TextEncoder().encode(fesSource),
    });
    const world = new BrowserWorld({
      game,
      images: {},
      host: {},
      profile,
      random: new ParticleRandom(),
      configuration: new NativeConfiguration({ profile }),
      storage: {
        read: (name) => game.read(name),
        write: async () => {},
        exists: async () => false,
        delete: async () => false,
      },
      motionLibrary: new MotionLibrary(),
    });
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id }),
      implementation = world.objects.objects.get(id).implementation;
    try {
      assert.equal(await implementation.load('toolbar', world.main), true);
      await implementation.tick();
      await implementation.tick();
      const button = implementation.player.root.byKey.get('btn');
      assert.ok(button, `${profile} button exists`);
      assert.equal(button.buttonLock, 1, `${profile} button locked`);
      assert.deepEqual(button.lockedPosition, [724, 187], `${profile} lockedPosition`);
      const region = world.input.get(button.nativeInputTaskID);
      assert.ok(region, `${profile} input region registered`);
      assert.deepEqual(
        [...region.bounds],
        [724, 508 + 187, 724 + 55, 508 + 187 + 21],
        `${profile} input region bounds`,
      );
    } finally {
      await world.close();
    }
  }
});

test('native FES variable dereference resolves unknown identifier index to 0 like original CCalc', async () => {
  const fesSource = [
    '#START',
    '$g_MISSING_MACRO = 7',
    '$5 = $g_MISSING_MACRO + 2',
    '\\g_MISSING_LOCAL = 11',
    '$6 = \\g_MISSING_LOCAL',
    '\\130 = 131 = -1',
    'next WAIT',
    '#WAIT',
    'wait 1',
  ].join('\r\n');
  const game = memoryGame({
    'main.kcs': mainScript(),
    'test.fes': new TextEncoder().encode(fesSource),
  });
  const world = new BrowserWorld({
    game,
    images: {},
    host: {},
    profile: 'witchgarden-engine-2.6.1.92',
    configuration: new NativeConfiguration({ profile: 'witchgarden-engine-2.6.1.92' }),
    motionLibrary: new MotionLibrary(),
    random: new ParticleRandom(),
    storage: { read: (name) => game.read(name), write: async () => {} },
  });
  try {
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 34, parent: world.main.id, name: 'test' });
    const fes = world.objects.objects.get(id).implementation;
    assert.equal(await fes.load('test', world.main), true);
    await fes.tick();
    assert.equal(fes.player.root.global(0), 7);
    assert.equal(fes.player.root.global(5), 9);
    assert.equal(fes.player.root.local(0), 11);
    assert.equal(fes.player.root.global(6), 11);
  } finally {
    await world.close();
  }
});

test('displayLog 1081/1082 append and read extra word with 8-word persistence on 2.6.1.92 and derived 1087-slot 2.6.1.90', async () => {
  const derived = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.90',
    executableSha256: 'a'.repeat(64),
    anchors: {
      mainCount: 1087,
      blockSizes: [5628, 72, 32, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -7565,
      features: { string8: true, freeType: true, m2Plane: true, redirectHeads: true },
      soundFirst: 182,
      drawEnable: 292,
      particleTaskMessageStart: 320,
      controlFirst: 383,
      scriptNotifications: { 570: 448, 571: 451, 572: 450 },
      textCp932First: 455,
      screenMosaicFirst: 516,
      hasUtf8FromCP932At1063: true,
    },
  });
  assert.ok(derived);
  assert.equal(derived.tables.main.count, 1087);
  assert.equal(derived.displayLog.blockRecordWords, 8);
  try {
    for (const profile of ['witchgarden-engine-2.6.1.92', derived.profile]) {
      assert.equal(nativeABI(profile).displayLog.blockRecordWords, 8);
      const game = memoryGame({ 'main.kcs': mainScript() });
      const world = new BrowserWorld({
        game,
        images: {},
        host: {},
        profile,
        configuration: new NativeConfiguration({ profile }),
        motionLibrary: new MotionLibrary(),
        random: new ParticleRandom(),
        storage: { read: (name) => game.read(name), write: async () => {} },
      });
      try {
        await world.initialize('main.kcs');
        const task = world.main;
        const machine = task.machine;
        const writeCString = (addr, text) => {
          const bytes = new TextEncoder().encode(text);
          machine.bytes(addr, bytes.length + 1).set([...bytes, 0]);
        };
        writeCString(64, 'scene01');
        writeCString(96, 'Alice');
        writeCString(128, 'Hello world');
        const created = await world.runtime.native('main', 696, [], machine, task);
        assert.equal(created.control, 1);
        const logHandle = created.value;
        assert.deepEqual(
          await world.runtime.native(
            'main',
            1082,
            [logHandle, 64, 3, 96, 128, 1, 0, 12, 42],
            machine,
            task,
          ),
          { control: 2 },
        );
        assert.deepEqual(await world.runtime.native('main', 1081, [logHandle, 0], machine, task), {
          control: 1,
          value: 42,
        });
        assert.deepEqual(await world.runtime.native('main', 1081, [logHandle, 99], machine, task), {
          control: 1,
          value: 0xffffffff,
        });
        assert.deepEqual(await world.runtime.native('main', 1081, [0, 0], machine, task), {
          control: 2,
        });
        // Round-trip through 8-word persistence (0x352 save / 0x353 load)
        const fileHandle = world.runtime.handles.add(
          'global-file',
          new (await import('../src/native/persistence.mjs')).NativeGlobalFile(),
        );
        assert.deepEqual(
          await world.runtime.native('main', 0x352, [fileHandle, 1, logHandle], machine, task),
          { control: 1, value: 1 },
        );
        await world.runtime.native('main', 0x36c, [logHandle], machine, task);
        assert.deepEqual(await world.runtime.native('main', 1081, [logHandle, 0], machine, task), {
          control: 1,
          value: 0xffffffff,
        });
        assert.deepEqual(
          await world.runtime.native('main', 0x353, [fileHandle, 1, logHandle], machine, task),
          { control: 1, value: 1 },
        );
        assert.deepEqual(await world.runtime.native('main', 1081, [logHandle, 0], machine, task), {
          control: 1,
          value: 42,
        });
      } finally {
        await world.close();
      }
    }
  } finally {
    clearDynamicABIs();
  }
});

test('2.6.1.23/63/67 FES retains object handles in its variable bank after delete so _CLICK_L_ == deleted stays false', async () => {
  const source = new TextEncoder().encode(
    [
      '#DEFINE',
      'BUTTON livebtn',
      'BUTTON gonebtn',
      '#OBJECT SIZE DISP ENABLE',
      'livebtn 16,16 1 1',
      'gonebtn 16,16 1 1',
      '#START',
      'gonebtn delete',
      '$1 = 1',
      'next WAIT',
      '#WAIT',
      'if (_CLICK_L_ == gonebtn)',
      '$1 = 99',
      'endif',
      '$2 = gonebtn',
      '$3 = _CLICK_L_',
      '',
    ].join('\n'),
  );
  for (const profile of [
    'grisaia-jp-engine-2.6.1.23',
    'rebellions-jp-engine-2.6.1.63',
    'bokutomo-engine-2.6.1.67',
  ]) {
    const game = memoryGame({
      'main.kcs': kcsProgram([[59]]),
      'screen.fes': source,
    });
    const world = new BrowserWorld({
      game,
      images: {},
      host: {},
      profile,
      random: new ParticleRandom(),
      configuration: new NativeConfiguration({ profile }),
      storage: {
        read: (name) => game.read(name),
        write: async () => {},
        exists: async () => false,
        delete: async () => false,
      },
      motionLibrary: new MotionLibrary(),
    });
    await world.initialize('main.kcs');
    try {
      world.runtime.variableBank(world.main, true).initialize(64);
      const id = await world.objects.create({ kind: 34, parent: world.main.id, name: 'screen' }),
        task = world.objects.objects.get(id).implementation;
      assert.equal(await task.load('screen', world.main), true);
      for (let step = 0; step < 6; step++) await task.tick();
      assert.equal(
        task.player.root.global(1),
        1,
        `${profile}: deleted button must not match idle _CLICK_L_ (0)`,
      );
      assert.ok(
        task.player.root.global(2) >= 0x1001,
        `${profile}: deleted button retains its non-zero handle`,
      );
      assert.equal(task.player.root.global(3), 0, `${profile}: idle _CLICK_L_ remains 0`);
      assert.equal(task.player.root.collection.lookup('gonebtn', 0), null);
    } finally {
      await world.close();
    }
  }
});
