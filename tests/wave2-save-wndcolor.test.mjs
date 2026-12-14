// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { Binary } from '../src/binary.mjs';
import { BlobFile, GameFiles } from '../src/files.mjs';
import { evaluate, evaluateOperand } from '../src/fes/expression.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import { KCSMachine, nativeReply } from '../src/kcs/vm.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { NativeGlobalFile, nativePersistence } from '../src/native/persistence.mjs';
import { NativeFileStorage } from '../src/native/storage.mjs';
import { parseXML } from '../src/xml.mjs';
import { kcsProgram, kif, memoryGame } from './helpers.mjs';
import { startupEnvironment } from './fixtures/ordinary-startup.mjs';

const startupDoc = (body = '') =>
  new TextEncoder().encode(`<?xml version="1.0" encoding="utf-8"?><document>${body}</document>`);

const blob = (bytes, modifiedMs) => {
  const file = new BlobFile(new Blob([bytes]));
  if (modifiedMs !== undefined) file.modifiedMs = modifiedMs;
  return file;
};

const word = (bytes, index) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(index * 4, true);

const makeMachine = () =>
  new KCSMachine({
    body: new Binary(Uint8Array.of(59)),
    codeSize: 1,
    data: new Uint8Array(2048),
    stackSize: 1024,
  });

function makeCSS(tag, recordID, payload) {
  const file = new NativeGlobalFile(tag);
  file.write(recordID, payload);
  const raw = file.payload(),
    compressed = deflateSync(raw),
    out = new Uint8Array(16 + compressed.length),
    header = new DataView(out.buffer);
  [0x00535343, compressed.length, raw.length, tag >>> 0].forEach((value, index) =>
    header.setUint32(index * 4, value, true),
  );
  out.set(compressed, 16);
  return out;
}

test('NativeFileStorage rejects stray bonus-folder saves on bare lookups while preserving GameFiles startup lookup and written saves', async () => {
  const environment = startupEnvironment();
  let storage;
  try {
    const strayYukikoi = makeCSS(36000, 0x400, Uint8Array.of(1, 0, 0, 0)),
      strayAmakano = makeCSS(36000, 0x400, Uint8Array.of(2, 0, 0, 0)),
      strayPatchBonus = makeCSS(36000, 0x400, Uint8Array.of(3, 0, 0, 0)),
      freshSave = makeCSS(36000, 0x400, Uint8Array.of(9, 0, 0, 0));
    const game = new GameFiles(
      new Map([
        ['config/startup.xml', blob(startupDoc('<SCREEN><v_width>1280</v_width></SCREEN>'))],
        ['main.kcs', blob(kcsProgram([[59]]))],
        ['STEAM版全CG存档/yukikoimelt_steam/savegen.dat', blob(strayYukikoi, 1700000001000)],
        ['全CG存档/amakano2_plus/save0001.dat', blob(strayAmakano, 1700000002000)],
        ['补丁/全CG存档/save0002.dat', blob(strayPatchBonus, 1700000003000)],
      ]),
    );
    await game.open();
    // GameFiles itself continues to find config/startup.xml via basename lookup.
    assert.ok(await game.read('startup.xml'));

    storage = new NativeFileStorage(game, 'wave2-stray-save-rejection');
    await storage.open();

    for (const name of ['savegen.dat', 'save0001.dat', 'save0002.dat', 'save/savegen.dat']) {
      assert.equal(storage.has(name), false, `${name} must not match stray bonus folder`);
      assert.equal(storage.size(name), null, `${name} size must be null`);
      assert.equal(await storage.read(name), null, `${name} read must be null`);
      assert.equal(await storage.stat(name), null, `${name} stat must be null`);
      assert.equal(storage.mountedHit(name), null, `${name} mountedHit must be null`);
    }

    // KCS persistence native 0xf7 (CSS open) sees no savegen.dat on a fresh boot.
    const machine = makeMachine(),
      handles = new NativeHandles();
    machine.writeString('savegen.dat', 0);
    assert.deepEqual(
      await nativePersistence(0xf7, [0], machine, {
        handles,
        saveDirectory: '',
        format: (at) => machine.string(at),
        persistence: storage,
      }),
      nativeReply(1, 0),
    );

    // Explicit full path remains readable if addressed directly.
    assert.deepEqual(
      await storage.read('STEAM版全CG存档/yukikoimelt_steam/savegen.dat'),
      strayYukikoi,
    );

    // Writing a real save to IndexedDB makes savegen.dat visible normally.
    assert.equal(await storage.write('savegen.dat', freshSave), true);
    assert.equal(storage.has('savegen.dat'), true);
    assert.equal(storage.size('savegen.dat'), freshSave.length);
    assert.deepEqual(await storage.read('savegen.dat'), freshSave);
    const opened = await nativePersistence(0xf7, [0], machine, {
      handles,
      saveDirectory: '',
      format: (at) => machine.string(at),
      persistence: storage,
    });
    assert.notEqual(opened.value, 0);
    assert.deepEqual(
      handles.get(opened.value, 'global-file').read(0x400),
      Uint8Array.of(9, 0, 0, 0),
    );
  } finally {
    storage?.close();
    environment.restore();
  }
});

