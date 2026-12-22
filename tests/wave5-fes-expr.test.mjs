// SPDX-License-Identifier: MPL-2.0
// Binary-verified Wave 5 FES expression & definition syntax tests covering all
// 5 real commercial script quirks caught across 7 CatSystem2 titles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, evaluateOperand, assign } from '../src/fes/expression.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { fesByteView } from '../src/fes/tokens.mjs';
import { FESObjectCollection } from '../src/native/fes-object-collection.mjs';
import { createFESTypedObject } from '../src/native/fes-object-factory.mjs';
import { createFESImageSelector } from '../src/native/fes-image-model.mjs';
import { FESDefinitionModel, fesDefinitionTuple } from '../src/native/fes-definitions.mjs';
import { NativeVariableBank } from '../src/native/bank.mjs';
import { evaluateNativeExpression } from '../src/native/expression.mjs';
import { kcsProgram, memoryGame } from './helpers.mjs';
import {
  profiles,
  defaultFESWorld,
  loadDefaultFES,
  fesNotificationMemory,
} from './fixtures/default-fes-world.mjs';

const ascii = (value) => new TextEncoder().encode(value);

function makeContext({ globals = {}, locals = {}, current = 0, namedVars = false } = {}) {
  return {
    globals,
    locals,
    global: (n) => globals[n] ?? 0,
    setGlobal: (n, v) => {
      globals[n] = v | 0;
    },
    local: (n) => (n >>> 0 > 511 ? 0 : (locals[n] ?? 0)),
    setLocal: (n, v) => {
      if (n >>> 0 <= 511) locals[n] = v | 0;
    },
    system: (name) => (name === '@' ? current : undefined),
    player: namedVars ? { nativeNamedVariable: () => undefined } : undefined,
  };
}

function makeNativeBank({ globals = {}, locals = {} } = {}) {
  const bank = new NativeVariableBank();
  bank.initialize(1024);
  bank.registerContext('fes');
  for (const [k, v] of Object.entries(globals)) bank.set(Number(k), v);
  for (const [k, v] of Object.entries(locals)) bank.privateWords[Number(k)] = v >>> 0;
  return bank;
}

