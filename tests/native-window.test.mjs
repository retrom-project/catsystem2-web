// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { KCSMachine, readKCS } from '../src/kcs.mjs';
import { NativeWorld } from '../web/transitional-entry.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { CatSystem2 } from '../web/transitional-entry.mjs';
import { EngineHost } from '../src/host.mjs';
import { BrowserNativeWindow } from '../src/native/window-browser.mjs';
import { NativeWorld as OrdinaryNativeWorld } from '../src/native/world.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { kcsProgram, memoryGame } from './helpers.mjs';
async function fixture(
  profile = 'sdk-4.01-engine-2.6.1.74',
  World = NativeWorld,
  initialize = true,
) {
  const game = memoryGame({ 'main.kcs': kcsProgram([[37, 1024], [43, 0x47, 4], [59]]) }),
    random = new ParticleRandom(),
    configuration = new NativeConfiguration({ profile }),
    trace = [],
    host = {
      nativeWindowAction: async (action) => {
        trace.push(action.type);
        return false;
      },
      nativeWindowMessage: async (message) => {
        trace.push(['mode', message.lParam]);
        configuration.screen.fullscreen = message.lParam;
      },
    },
    world = new World({
      game,
      images: {},
      host,
      profile,
      configuration,
      random,
      motionLibrary: new MotionLibrary(game, { profile, random }),
      storage: { read: async () => null, write: async () => true },
    });
  if (initialize) await world.initialize('main.kcs');
  world.window.sendEvent = async (event, w = 0, l = 0, options) => {
    trace.push(options ? ['event', event, w, l, options] : ['event', event, w, l]);
  };
  return { world, trace, host };
}
for (const profile of [
  'grisaia-jp-engine-2.6.1.23',
  'rebellions-jp-engine-2.6.1.63',
  'bokutomo-engine-2.6.1.67',
  'sdk-4.01-engine-2.6.1.74',
  'nekopara-vol3-engine-2.6.1.76',
])
  test(`${profile} Script window requests post before toggling display, minimizing or asking to close`, async () => {
    const legacy = profile.startsWith('grisaia-'),
      ordinary = /\.(23|63|67)$/.test(profile),
      { world, trace } = await fixture(profile, ordinary ? OrdinaryNativeWorld : NativeWorld);
    try {
      const [task] = world.runtime.scheduler.tasks.values(),
        request = (id) =>
          world.runtime.native('main', id, [], task.machine, task, world.runtime.scheduler);
      for (const [id, message, expected] of [
        [0x34d, 0x469, [['mode', 1]]],
        [0x34d, 0x469, [['mode', 0]]],
        [0x34e, 0x46a, ['minimize']],
        [0x34f, 0x46b, legacy ? ['confirm-close'] : [['event', 158, 0, 1], 'confirm-close']],
      ]) {
        trace.length = 0;
        assert.deepEqual(request(id), { control: 2 });
        assert.deepEqual(world.windowMessages, [{ message, wParam: 0, lParam: 0 }]);
        assert.deepEqual(trace, []);
        await world.processWindowMessages();
        assert.deepEqual(trace, expected);
        assert.deepEqual(world.windowMessages, []);
      }
      assert.equal(world.quitRequested, undefined);
    } finally {
      await world.close({ flushFiles: false });
    }
  });
