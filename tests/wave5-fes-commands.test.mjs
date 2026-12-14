// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultFESWorld, loadDefaultFES } from './fixtures/default-fes-world.mjs';
import { nativeWindowDOM } from './fixtures/native-window-dom.mjs';
import { BrowserNativeWindow } from '../src/native/window-browser.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';

const ascii = (text) => new TextEncoder().encode(text),
  utf8Decoder = new TextDecoder('utf-8');

function initVariableBank(world, capacity = 1024) {
  const bank = world.runtime.variableBank(world.objects.objects.get(world.main.id));
  bank.initialize(capacity);
  return bank;
}

function stringBank(world) {
  return world.runtime.stringBank(world.objects.objects.get(world.main.id), false);
}

async function runFrame(task) {
  await task.tick();
  await task.player.flush();
}

test('psversion writes D3D9 PixelShaderVersion low word (0x0300) and matches flow.fes checks across engines', async () => {
  for (const profile of [
    'harukaze-engine-2.6.1.68',
    'sdk-4.01-engine-2.6.1.74',
    'island-engine-2.6.1.80',
  ]) {
    const world = await defaultFESWorld(profile, {
      'screen.fes': ascii(
        [
          '#START',
          'next IDLE',
          '#IDLE',
          '#CHECK_PS',
          '$527 = 99',
          '$528 = 99',
          'psversion 850',
          'if ($850>=0x0200)',
          '$528 = 0',
          'else',
          '$527 = 1',
          '$528 = 2',
          'endif',
          'psversion 840+11',
          'psversion',
          'psversion -1',
          'break',
        ].join('\n'),
      ),
    });
    try {
      const vars = initVariableBank(world, 1024),
        h = await loadDefaultFES(world);

      assert.deepEqual(h.instance.execute(ascii('psversion 10'), [], 0), {});
      assert.equal(vars.get(10), 0x0300);
      assert.equal(h.instance.runtime.pendingRecords.length, 0);

      await h.instance.notify('CHECK_PS');
      assert.equal(vars.get(850), 0x0300);
      assert.equal(vars.get(851), 0x0300);
      assert.equal(vars.get(527), 99);
      assert.equal(vars.get(528), 0);

      // Host override masked to uint16 (matches movzx word [d3dCaps + PixelShaderVersion]).
      world.host.nativePixelShaderVersion = 0xffff0104;
      await h.instance.notify('CHECK_PS');
      assert.equal(vars.get(850), 0x0104);
      assert.equal(vars.get(527), 1);
      assert.equal(vars.get(528), 2);

      // 512-byte native temporary bound.
      assert.throws(
        () => h.instance.execute(ascii('psversion ' + '1'.repeat(512)), [], 0),
        /512-byte temporary/,
      );
    } finally {
      await world.close({ flushFiles: false });
    }
  }
});

test('psversion is absent on 2.6.1.67 and falls through to native working-row miss', async () => {
  const world = await defaultFESWorld('bokutomo-engine-2.6.1.67', {
    'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n'),
  });
  try {
    const vars = initVariableBank(world, 1024),
      h = await loadDefaultFES(world);
    vars.set(850, 77);
    assert.deepEqual(h.instance.execute(ascii('psversion 850'), [], 0), {});
    assert.equal(vars.get(850), 77);
  } finally {
    await world.close({ flushFiles: false });
  }
});

