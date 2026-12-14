// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { FESPlayer } from '../src/fes/player.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { decodeNarrowBytes, encodeNarrowBytes } from '../src/native/data-text.mjs';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { memoryGame } from './helpers.mjs';

const utf8 = (text) => new TextEncoder().encode(text);
const utf8Text = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const join = (...parts) => Uint8Array.from(parts.flatMap((part) => [...part]));

async function runFES(world, source, { onAction, ticks = 12 } = {}) {
  const actions = [];
  world.host.nativeWindowAction = async (action) => {
    actions.push(action);
    return onAction ? onAction(action, actions.length) : 1;
  };
  const h = await loadDefaultFES(world);
  for (let i = 0; i < ticks && h.instance.finished === null && h.instance.label !== 'DONE'; i++)
    await h.task.tick();
  const owner = world.objects.objects.get(world.main.id);
  return {
    ...h,
    actions,
    strings: world.runtime.stringBank(owner),
    vars: world.runtime.variableBank(owner),
  };
}

test('strvar preserves raw UTF-8, CP932, GBK, and Big5 bytes with printf formatting and edge cases', async (t) => {
  // 1. UTF-8 literals, %d/%04d/%u/%x/%X/%% formatting, 0-arg verbatim %, missing 2nd arg, get copy, $str expansion
  const utf8Script = utf8(
    [
      '#START',
      'strvar 10 和倉',
      'strvar 11 苗字を入力',
      'strvar 12 和仓',
      'strvar 13 您的生日确定是%d月%d日吗？ 1 15',
      'strvar 14 進捗100%',
      'strvar 15 %04d_%+d_%-4d_%X -7 5 9 255',
      'strvar 16 割合%%=%u 42',
      'strvar 17 消去予定',
      'strvar 17',
      'strvar get 18 12',
      'strvar 19 $str12',
      'next DONE',
      '#DONE',
      '',
    ].join('\n'),
  );
  const world90 = await defaultFESWorld('amakano2-engine-2.6.1.90', { 'screen.fes': utf8Script });
  t.after(() => world90.close());
  assert.equal(world90.configuration.fields.application.utfMode, 0);
  assert.equal(world90.narrowEncoding, 'cp932');

  const res90 = await runFES(world90, utf8Script);
  assert.deepEqual(res90.strings.getBytes(10), utf8('和倉'));
  assert.deepEqual(res90.strings.getBytes(11), utf8('苗字を入力'));
  assert.deepEqual(res90.strings.getBytes(12), utf8('和仓'));
  assert.equal(utf8Text(res90.strings.getBytes(13)), '您的生日确定是1月15日吗？');
  assert.equal(utf8Text(res90.strings.getBytes(14)), '進捗100%');
  assert.equal(utf8Text(res90.strings.getBytes(15)), '-007_+5_9   _FF');
  assert.equal(utf8Text(res90.strings.getBytes(16)), '割合%=42');
  assert.deepEqual(res90.strings.getBytes(17), new Uint8Array());
  assert.deepEqual(res90.strings.getBytes(18), utf8('和仓'));
  assert.deepEqual(res90.strings.getBytes(19), utf8('和仓'));

  // 2. CP932 halfwidth katakana & GBK bytes survive strvar raw without cross-encoding loss
  const cp932Halfwidth = encodeCP932('ﾃｽﾄ%02d完了');
  const gbkRaw = encodeNarrowBytes('简体第%d章', 'gbk');
  const mixedScript = join(
    utf8('#START\nstrvar 20 '),
    cp932Halfwidth,
    utf8(' 7\nstrvar 21 '),
    gbkRaw,
    utf8(' 3\nnext DONE\n#DONE\n'),
  );
  const worldGbk = await defaultFESWorld(
    'sdk-4.01-engine-2.6.1.74',
    { 'screen.fes': mixedScript },
    { narrowEncoding: 'gbk' },
  );
  t.after(() => worldGbk.close());
  const resGbk = await runFES(worldGbk, mixedScript);
  assert.deepEqual(resGbk.strings.getBytes(20), encodeCP932('ﾃｽﾄ07完了'));
  assert.deepEqual(resGbk.strings.getBytes(21), encodeNarrowBytes('简体第3章', 'gbk'));
});