test('Quirk 1: double-backslash lines match native prefix dereference and never invoke target commands', async () => {
  // Real patterns:
  //   ex_music.fes: \\$g_SYSVOICE_TYPE = SYSVOICETYPE_CHAR_MODE  (expanded: \\$820 = 7)
  //   ex_music.fes: \\call SYSVOICE
  //   minigame01.fes: \\R_NOW_VOICE = -1  (expanded: \\8 = -1)
  const ctx = makeContext({ globals: { 820: 5 }, locals: { 5: 12, 8: 20 }, namedVars: true });
  const bank = makeNativeBank({ globals: { 820: 5 }, locals: { 5: 12, 8: 20 } });

  // \\$820 = 7 -> (\(\($820))) = 7 -> reads $820 (5), reads \5 (12), writes \12 = 7; $820 untouched.
  assert.equal(assign('\\\\$820 = 7', ctx), 7);
  assert.equal(evaluateNativeExpression('\\\\$820 = 7', bank), 7);
  assert.equal(ctx.globals[820], 5);
  assert.equal(ctx.locals[12], 7);
  assert.equal(bank.get(820), 5);
  assert.equal(bank.privateWords[12], 7);

  // \\call SYSVOICE -> adjacent identifiers with prefix \\ -> reads \(\(SYSVOICE)) without calling.
  assert.equal(assign('\\\\call SYSVOICE', ctx), 0);
  assert.equal(evaluateNativeExpression('\\\\call SYSVOICE', bank), 0);

  // \\8 = -1 -> (\(\8)) = -1 -> reads \8 (20), writes \20 = -1; \8 untouched.
  assert.equal(assign('\\\\8 = -1', ctx), -1);
  assert.equal(evaluateNativeExpression('\\\\8 = -1', bank), -1);
  assert.equal(ctx.locals[8], 20);
  assert.equal(ctx.locals[20] | 0, -1);
  assert.equal(bank.privateWords[20] | 0, -1);

  // Restarting minigame01 when \8 is already -1 must safely ignore the negative target local index.
  ctx.locals[8] = -1;
  assert.equal(assign('\\\\8 = -1', ctx), -1);
  assert.equal(Object.hasOwn(ctx.locals, '-1'), false);

  // End-to-end FESPlayer execution (standalone) matching ex_music.fes and minigame01.fes.
  const source = [
    '#MACRO',
    'g_SYSVOICE_TYPE 820',
    'SYSVOICETYPE_CHAR_MODE 7',
    'R_NOW_VOICE 8',
    '#START',
    '$g_SYSVOICE_TYPE = 5',
    '\\5 = 12',
    '\\\\$g_SYSVOICE_TYPE = SYSVOICETYPE_CHAR_MODE',
    '\\\\call SYSVOICE',
    '\\R_NOW_VOICE = 20',
    '\\\\R_NOW_VOICE = -1',
    '\\R_NOW_VOICE = -1',
    '\\\\R_NOW_VOICE = -1',
    '$100 = 1',
    'exit 0',
    '#SYSVOICE',
    '$999 = 1',
    'break',
  ].join('\n');
  const player = new FESPlayer(memoryGame({ 'ex_music.fes': ascii(source) }), {});
  await player.start('ex_music');
  await player.step();
  assert.equal(player.root.finished, 0);
  assert.equal(player.globals[820], 5);
  assert.equal(player.root.local(12), 7);
  assert.equal(player.root.local(20), -1);
  assert.equal(player.globals[999], undefined, '\\\\call SYSVOICE must not invoke #SYSVOICE');
  assert.equal(player.globals[100], 1);
});

test('Quirk 2: empty assignment RHS skips the write and returns 0 like native kcInterpriter', async () => {
  // Real pattern: minigame02.fes SET_ENEMY_POS_5KM (90+ lines):
  //   \(R_ENEMY_SET_TBL+131) =
  const ctx = makeContext({ locals: { 331: 42, 332: 77 }, globals: { 10: 55 } });
  const bank = makeNativeBank({ locals: { 331: 42, 332: 77 }, globals: { 10: 55 } });

  assert.equal(assign('\\(200+131) =', ctx), 0);
  assert.equal(evaluateNativeExpression('\\(200+131) =', bank), 0);
  assert.equal(ctx.locals[331], 42, 'empty RHS must preserve existing local value');
  assert.equal(bank.privateWords[331], 42);

  // Compound assignment with empty RHS also skips write and avoids evaluating side effects.
  assert.equal(assign('$10 +=', ctx), 0);
  assert.equal(evaluateNativeExpression('$10 +=', bank), 0);
  assert.equal(ctx.globals[10], 55);
  assert.equal(bank.get(10), 55);

  // End-to-end FESPlayer execution matching minigame02.fes.
  const source = [
    '#MACRO',
    'R_ENEMY_SET_TBL 200',
    '#START',
    '\\(R_ENEMY_SET_TBL+130) = 200004976',
    '\\(R_ENEMY_SET_TBL+131) = 999',
    '\\(R_ENEMY_SET_TBL+131) =',
    '\\(R_ENEMY_SET_TBL+132) =',
    '$1 = \\(R_ENEMY_SET_TBL+130)',
    '$2 = \\(R_ENEMY_SET_TBL+131)',
    '$3 = \\(R_ENEMY_SET_TBL+132)',
    'exit 0',
  ].join('\n');
  const player = new FESPlayer(memoryGame({ 'minigame02.fes': ascii(source) }), {});
  await player.start('minigame02');
  await player.step();
  assert.equal(player.root.finished, 0);
  assert.equal(player.globals[1], 200004976);
  assert.equal(player.globals[2], 999);
  assert.equal(player.globals[3], 0);
});