test('opensiteenc rejoins query args with //, converts narrow CP932 to UTF-8 percent-encoding, and opens safely', async (t) => {
  const previous = globalThis.window,
    navigations = [],
    target = {
      opener: {},
      location: {
        replace(url) {
          assert.equal(target.opener, null);
          navigations.push(url);
        },
      },
      close() {},
    };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  globalThis.window = {
    open(url, name) {
      assert.equal(url, 'about:blank');
      assert.equal(name, '_blank');
      return target;
    },
  };

  // Real ISLAND / Hatsumira CP932 meswnd.fes tweet intent line (tested on ISLAND 2.6.1.80
  // with Big5 narrow fallback to verify script-detected CP932 encoding is honored!).
  const tweetLine =
    'opensiteenc https twitter.com/intent/tweet? original_referer=http: frontwing.jp/&text=はつみら体験版プレイ中！&url=http: hatsumira.com/&hashtags=はつみら体験版';
  const expectedURL =
    'https://twitter.com/intent/tweet?original_referer=http%3A%2F%2Ffrontwing.jp%2F' +
    '&text=%E3%81%AF%E3%81%A4%E3%81%BF%E3%82%89%E4%BD%93%E9%A8%93%E7%89%88%E3%83%97%E3%83%AC%E3%82%A4%E4%B8%AD%EF%BC%81' +
    '&url=http%3A%2F%2Fhatsumira.com%2F' +
    '&hashtags=%E3%81%AF%E3%81%A4%E3%81%BF%E3%82%89%E4%BD%93%E9%A8%93%E7%89%88';

  const fesBytes = encodeCP932(['#START', tweetLine, 'next IDLE', '#IDLE'].join('\n'));
  const world = await defaultFESWorld('island-engine-2.6.1.80', { 'screen.fes': fesBytes });
  world.narrowEncoding = 'big5';
  const browser = new BrowserNativeWindow({});
  world.host.nativeWindowAction = (action) => browser.perform(action, world);
  try {
    const h = await loadDefaultFES(world);
    await runFrame(h.task);
    assert.deepEqual(navigations, [expectedURL]);
    assert.equal(h.instance.label, 'IDLE');

    // Verify 0-arg, 1-arg, 2-arg, unreserved vs reserved characters, and control-byte %X formatting.
    const actions = [];
    world.host.nativeWindowAction = (action) => {
      actions.push(action);
      return 33;
    };

    assert.deepEqual(h.instance.execute(ascii('opensiteenc'), [], 0), {});
    assert.equal(h.instance.runtime.pendingRecords.length, 0);

    assert.deepEqual(
      h.instance.execute(ascii('opensiteenc (:https://example.invalid/one)'), [], 0),
      {
        action: 'flush',
      },
    );
    await h.instance.flushNativeRecords();
    assert.equal(utf8Decoder.decode(actions.at(-1).bytes), 'https://example.invalid/one');

    assert.deepEqual(h.instance.execute(ascii('opensiteenc https example.invalid/two'), [], 0), {
      action: 'flush',
    });
    await h.instance.flushNativeRecords();
    assert.equal(utf8Decoder.decode(actions.at(-1).bytes), 'https://example.invalid/two');

    // Unreserved [0-9a-zA-Z-.=&_~] stay verbatim; reserved (+ : / ? # % space \t) get %X uppercase hex.
    assert.deepEqual(
      h.instance.execute(
        ascii('opensiteenc https example.invalid/? aZ09-.=&_~+:#% (:x\ty)'),
        [],
        0,
      ),
      { action: 'flush' },
    );
    await h.instance.flushNativeRecords();
    assert.equal(
      utf8Decoder.decode(actions.at(-1).bytes),
      'https://example.invalid/?aZ09-.=&_~%2B%3A%23%25%2F%2Fx%9y',
    );

    // String-bank expansion ($strN) works for scheme, host/path, and encoded query tokens.
    const strings = stringBank(world);
    strings.setBytes(1, ascii('https'));
    strings.setBytes(2, ascii('example.invalid/search?'));
    strings.setBytes(3, encodeCP932('q=猫'));
    assert.deepEqual(h.instance.execute(ascii('opensiteenc $str1 $str2 $str3'), [], 0), {
      action: 'flush',
    });
    await h.instance.flushNativeRecords();
    assert.equal(
      utf8Decoder.decode(actions.at(-1).bytes),
      'https://example.invalid/search?q=%E7%8C%AB',
    );

    // Empty second operand with no query falls back to first operand directly (no ://).
    strings.setBytes(4, new Uint8Array());
    assert.deepEqual(
      h.instance.execute(ascii('opensiteenc (:https://plain.invalid) $str4'), [], 0),
      {
        action: 'flush',
      },
    );
    await h.instance.flushNativeRecords();
    assert.equal(utf8Decoder.decode(actions.at(-1).bytes), 'https://plain.invalid');

    // Query exceeding native 4000-byte pre-conversion ceiling clears encoded query -> falls back to %s://%s.
    const longParts = Array.from({ length: 5 }, () => 'a'.repeat(850)).join(' ');
    assert.deepEqual(
      h.instance.execute(ascii(`opensiteenc https example.invalid/base ${longParts}`), [], 0),
      { action: 'flush' },
    );
    await h.instance.flushNativeRecords();
    assert.equal(utf8Decoder.decode(actions.at(-1).bytes), 'https://example.invalid/base');

    // Buffer bounds: 1024-byte per-operand temporary and 2048-byte final destination.
    assert.throws(
      () => h.instance.execute(ascii('opensiteenc ' + 'a'.repeat(1024)), [], 0),
      /1024-byte temporary/,
    );
    assert.throws(
      () =>
        h.instance.execute(
          ascii(`opensiteenc https ${'a'.repeat(900)} ${'b'.repeat(900)} ${'c'.repeat(900)}`),
          [],
          0,
        ),
      /2048-byte destination/,
    );
  } finally {
    browser.cancelForExit();
    await world.close({ flushFiles: false });
  }
});

