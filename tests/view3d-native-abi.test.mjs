// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  NativeView3D,
  View3DTask,
  installNativeView3D,
  NATIVE_VIEW3D_SLOT_IDS,
  VIEW3D_TASK_KIND,
  float32ToBits,
} from '../src/native/view3d.mjs';
import { VIEW3D_STATE_BLOCK_SIZE, packColorAABBGGRR } from '../src/view3d/scene.mjs';
import { NativeGlobalFile } from '../src/native/persistence.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { clearDynamicABIs, deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';
import { KCSMachine } from '../src/kcs/vm.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { initialMotionObject, motionVector, MOTION_ABI } from '../src/motion/abi.mjs';

function makeKXS(xmlText) {
  const raw = Buffer.from(xmlText, 'utf8');
  const comp = deflateSync(raw);
  const out = new Uint8Array(12 + comp.length);
  out.set([0x6b, 0x78, 0x73, 0x00], 0);
  const view = new DataView(out.buffer);
  view.setUint32(4, raw.length, true);
  view.setUint32(8, comp.length, true);
  out.set(comp, 12);
  return out;
}

const MINI_SCENE_XML = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA version="1.4.1">
  <library_materials>
    <material id="mat0" name="Mat0"/>
  </library_materials>
  <library_geometries>
    <geometry id="g0"><mesh>
      <source id="p0"><float_array count="9">0 0 0 1 0 0 0 1 0</float_array><technique_common><accessor count="3" stride="3"/></technique_common></source>
      <vertices id="v0"><input semantic="POSITION" source="#p0"/></vertices>
      <triangles count="1" material="sym0"><input semantic="VERTEX" source="#v0" offset="0"/><p>0 1 2</p></triangles>
    </mesh></geometry>
  </library_geometries>
  <library_cameras>
    <camera id="c0"><optics><technique_common><perspective><yfov>40</yfov><znear>0.01</znear><zfar>500</zfar></perspective></technique_common></optics></camera>
  </library_cameras>
  <library_visual_scenes>
    <visual_scene id="Stage" name="Stage">
      <node id="meshA" name="meshA">
        <translate sid="translate">0 0 0</translate>
        <instance_geometry url="#g0"><bind_material><technique_common><instance_material symbol="sym0" target="#mat0"/></technique_common></bind_material></instance_geometry>
      </node>
      <node id="cam01" name="cam01">
        <translate sid="translate">0 0 10</translate>
        <instance_camera url="#c0"/>
      </node>
    </visual_scene>
  </library_visual_scenes>
  <library_animations>
    <animation id="a0">
      <source id="t0"><float_array count="2">0 1</float_array></source>
      <source id="val0"><float_array count="6">0 0 0  5 0 0</float_array><technique_common><accessor count="2" stride="3"/></technique_common></source>
      <sampler id="meshA.translate-sampler"><input semantic="INPUT" source="#t0"/><input semantic="OUTPUT" source="#val0"/></sampler>
      <channel source="#meshA.translate-sampler" target="meshA/translate"/>
    </animation>
    <animation id="a1">
      <source id="tc0"><float_array count="2">0 1</float_array></source>
      <source id="vc0"><float_array count="2">40 60</float_array><technique_common><accessor count="2" stride="1"/></technique_common></source>
      <sampler id="c0.yfov-sampler"><input semantic="INPUT" source="#tc0"/><input semantic="OUTPUT" source="#vc0"/></sampler>
      <channel source="#c0.yfov-sampler" target="c0/yfov"/>
    </animation>
  </library_animations>
  <scene><instance_visual_scene url="#Stage"/></scene>
