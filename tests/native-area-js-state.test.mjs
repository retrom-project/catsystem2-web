// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import {
  authoredAreaBitmaps,
  areaPixelParameters,
  recordAreaUploads,
} from './fixtures/area-effect-cases.mjs';
import { NativeGraphicsPacket } from '../src/native/graphics-task.mjs';
import { floatBits } from '../src/kcs.mjs';
import { nativeABI } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { blendAreaPixels } from '../src/native/area-effect-pixels.mjs';
import { kcsProgram } from './helpers.mjs';

test('2.6.1.67 KCS retains and advances the owned area crossfade', async (t) => {
  const profile = 'bokutomo-engine-2.6.1.67',
    target = [0x13, 80],
    call = (id, argv, result) => [
      ...argv.map((word) => [37, word]),
      [43, id, argv.length * 4],
      ...(result === undefined ? [] : [[38, result]]),
    ],
    program = (...calls) =>
      kcsProgram([[37, 0x29ff8620], ...calls.flatMap((args) => call(...args)), [59]]),
    world = await dataWorld(profile, {
      'area-initialize.kcs': program([196, [target, 128]], [200, [target], 88]),
      'area-start.kcs': program([197, [target]], [200, [target], 88]),
      'area-finish.kcs': program([203, [target]], [200, [target], 88]),
      'area-stop.kcs': program([198, [target]], [200, [target], 88]),
    });
  t.after(() => world.close({ flushFiles: false }));
  for (const [raw, canonical] of [
    [246, 257],
    [247, 258],
    [248, 259],
    [250, 261],
    [264, 275],
  ]) {
    assert.equal(mapABIMessage(profile, 'area', 'raw', canonical), raw);
    assert.equal(mapABIMessage(profile, 'area', 'canonical', raw), canonical);
  }
  const parent = world.main.id,
    id = await world.objects.create({ kind: 27, parent }),
    area = world.areaEffects.tasks.get(id),
    images = world.graphics.images,
    uploads = recordAreaUploads(world),
    handles = [images.create(2, 1, parent), images.create(2, 1, parent)],
    params = areaPixelParameters({ kind: 27, duration: 4, extent: [2, 1] }, handles),
    run = async (name) => {
      const task = await world.spawnScript(name, { parent, initialExecute: false }),
        m = task.machine,
        floor = m.sp;
      m.store(80, world.nativeTaskID(id));
      params.forEach((word, index) => m.store(128 + index * 4, word));
      await world.runtime.scheduler.execute(task);
      assert.equal(m.sp, floor + 4);
      assert.equal(m.load(floor), 0x29ff8620);
      return m.load(88);
    };
  await images.get(handles[0]).fill(0, 0, 2, 1, 0xff002040);
  await images.get(handles[1]).fill(0, 0, 2, 1, 0xff6480c0);
  assert.equal(await run('area-initialize.kcs'), 0);
  assert.deepEqual(area.state.params, params);
  assert.equal(await run('area-start.kcs'), 1);
  area.record.effectiveFrame = area.state.start + 2;
  await area.drawTick();
  assert.deepEqual(uploads.at(-1)?.pixels, [50, 80, 128, 255, 50, 80, 128, 255]);
  assert.equal(await run('area-finish.kcs'), 0);
  assert.deepEqual(uploads.at(-1)?.pixels, [100, 128, 192, 255, 100, 128, 192, 255]);
  assert.equal(await run('area-start.kcs'), 1);
  assert.equal(await run('area-stop.kcs'), 0);
  assert.deepEqual([area.state.source, area.state.destination], handles);
  const work = area.state.work;
  await world.objects.release(id);
  assert.equal(world.runtime.handles.records.has(work), false);
  assert.ok(handles.every((handle) => world.runtime.handles.records.has(handle)));
});