test('2.6.1.23 queued close uses its fixed text and starts Script shutdown after acceptance', async () => {
  const { world, trace, host } = await fixture('grisaia-jp-engine-2.6.1.23', OrdinaryNativeWorld);
  try {
    const task = world.main,
      title = world.configuration.fields.application.title,
      invoke = () =>
        world.runtime.native('main', 847, [], task.machine, task, world.runtime.scheduler);
    let accepted = false;
    host.nativeWindowAction = async (action) => {
      trace.push(action);
      return accepted;
    };
    const dialog = {
      type: 'confirm-close',
      caption: '終了',
      message: `${title} を終了してよろしいですか？`,
    };
    assert.deepEqual(invoke(), { control: 2 });
    await world.processWindowMessages();
    assert.deepEqual(trace, [dialog]);
    assert.equal(world.quitRequested, undefined);
    trace.length = 0;
    accepted = true;
    assert.deepEqual(invoke(), { control: 2 });
    await world.processWindowMessages();
    assert.deepEqual(trace, [
      dialog,
      { type: 'hide' },
      ['event', 162, 0, 0, { taskType: 12 }],
      { type: 'close' },
    ]);
    assert.equal(world.quitRequested, true);
  } finally {
    await world.close({ flushFiles: false });
  }
});
test('window messages drain posted menu commands and preserve native preparation/action order', async () => {
  const { world, trace } = await fixture();
  try {
    for (const [selector, expected] of [
      [0, [['event', 158, 0, 1], 'confirm-title']],
      [1, ['save-directory']],
      [13, [['event', 20, 0, 0]]],
      [20, [['event', 158, 0, 1], 'game-configuration']],
      [21, [['event', 158, 0, 1], 'system-configuration']],
      [22, [['event', 158, 0, 1], 'volume']],
      [30, [['event', 158, 0, 1], 'version']],
      [31, [['event', 158, 0, 1], 'system-information']],
      [32, [['event', 158, 0, 1], 'configuration-tool']],
      [12, ['minimize']],
    ]) {
      trace.length = 0;
      world.window.post(0x46c, 0, selector);
      await world.processWindowMessages();
      assert.deepEqual(trace, expected, `selector ${selector}`);
      assert.equal(world.windowMessages.length, 0);
    }
    trace.length = 0;
    world.window.post(0x46c, 0, 0xffffffff);
    await world.processWindowMessages();
    assert.deepEqual(trace, []);
    world.window.post(0x46c, 0, 10);
    await world.processWindowMessages();
    assert.deepEqual(trace, [['mode', 1]]);
    world.window.post(0x46c, 0, 10);
    await world.processWindowMessages();
    assert.deepEqual(trace, [['mode', 1]]);
    world.window.post(0x46c, 0, 11);
    await world.processWindowMessages();
    assert.deepEqual(trace, [
      ['mode', 1],
      ['mode', 0],
    ]);
  } finally {
    await world.close({ flushFiles: false });
  }
});
test('language menu commands select native indexes, and only private main-language messages preload the option table', async () => {
  const { world } = await fixture('nekopara-vol3-engine-2.6.1.76');
  const { language } = world.configuration,
    calls = [],
    send = async (id, word) => {
      world.window.post(id, word);
      await world.processWindowMessages();
    };
  try {
    language.entries = [{ prefix: 'en' }, { prefix: 'jp' }];
    language.optionTable = 'options_%LANG%_%LANG_M%.txt';
    world.globalStrings.reload = async (...args) => calls.push(args);
    await send(0x111, 0x10000 | 40076);
    assert.equal(language.main, 1);
    assert.deepEqual(calls.splice(0), [[1, 'options_en_jp.txt']]);
    await send(0x111, 40076);
    await send(0x111, 40078);
    assert.equal(language.main, 1);
    assert.deepEqual(calls.splice(0), []);
    await send(0x111, 40086);
    assert.equal(language.sub, 1);
    await send(0x111, 40087);
    assert.equal(language.sub, 0xffffffff);
    assert.deepEqual(calls.splice(0), []);
    await send(0x111, 40066);
    assert.equal(language.ui, 1);
    assert.deepEqual(calls.splice(0), [
      [0, 'language_jp.txt'],
      [1, 'options_jp_jp.txt'],
    ]);
    await send(0x46f, 0);
    assert.deepEqual(calls, [
      [1, 'options_jp_jp.txt'],
      [1, 'options_jp_jp.txt'],
    ]);
  } finally {
    await world.close({ flushFiles: false });
  }
});
test('close confirmation cancellation retains the World; acceptance disables Scripts before the settled teardown request', async () => {
  const { world, trace, host } = await fixture();
  try {
    world.window.post(0x46c, 0, 2);
    await world.processWindowMessages();
    assert.deepEqual(trace, [['event', 158, 0, 1], 'confirm-close']);
    assert.equal(world.quitRequested, undefined);
    trace.length = 0;
    host.nativeWindowAction = async (action) => {
      trace.push(action.type);
      return true;
    };
    world.window.post(0x10);
    await world.processWindowMessages();
    assert.deepEqual(trace, [
      'confirm-close',
      'hide',
      ['event', 162, 0, 0, { taskType: 12 }],
      'close',
    ]);
    assert.equal(world.quitRequested, true);
    assert.throws(() => world.snapshot(), /closing/);
  } finally {
    await world.close({ flushFiles: false });
  }
});
test('Engine disposal cancels an open platform dialog and waits for its running World frame', async () => {
  const { world, host } = await fixture();
  let resolve;
  host.nativeWindowAction = () =>
    new Promise((done) => {
      resolve = done;
    });
  world.window.post(0x10);
  const frame = world.tick();
  while (!resolve) await new Promise((done) => setImmediate(done));
  const engine = {
    world,
    host: { nativeDispose: () => resolve(false) },
    renderer: { dispose() {} },
    audio: { dispose() {} },
    disposed: false,
  };
  await CatSystem2.prototype.dispose.call(engine);
  await frame;
  assert.equal(world.closed, true);
  assert.equal(world.running, false);
  assert.equal(world.frameSettled, null);
  assert.equal(world.objects.objects.size, 0);
});

