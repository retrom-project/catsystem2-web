// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPureNativeTexturedTriangles,
  nativeTexturedGeometry,
} from '../src/render/native-textured-geometry.mjs';
import { initialMotionObject, MOTION_ABI, setMotionVector } from '../src/motion/abi.mjs';
import { FESInstance } from '../src/fes/instance.mjs';
import { FESPlayer } from '../src/fes/player.mjs';
import { parseProgram } from '../src/fes/program.mjs';
import { NativeFESSound } from '../src/native/fes-sound.mjs';
import { NATIVE_UNWRITTEN_WORD } from '../src/native/engine-message.mjs';
import { ParticlesGL } from '../src/render/particles-gl.mjs';
import { glBindingRecorder } from './fixtures/gl-binding-recorder.mjs';

const bytes = (text) => new TextEncoder().encode(text);

test('nativeTexturedGeometry brands pure results, caches divided mesh, and invalidates on geometry or vram changes', () => {
  const layout = {
      configurationSize: [256, 256],
      grid: [4, 3],
      textureCaps: { guardBand: [-1, -1, 1, 1] },
    },
    state = { colorOverride: true, coordMode: 0 },
    projection = { enabled: false, width: 1280, height: 720 },
    graph = {
      type: 1,
      vram: true,
      width: 640,
      height: 360,
      kx2: initialMotionObject(),
      textureTransform: initialMotionObject(),
    };

  const first = nativeTexturedGeometry(graph, state, projection, layout);
  assert.equal(isPureNativeTexturedTriangles(first), true);
  assert.ok(first.length > 0);

  const second = nativeTexturedGeometry(graph, state, projection, layout);
  assert.equal(isPureNativeTexturedTriangles(second), true);
  assert.deepEqual(second, first);

  const freshGraph = {
    type: 1,
    vram: true,
    width: 640,
    height: 360,
    kx2: graph.kx2.slice(),
    textureTransform: graph.textureTransform.slice(),
  };
  assert.deepEqual(second, nativeTexturedGeometry(freshGraph, state, projection, layout));

  // Mutating kx2 vram offset must invalidate the divided mesh cache.
  setMotionVector(graph.kx2, MOTION_ABI.vram, [64, 32, 0]);
  setMotionVector(freshGraph.kx2, MOTION_ABI.vram, [64, 32, 0]);
  const moved = nativeTexturedGeometry(graph, state, projection, layout);
  assert.deepEqual(moved, nativeTexturedGeometry(freshGraph, state, projection, layout));
  assert.notDeepEqual(moved, first);

  // Mutating textureTransform must invalidate both clip and mesh caches.
  setMotionVector(graph.textureTransform, MOTION_ABI.pos, [12, 8, 0]);
  setMotionVector(freshGraph.textureTransform, MOTION_ABI.pos, [12, 8, 0]);
  const shifted = nativeTexturedGeometry(graph, state, projection, layout);
  assert.deepEqual(shifted, nativeTexturedGeometry(freshGraph, state, projection, layout));
  assert.notDeepEqual(shifted, moved);

  // Non-default deform or vertexEffectID must NOT brand triangles as pure.
  const customDeform = nativeTexturedGeometry(
    graph,
    state,
    projection,
    layout,
    (_g, vertices) => vertices,
  );
  assert.equal(isPureNativeTexturedTriangles(customDeform), false);

  const withEffect = nativeTexturedGeometry(
    { ...graph, vertexEffectID: 7 },
    state,
    projection,
    layout,
  );
  assert.equal(isPureNativeTexturedTriangles(withEffect), false);
});

test('FESInstance.skip screens non-control lines without expandMacros while preserving control and macro edge cases', () => {
  const fes = new FESInstance(
    'scan',
    parseProgram('#START\nwait 1\n'),
    new FESPlayer(null, null, { fesMacroLiterals: () => ({ string: 'raw', character: 'raw' }) }),
  );
  fes.macros.set('M_END', bytes('endif'));
  fes.macros.set('M_IF', bytes('if (1)'));
  fes.macros.set('UNUSED', bytes('123'));

  let expandCalls = 0;
  const origExpand = fes.expandMacros.bind(fes);
  fes.expandMacros = (line) => {
    expandCalls++;
    return origExpand(line);
  };

  const lines = [
    'wait 1',
    'cg 0,0,bg01',
    'msg "hello"',
    '12345',
    'M_IF',
    'ordinary inside nested',
    'en/*comment*/dif',
    'plain after nested',
    'el\\\r\nse',
    'after else',
    'M_END',
  ].map(bytes);

  assert.equal(fes.skip(lines, 0, true), 9);
  // Only M_IF, en/*comment*/dif, and el\\\r\nse should invoke expandMacros.
  assert.equal(expandCalls, 3);

  expandCalls = 0;
  assert.equal(fes.skip(lines, 0, false), 11);
  // M_IF, en/*comment*/dif, el\\\r\nse, M_END -> 4 calls, skipping all 7 ordinary lines.
  assert.equal(expandCalls, 4);

  expandCalls = 0;
  assert.equal(fes.skip([bytes('/*lead*/endif'), bytes('else')], 0, true), 1);
  assert.equal(expandCalls, 1);

  expandCalls = 0;
  assert.equal(fes.skip([bytes('\\\r\nelse'), bytes('endif')], 0, true), 1);
  assert.equal(expandCalls, 1);
});