test('Quirk 3: trailing binary operators evaluate to 0 and multi-assignment lines match exact native stack semantics', async () => {
  // Real patterns:
  //   caution.fes & vram.fes: #OBJECT SIZE VRAM PRI DISP POS -> pl 500,80 1948,970^ 61000 0 780,640
  //   prm_ch.fes L552: \(40+@) = 2 \491 = 100+@
  const ctx = makeContext({ locals: { 45: 111, 491: 222 }, globals: { 1: 7 }, current: 5 });
  const bank = makeNativeBank({ locals: { 45: 111, 491: 222 }, globals: { 1: 7 } });

  // Trailing binary operators pop right operand and NULL left operand -> return 0 without side effects.
  for (const expr of ['970^', '2%', '10+', '($1++)^']) {
    assert.equal(evaluate(expr, ctx), 0, `evaluate(${expr})`);
    assert.equal(evaluateNativeExpression(expr, bank), 0, `native(${expr})`);
  }
  assert.equal(ctx.globals[1], 7, 'missing left operand must not evaluate right-side mutations');
  assert.equal(bank.get(1), 7);

  // Multiple assignments on one line: `\(40+@) = 2 \491 = 100+@`
  // Shunting-yard reduces right-associative `=` onto `(2 = (\491 = 100+@))` leaving `\(40+@)` buried:
  // writes `\491 = 105`, discards the literal-2 write, leaves `\45` untouched, and returns 0.
  assert.equal(assign('\\(40+@) = 2 \\491 = 100+@', ctx), 0);
  assert.equal(
    evaluateNativeExpression('\\(40+@) = 2 \\491 = 100+@', bank, { contextValue: 5 }),
    0,
  );
  assert.equal(ctx.locals[45], 111);
  assert.equal(ctx.locals[491], 105);
  assert.equal(bank.privateWords[45], 111);
  assert.equal(bank.privateWords[491], 105);

  // End-to-end FESPlayer test for both caution.fes/vram.fes VRAM `1948,970^` and prm_ch.fes L552.
  const source = [
    '#DEFINE',
    'PLANE pl',
    'BUTTON ctrl_c[6]',
    '#OBJECT SIZE VRAM PRI DISP POS',
    'pl 500,80 1948,970^ 61000 0 780,640',
    '#START',
    '\\45 = 111',
    '\\490 = 0',
    '\\491 = 0',
    'next WAIT',
    '#WAIT',
    '#ctrl_c.FOCUS',
    '\\(40+@) = 2 \\491 = 100+@',
    'if (\\490!=\\491)',
    '\\490 = \\491',
    'endif',
    'break',
  ].join('\n');
  const player = new FESPlayer(memoryGame({ 'prm_ch.fes': ascii(source) }), {});
  await player.start('prm_ch');
  await player.step();
  const pl = player.root.byKey.get('pl');
  assert.deepEqual([pl.vramX, pl.vramY], [1948, 0]);
  await player.notify('FOCUS', 'ctrl_c', 5);
  assert.equal(player.root.local(45), 111);
  assert.equal(player.root.local(491), 105);
  assert.equal(player.root.local(490), 105);
});

