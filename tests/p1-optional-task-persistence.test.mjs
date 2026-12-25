// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_RESULT_SENTINEL } from '../src/kcs/vm.mjs';
import { clearDynamicABIs, deriveRuntimeNativeABI, nativeABI } from '../src/native/abi/index.mjs';
import { NativeHandles } from '../src/native/handles.mjs';
import { NativeGlobalFile, nativePersistence } from '../src/native/persistence.mjs';
import { UnsupportedKCSNative } from '../src/native/runtime.mjs';
import { kcsProgram } from './helpers.mjs';
import { dataWorld } from './fixtures/data-world.mjs';

/**
 * Pack an n-ary task tree matching CatSystem2's Tree::pack layout:
 * each node is [u32 nextSiblingOffset, u32 firstChildOffset, u32 payloadLength, ...payload, ...children].
 * Root is an array of top-level nodes (Tree::pack skips the dummy root header).
 * @param {Array<{ payload?: number[] | Uint8Array; children?: Array<any> }>} nodes
 * @returns {Uint8Array}
 */
function packTaskTree(nodes) {
  const encodeNode = (node, hasSibling) => {
    const payload =
      node.payload instanceof Uint8Array ? node.payload : Uint8Array.from(node.payload ?? []);
    const childChunks = (node.children ?? []).map((child, idx, arr) =>
      encodeNode(child, idx + 1 < arr.length),
    );
    const childrenBytes = childChunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const total = 12 + payload.length + childrenBytes;
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint32(0, hasSibling ? total : 0, true);
    view.setUint32(4, childrenBytes ? 12 + payload.length : 0, true);
    view.setUint32(8, payload.length, true);
    out.set(payload, 12);
    let at = 12 + payload.length;
    for (const chunk of childChunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  };
  const parts = nodes.map((node, idx, arr) => encodeNode(node, idx + 1 < arr.length));
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const optionalReadProgram = kcsProgram([
  [37, 0x51a2b3c4],
  [37, [0x13, 104]],
  [37, [0x13, 108]],
  [37, [0x13, 112]],
  [43, 0x240, 12],
  [37, [0x13, 104]],
  [37, [0x13, 108]],
  [37, [0x13, 112]],
  [43, 0x2b1, 12],
  [59],
]);

for (const profile of [
  'sdk-4.01-engine-2.6.1.74',
  'amakano-engine-2.6.1.73',
  'nekopara-vol3-engine-2.6.1.76',
]) {
  test(`${profile} handles optional task record (0x240) and tree read/write (0x2b0/0x2b1) and guards 0x2b2`, async (t) => {
    const world = await dataWorld(profile, { 'opt.kcs': optionalReadProgram });
    t.after(() => world.close({ flushFiles: false }));

    const file = new NativeGlobalFile(0x1234);
    const handle = world.runtime.handles.add('global-file', file);
    const plane = await world.objects.create({ kind: 2, parent: world.root, nativeID: 88 });
    const run = async (css, entry, target) => {
      const task = await world.spawnScript('opt.kcs', { initialExecute: false });
      const { machine } = task;
      const floor = machine.sp;
      [css, entry, target].forEach((value, i) => machine.store(104 + i * 4, value));
      await world.runtime.scheduler.execute(task);
      assert.equal(machine.sp, floor + 12);
      assert.equal(machine.load(floor), 0x51a2b3c4);
      assert.deepEqual(
        [104, 108, 112].map((at) => machine.load(at)),
        [css >>> 0, entry >>> 0, target >>> 0],
      );
      return [machine.load(floor + 4), machine.load(floor + 8)];
    };
    const call = (id, args) =>
      world.runtime.native('main', id, args, world.main.machine, world.main);

    // Null CSS handle returns 0 for both natives, even with entry 0 or non-Top/Script targets.
    assert.deepEqual(await run(0, 0xd, 0), [0, 0]);
    assert.deepEqual(await run(0, 0, world.nativeTaskID(plane)), [0, 0]);

    // Missing non-zero entries (including sscript.kcs's 0xd and 0x1000) return 0 cleanly.
    assert.deepEqual(await run(handle, 0xd, world.nativeTaskID(plane)), [0, 0]);
    assert.deepEqual(await run(handle, 0x1000, 0), [0, 0]);
    assert.deepEqual(await run(handle, 0xffffffff, 0), [0, 0]);

    // Unwritten entry 0 fails closed on both 0x240 and 0x2b1.
    assert.throws(() => call(0x240, [handle, 0, 0]), /unwritten CSS record zero/);
    assert.throws(() => call(0x2b1, [handle, 0, 0]), /unwritten CSS record zero/);

    // Explicit entries: non-tree payload at 0xd, nested multi-sibling tree at 0x1000, explicit leaf at 0.
    const nestedTree = packTaskTree([
      {
        payload: [1, 2, 3, 4],
        children: [{ payload: [10, 20] }, { payload: [], children: [{ payload: [99] }] }],
      },
      { payload: [0xaa, 0xbb, 0xcc] },
    ]);
    const leafTree = packTaskTree([{ payload: [] }]);
    file.write(0xd, Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    file.write(0x1000, nestedTree);
    file.write(0, leafTree);
    const snapshotBefore = file.snapshot();

    // Reviewed recipients: absent (0), Top (kind 1), Script (kind 12), unrouted sentinel.
    for (const target of [
      0,
      world.nativeTaskID(world.root),
      world.nativeTaskID(world.main.id),
      NATIVE_RESULT_SENTINEL,
    ]) {
      assert.deepEqual(await run(handle, 0x1000, target), [1, 1]);
      assert.deepEqual(await run(handle, 0, target), [1, 1]);
      assert.deepEqual(await call(0x240, [handle, 0xd, target]), { control: 1, value: 1 });
    }

    // 0x240 accepts non-tree record bytes, whereas 0x2b1 validates packed tree structure.
    assert.throws(() => call(0x2b1, [handle, 0xd, 0]), /Malformed CSS task tree/);

    // Unreviewed live task recipient (kind 2 Plane) fails closed when record exists.
    await assert.rejects(
      run(handle, 0x1000, world.nativeTaskID(plane)),
      /unreviewed CSS task recipient/,
    );
    assert.throws(
      () => call(0x240, [handle, 0xd, world.nativeTaskID(plane)]),
      /unreviewed CSS task recipient/,
    );

    // Main 0x2b0 (688) is recovered as write partner of 689: leaves container unchanged and returns 0
    // for null/absent/Top/Script targets, and rejects unreviewed live task recipients.
    assert.equal(nativeABI(profile).globalFile.optionalTaskRecords, true);
    assert.equal(nativeABI(profile).tables.main.entries[0x2b0].status, 'recovered');
    assert.deepEqual(await call(0x2b0, [0, 0x1000, world.nativeTaskID(plane)]), {
      control: 1,
      value: 0,
    });
    for (const target of [
      0,
      world.nativeTaskID(world.root),
      world.nativeTaskID(world.main.id),
      NATIVE_RESULT_SENTINEL,
    ]) {
      assert.deepEqual(await call(0x2b0, [handle, 0x1000, target]), { control: 1, value: 0 });
      assert.deepEqual(await call(0x2b0, [handle, 0, target]), { control: 1, value: 0 });
    }
    assert.throws(
      () => call(0x2b0, [handle, 0x1000, world.nativeTaskID(plane)]),
      /unreviewed CSS task recipient/,
    );
    // Main 0x2b2 (690) remains desktop-author-or-export unknown/guarded across all profiles.
    assert.equal(nativeABI(profile).tables.main.entries[0x2b2].status, 'unknown');
    assert.throws(() => call(0x2b2, [handle, 0x1000, 0]), UnsupportedKCSNative);

    // Neither 0x240, 0x2b0 nor 0x2b1 mutates CSS container state for reviewed Top/Script targets.
    assert.deepEqual(file.snapshot(), snapshotBefore);
  });
}

test('dynamic 2.6.1.70 profile derived from 2.6.1.74 executes 0x240, 0x2b0, and 0x2b1 and keeps 0x2b2 guarded', async (t) => {
  let world = null;
  t.after(async () => {
    try {
      await world?.close({ flushFiles: false });
    } finally {
      clearDynamicABIs();
    }
  });
  const abi70 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.70',
    executableSha256: 'a'.repeat(64),
    anchors: {
      mainCount: 999,
      blockSizes: [5628, 60, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3277,
      features: { string8: false, freeType: true },
      drawEnable: 281,
      soundFirst: 179,
      particleTaskMessageStart: 309,
      controlFirst: 372,
      scriptNotifications: { 570: 437, 571: 440, 572: 439 },
      textCp932First: 444,
      screenMosaicFirst: 481,
    },
  });
  assert.ok(abi70);
  assert.equal(abi70.globalFile.optionalTaskRecords, true);
  assert.equal(abi70.tables.main.entries[0x240].status, 'recovered');
  assert.equal(abi70.tables.main.entries[0x2b0].status, 'recovered');
  assert.equal(abi70.tables.main.entries[0x2b1].status, 'recovered');
  assert.equal(abi70.tables.main.entries[0x2b2].status, 'unknown');

  world = await dataWorld(abi70.profile, { 'opt.kcs': optionalReadProgram });

  const file = new NativeGlobalFile();
  const handle = world.runtime.handles.add('global-file', file);
  const call = (id, args) => world.runtime.native('main', id, args, world.main.machine, world.main);

  assert.deepEqual(await call(0x240, [handle, 0xd, 0]), { control: 1, value: 0 });
  assert.deepEqual(await call(0x2b0, [handle, 0x1000, 0]), { control: 1, value: 0 });
  assert.deepEqual(await call(0x2b1, [handle, 0x1000, 0]), { control: 1, value: 0 });
  file.write(0xd, Uint8Array.of(1, 2, 3));
  file.write(0x1000, packTaskTree([{ payload: [7, 8] }]));
  assert.deepEqual(await call(0x240, [handle, 0xd, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(0x2b0, [handle, 0x1000, 0]), { control: 1, value: 0 });
  assert.deepEqual(await call(0x2b1, [handle, 0x1000, 0]), { control: 1, value: 1 });
  assert.throws(() => call(0x2b2, [handle, 0x1000, 0]), UnsupportedKCSNative);
});

test('2.6.1.74 optional task records round-trip through CSS disk save/load, nested containers, removeEntry, and cold World checkpoints', async (t) => {
  const profile = 'sdk-4.01-engine-2.6.1.74';
  const disk = new Map();
  const storage = {
    read: async (name) => disk.get(name) ?? null,
    write: async (name, bytes) => {
      disk.set(name, bytes.slice());
      return true;
    },
    remove: async (name) => disk.delete(name),
  };
  let world = await dataWorld(profile, { 'roundtrip.kcs': kcsProgram([[59]]) }, { storage });
  t.after(() => world.close({ flushFiles: false }));

  const call = (w, id, args) => w.runtime.native('main', id, args, w.main.machine, w.main);
  const treeBytes = packTaskTree([
    { payload: [0x11, 0x22], children: [{ payload: [0x33, 0x44, 0x55] }] },
  ]);

  // Create CSS container (0xee), write bytes (0xf4) for 0xd and duplicate 0x1000 (invalid first, valid second).
  const { value: css } = await call(world, 0xee, [0x7401]);
  world.main.machine.bytes(256, 4).set([9, 8, 7, 6]);
  world.main.machine.bytes(272, 3).set([1, 2, 3]);
  world.main.machine.bytes(288, treeBytes.length).set(treeBytes);
  assert.deepEqual(await call(world, 0xf4, [css, 0xd, 4, 256]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0xf4, [css, 0x1000, 3, 272]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0xf4, [css, 0x1000, treeBytes.length, 288]), {
    control: 1,
    value: 1,
  });

  // First 0x1000 entry is malformed; removing it (0x1d5) exposes the valid packed tree.
  assert.throws(() => call(world, 0x2b1, [css, 0x1000, 0]), /Malformed CSS task tree/);
  assert.deepEqual(await call(world, 0x1d5, [css, 0x1000]), { control: 2 });
  assert.deepEqual(await call(world, 0x2b1, [css, 0x1000, 0]), { control: 1, value: 1 });

  // Wrap inside a nested outer CSS (0xf2), flush outer to disk (0xf5), close both (0xf6), reopen (0xf7 + 0xfc).
  const { value: outer } = await call(world, 0xee, [0x7402]);
  assert.deepEqual(await call(world, 0xf2, [outer, 7, css]), { control: 1, value: 1 });
  world.main.machine.writeString('save0001.dat', 512);
  assert.deepEqual(await call(world, 0xf5, [outer, 512]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0xf6, [css]), { control: 2 });
  assert.deepEqual(await call(world, 0xf6, [outer]), { control: 2 });

  // Released handle throws on 0x240 and 0x2b1.
  assert.throws(() => call(world, 0x240, [css, 0xd, 0]), /released/);
  assert.throws(() => call(world, 0x2b1, [css, 0x1000, 0]), /released/);

  const { value: reopenedOuter } = await call(world, 0xf7, [512]);
  assert.ok(reopenedOuter > 0);
  const { value: reopenedInner } = await call(world, 0xfc, [reopenedOuter, 7]);
  assert.ok(reopenedInner > 0);
  assert.deepEqual(await call(world, 0x240, [reopenedInner, 0xd, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0x2b1, [reopenedInner, 0x1000, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0x240, [reopenedInner, 0x9999, 0]), { control: 1, value: 0 });
  assert.deepEqual(await call(world, 0x2b1, [reopenedInner, 0x9999, 0]), { control: 1, value: 0 });

  // Cold World checkpoint restore preserves handle and optional-read semantics.
  const checkpoint = structuredClone(world.snapshot());
  await world.close({ flushFiles: false });
  world = await dataWorld(profile, { 'roundtrip.kcs': kcsProgram([[59]]) }, { initialize: false });
  await world.restore(checkpoint);
  assert.deepEqual(await call(world, 0x240, [reopenedInner, 0xd, 0]), { control: 1, value: 1 });
  assert.deepEqual(await call(world, 0x2b1, [reopenedInner, 0x1000, 0]), { control: 1, value: 1 });
  // Removing the final 0x1000 entry reverts 0x2b1 to optional-miss (0).
  assert.deepEqual(await call(world, 0x1d5, [reopenedInner, 0x1000]), { control: 2 });
  assert.deepEqual(await call(world, 0x2b1, [reopenedInner, 0x1000, 0]), { control: 1, value: 0 });
});

test('0x2b1 rejects every malformed packed task tree boundary while 0x240 accepts raw records', async (t) => {
  const world = await dataWorld('sdk-4.01-engine-2.6.1.74', { 'bounds.kcs': kcsProgram([[59]]) });
  t.after(() => world.close({ flushFiles: false }));

  const file = new NativeGlobalFile();
  const handle = world.runtime.handles.add('global-file', file);
  const call = (id, args) => world.runtime.native('main', id, args, world.main.machine, world.main);

  const u32Bytes = (words, tail = []) => {
    const out = new Uint8Array(words.length * 4 + tail.length);
    const view = new DataView(out.buffer);
    words.forEach((w, i) => view.setUint32(i * 4, w >>> 0, true));
    out.set(tail, words.length * 4);
    return out;
  };

  const malformedTrees = [
    ['empty record', new Uint8Array(0)],
    ['truncated header (< 12 bytes)', new Uint8Array(11)],
    ['payload length exceeds buffer', u32Bytes([0, 0, 5], [1, 2, 3])],
    ['trailing bytes with child === 0', u32Bytes([0, 0, 1], [1, 2])],
    ['child offset mismatches 12 + payloadSize', u32Bytes([0, 16, 0, 0, 0, 0])],
    ['child offset equals nodeEnd (no child data)', u32Bytes([0, 12, 0])],
    ['sibling offset smaller than header + payload', u32Bytes([8, 0, 0, 0, 0, 0])],
    ['sibling offset exceeds buffer', u32Bytes([64, 0, 0])],
    ['sibling offset points at exact buffer end', u32Bytes([12, 0, 0])],
    ['u32 overflow payload length', u32Bytes([0, 0, 0xffffffff])],
    ['u32 overflow sibling offset', u32Bytes([0xffffffff, 0, 0])],
    ['truncated nested child node', u32Bytes([0, 12, 0], [1, 2, 3, 4])],
  ];

  for (let i = 0; i < malformedTrees.length; i++) {
    const [label, bytes] = malformedTrees[i];
    const entry = 0x2000 + i;
    file.write(entry, bytes);
    assert.deepEqual(
      await call(0x240, [handle, entry, 0]),
      { control: 1, value: 1 },
      `0x240 should accept raw bytes for: ${label}`,
    );
    assert.throws(
      () => call(0x2b1, [handle, entry, 0]),
      /Malformed CSS task tree/,
      `0x2b1 should reject malformed tree: ${label}`,
    );
  }
});

test('nativePersistence enforces arity, profile gating, routing context, and u32 entry-zero bounds', () => {
  const handles = new NativeHandles();
  const file = new NativeGlobalFile();
  file.write(0xd, Uint8Array.of(1, 2, 3));
  const handle = handles.add('global-file', file);
  const profile = 'sdk-4.01-engine-2.6.1.74';

  // Unprofiled direct calls return undefined.
  assert.equal(nativePersistence(0x240, [handle, 0xd, 0], null, { handles }), undefined);
  assert.equal(nativePersistence(0x2b1, [handle, 0xd, 0], null, { handles }), undefined);

  // Wrong arity throws explicit argument-count error on profiled calls.
  for (const id of [0x240, 0x2b0, 0x2b1]) {
    for (const badArgs of [[], [handle, 0xd], [handle, 0xd, 0, 99]]) {
      assert.throws(
        () => nativePersistence(id, badArgs, null, { handles, profile }),
        /expects 3 arguments/,
      );
    }
  }

  // Missing task routing context fails closed when record exists (or on 0x2b0 write).
  assert.throws(
    () => nativePersistence(0x240, [handle, 0xd, 0], null, { handles, profile }),
    /task routing context/,
  );
  assert.throws(
    () => nativePersistence(0x2b0, [handle, 0xd, 0], null, { handles, profile }),
    /task routing context/,
  );

  // Entry wrapping to u32 zero fails closed as unwritten record zero.
  assert.throws(
    () => nativePersistence(0x240, [handle, 0x100000000, 0], null, { handles, profile }),
    /unwritten CSS record zero/,
  );

  // Null handle or missing non-zero entry succeeds without needing a world router.
  assert.deepEqual(nativePersistence(0x240, [0, 0xd, 0], null, { handles, profile }), {
    control: 1,
    value: 0,
  });
  assert.deepEqual(nativePersistence(0x2b1, [handle, 0x99, 0], null, { handles, profile }), {
    control: 1,
    value: 0,
  });
});