test('2.6.1.23 area natives start and finish an owned bitmap wipe', async (t) => {
  const world = await dataWorld('grisaia-jp-engine-2.6.1.23');
  t.after(() => world.close());
  const { machine } = world.main,
    call = (id, args) => world.runtime.native('main', id, args, machine, world.main),
    handles = await authoredAreaBitmaps(world),
    taskID = await world.objects.create({ kind: 26, parent: world.root }),
    nativeID = world.nativeTaskID(taskID),
    area = world.areaEffects.tasks.get(taskID),
    params = areaPixelParameters({ kind: 26, duration: 4 }, handles);
  assert.equal(params.length, 14);
  params.forEach((value, index) => machine.store(128 + 4 * index, value));
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 0 });
  assert.deepEqual(await call(196, [nativeID, 128]), { control: 2 });
  assert.deepEqual(area.state.params, params);
  assert.ok(area.state.initialized);
  await world.graphics.ensureVRAM(world.game.width, world.game.height);
  assert.deepEqual(await call(197, [nativeID]), { control: 2 });
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 1 });
  await world.tick();
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 1 });
  assert.deepEqual(await call(203, [nativeID]), { control: 2 });
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 0 });
  await assert.rejects(call(200, [0x12345678]), /Area effect query did not write/);
  assert.deepEqual([...machine.bytes(128, 56)], [...new NativeGraphicsPacket(params).bytes(0, 56)]);
});

test('2.6.1.23 KCS changes the live Raster packet without rebinding its graph or clock', async (t) => {
  const profile = 'grisaia-jp-engine-2.6.1.23',
    canary = 0x29ff8631,
    argv = [80, 84, 88],
    program = kcsProgram([
      [37, canary],
      ...argv.map((word) => [37, [0x13, word]]),
      [43, 201, 12],
      [59],
    ]),
    world = await dataWorld(profile, { 'area-update.kcs': program });
  t.after(() => world.close({ flushFiles: false }));
  const call = (id, args) => world.runtime.native('main', id, args, world.main.machine, world.main),
    parent = world.main.id,
    graphOwner = await world.objects.create({ kind: 2, parent }),
    rasterID = await world.objects.create({ kind: 18, parent }),
    hydroID = await world.objects.create({ kind: 25, parent }),
    foreignID = await world.objects.create({ kind: 6, parent }),
    area = world.areaEffects.tasks.get(rasterID),
    graph = world.nativeTaskID(graphOwner),
    raster = world.nativeTaskID(rasterID),
    hydro = world.nativeTaskID(hydroID),
    foreign = world.nativeTaskID(foreignID),
    store = (machine, at, words) => words.forEach((word, i) => machine.store(at + i * 4, word)),
    update = async (target, selector, pointer, params) => {
      const task = await world.spawnScript('area-update.kcs', { parent, initialExecute: false }),
        machine = task.machine,
        floor = machine.sp;
      store(machine, 80, [target, selector, pointer]);
      if (params) store(machine, pointer, params);
      const before = params && machine.bytes(pointer, 20).slice();
      await world.runtime.scheduler.execute(task);
      assert.equal(machine.sp, floor + 4);
      assert.equal(machine.load(floor), canary);
      if (before) assert.deepEqual(machine.bytes(pointer, 20), before);
    };
  assert.equal(mapABIMessage(profile, 'area', 'raw', 264), 238);
  assert.equal(mapABIMessage(profile, 'area', 'raw', 273), 247);
  await world.sendEngine(graphOwner, parent, 41, 0, 0, {
    payload: new NativeGraphicsPacket([...[0, 0, 0, 24, 18, 0, 0].map(floatBits), 0xffffffff]),
  });
  const renderGraph = world.graphics.tasks.get(graphOwner).graph,
    firstPacket = [graph, 1, ...[3.25, 8.5, 14].map(floatBits)],
    updatePacket = [0xffb87316, 0x80000000, ...[7.125, 3.75, 35.625].map(floatBits)];
  store(world.main.machine, 128, firstPacket);
  assert.deepEqual(await call(196, [raster, 128]), { control: 2 });
  assert.deepEqual(await call(197, [raster]), { control: 2 });
  assert.equal(renderGraph.vertexEffectID, rasterID);
  const configuration = world.configuration.blocks[2],
    speed = new DataView(configuration.buffer, configuration.byteOffset, 4);
  speed.setUint32(0, 1, true);
  await world.tick();
  await world.tick();
  assert.equal(area.state.rasterElapsed, 2);
  const start = area.state.start,
    lastClock = area.state.lastClock;
  await update(raster, 0, 128, updatePacket);
  assert.deepEqual(area.state.params, [...firstPacket.slice(0, 2), ...updatePacket.slice(2)]);
  assert.equal(area.state.start, start);
  assert.equal(area.state.lastClock, lastClock);
  assert.equal(area.state.rasterElapsed, 2);
  assert.equal(renderGraph.vertexEffectID, rasterID);
  assert.deepEqual(await call(200, [raster]), { control: 1, value: 1 });
  await world.tick();
  assert.equal(area.state.rasterElapsed, 0);
  const [vertex] = world.graphics.effectVertices(renderGraph, [{ x: 8.5, y: 0, z: -8, w: 1 }], 0);
  assert.deepEqual(vertex, { x: 8.5, y: 0, z: -8, w: 1 });
  const unchanged = area.snapshot();
  await update(raster, 0xffffffff, 0xffffffff);
  await update(hydro, 0, 0x7eeeeeb2);
  await update(foreign, 0, 0xffffffff);
  assert.deepEqual(area.snapshot(), unchanged);
  await assert.rejects(update(0x6eeeabce, 0, 0xffffffff), /Area effect query did not write/);
  await assert.rejects(
    update(raster, 0, 0xffffffff),
    /Area geometry initializer has no translated packet/,
  );
  await assert.rejects(update(raster, 0, 0x7eeeeeb2), /KCS memory/);
  assert.deepEqual(area.snapshot(), unchanged);
  const converted = [graph, 0x80000002, 0x80000001, 2, 3];
  store(world.main.machine, 128, converted);
  assert.deepEqual(await call(196, [raster, 128]), { control: 2 });
  await update(raster, 0, 0x80000040, [0x885005a4, 1, 0x80000001, 2, 3]);
  assert.equal(area.state.geometry.mode, 2);
  assert.deepEqual(
    [area.state.geometry.amplitude, area.state.geometry.frequency, area.state.geometry.period].map(
      floatBits,
    ),
    [0x80000001, 0x7f800000, 3],
  );
  await world.objects.release(rasterID);
  assert.equal(renderGraph.vertexEffectID, undefined);
});

