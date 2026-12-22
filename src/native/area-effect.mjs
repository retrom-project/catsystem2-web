// SPDX-License-Identifier: MPL-2.0
import { originalOperation } from './original-adapter.mjs';
import { nativeABI } from './abi/index.mjs';
import { mapABIMessage } from './abi/messages.mjs';
import { installNativeAreaEffectCommands } from './area-effect-commands.mjs';
import { NATIVE_UNWRITTEN_WORD } from './engine-message.mjs';
import { NativeBitmap } from './image.mjs';
import { flipBitmapRows } from './raster-kernel.mjs';
import {
  blendAreaPixels,
  prepareAreaWipeSource,
  prepareLegacyAreaColors,
} from './area-effect-pixels.mjs';
import { truncateFloat32 } from '../ppi/numeric.mjs';
import { roundX87Single } from '../ppi/x87.mjs';
import { bitsFloat, floatBits } from '../kcs.mjs';
import { MOTION_ABI, setMotionVector } from '../motion/abi.mjs';
import {
  rasterParameters,
  rasterVertices,
  glassShards,
  advanceGlass,
  glassVertices,
  rainDrop,
  advanceRain,
  rainGeometry,
} from './area-effect-geometry.mjs';
const f = Math.fround,
  initializers = new Map(
    [265, 263, 266, 267, 268, 269, 270, 271, 272, 274, 275, 276, 274, 277, 278].map(
      (message, i) => [i + 17, message],
    ),
  ),
  sizes = new Map([
    [260, 20],
    [263, 20],
    [264, 20],
    [266, 40],
    [267, 12],
    [274, 56],
    [275, 44],
    [276, 48],
    [277, 60],
    [278, 52],
  ]),
  emptyReceivers = new Set([17, 22, 23, 24]),
  logicStubs = new Set([17, 21, 22, 23, 24, 25]),
  cpuKinds = new Set([26, 27, 28, 29, 30, 31]),
  speeds = [1, 1.5, 2, 3, 4];
