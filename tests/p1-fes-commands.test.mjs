// SPDX-License-Identifier: MPL-2.0
// Unit and NativeWorld tests for P1 FES commands (steam_achievementunlockcount,
// clearstrvar, strvar_beta) and native miss semantics for undeclared/typo rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESPlayer } from '../src/fes/player.mjs';
import { NativeSteam } from '../src/native/steam.mjs';
import { NativeStringBank } from '../src/native/string-bank.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { encodeNarrowBytes, decodeNarrowBytes } from '../src/native/data-text.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { tokenizeNativeFESSoundConfiguration } from '../src/native/fes-sound-config.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { memoryGame } from './helpers.mjs';

const utf8 = (text) => new TextEncoder().encode(text);
const sjis = new TextDecoder('shift_jis');

function standaloneGame(files) {
  return memoryGame(
    Object.fromEntries(
      Object.entries(files).map(([name, value]) => [
        name,
        typeof value === 'string' ? utf8(value) : value,
      ]),
    ),
  );
}

async function openStandalone(source, { host = {}, globals = {}, strings = {} } = {}) {
  const player = new FESPlayer(
    standaloneGame({ 'screen.fes': source }),
    {},
    host,
    globals,
    strings,
  );
  await player.start('screen');
  return player;
}

test('NativeSteam.achievementUnlockCount tracks readiness, unlocks, reset, and close', async () => {
  const absent = new NativeSteam(null);
  assert.equal(absent.achievementUnlockCount(), 0);
  await absent.initialize();
  assert.equal(absent.achievementUnlockCount(), 0);
  await absent.close();

  const provider = {
    statsReady: false,
    achievements: new Map([
      ['ACH_01', true],
      ['ACH_02', false],
      ['ACH_03', 1],
    ]),
    achievement: async () => {},
    resetAllStats: async () => {},
  };
  const service = new NativeSteam(provider);
  assert.equal(service.achievementUnlockCount(), 0);

  provider.statsReady = true;
  assert.equal(service.achievementUnlockCount(), 2);

  await service.achievement('ACH_02');
  assert.equal(service.achievementUnlockCount(), 3);

  await service.resetAllStats();
  assert.equal(service.achievementUnlockCount(), 0);

  await service.achievement('ACH_01');
  assert.equal(service.achievementUnlockCount(), 1);

  await service.close();
  assert.equal(service.achievementUnlockCount(), 0);
});

test('FES steam_achievementunlockcount handles absent manager, unlocks, expressions, and missing args', async () => {
  const unlocked = [];
  const steam = new NativeSteam({
    achievements: new Map([
      ['ACH_1', true],
      ['ACH_2', true],
      ['ACH_3', false],
      ['ACH_FINAL', false],
    ]),
    initialize: async () => true,
    achievement: async (name) => unlocked.push(name),
    resetAllStats: async () => {},
  });
  const host = {
    steam: null,
    soundConfigTokens: (line) =>
      tokenizeNativeFESSoundConfiguration(line, 'witchgarden-engine-2.6.1.92'),
    async initializeSteam() {
      await steam.initialize();
      this.steam = steam;
    },
  };
  const globals = { 10: 77, 11: 88, 12: 99 };
  const player = await openStandalone(
    `#START
steam_achievementunlockcount
steam_achievementunlockcount 10
steam_init
steam_achievementunlockcount (10 + 1)
steam_achievement ACH_3
steam_achievementunlockcount 12
if ($12==3)
steam_achievement ACH_FINAL
endif
steam_achievementunlockcount 13
steam_achievement_reset
steam_achievementunlockcount 14
next WAIT
#WAIT
`,
    { host, globals },
  );
  await player.step();
  assert.equal(globals[10], 0);
  assert.equal(globals[11], 2);
  assert.equal(globals[12], 3);
  assert.equal(globals[13], 4);
  assert.equal(globals[14], 0);
  assert.deepEqual(unlocked, ['ACH_3', 'ACH_FINAL']);
  assert.deepEqual([...player.unsupportedCommands], []);
  await steam.close();
});