async function checkPositionedWipe(t, kind, maskedPixels) {
  const world = await dataWorld('grisaia-jp-engine-2.6.1.23');
  t.after(() => world.close());
  const { machine } = world.main,
    call = (id, args) => world.runtime.native('main', id, args, machine, world.main),
    images = world.graphics.images,
    task = await world.objects.create({ kind, parent: world.root }),
    nativeID = world.nativeTaskID(task),
    area = world.areaEffects.tasks.get(task),
    handles = [
      [6, 4],
      [4, 3],
      [3, 3],
    ].map(([w, h]) => images.create(w, h, world.main.id)),
    [source, destination, mask] = handles.map((handle) => images.get(handle)),
    [from, to, stencil] = await Promise.all(
      [source, destination, mask].map((image) => image.pixels()),
    ),
    uploads = recordAreaUploads(world),
    clippedUpload = kind !== 26,
    offset = [4, 3],
    fullRegion = [0, 0, 4, 3],
    at = (image, x, y) => ((image.height - y - 1) * image.width + x) * 4;
  for (let i = 0; i < from.length; i += 4) from.set([40, 100, 200, 255], i);
  for (let i = 0; i < to.length; i += 4) to.set([180, 60, 80, 200], i);
  from.set([70, 45, 31, 0], at(source, 2, 1));
  from.set([1, 2, 3, 0], at(source, 0, 0));
  from.set([11, 12, 13, 0], at(source, 5, 0));
  to.set([10, 30, 50, 128], at(destination, 2, 1));
  stencil[at(mask, 1, 0) + 2] = 128;
  stencil[at(mask, 0, 1) + 2] = 64;
  stencil[at(mask, 1, 1) + 2] = 255;
  const params = areaPixelParameters(
    { kind, duration: 4, extent: [19, 22], maskOrigin: [2, 1] },
    handles,
  );
  params.forEach((value, i) => machine.store(128 + i * 4, value));
  assert.deepEqual(await call(196, [nativeID, 128]), { control: 2 });
  assert.deepEqual([area.state.width, area.state.height], [4, 3]);
  assert.deepEqual([area.state.blendWidth, area.state.blendHeight], [2, 2]);
  assert.deepEqual(
    [...from.slice(at(source, 0, 0), at(source, 0, 0) + 4)],
    kind === 29 ? [1, 2, 3, 0] : [180, 60, 80, 0],
  );
  assert.deepEqual([...from.slice(at(source, 5, 0), at(source, 5, 0) + 4)], [11, 12, 13, 0]);
  assert.deepEqual(await call(197, [nativeID]), { control: 2 });
  area.record.effectiveFrame = area.state.start + (area.record.pausedFrames ?? 0) + 2;
  await area.drawTick();
  assert.deepEqual(uploads, [
    {
      width: 4,
      height: 3,
      offset,
      region: clippedUpload ? [2, 1, 4, 3] : fullRegion,
      pixels: Array.from({ length: 12 }, (_, i) => maskedPixels[i] ?? [0, 0, 0, 0]).flat(),
    },
  ]);
  const end = kind === 30 ? 6 : 4,
    finalPixels = Array.from({ length: 12 }, (_, i) =>
      i === 6 ? [10, 30, 50, 128] : [180, 60, 80, 200],
    ).flat();
  area.record.effectiveFrame = area.state.start + (area.record.pausedFrames ?? 0) + end - 1;
  await area.drawTick();
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 1 });
  area.record.effectiveFrame++;
  await area.drawTick();
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 0 });
  assert.deepEqual(area.state.maskOrigin, [0, 0]);
  assert.deepEqual(uploads[2], {
    width: 4,
    height: 3,
    offset,
    region: fullRegion,
    pixels: finalPixels,
  });
  await call(196, [nativeID, 128]);
  await call(197, [nativeID]);
  assert.deepEqual(await call(203, [nativeID]), { control: 2 });
  assert.deepEqual(await call(200, [nativeID]), { control: 1, value: 0 });
  assert.deepEqual(uploads[3], {
    width: 4,
    height: 3,
    offset: clippedUpload ? [6, 4] : offset,
    region: fullRegion,
    pixels: finalPixels,
  });
}

