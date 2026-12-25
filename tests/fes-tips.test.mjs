// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { NativeFESData } from '../src/native/fes-data.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import {
  FES_OBJECT_TYPES,
  FES_OBJECT_DEFINITION_ORDER,
  FES_OBJECT_DEFINITION_ORDER_92,
} from '../src/fes/types.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { readFESTipsTable, fesTipsRow } from '../src/native/fes-string-table.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { kcsProgram, memoryGame } from './helpers.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { scene } from './fixtures/fes-log-model.mjs';

test('TIPS canonical type code and 2.6.1.92 factory definition order', () => {
  assert.equal(FES_OBJECT_TYPES.TIPS, 41);
  assert.equal(FES_OBJECT_DEFINITION_ORDER.indexOf('FILELIST'), 34);
  assert.equal(FES_OBJECT_DEFINITION_ORDER.indexOf('VIEWPORT'), 40);
  assert.equal(FES_OBJECT_DEFINITION_ORDER_92.indexOf('STRTABLE'), 33);
  assert.equal(FES_OBJECT_DEFINITION_ORDER_92.indexOf('TIPS'), 34);
  assert.equal(FES_OBJECT_DEFINITION_ORDER_92.indexOf('FILELIST'), 35);
  assert.equal(FES_OBJECT_DEFINITION_ORDER_92.indexOf('M2PLANE'), 36);
  assert.equal(FES_OBJECT_DEFINITION_ORDER_92.indexOf('VIEWPORT'), 41);
  for (const profile of ['witchgarden-engine-2.6.1.92', 'amakano2-plus-engine-2.6.1.92']) {
    const defs = nativeABI(profile).fes.definitionTypes;
    assert.deepEqual(defs, FES_OBJECT_DEFINITION_ORDER_92);
  }
});

test('readFESTipsTable parses RFC CSV with quoted commas, escaped quotes, header skip, and first-wins duplicates', () => {
  const csv = encodeCP932(
    [
      'ID,名前（表題）,説明',
      '7,遍路,"四国八十八ヶ所、霊場を巡ること""引用""テスト"',
      '7,重複タイトル,無視される説明',
      '-2,"負のID,付き",補足',
      '0x10,十六進,十六進の説明',
      'bad,skipped,row',
      '',
      ' 12,空白前置き,値,',
    ].join('\r\n') + '\r\n',
  );
  const rows = readFESTipsTable(csv);
  assert.equal(rows.length, 4);
  const dec = (b) => new TextDecoder('shift_jis').decode(b);
  assert.deepEqual(fesTipsRow(rows, 7).map(dec), [
    '遍路',
    '四国八十八ヶ所、霊場を巡ること"引用"テスト',
  ]);
  assert.deepEqual(fesTipsRow(rows, -2).map(dec), ['負のID,付き', '補足']);
  assert.deepEqual(fesTipsRow(rows, 16).map(dec), ['十六進', '十六進の説明']);
  assert.deepEqual(fesTipsRow(rows, 12).map(dec), ['空白前置き', '値', '']);
  assert.equal(fesTipsRow(rows, 999), null);
});

