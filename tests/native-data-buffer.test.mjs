// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { NativeBufferMemory, NativeBufferAllocationError } from '../src/native/buffer-memory.mjs';
import {
  nativeDataBuffer,
  NativeDataBuffers,
  NATIVE_DATA_BUFFER_LAYOUTS,
} from '../oracle/data-buffer.mjs';
import { NativeEngineProcess, NATIVE_ENGINE_IMAGES } from '../oracle/engine-process.mjs';
import {
  dataBufferFixture,
  dataBufferPayload,
  runDataBufferCase,
} from './fixtures/data-buffer-fixture.mjs';

const profile = 'nekopara-vol3-engine-2.6.1.76';
for (const [profile, variable] of [
  ['sdk-4.01-engine-2.6.1.74', 'CATSYSTEM2_SDK_EXE'],
  ['nekopara-vol3-engine-2.6.1.76', 'CATSYSTEM2_ENGINE_EXE'],
])
  test(
    `${profile} original heap release and data-buffer release share allocation ownership`,
    {
      skip: !process.env[variable],
    },
    async () => {
      const engine = await NativeEngineProcess.open({
          profile,
          bytes: new Uint8Array(await fs.readFile(process.env[variable])),
        }),
        p = engine.process,
        buffers = new NativeDataBuffers(engine),
        heap = engine.kernel.heaps.get(p.load(NATIVE_ENGINE_IMAGES[profile].heap)),
        release = NATIVE_DATA_BUFFER_LAYOUTS[profile].heapRelease;
      try {
        for (const size of [0, 1, 8, 33, 1024]) {
          const data = buffers.allocateData(size);
          assert.equal(heap.blocks.has(data - 4), true);
          assert.equal(p.allocations.get(data - 4), size + 4);
          p.store(data - 4, 2);
          await engine.call(release, [data]);
          assert.equal(p.load(data - 4), 1);
          assert.equal(heap.blocks.has(data - 4), true);
          buffers.releaseData(data);
          assert.equal(p.allocations.has(data - 4), false);
          assert.equal(heap.blocks.has(data - 4), false);
          const other = buffers.allocateData(size);
          await engine.call(release, [other]);
          assert.equal(p.allocations.has(other - 4), false);
          assert.equal(heap.blocks.has(other - 4), false);
        }
      } finally {
        await engine.close();
      }
    },
  );
test('data-buffer ownership and allocation match original engine scalar evidence', async () => {
  const golden = JSON.parse(
    await fs.readFile(new URL('./fixtures/data-buffer-golden.json', import.meta.url)),
  );
  for (const entry of golden.cases)
    assert.deepEqual(
      await runDataBufferCase(profile, entry.case),
      entry.result,
      JSON.stringify(entry.case),
    );
});

test('data-buffer descriptor references and heap references have separate lifetimes', () => {
  const { buffers, process: p, handles } = dataBufferFixture(profile),
    pointer = buffers.createPointer(dataBufferPayload(33)),
    data = p.load(pointer),
    first = buffers.handle(pointer, { owner: 11 }),
    second = buffers.alias(first, { owner: 12 });
  assert.equal(p.load(pointer + 12), 2);
  assert.equal(p.load(data - 4), 1);
  buffers.release(first);
  assert.equal(buffers.pointer(second), pointer);
  assert.equal(p.load(pointer + 12), 1);
  assert.equal(p.load(data - 4), 1);
  assert.throws(() => handles.get(first, 'image-data'), /released/);
  buffers.release(second);
  assert.equal(p.allocations.has(pointer), false);
  assert.equal(p.allocations.has(data - 4), false);
  assert.throws(() => buffers.pointer(second), /released/);
});