test('2.6.1.23 places the mask of a blended wipe within the shared extent', (t) =>
  checkPositionedWipe(t, 26, {
    6: [10, 30, 50, 0],
    7: [110, 80, 140, 227],
    10: [75, 90, 170, 241],
    11: [179, 60, 80, 200],
  }));

test('2.6.1.23 threshold wipe publishes only the mask region, preserving source RGB', (t) =>
  checkPositionedWipe(t, 29, {
    6: [70, 45, 31, 0],
    7: [180, 60, 80, 200],
    10: [40, 100, 200, 255],
    11: [180, 60, 80, 200],
  }));

test('2.6.1.23 delayed wipe publishes the mask region through its full blend duration', (t) =>
  checkPositionedWipe(t, 30, {
    6: [10, 30, 50, 0],
    7: [40, 100, 200, 255],
    10: [40, 100, 200, 255],
    11: [180, 60, 80, 200],
  }));

for (const profile of ['sdk-4.01-engine-2.6.1.74', 'nekopara-vol3-engine-2.6.1.76']) {
  test(
    profile + ' JS area resources, empty receivers and opaque query identity survive fresh restore',
    async () => {
      const world = await dataWorld(profile);
      let fresh;
      try {
        const call = (w, id, args) => w.runtime.native('main', id, args, w.main.machine, w.main);
        const allocated = world.runtime.imageDataBuffers.process.allocations.size;
        for (const kind of [17, 21, 22, 23, 24, 25]) {
          const id = await world.objects.create({
              kind,
              parent: world.root,
              name: 'Empty receiver',
            }),
            native = world.nativeTaskID(id);
          const first = await call(world, 0xc8, [native]),
            second = await call(world, 0xc8, [native]);
          assert.equal(first.control, 1);
          assert.ok(first.value);
          assert.equal(first.value, second.value);
          await call(world, 0xc4, [native, 0xffffffff]);
          assert.equal(
            world.runtime.imageDataBuffers.process.allocations.size,
            allocated + 1,
            'one caller word, no scratch leak',
          );
          await world.objects.release(id);
        }
        const handles = await authoredAreaBitmaps(world),
          id = await world.objects.create({ kind: 27, parent: world.root, name: 'Owned CPU work' }),
          record = world.objects.objects.get(id),
          params = areaPixelParameters({ kind: 27 }, handles);
        await world.graphics.ensureVRAM(world.game.width, world.game.height);
        const baseline = world.runtime.handles.records.size;
        await world.sendEngine(id, world.root, 275, 0, 0, {
          payload: new NativeGraphicsPacket(params),
        });
        const work = record.implementation.state.work;
        assert.ok(work);
        await world.sendEngine(id, world.root, 257);
        await world.tick();
        fresh = await dataWorld(profile, {}, { initialize: false });
        await fresh.restore(structuredClone(world.snapshot()));
        assert.equal((await call(fresh, 0xc8, [fresh.nativeTaskID(id)])).value, 1);
        await world.tick();
        await fresh.tick();
        assert.deepEqual(
          await fresh.graphics.images.get(work).frame(),
          await world.graphics.images.get(work).frame(),
        );
        await world.objects.release(id);
        assert.equal(
          world.runtime.handles.records.size,
          baseline,
          'work bitmap/data are both released',
        );
        for (const handle of handles)
          assert.ok(world.graphics.images.get(handle), 'borrowed images stay live');
        await world.objects.release(world.main.id);
        assert.equal(
          world.runtime.imageDataBuffers.process.allocations.size,
          allocated,
          'opaque query identity freed with caller',
        );
      } finally {
        await fresh?.close();
        await world.close();
      }
    },
  );
  test(
    profile + ' Rain custom graph checkpoint preserves order, RNG and vertex state',
    async () => {
      const world = await dataWorld(profile);
      let fresh;
      try {
        const id = await world.objects.create({ kind: 19, parent: world.root, name: 'Rain' }),
          params = [
            ...[64, 16, 48].map(floatBits),
            300,
            ...[14, 7, 42].map(floatBits),
            4,
            4,
            0xff60c4f4,
          ];
        await world.sendEngine(id, world.root, 266, 0, 0, {
          payload: new NativeGraphicsPacket(params),
        });
        await world.sendEngine(id, world.root, 257);
        await world.tick();
        const rain = world.objects.objects.get(id).implementation,
          state = structuredClone(rain.state),
          random = world.random.snapshot(),
          calls = [];
        assert.equal(rain.rainGraph.queryDraw, undefined);
        assert.equal(rain.rainGraph.graph.callback, undefined);
        assert.equal(rain.rainGraph.graph.registrationEnabled, 'unverified');
        await rain.rainGraph.drawGPU(
          { drawGeometry: (...args) => calls.push(args) },
          { minimum: 0, maximum: 0 },
        );
        assert.equal(calls.length, 1, 'legacy draw has no new D6 range gate');
        assert.equal(calls[0][0].length, 4);
        assert.ok(calls[0][0].every((drop) => drop.vertices.length === 2));
        assert.equal(calls[0][2].context, world.graphics.d3dContext);
        assert.deepEqual(calls[0][2].lineViewport, [0, 0, world.game.width, world.game.height]);
        assert.deepEqual(rain.state, state);
        assert.deepEqual(world.random.snapshot(), random);
        fresh = await dataWorld(profile, {}, { initialize: false });
        await fresh.restore(structuredClone(world.snapshot()));
        assert.equal(fresh.graphics.renderSequence, world.graphics.renderSequence);
        const restoredRain = fresh.objects.objects.get(id).implementation;
        assert.equal(restoredRain.rainGraph.queryDraw, undefined);
        assert.equal(restoredRain.rainGraph.graph.registrationEnabled, 'unverified');
        await fresh.tick();
        await world.tick();
        assert.deepEqual(
          fresh.objects.objects.get(id).implementation.state,
          world.objects.objects.get(id).implementation.state,
        );
        assert.deepEqual(fresh.random.snapshot(), world.random.snapshot());
        if (nativeABI(profile).capabilities.effekseerTask) {
          const effectID = await world.objects.create({ kind: 61, parent: world.root });
          assert.equal(
            world.objects.objects.get(effectID).implementation.plane.graph.registrationEnabled,
            false,
            'the registered kind61 query opt-in retains its proven initial value',
          );
        }
        await fresh.objects.release(id);
        assert.equal(fresh.graphics.get(id), null);
      } finally {
        await fresh?.close();
        await world.close();
      }
    },
  );
}