test('TIPS standalone FESPlayer honors #OBJECT FILE, multi-column get, and leaves misses untouched', async () => {
  const source = `#DEFINE
TIPS wtbl
#OBJECT FILE
wtbl wordtable.csv
#START
wtbl get 7 40 41
wtbl get 999 40 41
wtbl get 7 42 43 44
next WAIT
#WAIT
`;
  const csv = encodeCP932('ID,表題,説明\r\n7,遍路,"霊場巡り,詳細"\r\n');
  const cells = new Map([
      [40, encodeCP932('init40')],
      [41, encodeCP932('init41')],
      [44, encodeCP932('keep44')],
    ]),
    reads = [],
    game = memoryGame({ 'tips.fes': encodeCP932(source) }),
    world = {
      profile: 'witchgarden-engine-2.6.1.92',
      objects: { objects: new Map([[42, { context: { stringBank: 1 } }]]) },
      runtime: {
        async read(file, category) {
          reads.push([file, category]);
          return csv;
        },
        handles: { get: () => ({ setBytes: (index, value) => cells.set(index, value.slice()) }) },
      },
    },
    service = new NativeFESData(world),
    player = new FESPlayer(game, {}, {});
  player.nativeData = service;
  await player.start('tips');
  player.root.runtimeID = 42;
  await service.initialize(player.root, player.root.byKey.get('wtbl'));
  await player.step();
  assert.deepEqual(reads, [['wordtable.csv', 'config']]);
  const dec = (b) => new TextDecoder('shift_jis').decode(b);
  assert.equal(dec(cells.get(40)), '遍路');
  assert.equal(dec(cells.get(41)), '霊場巡り,詳細');
  assert.equal(dec(cells.get(42)), '遍路');
  assert.equal(dec(cells.get(43)), '霊場巡り,詳細');
  assert.equal(dec(cells.get(44)), 'keep44', 'out-of-range column leaves destination untouched');
});

test('2.6.1.92 NativeWorld FES TIPS loads CSV, runs get with variables, survives snapshot/restore, and creates via factory index 34', async (t) => {
  const profile = 'witchgarden-engine-2.6.1.92';
  const source = `#DEFINE
TIPS tips
#OBJECT FILE
tips wordtable.csv
#START
$60 = 7
tips get $60 40 41
next WAIT
#WAIT
#MISS
tips get 999 40 41
#SECOND
tips get 8 40 41 42
`;
  const csv = encodeCP932(
    'ID,名前,説明\r\n7,長曾我部,"土佐の鬼若子,解説"\r\n8,四国,"説明""引用"""\r\n',
  );
  const makeWorld = () => {
    const game = memoryGame({
      'main.kcs': kcsProgram([[37, 128], [43, 0xd1, 4], [43, 0x41, 0], [59]]),
      'tips.fes': encodeCP932(source),
      'wordtable.csv': csv,
    });
    game.width = 64;
    game.height = 48;
    game.resolveCategory = (name, category) => {
      const path = name.includes('.') ? name : `${name}.${category === 'fes' ? 'fes' : 'kcs'}`;
      return game.has(path) ? path : null;
    };
    game.readCategory = async (name, category) => {
      const path = game.resolveCategory(name, category);
      return path === null ? null : game.read(path);
    };
    game.requireCategory = async (name, category) => {
      const bytes = await game.readCategory(name, category);
      if (bytes === null) throw new Error(`Missing ${category} ${name}`);
      return bytes;
    };
    const random = new ParticleRandom();
    return new NativeWorld({
      game,
      profile,
      images: {},
      host: {},
      random,
      configuration: new NativeConfiguration({ profile }),
      motionLibrary: new MotionLibrary(game, { profile, random }),
      storage: {
        read: async () => null,
        write: async () => true,
        remove: async () => true,
        stat: async () => null,
        list: async () => [],
      },
    });
  };
  const world = makeWorld();
  let restored;
  t.after(async () => {
    await restored?.close();
    await world.close();
  });
  world.root = await world.objects.create({ kind: 1, name: 'Top', frameRate: 60 });
  await world.objects.create({ kind: 11, parent: world.root, name: 'Input' });
  world.main = await world.spawnScript('main.kcs');
  await world.tick();
  const id = await world.objects.create({ kind: 34, parent: world.main.id }),
    task = world.objects.objects.get(id).implementation;
  await task.load('tips', world.main);
  const bank = world.runtime.handles.get(
    world.objects.objects.get(task.player.root.runtimeID).context.stringBank,
    'string-bank',
  );
  bank.setBytes(42, encodeCP932('preserve-42'));
  await task.tick();
  const dec = (b) => new TextDecoder('shift_jis').decode(b);
  assert.equal(dec(bank.getBytes(40)), '長曾我部');
  assert.equal(dec(bank.getBytes(41)), '土佐の鬼若子,解説');
  await task.player.notify('MISS');
  assert.equal(dec(bank.getBytes(40)), '長曾我部');
  assert.equal(dec(bank.getBytes(41)), '土佐の鬼若子,解説');
  assert.equal(task.player.unsupportedCommands.size, 0);

  // Verify 2.6.1.92 factory index 34 constructs TIPS.
  const created = task.player.root.runtime.createObjects(34, encodeCP932('dyn_tips'), 1);
  assert.equal(created.length, 1);
  assert.equal(created[0].type, 'TIPS');
  assert.equal(created[0].nativeType, 41);

  // Verify snapshot/restore retains loaded TIPS rows without re-reading CSV.
  restored = makeWorld();
  await restored.restore(world.snapshot());
  const candidate = restored.objects.objects.get(task.player.root.runtimeID).implementation;
  await candidate.player.notify('SECOND');
  const restoredBank = restored.runtime.handles.get(
    restored.objects.objects.get(candidate.player.root.runtimeID).context.stringBank,
    'string-bank',
  );
  assert.equal(dec(restoredBank.getBytes(40)), '四国');
  assert.equal(dec(restoredBank.getBytes(41)), '説明"引用"');
  assert.equal(dec(restoredBank.getBytes(42)), 'preserve-42');
});

