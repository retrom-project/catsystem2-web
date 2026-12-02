// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectNativeProfile } from '../src/native/profile.mjs';
import { NativeRuntime, UnsupportedKCSNative } from '../src/native/runtime.mjs';
import { NativeABIObservations } from '../src/native/abi/observation.mjs';
import { nativeABI, clearDynamicABIs } from '../src/native/abi/index.mjs';
import { nativeReply } from '../src/kcs.mjs';
import { kcsProgram } from './helpers.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';
import { NativeDrawTask, nativeDraw } from '../src/native/draw-task.mjs';
import { nativeCamera } from '../src/native/graphics.mjs';
import { FESCoordinator } from '../src/native/fes-coordinator.mjs';

const structural = (extra = {}) => structuredTestPE({ mainCount: 1009, ...extra });
const source = (bytes) => ({ names: () => ['engine.exe'], require: async () => bytes });
async function runtimeFor(bytes, code, services = {}) {
  const selected = await selectNativeProfile(source(bytes));
  return new NativeRuntime({
    profile: selected.profile,
    abiObservation: selected.executable.abiObservation,
    read: async () => kcsProgram(code, [[128, 'authored.ks']]),
    services,
  });
}
const calls = (...ids) => [...ids.map((id) => [43, id, 0]), [59]];
const modern = (extra = {}) =>
  structuredTestPE({
    version: '2.6.1.95',
    mainCount: 1091,
    blockSizes: [5628, 72, 32],
    utf8Marker: true,
    ...extra,
  });

test('structural fallback observes only executed GCALLs, preserving results, source and deduplication', async () => {
  const diagnostics = [],
    runtime = await runtimeFor(
      structural({ slotImmediates: { 156: 180 } }),
      [[65, 37, 128], ...calls(156, 156)],
      { diagnostic: (record) => diagnostics.push(record) },
    );
  let actual = 0;
  runtime.register('main', 156, () => {
    actual++;
    return nativeReply(2);
  });
  const task = await runtime.spawn('real-entry.kcs');
  assert.deepEqual(runtime.abiObservations.snapshot().records, []);
  // The direct authoring/testing API is not a VM execution receipt.
  runtime.native('main', 156, [], task.machine, task, runtime.scheduler);
  assert.deepEqual(runtime.abiObservations.snapshot().records, []);
  await runtime.tick();
  const snapshot = runtime.abiObservations.snapshot(),
    [record] = snapshot.records;
  assert.equal(actual, 3);
  assert.equal(task.status, 'finished');
  assert.equal(snapshot.blockingEnabled, false);
  assert.equal(record.route, 'structural');
  assert.equal(record.build.executable, 'engine.exe');
  assert.match(record.build.executableSha256, /^[0-9a-f]{64}$/);
  assert.equal(record.semantic, nativeABI(runtime.profile).tables.main.entries[156].name);
  assert.equal(record.calls, 2);
  assert.deepEqual(record.outcomes, { returned: 2, threw: 0 });
  assert.equal(record.first.pc, 11);
  assert.equal(record.last.pc, 22);
  assert.deepEqual(record.first.source, { file: 'authored.ks', line: 37, initialized: true });
  assert.ok(record.reasons.includes('conflicting-anchor'));
  assert.equal(record.evidence.anchors.find((x) => x.name === 'soundFirst').observed, 180);
  assert.equal(record.evidence.inheritedDeclaration.provesCurrentBuild, false);
  assert.equal(diagnostics.length, 1);
  snapshot.records[0].calls = 0;
  assert.equal(runtime.abiObservations.snapshot().records[0].calls, 2);
});

test('missing modern anchors and table-length camera/stream declarations stay observations', async () => {
  clearDynamicABIs();
  try {
    const runtime = await runtimeFor(modern(), calls(156, 1065, 1070));
    for (const id of [156, 1065, 1070])
      runtime.register('main', id, () => (id === 1070 ? nativeReply(1, 7) : nativeReply(2)));
    const task = await runtime.spawn('modern.kcs');
    await runtime.tick();
    assert.equal(task.status, 'finished');
    assert.equal(task.machine.pop(), 7);
    const records = runtime.abiObservations.snapshot().records,
      sound = records.find((record) => record.id === 156),
      camera = records.find((record) => record.id === 1065),
      stream = records.find((record) => record.id === 1070);
    assert.ok(sound.reasons.includes('missing-anchor'));
    for (const record of [camera, stream]) {
      assert.equal(record.route, 'dynamic');
      assert.ok(record.reasons.includes('table-length-semantic'));
      assert.deepEqual(record.missingEvidence, ['current-build-slot-semantics']);
      assert.equal(record.confirmation, 'missing-evidence-only');
    }
    assert.equal(camera.evidence.cameraMessages.basis, 'table-length');
    assert.equal(stream.semantic, 'sound.loadBankStream');
  } finally {
    clearDynamicABIs();
  }
});

