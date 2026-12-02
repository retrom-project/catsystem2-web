// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { GameFiles } from '../src/files.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { CatSystem2 } from '../src/engine.mjs';
import { serializeCheckpoint, deserializeCheckpoint } from '../src/checkpoint.mjs';
/** @typedef {import('../types/checkpoint.d.ts').CatSystem2Checkpoint} CatSystem2Checkpoint */
/** @typedef {import('../types/engine.d.ts').CatSystem2Status} CatSystem2Status */
/** @typedef {import('../types/engine.d.ts').EngineError} EngineError */
/** @typedef {import('../types/engine.d.ts').FrameWaitLease} FrameWaitLease */
/** @typedef {import('../src/native/world.mjs').NativeWorld} NativeWorld */

/**
 * @typedef {{ settled: boolean; run(): Promise<void> }} QueuedAction
 * @typedef {{ startedAt: number; frame: number; completed: number; timer?: ReturnType<typeof setInterval> }} FrameRateSample
 * @typedef {{ engine: CatSystem2; lease: FrameWaitLease | null; owner: object }} FrameWaitToken
 */

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** @param {string} id */
const $button = (id) => /** @type {HTMLButtonElement} */ (document.getElementById(id));
/** @param {string} id */
const $input = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
/** @param {string} id */
const $select = (id) => /** @type {HTMLSelectElement} */ (document.getElementById(id));

const canvas = /** @type {HTMLCanvasElement} */ ($('screen')),
  frameRate = $('frame-rate'),
  /** @type {QueuedAction[]} */
  actions = [];
/** @type {CatSystem2 | undefined} */
let engine;
let running = false;
/** @type {NativeWorld | undefined} */
let clockWorld;
/** @type {number | undefined} */
let lastTime = 0;
let accumulator = 0;
let statusTime = 0;
/** @type {NativeWorld | undefined} */
let meterWorld;
/** @type {(() => void) | undefined} */
let restorePresent;
/** @type {number | undefined} */
let presentedFrame;
/** @type {FrameRateSample | undefined} */
let frameSample;
/** @type {number | null} */
let frameRequest = null;
let loopWork = Promise.resolve();
let loopOwner = {};

function resetFrameRate() {
  if (!frameSample) return;
  clearInterval(frameSample.timer);
  frameSample = undefined;
  frameRate.hidden = true;
}

/** @param {NativeWorld | undefined} world */
function monitorPresentation(world) {
  if (meterWorld === world) return;
  restorePresent?.();
  restorePresent = undefined;
  resetFrameRate();
  meterWorld = world;
  if (!world) return;
  const stage = world.stageRenderer,
    present = stage.presentNative,
    own = Object.hasOwn(stage, 'presentNative');
  /**
   * @this {typeof stage}
   * @param {{ stageTarget?: unknown }} request
   */
  const observed = function (request) {
    const status = present.call(this, request);
    if (request.stageTarget && status === 0) presentedFrame = world.frame;
    return status;
  };
  stage.presentNative = observed;
  restorePresent = () => {
    if (stage.presentNative !== observed) return;
    if (own) stage.presentNative = present;
    else Reflect.deleteProperty(stage, 'presentNative');
  };
}

function countPresentedFrame() {
  if (presentedFrame === undefined || document.hidden) {
    resetFrameRate();
    return;
  }
  if (!frameSample) {
    /** @type {FrameRateSample} */
    const sample = { startedAt: performance.now(), frame: presentedFrame, completed: 0 };
    sample.timer = setInterval(() => {
      const now = performance.now(),
        label = `${Math.round((sample.completed * 1000) / (now - sample.startedAt))} FPS`;
      if (frameRate.textContent !== label) frameRate.textContent = label;
      sample.completed = 0;
      sample.startedAt = now;
    }, 500);
    frameSample = sample;
    frameRate.textContent = '— FPS';
    frameRate.hidden = false;
  } else if (presentedFrame !== frameSample.frame) {
    frameSample.completed++;
    frameSample.frame = presentedFrame;
  }
}

/** @param {unknown} error */
const fail = (error) => {
  const err = /** @type {EngineError} */ (error);
  $('error').hidden = false;
  $('error').textContent = err.message;
  $('diagnostics').textContent = `${err.stack}\n${JSON.stringify(
    {
      ...engine?.status(),
      failure: { details: err.details, kcs: err.kcs, nativeFault: err.nativeFault },
    },
    null,
    2,
  )}`;
  console.error(error);
};
/**
 * @template T
 * @param {() => Promise<T> | T} action
 * @param {{ settled?: boolean }} [options]
 * @returns {Promise<T>}
 */