test('Quirk 4: Shift-JIS full-width ￥ (0x81 0x8F) is ignored as kind-0 token so \\219 = ￥210 writes literal 210', async () => {
  // Real pattern: Grisaia & Djibril4 cgview.fes: \219 = ￥210 (bytes: 5c 32 31 39 20 3d 20 81 8f 32 31 30)
  const rawBytes = Uint8Array.of(
    0x5c,
    0x32,
    0x31,
    0x39,
    0x20,
    0x3d,
    0x20,
    0x81,
    0x8f,
    0x32,
    0x31,
    0x30,
  );
  const decoded = new TextDecoder('shift_jis').decode(rawBytes);
  const byteView = fesByteView(rawBytes);
  assert.equal(decoded, '\\219 = ￥210');

  const bank = makeNativeBank({ locals: { 210: 45, 219: 999 } });
  assert.equal(evaluateNativeExpression(rawBytes, bank), 210);
  assert.equal(bank.privateWords[219], 210);

  // Works for both CP932-decoded string (runtime FESInstance) and raw byte-view string (static-scan).
  for (const text of [decoded, byteView]) {
    const ctx = makeContext({ locals: { 210: 45, 219: 999 } });
    assert.equal(assign(text, ctx), 210);
    assert.equal(ctx.locals[219], 210, 'must write literal 210, not \\210 (45)');
  }

  // Ignored kind-0 non-ASCII token also resets unary +/- context like native fixUnaryPostfix.
  const unaryCtx = makeContext({ locals: { 219: 0 } });
  assert.equal(assign('\\219 = ￥-210', unaryCtx), -210);
  assert.equal(unaryCtx.locals[219], -210);

  // End-to-end FESPlayer execution with CP932 raw bytes matching cgview.fes.
  const fesBytes = encodeCP932('#START\n\\210 = 45\n\\219 = ￥210\n$1 = \\219\nexit 0\n');
  const player = new FESPlayer(memoryGame({ 'cgview.fes': fesBytes }), {});
  await player.start('cgview');
  await player.step();
  assert.equal(player.root.finished, 0);
  assert.equal(player.globals[1], 210);
});

test('Quirk 5: swapped #OBJECT numeric cells parse pre-comma component (800) while raw comma expressions return 0', async () => {
  // Real pattern: Utatemeguri saveload.fes L193:
  //   #OBJECT COLOR SIZE PRI DISP PL
  //   bg_black 0xff000000 5001 800,680 0 pl[2]
  const ctx = makeContext();
  const bank = makeNativeBank();

  // Direct expression evaluation of comma operator matches native id=139 -> 0.
  assert.equal(evaluate('800,680', ctx), 0);
  assert.equal(evaluate('(800,680)', ctx), 0);
  assert.equal(evaluateNativeExpression('800,680', bank), 0);

  // #OBJECT tuple reader (fesDefinitionTuple) slices at comma -> 800.
  assert.equal(
    fesDefinitionTuple('800,680', 0, (s) => evaluate(s, ctx)),
    800,
  );
  assert.equal(
    fesDefinitionTuple('1948,970^', 0, (s) => evaluate(s, ctx)),
    1948,
  );
  assert.equal(
    fesDefinitionTuple('1948,970^', 1, (s) => evaluate(s, ctx)),
    0,
  );

  // FESDefinitionModel (native definition applier) applies swapped PRI=800,680 -> pri=820 (base+20)
  // and VRAM=1948,970^ -> vram=(1948, 0), and handles empty tuple component `12,,7` without runtime.
  const collection = new FESObjectCollection({
    create: (identity) =>
      createFESTypedObject(identity, {
        initializeImage(object) {
          Object.assign(object, {
            x: 0,
            y: 0,
            z: 0,
            width: -1,
            height: -1,
            depth: -1,
            alpha: 255,
            pri: -1,
            renderID: -1,
            displayValue: 0,
            displayDelta: 0,
            disp: false,
            color: 0,
            sizeDirty: false,
            file: '',
            planeReference: null,
            parentPlaneID: 0,
          });
          if (object.nativeType !== 1 && object.nativeType !== 25)
            Object.assign(object, createFESImageSelector());
        },
        initializeSpecial: () => true,
      }),
  });
  const bgBlack = collection.create('CIMAGE', 'bg_black', 1)[0];
  const plane = collection.create('PLANE', 'pl', 3)[0];
  const model = new FESDefinitionModel(
    {
      objects: collection.objects,
      byKey: collection.byKey,
      value: (source) => evaluate(source, ctx),
    },
    { collection },
  );
  await model.row(['COLOR', 'SIZE', 'PRI', 'DISP', 'PL'], 'bg_black', [
    '0xff000000',
    '5001',
    '800,680',
    '0',
    'pl[2]',
  ]);
  assert.equal(bgBlack.color, 0xff000000);
  assert.deepEqual([bgBlack.width, bgBlack.height], [5001, 0]);
  assert.equal(bgBlack.pri, 820);
  assert.equal(bgBlack.renderID, 800);
  assert.equal(bgBlack.disp, false);
  assert.deepEqual(bgBlack.planeReference.nameBytes, encodeCP932('pl'));
  assert.equal(bgBlack.planeReference.index, 2);

  await model.row(['SIZE', 'VRAM', 'POS'], 'pl[0]', ['500,80', '1948,970^', '12,,7']);
  assert.deepEqual([plane.width, plane.height, plane.vramX, plane.vramY], [500, 80, 1948, 0]);
  assert.deepEqual([plane.x, plane.y, plane.z], [12, 0, 7]);

  // Standalone FESPlayer applies the same swapped #OBJECT PRI=800,680 -> o.pri === 800.
  const source = [
    '#DEFINE',
    'PLANE pl[3]',
    'CIMAGE bg_black',
    '#OBJECT COLOR SIZE PRI DISP PL',
    'bg_black 0xff000000 5001 800,680 0 pl[2]',
    '#START',
    'exit 0',
  ].join('\n');
  const player = new FESPlayer(memoryGame({ 'saveload.fes': ascii(source) }), {});
  await player.start('saveload');
  const standaloneBg = player.root.byKey.get('bg_black');
  assert.equal(standaloneBg.color, 0xff000000);
  assert.deepEqual([standaloneBg.width, standaloneBg.height], [5001, 0]);
  assert.equal(standaloneBg.pri, 800);
  assert.equal(standaloneBg.disp, false);
  assert.equal(standaloneBg.plane, 'pl[2]');
});

