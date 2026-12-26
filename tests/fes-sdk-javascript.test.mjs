// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeCheckpoint, deserializeCheckpoint } from '../src/checkpoint.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { kcsProgram } from './helpers.mjs';
import {
  defaultFESWorld,
  loadDefaultFES,
  fesNotificationMemory,
} from './fixtures/default-fes-world.mjs';

const ascii = (text) => new TextEncoder().encode(text);

async function notify(world, id, label) {
  const packet = fesNotificationMemory(ascii(label));
  await world.sendEngine(id, world.main.id, 337, 0, 0, { payload: packet });
}

test('sdk-4.01-engine-2.6.1.74 FES execjs -> GameLoop -> calljs -> cfExit -> _EXITCODE_ -> endjs lifecycle', async () => {
  const logs = [];
  const jsSource = [
    'var ticks = 0;',
    'var lastArgs = "";',
    'function GameLoop(frame) {',
    '  ticks = ticks + 1;',
    '  cfLog("tick:" + ticks + ":" + frame);',
    '}',
    'function ping(args) {',
    '  lastArgs = args[0] + "|" + args[1];',
    '  cfLog("ping:" + lastArgs);',
    '}',
    'function finish(args) {',
    '  if (args[0] === "42") cfExit(42);',
    '}',
  ].join('\n');

  const fesSource = `#DEFINE
BUTTON dummy
#START
$10 = _EXITCODE_
execjs
calljs
execjs child
$11 = _EXITCODE_
next IDLE
#IDLE
$12 = _EXITCODE_
break
next IDLE
#CALL_PING
calljs ping alpha beta
break
#CALL_MISSING_FN
calljs noSuchFunction ignored
break
#CALL_FINISH
calljs finish 42
break
#STOP_JS
endjs
$13 = _EXITCODE_
break
`;

  const world = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', {
    'screen.fes': ascii(fesSource),
    'child.js': ascii(jsSource),
  });
  world.host.nativeDebugOutput = (bytes) => {
    logs.push(new TextDecoder().decode(bytes));
  };
  try {
    const { id, task, instance } = await loadDefaultFES(world, 'screen');
    const vars = () =>
      world.runtime.handles.get(
        world.objects.objects.get(id).context.variableBank,
        'variable-bank',
      );

    // Frame 0: runs #START -> empty execjs/calljs no-op -> execjs child spawns kind 55.
    await world.tick();
    assert.equal(vars().get(10) | 0, -1);
    assert.equal(vars().get(11) | 0, -1);
    const jsId = instance.jsTaskID;
    assert.ok(Number.isSafeInteger(jsId), 'execjs must assign jsTaskID');
    assert.equal(world.objects.objects.get(jsId)?.kind, 55);
    assert.equal(world.objects.objects.get(jsId)?.parent, id);

    // Tick world so GameLoop runs.
    await world.tick();
    assert.ok(
      logs.some((entry) => entry.startsWith('tick:1:')),
      `expected GameLoop tick log, got ${JSON.stringify(logs)}`,
    );

    // calljs passes expanded args array to JS function; missing global function is a clean no-op.
    await notify(world, id, 'CALL_PING');
    assert.ok(logs.includes('ping:alpha|beta'), `expected ping log, got ${JSON.stringify(logs)}`);

    await notify(world, id, 'CALL_MISSING_FN');

    // calljs finish 42 triggers cfExit(42), reflected via _EXITCODE_.
    await notify(world, id, 'CALL_FINISH');
    await task.tick(2);
    assert.equal(vars().get(12), 42);

    // endjs queues destruction of kind-55 task and resets _EXITCODE_ to -1 (stops event handler cleanly).
    await notify(world, id, 'STOP_JS');
    assert.equal(instance.jsTaskID, null);
    assert.equal(vars().get(13), 0, 'endjs in event mode stops handler before subsequent line');
    assert.equal(instance.system('_EXITCODE_'), -1);
    await world.tick();
    assert.equal(world.objects.objects.has(jsId), false);

    // Calling endjs / calljs again with no live child JS task is a clean no-op.
    await notify(world, id, 'CALL_PING');
    await notify(world, id, 'STOP_JS');
    assert.equal(instance.jsTaskID, null);
  } finally {
    await world.close();
  }
});

test('sdk-4.01-engine-2.6.1.74 enforces single-child mutual exclusion across execjs, execkcs, and execfes', async () => {
  const diagnostics = [];
  const childKcs = kcsProgram([
    [43, 0x41, 0],
    [41, 0],
  ]);
  const fesSource = `#DEFINE
BUTTON dummy
#START
execjs child
execkcs sub
execfes subfes
next IDLE
#IDLE
break
next IDLE
#SWITCH_TO_KCS
endjs
break
#RUN_KCS
execkcs sub.kcs
execjs child
break
`;
  const world = await defaultFESWorld(
    'sdk-4.01-engine-2.6.1.74',
    {
      'screen.fes': ascii(fesSource),
      'child.js': ascii('function GameLoop() {}'),
      'sub.kcs': childKcs,
      'subfes.fes': ascii('#START\nbreak\n'),
    },
    {
      host: {
        nativeDiagnostic(d) {
          diagnostics.push(d);
        },
      },
    },
  );
  try {
    const { id, task, instance } = await loadDefaultFES(world, 'screen');
    await task.tick(0);
    assert.ok(instance.jsTaskID !== null);
    assert.equal(instance.kcsTaskID, null);
    assert.equal(instance.childTaskID, null);
    assert.ok(instance.player.hints.has('execkcs ignored while a child script exists'));
    assert.ok(instance.player.hints.has('execfes ignored while a child script exists'));

    await notify(world, id, 'SWITCH_TO_KCS');
    assert.equal(instance.jsTaskID, null);

    await notify(world, id, 'RUN_KCS');
    assert.ok(instance.kcsTaskID !== null);
    assert.equal(instance.jsTaskID, null);
    assert.ok(instance.player.hints.has('execjs ignored while a child script exists'));
    assert.ok(diagnostics.every((d) => d.type !== 'fatal'));
  } finally {
    await world.close();
  }
});