test('NativeFileStorage preserves valid save/savegen.dat and root saves without bonus-folder leakage or shadowing', async () => {
  const environment = startupEnvironment();
  const storages = [];
  try {
    const validSaveDir = makeCSS(30000, 10, Uint8Array.of(0x11, 0x22)),
      bonusSave = makeCSS(30000, 10, Uint8Array.of(0x99, 0x88)),
      rootSave = makeCSS(30000, 10, Uint8Array.of(0x33, 0x44)),
      patchRootSave = makeCSS(30000, 10, Uint8Array.of(0x55, 0x66)),
      archivedPayload = new Uint8Array(64).fill(0x7a);

    // Case 1: game with both save/savegen.dat and bonus 全CG存档/savegen.dat.
    const saveDirGame = new GameFiles(
      new Map([
        ['config/startup.xml', blob(startupDoc())],
        ['main.kcs', blob(kcsProgram([[59]]))],
        ['save/savegen.dat', blob(validSaveDir, 1700000010000)],
        ['全CG存档/savegen.dat', blob(bonusSave, 1700000020000)],
      ]),
    );
    await saveDirGame.open();
    const saveDirStorage = new NativeFileStorage(saveDirGame, 'wave2-valid-save-dir');
    storages.push(saveDirStorage);
    await saveDirStorage.open();

    assert.equal(saveDirStorage.has('save/savegen.dat'), true);
    assert.equal(saveDirStorage.size('save/savegen.dat'), validSaveDir.length);
    assert.deepEqual(await saveDirStorage.read('save/savegen.dat'), validSaveDir);
    assert.deepEqual(await saveDirStorage.stat('save/savegen.dat'), { modifiedMs: 1700000010000 });
    // Bare root path still does not pull from save/ or 全CG存档/.
    assert.equal(saveDirStorage.has('savegen.dat'), false);
    assert.equal(await saveDirStorage.read('savegen.dat'), null);

    const machine = makeMachine(),
      handles = new NativeHandles();
    machine.writeString('savegen.dat', 0);
    const opened = await nativePersistence(0xf7, [0], machine, {
      handles,
      saveDirectory: 'save',
      format: (at) => machine.string(at),
      persistence: saveDirStorage,
    });
    assert.notEqual(opened.value, 0);
    assert.deepEqual(handles.get(opened.value, 'global-file').read(10), Uint8Array.of(0x11, 0x22));

    // Case 2: root savegen.dat is preserved even when patch/bonus/savegen.dat overwrites GameFiles.index.
    const rootGame = new GameFiles(
      new Map([
        ['config/startup.xml', blob(startupDoc())],
        ['main.kcs', blob(kcsProgram([[59]]))],
        ['savegen.dat', blob(rootSave, 1700000030000)],
        ['patch/bonus/savegen.dat', blob(bonusSave, 1700000040000)],
        ['extra.int', blob(kif([['archived.dat', archivedPayload]]))],
      ]),
    );
    await rootGame.open();
    const rootStorage = new NativeFileStorage(rootGame, 'wave2-root-save-unshadowed');
    storages.push(rootStorage);
    await rootStorage.open();

    assert.equal(rootStorage.has('savegen.dat'), true);
    assert.equal(rootStorage.size('savegen.dat'), rootSave.length);
    assert.deepEqual(await rootStorage.read('savegen.dat'), rootSave);
    assert.deepEqual(await rootStorage.stat('savegen.dat'), { modifiedMs: 1700000030000 });
    // Non-save archive entries remain accessible by metadata and read.
    assert.equal(rootStorage.has('archived.dat'), true);
    assert.equal(rootStorage.size('archived.dat'), 64);

    // Case 3: root-level patch/savegen.dat overrides root savegen.dat, while archive savegen.dat is ignored.
    const patchRootGame = new GameFiles(
      new Map([
        ['config/startup.xml', blob(startupDoc())],
        ['main.kcs', blob(kcsProgram([[59]]))],
        ['savegen.dat', blob(rootSave)],
        ['patch/savegen.dat', blob(patchRootSave)],
        ['extra.int', blob(kif([['save0099.dat', bonusSave]]))],
      ]),
    );
    await patchRootGame.open();
    const patchRootStorage = new NativeFileStorage(patchRootGame, 'wave2-patch-root-save');
    storages.push(patchRootStorage);
    await patchRootStorage.open();

    assert.deepEqual(await patchRootStorage.read('savegen.dat'), patchRootSave);
    assert.equal(patchRootStorage.has('save0099.dat'), false);
    assert.equal(await patchRootStorage.read('save0099.dat'), null);

    // Case 4: overlay layer with a bonus subdirectory save does not shadow base root save.
    const overlayGame = new GameFiles(
      new Map([
        ['config/startup.xml', blob(startupDoc())],
        ['main.kcs', blob(kcsProgram([[59]]))],
        ['savegen.dat', blob(rootSave)],
        ['.retrom/patches/p1/bonus/savegen.dat', blob(bonusSave)],
      ]),
      { overlayRoots: ['.retrom/patches/p1'] },
    );
    await overlayGame.open();
    const overlayStorage = new NativeFileStorage(overlayGame, 'wave2-overlay-bonus-save');
    storages.push(overlayStorage);
    await overlayStorage.open();

    assert.deepEqual(await overlayStorage.read('savegen.dat'), rootSave);
  } finally {
    for (const s of storages) s.close();
    environment.restore();
  }
});