for (const profile of profiles) {
  test(`end-to-end native runtime world executes all 5 commercial FES quirks without error: ${profile}`, async () => {
    const fesSource = encodeCP932(
      [
        '#MACRO',
        'g_SYSVOICE_TYPE 820',
        'SYSVOICETYPE_CHAR_MODE 7',
        'R_NOW_VOICE 8',
        'R_ENEMY_SET_TBL 200',
        '#DEFINE',
        'PLANE pl[3]',
        'CIMAGE bg_black',
        'BUTTON ctrl_c[6]',
        '#OBJECT SIZE VRAM PRI DISP POS',
        'pl[0] 500,80 1948,970^ 61000 0 780,640',
        '#OBJECT COLOR SIZE PRI DISP PL',
        'bg_black 0xff000000 5001 800,680 0 pl[2]',
        '#START',
        'wait 1',
        'break',
        '#RUN',
        '$g_SYSVOICE_TYPE = 5',
        '\\5 = 12',
        '\\\\$g_SYSVOICE_TYPE = SYSVOICETYPE_CHAR_MODE',
        '\\\\call SYSVOICE',
        '\\R_NOW_VOICE = 20',
        '\\\\R_NOW_VOICE = -1',
        '\\R_NOW_VOICE = -1',
        '\\\\R_NOW_VOICE = -1',
        '\\(R_ENEMY_SET_TBL+131) = 42',
        '\\(R_ENEMY_SET_TBL+131) =',
        '\\210 = 45',
        '\\219 = ￥210',
        '$900 = 1',
        'break',
        '#ctrl_c.FOCUS',
        '\\45 = 111',
        '\\(40+@) = 2 \\491 = 100+@',
        'break',
        '#SYSVOICE',
        '$999 = 1',
        'break',
      ].join('\n'),
    );
    const world = await defaultFESWorld(profile, {
      'case.kcs': kcsProgram([[59]]),
      'screen.fes': fesSource,
    });
    try {
      world.runtime.variableBank(world.objects.objects.get(world.main.id)).initialize(1024);
      const { id, instance } = await loadDefaultFES(world);
      await world.sendEngine(id, world.main.id, 340, 0, 1);
      const pl0 = instance.collection.lookup(ascii('pl'), 0);
      const bgBlack = instance.collection.lookup(ascii('bg_black'), 0);
      assert.deepEqual([pl0.vramX, pl0.vramY], [1948, 0]);
      assert.equal(bgBlack.renderID, 800);
      assert.equal(bgBlack.pri, 820);
      assert.deepEqual([bgBlack.width, bgBlack.height], [5001, 0]);

      await world.sendEngine(id, world.main.id, 337, 0, 0, {
        payload: fesNotificationMemory(ascii('RUN'), null, 0),
      });
      assert.equal(instance.global(820), 5);
      assert.equal(instance.local(12), 7);
      assert.equal(instance.local(20), -1);
      assert.equal(instance.local(331), 42);
      assert.equal(instance.local(219), 210);
      assert.equal(instance.global(999), 0);
      assert.equal(instance.global(900), 1);

      await world.sendEngine(id, world.main.id, 337, 64, 0, {
        payload: fesNotificationMemory(ascii('FOCUS'), ascii('ctrl_c'), 5),
      });
      assert.equal(instance.local(45), 111);
      assert.equal(instance.local(491), 105);
    } finally {
      await world.close();
    }
  });
}

