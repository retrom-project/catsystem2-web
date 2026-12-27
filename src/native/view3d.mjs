// SPDX-License-Identifier: MPL-2.0
// Native kind-42 3D scene view task and Main ABI command bridge.
import { nativeABI } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { nativeDataArgument, nativeDataMapped } from './data-text.mjs';
import { NATIVE_UNWRITTEN_WORD } from './engine-message.mjs';
import { nativePersistence } from './persistence.mjs';
import { readNativeResource } from './resource-file.mjs';
import { MOTION_ABI, setMotionVector } from '../motion/abi.mjs';
import { openImage } from '../formats/hg3.mjs';
import { parseKXS } from '../view3d/kxs.mjs';
import { parseSHD, DEFAULT_COMMON_SHADER } from '../view3d/shd.mjs';
import {
  View3DScene,
  VIEW3D_STATE_BLOCK_SIZE,
  packColorAABBGGRR,
  unpackColorAABBGGRR,
} from '../view3d/scene.mjs';
import { View3DRendererGL } from '../view3d/renderer.mjs';
import { quatFromD3DRotationMatrix } from '../view3d/math.mjs';

export const VIEW3D_TASK_KIND = 42;
export const DEFAULT_VIEW3D_MESSAGE_BASE = 0x12c;

export const VIEW3D_MESSAGE_OFFSETS = Object.freeze({
  INIT_CONFIG: 0,
  LOAD_SCENE: 1,
  ATTACH_MODEL: 2,
  DELETE_NODE: 3,
  SET_VISIBLE: 4,
  GET_VISIBLE: 5,
  SET_FLAG: 6,
  GET_FLAG: 7,
  SELECT_CAMERA: 8,
  LEGACY_MODE: 9,
  REPARENT_NAME: 10,
  SET_OFFSET: 11,
  LEGACY_OFFSET: 12,
  REPARENT_DIRECT: 13,
  SET_GLOBAL_TEX: 14,
  CLEAR_GLOBAL_TEX: 15,
  SET_SHADER: 16,
  SET_FOG: 17,
  SET_MAT_COLOR: 18,
  GET_MAT_COLOR: 19,
  FORCE_UPDATE: 20,
  UNUSED_21: 21,
  PLAY_ANIM: 22,
  GET_ANIM_PLAYING: 23,
  SEEK_ANIM: 24,
  GET_ANIM_ELAPSED: 25,
  LOAD_STATE: 26,
  SAVE_STATE: 27,
});

export const NATIVE_VIEW3D_SLOT_IDS = Object.freeze([
  543, 544, 545, 546, 547, 548, 549, 550, 551, 552, 553, 554, 555, 556, 559, 560, 561, 562, 563,
  573, 574, 575, 576, 578, 579, 580, 581,
]);

const SLOT_ARG_COUNTS = new Map([
  [543, 3],
  [544, 4],
  [545, 2],
  [546, 2],
  [547, 2],
  [548, 2],
  [549, 1],
  [550, 3],
  [551, 2],
  [552, 3],
  [553, 3],
  [554, 2],
  [555, 2],
  [556, 3],
  [559, 3],
  [560, 5],
  [561, 5],
  [562, 3],
  [563, 3],
  [573, 2],
  [574, 3],
  [575, 3],
  [576, 3],
  [578, 4],
  [579, 3],
  [580, 2],
  [581, 1],
]);

const f32ScratchBuf = new ArrayBuffer(4);
const f32View = new DataView(f32ScratchBuf);

function bitsToFloat32(word) {
  f32View.setUint32(0, word >>> 0, true);
  return f32View.getFloat32(0, true);
}

function float32ToBits(value) {
  f32View.setFloat32(0, value, true);
  return f32View.getUint32(0, true);
}

function resolveView3DMessageBase(world) {
  try {
    const abi = world?.profile ? nativeABI(world.profile) : null;
    const base = abi?.messages?.view3dBase ?? abi?.messages?.view3dStart;
    if (Number.isInteger(base) && base >= 0) return base;
  } catch {
    // Fall back to default message base when running against a synthetic/unregistered profile.
  }
  return DEFAULT_VIEW3D_MESSAGE_BASE;
}