test('a recognized UTF-8 wrapper retains its dispatch and is distinguished from length alone', async () => {
  clearDynamicABIs();
  try {
    const runtime = await runtimeFor(modern({ utf8FromCP932At1063: true }), calls(1063));
    runtime.register('main', 1063, () => nativeReply(2));
    await runtime.spawn('utf8.kcs');
    await runtime.tick();
    const [record] = runtime.abiObservations.snapshot().records;
    assert.equal(record.evidence.recognizedMapping.kind, 'utf8-from-cp932-wrapper-shape');
    assert.equal(record.evidence.recognizedMapping.provesCompleteSemantics, false);
    assert.ok(!record.reasons.includes('table-length-semantic'));
    assert.equal(record.semantic, 'utf8.fromCP932');
  } finally {
    clearDynamicABIs();
  }
});

test('verified native Draw value gate and camera wrapper group reuse canonical semantics without false conflicts', async () => {
  clearDynamicABIs();
  try {
    const runtime = await runtimeFor(
      modern({
        nativeSendWrappers: {
          262: [292, 2],
          1065: [591, 1],
          1066: [592, 2],
          1067: [593, 1],
          1068: [592, 2],
          1069: [593, 1],
        },
        drawValueReceiver: true,
      }),
      [
        [37, 42],
        [37, 0],
        [43, 262, 8],
        [37, 42],
        [37, 1],
        [43, 262, 8],
        [37, 42],
        [37, 51],
        [43, 1066, 8],
        [59],
      ],
    );
    const world = { profile: runtime.profile, base: () => ({}) },
      packets = [],
      graphics = {
        world,
        send: async (target, sender, message, w, l) => {
          packets.push({ target, sender, message, w, l });
          await draw.message([sender, message, w, l]);
        },
        cameraMessages: nativeABI(runtime.profile).graphics.cameraMessages,
      },
      draw = new NativeDrawTask(graphics, { id: 42 });
    world.graphics = graphics;
    world.sendNativeEngine = async (target, sender, message, w, l) => {
      packets.push({ target, sender, message, w, l });
      if (message === 286) await draw.message([sender, message, w, l]);
      return 0;
    };
    draw.state.dirty = false;
    runtime.register('main', 262, async (args, machine, task) => {
      const result = await nativeDraw(262, args, machine, task, world);
      assert.equal(draw.state.pending, args[1]);
      assert.equal(draw.state.enabled, args[1]);
      assert.equal(draw.state.dirty, Boolean(args[1]));
      return result;
    });
    runtime.register('main', 1066, (args, machine, task) =>
      nativeCamera(1066, args, machine, task, world),
    );
    await runtime.spawn('native-subcontract.kcs');
    await runtime.tick();
    const snapshot = runtime.abiObservations.snapshot();
    assert.equal(snapshot.wouldBlock.calls, 0);
    assert.deepEqual(
      packets.map((p) => [p.message, p.l]),
      [
        [286, 0],
        [286, 1],
        [592, 51],
      ],
    );
    assert.equal(snapshot.records[0].evidence.wrapperSubcontracts.drawRasterGate.rawMessage, 292);
    assert.equal(
      snapshot.records[0].evidence.anchors.find((a) => a.name === 'drawEnable').status,
      'match',
    );
    assert.equal(snapshot.records[1].evidence.cameraMessages.basis, 'recognized-wrapper-group');
  } finally {
    clearDynamicABIs();
  }
});

test('a similar Draw wrapper without its matching receiver retains the conflict and incomplete camera groups retain length warning', async () => {
  clearDynamicABIs();
  try {
    for (const receiver of ['wrong-field', 'wrong-zero-branch']) {
      const runtime = await runtimeFor(
        modern({
          nativeSendWrappers: { 262: [292, 2], 1066: [592, 2] },
          drawValueReceiver: receiver,
        }),
        calls(262, 1066),
      );
      for (const id of [262, 1066]) runtime.register('main', id, () => nativeReply(2));
      await runtime.spawn('unproved-subcontract.kcs');
      await runtime.tick();
      const records = runtime.abiObservations.snapshot().wouldBlock.records;
      assert.ok(records.find((r) => r.id === 262).reasons.includes('conflicting-anchor'));
      assert.ok(records.find((r) => r.id === 1066).reasons.includes('table-length-semantic'));
    }
  } finally {
    clearDynamicABIs();
  }
});

