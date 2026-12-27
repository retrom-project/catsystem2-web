// SPDX-License-Identifier: MPL-2.0
import { originalFeature, originalView } from './original-adapter.mjs';
import { truncateFloat32 } from '../ppi/numeric.mjs';
import { mapABIMessage } from './abi/messages.mjs';
import { nativeABI, nativeABIBehavior } from './abi/index.mjs';
import { bitsFloat, floatBits, nativeReply } from '../kcs.mjs';
import { affineBitmap, prepareBitmapAffine } from './image-affine.mjs';
import { nativeBitmapPixels, nativeBitmapState } from './image.mjs';
import { NativeGraphicsPacket } from './graphics-task.mjs';
import { nativeEngineWord } from './engine-message.mjs';
import { nativeRectangleUnion } from './windows-rectangles.mjs';
import { openImage } from '../formats/hg3.mjs';
import { RetainedAnimation, hasValidAnimationHeader } from './retained-animation.mjs';
import { nativeCategoryFilename, readNativeResource } from './resource-file.mjs';
import { nativeDataFormat } from './data-text.mjs';
export class NativeDrawTask {
  constructor(graphics, record) {
    this.graphics = graphics;
    this.world = graphics.world;
    this.record = record;
    this.base = this.world.base(record);
    this.state = {
      renderer: null,
      offset: nativeABI(this.world.profile).graphics.drawDefaultOffsetZero ? [0, 0] : null,
      enabled: 1,
      pending: 0,
      baseImage: null,
      baseVisible: false,
      basePlane: 0,
      dirty: true,
      registrations: [],
    };
    this.legacyAnmEnabled = 1;
    this.legacyAnms = new Map();
    if (nativeABI(this.world.profile).graphics.drawNativeRasterGate)
      this.state.nativeRasterGate = 1;
  }
  retained() {
    return this.world.retainedDraw;
  }
  async message(words, context = {}) {
    const { payload } = context;
    const [sender, message, w, l] = words;
    if (
      !this.state.renderer &&
      [288, 298, 299].includes(message) &&
      nativeABI(this.world.profile).graphics.drawCountAndLayerRequireRenderer
    )
      throw new Error('The Draw count and layer messages require an initialized renderer');
    const store = (address, value) =>
      payload
        ? payload.store(address, value)
        : this.world.objects.machine(context.nativeSenderWorldID ?? sender).store(address, value);
    const load = (address) =>
      payload
        ? payload.load(address)
        : this.world.objects.machine(context.nativeSenderWorldID ?? sender).load(address);
    const key = (sender | (w << 16)) >>> 0;
    switch (message) {
      case 3:
        if (!nativeABI(this.world.profile).graphics.drawRetirementRetainsResources)
          await this.close();
        return this.base.message(words, context);
      case 19:
        return 0; // Explicit original message handler branch.
      case 279: {
        if (this.state.renderer) await this.releaseRenderer();
        const bitmap = this.graphics.images.create(w, l, this.record.id);
        this.state.renderer = {
          bitmap,
          width: w,
          height: l,
          items: [],
          clearColor: 0,
          dirty: true,
          dirtyRects: [],
        };
        if (!this.state.basePlane) {
          const id = await this.world.objects.create({
            kind: 2,
            parent: this.record.id,
            creator: this.record.id,
            name: 'base plane',
          });
          this.state.basePlane = id;
          const [width, height] = this.graphics.virtualSize(),
            shape = new NativeGraphicsPacket([
              0,
              0,
              0,
              floatBits(width),
              floatBits(height),
              32,
              1,
              -1,
            ]);
          await this.graphics.send(id, this.record.id, 41, 0, 0, shape);
          await this.graphics.send(id, this.record.id, 47, 0, 0, null, 1);
          await this.setBasePriority(1000);
        }
        return 0;
      }
      case 280:
      case 282: {
        if (!this.state.renderer) return 0;
        const fields = Array.from({ length: 15 }, (_, i) => load(l + i * 4));
        if (this.legacyAnms.has(w >>> 0)) {
          await this.updateLegacyAnimation(w >>> 0, key, {
            position: fields.slice(4, 6).map(bitsFloat),
            alpha: fields[11],
            visible: Boolean(fields[12]),
            aux: fields[14],
          });
          return 0;
        }
        if (context.imageOwnerHandle !== undefined) {
          fields[3] = context.imageOwnerHandle;
          const retained = this.retained();
          await retained.bind(this, key, fields);
          return 0;
        }
        if (fields.slice(1, 4).some(Boolean)) {
          if (context.nativePointer)
            throw new Error('Draw retained inputs require JavaScript resource handles');
          const retained = this.retained();
          await retained.bind(this, key, fields);
          return 0;
        }
        if (!fields[0]) {
          if (fields.slice(1, 4).some(Boolean))
            throw new Error(
              `Drawing task ${this.record.id} source class ${fields.slice(0, 4)} requires its native resource adapter`,
            );
          return 0;
        }
        if (context.nativePointer)
          fields[0] = await originalFeature(
            this.world,
            'graphics-platform',
            'imageHandle',
            fields[0],
            context.nativeSenderWorldID ?? sender,
          );
        await this.upsert(key, {
          image: fields[0],
          position: fields.slice(4, 6).map(bitsFloat),
          base: fields.slice(6, 8).map(bitsFloat),
          rotation: bitsFloat(fields[8]),
          scale: fields.slice(9, 11).map(bitsFloat),
          alpha: fields[11],
          visible: Boolean(fields[12]),
          mode: fields[13],
          aux: fields[14],
        });
        return 0;
      }
      case 281:
        await this.removeLegacyAnimation(w >>> 0);
        await this.remove(key);
        return 0;
      case 283:
        this.state.offset = [w | 0, l | 0];
        return 0;
      case 284:
        if (!this.state.offset)
          throw new Error(`Drawing task ${this.record.id} output offset has not been initialized`);
        store(w, this.state.offset[0]);
        store(l, this.state.offset[1]);
        return 0;
      case 285: {
        if (
          !this.state.renderer &&
          nativeABI(this.world.profile).graphics.drawBitmapRequiresRenderer
        )
          throw new Error('The Draw bitmap query requires an initialized renderer');
        const handle = this.state.renderer?.bitmap || 0;
        store(
          l,
          handle && context.nativePointer
            ? await originalFeature(this.world, 'bitmap-memory', 'wrapper', handle)
            : handle,
        );
        return 0;
      }
      case 286: {
        const policy = nativeABIBehavior(this.world.profile, 'graphics.drawEnablePendingPolicy');
        if (policy !== 'value' && policy !== 'rising-edge')
          throw new Error('Unreviewed Draw enable pending policy');
        const value = l >>> 0;
        this.state.pending =
          policy === 'value' ? value : Number(this.state.enabled === 0 && value !== 0);
        this.state.enabled = value;
        if (value) {
          this.state.dirty = true;
          if (nativeABI(this.world.profile).graphics.drawNativeRasterGate)
            this.state.nativeRasterGate = 1;
        }
        return 0;
      }
      case 288:
        return this.state.renderer?.items.length || 0;
      case 287: {
        const item = this.entry(key);
        this.retained()?.visible(this, key, l);
        if (item && item.visible !== Boolean(l)) {
          this.mark(item);
          item.visible = Boolean(l);
          this.mark(item);
        }
        return 0;
      }
      case 289: {
        const item = this.entry(key);
        if (item) {
          const rect =
            l || payload
              ? Array.from(
                  { length: 4 },
                  (_, i) => nativeEngineWord(load(l + i * 4), 'Draw clip RECT') | 0,
                )
              : null;
          if (rect?.every((word, i) => word === item.clip[i])) return 0;
          if (rect) this.mark(item);
          item.clip =
            rect && rect[0] < rect[2] && rect[1] < rect[3]
              ? rect
              : [0, 0, this.state.renderer.width, this.state.renderer.height];
          await this.retained()?.clip(this, key, item.clip);
          if (rect) this.mark(item);
        }
        return 0;
      }
      case 290:
      case 310:
        if (nativeABI(this.world.profile).graphics.drawNativeRasterGate)
          this.state.nativeRasterGate = 1;
        this.state.dirty = true;
        await this.render(
          message === 310 ? Array.from({ length: 4 }, (_, i) => load(l + i * 4) | 0) : null,
        );
        return 0;
      case 291: {
        const renderer = this.state.renderer;
        if (renderer) {
          for (const item of [...renderer.items]) await this.remove(item.key);
          await this.retained()?.removeSurface(this);
          await this.graphics.images
            .get(renderer.bitmap)
            .fill(0, 0, renderer.width, renderer.height, renderer.clearColor);
          renderer.dirtyRects = [[0, 0, renderer.width, renderer.height]];
          if (this.state.baseVisible) await this.insertBaseImage();
        }
        return 0;
      }
      case 292:
        if (nativeABI(this.world.profile).graphics.drawNativeRasterGate)
          this.state.nativeRasterGate = 1;
        this.state.dirty = true;
        if (this.state.renderer)
          await this.render([0, 0, this.state.renderer.width, this.state.renderer.height], true);
        return 0;
      case 293: {
        if (!this.state.renderer) return 0;
        const name = payload
          ? payload.string(l)
          : this.world.objects.machine(context.nativeSenderWorldID ?? sender).string(l);
        await this.retained().load(this, key, name);
        return 0;
      }
      case 295:
        if (this.state.renderer) await this.retained().enable(this, key, l);
        return 0;
      case 296: {
        const image =
          context.nativePointer && l
            ? await originalFeature(
                this.world,
                'graphics-platform',
                'imageHandle',
                load(l),
                this.record.id,
              )
            : l;
        await this.setBaseImage(
          image,
          w ? Array.from({ length: 4 }, (_, i) => load(w + i * 4) | 0) : null,
        );
        return 0;
      }
      case 297: {
        await this.setBasePriority(l | 0);
        return 0;
      }
      case 298: {
        const item = this.entry(key);
        if (!item) return 0;
        store(l, this.retained()?.layer(this, key) ?? item.layer);
        return 1;
      }
      case 299: {
        const item = this.entry(key);
        if (item) {
          const invalidate =
            nativeABI(this.world.profile).graphics.drawLayerChangeInvalidates !== false;
          if (invalidate) this.mark(item);
          item.layer = l | 0;
          this.retained()?.setLayer(this, key, l);
          if (invalidate) this.mark(item);
          return 1;
        }
        return 0;
      }
      case 300: {
        if (this.legacyAnms.has(w >>> 0)) {
          this.resetLegacyAnimation(w >>> 0);
          return 0;
        }
        const item = this.entry(key);
        if (item) {
          this.mark(item);
          if (this.retained()) await this.retained().refresh(this, key);
          this.mark(this.entry(key));
        }
        return 0;
      }
      case 311: {
        const sound = await this.soundTarget(),
          links = this.state.registrations,
          link = links.find((entry) => entry.key === key);
        if (l === 0xffffffff) {
          if (link) {
            await this.soundMessage(sound, 211, link.bank, 0);
            await this.setAnimationVariable(key, 0, 0);
            links.splice(links.indexOf(link), 1);
          }
        } else {
          // Reassigning a key preserves its threshold. The original enables
          // the new bank without sending a disable to the old bank.
          if (link) link.bank = l;
          else links.push({ key, bank: l, threshold: 1000 });
          await this.soundMessage(sound, 211, l, 1);
        }
        return 0;
      }
      case 312:
        if (
          this.state.renderer ||
          nativeABI(this.world.profile).graphics.drawAnimationVariableRequiresRenderer
        )
          await this.setAnimationVariable(key, load(l), load(l + 4));
        return 0;
      case 313: {
        const link = this.state.registrations.find((entry) => entry.key === key);
        if (link) link.threshold = l >>> 0;
        return 0;
      }
      case 307:
        store(l, this.entry(key)?.image || 0);
        return 0;
      case 294:
      case 305:
      case 306:
        return 0; // Explicit original drawing-task empty branches.
      case 304:
        if (nativeABI(this.world.profile).graphics.drawNativeRasterGate)
          this.state.nativeRasterGate = l >>> 0;
        this.state.dirty = nativeABI(this.world.profile).graphics.drawDirtyUsesRawWord
          ? l >>> 0
          : Boolean(l);
        return 0;
      default:
        if (message >= 279 && message <= 313 && message !== 303)
          throw new Error(
            `Native drawing message ${message} requires its complete retained renderer`,
          );
        return this.base.message(words, context);
    }
  }
  async setAnimationVariable(key, index, value) {
    if (
      !this.state.renderer &&
      nativeABI(this.world.profile).graphics.drawAnimationVariableRequiresRenderer
    )
      throw new Error('The Draw animation variable requires an initialized renderer');
    return this.retained().setAnimationVariable(this, key, index, value);
  }
  async soundTarget() {
    return nativeEngineWord(
      await this.world.sendNativeEngine(
        0,
        this.record.id,
        this.world.engineMessages.layout.rootStart + 3,
      ),
      'Draw sound task lookup',
    );
  }
  soundMessage(target, message, bank, value = 0) {
    const raw = mapABIMessage(this.world.profile, 'draw', 'raw', message);
    return this.world.sendNativeEngine(target, this.record.id, raw, bank, value);
  }
  async tick() {
    const links = this.state.registrations;
    if (!links.length) return;
    const sound = await this.soundTarget();
    for (const link of links.toSorted((a, b) => a.key - b.key)) {
      const level = nativeEngineWord(
        await this.soundMessage(sound, 212, link.bank),
        'Draw sound level query',
      );
      await this.setAnimationVariable(link.key, 0, Number(level >= link.threshold));
    }
  }
  snapshot() {
    if (!this.legacyAnms.size && this.legacyAnmEnabled === 1) return structuredClone(this.state);
    return structuredClone({
      ...this.state,
      ...(this.legacyAnmEnabled !== 1 ? { legacyAnmEnabled: this.legacyAnmEnabled } : {}),
      ...(this.legacyAnms.size
        ? {
            legacyAnms: [...this.legacyAnms.entries()].map(([entryId, entry]) => [
              entryId,
              {
                drawKey: entry.drawKey,
                bitmaps: [...entry.bitmaps],
                frameIds: [...entry.frameIds],
                anm: entry.anm.snapshot(),
                position: [...entry.position],
                alpha: entry.alpha,
                visible: entry.visible,
                aux: entry.aux,
                lastFrame: entry.lastFrame,
                lastDisplay: entry.lastDisplay,
                lastAlpha: entry.lastAlpha,
                lastOffsetX: entry.lastOffsetX,
                lastOffsetY: entry.lastOffsetY,
              },
            ]),
          }
        : {}),
    });
  }
  async loadLegacyAnimation(entryId, anmName, imageDataHandle) {
    entryId >>>= 0;
    await this.removeLegacyAnimation(entryId);
    if (!anmName || !imageDataHandle) return;
    const fileName = anmName.includes('.') ? anmName : `${anmName}.anm`;
    const candidates = [
      nativeCategoryFilename(this.world.game, fileName, 'image'),
      fileName,
      anmName,
    ].filter(Boolean);
    let anmBytes = null;
    for (const candidate of new Set(candidates)) {
      anmBytes = await readNativeResource(this.world, candidate, 3);
      if (anmBytes !== null) break;
    }
    if (!anmBytes || !hasValidAnimationHeader(anmBytes)) return;
    const buffers = this.world.runtime.imageDataBuffers;
    const rawImage = buffers.data(buffers.pointer(imageDataHandle));
    if (!rawImage?.length) return;
    const image = await openImage(rawImage);
    const frames = image.frames?.length ? image.frames : image.frame(0) ? [image.frame(0)] : [];
    const bitmaps = [];
    const frameIds = [];
    try {
      for (const frame of frames) {
        await image.decode(frame);
        const handle = this.graphics.images.addDecoded(image, frame);
        const bmp = this.graphics.images.get(handle);
        bmp.owner = this.record.id;
        bmp.state.bpp = 4;
        bitmaps.push(handle);
        frameIds.push(frame.id ?? frameIds.length);
      }
    } catch (error) {
      for (const handle of bitmaps) await this.graphics.images.release(handle);
      throw error;
    }
    const anm = new RetainedAnimation(anmBytes, this.world.random);
    anm.maxFrameKey = frameIds.length ? Math.max(...frameIds) : 0;
    anm.start(this.world.frame ?? 0);
    this.legacyAnms.set(entryId, {
      drawKey: null,
      bitmaps,
      frameIds,
      anm,
      position: [0, 0],
      alpha: 255,
      visible: false,
      aux: 0,
      lastFrame: -1,
      lastDisplay: -1,
      lastAlpha: -1,
      lastOffsetX: 0,
      lastOffsetY: 0,
    });
  }
  legacyAnimationBitmap(entryId, frameIndex) {
    const entry = this.legacyAnms.get(entryId >>> 0);
    if (!entry) return 0;
    const index = frameIndex >>> 0;
    return index < entry.bitmaps.length ? entry.bitmaps[index] : 0;
  }
  setLegacyAnimationEnabled(enabled) {
    const value = enabled >>> 0;
    this.legacyAnmEnabled = value;
    if (value) {
      for (const entry of this.legacyAnms.values()) entry.lastFrame = -1;
    }
  }
  resetLegacyAnimation(entryId) {
    const entry = this.legacyAnms.get(entryId >>> 0);
    if (!entry) return;
    entry.anm.reset();
    entry.anm.start(this.world.frame ?? 0);
    entry.lastFrame = -1;
  }
  legacyFrameBitmap(entry) {
    if (!entry.bitmaps.length) return 0;
    const target = entry.anm.output.frame;
    if (target === 0xffffffff) return entry.bitmaps[0];
    const byId = entry.frameIds.indexOf(target);
    if (byId >= 0) return entry.bitmaps[byId];
    return target < entry.bitmaps.length ? entry.bitmaps[target] : entry.bitmaps[0];
  }
  async syncLegacyAnimationItem(entry) {
    if (!this.state.renderer || entry.drawKey === null) return;
    const bitmap = this.legacyFrameBitmap(entry);
    if (!bitmap) return;
    const out = entry.anm.output;
    const combinedAlpha = Math.max(0, Math.min(255, Math.floor((entry.alpha * out.alpha) / 255)));
    await this.upsert(entry.drawKey, {
      image: bitmap,
      borrowedBitmap: true,
      position: [entry.position[0] + out.x, entry.position[1] + out.y],
      base: [0, 0],
      rotation: 0,
      scale: [1, 1],
      alpha: combinedAlpha,
      visible: entry.visible && Boolean(out.display),
      mode: 0,
      aux: entry.aux,
    });
    this.state.dirty = true;
  }
  async updateLegacyAnimation(entryId, drawKey, values) {
    const entry = this.legacyAnms.get(entryId >>> 0);
    if (!entry) return;
    entry.drawKey = drawKey >>> 0;
    entry.position = [...values.position];
    entry.alpha = values.alpha;
    entry.visible = values.visible;
    entry.aux = values.aux;
    await this.syncLegacyAnimationItem(entry);
  }
  async tickLegacyAnimations(frame) {
    for (const entry of this.legacyAnms.values()) {
      entry.anm.step(frame);
      const out = entry.anm.output;
      if (
        out.frame !== entry.lastFrame ||
        out.display !== entry.lastDisplay ||
        out.alpha !== entry.lastAlpha ||
        out.x !== entry.lastOffsetX ||
        out.y !== entry.lastOffsetY
      ) {
        entry.lastFrame = out.frame;
        entry.lastDisplay = out.display;
        entry.lastAlpha = out.alpha;
        entry.lastOffsetX = out.x;
        entry.lastOffsetY = out.y;
        await this.syncLegacyAnimationItem(entry);
      }
    }
  }
  async removeLegacyAnimation(entryId) {
    const entry = this.legacyAnms.get(entryId >>> 0);
    if (!entry) return;
    this.legacyAnms.delete(entryId >>> 0);
    for (const handle of entry.bitmaps) {
      if (handle) await this.graphics.images.release(handle);
    }
  }
  async clearLegacyAnimations() {
    for (const entryId of [...this.legacyAnms.keys()]) {
      await this.removeLegacyAnimation(entryId);
    }
  }
  async insertBaseImage() {
    if (!this.state.renderer || !this.state.baseImage) return;
    (
      await this.upsert(0, {
        image: this.state.baseImage,
        position: [0, 0],
        base: [0, 0],
        rotation: 0,
        scale: [1, 1],
        alpha: 255,
        visible: true,
        mode: 0,
        aux: 0,
      })
    ).layer = 0;
  }
  async setBaseImage(handle, rect = null) {
    await this.remove(0);
    if (handle) {
      const source = this.graphics.images.get(handle),
        copy = rect
          ? await source.crop(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1])
          : source.clone();
      if (copy) {
        if (this.state.baseImage) await this.graphics.images.release(this.state.baseImage);
        copy.owner = this.record.id;
        this.state.baseImage = this.graphics.images.add(copy);
      }
      await this.insertBaseImage();
    }
    this.state.baseVisible = Boolean(handle);
    if (this.state.basePlane)
      await this.graphics.send(
        this.state.basePlane,
        this.record.id,
        47,
        0,
        Number(this.state.baseVisible),
        null,
        1,
      );
  }
  async setBasePriority(priority) {
    if (this.state.basePlane)
      await this.graphics.send(
        this.state.basePlane,
        this.record.id,
        49,
        0,
        0,
        new NativeGraphicsPacket([0, 0, floatBits(priority)]),
        1,
      );
  }
  entry(key) {
    return this.state.renderer?.items.find((item) => item.key === key >>> 0);
  }
  bounds(item) {
    if (!item.image) return [0, 0, 0, 0];
    if (item.mode) {
      const renderer = this.state.renderer,
        image = this.graphics.images.get(item.image),
        state = nativeBitmapState(image);
      return prepareBitmapAffine({
        width: renderer.width,
        height: renderer.height,
        sourceWidth: item.rasterGeometry?.width ?? image.width,
        sourceHeight: item.rasterGeometry?.height ?? image.height,
        position: item.position,
        base: [
          Math.fround(item.base[0] - (item.rasterGeometry?.offsetX ?? state.offsetX)),
          Math.fround(item.base[1] - (item.rasterGeometry?.offsetY ?? state.offsetY)),
        ],
        rotation: item.rotation,
        scale: item.scale,
      }).area;
    }
    const image = this.graphics.images.get(item.image),
      state = nativeBitmapState(image),
      x =
        (((item.rasterGeometry?.offsetX ?? state.offsetX) | 0) +
          truncateFloat32(item.position[0]) -
          truncateFloat32(item.base[0])) |
        0,
      y =
        (((item.rasterGeometry?.offsetY ?? state.offsetY) | 0) +
          truncateFloat32(item.position[1]) -
          truncateFloat32(item.base[1])) |
        0;
    return [
      x,
      y,
      x + (item.rasterGeometry?.width ?? image.width),
      y + (item.rasterGeometry?.height ?? image.height),
    ];
  }
  mark(item, previous = false) {
    let bounds = previous ? item.dirtyBounds : this.bounds(item);
    if (!bounds) throw new Error('Drawing entry has no previous dirty bounds');
    const accumulate = !previous && nativeABI(this.world.profile).graphics.drawAccumulatesBounds;
    if (accumulate) bounds = nativeRectangleUnion(item.dirtyBounds ?? [0, 0, 0, 0], bounds);
    // The shared correction covers scalar invalidation. Accumulated affine
    // bounds retain their existing clip rule until that original path is proved.
    if (!item.mode || accumulate)
      bounds = [
        Math.max(bounds[0], item.clip[0]),
        Math.max(bounds[1], item.clip[1]),
        Math.min(bounds[2], item.clip[2]),
        Math.min(bounds[3], item.clip[3]),
      ];
    if (bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) bounds = [0, 0, 0, 0];
    item.dirtyBounds = bounds;
    if (!item.visible || !item.image) return;
    this.state.renderer.dirtyRects.push([...bounds]);
    this.state.renderer.dirty = true;
  }
  async upsert(key, values) {
    const renderer = this.state.renderer,
      old = this.entry(key);
    // Original resource setters may already have destroyed the previous bitmap.
    // Its last valid geometry still invalidates the pixels it occupied.
    if (old) this.mark(old, true);
    if (!values.image && !nativeABI(this.world.profile).graphics.retainedEmptySources) {
      const encoded =
        nativeABI(this.world.profile).graphics.drawEncodedEmptySources &&
        this.retained()?.record(this, key);
      if (!encoded || encoded.kind !== 1 || encoded.source !== values.retained)
        throw new Error('The empty Draw source has no reviewed ABI binding');
    }
    const source = values.image && this.graphics.images.get(values.image),
      alias = !source
        ? 0
        : values.borrowedBitmap
          ? values.image
          : old?.image &&
              !old.borrowedBitmap &&
              this.graphics.images.get(old.image).dataHandle === source.dataHandle
            ? old.image
            : this.graphics.images.alias(values.image, this.record.id);
    const item = {
      ...values,
      ...(nativeABI(this.world.profile).graphics.drawAccumulatesBounds && old
        ? { dirtyBounds: old.dirtyBounds }
        : {}),
      key: key >>> 0,
      layer: old?.layer ?? key >>> 16,
      image: alias,
      clip: old?.clip || [0, 0, renderer.width, renderer.height],
    };
    if (old) {
      renderer.items.splice(renderer.items.indexOf(old), 1, item);
      if (old.image && !old.borrowedBitmap && old.image !== alias)
        await this.graphics.images.release(old.image);
    } else renderer.items.push(item);
    this.mark(item);
    return item;
  }
  async remove(key) {
    const removed = await this.removeEntry(key);
    await this.retained()?.remove(this, key);
    return removed;
  }
  async removeEntry(key) {
    const renderer = this.state.renderer,
      item = this.entry(key);
    if (item) {
      this.mark(item, true);
      renderer.items.splice(renderer.items.indexOf(item), 1);
      if (item.image && !item.borrowedBitmap) await this.graphics.images.release(item.image);
    }
    return Boolean(item);
  }
  async rasterize(item, region) {
    if (!item.image || !item.visible || !item.alpha) return;
    if (item.mode) {
      const input = this.graphics.images.get(item.image),
        inputState = nativeBitmapState(input),
        output = this.graphics.images.get(this.state.renderer.bitmap),
        outputState = nativeBitmapState(output);
      if (inputState.bpp !== 4 || outputState.bpp !== 4)
        throw new Error(
          `Drawing task ${this.record.id} affine bitmap formats ${inputState.bpp}→${outputState.bpp} require their native format conversion`,
        );
      affineBitmap(
        await nativeBitmapPixels(output),
        output.width,
        output.height,
        await nativeBitmapPixels(input),
        input.width,
        input.height,
        {
          position: item.position,
          base: [
            Math.fround(item.base[0] - inputState.offsetX),
            Math.fround(item.base[1] - inputState.offsetY),
          ],
          rotation: item.rotation,
          scale: item.scale,
          alpha: item.alpha,
          clip: [
            Math.max(item.clip[0], region[0]),
            Math.max(item.clip[1], region[1]),
            Math.min(item.clip[2], region[2]),
            Math.min(item.clip[3], region[3]),
          ],
        },
      );
      outputState.source = null;
      output.changed();
      return;
    }
    const image = this.graphics.images.get(item.image),
      bounds = this.bounds(item),
      source = nativeBitmapState(image).clip;
    const area = [
      Math.max(bounds[0] + source[0], item.clip[0], region[0], 0),
      Math.max(bounds[1] + source[1], item.clip[1], region[1], 0),
      Math.min(bounds[0] + source[2], item.clip[2], region[2], this.state.renderer.width),
      Math.min(bounds[1] + source[3], item.clip[3], region[3], this.state.renderer.height),
    ];
    if (area[0] >= area[2] || area[1] >= area[3]) return;
    const pixels = await nativeBitmapPixels(image),
      opaque =
        item.alpha === 255 && pixels.every((value, index) => index % 4 !== 3 || value === 255);
    await this.graphics.images.get(this.state.renderer.bitmap).blit(image, {
      dx: area[0],
      dy: area[1],
      sx: area[0] - bounds[0],
      sy: area[1] - bounds[1],
      width: area[2] - area[0],
      height: area[3] - area[1],
      copy: opaque,
      alpha: item.alpha,
    });
  }
  invalidatedSurfaceTarget() {
    const device = this.world.graphics?.device,
      target = this.world.stageRenderer?.surfaceTargets?.get(this.record.id);
    return target && target.contentValid === false && device?.ready ? target : null;
  }
  async render(region = null, forceOutput = false) {
    const { renderer, dirty, enabled, offset } = this.state;
    if (!renderer) return;
    const invalidatedTarget = this.invalidatedSurfaceTarget();
    if (!dirty && !invalidatedTarget) return;
    if (!offset)
      throw new Error(`Drawing task ${this.record.id} output offset has not been initialized`);
    if (invalidatedTarget) {
      this.state.dirty = true;
      renderer.dirty = true;
      renderer.dirtyRects = [[0, 0, renderer.width, renderer.height]];
    }
    const bitmap = this.graphics.images.get(renderer.bitmap),
      areas = region ? [region] : renderer.dirtyRects;
    if (renderer.externalPaint) areas.push([0, 0, renderer.width, renderer.height]);
    const nativeRenderer = this.retained();
    if (nativeRenderer) await nativeRenderer.rasterize(this, areas, forceOutput);
    else
      for (const area of areas) {
        if (!renderer.externalPaint)
          await bitmap.fill(
            area[0],
            area[1],
            area[2] - area[0],
            area[3] - area[1],
            renderer.clearColor,
          );
        for (const item of renderer.items.toSorted((a, b) => a.layer - b.layer || a.key - b.key))
          await this.rasterize(item, area);
        if (enabled || forceOutput) await this.graphics.output(bitmap, offset, area);
      }
    if (!nativeRenderer && enabled && this.state.pending && !areas.length)
      await this.graphics.output(bitmap, offset);
    if (
      invalidatedTarget &&
      invalidatedTarget.contentValid === false &&
      this.world.stageRenderer?.gpu?.uploadRenderTarget &&
      invalidatedTarget.width === bitmap.width &&
      invalidatedTarget.height === bitmap.height
    )
      this.world.stageRenderer.gpu.uploadRenderTarget(invalidatedTarget, {
        width: bitmap.width,
        height: bitmap.height,
        rgba: await nativeBitmapPixels(bitmap),
      });
    if (forceOutput || (enabled && (this.state.pending || areas.length))) this.state.pending = 0;
    renderer.dirty = false;
    renderer.externalPaint = false;
    if (!region) renderer.dirtyRects = [];
  }
  restore(state) {
    if (
      nativeABI(this.world.profile).graphics.drawNativeRasterGate &&
      (!Number.isInteger(state.nativeRasterGate) ||
        state.nativeRasterGate < 0 ||
        state.nativeRasterGate > 0xffffffff)
    )
      throw new Error('Native Draw restore requires its owned raster gate word');
    const cloned = structuredClone(state);
    const savedAnms = cloned.legacyAnms;
    const savedEnabled = cloned.legacyAnmEnabled;
    delete cloned.legacyAnms;
    delete cloned.legacyAnmEnabled;
    this.state = cloned;
    this.legacyAnmEnabled = savedEnabled !== undefined ? savedEnabled >>> 0 : 1;
    this.legacyAnms = new Map(
      Array.isArray(savedAnms)
        ? savedAnms.map(([entryId, entry]) => [
            entryId >>> 0,
            {
              ...entry,
              anm: RetainedAnimation.restore(entry.anm, this.world.random),
            },
          ])
        : [],
    );
  }
  async drawTick(frame) {
    if (this.state.renderer && this.legacyAnmEnabled !== 0 && this.legacyAnms.size) {
      await this.tickLegacyAnimations(frame);
    }
    const invalidatedTarget = this.invalidatedSurfaceTarget();
    if (
      !this.state.renderer ||
      (!invalidatedTarget &&
        (nativeABI(this.world.profile).graphics.drawNativeRasterGate
          ? !this.state.nativeRasterGate
          : !this.state.dirty))
    )
      return;
    await this.retained()?.update(this, frame);
    await this.render();
  }
  async close() {
    if (this.graphics.deferFinalSurfaceClose(this)) return;
    await this.clearLegacyAnimations();
    if (this.state.renderer) await this.releaseRenderer();
    if (this.state.baseImage) await this.graphics.images.release(this.state.baseImage);
    this.state.baseImage = null;
    this.graphics.drawTasks.delete(this.record.id);
    this.graphics.fesSurfaces.delete(this.record.id);
  }
  async releaseRenderer() {
    await this.clearLegacyAnimations();
    for (const item of [...this.state.renderer.items]) await this.removeEntry(item.key);
    await this.retained()?.removeSurface(this);
    await originalView(this.world, 'releaseOwnerImages', this.record.id);
    await this.graphics.images.release(this.state.renderer.bitmap);
    this.state.renderer = null;
  }
  async resizeRenderer(width, height) {
    const renderer = this.state.renderer;
    if (!renderer) return;
    await this.graphics.images.release(renderer.bitmap);
    renderer.bitmap = this.graphics.images.create(width, height, this.record.id);
    renderer.width = width;
    renderer.height = height;
    renderer.dirty = true;
    renderer.dirtyRects = [[0, 0, width, height]];
    renderer.externalPaint = false;
  }
}