test('wndcolor startup scaling and FES signed right-shift match native binaries across wnd_alpha modes', () => {
  const xml = (text) => parseXML(`<document>${text}</document>`);

  for (const profile of ['sdk-4.01-engine-2.6.1.74', 'nekopara-vol3-engine-2.6.1.76']) {
    // Yukikoi startup.xml: CONFIG_B/wnd_alpha=0 keeps raw GAME/wndcolor/a=204 (0xCC000C10).
    const yukikoi = new NativeConfiguration({
      profile,
      startup: xml(
        '<CONFIG_B><wnd_alpha>0</wnd_alpha></CONFIG_B><GAME><wndcolor><r>0</r><g>12</g><b>16</b><a>204</a></wndcolor></GAME>',
      ),
    });
    assert.equal(yukikoi.windowAlphaPercent, 0);
    assert.equal(word(yukikoi.blocks[3], 0), 0xcc000c10);

    // Titles with CONFIG_B/wnd_alpha=0 and percentage alpha (e.g. a=80) must NOT rescale to 31.
    const percentDirect = new NativeConfiguration({
      profile,
      startup: xml(
        '<CONFIG_B><wnd_alpha>0</wnd_alpha></CONFIG_B><GAME><wndcolor><r>0</r><g>0</g><b>0</b><a>80</a></wndcolor></GAME>',
      ),
    });
    assert.equal(percentDirect.windowAlphaPercent, 0);
    assert.equal(word(percentDirect.blocks[3], 0), 0x50000000);

    // SDK default CONFIG_B/wnd_alpha=1 scales 0..255 alpha (204) to 0..100 percent (80 = 0x50).
    const scaled = new NativeConfiguration({
      profile,
      startup: xml(
        '<CONFIG_B><wnd_alpha>1</wnd_alpha></CONFIG_B><GAME><wndcolor><r>0</r><g>0</g><b>0</b><a>204</a></wndcolor></GAME>',
      ),
    });
    assert.equal(scaled.windowAlphaPercent, 1);
    assert.equal(word(scaled.blocks[3], 0), 0x50000000);
  }

  // Verify FES expression >> and >>= use signed arithmetic right shift (matching native sar),
  // and that flow.fes SET_DEFAULTDATA (setconf 50<<24 wndcolor) yields alpha=127 in meswnd/novelwnd.
  const globals = new Map();
  const context = {
    global: (index) => globals.get(index) ?? 0,
    setGlobal: (index, value) => globals.set(index, value | 0),
    local: () => 0,
    setLocal: () => {},
  };
  const expr = '($1026>>24) * 255 / 100';
  const exprBytes = new TextEncoder().encode(expr);

  // Uninitialized startup.xml value 0xCC000C10 (when SET_DEFAULTDATA is skipped): signed >> yields -132.
  globals.set(1026, 0xcc000c10 | 0);
  assert.equal(evaluate(expr, context), -132);
  assert.equal(evaluateOperand(exprBytes, context), -132);
  assert.equal(evaluate('$1026 >>= 24', context), -52);
  assert.equal(globals.get(1026), -52);

  // Fresh boot flow.fes#SET_DEFAULTDATA: setconf 50<<24 wndcolor (0x32000000) -> alpha 127.
  const defaultWndColor = evaluate('50<<24', context);
  assert.equal(defaultWndColor, 0x32000000);
  globals.set(1026, defaultWndColor);
  assert.equal(evaluate(expr, context), 127);
  assert.equal(evaluateOperand(exprBytes, context), 127);
  assert.equal(evaluate('$1026 >>= 24', context), 50);

  // Direct percentage wndcolor (80<<24 = 0x50000000) -> alpha 204.
  globals.set(1026, 0x50000000);
  assert.equal(evaluate(expr, context), 204);
  assert.equal(evaluateOperand(exprBytes, context), 204);
});