test('modern and 2.6.1.67 AreaWipe accepts a smaller stencil placed at maskOrigin inside a larger source bitmap', async () => {
  for (const profile of [
    'bokutomo-engine-2.6.1.67',
    'sdk-4.01-engine-2.6.1.74',
    'nekopara-vol3-engine-2.6.1.76',
    'amakano2-engine-2.6.1.90',
  ]) {
    const world = await dataWorld(profile);
    try {
      const { machine } = world.main,
        call = (id, args) => world.runtime.native('main', id, args, machine, world.main),
        images = world.graphics.images,
        taskID = await world.objects.create({ kind: 26, parent: world.root }),
        nativeID = world.nativeTaskID(taskID),
        area = world.areaEffects.tasks.get(taskID),
        handles = [
          [12, 10],
          [16, 16],
          [8, 6],
        ].map(([w, h]) => images.create(w, h, world.main.id)),
        params = areaPixelParameters(
          { kind: 26, duration: 4, extent: [12, 10], maskOrigin: [2, 2] },
          handles,
        );
      params.forEach((value, i) => machine.store(128 + i * 4, value));
      assert.deepEqual(await call(196, [nativeID, 128]), { control: 2 });
      assert.equal(area.state.initialized, true);
      assert.deepEqual([area.state.width, area.state.height], [12, 10]);
      assert.deepEqual([area.state.blendWidth, area.state.blendHeight], [8, 6]);
      assert.deepEqual(await call(197, [nativeID]), { control: 2 });
      await area.drawTick();
      assert.deepEqual(await call(203, [nativeID]), { control: 2 });
    } finally {
      await world.close();
    }
  }
});