test('structural fallback preserves canonical aliases and observes actual inherited stub dispatch', async () => {
  const profile = 'harukaze-engine-2.6.1.68',
    abi = nativeABI(profile),
    zero = abi.tables.main.entries.find((entry) => entry.status === 'constant-zero').id,
    runtime = await runtimeFor(
      structuredTestPE({
        version: abi.engineVersion,
        mainCount: abi.tables.main.count,
        blockSizes: abi.configuration.blockSizes.slice(0, 3),
        scriptNotify570: 425,
      }),
      calls(948, 963, zero),
    );
  let reached = 0;
  runtime.register('main', 949, () => {
    reached++;
    return nativeReply(1, 19);
  });
  const task = await runtime.spawn('aliases.kcs');
  await runtime.tick();
  assert.equal(reached, 1);
  assert.equal(task.machine.pop(), 0);
  const records = runtime.abiObservations.snapshot().records;
  assert.deepEqual(records[0].evidence.canonicalAlias, { id: 948, canonicalID: 949 });
  assert.equal(records[0].dispatch, 'registered-handler');
  assert.equal(records[0].semantic, abi.tables.main.entries[948].name);
  for (const record of records.slice(1)) {
    assert.ok(record.lowConfidence.includes('unverified-stub-semantics'));
    assert.equal(record.wouldBlock, false);
    assert.equal(record.dispatch, record.status);
  }
});

test('unexecuted branches produce no receipt and unknown protection stays separate from would-block', async () => {
  const runtime = await runtimeFor(structural(), [[59], [43, 156, 0]]);
  await runtime.spawn('unreached.kcs');
  await runtime.tick();
  assert.deepEqual(runtime.abiObservations.snapshot().records, []);
  const unknown = nativeABI(runtime.profile).tables.main.entries.find(
    (entry) => entry.status === 'unknown',
  ).id;
  const blocked = await runtimeFor(structural(), calls(unknown));
  await blocked.spawn('unknown.kcs');
  await assert.rejects(blocked.tick(), UnsupportedKCSNative);
  const snapshot = blocked.abiObservations.snapshot();
  assert.equal(snapshot.observed.calls, 1);
  assert.equal(snapshot.records[0].existingProtection, 'unknown-slot');
  assert.equal(snapshot.wouldBlock.records.length, 0);
});

test('inherited stable contracts are sampled separately from proposed blocking conditions', async () => {
  const runtime = await runtimeFor(structural(), calls(17));
  runtime.register('main', 17, () => nativeReply(1, 19));
  const task = await runtime.spawn('shared.kcs');
  await runtime.tick();
  const snapshot = runtime.abiObservations.snapshot();
  assert.equal(task.machine.pop(), 19);
  assert.equal(snapshot.observed.calls, 1);
  assert.equal(snapshot.records[0].type, 'native-abi-observed');
  assert.equal(
    snapshot.records[0].evidence.inheritedDeclaration.reuse,
    'registered-family-contract',
  );
  assert.equal(snapshot.wouldBlock.calls, 0);
  assert.deepEqual(snapshot.wouldBlock.records, []);
  assert.deepEqual(runtime.abiObservations.snapshot({ details: false }).records, []);
});

test('an inherited slot outside the actual shorter executable table is an explicit proposed gate', async () => {
  const runtime = await runtimeFor(structural({ mainCount: 1003 }), calls(1006));
  runtime.register('main', 1006, () => nativeReply(2));
  await runtime.spawn('outside-source-table.kcs');
  await runtime.tick();
  const snapshot = runtime.abiObservations.snapshot();
  assert.equal(snapshot.wouldBlock.calls, 1);
  assert.ok(snapshot.wouldBlock.records[0].reasons.includes('outside-executable-table'));
});

test('broken begin, finish and diagnostic subscribers cannot change normal VM execution', async () => {
  for (const broken of ['begin', 'finish', 'diagnostic', 'async-diagnostic']) {
    const runtime = await runtimeFor(structural(), calls(156), {
      diagnostic:
        broken === 'async-diagnostic'
          ? async () => {
              throw new Error('observer only');
            }
          : () => {
              if (broken === 'diagnostic') throw new Error('observer only');
            },
    });
    if (broken === 'begin' || broken === 'finish')
      runtime.abiObservations[broken] = () => {
        throw new Error('observer only');
      };
    let reached = 0;
    runtime.register('main', 156, async () => {
      reached++;
      return nativeReply(2);
    });
    const task = await runtime.spawn(`${broken}.kcs`);
    await runtime.tick();
    assert.equal(reached, 1);
    assert.equal(task.status, 'finished');
  }
});