const enqueue = (action, { settled = false } = {}) =>
  new Promise((resolve, reject) =>
    actions.push({
      settled,
      async run() {
        try {
          resolve(await action());
        } catch (e) {
          fail(e);
          reject(e);
        }
      },
    }),
  );
/** @param {CatSystem2 | undefined} [current] */
function updateLanguageControls(current = engine) {
  if (current !== engine) return;
  const world = current?.world,
    language = world?.configuration.language,
    visible = Boolean(
      world &&
        nativeABI(world.profile).capabilities.windowLanguageAccelerators &&
        !world.closed &&
        !world.disposalRequested &&
        language?.entries.length,
    );
  $('language-controls').hidden = !visible;
  if (!visible || !world || !language) return;
  for (const [group, field] of /** @type {const} */ (['ui', 'main', 'sub']).entries()) {
    const select = $select(`language-${field}`),
      /** @type {{ value: number; name: string; command: number | null }[]} */
      choices = language.entries.slice(0, 10).map(
        /**
         * @param {{ lang?: string; prefix: string }} entry
         * @param {number} index
         */
        (entry, index) => ({
          value: index,
          name: entry.lang || entry.prefix,
          command: 40065 + group * 10 + index,
        }),
      );
    if (field === 'sub')
      choices.push({
        value: 0xffffffff,
        name: 'None',
        command: language.entries.length < 10 ? 40085 + language.entries.length : null,
      });
    select.replaceChildren(
      ...choices.map(({ value, name, command }) => {
        const option = document.createElement('option');
        option.value = String(value);
        option.textContent = name;
        if (command !== null) option.dataset.command = String(command);
        option.disabled = command === null || world.menu.get(command) === false;
        return option;
      }),
    );
    select.value = String(language[field] >>> 0);
  }
}
/** @param {CatSystem2Status} state */
function updateStatus(state) {
  const nativeReady = Boolean(
    engine?.world && state.mode === 'running' && engine.activeFES()?.root,
  );
  for (const id of ['next', 'quick-save']) $button(id).disabled = !state.story && !nativeReady;
  $button('export').disabled = state.mode !== 'running';
  $button('system-settings').disabled = state.mode !== 'running' || !engine?.world || !running;
  for (const id of ['quick-load', 'backlog', 'settings', 'import']) $button(id).disabled = !engine;
  const now = performance.now();
  if (now - statusTime < 400) return;
  statusTime = now;
  $('status').textContent = state.message
    ? `${state.message.scene} · ${state.message.index + 1} · ${state.waiting || 'playing'}${state.audio === 'suspended' ? ' · sound is paused' : ''}`
    : state.stack.join(' → ') || state.mode;
  $('diagnostics').textContent = JSON.stringify({ ...state, vm: engine?.vmEvidence }, null, 2);
}
/** @param {() => Promise<GameFiles>} getGame */
async function launch(getGame) {
  const previous = engine;
  running = false;
  stopObservingWorld();
  await loopWork;
  await previous?.dispose();
  $('error').hidden = true;
  $('language-controls').hidden = true;
  $button('start').disabled = true;
  $button('system-settings').disabled = true;
  $('status').textContent = 'Loading game resources…';
  const audioContext = new AudioContext();
  await audioContext.resume();
  try {
    const game = await getGame();
    engine = new CatSystem2({
      game,
      canvas,
      audioContext,
      video: /** @type {HTMLVideoElement} */ ($('movie')),
      frameSource: { now: () => performance.now() },
      onState: updateStatus,
      onClosed: () => {
        running = false;
        stopObservingWorld();
        $('welcome').hidden = false;
        $button('start').disabled = false;
        $button('system-settings').disabled = true;
        $('status').textContent = 'Game closed';
        updateLanguageControls();
      },
    });
    const current = engine;
    /** @param {number} command */
    const languageMenuChanged = (command) => {
      if (command >= 40065 && command <= 40094) updateLanguageControls(current);
    };
    current.onNativeMenuChanged = languageMenuChanged;
    current.onNativeMenuChecked = languageMenuChanged;
    engine.onError = fail;
    globalThis.catSystem2 = engine;
    await engine.initialize();
    $('game-title').textContent = game.title.replace(/^\$[^$]+\$/, '');
    $('stage').style.aspectRatio = `${game.width} / ${game.height}`;
    $('welcome').hidden = true;
    running = true;
    clockWorld = engine.world;
    lastTime = performance.now();
    accumulator = 0;
    canvas.focus({ preventScroll: true });
    scheduleLoop();
  } catch (e) {
    fail(e);
    $('language-controls').hidden = true;
    $button('start').disabled = false;
    await audioContext.close();
  }
}
function gamepad() {
  engine?.inputBindings.gamepad(navigator.getGamepads());
}
/** @param {NativeWorld | undefined} world */
function resetClockForWorld(world) {
  if (clockWorld === world) return;
  clockWorld = world;
  lastTime = undefined;
  accumulator = 0;
}
function stopObservingWorld() {
  loopOwner = {};
  if (frameRequest !== null) cancelAnimationFrame(frameRequest);
  frameRequest = null;
  resetClockForWorld(undefined);
  monitorPresentation(undefined);
}
function scheduleLoop() {
  if (!engine) return;
  /** @type {FrameWaitToken} */
  const returnedWait = { engine, lease: engine.beginFrameWait(), owner: loopOwner };
  frameRequest = requestAnimationFrame((now) => {
    frameRequest = null;
    loopWork = loop(now, returnedWait);
  });
}
/**
 * @param {number} now
 * @param {FrameWaitToken} returnedWait
 */