export const NATIVE_DRAW_IDS = Object.freeze([
  0x100, 0x101, 0x102, 0x103, 0x104, 0x105, 0x106, 0x107, 0x108, 0x153, 0x154, 0x155, 0x156, 0x1c7,
  0x1ce, 0x1cf, 0x1d0, 0x216, 0x291, 0x297, 0x35e,
]);
export async function nativeDraw(id, args, _machine, task, world) {
  if (!NATIVE_DRAW_IDS.includes(id)) return undefined;
  const graphics = {
      send: (target, sender, message, w = 0, l = 0, payload) =>
        world.sendNativeEngine(target, sender, message, w, l, payload ? { payload } : {}),
    },
    done = () => nativeReply(2);
  const packet = (words = []) => {
    const data = new Uint32Array(Math.max(16, words.length));
    data.set(words);
    return {
      load: (at) => data[at / 4],
      store: (at, value) => {
        data[at / 4] = value;
      },
    };
  };
  switch (id) {
    case 0x297: {
      const target = world.resolveTaskID(args[0], task.id),
        draw = world.graphics.drawTasks.get(target);
      if (!draw) throw new Error('Renderer resize requires a Draw task');
      await draw.resizeRenderer(args[1] >>> 0, args[2] >>> 0);
      return done();
    }
    case 0x100:
      await graphics.send(args[0], task.id, 279, args[1], args[2]);
      return done();
    case 0x101:
    case 0x103: {
      const fields = new Array(15).fill(0);
      fields[0] = args[2];
      if (nativeABI(world.profile).graphics.drawCompactPacket) {
        const visibleLast = nativeABI(world.profile).graphics.drawCompactVisibleLast;
        fields.splice(
          4,
          10,
          floatBits(args[3] | 0),
          floatBits(args[4] | 0),
          0,
          0,
          0,
          floatBits(1),
          floatBits(1),
          Math.min(255, args[5] >>> 0),
          visibleLast ? args[7] : args[6],
          visibleLast ? 0 : args[7],
        );
      } else {
        fields.splice(
          4,
          10,
          ...args.slice(3, 10),
          Math.min(255, args[10] >>> 0),
          args[11],
          args[12],
        );
      }
      await graphics.send(args[0], task.id, id === 0x101 ? 280 : 282, args[1], 0, packet(fields));
      return done();
    }
    case 0x102:
      await graphics.send(args[0], task.id, 281, args[1]);
      return done();
    case 0x104:
      await graphics.send(args[0], task.id, 283, args[1], args[2]);
      return done();
    case 0x105: {
      const output = new NativeGraphicsPacket([], { unwritten: [0] });
      await graphics.send(args[0], task.id, 285, 0, 0, output);
      return nativeReply(1, nativeEngineWord(output.load(0), 'Draw bitmap query'));
    }
    case 0x106:
      await graphics.send(args[0], task.id, 286, 0, args[1]);
      return done();
    case 0x108:
      await graphics.send(args[0], task.id, 288);
      return done();
    case 0x107:
      await graphics.send(args[0], task.id, 287, args[1], args[2]);
      return done();
    case 0x153:
      await graphics.send(
        args[0],
        task.id,
        289,
        args[1],
        0,
        packet([args[2], args[3], args[2] + args[4], args[3] + args[5]]),
      );
      return done();
    case 0x154:
    case 0x155:
    case 0x156:
      await graphics.send(args[0], task.id, id === 0x154 ? 290 : id === 0x155 ? 291 : 292);
      return done();
    case 0x1c7:
      await graphics.send(args[0], task.id, 296, 0, args[1]);
      return done();
    case 0x216:
      await graphics.send(args[0], task.id, 304, 0, args[1]);
      return done();
    case 0x35e:
      await graphics.send(args[0], task.id, 310, 0, 0, packet(args.slice(1, 5)));
      return done();
    case 0x291:
    case 0x1ce: {
      const output = packet([id === 0x1ce ? 0xffffffff : 0]);
      await graphics.send(args[0], task.id, id === 0x291 ? 307 : 298, args[1], 0, output);
      return nativeReply(1, output.load(0));
    }
    case 0x1cf:
      await graphics.send(args[0], task.id, 299, args[1], args[2]);
      return done();
    case 0x1d0:
      if (args.length !== 2) throw new Error('Native retained refresh expects two arguments');
      await graphics.send(args[0], task.id, 300, args[1], 0);
      return done();
  }
}