test('opensiteenc enforces safe browser policy and reports shell errors via localized modal', async (t) => {
  const dom = nativeWindowDOM(),
    previous = globalThis.window,
    world = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', {
      'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n'),
    }),
    browser = new BrowserNativeWindow({});
  t.after(() => {
    dom.dispose();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  globalThis.window = { open: () => null };
  world.host.nativeWindowAction = (action) => browser.perform(action, world);
  try {
    const h = await loadDefaultFES(world);
    // Disallowed protocol rejected with shell error 31 -> localized modal.
    assert.deepEqual(h.instance.execute(ascii('opensiteenc file /C:/tool.exe'), [], 0), {
      action: 'flush',
    });
    const pending = h.instance.flushNativeRecords();
    for (let i = 0; i < 20 && !browser.dialog?.open; i++) await Promise.resolve();
    assert(browser.dialog?.open);
    assert.equal(browser.dialogOwner, h.id);
    browser.dialog.children.at(-1).firstChild.onclick();
    await pending;
    assert.equal(browser.dialog, null);
  } finally {
    browser.cancelForExit();
    await world.close({ flushFiles: false });
  }
});

test('opensiteenc is absent on harukaze 2.6.1.68 and bokutomo 2.6.1.67', async () => {
  for (const profile of ['harukaze-engine-2.6.1.68', 'bokutomo-engine-2.6.1.67']) {
    const world = await defaultFESWorld(profile, {
      'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n'),
    });
    let openCalls = 0;
    world.host.nativeWindowAction = () => {
      openCalls++;
      return 33;
    };
    try {
      const h = await loadDefaultFES(world);
      assert.deepEqual(h.instance.execute(ascii('opensiteenc https example.invalid'), [], 0), {});
      assert.equal(h.instance.runtime.pendingRecords.length, 0);
      assert.equal(openCalls, 0);
    } finally {
      await world.close({ flushFiles: false });
    }
  }
});

test('fw_* commands execute Grisaia #CHECK_DISC and activate.fes flows cleanly across 2.6.1.23/37/58/74', async () => {
  for (const profile of [
    'grisaia-jp-engine-2.6.1.23',
    'grisaia2-jp-engine-2.6.1.37',
    'grisaia3-jp-engine-2.6.1.58',
    'sdk-4.01-engine-2.6.1.74',
  ]) {
    const fesText = [
      '#START',
      'call CHECK_DISC',
      'next DONE',
      '#CHECK_DISC',
      'fw_init',
      'fw_auth QN32C6344 3482ACZ32',
      'fw_auth NODHJRL PPOSHBZ45',
      'fw_hash Check01.dat 7274A0C25084CEBB292BB90B8879F1E5',
      'fw_hash Check02.dat 1C76DA82975B8CFF96928E1D1597605C',
      'fw_limitpos 7+0',
      'fw_limitpos 9+1',
      'fw_limitpos 49+4',
      'fw_activate',
      'fw_status 700',
      '$701 = $700',
      '$700 = 2',
      'fw_actcode 1000',
      'fw_uniquecode',
      'fw_status 751',
      'fw_destroy',
      'break',
      '#DONE',
    ].join('\n');

    const world = await defaultFESWorld(profile, { 'screen.fes': ascii(fesText) });
    try {
      const vars = initVariableBank(world, 1024),
        h = await loadDefaultFES(world),
        strings = stringBank(world);
      vars.set(700, 99);
      vars.set(751, 99);
      strings.setBytes(1000, ascii('OLD-CODE'));

      await runFrame(h.task);

      assert.equal(h.instance.label, 'DONE');
      assert.equal(vars.get(701), 0);
      assert.equal(vars.get(700), 2);
      assert.equal(vars.get(751), 0);
      assert.deepEqual([...strings.getBytes(1000)], []);
      assert.equal(h.instance.runtime.fwInitialized, false);
      assert.equal(h.instance.runtime.fwStatus, 0);
    } finally {
      await world.close({ flushFiles: false });
    }
  }
});