async function loop(now, returnedWait) {
  if (!running || returnedWait.owner !== loopOwner) return;
  /** @type {CatSystem2 | undefined} */
  let current;
  try {
    const timer = returnedWait.lease ? returnedWait.engine.frameWaitTime(returnedWait.lease) : null;
    while (actions.length && !(engine?.world?.framePacer && actions[0].settled)) {
      const nextAction = actions.shift();
      if (nextAction) await nextAction.run();
    }
    gamepad();
    current = engine;
    if (!current) return;
    // The RAF that awaited a restore predates the restored World's playback.
    resetClockForWorld(current.world);
    if (lastTime !== undefined && now > lastTime) {
      accumulator += Math.min(100, now - lastTime) * 0.06;
      lastTime = now;
    }
    const count = Math.min(6, Math.floor(accumulator));
    accumulator -= count;
    if (returnedWait?.engine === engine && returnedWait.lease)
      await current.step(count, returnedWait.lease, timer);
    else if (count && returnedWait.engine === current) await current.step(count);
    if (!running || current !== engine || returnedWait.owner !== loopOwner) return;
    const world = current.world;
    resetClockForWorld(world);
    if (running) monitorPresentation(world);
    presentedFrame = undefined;
    await current.render();
    if (running && engine === current && current.world === world) {
      lastTime ??= performance.now();
      countPresentedFrame();
    }
    while (actions.length && current.world?.framePacer && actions[0].settled) {
      const nextAction = actions.shift();
      if (nextAction) await nextAction.run();
    }
    if (current.world !== world) {
      resetClockForWorld(current.world);
      if (running && current === engine) await current.render();
    }
  } catch (e) {
    running = false;
    stopObservingWorld();
    $button('system-settings').disabled = true;
    fail(e);
  }
  if (running && current === engine && returnedWait.owner === loopOwner) scheduleLoop();
}
$('start').onclick = () => launch(() => GameFiles.fromHTTP('/game.json'));
$('open').onclick = () => $('folder').click();
$('folder').onchange = () => {
  const files = $input('folder').files;
  if (files) launch(() => GameFiles.fromFileList(files));
};
for (const field of ['ui', 'main', 'sub'])
  $select(`language-${field}`).onchange = () => {
    const current = engine,
      world = current?.world,
      option = $select(`language-${field}`).selectedOptions[0];
    if (!running || !world || option?.disabled || !option?.dataset.command) return;
    const command = Number(option.dataset.command);
    enqueue(() => {
      if (engine !== current || current.world !== world || world.closed || world.disposalRequested)
        return updateLanguageControls();
      world.window.post(0x111, command);
    }).catch(() => {});
  };
$('next').onclick = () => enqueue(() => engine?.advance()).catch(() => {});
$('settings').onclick = () =>
  enqueue(() => (engine?.world ? engine.host.systemAction(23) : engine?.openModal('config'))).catch(
    () => {},
  );
$('system-settings').onclick = () => {
  const world = engine?.world;
  if (!running || !world || world.closed || world.disposalRequested) return;
  $button('system-settings').disabled = true;
  canvas.focus({ preventScroll: true });
  enqueue(() => {
    if (world === engine?.world) world.window.post(0x46c, 0, 21);
  }).catch(() => {});
};
$('backlog').onclick = () =>
  enqueue(() =>
    engine?.world
      ? engine.host.systemAction(15)
      : engine?.openModal(engine.theme?.value('log', 'script') || 'hist_b'),
  ).catch(() => {});
$('quick-save').onclick = () => enqueue(() => engine?.host.quickSave()).catch(() => {});
$('quick-load').onclick = () =>
  enqueue(() => {
    resetFrameRate();
    return engine?.host.quickLoad();
  }).catch(() => {});