test('host exit settles its open modal and a second window queued behind a settings write', async () => {
  const { world, host } = await fixture('sdk-4.01-engine-2.6.1.74', OrdinaryNativeWorld);
  const engine = {
    world,
    renderer: { dispose() {} },
    audio: { dispose() {} },
    disposed: false,
  };
  engine.host = new EngineHost(engine);
  engine.host.windowService = new BrowserNativeWindow(engine);
  const opened = Promise.withResolvers(),
    writing = Promise.withResolvers(),
    persisted = Promise.withResolvers();
  host.nativeWindowAction = (action, owner) => {
    if (action.type !== 'confirm-close') return engine.host.nativeWindowAction(action, owner);
    return new Promise((resolve) => {
      engine.host.windowService.cancel = () => resolve(false);
      opened.resolve();
    });
  };
  world.flushConfiguration = () => {
    writing.resolve();
    return persisted.promise;
  };
  let closedClipboard = false;
  engine.host.clipboardService = { close: () => (closedClipboard = true) };
  world.window.post(0x10);
  world.window.post(0x111, 40057);
  const frame = world.tick();
  try {
    await opened.promise;
    CatSystem2.prototype.cancelHostModal.call(engine);
    await writing.promise;
    persisted.resolve();
    await frame;
    assert.equal(world.frameSettled, null);
    assert.equal(world.quitRequested, undefined);
    assert.equal(engine.disposed, false);
    assert.equal(closedClipboard, false);
  } finally {
    await CatSystem2.prototype.dispose.call(engine);
  }
  assert.equal(closedClipboard, true);
  assert.equal(world.closed, true);
});

test('host exit before its first window preserves native message box cancellation results', async () => {
  const host = new EngineHost({});
  assert.equal(host.windowService, undefined);
  host.cancelHostModal();
  assert.equal(await host.nativeWindowAction({ type: 'script-message-box', buttons: 4 }, {}), 7);
});

const requestGolden = JSON.parse(
  await readFile(new URL('./fixtures/native-window-request-legacy-golden.json', import.meta.url)),
);
for (const version of requestGolden.versions) {
  const profile = {
    23: 'grisaia-jp-engine-2.6.1.23',
    63: 'rebellions-jp-engine-2.6.1.63',
    67: 'bokutomo-engine-2.6.1.67',
  }[version.version];
  test(`${profile} complete Script window GCALL requests match owning captures before queue delivery`, async () => {
    const { world, trace } = await fixture(profile, OrdinaryNativeWorld);
    try {
      for (const row of version.normal) {
        const task = world.main;
        task.status = 'ready';
        task.io = null;
        const m = (task.machine = new KCSMachine(
          await readKCS(kcsProgram([[43, row.rawId, row.args.length * 4], [59]])),
          { native: (id, args, vm) => world.runtime.scheduler.native(task, id, args, vm) },
        ));
        m.floor = m.fp = 3584;
        m.sp = 3588 + 4 * row.args.length;
        m.store(3584, 0x93deff25);
        row.args.forEach((n, i) => m.store(3588 + 4 * i, n));
        trace.length = 0;
        world.windowMessages.length = 0;
        assert.equal((await world.runtime.scheduler.execute(task)).status, 'halted');
        assert.equal(m.sp, 3588);
        assert.equal(m.load(3584), 0x93deff25);
        const { owner, ...packet } = row.post;
        assert.ok(owner);
        assert.deepEqual(world.windowMessages, [packet]);
        assert.deepEqual(trace, []);
      }
    } finally {
      await world.close({ flushFiles: false });
    }
  });
}
test('2.6.1.63 owning application callback projections post the same menu command without immediate action', async () => {
  const { world, trace } = await fixture('rebellions-jp-engine-2.6.1.63', OrdinaryNativeWorld);
  try {
    for (const row of requestGolden.callback63) {
      world.windowMessages.length = 0;
      trace.length = 0;
      assert.equal(
        await world.window.message({
          message: row.message,
          wParam: row.input[0],
          lParam: row.input[1],
        }),
        true,
      );
      const { owner, ...packet } = row.post;
      assert.ok(owner);
      assert.deepEqual(world.windowMessages, [packet]);
      assert.deepEqual(trace, []);
    }
  } finally {
    await world.close({ flushFiles: false });
  }
});
test('2.6.1.63 queued window request survives cold restore and accepted close retains preparation order', async () => {
  const first = await fixture('rebellions-jp-engine-2.6.1.63', OrdinaryNativeWorld),
    fresh = await fixture('rebellions-jp-engine-2.6.1.63', OrdinaryNativeWorld, false);
  try {
    const t = first.world.main;
    assert.deepEqual(first.world.runtime.native('main', 846, [], t.machine, t), { control: 2 });
    const dto = structuredClone(first.world.snapshot());
    await fresh.world.restore(structuredClone(dto));
    assert.deepEqual(fresh.world.snapshot(), dto);
    assert.deepEqual(fresh.trace, []);
    await fresh.world.processWindowMessages();
    assert.deepEqual(fresh.trace, ['minimize']);
    assert.deepEqual(fresh.world.windowMessages, []);
    const task = fresh.world.main;
    let accept = false;
    fresh.host.nativeWindowAction = async ({ type }) => {
      fresh.trace.push(type);
      return type === 'confirm-close' ? accept : undefined;
    };
    fresh.trace.length = 0;
    const request = () => fresh.world.runtime.native('main', 847, [], task.machine, task);
    request();
    await fresh.world.processWindowMessages();
    assert.deepEqual(fresh.trace, [['event', 158, 0, 1], 'confirm-close']);
    assert.equal(fresh.world.quitRequested, undefined);
    fresh.trace.length = 0;
    accept = true;
    request();
    await fresh.world.processWindowMessages();
    assert.deepEqual(fresh.trace, [
      ['event', 158, 0, 1],
      'confirm-close',
      'hide',
      ['event', 162, 0, 0, { taskType: 12 }],
      'close',
    ]);
    assert.equal(fresh.world.quitRequested, true);
  } finally {
    await first.world.close({ flushFiles: false });
    await fresh.world.close({ flushFiles: false });
  }
});