test('FES steam_achievementunlockcount runs in NativeWorld 2.6.1.92 with live SteamService', async () => {
  const unlocked = [];
  const steam = new NativeSteam({
    achievements: new Map([
      ['A1', true],
      ['A2', false],
      ['A3', false],
    ]),
    achievement: async (name) => unlocked.push(name),
  });
  const source = `#START
steam_achievementunlockcount 20
if ($20==1)
steam_achievement A2
endif
steam_achievementunlockcount 21
next DONE
#DONE
`;
  const world = await defaultFESWorld('witchgarden-engine-2.6.1.92', {
    'screen.fes': utf8(source),
  });
  await world.steamService.close();
  world.steamService = steam;
  world.ownsSteam = false;
  try {
    const handle = await loadDefaultFES(world);
    await handle.task.tick();
    assert.equal(handle.instance.global(20), 1);
    assert.equal(handle.instance.global(21), 2);
    assert.deepEqual(unlocked, ['A2']);
    assert.deepEqual([...handle.task.player.unsupportedCommands], []);
  } finally {
    await world.close();
    await steam.close();
  }
});

test('FES clearstrvar clears single slot, inclusive ranges, expressions, and ignores reversed/missing args', async () => {
  const strings = {
    2099: 'keep-before',
    2100: 'msg-0',
    2150: 'msg-50',
    2299: 'msg-199',
    2300: 'keep-after',
    500: 'single',
    501: 'stay',
  };
  const player = await openStandalone(
    `#START
clearstrvar
clearstrvar 2299 2100
clearstrvar 500
\x5c0 = 2100
clearstrvar \x5c0 (\x5c0+199)
next DONE
#DONE
`,
    { strings },
  );
  await player.step();
  assert.equal(strings[2099], 'keep-before');
  assert.equal(strings[2100], undefined);
  assert.equal(strings[2150], undefined);
  assert.equal(strings[2299], undefined);
  assert.equal(strings[2300], 'keep-after');
  assert.equal(strings[500], undefined);
  assert.equal(strings[501], 'stay');
  assert.deepEqual([...player.unsupportedCommands], []);
});

test('FES clearstrvar erases NativeStringBank entries and display provenance cleanly across checkpoints', async () => {
  const source = `#START
clearstrvar 2100 2299
clearstrvar 50
clearstrvar 0 50000
next DONE
#DONE
`;
  const world = await defaultFESWorld('amakano2-engine-2.6.1.90', {
    'screen.fes': encodeCP932(source),
  });
  try {
    const handle = await loadDefaultFES(world);
    const bank = handle.instance.runtime.stringBank();
    bank.set(50, '削除対象');
    bank.set(2100, '行頭');
    bank.set(2299, '行末');
    bank.set(40000, '遠方');
    bank.set(60000, '残存');
    bank.dirty = false;

    await handle.task.tick();

    assert.equal(bank.getBytes(50), undefined);
    assert.equal(bank.getBytes(2100), undefined);
    assert.equal(bank.getBytes(2299), undefined);
    assert.equal(bank.getBytes(40000), undefined);
    assert.equal(bank.get(60000), '残存');
    assert.equal(bank.displaySpans.has(50), false);
    assert.equal(bank.displaySpans.has(2100), false);
    assert.equal(bank.displaySpans.has(40000), false);
    assert.equal(bank.dirty, true);

    // Ensure snapshot/restore stays valid after deleting entries with displaySpans.
    const restored = new NativeStringBank();
    restored.restore(bank.snapshot());
    assert.equal(restored.get(60000), '残存');
    assert.equal(restored.getBytes(2100), undefined);
  } finally {
    await world.close();
  }
});

test('FES strvar_beta stores verbatim multi-space tails without formatting and supports get copy', async () => {
  const tweetTail =
    '『テスト』発売中！ 体験版も配信中！ #tag1 #tag2 %d \\_ \\n http:\\/\\/example.com/a b';
  const source = `#START
strvar_beta 820 ${tweetTail}
strvar_beta 821 untouched-marker
strvar_beta 821
strvar_beta 821 
strvar_beta get 822 820
strvar_beta get 823 999
strvar_beta get 824
next DONE
#DONE
`;
  const strings = { 824: 'must-stay' };
  const player = await openStandalone(encodeCP932(source), { strings });
  await player.step();
  assert.equal(strings[820], tweetTail);
  assert.equal(strings[821], 'untouched-marker');
  assert.equal(strings[822], tweetTail);
  assert.equal(strings[823], '');
  assert.equal(strings[824], 'must-stay');
  assert.deepEqual([...player.unsupportedCommands], []);
});