test('borrowed buffers preserve their external allocation and clear only the descriptor', () => {
  const { buffers, process: p } = dataBufferFixture(profile),
    external = p.allocate(19),
    bytes = dataBufferPayload(19),
    pointer = buffers.wrapPointer(external, bytes.length);
  p.write(external, bytes);
  assert.deepEqual(buffers.data(pointer), bytes);
  buffers.releasePointer(pointer);
  assert.equal(p.allocations.has(pointer), false);
  assert.equal(p.allocations.has(external), true);
  assert.deepEqual(p.read(external, bytes.length), bytes);
});

test('original font ownership can invalidate a handle without creating a copied resource', () => {
  const { buffers, process: p } = dataBufferFixture(profile),
    pointer = buffers.createPointer(Uint8Array.of(1, 2, 3)),
    handle = buffers.handle(pointer);
  // The original font setter takes this reference without incrementing it.
  assert.equal(buffers.pointer(handle), pointer);
  assert.equal(p.load(pointer + 12), 1);
  buffers.releasePointer(pointer);
  assert.throws(() => buffers.pointer(handle), /released native data-buffer pointer/);
});

test('fresh restore retains one guest allocation shared by several opaque handles', () => {
  const before = dataBufferFixture(profile),
    pointer = before.buffers.createPointer(dataBufferPayload(260)),
    first = before.buffers.handle(pointer),
    second = before.buffers.alias(first),
    state = {
      process: before.process.snapshot(),
      handles: before.handles.snapshot(),
      buffers: before.buffers.snapshot(),
    },
    after = dataBufferFixture(profile);
  after.process.restore(state.process);
  after.handles.restore(state.handles);
  after.buffers.restore(state.buffers);
  assert.equal(after.buffers.pointer(first), after.buffers.pointer(second));
  assert.equal(after.process.load(pointer + 12), 2);
  after.buffers.release(first);
  assert.deepEqual(after.buffers.data(after.buffers.pointer(second)), dataBufferPayload(260));
  after.buffers.release(second);
  assert.equal(after.process.allocations.size, 0);
});

test('KCS image-data loading and release use the mounted image category and explicit replies', async () => {
  const reads = [],
    { buffers } = dataBufferFixture(profile, {
      read: async (name, category) => {
        reads.push([name, category]);
        return dataBufferPayload(9);
      },
    }),
    services = { dataBuffers: () => buffers, format: () => 'authored_日本語', owner: 22 },
    loaded = await nativeDataBuffer(0x16d, [0], {}, services);
  assert.equal(loaded.control, 1);
  assert.deepEqual(reads, [
    ['authored_日本語', 'image'],
    ['authored_日本語', 'image'],
  ]);
  assert.deepEqual(await nativeDataBuffer(0x16e, [loaded.value], {}, services), { control: 2 });
  assert.deepEqual(await nativeDataBuffer(0x16e, [0], {}, services), { control: 2 });
  assert.equal(await nativeDataBuffer(0x16f, [], {}, services), undefined);
  assert.equal(await nativeDataBuffer(0x16d, [0], {}, {}), undefined);
  await assert.rejects(nativeDataBuffer(0x16d, [], {}, services), /expects 1 arguments/);
});