test('exact profiles skip observation queries, call-site allocation and extra promise completion', async () => {
  const runtime = new NativeRuntime({
    profile: 'sdk-4.01-engine-2.6.1.74',
    read: async () => kcsProgram(calls(156)),
  });
  assert.equal(runtime.scheduler.nativeCallSites, false);
  runtime.abiObservations.begin = () => {
    throw new Error('unexpected observation');
  };
  runtime.abiObservations.finish = () => {
    throw new Error('unexpected completion');
  };
  runtime.register('main', 156, async () => nativeReply(2));
  const task = await runtime.spawn('exact.kcs'),
    hostNative = task.machine.host.native,
    hostArgumentCounts = [];
  task.machine.host.native = (...args) => {
    hostArgumentCounts.push(args.length);
    return hostNative(...args);
  };
  await runtime.tick();
  assert.equal(task.status, 'finished');
  assert.deepEqual(hostArgumentCounts, [3, 3]); // Async result resume keeps the old host contract.
  runtime.tables.get = () => {
    throw new Error('unexpected second table query');
  };
  const reply = nativeReply(2);
  runtime.dispatchNative = () => reply;
  assert.equal(runtime.native('main', 156, [], {}, {}, {}, { id: 156, pc: 0 }), reply);
  let catches = 0;
  const asyncReply = {
    then() {
      throw new Error('unexpected new Promise.then');
    },
    catch() {
      catches++;
      return this;
    },
  };
  runtime.dispatchNative = () => asyncReply;
  assert.equal(runtime.native('main', 156, [], {}, {}, {}, { id: 156, pc: 0 }), asyncReply);
  assert.equal(catches, 1);
});

test('missing M2 driver diagnostic occurs only at the existing FES failure and preserves that error', async () => {
  const runtime = await runtimeFor(structural(), calls(17)),
    coordinator = {
      world: { runtime },
      instance: { name: 'authored.fes', player: { stack: ['flow#MODEL'] } },
      strings: { supports: () => false },
      logs: { supports: () => false },
    },
    record = { fields: new Map() },
    apply = (type) =>
      FESCoordinator.prototype.applySpecial.call(
        coordinator,
        { nativeType: type, key: 'model' },
        record,
        3,
      );
  assert.equal(await apply(0), false);
  assert.deepEqual(runtime.abiObservations.snapshot().existingFESFailures, []);
  for (let i = 0; i < 2; i++)
    await assert.rejects(
      apply(33),
      (error) => error instanceof TypeError && /applyDefinition/.test(error.message),
    );
  const snapshot = runtime.abiObservations.snapshot();
  assert.equal(snapshot.observed.calls, 0);
  assert.equal(snapshot.wouldBlock.calls, 0);
  assert.equal(snapshot.existingFESFailures.length, 1);
  assert.equal(snapshot.existingFESFailures[0].calls, 2);
  assert.deepEqual(snapshot.existingFESFailures[0].fes.stack, ['flow#MODEL']);
  assert.equal(snapshot.existingFESFailures[0].originalFailurePreserved, true);
  coordinator.world.m2FES = { applyDefinition: () => 'unchanged-success' };
  assert.equal(await apply(33), 'unchanged-success');
  assert.equal(runtime.abiObservations.snapshot().existingFESFailures[0].calls, 2);
});

test('observation storage and diagnostic emission are bounded without changing native replies', async () => {
  const emitted = [],
    runtime = await runtimeFor(structural(), calls(156, 157, 156, 157));
  runtime.abiObservations = new NativeABIObservations(
    nativeABI(runtime.profile),
    runtime.abiObservations.origin,
    (record) => emitted.push(record),
    1,
  );
  for (const id of [156, 157]) runtime.register('main', id, () => nativeReply(2));
  await runtime.spawn('bounded.kcs');
  await runtime.tick();
  const snapshot = runtime.abiObservations.snapshot();
  assert.equal(snapshot.records.length, 1);
  assert.equal(snapshot.records[0].calls, 2);
  assert.equal(snapshot.dropped, 2);
  assert.equal(emitted.length, 1);
});

test('rejected asynchronous handlers retain the existing error with an executed receipt', async () => {
  const runtime = await runtimeFor(structural(), calls(156)),
    error = new Error('actual service failure');
  runtime.register('main', 156, async () => {
    throw error;
  });
  await runtime.spawn('failure.kcs');
  await assert.rejects(runtime.tick(), (caught) => caught === error);
  assert.deepEqual(runtime.abiObservations.snapshot().records[0].outcomes, {
    returned: 0,
    threw: 1,
  });
});