function stripPathAndExt(name) {
  if (!name) return '';
  const sep = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  const base = sep >= 0 ? name.slice(sep + 1) : name;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function hasExtension(name) {
  const sep = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  return name.lastIndexOf('.') > sep;
}

async function tryReadGameBytes(world, candidates) {
  const game = world?.game;
  if (!game) return null;
  for (const path of candidates) {
    if (!path) continue;
    const bytes = await readNativeResource(world, path, 3);
    if (bytes !== null) return bytes;
  }
  return null;
}

function categoryArchiveCandidates(world, name, categoryIndex, fallbackArchive, fallbackExt) {
  const clean = String(name || '').trim();
  if (!clean) return [];
  const candidates = [];
  const hasDir = /[\\/]/.test(clean);
  const withExt = hasExtension(clean) ? clean : `${clean}.${fallbackExt}`;

  const mount = world?.game?.nativeResources?.entries?.[categoryIndex];
  if (mount && !hasDir) {
    const ext = mount.extension || fallbackExt;
    const file = hasExtension(clean) ? clean : `${clean}.${ext}`;
    if (mount.archive) candidates.push(`${mount.archive}/${file}`);
    if (mount.directory) candidates.push(`${mount.directory}/${file}`);
    candidates.push(file);
  }
  if (!hasDir) {
    candidates.push(`${fallbackArchive}/${withExt}`);
    candidates.push(`${fallbackExt}/${withExt}`);
  }
  candidates.push(withExt);
  if (clean !== withExt) candidates.push(clean);
  return [...new Set(candidates)];
}

export class NativeView3D {
  constructor(world) {
    this.world = world;
    this.tasks = new Set();
    this.shaderAssetCache = new Map(); // lowerName -> parsed SHD
    this.textureBitmapCache = new Map(); // lowerKey -> { width, height, rgba }
  }

  registerTask(task) {
    this.tasks.add(task);
  }

  releaseTask(task) {
    this.tasks.delete(task);
  }

  async loadKXSAsset(name, categoryIndex = 9) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const candidates = categoryArchiveCandidates(
      this.world,
      clean,
      categoryIndex,
      'kxs.int',
      'kxs',
    );
    if (categoryIndex === 10) {
      candidates.push(...categoryArchiveCandidates(this.world, clean, 9, 'kxs.int', 'kxs'));
    }
    const bytes = await tryReadGameBytes(this.world, candidates);
    if (!bytes) return null;
    return parseKXS(bytes, { modelName: stripPathAndExt(clean) });
  }

  async loadShader(name) {
    const clean = String(name || '').trim();
    if (!clean) return DEFAULT_COMMON_SHADER;
    const key = stripPathAndExt(clean).toLowerCase();
    if (this.shaderAssetCache.has(key)) return this.shaderAssetCache.get(key);

    const candidates = categoryArchiveCandidates(this.world, clean, 11, 'shd.int', 'shd');
    const bytes = await tryReadGameBytes(this.world, candidates);
    if (!bytes) {
      this.shaderAssetCache.set(key, DEFAULT_COMMON_SHADER);
      return DEFAULT_COMMON_SHADER;
    }
    const parsed = parseSHD(bytes, stripPathAndExt(clean));
    this.shaderAssetCache.set(key, parsed);
    return parsed;
  }

  async loadTextureBitmap(name) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const key = stripPathAndExt(clean).toLowerCase();
    if (this.textureBitmapCache.has(key)) return this.textureBitmapCache.get(key);

    const candidates = categoryArchiveCandidates(this.world, clean, 0, 'image.int', 'hg3');
    if (!hasExtension(clean)) {
      for (const ext of ['hg2', 'png', 'bmp', 'jpg', 'jpeg', 'webp']) {
        candidates.push(`image.int/${clean}.${ext}`, `${clean}.${ext}`);
      }
    }
    const bytes = await tryReadGameBytes(this.world, candidates);
    if (!bytes) return null;
    const image = await openImage(bytes);
    const frame = image.frame(0) ?? image.frames[0];
    if (!frame) return null;
    await image.decode(frame);
    const decoded = { width: frame.width, height: frame.height, rgba: frame.rgba };
    this.textureBitmapCache.set(key, decoded);
    return decoded;
  }
}

function readCString(memory, address) {
  if (!memory || !address) return '';
  if (typeof memory.string === 'function') return memory.string(address);
  if (typeof memory.bytes === 'function') {
    const chars = [];
    for (let i = 0; i < 512; i++) {
      const b = memory.bytes(address + i, 1)[0];
      if (!b) break;
      chars.push(b);
    }
    return new TextDecoder('shift_jis').decode(Uint8Array.from(chars));
  }
  return '';
}

function readFloatsFromMemory(memory, address, count) {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = bitsToFloat32(memory.load((address + i * 4) >>> 0));
  }
  return out;
}

function readBytesFromMemory(memory, address, length) {
  if (typeof memory.bytes === 'function') return memory.bytes(address, length).slice();
  if (typeof memory.read === 'function') return memory.read(address, length).slice();
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  for (let i = 0; i + 4 <= length; i += 4) {
    view.setUint32(i, memory.load((address + i) >>> 0) >>> 0, true);
  }
  return out;
}

function writeBytesToMemory(memory, address, bytes) {
  if (typeof memory.write === 'function') {
    memory.write(address, bytes);
    return;
  }
  if (typeof memory.bytes === 'function') {
    memory.bytes(address, bytes.length).set(bytes);
    return;
  }
  if (typeof memory.store === 'function') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i + 4 <= bytes.length; i += 4) {
      memory.store((address + i) >>> 0, view.getUint32(i, true));
    }
  }
}