test('sdk-4.01-engine-2.6.1.74 preserves active FES execjs child across cold checkpoint save and restore', async () => {
  const logs = [];
  const jsSource = [
    'var counter = 10;',
    'function GameLoop(frame) {',
    '  counter = counter + 1;',
    '}',
    'function bump(args) {',
    '  if (args[0] === "5") counter = counter + 5;',
    '  cfLog("counter:" + counter);',
    '  cfExit(counter);',
    '}',
  ].join('\n');
  const fesSource = `#DEFINE
BUTTON dummy
#START
execjs child
next WAIT
#WAIT
$20 = _EXITCODE_
break
next WAIT
#BUMP
calljs bump 5
break
`;

  const files = {
    'screen.fes': ascii(fesSource),
    'child.js': ascii(jsSource),
  };
  const world = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', files);
  world.host.nativeDebugOutput = (bytes) => {
    logs.push(new TextDecoder().decode(bytes));
  };
  let fresh;
  try {
    const { id, instance } = await loadDefaultFES(world, 'screen');
    await world.tick(); // spawns child.js (counter = 10)
    await world.tick(); // GameLoop runs once (counter = 11)
    assert.ok(instance.jsTaskID !== null);

    const payload = await serializeCheckpoint(world.snapshot());
    const restoredState = await deserializeCheckpoint(payload);

    // Cold restore into a brand-new NativeWorld that forbids re-reading child.js.
    fresh = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', files, { initialize: false });
    fresh.host.nativeDebugOutput = (bytes) => {
      logs.push(new TextDecoder().decode(bytes));
    };
    const origRead = fresh.game.read.bind(fresh.game);
    fresh.game.read = (name) => {
      if (String(name).includes('child.js'))
        throw new Error('cold restore must not re-read child.js');
      return origRead(name);
    };
    await fresh.restore(restoredState);

    const freshTask = fresh.objects.objects.get(id).implementation;
    const freshInstance = freshTask.player.root;
    assert.equal(freshInstance.jsTaskID, instance.jsTaskID);
    assert.equal(fresh.objects.objects.get(freshInstance.jsTaskID)?.kind, 55);

    // Call into restored JS child: counter was 11, +5 = 16 -> cfExit(16) -> _EXITCODE_ = 16!
    await notify(fresh, id, 'BUMP');
    assert.ok(logs.includes('counter:16'), `expected counter:16, got ${JSON.stringify(logs)}`);
    await freshTask.tick(5);
    const freshVars = fresh.runtime.handles.get(
      fresh.objects.objects.get(id).context.variableBank,
      'variable-bank',
    );
    assert.equal(freshVars.get(20), 16);
  } finally {
    await fresh?.close();
    await world.close();
  }
});

test('sdk-4.01-engine-2.6.1.74 enforces native execjs/calljs byte buffer limits', async () => {
  const longName = 'a'.repeat(260);
  const longFunc = 'f'.repeat(128);
  const longArg = 'x'.repeat(2050);

  for (const [label, line, pattern] of [
    ['execjs-260', `execjs ${longName}`, /260-byte/],
    ['calljs-128', `calljs ${longFunc}`, /128-byte/],
    ['calljs-2048', `calljs fn ${longArg}`, /2048-byte/],
  ]) {
    const world = await defaultFESWorld('sdk-4.01-engine-2.6.1.74', {
      'screen.fes': encodeCP932(`#START\n${line}\nbreak\n`),
    });
    try {
      const { task } = await loadDefaultFES(world, 'screen');
      await assert.rejects(() => task.tick(0), pattern, `${label} must reject oversized operand`);
    } finally {
      await world.close();
    }
  }
});

test('nekopara-vol3-engine-2.6.1.76 treats execjs, endjs, and calljs as absent common-head misses', async () => {
  const fesSource = `#DEFINE
BUTTON dummy
#START
execjs ++$10
endjs ++$11
calljs ++$12
$13 = 77
break
`;
  const world = await defaultFESWorld('nekopara-vol3-engine-2.6.1.76', {
    'screen.fes': ascii(fesSource),
    'child.js': ascii('cfExit(99);'),
  });
  try {
    const { id, task, instance } = await loadDefaultFES(world, 'screen');
    await task.tick(0);
    assert.equal(instance.jsTaskID, null);
    assert.equal(
      [...world.objects.objects.values()].filter((o) => o.kind === 55).length,
      0,
      'retail profile must never spawn kind-55 tasks',
    );
    const vars = world.runtime.handles.get(
      world.objects.objects.get(id).context.variableBank,
      'variable-bank',
    );
    // Absent common heads fall back to native whole-row expression evaluation.
    assert.equal(vars.get(10), 1);
    assert.equal(vars.get(11), 1);
    assert.equal(vars.get(12), 1);
    assert.equal(vars.get(13), 77);
  } finally {
    await world.close();
  }
});