test('input_text uses narrowEncoding on <= 2.6.1.74 and UTF-8 on 2.6.1.76+ even with utfMode=0', async (t) => {
  // 1. 2.6.1.74: CP932 and GBK narrowEncoding
  const cp932Script = join(
    utf8('#START\nstrvar 11 '),
    encodeCP932('苗字を入力'),
    utf8('\nstrvar 10 '),
    encodeCP932('和倉'),
    utf8('\ninput_text 0 11 10 9 0\nwait\nnext DONE\n#DONE\n'),
  );
  const world74 = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', { 'screen.fes': cp932Script });
  t.after(() => world74.close());
  const res74 = await runFES(world74, cp932Script, { onAction: () => '田中' });
  assert.equal(res74.actions.length, 1);
  assert.equal(res74.actions[0].type, 'fes-input-text');
  assert.equal(res74.actions[0].caption, '苗字を入力');
  assert.equal(res74.actions[0].defaultText, '和倉');
  assert.equal(res74.actions[0].maxLength, 9);
  assert.equal(res74.actions[0].allowCancel, false);
  assert.deepEqual(res74.strings.getBytes(10), encodeCP932('田中'));
  assert.equal(res74.vars.get(0) | 0, 1);

  // 2. 2.6.1.76, 2.6.1.80, 2.6.1.90, 2.6.1.92: UTF-8 input_text even with utfMode=0 and narrowEncoding='cp932'
  const utf8InputScript = utf8(
    [
      '#START',
      'strvar 11 输入姓氏',
      'strvar 10 和仓',
      'input_text 0 11 10 12 0',
      'wait',
      'input_text 1 11 10 12 1',
      'wait',
      'next DONE',
      '#DONE',
      '',
    ].join('\n'),
  );
  for (const profile of [
    'nekopara-vol3-engine-2.6.1.76',
    'island-engine-2.6.1.80',
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
  ]) {
    const world = await defaultFESWorld(profile, { 'screen.fes': utf8InputScript });
    t.after(() => world.close());
    assert.equal(world.configuration.fields.application.utfMode, 0, profile);
    assert.equal(world.narrowEncoding, 'cp932', profile);

    const res = await runFES(world, utf8InputScript, {
      onAction: (_action, call) => (call === 1 ? '王小明' : null),
    });
    assert.equal(res.actions.length, 2, profile);
    assert.equal(res.actions[0].caption, '输入姓氏', profile);
    assert.equal(res.actions[0].defaultText, '和仓', profile);
    assert.equal(res.actions[1].defaultText, '王小明', profile);
    assert.deepEqual(res.strings.getBytes(10), utf8('王小明'), profile);
    assert.equal(res.vars.get(0) | 0, 1, profile);
    assert.equal(res.vars.get(1) | 0, 0, profile);
  }

  // 3. 2.6.1.80 legacy CP932 fallback when non-UTF-8 bytes appear in input_text
  const cp932FallbackScript = join(
    utf8('#START\nstrvar 11 '),
    encodeCP932('メッセージを入力してください'),
    utf8('\nstrvar 10 '),
    encodeCP932('ここにタイトルが入力される'),
    utf8('\ninput_text 0 11 10 76 1\nwait\nnext DONE\n#DONE\n'),
  );
  const world80 = await defaultFESWorld('island-engine-2.6.1.80', {
    'screen.fes': cp932FallbackScript,
  });
  t.after(() => world80.close());
  const res80 = await runFES(world80, cp932FallbackScript, {
    onAction: (action) => action.defaultText,
  });
  assert.equal(res80.actions[0].caption, 'メッセージを入力してください');
  assert.equal(res80.actions[0].defaultText, 'ここにタイトルが入力される');
});