for (const id of ['fullscreen', 'exit-fullscreen']) {
  const control = $(id);
  control.addEventListener('keydown', (event) => event.stopPropagation());
  control.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('stage').requestFullscreen();
      const focus = document.fullscreenElement || running ? canvas : $('fullscreen');
      focus.focus({ preventScroll: true });
    } catch (error) {
      fail(error);
    }
  };
}
document.addEventListener('fullscreenchange', () => engine?.nativeWindowStateChanged());
$('export').onclick = () =>
  enqueue(
    async () => {
      const current = engine;
      if (!current) return;
      const data = await current.snapshot(),
        url = URL.createObjectURL(
          new Blob([await serializeCheckpoint(data, current.checkpointLimit)], {
            type: 'application/octet-stream',
          }),
        );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'catsystem2-save.cs2save';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    { settled: true },
  ).catch(() => {});
$('import').onclick = () => $('save-file').click();
$('save-file').onchange = () =>
  enqueue(
    async () => {
      const current = engine;
      if (!current) return;
      resetFrameRate();
      const file = $input('save-file').files?.[0];
      if (!file || file.size > current.checkpointLimit)
        throw new Error('Save file exceeds checkpoint limit');
      await current.restore(
        /** @type {CatSystem2Checkpoint} */ (
          await deserializeCheckpoint(
            new Uint8Array(await file.arrayBuffer()),
            current.checkpointLimit,
          )
        ),
      );
    },
    { settled: true },
  ).catch(() => {});
/**
 * @param {PointerEvent} event
 * @returns {[number, number]}
 */
const point = (event) => {
  const r = canvas.getBoundingClientRect();
  return [
    ((event.clientX - r.left) * canvas.width) / r.width,
    ((event.clientY - r.top) * canvas.height) / r.height,
  ];
};
/** @param {PointerEvent} event */
const nativeTouch = (event) =>
  event.pointerType === 'touch' && !!engine?.world?.configuration.fields.application.touch;
canvas.addEventListener('pointermove', (event) => {
  if (!engine || !running) return;
  const position = point(event),
    touch = nativeTouch(event);
  enqueue(() =>
    touch ? engine?.touchContact(event.pointerId, ...position, 'move') : engine?.hover(...position),
  ).catch(() => {});
});
canvas.addEventListener('pointerleave', (event) => {
  if (event.pointerType !== 'mouse') return;
  if (engine && running) enqueue(() => engine?.hover(null, null)).catch(() => {});
});
canvas.addEventListener('pointerdown', (event) => {
  // The browser can scroll when focus moves from the toolbar to the canvas.
  // Sample the event against its current geometry, before focus or the next RAF.
  const position = point(event);
  canvas.focus({ preventScroll: true });
  if (!engine || !running) return;
  const touch = nativeTouch(event);
  canvas.setPointerCapture(event.pointerId);
  enqueue(() =>
    touch
      ? engine?.touchContact(event.pointerId, ...position, 'down')
      : engine?.pointerButton(...position, event.button, true),
  ).catch(() => {});
});
canvas.addEventListener('pointerup', (event) => {
  if (!engine || !running) return;
  const position = point(event),
    touch = nativeTouch(event);
  enqueue(() => {
    if (touch) engine?.touchContact(event.pointerId, ...position, 'up');
    else engine?.pointerButton(...position, event.button, false);
  }).catch(() => {});
});
canvas.addEventListener('pointercancel', (event) => {
  if (!engine || !running) return;
  enqueue(() =>
    nativeTouch(event)
      ? engine?.touchContact(event.pointerId, ...point(event), 'up')
      : engine?.inputBindings.releasePointer(),
  ).catch(() => {});
});
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});
canvas.addEventListener(
  'wheel',
  (event) => {
    if (!engine || !running) return;
    event.preventDefault();
    enqueue(() => engine?.inputBindings.wheel(event.deltaY < 0)).catch(() => {});
  },
  { passive: false },
);
document.addEventListener('keydown', (event) => {
  const target = event.target;
  if (
    !engine ||
    !running ||
    event.defaultPrevented ||
    (target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))
  )
    return;
  const current = engine,
    shortcut = current.world?.window.keyboardShortcut(event);
  if (!shortcut && !current.inputBindings.acceptsKeyboard(event)) return;
  event.preventDefault();
  enqueue(async () => {
    if (engine !== current || !running) return;
    await current.audio.unlock();
    if (shortcut) current.world?.window.post(...shortcut);
    else current.inputBindings.keyboard(event, true);
  }).catch(() => {});
});
document.addEventListener('keyup', (event) => {
  if (engine && running)
    enqueue(() => engine?.inputBindings.keyboard(event, false)).catch(() => {});
});
window.addEventListener('blur', () => {
  engine?.inputBindings?.releaseAll();
});
document.addEventListener('visibilitychange', resetFrameRate);
window.addEventListener('pagehide', () => {
  const current = engine;
  running = false;
  stopObservingWorld();
  loopWork.then(() => current?.dispose()).catch(() => {});
});