test('FES expressions with a leading binary operator evaluate to 0 like native shunting-yard, and debug /55 runs cleanly', async () => {
  const globals = new Map([[1, 7]]);
  const context = {
    global: (index) => globals.get(index) ?? 0,
    setGlobal: (index, value) => globals.set(index, value | 0),
    local: () => 0,
    setLocal: () => {},
  };
  const encode = (text) => new TextEncoder().encode(text);

  // Leading binary operators (e.g. yukikoi langselect.fes `debug /55`, `debug /56`) produce a NULL left
  // child in native shunting-yard and return 0 without evaluating the right operand or dividing by zero.
  for (const [source, expected] of [
    ['/55', 0],
    ['/56', 0],
    ['/0', 0],
    ['(/55)', 0],
    ['/55 + 1', 1],
    ['*7', 0],
    ['|3', 0],
    ['/($1++)', 0],
  ]) {
    assert.equal(evaluate(source, context), expected, `evaluate(${source})`);
    assert.equal(evaluateOperand(encode(source), context), expected, `evaluateOperand(${source})`);
  }
  assert.equal(globals.get(1), 7, 'missing left child must not evaluate right-side mutations');

  // Trailing binary operators (e.g. `2%`, `970^`, `\(200+131) =`) also pop a
  // NULL left child in native shunting-yard and return 0 without side effects.
  assert.equal(evaluate('2%', context), 0);

  // Unrelated syntax errors keep throwing.
  assert.throws(() => evaluate('window.alert(1)', context), /Unexpected/);
  assert.throws(() => evaluate('$missing', context), /Invalid variable index/);
  assert.throws(() => evaluate('(1 + 2', context), /Missing '\)'/);
  assert.throws(() => evaluate('', context), /Incomplete expression/);

  // End-to-end FESPlayer execution matching yukikoi langselect.fes `debug /55` / `debug /56` / `debug \55`.
  const output = [];
  const player = new FESPlayer(
    memoryGame({
      'langselect.fes': new TextEncoder().encode(
        [
          '#START',
          '\\55 = 2',
          '\\56 = 3',
          'dbgstr (START)55',
          'debug /55',
          'debug /56',
          'debug \\55',
          'debug \\56',
          'debug',
          'dbgstr',
          'exit 0',
          '',
        ].join('\n'),
      ),
    }),
    {},
    { fesDebug: (entry) => output.push(entry) },
  );
  await player.start('langselect');
  await player.step();
  assert.equal(player.root.finished, 0);
  assert.deepEqual(
    output.map(({ kind, value, expression }) => [kind, value, expression]),
    [
      ['dbgstr', '(START)55', '(START)55'],
      ['debug', 0, '/55'],
      ['debug', 0, '/56'],
      ['debug', 2, '\\55'],
      ['debug', 3, '\\56'],
    ],
  );
});