test('2.6.1.92 NativeDisplayLogs.rebuild() parses CST mestips expressions and preserves extra across CSS save/load', async (t) => {
  const world = await dataWorld('witchgarden-engine-2.6.1.92', {
    'tips_scene.cst': scene([
      [
        [48, 'mestips 7'],
        [33, '主人公'],
        [32, '最初の台詞'],
      ],
      [[32, '通常の台詞']],
      [
        [48, 'mestips $10'],
        [32, '変数参照の台詞'],
      ],
    ]),
  });
  t.after(() => world.close({ flushFiles: false }));
  world.game.resolveCategory = (name, category) =>
    category === 'scene' && !name.endsWith('.cst') ? name + '.cst' : name;
  const { main, runtime } = world,
    { machine } = main,
    call = (id, args = []) => runtime.native('main', id, args, machine, main);
  await call(0xd1, [128]);
  runtime.variableBank(main, false).set(10, 42);
  const log = (await call(0x2b8)).value,
    cursor = (await call(323)).value,
    file = (await call(238, [3])).value,
    target = (await call(0x2b8)).value;
  machine.writeString('tips_scene.cst', 48);
  machine.writeString('voice', 80);
  machine.writeString('paragraph', 96);
  assert.deepEqual(await call(329, [cursor, 48, 3]), { control: 1, value: 0 });
  assert.deepEqual(await call(0x2bb, [log, cursor, 80, 96]), { control: 2 });

  const model = runtime.handles.get(log, 'display-log');
  assert.equal(model.blocks.length, 3);
  assert.equal(model.blocks[0][7] | 0, 7);
  assert.equal(model.blocks[1][7] | 0, -1);
  assert.equal(model.blocks[2][7] | 0, 42);

  // Query via main slot 0x439 (displayLog.getExtra) by row index.
  assert.deepEqual(await call(0x439, [log, model.blocks[0][3]]), { control: 1, value: 7 });
  assert.deepEqual(await call(0x439, [log, model.blocks[1][3]]), {
    control: 1,
    value: 0xffffffff,
  });
  assert.deepEqual(await call(0x439, [log, model.blocks[2][3]]), { control: 1, value: 42 });

  // Round-trip through CSS global-file save (0x352) and load (0x353).
  assert.deepEqual(await call(0x352, [file, 100, log]), { control: 1, value: 1 });
  assert.deepEqual(await call(0x353, [file, 100, target]), { control: 1, value: 1 });
  const reloaded = runtime.handles.get(target, 'display-log');
  assert.equal(reloaded.blocks.length, 3);
  assert.deepEqual(
    reloaded.blocks.map((b) => b[7] | 0),
    [7, -1, 42],
  );
  assert.deepEqual(await call(0x439, [target, reloaded.blocks[0][3]]), { control: 1, value: 7 });
  assert.deepEqual(await call(0x439, [target, reloaded.blocks[2][3]]), { control: 1, value: 42 });
});