export class View3DTask {
  constructor(world, record) {
    this.world = world;
    this.record = record;
    this.manager = world.view3d ?? new NativeView3D(world);
    this.scene = new View3DScene();
    this.renderer = new View3DRendererGL();
    this.plane = null;
    this.priority = 0;
    this.active = true;
    this.dirtyFlag = 0;
    this.lastDrawnTime = 0;
    this.texDir = '';
    this.shdDir = '';
    this.pendingReset = false;
    this.deviceGeneration = world.graphics?.device?.generation ?? 0;
    this.closed = false;
    this.messageBase = resolveView3DMessageBase(world);
  }

  initialize({ restoring = false } = {}) {
    void restoring;
    const [width, height] = this.world.graphics.virtualSize();
    this.plane = this.world.graphics.customGraph(this.record, {
      width,
      height,
      drawGPU: (gpu) => this.drawGPU(gpu),
      queryDraw: () => this.queryDraw(),
    });
    this.manager.registerTask(this);
  }

  assertOpen() {
    if (this.closed) throw new Error('View3D task is closed');
  }

  taskClock() {
    return ((this.record.effectiveFrame ?? 0) - (this.record.pausedFrames ?? 0)) >>> 0;
  }

  #syncPlanePriority() {
    if (!this.plane?.graph) return;
    setMotionVector(this.plane.graph.kx2, MOTION_ABI.base, [0, 0, this.priority]);
    this.plane.setRegistrationEnabled(Boolean(this.scene.rootNode && this.active));
    this.plane.sync();
  }

  async #preloadAssetDependencies(asset) {
    const { shaders, textures } = this.scene.requiredAssetsForModel(asset);
    await Promise.all([
      ...shaders.map(async (shaderName) => {
        const parsed = await this.manager.loadShader(shaderName);
        this.scene.registerShader(shaderName, parsed);
      }),
      ...textures.map(async ([texKey, texFile]) => {
        const bitmap = await this.manager.loadTextureBitmap(texFile);
        if (bitmap) this.scene.registerTexture(texKey, bitmap);
      }),
    ]);
  }

  async loadBaseScene(modelName) {
    const asset = await this.manager.loadKXSAsset(modelName, 9);
    if (!asset) {
      this.scene.rootNode = null;
      this.#syncPlanePriority();
      return false;
    }
    this.scene.loadBaseScene(asset, modelName);
    await this.#preloadAssetDependencies(asset);
    this.dirtyFlag = 1;
    this.#syncPlanePriority();
    return true;
  }

  async attachSubModel(targetNode, modelName, flags = 0) {
    const asset = await this.manager.loadKXSAsset(modelName, 10);
    if (!asset) return false;
    this.scene.attachModel(asset, targetNode, flags, modelName);
    await this.#preloadAssetDependencies(asset);
    this.dirtyFlag = 1;
    this.#syncPlanePriority();
    return true;
  }

  async bindGlobalTexture(slotIdx, texName) {
    if ((slotIdx | 0) !== 0) return;
    if (!texName) {
      this.scene.clearGlobalTexture(0);
      this.dirtyFlag = 1;
      return;
    }
    const bitmap = await this.manager.loadTextureBitmap(texName);
    this.scene.setGlobalTexture(0, texName, bitmap);
    this.dirtyFlag = 1;
  }

  async overrideShader(targetSpec, shaderName) {
    if (shaderName) {
      const parsed = await this.manager.loadShader(shaderName);
      this.scene.registerShader(shaderName, parsed);
    }
    this.scene.setShaderOverride(targetSpec, shaderName);
    this.dirtyFlag = 1;
  }

  async message(words, context = {}, output) {
    this.assertOpen();
    const [sender, id, w, l] = words;
    const unwritten = () => (output ? NATIVE_UNWRITTEN_WORD : 0);
    const offset = id - this.messageBase;
    if (!this.active || offset < 0 || offset > VIEW3D_MESSAGE_OFFSETS.SAVE_STATE) {
      return this.plane ? this.plane.message(words, context) : unwritten();
    }

    const payload = context.payload ?? null;
    const getMemory = () =>
      this.world.engineMessages?.memory?.(sender, context) ?? payload ?? context.machine ?? null;

    switch (offset) {
      case VIEW3D_MESSAGE_OFFSETS.INIT_CONFIG: {
        if (payload && typeof payload === 'object' && 'priority' in payload) {
          this.texDir = payload.texDir ?? '';
          this.shdDir = payload.shdDir ?? '';
          this.priority = Number(payload.priority) || 0;
        } else if (l) {
          const mem = getMemory();
          if (mem) {
            this.texDir = readCString(mem, l);
            this.shdDir = readCString(mem, (l + 0x104) >>> 0);
            this.priority = bitsToFloat32(mem.load((l + 0x208) >>> 0));
          }
        }
        this.#syncPlanePriority();
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.LOAD_SCENE: {
        const modelName =
          payload && typeof payload.modelName === 'string'
            ? payload.modelName
            : readCString(getMemory(), l);
        await this.loadBaseScene(modelName);
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.ATTACH_MODEL: {
        let targetNode = '';
        let modelName = '';
        if (payload && typeof payload.modelName === 'string') {
          targetNode = payload.targetNode ?? '';
          modelName = payload.modelName;
        } else if (l) {
          const mem = getMemory();
          if (mem) {
            targetNode = readCString(mem, mem.load(l));
            modelName = readCString(mem, mem.load((l + 4) >>> 0));
          }
        }
        await this.attachSubModel(targetNode, modelName, w >>> 0);
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.DELETE_NODE: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        this.scene.deleteNode(nodeSpec);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_VISIBLE: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        this.scene.setNodeVisible(nodeSpec, l !== 0);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.GET_VISIBLE: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        return this.scene.getNodeVisible(nodeSpec);
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_FLAG: {
        this.scene.flag = l >>> 0;
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.GET_FLAG: {
        return this.scene.flag >>> 0;
      }
      case VIEW3D_MESSAGE_OFFSETS.SELECT_CAMERA: {
        const camName =
          payload && typeof payload.cameraName === 'string'
            ? payload.cameraName
            : readCString(getMemory(), w);
        this.scene.selectCamera(camName);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.LEGACY_MODE:
      case VIEW3D_MESSAGE_OFFSETS.LEGACY_OFFSET:
      case VIEW3D_MESSAGE_OFFSETS.UNUSED_21: {
        context.nativeUnhandled = true;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.REPARENT_NAME:
      case VIEW3D_MESSAGE_OFFSETS.REPARENT_DIRECT: {
        let childSpec = '';
        let parentSpec = '';
        if (payload && typeof payload.childSpec === 'string') {
          childSpec = payload.childSpec;
          parentSpec = payload.parentSpec ?? '';
        } else {
          const mem = getMemory();
          childSpec = readCString(mem, w);
          parentSpec = l ? readCString(mem, l) : '';
        }
        this.scene.reparentNode(childSpec, parentSpec);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_OFFSET: {
        let nodeSpec = '';
        let pos, scale, quat;
        if (payload && payload.pos && payload.scale && payload.quat) {
          nodeSpec = payload.nodeSpec ?? '';
          pos = payload.pos;
          scale = payload.scale;
          quat = payload.quat;
        } else {
          const mem = getMemory();
          nodeSpec = readCString(mem, w);
          pos = readFloatsFromMemory(mem, l, 4);
          scale = readFloatsFromMemory(mem, (l + 16) >>> 0, 4);
          quat = readFloatsFromMemory(mem, (l + 32) >>> 0, 4);
        }
        this.scene.setNodeOffset(nodeSpec, pos, scale, quat);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_GLOBAL_TEX: {
        const texName =
          payload && typeof payload.texName === 'string'
            ? payload.texName
            : readCString(getMemory(), l);
        await this.bindGlobalTexture(w >>> 0, texName);
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.CLEAR_GLOBAL_TEX: {
        await this.bindGlobalTexture(w >>> 0, null);
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_SHADER: {
        let targetSpec = '';
        let shaderName = '';
        if (payload && typeof payload.targetSpec === 'string') {
          targetSpec = payload.targetSpec;
          shaderName = payload.shaderName ?? '';
        } else {
          const mem = getMemory();
          targetSpec = readCString(mem, w);
          shaderName = readCString(mem, l);
        }
        await this.overrideShader(targetSpec, shaderName);
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_FOG: {
        const fogStart = w & 0xffff;
        const fogEnd = (w >>> 16) & 0xffff;
        this.scene.setFog(l >>> 0, fogStart, fogEnd);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.SET_MAT_COLOR: {
        let matName = '';
        let colorWord;
        if (payload && typeof payload.matName === 'string' && payload.colorWord !== undefined) {
          matName = payload.matName;
          colorWord = payload.colorWord >>> 0;
        } else {
          const mem = getMemory();
          matName = readCString(mem, w);
          const rgba = readFloatsFromMemory(mem, l, 4);
          colorWord = packColorAABBGGRR(rgba);
        }
        this.scene.setMaterialDiffuse(matName, colorWord);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.GET_MAT_COLOR: {
        const matName =
          payload && typeof payload.matName === 'string'
            ? payload.matName
            : readCString(getMemory(), w);
        const packed = this.scene.getMaterialDiffuse(matName);
        if (payload && typeof payload.writeColor === 'function') {
          payload.writeColor(packed);
        } else if (l) {
          const mem = getMemory();
          if (mem) {
            const rgba = unpackColorAABBGGRR(packed);
            const bytes = new Uint8Array(16);
            const view = new DataView(bytes.buffer);
            for (let i = 0; i < 4; i++) view.setFloat32(i * 4, rgba[i], true);
            writeBytesToMemory(mem, l, bytes);
          }
        }
        return packed >>> 0;
      }
      case VIEW3D_MESSAGE_OFFSETS.FORCE_UPDATE: {
        this.scene.update(this.taskClock(), true);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.PLAY_ANIM: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        this.scene.playAnimation(nodeSpec, this.taskClock(), l | 0);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.GET_ANIM_PLAYING: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        return this.scene.isAnimationPlaying(nodeSpec);
      }
      case VIEW3D_MESSAGE_OFFSETS.SEEK_ANIM: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        this.scene.seekAnimation(nodeSpec, this.taskClock(), l | 0);
        this.dirtyFlag = 1;
        return unwritten();
      }
      case VIEW3D_MESSAGE_OFFSETS.GET_ANIM_ELAPSED: {
        const nodeSpec =
          payload && typeof payload.nodeSpec === 'string'
            ? payload.nodeSpec
            : readCString(getMemory(), w);
        return this.scene.getAnimationElapsed(nodeSpec, this.taskClock());
      }
      case VIEW3D_MESSAGE_OFFSETS.LOAD_STATE: {
        let blockBytes = null;
        if (payload?.bytes instanceof Uint8Array) blockBytes = payload.bytes;
        else if (l) blockBytes = readBytesFromMemory(getMemory(), l, VIEW3D_STATE_BLOCK_SIZE);
        const parsed = blockBytes ? this.scene.parseOverridesBlock(blockBytes) : null;
        if (!parsed) return 0;
        this.scene.clearAllOverrides();
        if (parsed.tltsTexName) await this.bindGlobalTexture(0, parsed.tltsTexName);
        for (const [target, shader] of parsed.overrides) {
          await this.overrideShader(target, shader);
        }
        this.dirtyFlag = 1;
        return 1;
      }
      case VIEW3D_MESSAGE_OFFSETS.SAVE_STATE: {
        const block = this.scene.saveOverridesBlock();
        if (payload && typeof payload.writeBlock === 'function') {
          payload.writeBlock(block);
          return 1;
        }
        if (l) {
          writeBytesToMemory(getMemory(), l, block);
          return 1;
        }
        return 0;
      }
      default:
        context.nativeUnhandled = true;
        return unwritten();
    }
  }

  beforeDrawChildren() {
    this.assertOpen();
    const device = this.world.graphics?.device;
    if (!device) return;
    const status = device.status;
    if (this.pendingReset) {
      if (status !== 'ready') return;
      this.pendingReset = false;
      this.deviceGeneration = device.generation;
      this.dirtyFlag = 1;
      return;
    }
    if (status === 'not-reset') {
      this.pendingReset = true;
      return;
    }
    if (status === 'lost' || status === 'rebuilding') return;
    if (this.deviceGeneration !== device.generation) {
      this.deviceGeneration = device.generation;
      this.dirtyFlag = 1;
    }
  }

  queryDraw() {
    this.assertOpen();
    if (!this.active || !this.scene.rootNode || this.pendingReset) return 0;
    const clock = this.taskClock();
    return Number(Boolean(this.dirtyFlag || this.scene.needsRedraw(clock)));
  }

  drawGPU(gpu) {
    this.assertOpen();
    if (!this.active || !this.scene.rootNode || this.pendingReset) return 0;
    const device = this.world.graphics?.device;
    if (
      device &&
      (device.status === 'lost' || device.status === 'not-reset' || device.status === 'rebuilding')
    ) {
      return 0;
    }
    const [width, height] = this.world.graphics.virtualSize();
    const clock = this.taskClock();
    const drawn = this.renderer.draw(gpu, this.scene, clock, width, height);
    if (drawn) {
      this.lastDrawnTime = clock;
      this.dirtyFlag = 0;
    }
    return drawn;
  }

  snapshot() {
    this.assertOpen();
    return {
      priority: this.priority,
      active: this.active,
      dirtyFlag: this.dirtyFlag,
      lastDrawnTime: this.lastDrawnTime,
      texDir: this.texDir,
      shdDir: this.shdDir,
      pendingReset: this.pendingReset,
      scene: this.scene.snapshot(),
      plane: this.plane?.snapshot?.() ?? null,
    };
  }

  async restore(saved) {
    this.assertOpen();
    if (!saved || typeof saved !== 'object') {
      throw new Error('Invalid View3D task checkpoint');
    }
    this.priority = Number(saved.priority) || 0;
    this.active = saved.active !== false;
    this.dirtyFlag = saved.dirtyFlag ? 1 : 0;
    this.lastDrawnTime = (saved.lastDrawnTime ?? 0) >>> 0;
    this.texDir = saved.texDir ?? '';
    this.shdDir = saved.shdDir ?? '';
    this.pendingReset = Boolean(saved.pendingReset);
    this.deviceGeneration = this.world.graphics?.device?.generation ?? 0;

    if (saved.scene?.baseModelPath) {
      await this.loadBaseScene(saved.scene.baseModelPath);
      for (const attach of saved.scene.attachedModels ?? []) {
        await this.attachSubModel(attach.targetNode, attach.path, attach.flags);
      }
      if (saved.scene.tltsTexName) {
        await this.bindGlobalTexture(0, saved.scene.tltsTexName);
      }
      const overrideShaders = new Set();
      for (const [, shaderName] of saved.scene.shaderOverrideOrder ?? []) {
        if (shaderName) overrideShaders.add(shaderName);
      }
      for (const state of Object.values(saved.scene.nodeStates ?? {})) {
        if (state?.shaderOverride) overrideShaders.add(state.shaderOverride);
      }
      for (const state of Object.values(saved.scene.materialStates ?? {})) {
        if (state?.shaderOverride) overrideShaders.add(state.shaderOverride);
      }
      for (const shaderName of overrideShaders) {
        const parsed = await this.manager.loadShader(shaderName);
        this.scene.registerShader(shaderName, parsed);
      }
      this.scene.restoreState(saved.scene);
      this.scene.update(this.lastDrawnTime, true);
    } else {
      this.scene = new View3DScene();
      if (saved.scene) this.scene.restoreState(saved.scene);
    }

    this.dirtyFlag = saved.dirtyFlag ? 1 : 0;
    if (saved.plane && this.plane?.restore) this.plane.restore(saved.plane);
    this.#syncPlanePriority();
  }

  async restoreWithAssets(saved) {
    return this.restore(saved);
  }

  close() {
    if (this.closed) return Promise.resolve();
    this.closed = true;
    try {
      this.renderer.dispose();
    } finally {
      this.plane?.unregisterGraph?.();
      this.plane?.close?.();
      this.manager.releaseTask(this);
    }
    return Promise.resolve();
  }
}

export async function createView3DTask(world, record, options = {}) {
  const abi = world?.profile ? nativeABI(world.profile) : null;
  if (abi && abi.capabilities?.view3dTask === false) {
    world.host?.nativeDiagnostic?.({
      type: 'view3d-unsupported-abi',
      profile: world.profile,
      kind: record?.kind ?? VIEW3D_TASK_KIND,
      message: 'The registered ABI has no View3D task capability',
    });
    throw new Error('The registered ABI has no View3D task capability');
  }
  const task = new View3DTask(world, record);
  try {
    task.initialize(options);
    return task;
  } catch (error) {
    try {
      await task.close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'View3D task creation failed');
    }
    throw error;
  }
}

function formatVMString(world, args, machine, index) {
  const addr = nativeDataArgument(args, machine, index);
  if (!addr || !nativeDataMapped(machine, addr)) return '';
  return world.runtime.services.format(addr, machine);
}

function readRawVMString(args, machine, index) {
  const addr = nativeDataArgument(args, machine, index);
  if (!addr || !nativeDataMapped(machine, addr)) return '';
  return readCString(machine, addr);
}

export function installNativeView3DCommands(world) {
  const abi = world?.profile ? nativeABI(world.profile) : null;
  if (abi && !abi.capabilities?.view3dTask) return;

  const base = resolveView3DMessageBase(world);

  for (const id of NATIVE_VIEW3D_SLOT_IDS) {
    if (abi?.tables?.main?.entries?.[id]?.status === 'unknown') continue;
    const expected = SLOT_ARG_COUNTS.get(id);
    const previousHandler = id === 576 ? (world.runtime.handlers?.get(`main:${id}`) ?? null) : null;

    world.runtime.register('main', id, async (args, machine, task, scheduler) => {
      if (args.length !== expected) {
        throw new Error(`View3D native ${id} expects ${expected} arguments`);
      }

      const targetArgIndex = id === 575 || id === 576 ? 2 : 0;
      const targetWord = nativeDataArgument(args, machine, targetArgIndex);
      const target =
        id === 576
          ? world.resolveTaskID(targetWord, task.id)
          : targetWord
            ? world.resolveTaskID(targetWord, task.id)
            : null;
      const targetRecord = target !== null ? (world.objects.objects.get(target) ?? null) : null;
      const hasTarget = targetRecord !== null;
      const send = (offset, w = 0, l = 0, payload = null) =>
        world.sendEngine(target, task.id, base + offset, w >>> 0, l >>> 0, {
          flags: 0,
          ...(payload ? { payload } : {}),
        });

      switch (id) {
        case 543: {
          if (hasTarget) {
            const modelName = formatVMString(world, args, machine, 1);
            const priorityBits = nativeDataArgument(args, machine, 2);
            const priority = bitsToFloat32(priorityBits);
            await send(VIEW3D_MESSAGE_OFFSETS.INIT_CONFIG, 0, 0, {
              texDir: '',
              shdDir: '',
              priority,
            });
            await send(VIEW3D_MESSAGE_OFFSETS.LOAD_SCENE, 0, 0, { modelName });
          }
          return nativeReply(2);
        }
        case 544: {
          if (hasTarget) {
            const flags = nativeDataArgument(args, machine, 1);
            const targetNode = formatVMString(world, args, machine, 2);
            const modelName = formatVMString(world, args, machine, 3);
            await send(VIEW3D_MESSAGE_OFFSETS.ATTACH_MODEL, flags, 0, { targetNode, modelName });
          }
          return nativeReply(2);
        }
        case 545: {
          if (hasTarget) {
            const nodeSpec = readRawVMString(args, machine, 1);
            await send(VIEW3D_MESSAGE_OFFSETS.DELETE_NODE, 0, 0, { nodeSpec });
          }
          return nativeReply(2);
        }
        case 546: {
          if (hasTarget) {
            const mode = nativeDataArgument(args, machine, 1);
            await send(VIEW3D_MESSAGE_OFFSETS.LEGACY_MODE, 0, mode);
          }
          return nativeReply(2);
        }
        case 547: {
          if (hasTarget) {
            const cameraName = formatVMString(world, args, machine, 1);
            await send(VIEW3D_MESSAGE_OFFSETS.SELECT_CAMERA, 0, 0, { cameraName });
          }
          return nativeReply(2);
        }
        case 548: {
          if (hasTarget) {
            const flag = nativeDataArgument(args, machine, 1);
            await send(VIEW3D_MESSAGE_OFFSETS.SET_FLAG, 0, flag);
          }
          return nativeReply(2);
        }
        case 549: {
          const val = hasTarget ? await send(VIEW3D_MESSAGE_OFFSETS.GET_FLAG) : 0;
          return nativeReply(1, typeof val === 'number' ? val >>> 0 : 0);
        }
        case 550: {
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const visible = nativeDataArgument(args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.SET_VISIBLE, 0, visible, { nodeSpec });
          }
          return nativeReply(2);
        }
        case 551: {
          let val = 0;
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const reply = await send(VIEW3D_MESSAGE_OFFSETS.GET_VISIBLE, 0, 0, { nodeSpec });
            if (typeof reply === 'number') val = reply >>> 0;
          }
          return nativeReply(1, val);
        }
        case 552:
        case 559:
        case 562: {
          if (hasTarget) {
            const childSpec = formatVMString(world, args, machine, 1);
            const parentSpec = formatVMString(world, args, machine, 2);
            const msgOff =
              id === 562
                ? VIEW3D_MESSAGE_OFFSETS.REPARENT_DIRECT
                : VIEW3D_MESSAGE_OFFSETS.REPARENT_NAME;
            await send(msgOff, 0, 0, { childSpec, parentSpec });
          }
          return nativeReply(2);
        }
        case 553: {
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const durationTicks = nativeDataArgument(args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.PLAY_ANIM, 0, durationTicks, { nodeSpec });
          }
          return nativeReply(2);
        }
        case 554: {
          let val = 0;
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const reply = await send(VIEW3D_MESSAGE_OFFSETS.GET_ANIM_PLAYING, 0, 0, { nodeSpec });
            if (typeof reply === 'number') val = reply >>> 0;
          }
          return nativeReply(1, val);
        }
        case 555: {
          let val = 0;
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const reply = await send(VIEW3D_MESSAGE_OFFSETS.GET_ANIM_ELAPSED, 0, 0, { nodeSpec });
            if (typeof reply === 'number') val = reply >>> 0;
          }
          return nativeReply(1, val);
        }
        case 556: {
          if (hasTarget) {
            const nodeSpec = formatVMString(world, args, machine, 1);
            const offsetTicks = nativeDataArgument(args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.SEEK_ANIM, 0, offsetTicks, { nodeSpec });
          }
          return nativeReply(2);
        }
        case 560:
        case 561: {
          if (hasTarget) {
            const posAddr = nativeDataArgument(args, machine, 2);
            const scaleAddr = nativeDataArgument(args, machine, 3);
            const rotAddr = nativeDataArgument(args, machine, 4);
            if (
              posAddr &&
              scaleAddr &&
              rotAddr &&
              nativeDataMapped(machine, posAddr) &&
              nativeDataMapped(machine, scaleAddr) &&
              nativeDataMapped(machine, rotAddr)
            ) {
              const nodeSpec = formatVMString(world, args, machine, 1);
              const pos = readFloatsFromMemory(machine, posAddr, 4);
              const scale = readFloatsFromMemory(machine, scaleAddr, 4);
              const rotMatrix = readFloatsFromMemory(machine, rotAddr, 16);
              const quat = quatFromD3DRotationMatrix(new Float32Array(4), rotMatrix);
              const msgOff =
                id === 560
                  ? VIEW3D_MESSAGE_OFFSETS.SET_OFFSET
                  : VIEW3D_MESSAGE_OFFSETS.LEGACY_OFFSET;
              await send(msgOff, 0, 0, { nodeSpec, pos, scale, quat });
            }
          }
          return nativeReply(2);
        }
        case 563: {
          if (hasTarget) {
            const slotIdx = nativeDataArgument(args, machine, 1);
            const texName = formatVMString(world, args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.SET_GLOBAL_TEX, slotIdx, 0, { texName });
          }
          return nativeReply(2);
        }
        case 573: {
          if (hasTarget) {
            const slotIdx = nativeDataArgument(args, machine, 1);
            await send(VIEW3D_MESSAGE_OFFSETS.CLEAR_GLOBAL_TEX, slotIdx, 0);
          }
          return nativeReply(2);
        }
        case 574: {
          if (hasTarget) {
            const targetSpec = formatVMString(world, args, machine, 1);
            const shaderName = formatVMString(world, args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.SET_SHADER, 0, 0, { targetSpec, shaderName });
          }
          return nativeReply(2);
        }
        case 575: {
          const globalFile = nativeDataArgument(args, machine, 0);
          const recordId = nativeDataArgument(args, machine, 1);
          if (!globalFile || !hasTarget) return nativeReply(1, 0);
          let captured = null;
          const reply = await send(VIEW3D_MESSAGE_OFFSETS.SAVE_STATE, 0, 0, {
            writeBlock: (block) => {
              captured = block;
            },
          });
          if (typeof reply !== 'number' || reply === 0 || !captured) return nativeReply(1, 0);
          const handles =
            world.handles ?? world.runtime?.handles ?? world.runtime?.services?.handles;
          if (!handles) throw new Error('View3D save state requires global-file handle storage');
          handles.get(globalFile, 'global-file').write(recordId, captured);
          return nativeReply(1, 1);
        }
        case 576: {
          const handles =
            world.handles ?? world.runtime?.handles ?? world.runtime?.services?.handles;
          if (!targetRecord || targetRecord.kind !== VIEW3D_TASK_KIND) {
            if (previousHandler) return previousHandler(args, machine, task, scheduler);
            const fallback = nativePersistence(576, args, machine, {
              ...world.runtime?.services,
              handles,
              world,
              profile: world.profile,
              owner: task.id,
            });
            return fallback !== undefined ? fallback : nativeReply(1, 0);
          }
          const globalFile = nativeDataArgument(args, machine, 0);
          const recordId = nativeDataArgument(args, machine, 1);
          if (!globalFile) return nativeReply(1, 0);
          if (!handles) throw new Error('View3D load state requires global-file handle storage');
          const bytes = handles.get(globalFile, 'global-file').read(recordId);
          if (!bytes) return nativeReply(1, 0);
          const reply = await send(VIEW3D_MESSAGE_OFFSETS.LOAD_STATE, 0, 0, { bytes });
          return nativeReply(1, typeof reply === 'number' && reply !== 0 ? 1 : 0);
        }
        case 578: {
          if (hasTarget) {
            const colorWord = nativeDataArgument(args, machine, 1);
            const fogStart = nativeDataArgument(args, machine, 2) & 0xffff;
            const fogEnd = nativeDataArgument(args, machine, 3) & 0xffff;
            const packedRange = (fogStart | (fogEnd << 16)) >>> 0;
            await send(VIEW3D_MESSAGE_OFFSETS.SET_FOG, packedRange, colorWord);
          }
          return nativeReply(2);
        }
        case 579: {
          if (hasTarget) {
            const matName = formatVMString(world, args, machine, 1);
            const colorWord = nativeDataArgument(args, machine, 2);
            await send(VIEW3D_MESSAGE_OFFSETS.SET_MAT_COLOR, 0, 0, { matName, colorWord });
          }
          return nativeReply(2);
        }
        case 580: {
          let color = 0xffffffff;
          if (hasTarget) {
            const matName = formatVMString(world, args, machine, 1);
            const reply = await send(VIEW3D_MESSAGE_OFFSETS.GET_MAT_COLOR, 0, 0, { matName });
            if (typeof reply === 'number') color = reply >>> 0;
          }
          return nativeReply(1, color);
        }
        case 581: {
          if (hasTarget) {
            await send(VIEW3D_MESSAGE_OFFSETS.FORCE_UPDATE);
          }
          return nativeReply(2);
        }
        default:
          return nativeReply(2);
      }
    });
  }
}

export function installNativeView3D(world) {
  const abi = world?.profile ? nativeABI(world.profile) : null;
  if (abi && !abi.capabilities?.view3dTask) return null;
  world.view3d ??= new NativeView3D(world);
  if (typeof world.objects?.register === 'function') {
    world.objects.register(VIEW3D_TASK_KIND, (record, _objects, options) =>
      createView3DTask(world, record, options),
    );
  }
  installNativeView3DCommands(world);
  return world.view3d;
}

export { bitsToFloat32, float32ToBits };