test('FES numeric operands match native shunting-yard for bare/nested variable prefixes (wait \\) while preserving fail-closed guards', async () => {
  const ctx = makeContext({ globals: { 1: 10, 12: 0 }, locals: { 1: 2, 2: 20, 10: 200 } });
  const bank = makeNativeBank({ globals: { 1: 10, 12: 0 }, locals: { 1: 2, 2: 20, 10: 200 } });

  // Bare variable prefixes (e.g. scenejump.fes `#NO`: `wait \`) evaluate to 0 like native kcInterpriter.
  for (const [source, expected] of [
    ['\\', 0],
    ['$', 0],
    ['#', 0],
    ['$$', 0],
    ['(\\)', 0],
    ['($)', 0],
    ['\\()', 0],
    ['\\\\1', 20],
    ['\\$1', 200],
    ['$$1', 2],
  ]) {
    assert.equal(evaluateOperand(ascii(source), ctx), expected, `evaluateOperand(${source})`);
    assert.equal(evaluateNativeExpression(source, bank), expected, `native(${source})`);
  }

  // Fail-closed guards remain intact for malformed numeric operands.
  assert.throws(() => evaluateOperand(ascii('(++$12)+'), ctx), /Incomplete expression/);
  assert.equal(ctx.globals[12], 0, 'malformed trailing binary operand must not mutate state');
  assert.throws(() => evaluateOperand(ascii('1 2'), ctx), /Unexpected/);
  assert.throws(() => evaluateOperand(ascii('$missing'), ctx), /Invalid variable index/);

  // End-to-end native runtime world executes `wait \` (like scenejump.fes #NO) as a 1-frame wait then exits cleanly.
  const world = await defaultFESWorld(profiles[0], {
    'case.kcs': kcsProgram([[59]]),
    'screen.fes': encodeCP932(
      ['#START', '$10 = 1', 'wait \\', '$11 = 1', 'exit 0', 'next SLEEP', '#SLEEP', 'break'].join(
        '\n',
      ),
    ),
  });
  try {
    world.runtime.variableBank(world.objects.objects.get(world.main.id)).initialize(64);
    const { instance } = await loadDefaultFES(world);
    await world.objects.tick(1);
    assert.equal(instance.global(10), 1);
    assert.equal(instance.global(11), 0, 'wait \\ yields one frame before continuing');
    assert.equal(instance.commandDelayUntil, 2);
    await world.objects.tick(2);
    assert.equal(instance.global(11), 1, 'execution resumes after wait \\ and runs exit cleanly');
  } finally {
    await world.close();
  }
});