test('NativeFESSound.update advances motion without per-frame target.snapshot allocations', async () => {
  const world = {
      profile: 'nekopara-vol3-engine-2.6.1.76',
      frame: 10,
      game: { resolveCategory: (name, category) => `${category}/${name}` },
      soundConfiguration: {
        loaded: true,
        get(field) {
          return field === 'mute' ? 0 : 100;
        },
      },
      sound: { legacy: false, now: () => 5000 },
      sendNativeEngine(_target, _sender, id) {
        return { 209: 2, 205: 3, 200: 1000, 185: 1 }[id] ?? NATIVE_UNWRITTEN_WORD;
      },
    },
    instance = {
      runtimeID: 100,
      player: { strings: {}, nativeSoundTaskID: 200 },
      value: (v) => Number(v) | 0,
      text: (v) => String(v),
      setGlobal() {},
      setLocal() {},
      program: { subcommands: {} },
    },
    facade = new NativeFESSound(world),
    obj = { type: 'SOUND', key: 'sound', channel: 2, file: 'a.ogg' };

  let updates = 0,
    snapshots = 0;
  facade.targets.set(obj, {
    update(frame) {
      updates++;
      this.lastFrame = frame;
    },
    snapshot() {
      snapshots++;
      return { frame: this.lastFrame };
    },
  });

  await facade.update(instance, obj, true);
  world.frame = 11;
  await facade.update(instance, obj, true);
  assert.equal(updates, 2);
  assert.equal(snapshots, 0);
  assert.deepEqual(facade.targets.get(obj).snapshot(), { frame: 11 });
});

test('ParticlesGL raises default textureBudget to 256MB and avoids gl.getError stalls for opaque uploads', async () => {
  const original = globalThis.OffscreenCanvas,
    r = glBindingRecorder();
  let gpu,
    getErrorCalls = 0;
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return r.gl;
    }
    addEventListener() {}
    removeEventListener() {}
  };
  try {
    gpu = new ParticlesGL(8, 6);
    assert.equal(gpu.textureBudget, 256 * 1024 * 1024);

    gpu.gl = new Proxy(r.gl, {
      get(target, name) {
        if (name === 'getError')
          return () => {
            getErrorCalls++;
            return target.getError();
          };
        return target[name];
      },
    });

    const opaque = new Uint8ClampedArray(3 * 3 * 4);
    opaque.fill(255);
    const frame = { width: 3, height: 3, revision: 1, rgba: opaque };
    const tex = gpu.managedTexture(frame, true);
    assert.equal(gpu.textureTransparency.get(tex)?.transparent, false);
    assert.equal(gpu.pendingTextureTransparency.size, 0);

    gpu.beginFrame();
    gpu.drawPresentation(gpu.primaryTarget);
    gpu.endNativeFrame();
    assert.equal(getErrorCalls, 0);

    // Transparent zero page still enters pendingTextureTransparency and triggers a GL error check.
    const transparent = new Uint8ClampedArray(3 * 3 * 4);
    const emptyFrame = { width: 3, height: 3, revision: 1, rgba: transparent };
    const emptyTex = gpu.managedTexture(emptyFrame, true);
    assert.equal(gpu.pendingTextureTransparency.has(emptyTex), true);

    gpu.beginFrame();
    gpu.drawPresentation(gpu.primaryTarget);
    gpu.endNativeFrame();
    assert.equal(getErrorCalls, 1);
    assert.equal(gpu.pendingTextureTransparency.size, 0);
    assert.equal(gpu.textureTransparency.get(emptyTex)?.transparent, true);
  } finally {
    gpu?.close();
    if (original === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = original;
  }
});