test('metadata queries preserve null-handle output and distinguish file-header initialization', async () => {
  const {
      buffers,
      engine,
      process: p,
    } = dataBufferFixture(profile, {
      read: async (name) => (name === 'present' ? Uint8Array.of(1, 2, 3) : null),
    }),
    data = buffers.handle(buffers.createPointer(Uint8Array.of(1, 2, 3))),
    memory = new Uint8Array(64).fill(0xa5),
    machine = {
      bytes(address, size) {
        if (address < 0 || address + size > memory.length) throw new RangeError('Unmapped pointer');
        return memory.subarray(address, address + size);
      },
    },
    services = { dataBuffers: () => buffers, format: () => 'present' };
  engine.call = async (_address, args) => {
    p.store(args[1] + 8, 44);
    return 0;
  };
  const untouched = [...memory];
  assert.deepEqual(await nativeDataBuffer(0x170, [0, 0, 0], machine, services), {
    control: 1,
    value: 0,
  });
  assert.deepEqual([...memory], untouched);
  assert.deepEqual(await nativeDataBuffer(0x170, [data, 0, 0xffffffff], machine, services), {
    control: 1,
    value: 0,
  });
  assert.deepEqual([...memory], untouched);
  await nativeDataBuffer(0x170, [data, 17, 0], machine, services);
  assert.deepEqual([...memory.subarray(0, 36)], [...new Uint8Array(8), 44, ...new Uint8Array(27)]);
  assert.equal(memory[36], 0xa5);
  memory.fill(0xa5);
  await nativeDataBuffer(0x177, [1, 0], machine, services);
  assert.deepEqual([...memory.subarray(0, 8)], new Array(8).fill(0xa5));
  assert.equal(memory[8], 44);
  assert.deepEqual([...memory.subarray(12)], new Array(52).fill(0xa5));
  memory.fill(0xa5);
  await nativeDataBuffer(0x177, [1, 0], machine, { ...services, format: () => 'missing' });
  assert.deepEqual([...memory], untouched);
  assert.deepEqual(
    await nativeDataBuffer(0x177, [1, 0xffffffff], machine, {
      ...services,
      format: () => 'missing',
    }),
    { control: 1, value: 0 },
  );
  buffers.release(data);
});

test('bitmap decoding transfers its original wrapper and rolls back a rejected import', async () => {
  const closed = [],
    imported = [],
    services = {
      dataBuffers: () => ({
        pointer: (handle) => handle + 100,
        decodeBitmapPointer: async (pointer, selector) => pointer + selector,
        releaseBitmapPointer: async (pointer) => closed.push(pointer),
      }),
      owner: 28,
      importNativeBitmap: async (...args) => {
        imported.push(args);
        return 712;
      },
    };
  assert.deepEqual(await nativeDataBuffer(0x16c, [1, 9], {}, services), { control: 1, value: 712 });
  assert.deepEqual(imported, [[110, 28, { rowOrder: 'bottom-up' }]]);
  assert.deepEqual(closed, []);
  await assert.rejects(
    nativeDataBuffer(
      0x16c,
      [1, 9],
      {},
      {
        ...services,
        importNativeBitmap: () => {
          throw new Error('import failed');
        },
      },
    ),
    /import failed/,
  );
  assert.deepEqual(closed, [110]);
  assert.deepEqual(await nativeDataBuffer(0x16c, [0, 9], {}, services), { control: 1, value: 0 });
});

test('ordinary buffer memory borrows one live VM region and checkpoints only its source reference', () => {
  let bytes = Uint8Array.from({ length: 33 }, (_, i) => i);
  const ref = { kind: 'vm', taskID: 7, memoryID: 19, length: bytes.length },
    memory = new NativeBufferMemory({
      resolveReference: (source) => {
        assert.deepEqual(source, ref);
        return bytes;
      },
    }),
    owned = memory.allocate(9),
    address = memory.borrow(ref);
  memory.write(owned, Uint8Array.of(9, 8, 7));
  assert.equal(memory.borrow({ ...ref }), address);
  memory.store(address + 4, 0xf1234567);
  assert.equal(new DataView(bytes.buffer).getUint32(4, true), 0xf1234567);
  bytes[12] = 99;
  assert.equal(memory.read(address + 12, 1)[0], 99);
  assert.equal(memory.allocations.size, 1);
  const state = structuredClone(memory.snapshot());
  assert.deepEqual(state.regions.find(([at]) => at === address)[1], ref);
  assert.ok(state.regions.find(([at]) => at === owned)[1] instanceof Uint8Array);
  assert.throws(() => memory.free(address), /interpreter owner/);
  assert.throws(() => memory.borrow({ ...ref, memoryID: 20 }), /./);
  const freshBytes = bytes.slice(),
    fresh = new NativeBufferMemory({ resolveReference: () => freshBytes });
  fresh.restore(state);
  fresh.store(address, 0x87654321);
  assert.equal(new DataView(freshBytes.buffer).getUint32(0, true), 0x87654321);
  assert.notEqual(memory.load(address), 0x87654321);
  memory.releaseReferences(ref.taskID);
  assert.equal(memory.contains(address), false);
  assert.equal(memory.contains(owned), true);
  assert.equal(bytes[12], 99);
  bytes = new Uint8Array(bytes);
  assert.equal(fresh.contains(address), true);
  assert.throws(
    () => fresh.restore({ ...state, regions: [...state.regions, state.regions[0]] }),
    /Overlapping/,
  );
  assert.equal(fresh.load(address), 0x87654321);
  fresh.releaseReferences(ref.taskID);
  assert.equal(fresh.allocations.size, 1);
});