export const NATIVE_AREA_EFFECT_KINDS = Object.freeze([...initializers.keys()]);
export function areaEffectRawMessage(profile, message) {
  return mapABIMessage(profile, 'area', 'raw', message);
}
export class NativeAreaEffects {
  constructor(world) {
    this.world = world;
    this.tasks = new Map();
  }
  async create(record, { restoring = false } = {}) {
    const task = new NativeAreaEffectTask(this, record);
    this.tasks.set(record.id, task);
    if (!restoring) record.flags = record.kind;
    return task;
  }
}
export class NativeAreaEffectTask {
  constructor(owner, record) {
    this.owner = owner;
    this.world = owner.world;
    this.record = record;
    this.base = this.world.base(record);
    const graphics = nativeABI(this.world.profile).graphics;
    this.rasterX87 = record.kind === 18 && graphics.areaRasterX87 === true;
    this.defaultSpeed = graphics.areaDefaultSpeed;
    this.blankWork = graphics.areaBlankWorkKinds?.includes(record.kind) === true;
    this.legacyAreaColors =
      graphics.areaLegacyColors === true && [26, 27, 30].includes(record.kind);
    this.positionedWipeMask = graphics.positionedAreaWipeKinds?.includes(record.kind) === true;
    this.clippedWipeUpload = this.positionedWipeMask && record.kind !== 26;
    const rasterParams = [0, 0, 0, 0, this.rasterX87 ? floatBits(1) : 0];
    this.state = {
      initialized: false,
      active: 0,
      params: this.rasterX87 ? rasterParams : record.kind === 20 ? [0, 0, 0] : [],
      work: 0,
      imports: [],
      start: 0,
      duration: 1,
      blendDuration: 1,
      width: 0,
      height: 0,
      source: 0,
      destination: 0,
      mask: 0,
      sourceOrigin: [0, 0],
      destinationOrigin: [0, 0],
      maskOrigin: [0, 0],
      output: [0, 0],
      fadeIn: false,
      capability: this.world.graphics.view.active,
      geometry:
        record.kind === 18
          ? rasterParameters(rasterParams, record.frameRate, this.rasterX87)
          : null,
      shards: [],
      drops: [],
      lastClock: 0,
    };
  }
  get runsBaseLogic() {
    return !logicStubs.has(this.record.kind);
  }
  clock() {
    return ((this.record.effectiveFrame ?? 0) - (this.record.pausedFrames ?? 0)) >>> 0;
  }
  async releaseWork() {
    this.texturePublication = null;
    this.lastChanged = null;
    this.diffBounds = null;
    this.diffSourceRevision = -1;
    this.diffDestinationRevision = -1;
    this.vramDiffOnly = false;
    this.vramExpectedRevision = -1;
    if (this.state.work) await this.world.graphics.images.release(this.state.work);
    this.state.work = 0;
    for (const { handle } of this.state.imports) await this.world.graphics.images.release(handle);
    if (this.state.imports.length)
      await originalOperation(this.world, 'releaseOwnerImages', this.record.id);
    this.state.imports = [];
  }
  async readPacket(message, l, context, firstWord = 0) {
    const size =
        message === 260
          ? this.record.kind === 30
            ? 24
            : this.record.kind === 31
              ? 12
              : 20
          : sizes.get(message),
      memory =
        context.payload ??
        context.machine ??
        this.world.objects.machine(context.nativeSenderWorldID);
    if (context.nativeNullPayload || (context.nativePointer && !l)) return null;
    const bytes = memory.bytes ? memory.bytes(l, size) : memory.read(l, size),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length: size / 4 - firstWord }, (_, i) =>
      view.getUint32((firstWord + i) * 4, true),
    );
  }
  async bitmap(handle, context) {
    if (!handle) return 0;
    if (!context.nativePointer) return handle;
    const borrowed = await originalOperation(
        this.world,
        'unwrapBitmapWrapper',
        handle,
        this.record.id,
      ),
      imported = this.world.graphics.images.alias(borrowed, this.record.id);
    this.state.imports.push({ wrapper: handle, handle: imported });
    return imported;
  }
  async message(words, context = {}) {
    const [, message, , l] = words,
      kind = this.record.kind,
      state = this.state;
    if (emptyReceivers.has(kind)) {
      context.nativeUnhandled = false;
      return NATIVE_UNWRITTEN_WORD;
    }
    if (!cpuKinds.has(kind)) {
      if ([18, 19, 20].includes(kind)) return this.geometryMessage(words, context);
      return this.base.message(words, context);
    }
    if (message === 259) {
      context.nativeUnhandled = false;
      return state.active;
    }
    if (message === initializers.get(kind)) {
      context.nativeUnhandled = false;
      await this.initialize(await this.readPacket(message, l, context), context);
      return NATIVE_UNWRITTEN_WORD;
    }
    if (message === 260) {
      context.nativeUnhandled = false;
      const params = await this.readPacket(message, l, context);
      if (params) {
        const extended = kind === 30 || kind === 31,
          offset = extended ? 2 : 1;
        const before = state.imports.length;
        let source, destination;
        try {
          source = await this.bitmap(params[offset], context);
          destination =
            kind === 28 || kind === 31
              ? state.destination
              : await this.bitmap(params[offset + 3], context);
        } catch (error) {
          for (const { handle } of state.imports.splice(before))
            await this.world.graphics.images.release(handle);
          throw error;
        }
        state.source = state.params[offset] = source;
        state.destination = destination;
        if (kind !== 28 && kind !== 31) state.params[offset + 3] = destination;
        const live = new Set([state.source, state.destination, state.mask]);
        for (const imported of state.imports.filter(({ handle }) => !live.has(handle)))
          await this.world.graphics.images.release(imported.handle);
        state.imports = state.imports.filter(({ handle }) => live.has(handle));
        if (kind === 27 && source && destination) {
          const input = this.world.graphics.images.get(source),
            target = this.world.graphics.images.get(destination);
          if (
            input.width !== target.width ||
            input.height !== target.height ||
            input.state.bpp !== 4 ||
            target.state.bpp !== 4
          )
            this.world.host.nativeDiagnostic?.({
              type: 'area-effect-format',
              kind,
              operation: 'replace',
            });
        }
      }
      return NATIVE_UNWRITTEN_WORD;
    }
    if (message === 257 || message === 258 || message === 261) {
      context.nativeUnhandled = false;
      if (message === 257) {
        if (state.initialized) {
          state.active = 1;
          state.start = this.clock();
          state.speed = this.effectSpeed();
        }
      } else if (state.initialized && (message === 258 || state.active)) await this.finish();
      return NATIVE_UNWRITTEN_WORD;
    }
    return this.base.message(words, context);
  }
  async geometryMessage(words, context) {
    const [, message, , l] = words,
      state = this.state,
      kind = this.record.kind;
    const accepted =
      kind === 18
        ? [257, 258, 259, 263, 264]
        : kind === 19
          ? [257, 258, 259, 266]
          : [257, 258, 259, 267];
    if (!accepted.includes(message)) return this.base.message(words, context);
    if (!state.capability) return this.base.message(words, context);
    context.nativeUnhandled = false;
    if (message === 259) return state.active;
    if (message === initializers.get(kind) || (kind === 18 && message === 264)) {
      const firstWord = this.rasterX87 && message === 264 ? 2 : 0,
        params = await this.readPacket(message, l, context, firstWord);
      if (!params) throw new RangeError('Area geometry initializer has no translated packet');
      if (kind === 18) {
        if (message === 263) state.params = params;
        else state.params.splice(2, 3, ...params.slice(2 - firstWord));
        state.geometry = rasterParameters(state.params, this.record.frameRate, this.rasterX87);
      } else if (kind === 20) state.params = params;
      else await this.initializeRain(params);
      return NATIVE_UNWRITTEN_WORD;
    }
    if (message === 257) await this.startGeometry();
    if (message === 258) await this.stopGeometry();
    // CB and foreign area controls have no geometry receiver branch.
    return NATIVE_UNWRITTEN_WORD;
  }
  async initializeRain(params) {
    const state = this.state,
      values = params.map(bitsFloat);
    state.params = params;
    state.rain = {
      width: values[0],
      depth: values[1],
      height: values[2],
      priority: params[3],
      minLength: values[5],
      maxLength: values[4],
      speed: values[6],
      count: params[7],
      capacity: params[8],
      color: params[9],
    };
    if (state.initialized) return;
    if (await this.world.graphics.effectModel(this.record.nativeID)) {
      state.capability = false;
      return;
    }
    if (state.rain.count > state.rain.capacity || state.rain.capacity > 262144)
      throw new RangeError('Rain drop count exceeds its owned vertex capacity');
    state.drops = Array.from({ length: state.rain.capacity }, (_, i) =>
      i < state.rain.count
        ? rainDrop(state.rain, this.world.random, true)
        : Array.from({ length: 2 }, () => ({ x: 0, y: 0, z: 0, w: 0, color: 0 })),
    );
    state.rainProjection = {
      center: [f(state.rain.width * 0.5), f(state.rain.height * 0.5), 0],
      priority: state.rain.priority,
    };
    state.initialized = true;
    this.createRainGraph();
  }
  createRainGraph() {
    const state = this.state,
      plane = this.world.graphics.customGraph(this.record, {
        width: state.rain.width,
        height: state.rain.height,
        drawGPU: (gpu) => {
          if (!state.active || !state.rainBound) return;
          gpu.drawGeometry(
            rainGeometry(state, this.world.graphics.projection()),
            { width: 1, height: 1, rgba: Uint8Array.of(255, 255, 255, 255) },
            {
              context: this.world.graphics.d3dContext,
              drawType: 0,
              lineViewport: [0, 0, this.world.game.width, this.world.game.height],
            },
          );
        },
      });
    this.rainGraph = plane;
    this.showRain();
  }
  showRain() {
    const plane = this.rainGraph;
    if (!plane) return;
    plane.state.shown = Boolean(this.state.active);
    setMotionVector(plane.graph.kx2, MOTION_ABI.base, [0, 0, this.state.rainProjection.priority]);
    plane.sync();
  }
  async startGeometry() {
    const state = this.state,
      kind = this.record.kind;
    if (kind === 19) {
      state.rainBound = Boolean(this.rainGraph);
      state.active = 1;
      state.start = state.lastClock = this.clock();
      this.showRain();
      return;
    }
    const nativeID = kind === 18 ? state.geometry?.graph : state.params[0];
    if (nativeID === undefined) return;
    const model = await this.world.graphics.effectModel(nativeID);
    if (kind === 20) {
      const triangles = model?.triangles() ?? [];
      if (!triangles.length) {
        state.capability = false;
        state.active = 0;
        return;
      }
      const points = triangles.flat(),
        bounds = [
          Math.min(...points.map((p) => p[0])),
          Math.min(...points.map((p) => p[1])),
          Math.max(...points.map((p) => p[0])),
          Math.max(...points.map((p) => p[1])),
        ];
      state.shards = glassShards(triangles, bounds, bitsFloat(state.params[1]), this.world.random);
    }
    model?.bind(this);
    state.active = 1;
    state.start = state.lastClock = this.clock();
    if (this.rasterX87) state.rasterElapsed = 0;
  }
  async stopGeometry() {
    const state = this.state;
    state.active = 0;
    if (this.record.kind === 19) {
      state.rainBound = false;
      this.showRain();
    } else {
      const nativeID = this.record.kind === 18 ? state.geometry?.graph : state.params[0];
      if (nativeID !== undefined) (await this.world.graphics.effectModel(nativeID))?.unbind();
    }
  }
  vertices(vertices, triangle) {
    const state = this.state;
    return this.record.kind === 18
      ? rasterVertices(
          state.geometry,
          this.rasterX87 ? (state.rasterElapsed ?? 0) : (this.clock() - state.start) >>> 0,
          1,
          vertices,
        )
      : glassVertices(state.shards[triangle], vertices);
  }
  async tick() {
    const state = this.state;
    if (state.active && this.rasterX87) {
      const frame = this.record.lastFrame,
        delta = (frame - state.lastClock) >>> 0,
        cycle = Math.trunc(state.geometry.frequency) >>> 0,
        elapsed =
          ((state.rasterElapsed ?? 0) + Math.trunc(roundX87Single(delta * this.effectSpeed(1)))) >>>
          0;
      state.rasterElapsed = elapsed >= cycle ? elapsed - cycle : elapsed;
      state.lastClock = frame;
      return;
    }
    if (!state.active || ![19, 20].includes(this.record.kind)) return;
    const clock = this.clock(),
      delta = f((clock - state.lastClock) >>> 0);
    if (this.record.kind === 19) {
      if (state.initialized) advanceRain(state, delta, this.world.random);
    } else {
      advanceGlass(state.shards, delta);
      if ((clock - state.start) >>> 0 >= state.params[2]) await this.stopGeometry();
    }
    state.lastClock = clock;
  }
  async initialize(params, context = {}) {
    const state = this.state,
      kind = this.record.kind,
      images = this.world.graphics.images;
    await this.releaseWork();
    state.initialized = false;
    state.params = params ?? [];
    if (!params) return;
    const alpha = kind === 28 || kind === 31,
      placedMask = alpha || this.positionedWipeMask,
      extended = kind === 30 || kind === 31,
      offset = extended ? 2 : 1,
      source = await this.bitmap(params[offset], context),
      destination = alpha ? 0 : await this.bitmap(params[offset + 3], context),
      mask = kind === 27 ? 0 : await this.bitmap(params[alpha ? offset + 3 : offset + 6], context);
    const outputIndex = kind === 27 ? 7 : alpha ? offset + 4 : offset + 7;
    Object.assign(state, {
      source,
      destination,
      mask,
      sourceOrigin: params.slice(offset + 1, offset + 3).map((x) => x | 0),
      destinationOrigin: alpha ? [0, 0] : params.slice(offset + 4, offset + 6).map((x) => x | 0),
      output: params.slice(outputIndex, outputIndex + 2).map((x) => x | 0),
      maskOrigin: params
        .slice(alpha ? offset + 9 : offset + 11, alpha ? offset + 11 : offset + 13)
        .map((x) => x | 0),
      duration: Math.max(1, params[0] | 0),
      blendDuration: extended ? Math.max(1, params[1] | 0) : 1,
      fadeIn: alpha && Boolean(params[offset + 8]),
    });
    if (!source || (!alpha && !destination) || (kind !== 27 && !mask)) {
      if (kind !== 27 && !mask)
        this.world.host?.nativeDiagnostic?.({
          type: 'area-effect-missing-mask',
          kind,
          task: this.record.id,
        });
      return;
    }
    const input = images.get(source),
      target = destination && images.get(destination),
      stencil = mask && images.get(mask);
    if (
      (alpha || kind === 27) &&
      (input.state.bpp !== 4 ||
        (target && target.state.bpp !== 4) ||
        (stencil && stencil.state.bpp !== 4))
    )
      return;
    if (
      [26, 29, 30].includes(kind) &&
      [input, target, stencil].some((image) => image.state.bpp !== 4)
    )
      throw new RangeError('Area wipe DWORD scanlines exceed RGB24 borrowed storage');
    for (const image of [input, target, stencil].filter(Boolean)) image.commitCanvas();
    const [sx, sy] = state.sourceOrigin,
      [dx, dy] = state.destinationOrigin,
      [mx, my] = state.maskOrigin,
      requestedWidth = params[outputIndex + 2] | 0,
      requestedHeight = params[outputIndex + 3] | 0,
      commonWidth = this.positionedWipeMask ? Math.min(input.width, target.width) : input.width,
      commonHeight = this.positionedWipeMask ? Math.min(input.height, target.height) : input.height;
    state.width = alpha || (kind === 27 && requestedWidth > 0) ? requestedWidth : commonWidth;
    state.height = alpha || (kind === 27 && requestedHeight > 0) ? requestedHeight : commonHeight;
    state.blendWidth = placedMask ? Math.min(stencil.width, state.width - mx) : state.width;
    state.blendHeight = placedMask ? Math.min(stencil.height, state.height - my) : state.height;
    const minimumBlend = this.positionedWipeMask ? 0 : 1;
    if (
      sx < 0 ||
      sy < 0 ||
      dx < 0 ||
      dy < 0 ||
      mx < 0 ||
      my < 0 ||
      state.width <= 0 ||
      state.height <= 0 ||
      state.blendWidth < minimumBlend ||
      state.blendHeight < minimumBlend ||
      sx + (placedMask ? mx + state.blendWidth : state.width) > input.width ||
      sy + (placedMask ? my + state.blendHeight : state.height) > input.height ||
      (target && (dx + state.width > target.width || dy + state.height > target.height)) ||
      (!placedMask &&
        stencil &&
        (mx + state.width > stencil.width || my + state.height > stencil.height))
    )
      throw new RangeError('Area effect bitmap rectangle exceeds its borrowed storage');
    if (this.legacyAreaColors)
      await prepareLegacyAreaColors(
        input,
        target,
        state.sourceOrigin,
        state.destinationOrigin,
        kind === 27 ? [state.width, state.height] : [input.width, input.height],
        kind === 27,
      );
    else if (kind === 30 || (kind === 26 && this.positionedWipeMask))
      await prepareAreaWipeSource(
        input,
        target,
        state.sourceOrigin,
        state.destinationOrigin,
        this.positionedWipeMask
          ? [
              Math.min(input.width - sx, target.width - dx),
              Math.min(input.height - sy, target.height - dy),
            ]
          : undefined,
      );
    state.work = images.create(state.width, state.height, this.record.id);
    this.diffBounds = null;
    this.diffSourceRevision = -1;
    this.diffDestinationRevision = -1;
    this.vramDiffOnly = false;
    this.vramExpectedRevision = -1;
    let sourcePixels = null;
    if (
      this.record.kind === 27 &&
      !state.imports.length &&
      target &&
      input.state.bpp === 4 &&
      target.state.bpp === 4
    ) {
      sourcePixels = await input.pixels();
      const targetPixels = await target.pixels();
      if ((sourcePixels.byteOffset & 3) === 0 && (targetPixels.byteOffset & 3) === 0) {
        const src32 = new Uint32Array(
            sourcePixels.buffer,
            sourcePixels.byteOffset,
            sourcePixels.byteLength >>> 2,
          ),
          dst32 = new Uint32Array(
            targetPixels.buffer,
            targetPixels.byteOffset,
            targetPixels.byteLength >>> 2,
          ),
          sw = input.width,
          sh = input.height,
          dw = target.width,
          dh = target.height;
        let minX = state.width,
          minY = state.height,
          maxX = -1,
          maxY = -1;
        for (let y = 0; y < state.height; y++) {
          let si = (sh - 1 - (sy + y)) * sw + sx,
            di = (dh - 1 - (dy + y)) * dw + dx;
          for (let x = 0; x < state.width; x++, si++, di++) {
            if (src32[si] !== dst32[di]) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        this.diffBounds = maxX >= minX ? [minX, minY, maxX + 1, maxY + 1] : [0, 0, 0, 0];
        this.diffSourceRevision = input.state.revision;
        this.diffDestinationRevision = target.state.revision;
        if (this.world.graphics.hasOrdinaryBitmapOutput && this.world.graphics.vramHandle) {
          const vram = images.get(this.world.graphics.vramHandle),
            [ox, oy] = state.output;
          if (
            vram &&
            !vram.canvasDirty &&
            vram.state.rgba &&
            (vram.state.rgba.byteOffset & 3) === 0 &&
            ox >= 0 &&
            oy >= 0 &&
            ox + state.width <= vram.width &&
            oy + state.height <= vram.height
          ) {
            const vram32 = new Uint32Array(
                vram.state.rgba.buffer,
                vram.state.rgba.byteOffset,
                vram.state.rgba.byteLength >>> 2,
              ),
              vw = vram.width;
            let matches = true;
            for (let y = 0; y < state.height && matches; y++) {
              let si = (sh - 1 - (sy + y)) * sw + sx,
                vi = (oy + y) * vw + ox;
              for (let x = 0; x < state.width; x++, si++, vi++) {
                if (src32[si] !== vram32[vi]) {
                  matches = false;
                  break;
                }
              }
            }
            if (matches) {
              this.vramDiffOnly = true;
              this.vramExpectedRevision = vram.state.revision;
            }
          }
        }
      }
    }
    // These receivers allocate a zeroed surface; normal drawing writes it later.
    if (this.positionedWipeMask || this.blankWork) {
      state.initialized = true;
      return;
    }
    const bitmap = images.get(state.work),
      pixels = await bitmap.pixels(),
      rowBytes = state.width * 4;
    sourcePixels ??= await input.pixels();
    for (let y = 0; y < state.height; y++) {
      const at = ((input.height - 1 - (sy + y)) * input.width + sx) * 4,
        out = (state.height - 1 - y) * rowBytes;
      pixels.set(sourcePixels.subarray(at, at + rowBytes), out);
    }
    if (input.state.bpp === 3) {
      for (let out = 3; out < pixels.length; out += 4) pixels[out] = 255;
    } else if (alpha && state.fadeIn) {
      for (let out = 3; out < pixels.length; out += 4) pixels[out] = 0;
    }
    await bitmap.changed();
    state.initialized = true;
  }
  effectSpeed(fallback) {
    const index = new DataView(
        this.world.configuration.blocks[2].buffer,
        this.world.configuration.blocks[2].byteOffset,
        4,
      ).getUint32(0, true),
      speed = speeds[index] ?? fallback ?? this.defaultSpeed;
    if (speed === undefined) throw new RangeError('Area effect speed is outside the engine table');
    return speed;
  }
  elapsed() {
    return truncateFloat32(f(f((this.clock() - this.state.start) >>> 0) * this.state.speed)) >>> 0;
  }
  async refreshImports() {
    if (!this.state.imports.length) return;
    await originalOperation(this.world, 'refreshBitmapImports', this.state.imports, this.record.id);
  }
  async calculate(elapsed) {
    const state = this.state,
      images = this.world.graphics.images;
    await this.refreshImports();
    const read = async (handle) => (handle ? images.get(handle).frame() : null),
      source = await read(state.source),
      destination = await read(state.destination),
      mask = await read(state.mask),
      work = images.get(state.work);
    const vram = this.world.graphics.vramHandle ? images.get(this.world.graphics.vramHandle) : null;
    if (this.vramDiffOnly && (!vram || vram.state.revision !== this.vramExpectedRevision))
      this.vramDiffOnly = false;
    const useBounds =
      this.record.kind === 27 &&
      this.diffBounds &&
      !state.imports.length &&
      (!this.blankWork || this.vramDiffOnly) &&
      source?.revision === this.diffSourceRevision &&
      destination?.revision === this.diffDestinationRevision;
    if (!useBounds) {
      this.diffBounds = null;
      this.vramDiffOnly = false;
    }
    this.lastChanged =
      blendAreaPixels(
        {
          ...state,
          kind: this.record.kind,
          source,
          destination,
          mask,
          elapsed,
          positionedWipeMask: this.positionedWipeMask,
          bounds: useBounds ? this.diffBounds : null,
        },
        await work.pixels(),
      ) ?? null;
    await work.changed();
  }
  async upload(handle, origin = [0, 0], offset = null, extent = null, changed = null) {
    const state = this.state,
      [width, height] = extent ?? [state.width, state.height],
      bitmap = this.world.graphics.images.get(handle),
      frame = await bitmap.frame(),
      targetOffset = offset ?? [state.output[0] - origin[0], state.output[1] - origin[1]],
      region = [
        origin[0],
        origin[1],
        Math.min(frame.width, origin[0] + width),
        Math.min(frame.height, origin[1] + height),
      ];
    if (this.world.graphics.hasOrdinaryBitmapOutput && bitmap.state.bpp !== 3) {
      const vram = this.world.graphics.vramHandle
        ? this.world.graphics.images.get(this.world.graphics.vramHandle)
        : null;
      if (
        this.vramDiffOnly &&
        (!vram ||
          vram.state.revision !== this.vramExpectedRevision ||
          (handle !== state.work &&
            !(
              handle === state.destination && bitmap.state.revision === this.diffDestinationRevision
            )))
      )
        this.vramDiffOnly = false;
      if (this.vramDiffOnly && this.diffBounds && this.record.kind === 27 && !offset && !extent) {
        const [bx0, by0, bx1, by1] = this.diffBounds;
        if (bx1 <= bx0 || by1 <= by0) return;
        const subRegion = [
          origin[0] + bx0,
          origin[1] + by0,
          Math.min(frame.width, origin[0] + bx1),
          Math.min(frame.height, origin[1] + by1),
        ];
        await this.world.graphics.output(bitmap, targetOffset, subRegion, { flipY: true });
        const currentVRAM = this.world.graphics.vramHandle
          ? this.world.graphics.images.get(this.world.graphics.vramHandle)
          : null;
        if (currentVRAM === vram) this.vramExpectedRevision = currentVRAM.state.revision;
        else this.vramDiffOnly = false;
        return;
      }
      const tracks =
        Boolean(changed) &&
        handle === state.work &&
        region[0] === 0 &&
        region[1] === 0 &&
        region[2] === frame.width &&
        region[3] === frame.height;
      const publication = await this.world.graphics.output(bitmap, targetOffset, region, {
        flipY: true,
        retained: tracks ? { previous: this.texturePublication ?? null, changed } : null,
      });
      this.texturePublication = tracks ? (publication ?? null) : null;
      return;
    }
    this.texturePublication = null;
    const rgba = flipBitmapRows(frame.rgba, frame.width, frame.height);
    if (bitmap.state.bpp === 3) for (let at = 3; at < rgba.length; at += 4) rgba[at] = 255;
    const physical = new NativeBitmap(this.world.graphics.images, {
      ...bitmap.state,
      rgba,
    });
    await this.world.graphics.output(physical, targetOffset, region);
  }
  async finish() {
    const state = this.state,
      alpha = this.record.kind === 28 || this.record.kind === 31;
    if (alpha)
      await this.calculate(
        state.duration + ([30, 31].includes(this.record.kind) ? state.blendDuration : 0),
      );
    const origin = alpha ? [0, 0] : state.destinationOrigin,
      positionedOutput =
        alpha || this.clippedWipeUpload
          ? state.output.map((n, i) => n + state.maskOrigin[i] - origin[i])
          : null;
    await this.upload(alpha ? state.work : state.destination, origin, positionedOutput);
    state.active = 0;
  }
  async drawTick() {
    const state = this.state;
    if (!cpuKinds.has(this.record.kind)) return;
    if (!state.active || !state.initialized) return;
    const alpha = this.record.kind === 28 || this.record.kind === 31,
      elapsed = this.elapsed(),
      end = state.duration + ([30, 31].includes(this.record.kind) ? state.blendDuration : 0);
    if (elapsed >= end) {
      if (alpha || this.positionedWipeMask) state.maskOrigin = [0, 0];
      if (alpha) await this.upload(state.work);
      else await this.upload(state.destination, state.destinationOrigin);
      state.active = 0;
      return;
    }
    if (this.clippedWipeUpload && (!state.blendWidth || !state.blendHeight)) return;
    await this.calculate(elapsed);
    if (this.clippedWipeUpload)
      await this.upload(state.work, state.maskOrigin, state.output, [
        state.blendWidth,
        state.blendHeight,
      ]);
    else
      await this.upload(
        state.work,
        alpha ? state.maskOrigin : [0, 0],
        alpha ? state.output : null,
        null,
        this.lastChanged,
      );
  }
  snapshot() {
    return { state: structuredClone(this.state), rainGraph: this.rainGraph?.snapshot() ?? null };
  }
  restore(saved) {
    this.texturePublication = null;
    this.lastChanged = null;
    this.diffBounds = null;
    this.diffSourceRevision = -1;
    this.diffDestinationRevision = -1;
    this.vramDiffOnly = false;
    this.vramExpectedRevision = -1;
    this.state = structuredClone(saved.state);
    if (saved.rainGraph) {
      const sequence = this.world.graphics.renderSequence;
      this.createRainGraph();
      this.rainGraph.restore(saved.rainGraph);
      this.world.graphics.renderSequence = sequence;
    }
  }
  async close() {
    if (this.closed) return;
    if ([18, 19, 20].includes(this.record.kind) && this.state.capability) await this.stopGeometry();
    this.rainGraph?.closeGraph();
    await this.releaseWork();
    this.owner.tasks.delete(this.record.id);
    this.closed = true;
  }
}
export function installNativeAreaEffects(world) {
  const area = (world.areaEffects = new NativeAreaEffects(world));
  for (const kind of NATIVE_AREA_EFFECT_KINDS)
    world.objects.register(kind, (record, _objects, options) => area.create(record, options));
  installNativeAreaEffectCommands(world);
}