test('messagebox uses ANSI narrowEncoding on <= 2.6.1.80 and UTF-8 on 2.6.1.90+ even with utfMode=0', async (t) => {
  // 1. <= 2.6.1.80 (2.6.1.74, 2.6.1.76, 2.6.1.80): MessageBoxA uses narrowEncoding (CP932)
  const cp932MsgScript = join(
    utf8('#START\nstrvar 10 '),
    encodeCP932('和倉'),
    utf8('\nmessagebox 5 2 '),
    encodeCP932('確認\\_画面'),
    utf8(' $str10 '),
    encodeCP932('さんでよろしいですか？\\n確認'),
    utf8('\nnext DONE\n#DONE\n'),
  );
  for (const profile of [
    'sdk-4.01-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'island-engine-2.6.1.80',
  ]) {
    const world = await defaultFESWorld(profile, { 'screen.fes': cp932MsgScript });
    t.after(() => world.close());
    const res = await runFES(world, cp932MsgScript, { onAction: () => 6 });
    assert.equal(res.actions.length, 1, profile);
    assert.equal(res.actions[0].type, 'fes-message-box', profile);
    assert.equal(res.actions[0].buttons, 4, profile);
    assert.equal(res.actions[0].caption, '確認 画面', profile);
    assert.equal(res.actions[0].message, '和倉 さんでよろしいですか？\n確認', profile);
    assert.equal(res.vars.get(5) | 0, 1, profile);
  }

  // Confirm 2.6.1.76/2.6.1.80 messagebox does NOT decode UTF-8 as UTF-8 (matches native MessageBoxA)
  const utf8MsgOn80 = utf8('#START\nmessagebox 5 2 確認 テスト\nnext DONE\n#DONE\n');
  const world80 = await defaultFESWorld('island-engine-2.6.1.80', { 'screen.fes': utf8MsgOn80 });
  t.after(() => world80.close());
  const res80 = await runFES(world80, utf8MsgOn80, { onAction: () => 7 });
  assert.notEqual(res80.actions[0].caption, '確認');
  assert.equal(res80.actions[0].caption, decodeNarrowBytes(utf8('確認'), 'cp932'));
  assert.equal(res80.vars.get(5) | 0, 0);

  // 2. 2.6.1.90 & 2.6.1.92: messagebox uses UTF-8 (packet 0x1a -> MessageBoxW) even with utfMode=0
  const utf8MsgScript = utf8(
    [
      '#START',
      'strvar 10 和倉',
      'strvar 20 賢一',
      'messagebox 5 2 確認 $str10 $str20 さんでお間違いないですか？',
      'messagebox -1 1 确认\\_提示 第一行\\n第二行',
      'next DONE',
      '#DONE',
      '',
    ].join('\n'),
  );
  for (const profile of ['amakano2-engine-2.6.1.90', 'witchgarden-engine-2.6.1.92']) {
    const world = await defaultFESWorld(profile, { 'screen.fes': utf8MsgScript });
    t.after(() => world.close());
    assert.equal(world.configuration.fields.application.utfMode, 0, profile);
    assert.equal(world.narrowEncoding, 'cp932', profile);

    const res = await runFES(world, utf8MsgScript, { onAction: () => 6 });
    assert.equal(res.actions.length, 2, profile);
    assert.equal(res.actions[0].buttons, 4, profile);
    assert.equal(res.actions[0].caption, '確認', profile);
    assert.equal(res.actions[0].message, '和倉 賢一 さんでお間違いないですか？', profile);
    assert.equal(res.actions[1].buttons, 1, profile);
    assert.equal(res.actions[1].caption, '确认 提示', profile);
    assert.equal(res.actions[1].message, '第一行\n第二行', profile);
    assert.equal(res.vars.get(5) | 0, 1, profile);
  }
});

test('messagebox8 decodes UTF-8 on 2.6.1.90+, is absent on <= 2.6.1.80, and respects declared object shadowing', async (t) => {
  const script = utf8(
    [
      '#START',
      'strvar 10 和仓',
      'messagebox8 3 2 确认 欢迎\\_$str10\\n继续吗？',
      'messagebox8 4 0 通知 完成',
      'messagebox8 -1 1 跳过 不写变量',
      'next DONE',
      '#DONE',
      '',
    ].join('\n'),
  );

  // 1. Present & UTF-8 on 2.6.1.90 and 2.6.1.92
  for (const profile of ['amakano2-engine-2.6.1.90', 'witchgarden-engine-2.6.1.92']) {
    const world = await defaultFESWorld(profile, { 'screen.fes': script });
    t.after(() => world.close());
    const answers = [6, 7, 1];
    const res = await runFES(world, script, { onAction: () => answers.shift() });
    assert.equal(res.actions.length, 3, profile);
    assert.deepEqual(
      res.actions.map(({ buttons, caption, message }) => ({ buttons, caption, message })),
      [
        { buttons: 4, caption: '确认', message: '欢迎 和仓\n继续吗？' },
        { buttons: 0, caption: '通知', message: '完成' },
        { buttons: 1, caption: '跳过', message: '不写变量' },
      ],
      profile,
    );
    assert.equal(res.vars.get(3) | 0, 1, profile);
    assert.equal(res.vars.get(4) | 0, 0, profile);
  }

  // 2. Absent on <= 2.6.1.80 (follows native common-head miss semantics without invoking dialog)
  for (const profile of [
    'sdk-4.01-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'island-engine-2.6.1.80',
  ]) {
    const world = await defaultFESWorld(profile, { 'screen.fes': script });
    t.after(() => world.close());
    const res = await runFES(world, script);
    assert.equal(res.actions.length, 0, `${profile} must not dispatch absent messagebox8`);
    assert.equal(res.instance.label, 'DONE', profile);
  }

  // 3. Declared object named messagebox8 keeps object dispatch precedence on 2.6.1.90+
  const shadowedScript = utf8(
    '#DEFINE\nIMAGE messagebox8\n#OBJECT DISP PRI\nmessagebox8 0 10\n#START\nmessagebox8 disp 1\nnext DONE\n#DONE\n',
  );
  const worldShadow = await defaultFESWorld('amakano2-engine-2.6.1.90', {
    'screen.fes': shadowedScript,
  });
  t.after(() => worldShadow.close());
  const resShadow = await runFES(worldShadow, shadowedScript);
  assert.equal(resShadow.actions.length, 0);
  assert.equal(resShadow.instance.collection.lookup(utf8('messagebox8'), 0).disp, true);

  // 4. Standalone FESPlayer always decodes messagebox8 as UTF-8
  const standaloneCalls = [];
  const globals = {};
  const player = new FESPlayer(
    memoryGame({
      'screen.fes': utf8('#START\nmessagebox8 2 2 確認 漢字テスト\nnext DONE\n#DONE\n'),
    }),
    {},
    {
      messageBox(detail) {
        standaloneCalls.push(detail);
        return 6;
      },
    },
    globals,
    {},
  );
  await player.start('screen');
  await player.step();
  assert.deepEqual(standaloneCalls, [{ buttons: 4, caption: '確認', message: '漢字テスト' }]);
  assert.equal(globals[2], 1);
});