test('a borrowed VM region cannot impersonate an owned data-buffer descriptor', async () => {
  const { NativeDataBuffers: OrdinaryBuffers } = await import('../src/native/data-buffer.mjs'),
    { NativeHandles } = await import('../src/native/handles.mjs'),
    bytes = Uint8Array.of(...Array(20).fill(7)),
    memory = new NativeBufferMemory({ resolveReference: () => bytes }),
    address = memory.borrow({ kind: 'vm', taskID: 7, memoryID: 19, length: 20 }),
    buffers = new OrdinaryBuffers({ memory, handles: new NativeHandles() });
  assert.throws(() => buffers.adoptPointer(address), /actual 20-byte allocation/);
  assert.equal(memory.allocations.has(address), false);
  const pointer = buffers.wrapPointer(address, bytes.length);
  assert.deepEqual(buffers.data(pointer), bytes);
  buffers.releasePointer(pointer);
  assert.equal(memory.contains(address), true);
  memory.releaseReferences(7);
  assert.equal(memory.contains(address), false);
  assert.equal(memory.allocations.size, 0);
  assert.equal(bytes[0], 7);
});

test('buffer address-space exhaustion is typed, leaves state intact and permits release and cold reuse without large storage', () => {
  const first = new NativeBufferMemory();
  first.next = 0x7fffffe0;
  const one = first.allocate(8),
    two = first.allocate(8);
  first.write(one, Uint8Array.of(1, 2, 3));
  first.write(two, Uint8Array.of(4, 5, 6));
  const state = structuredClone(first.snapshot());
  assert.throws(() => first.allocate(8), NativeBufferAllocationError);
  assert.throws(() => first.allocate(0x10000001), NativeBufferAllocationError);
  assert.deepEqual(first.snapshot(), state);
  assert.throws(() => first.allocate(-1), RangeError);
  const fresh = new NativeBufferMemory();
  fresh.restore(state);
  fresh.free(one);
  assert.equal(fresh.allocate(8), one);
  assert.deepEqual(fresh.read(two, 3), Uint8Array.of(4, 5, 6));
  assert.deepEqual(first.read(one, 3), Uint8Array.of(1, 2, 3));
  fresh.free(one);
  fresh.free(two);
  assert.equal(fresh.allocations.size, 0);
});

test('borrowed buffer regions retain reference identity across bounded exhaustion and cold restore', () => {
  const regions = new Map([
      [7, new Uint8Array(8)],
      [8, new Uint8Array(8)],
    ]),
    reference = (taskID) => ({ kind: 'vm', taskID, memoryID: 19, length: 8 }),
    make = () => new NativeBufferMemory({ resolveReference: (ref) => regions.get(ref.taskID) }),
    first = make();
  first.next = 0x7fffffe0;
  const borrowed = first.borrow(reference(7)),
    owned = first.allocate(8);
  assert.equal(first.borrow(reference(7)), borrowed);
  assert.throws(() => first.borrow(reference(8)), NativeBufferAllocationError);
  const fresh = make();
  fresh.restore(structuredClone(first.snapshot()));
  assert.throws(() => fresh.free(borrowed), /interpreter owner/);
  fresh.free(owned);
  const second = fresh.borrow(reference(8));
  assert.equal(second, owned);
  fresh.store(second, 0x12345678);
  assert.equal(new DataView(regions.get(8).buffer).getUint32(0, true), 0x12345678);
  fresh.releaseReferences(7);
  fresh.releaseReferences(8);
  assert.equal(fresh.regions.size, 0);
  assert.equal(first.contains(borrowed), true);
});