test('BrowserNativeWindow mounts in canvas ownerDocument without showModal, focuses inputText, and supports Escape', async () => {
  const { nativeWindowDOM } = await import('./fixtures/native-window-dom.mjs');
  const dom = nativeWindowDOM();
  try {
    let showModalCalled = false,
      focused = null;
    const stage = dom.document.createElement('div'),
      canvas = dom.document.createElement('canvas');
    stage.ownerDocument = dom.document;
    canvas.ownerDocument = dom.document;
    canvas.parentElement = stage;
    dom.document.body.append(stage);
    stage.append(canvas);
    const originalCreate = dom.document.createElement;
    dom.document.createElement = (tag) => {
      const node = originalCreate(tag);
      node.ownerDocument = dom.document;
      node.showModal = () => {
        showModalCalled = true;
        node.open = true;
      };
      node.focus = () => {
        focused = node;
      };
      return node;
    };
    const service = new BrowserNativeWindow({ canvas });
    const pending = service.inputText({
      caption: '输入姓氏',
      defaultText: '须贺川',
      maxLength: 12,
      allowCancel: true,
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(showModalCalled, false, 'must not call showModal and inert parent host chrome');
    assert.equal(service.dialog.open, true);
    assert.equal(stage.children.length, 2, 'overlay mounts inside canvas parent stage');
    assert.equal(focused?.tagName, 'input', 'inputText focuses the text field');
    assert.equal(focused?.value, '须贺川');
    const overlay = stage.children[1],
      backdropEvent = new Event('pointerdown', { cancelable: true });
    let backdropStopped = false;
    backdropEvent.stopPropagation = () => {
      backdropStopped = true;
    };
    overlay.dispatchEvent(backdropEvent);
    assert.equal(backdropEvent.defaultPrevented, true, 'backdrop pointerdown keeps input focus');
    assert.equal(backdropStopped, true, 'backdrop pointerdown stops propagation to canvas');
    focused.value = '测试';
    focused.onkeydown({ key: 'Enter', isComposing: false, preventDefault() {} });
    assert.equal(await pending, '测试');
    assert.equal(stage.children.length, 1, 'overlay is removed on close');

    // EngineHost.inputText routes through nativeWindowAction when canvas has an ownerDocument,
    // avoiding browser window.prompt().
    const originalPrompt = globalThis.prompt;
    let promptCalled = false;
    globalThis.prompt = () => {
      promptCalled = true;
      return 'browser-prompt';
    };
    try {
      const host = new EngineHost({ canvas, world: null });
      const hostPending = host.inputText('初始名', { caption: '输入名字', maxLength: 16 });
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(promptCalled, false, 'EngineHost.inputText must not call globalThis.prompt');
      assert.equal(focused?.value, '初始名');
      focused.value = '新名字';
      focused.onkeydown({ key: 'Enter', isComposing: false, preventDefault() {} });
      assert.equal(await hostPending, '新名字');
    } finally {
      globalThis.prompt = originalPrompt;
    }
  } finally {
    dom.dispose();
  }
});