test('2.6.1.63 kind 27 area crossfade computes exact diffBounds, blends identically to full scan, and invalidates on VRAM change', async () => {
  const world = await dataWorld('rebellions-jp-engine-2.6.1.63');
  try {
    const { machine } = world.main,
      call = (id, args) => world.runtime.native('main', id, args, machine, world.main),
      images = world.graphics.images,
      src = images.create(8, 6, world.main.id),
      dst = images.create(8, 6, world.main.id),
      srcPixels = await images.get(src).pixels(),
      dstPixels = await images.get(dst).pixels();
    srcPixels.fill(40);
    for (let i = 3; i < srcPixels.length; i += 4) srcPixels[i] = 255;
    dstPixels.set(srcPixels);
    // Change a 2x2 sub-rectangle at logical (3, 2)..(4, 3).
    for (let y = 2; y <= 3; y++)
      for (let x = 3; x <= 4; x++) {
        const at = ((6 - 1 - y) * 8 + x) * 4;
        dstPixels.set([200, 120, 80, 255], at);
      }
    await images.get(src).changed();
    await images.get(dst).changed();
    const vram = await world.graphics.ensureVRAM(world.game.width, world.game.height);
    await vram.blit(images.get(src), {
      dx: 0,
      dy: 0,
      sx: 0,
      sy: 0,
      width: 8,
      height: 6,
      copy: true,
      flipY: true,
    });
    const taskID = await world.objects.create({ kind: 27, parent: world.root }),
      nativeID = world.nativeTaskID(taskID),
      area = world.areaEffects.tasks.get(taskID),
      params = [4, src, 0, 0, dst, 0, 0, 0, 0, 8, 6];
    params.forEach((value, i) => machine.store(128 + i * 4, value));
    await call(196, [nativeID, 128]);
    assert.deepEqual(area.diffBounds, [3, 2, 5, 4]);
    assert.equal(area.vramDiffOnly, true);
    await call(197, [nativeID]);
    area.record.effectiveFrame = area.state.start + 2;
    await area.drawTick();
    const vramBytes = await vram.pixels(),
      stride = vram.width * 4;
    // Unchanged pixel (0, 0) stays 40; changed pixel (3, 2) blends (40*128 + 200*128)>>8 = 120.
    assert.deepEqual([...vramBytes.subarray(0, 4)], [40, 40, 40, 255]);
    assert.deepEqual(
      [...vramBytes.subarray(2 * stride + 3 * 4, 2 * stride + 4 * 4)],
      [120, 80, 60, 255],
    );
    // Mutating VRAM externally invalidates vramDiffOnly on next tick.
    vramBytes.fill(0);
    await vram.changed();
    area.record.effectiveFrame = area.state.start + 4;
    await area.drawTick();
    assert.equal(area.vramDiffOnly, false);
    assert.deepEqual([...vramBytes.subarray(0, 4)], [40, 40, 40, 255]);
    assert.deepEqual(
      [...vramBytes.subarray(2 * stride + 3 * 4, 2 * stride + 4 * 4)],
      [200, 120, 80, 255],
    );
    // Re-initialize with vramDiffOnly active, then mutate destination outside diffBounds before finish().
    await vram.blit(images.get(src), {
      dx: 0,
      dy: 0,
      sx: 0,
      sy: 0,
      width: 8,
      height: 6,
      copy: true,
      flipY: true,
    });
    await call(196, [nativeID, 128]);
    assert.equal(area.vramDiffOnly, true);
    await call(197, [nativeID]);
    const topLeftAt = (6 - 1 - 0) * 8 * 4;
    dstPixels.set([10, 20, 30, 255], topLeftAt);
    await images.get(dst).changed();
    await call(203, [nativeID]);
    assert.equal(area.vramDiffOnly, false);
    assert.deepEqual([...(await vram.pixels()).subarray(0, 4)], [10, 20, 30, 255]);
  } finally {
    await world.close();
  }
});