test('only a storage allocation RangeError after valid parameters becomes an allocation failure', () => {
  const memory = new NativeBufferMemory(),
    original = globalThis.Uint8Array,
    failure = new RangeError('authored storage allocation failure');
  let called = 0,
    cause = failure;
  globalThis.Uint8Array = class {
    constructor() {
      called++;
      throw cause;
    }
  };
  try {
    assert.throws(() => memory.allocate(-1), RangeError);
    assert.equal(called, 0);
    assert.throws(
      () => memory.allocate(8),
      (error) => error instanceof NativeBufferAllocationError && error.cause === failure,
    );
    assert.equal(called, 1);
    cause = new Error('authored non-allocation failure');
    assert.throws(
      () => memory.allocate(8),
      (error) => error === cause,
    );
    assert.equal(called, 2);
  } finally {
    globalThis.Uint8Array = original;
  }
  assert.equal(memory.next, 0x30000000);
  assert.equal(memory.regions.size, 0);
  const pointer = memory.allocate(8);
  assert.equal(pointer, 0x30000000);
});

test('NativeDataBuffers caches decoded HG3 images per pointer and invalidates on clear, release and restore', async () => {
  const { NativeDataBuffers: RuntimeDataBuffers } = await import('../src/native/data-buffer.mjs');
  const { hg3 } = await import('./helpers.mjs');
  const buffers = new RuntimeDataBuffers(),
    imgA = hg3(
      2,
      2,
      Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 1, 2, 3, 255]),
    ),
    imgB = hg3(2, 2, Uint8Array.from([9, 8, 7, 255, 6, 5, 4, 255, 3, 2, 1, 255, 10, 20, 30, 255])),
    pointer = buffers.createPointer(imgA);
  const first = await buffers.decodeImage(pointer, 0),
    second = await buffers.decodeImage(pointer, 0);
  assert.strictEqual(second.image, first.image);
  assert.strictEqual(second.frame, first.frame);
  const snap = buffers.snapshot();
  buffers.clearPointer(pointer);
  assert.equal(await buffers.decodeImage(pointer, 0), null);
  const addr = buffers.allocatePointer(pointer, imgB.length);
  buffers.process.write(addr, imgB);
  const replaced = await buffers.decodeImage(pointer, 0);
  assert.notStrictEqual(replaced.image, first.image);
  assert.equal(replaced.frame.rgba[0], 9);
  buffers.restore(snap);
  const restored = await buffers.decodeImage(pointer, 0);
  assert.notStrictEqual(restored.image, replaced.image);
  assert.equal(restored.frame.rgba[0], 255);
  buffers.releasePointer(pointer);

  // Borrowed VM regions must not serve stale cached images if backing bytes mutate in place.
  const backing = new Uint8Array(Math.max(imgA.length, imgB.length));
  backing.set(imgA);
  const borrowedMemory = new NativeBufferMemory({ resolveReference: () => backing }),
    borrowedAddress = borrowedMemory.borrow({
      kind: 'vm',
      taskID: 1,
      memoryID: 1,
      length: backing.length,
    }),
    borrowedBuffers = new RuntimeDataBuffers({ memory: borrowedMemory }),
    borrowedPointer = borrowedBuffers.wrapPointer(borrowedAddress, backing.length, {
      borrowed: true,
    });
  assert.equal((await borrowedBuffers.decodeImage(borrowedPointer, 0)).frame.rgba[0], 255);
  backing.fill(0);
  backing.set(imgB);
  assert.equal((await borrowedBuffers.decodeImage(borrowedPointer, 0)).frame.rgba[0], 9);
  borrowedBuffers.releasePointer(borrowedPointer);
});