test('FES strvar_beta preserves exact CP932, GBK, and UTF-8 bytes in NativeWorld', async () => {
  const cp932Tail = '日本語 テスト %d #ハッシュ http:\\/\\/example.jp/';
  const world90 = await defaultFESWorld('amakano2-engine-2.6.1.90', {
    'screen.fes': encodeCP932(
      `#START\nstrvar_beta 10 ${cp932Tail}\nstrvar_beta get 11 10\nnext DONE\n#DONE\n`,
    ),
  });
  try {
    const handle = await loadDefaultFES(world90);
    await handle.task.tick();
    const bank = handle.instance.runtime.stringBank();
    assert.equal(sjis.decode(bank.getBytes(10)), cp932Tail);
    assert.deepEqual(bank.getBytes(11), bank.getBytes(10));
  } finally {
    await world90.close();
  }

  const gbkTail = '简体中文 测试 %02d #标签 空白';
  const worldGbk = await defaultFESWorld(
    'amakano2-engine-2.6.1.90',
    {
      'screen.fes': encodeNarrowBytes(
        `#START\nstrvar_beta 14 ${gbkTail}\nstrvar_beta get 15 14\nnext DONE\n#DONE\n`,
        'gbk',
      ),
    },
    { narrowEncoding: 'gbk' },
  );
  try {
    const handle = await loadDefaultFES(worldGbk);
    await handle.task.tick();
    const bank = handle.instance.runtime.stringBank();
    assert.equal(decodeNarrowBytes(bank.getBytes(14), 'gbk'), gbkTail);
    assert.deepEqual(bank.getBytes(15), bank.getBytes(14));
  } finally {
    await worldGbk.close();
  }

  const utf8Tail = 'UTF8 多言語 text %02d #tag 漢字';
  const world92 = await defaultFESWorld(
    'witchgarden-engine-2.6.1.92',
    {
      'screen.fes': utf8(
        `#START\nstrvar_beta 12 ${utf8Tail}\nstrvar_beta get 13 12\nnext DONE\n#DONE\n`,
      ),
    },
    {
      startup: parseNativeXML(
        utf8(
          '<?xml version="1.0" encoding="Shift_JIS"?><startup><APP><utfmode>1</utfmode></APP></startup>',
        ),
      ),
    },
  );
  try {
    const handle = await loadDefaultFES(world92);
    await handle.task.tick();
    const bank = handle.instance.runtime.stringBank();
    assert.equal(new TextDecoder().decode(bank.getBytes(12)), utf8Tail);
    assert.deepEqual(bank.getBytes(13), bank.getBytes(12));
  } finally {
    await world92.close();
  }
});

test('NativeWorld common-head miss executes non-engine script leftovers and typos without error', async () => {
  const source = `#SUBCOMMAND
oneshot scale pScale SX[100%] SY[100%] SZ[100%] : [0] [1] [2]
#DEFINE
PLANE pl
#START
$10 = 1
namebtn enable (\x5c1!=0)&&(\x5c2!=-1)
pl_vol scale ($10)% 100%
slide_bg
erasebgbutton
scrl_enable 0
v
v if ($10==1) $11 = 99
$12 = 42
next DONE
#DONE
`;
  const world = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', {
    'screen.fes': utf8(source),
  });
  try {
    const handle = await loadDefaultFES(world);
    await handle.task.tick();
    assert.equal(handle.instance.global(12), 42);
    assert.equal(handle.instance.label, 'DONE');
    assert.deepEqual([...handle.task.player.unsupportedCommands], []);
  } finally {
    await world.close();
  }
});

test('Declared objects named after new commands retain object dispatch precedence', async () => {
  const source = `#DEFINE
IMAGE clearstrvar
#OBJECT DISP PRI
clearstrvar 0 10
#START
clearstrvar disp 1
next DONE
#DONE
`;
  const world = await defaultFESWorld('amakano2-engine-2.6.1.90', {
    'screen.fes': utf8(source),
  });
  try {
    const handle = await loadDefaultFES(world);
    await handle.task.tick();
    const object = handle.instance.collection.lookup(utf8('clearstrvar'), 0);
    assert.equal(object.disp, true);
    assert.equal(handle.instance.label, 'DONE');
  } finally {
    await world.close();
  }
});