test('end-to-end Amakano 2 (2.6.1.90) and Amakano 2+ (2.6.1.92) name/birthday dialog flows preserve UTF-8 and raw strcmp', async (t) => {
  // Mirrors inputtxt0.fes + birthdayf.fes (utfMode=0, narrowEncoding='cp932')
  const flowScript = utf8(
    [
      '#START',
      'strvar 11 输入姓氏',
      'strvar 10 和仓',
      'input_text 0 11 10 12 0',
      'wait',
      'strvar 11 输入名字',
      'strvar 20 贤一',
      'input_text 1 11 20 12 0',
      'wait',
      'messagebox 2 2 确认 确认将姓名设置为“$str10 $str20”吗？',
      'wait',
      'strcmp 3 $str10 和仓',
      'strcmp 4 $str20 贤一',
      '\\1 = 6',
      '\\2 = 14',
      'strvar 410 您的生日确定是%d月%d日吗？ \\1+1 \\2+1',
      'messagebox 5 2 确认 $str410',
      'wait',
      'next DONE',
      '#DONE',
      '',
    ].join('\n'),
  );
  const world = await defaultFESWorld('witchgarden-engine-2.6.1.92', {
    'screen.fes': flowScript,
  });
  t.after(() => world.close());

  // User changes surname "和仓" -> "和仙" (both end in invalid CP932 trail bytes 0x93 vs 0x99,
  // testing raw-byte strcmp doesn't collide) and keeps first name "贤一".
  const res = await runFES(world, flowScript, {
    onAction(action, call) {
      if (call === 1) return '和仙';
      if (call === 2) return action.defaultText;
      return 6;
    },
    ticks: 16,
  });

  assert.equal(res.actions.length, 4);
  assert.equal(res.actions[0].caption, '输入姓氏');
  assert.equal(res.actions[0].defaultText, '和仓');
  assert.equal(res.actions[1].caption, '输入名字');
  assert.equal(res.actions[1].defaultText, '贤一');
  assert.equal(res.actions[2].caption, '确认');
  assert.equal(res.actions[2].message, '确认将姓名设置为“和仙 贤一”吗？');
  assert.equal(res.actions[3].caption, '确认');
  assert.equal(res.actions[3].message, '您的生日确定是7月15日吗？');
  assert.deepEqual(res.strings.getBytes(10), utf8('和仙'));
  assert.deepEqual(res.strings.getBytes(20), utf8('贤一'));
  assert.deepEqual(res.strings.getBytes(410), utf8('您的生日确定是7月15日吗？'));
  assert.notEqual(res.vars.get(3) | 0, 0, 'changed UTF-8 surname must compare non-zero in strcmp');
  assert.equal(res.vars.get(4) | 0, 0, 'unchanged UTF-8 first name must compare zero in strcmp');
  assert.equal(res.vars.get(5) | 0, 1);
  assert.equal(res.instance.label, 'DONE');
});