</COLLADA>`;

function createMockMemory() {
  const buf = new Uint8Array(16384);
  const view = new DataView(buf.buffer);
  let cursor = 64;
  return {
    buf,
    allocString(str) {
      const addr = cursor;
      for (let i = 0; i < str.length; i++) buf[cursor++] = str.charCodeAt(i);
      buf[cursor++] = 0;
      cursor = (cursor + 3) & ~3;
      return addr;
    },
    allocFloats(arr) {
      const addr = cursor;
      for (const f of arr) {
        view.setFloat32(cursor, f, true);
        cursor += 4;
      }
      return addr;
    },
    allocBytes(size) {
      const addr = cursor;
      cursor = (cursor + size + 3) & ~3;
      return addr;
    },
    region(address, size) {
      if (address < 0 || address + size > buf.length) throw new Error('unmapped');
      return [buf, address];
    },
    load(address) {
      return view.getUint32(address, true);
    },
    store(address, word) {
      view.setUint32(address, word >>> 0, true);
    },
    bytes(address, size) {
      return buf.subarray(address, address + size);
    },
    string(address) {
      let end = address;
      while (end < buf.length && buf[end] !== 0) end++;
      return new TextDecoder('ascii').decode(buf.subarray(address, end));
    },
  };
}

function createMockWorld({ kxsFiles = {}, messageBase = 0x12c } = {}) {
  const registeredKinds = new Map();
  const handlers = new Map();
  const objectsMap = new Map();
  const handleStore = new Map();
  let nextHandle = 1;
  const device = { status: 'ready', generation: 1 };

  const world = {
    profile: null,
    handles: {
      add(type, value) {
        const id = nextHandle++;
        handleStore.set(id, { type, value });
        return id;
      },
      get(id, type) {
        const entry = handleStore.get(id);
        if (!entry || entry.type !== type) throw new Error(`Invalid handle ${id} (${type})`);
        return entry.value;
      },
    },
    game: {
      async read(path) {
        const lower = path.toLowerCase();
        for (const [k, v] of Object.entries(kxsFiles)) {
          if (k.toLowerCase() === lower) return v;
        }
        return null;
      },
    },
    graphics: {
      device,
      virtualSize: () => [800, 600],
      customGraph(_record, { width, height, drawGPU, queryDraw }) {
        const graph = {
          width,
          height,
          kx2: initialMotionObject(),
          registrationEnabled: false,
        };
        return {
          graph,
          synced: 0,
          unregistered: false,
          closed: false,
          setRegistrationEnabled(v) {
            graph.registrationEnabled = Boolean(v);
          },
          sync() {
            this.synced++;
          },
          message: () => 0,
          snapshot: () => ({ priority: motionVector(graph.kx2, MOTION_ABI.base)[2] }),
          restore: () => {},
          unregisterGraph() {
            this.unregistered = true;
          },
          close() {
            this.closed = true;
          },
          drawGPU,
          queryDraw,
        };
      },
    },
    objects: {
      objects: objectsMap,
      register(kind, factory) {
        registeredKinds.set(kind, factory);
      },
    },
    runtime: {
      handlers,
      register(table, id, fn) {
        handlers.set(`${table}:${id}`, fn);
      },
      services: {
        format(addr, machine) {
          return machine.string(addr);
        },
      },
    },
    resolveTaskID(word) {
      return word;
    },
    async sendEngine(target, sender, id, w = 0, l = 0, context = {}) {
      const rec = objectsMap.get(target);
      if (!rec) return undefined;
      return rec.implementation.message([sender, id, w, l], context);
    },
  };

  return { world, registeredKinds, handlers, objectsMap, device, messageBase };
}

test('installNativeView3D registers kind 42 and all 27 Main ABI slots with full slot round-trip', async () => {
  const kxsBytes = makeKXS(MINI_SCENE_XML);
  const { world, registeredKinds, handlers, objectsMap, device } = createMockWorld({
    kxsFiles: { 'kxs.int/stage.kxs': kxsBytes },
  });

  let delegated576 = 0;
  handlers.set('main:576', async () => {
    delegated576++;
    return { control: 1, value: 1 };
  });

  const manager = installNativeView3D(world);
  assert.ok(manager instanceof NativeView3D);
  assert.ok(registeredKinds.has(VIEW3D_TASK_KIND));
  for (const id of NATIVE_VIEW3D_SLOT_IDS) {
    assert.ok(handlers.has(`main:${id}`), `expected slot ${id} to be registered`);
  }

  // Instantiate task kind 42
  const record = { id: 10, kind: VIEW3D_TASK_KIND, effectiveFrame: 0, pausedFrames: 0 };
  const impl = await registeredKinds.get(VIEW3D_TASK_KIND)(record, world.objects, {});
  assert.ok(impl instanceof View3DTask);
  record.implementation = impl;
  objectsMap.set(record.id, record);

  const mem = createMockMemory();
  const callSlot = (id, ...args) => handlers.get(`main:${id}`)(args, mem, { id: 1 });

  // Slot 543: open scene at priority 4500
  const modelPtr = mem.allocString('stage');
  const openReply = await callSlot(543, 10, modelPtr, float32ToBits(4500));
  assert.equal(openReply.control, 2);
  assert.equal(impl.priority, 4500);
  assert.equal(motionVector(impl.plane.graph.kx2, MOTION_ABI.base)[2], 4500);
  assert.equal(impl.plane.graph.registrationEnabled, true);
  assert.equal(impl.queryDraw(), 1);

  // Slot 546: legacy no-op
  assert.equal((await callSlot(546, 10, 1)).control, 2);

  // Slot 547: select camera
  await callSlot(547, 10, mem.allocString('cam01'));
  assert.equal(impl.scene.activeCameraName, 'cam01');

  // Slots 548 / 549: flag set/get
  await callSlot(548, 10, 7);
  assert.equal((await callSlot(549, 10)).value, 7);

  // Slots 550 / 551: visibility set/get
  const meshPtr = mem.allocString('meshA');
  await callSlot(550, 10, meshPtr, 0);
  assert.equal((await callSlot(551, 10, meshPtr)).value, 0);
  await callSlot(550, 10, meshPtr, 1);
  assert.equal((await callSlot(551, 10, meshPtr)).value, 1);

  // Slots 553 / 554 / 555 / 556: animation play, playing query, elapsed query, seek
  record.effectiveFrame = 100;
  await callSlot(553, 10, meshPtr, 50);
  assert.equal((await callSlot(554, 10, meshPtr)).value, 1);
  record.effectiveFrame = 125;
  assert.equal((await callSlot(555, 10, meshPtr)).value, 25);
  await callSlot(556, 10, meshPtr, 40);
  assert.equal((await callSlot(555, 10, meshPtr)).value, 40);
  await callSlot(581, 10); // force update at elapsed=40/50 => x = 4.0
  assert.ok(Math.abs(impl.scene.findNode('stage', 'meshA').worldPos[0] - 4.0) < 1e-4);

  // Slot 560: node offset with 4x4 D3D rotation matrix
  const posPtr = mem.allocFloats([1, 2, 3, 0]);
  const scalePtr = mem.allocFloats([1, 1, 1, 1]);
  const rotPtr = mem.allocFloats([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  await callSlot(560, 10, meshPtr, posPtr, scalePtr, rotPtr);
  assert.ok(impl.scene.findNode('stage', 'meshA').offset !== null);

  // Slots 563 / 574 / 575 / 573 / 576: tlts + shader overrides save/load via 3-arg global-file
  await callSlot(563, 10, 0, mem.allocString('tex_light2'));
  await callSlot(574, 10, meshPtr, mem.allocString('TexLightFogB'));
  const globalFile = new NativeGlobalFile(0, 0x80000);
  const gfHandle = world.handles.add('global-file', globalFile);
  assert.equal((await callSlot(575, 0, 13, 10)).value, 0); // null handle -> 0
  assert.equal((await callSlot(575, gfHandle, 13, 10)).value, 1);
  assert.equal(globalFile.read(13).byteLength, VIEW3D_STATE_BLOCK_SIZE);
  await callSlot(573, 10, 0);
  await callSlot(574, 10, meshPtr, mem.allocString(''));
  assert.equal(impl.scene.tltsTexName, null);
  assert.equal((await callSlot(576, 0, 13, 10)).value, 0); // null handle -> 0
  assert.equal((await callSlot(576, gfHandle, 999, 10)).value, 0); // missing record -> 0
  assert.equal((await callSlot(576, gfHandle, 13, 10)).value, 1);
  assert.equal(impl.scene.tltsTexName, 'tex_light2');
  assert.equal(impl.scene.findNode('stage', 'meshA').shaderOverride, 'TexLightFogB');

  // Slot 576 delegates to previously registered handler when targeting non-3DView task (e.g. Top kind 1)
  objectsMap.set(99, { id: 99, kind: 1 });
  assert.equal((await callSlot(576, gfHandle, 13, 99)).value, 1);
  assert.equal(delegated576, 1);
  objectsMap.delete(99);

  // Slot 578: fog
  await callSlot(578, 10, 0x00102030, 50, 700);
  assert.equal(impl.scene.fogStart, 50);
  assert.equal(impl.scene.fogEnd, 700);

  // Slots 579 / 580 / 581: material color cfade + dirty redraw + raw GET_MAT_COLOR float4 writeback
  const matPtr = mem.allocString('Mat0');
  const packed = packColorAABBGGRR([0.1, 0.2, 0.3, 0.9]);
  await callSlot(579, 10, matPtr, packed);
  assert.equal((await callSlot(580, 10, matPtr)).value, packed);

  const rawOutPtr = mem.allocBytes(16);
  const rawMatReply = await impl.message([1, 0x12c + 19, matPtr, rawOutPtr], { machine: mem });
  assert.equal(rawMatReply, packed);
  const outView = new DataView(mem.buf.buffer, rawOutPtr, 16);
  assert.ok(Math.abs(outView.getFloat32(0, true) - Math.round(0.1 * 255) / 255) < 1e-5);
  assert.ok(Math.abs(outView.getFloat32(12, true) - Math.round(0.9 * 255) / 255) < 1e-5);

  impl.dirtyFlag = 0;
  await callSlot(581, 10);
  assert.equal(impl.dirtyFlag, 1);

  // Finish meshA + camera c0 animations completely, then verify NativeObjects-style restore()
  // (NOT restoreWithAssets) reloads assets and retains finished transforms & camera yfov!
  await callSlot(553, 10, mem.allocString('cam01'), 10);
  record.effectiveFrame = 200;
  await callSlot(581, 10);
  assert.equal((await callSlot(554, 10, meshPtr)).value, 0);
  assert.equal((await callSlot(554, 10, mem.allocString('cam01'))).value, 0);
  assert.ok(Math.abs(impl.scene.findNode('stage', 'meshA').worldPos[0] - 6.0) < 1e-4); // 5.0 anim + 1.0 offset
  const expectedYfov = (60 * Math.PI) / 180;
  assert.ok(Math.abs(impl.scene.findNode('stage', 'cam01').cameras[0].yfov - expectedYfov) < 1e-5);
  impl.dirtyFlag = 0;

  // Device lost / reset handling via beforeDrawChildren
  device.status = 'not-reset';
  impl.beforeDrawChildren();
  assert.equal(impl.pendingReset, true);
  assert.equal(impl.queryDraw(), 0);
  device.status = 'ready';
  device.generation = 2;
  impl.beforeDrawChildren();
  assert.equal(impl.pendingReset, false);
  assert.equal(impl.deviceGeneration, 2);

  // Checkpoint snapshot & async restore() (matching NativeObjects.restore() protocol directly!)
  const snap = impl.snapshot();
  const record2 = { id: 11, kind: VIEW3D_TASK_KIND, effectiveFrame: 200, pausedFrames: 0 };
  const impl2 = await registeredKinds.get(VIEW3D_TASK_KIND)(record2, world.objects, {
    restoring: true,
  });
  await impl2.restore(snap);
  assert.ok(impl2.scene.rootNode !== null);
  assert.equal(impl2.plane.graph.registrationEnabled, true);
  assert.equal(impl2.priority, 4500);
  assert.equal(impl2.scene.activeCameraName, 'cam01');
  assert.equal(impl2.scene.getMaterialDiffuse('Mat0'), packed);
  assert.equal(impl2.scene.tltsTexName, 'tex_light2');
  assert.ok(Math.abs(impl2.scene.findNode('stage', 'meshA').worldPos[0] - 6.0) < 1e-4);
  assert.ok(Math.abs(impl2.scene.findNode('stage', 'cam01').cameras[0].yfov - expectedYfov) < 1e-5);

  // Restoring an empty-scene checkpoint clears rootNode and disables plane registration.
  await impl2.restore({ ...snap, scene: { ...snap.scene, baseModelPath: null } });
  assert.equal(impl2.scene.rootNode, null);
  assert.equal(impl2.plane.graph.registrationEnabled, false);

  // Real I/O errors from world.game.read must fail fast rather than being swallowed.
  const origRead = world.game.read;
  world.game.read = async () => {
    throw new Error('simulated archive I/O failure');
  };
  await assert.rejects(() => impl2.loadBaseScene('stage'), /simulated archive I\/O failure/);
  world.game.read = origRead;

  // Support 2.5.2.0 message base (+0x0f = 0x13b) directly
  impl.messageBase = 0x13b;
  await impl.message([1, 0x13b + 6, 0, 99]); // SET_FLAG
  assert.equal(await impl.message([1, 0x13b + 7, 0, 0]), 99);

  await impl.close();
  await impl2.close();
  assert.equal(impl.plane.unregistered, true);
  assert.equal(impl.plane.closed, true);
});

test('real NativeWorld Main 575/576 handles kind 42 View3D and delegates kind 1, kind 12, and target 0 to nativePersistence', async () => {
  clearDynamicABIs();
  const abi = deriveRuntimeNativeABI({
    engineVersion: '2.5.1.5',
    executableSha256: '4'.repeat(64),
    anchors: {
      mainCount: 589,
      genericCount: 43,
      blockSizes: [1320, 32, 24, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: null,
      features: {
        string8: false,
        freeType: false,
        m2Plane: false,
        redirectHeads: false,
        soundConfigEx: false,
        viewport: false,
        tips: false,
        effekseer: false,
      },
      soundFirst: 155,
      drawEnable: 238,
      particleTaskMessageStart: 254,
      controlFirst: 287,
      scriptNotifications: { 570: 328, 571: 331, 572: 330 },
      textCp932First: null,
      screenMosaicFirst: null,
      rootStart: 27,
      tilePlaneCommand: 39,
      movieInputQuery: 29,
      movieInputGate: 125,
      hasLegacyMain2: false,
      hasLegacyAnm: true,
      main98ControlCode: 1,
      hasView3d: true,
      view3dBase: 300,
      hasChangeWP: false,
      configFormat: 'ini',
      wrapperEvidence: { drawRasterGate: null, camera: null },
    },
  });

  const kxsBytes = makeKXS(MINI_SCENE_XML);
  const fileMap = new Map([['kxs.int/stage.kxs', kxsBytes]]);
  const game = {
    width: 800,
    height: 600,
    startup: null,
    nativeResources: null,
    has: (name) => fileMap.has(String(name).replaceAll('\\', '/').toLowerCase()),
    read: async (name) => fileMap.get(String(name).replaceAll('\\', '/').toLowerCase()) ?? null,
    readNative: async (name) =>
      fileMap.get(String(name).replaceAll('\\', '/').toLowerCase()) ?? null,
    resolveCategory: (name) => name,
  };

  const world = new NativeWorld({
    game,
    images: null,
    host: { nativeWindowMessage: () => {} },
    profile: abi.profile,
    configuration: new NativeConfiguration({ profile: abi.profile, startup: null }),
    startupDocument: null,
    storage: {
      read: async () => null,
      write: async () => {},
      remove: async () => {},
      list: async () => [],
    },
    audio: null,
    random: new ParticleRandom(1),
    motionLibrary: new MotionLibrary(game, { profile: abi.profile }),
  });

  try {
    const topWorldID = await world.objects.create({ kind: 1, parent: null, name: 'TOP' });
    const scriptWorldID = await world.objects.create({
      kind: 12,
      parent: topWorldID,
      name: 'SCRIPT',
      ...world.engineMessages.creation(topWorldID),
    });
    const view3dWorldID = await world.objects.create({
      kind: VIEW3D_TASK_KIND,
      parent: topWorldID,
      name: 'VIEW3D',
      ...world.engineMessages.creation(topWorldID),
    });

    const topNativeID = world.nativeTaskID(topWorldID);
    const scriptNativeID = world.nativeTaskID(scriptWorldID);
    const view3dNativeID = world.nativeTaskID(view3dWorldID);
    const callerTask = { id: scriptWorldID };
    const machine = new KCSMachine({
      code: new Uint8Array(16),
      codeSize: 16,
      data: new Uint8Array(2048),
      stackSize: 1024,
    });
    let strCursor = 64;
    const writeStr = (text) => {
      const addr = strCursor;
      for (let i = 0; i < text.length; i++) machine.memory[strCursor++] = text.charCodeAt(i);
      machine.memory[strCursor++] = 0;
      strCursor = (strCursor + 3) & ~3;
      return addr;
    };

    const callMain = (id, args) =>
      world.runtime.native('main', id, args, machine, callerTask, world.runtime.scheduler);

    // Open scene, set tlts & shader override on live View3DTask via real NativeWorld runtime.
    await callMain(543, [view3dNativeID, writeStr('stage'), float32ToBits(4500)]);
    await callMain(563, [view3dNativeID, 0, writeStr('tex_light2')]);
    await callMain(574, [view3dNativeID, writeStr('meshA'), writeStr('TexLightFogB')]);

    // Allocate real NativeGlobalFile handle via world.runtime.handles.
    const gf = new NativeGlobalFile(0, 0x80000);
    gf.write(7, new Uint8Array([1, 2, 3, 4]));
    const gfHandle = world.runtime.handles.add('global-file', gf);

    // 1. Real NativeWorld Main 576 delegation to nativePersistence for target=0 (Top kind 1),
    //    explicit Top kind 1, and Script kind 12.
    assert.deepEqual(await callMain(576, [gfHandle, 7, 0]), { control: 1, value: 1 });
    assert.deepEqual(await callMain(576, [gfHandle, 7, topNativeID]), { control: 1, value: 1 });
    assert.deepEqual(await callMain(576, [gfHandle, 7, scriptNativeID]), { control: 1, value: 1 });
    assert.deepEqual(await callMain(576, [gfHandle, 999, 0]), { control: 1, value: 0 });
    assert.deepEqual(await callMain(576, [0, 7, 0]), { control: 1, value: 0 });

    // 2. Real NativeWorld Main 575 -> 576 round-trip on kind 42 View3DTask.
    assert.deepEqual(await callMain(575, [gfHandle, 13, view3dNativeID]), {
      control: 1,
      value: 1,
    });
    assert.equal(gf.read(13).byteLength, VIEW3D_STATE_BLOCK_SIZE);

    await callMain(573, [view3dNativeID, 0]);
    await callMain(574, [view3dNativeID, writeStr('meshA'), writeStr('')]);
    const view3dImpl = world.objects.objects.get(view3dWorldID).implementation;
    assert.equal(view3dImpl.scene.tltsTexName, null);
    assert.equal(view3dImpl.scene.findNode('stage', 'meshA').shaderOverride, '');

    assert.deepEqual(await callMain(576, [gfHandle, 13, view3dNativeID]), {
      control: 1,
      value: 1,
    });
    assert.equal(view3dImpl.scene.tltsTexName, 'tex_light2');
    assert.equal(view3dImpl.scene.findNode('stage', 'meshA').shaderOverride, 'TexLightFogB');
  } finally {
    await world.close?.();
    clearDynamicABIs();
  }
});