test('fw_* enforces native queue returns, missing-arg no-ops, uninitialized guards, bounds, and checkpoint round-trip', async () => {
  const world = await defaultFESWorld('grisaia-jp-engine-2.6.1.23', {
    'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n'),
  });
  try {
    const vars = initVariableBank(world, 1024),
      h = await loadDefaultFES(world),
      strings = stringBank(world);
    await runFrame(h.task);

    // Before fw_init: fw_activate, fw_uniquecode, and fw_actcode preserve existing state.
    h.instance.runtime.fwStatus = 7;
    strings.setBytes(12, ascii('KEEP'));
    assert.deepEqual(h.instance.execute(ascii('fw_activate'), [], 0).action, 'flush');
    await h.instance.flushNativeRecords();
    assert.equal(h.instance.runtime.fwStatus, 7);

    assert.deepEqual(h.instance.execute(ascii('fw_actcode 12'), [], 0).action, 'flush');
    await h.instance.flushNativeRecords();
    assert.equal(utf8Decoder.decode(strings.getBytes(12)), 'KEEP');

    // fw_status is synchronous (no FIFO record) and reads fwStatus cleanly.
    assert.deepEqual(h.instance.execute(ascii('fw_status 20'), [], 0), {});
    assert.equal(h.instance.runtime.pendingRecords.length, 0);
    assert.equal(vars.get(20), 7);
    assert.deepEqual(h.instance.execute(ascii('fw_status -1'), [], 0), {});

    // Missing required args return synchronously without queueing.
    for (const line of [
      'fw_auth',
      'fw_auth ONLY_ONE',
      'fw_hash',
      'fw_hash ONLY_ONE',
      'fw_limitpos',
      'fw_status',
      'fw_actcode',
    ]) {
      assert.deepEqual(h.instance.execute(ascii(line), [], 0), {});
      assert.equal(h.instance.runtime.pendingRecords.length, 0);
    }

    // fw_limitpos evaluates expressions (including side effects).
    vars.set(30, 5);
    assert.equal(h.instance.execute(ascii('fw_limitpos ++$30'), [], 0).action, 'flush');
    assert.equal(vars.get(30), 6);
    await h.instance.flushNativeRecords();

    // Initialize session and verify snapshot/restore preserves fwInitialized and fwStatus.
    assert.equal(h.instance.execute(ascii('fw_init'), [], 0).action, 'flush');
    await h.instance.flushNativeRecords();
    assert.equal(h.instance.runtime.fwInitialized, true);

    const saved = structuredClone(world.snapshot()),
      restored = await defaultFESWorld(
        'grisaia-jp-engine-2.6.1.23',
        { 'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n') },
        { initialize: false },
      );
    try {
      await restored.restore(saved);
      const restoredRoot = restored.objects.objects.get(h.id).implementation.player.root;
      assert.equal(restoredRoot.runtime.fwInitialized, true);
      assert.equal(restoredRoot.runtime.fwStatus, 7);
      assert.deepEqual(restored.snapshot(), saved);

      // After fw_init, fw_activate resets fwStatus to 0 (no physical optical disc or activate.dat).
      assert.equal(restoredRoot.execute(ascii('fw_activate'), [], 0).action, 'flush');
      await restoredRoot.flushNativeRecords();
      assert.equal(restoredRoot.runtime.fwStatus, 0);
    } finally {
      await restored.close({ flushFiles: false });
    }

    // Native stack buffer bounds.
    assert.throws(
      () => h.instance.execute(ascii('fw_auth ' + 'a'.repeat(2048) + ' ok'), [], 0),
      /2048-byte temporary/,
    );
    assert.throws(
      () => h.instance.execute(ascii('fw_hash ok ' + 'b'.repeat(2048)), [], 0),
      /2048-byte temporary/,
    );
    assert.throws(
      () => h.instance.execute(ascii('fw_limitpos ' + '1'.repeat(1024)), [], 0),
      /1024-byte temporary/,
    );
    assert.throws(
      () => h.instance.execute(ascii('fw_status ' + '1'.repeat(1024)), [], 0),
      /1024-byte temporary/,
    );
    assert.throws(
      () => h.instance.execute(ascii('fw_actcode ' + '1'.repeat(1024)), [], 0),
      /1024-byte temporary/,
    );
  } finally {
    await world.close({ flushFiles: false });
  }
});

test('fw_* commands are absent on 2.5.3.19 and fall through to native working-row miss', async () => {
  const world = await defaultFESWorld('utatemeguri-engine-2.5.3.19', {
    'screen.fes': ascii('#START\nnext IDLE\n#IDLE\n'),
  });
  try {
    const vars = initVariableBank(world, 1024),
      h = await loadDefaultFES(world);
    vars.set(700, 55);
    assert.deepEqual(h.instance.execute(ascii('fw_status 700'), [], 0), {});
    assert.equal(vars.get(700), 55);
    assert.equal(h.instance.runtime.pendingRecords.length, 0);
  } finally {
    await world.close({ flushFiles: false });
  }
});