test('blendAreaPixels aligned 32-bit SWAR fast paths match unaligned byte-by-byte output bit-for-bit', () => {
  const width = 17,
    height = 13,
    bytes = width * height * 4,
    fillPattern = (seed) => {
      const buf = new Uint8Array(bytes);
      for (let i = 0; i < bytes; i++) buf[i] = (i * seed + (i >> 2) * 37 + seed) & 255;
      return buf;
    },
    srcBytes = fillPattern(13),
    dstBytes = fillPattern(29),
    maskBytes = fillPattern(53),
    unalignedView = (data) => {
      const backing = new Uint8Array(data.length + 1);
      backing.set(data, 1);
      return backing.subarray(1);
    },
    srcUnaligned = unalignedView(srcBytes),
    dstUnaligned = unalignedView(dstBytes),
    maskUnaligned = unalignedView(maskBytes);

  for (const kind of [26, 27, 29, 30]) {
    for (const withMask of kind === 27 ? [false] : [false, true]) {
      for (const elapsed of [0, 1, 7, 15, 29, 30]) {
        const outAligned = new Uint8Array(bytes),
          outUnalignedBacking = new Uint8Array(bytes + 1),
          outUnaligned = outUnalignedBacking.subarray(1),
          common = {
            kind,
            sourceOrigin: [0, 0],
            destinationOrigin: [0, 0],
            maskOrigin: [0, 0],
            width,
            height,
            duration: 30,
            blendDuration: 12,
            elapsed,
            fadeIn: true,
            positionedWipeMask: false,
          };
        blendAreaPixels(
          {
            ...common,
            source: { width, height, rgba: srcBytes },
            destination: { width, height, rgba: dstBytes },
            mask: withMask ? { width, height, rgba: maskBytes } : null,
          },
          outAligned,
        );
        blendAreaPixels(
          {
            ...common,
            source: { width, height, rgba: srcUnaligned },
            destination: { width, height, rgba: dstUnaligned },
            mask: withMask ? { width, height, rgba: maskUnaligned } : null,
          },
          outUnaligned,
        );
        assert.deepEqual(
          outAligned,
          outUnaligned,
          `mismatch for kind=${kind} withMask=${withMask} elapsed=${elapsed}`,
        );
      }
    }
  }
});