export function installLegacyDrawAnimationCommands(world) {
  const entries = nativeABI(world.profile).tables.main.entries;
  if (entries[429]?.status !== 'recovered') return;
  const resolveDraw = (targetWord, task) => {
    const id = world.resolveTaskID(targetWord >>> 0, task.id);
    return id !== null ? (world.graphics.drawTasks.get(id) ?? null) : null;
  };
  world.runtime.register('main', 429, async (args, machine, task) => {
    if (args.length !== 4) throw new Error('Legacy draw animation load expects four arguments');
    const draw = resolveDraw(args[0], task);
    if (draw) {
      const bytes = nativeDataFormat(args, machine, world.runtime.services, 2);
      const name = bytes ? new TextDecoder('shift_jis').decode(bytes) : '';
      await draw.loadLegacyAnimation(args[1] >>> 0, name, args[3] >>> 0);
    }
    return nativeReply(2);
  });
  world.runtime.register('main', 432, (args, _machine, task) => {
    if (args.length !== 3)
      throw new Error('Legacy draw animation bitmap query expects three arguments');
    const draw = resolveDraw(args[0], task);
    return nativeReply(1, draw ? draw.legacyAnimationBitmap(args[1] >>> 0, args[2] >>> 0) : 0);
  });
  world.runtime.register('main', 439, (args, _machine, task) => {
    if (args.length !== 2) throw new Error('Legacy draw animation enable expects two arguments');
    const draw = resolveDraw(args[0], task);
    if (draw) draw.setLegacyAnimationEnabled(args[1] >>> 0);
    return nativeReply(2);
  });
}
