// SPDX-License-Identifier: MPL-2.0
import { originalView } from './original-adapter.mjs';
import { encodeSparseBytes, decodeSparseBytes } from './sparse-bytes.mjs';
import { NativeBitmapFactories } from './bitmap-factory.mjs';
import { nativeABI } from './abi/index.mjs';
import { nativeImagePathParts, nativeBmpDisposition } from './image-file.mjs';
import { readNativeResource, nativeCategoryFilename } from './resource-file.mjs';
import { ImageStore, HG3 } from '../formats/hg3.mjs';
import { UnsupportedNativeImageFormat, rasterImageHeader } from '../formats/raster.mjs';
import { PSD } from '../formats/psd.mjs';
import { SceneImagePreparation } from './scene-image-preparation.mjs';
import { parseNativeInteger } from './standard.mjs';
import {
  blendPackedRow,
  packedBitmapWords,
  copyBitmapRow,
  blendTypePixel,
  blendTypeRGBPixel,
} from './raster-kernel.mjs';
const f = Math.fround;
const retainedBackings = new WeakMap();
const ownedBitmaps = new WeakSet(),
  ownedBitmapStates = new WeakSet(),
  borrowedBitmapStates = new WeakSet(),
  borrowedBitmapBuffers = new WeakSet(),
  ownedBitmapAccess = Symbol();
const bitmapBuffer = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8ClampedArray.prototype),
  'buffer',
).get;
const dataViewBuffer = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer').get;
function bitmapViewBuffer(view) {
  try {
    return Reflect.apply(bitmapBuffer, view, []);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return Reflect.apply(dataViewBuffer, view, []);
  }
}
function bitmapStorage(bitmap) {
  return bitmap.dataHandle
    ? bitmap.registry.handles.get(bitmap.dataHandle, 'bitmap-data')
    : bitmap._state;
}
function markBitmapBorrow(bitmap, view) {
  const state = bitmapStorage(bitmap);
  if (state && typeof state === 'object') {
    borrowedBitmapStates.add(state);
    view ??= Object.getOwnPropertyDescriptor(state, 'rgba')?.value;
  }
  borrowNativePixels(view);
}
export function borrowNativePixels(view) {
  if (ArrayBuffer.isView(view)) borrowedBitmapBuffers.add(bitmapViewBuffer(view));
}
export function nativePixelsWereBorrowed(view) {
  return ArrayBuffer.isView(view) && borrowedBitmapBuffers.has(bitmapViewBuffer(view));
}
function settleBitmapObservation(bitmap) {
  const text = bitmap.registry?.world?.text;
  if (text?.publications?.size) {
    const vram = bitmap.registry.handles.records.get(
      bitmap.registry.world.graphics.vramHandle,
    )?.value;
    if (vram?.dataHandle === bitmap.dataHandle) text.settlePublications();
  }
}
// Privileged copy/summary consumers only; never return these records to a provider.
export function nativeBitmapState(bitmap) {
  return ownedBitmaps.has(bitmap) &&
    Object.getPrototypeOf(bitmap) === NativeBitmap.prototype &&
    !Object.hasOwn(bitmap, 'state') &&
    Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'state')?.get === bitmapStateGetter
    ? bitmapStorage(bitmap)
    : bitmap.state;
}
export function nativeBitmapStorageOwned(bitmap) {
  if (!ownedBitmaps.has(bitmap) || Object.getPrototypeOf(bitmap) !== NativeBitmap.prototype)
    return false;
  if (
    bitmap.dataHandle &&
    bitmap.registry?.nativeMemory?.refs?.data?.has(bitmap.dataHandle) &&
    !bitmap.registry.nativeMemory.isOwned?.(bitmap.dataHandle)
  )
    return false;
  const state = nativeBitmapState(bitmap);
  if (!ownedBitmapStates.has(state) || borrowedBitmapStates.has(state)) return false;
  const view = Object.getOwnPropertyDescriptor(state, 'rgba')?.value;
  return ArrayBuffer.isView(view) && !borrowedBitmapBuffers.has(bitmapViewBuffer(view));
}
export function nativeBitmapPixels(bitmap, options) {
  if (
    ownedBitmaps.has(bitmap) &&
    Object.getPrototypeOf(bitmap) === NativeBitmap.prototype &&
    !Object.hasOwn(bitmap, 'pixels') &&
    Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'pixels')?.value === bitmapPixelsMethod
  )
    return Reflect.apply(bitmapPixelsMethod, bitmap, [{ ...options, [ownedBitmapAccess]: true }]);
  return options ? bitmap.pixels(options) : bitmap.pixels();
}
export function nativeBitmapFrame(bitmap, options) {
  if (
    ownedBitmaps.has(bitmap) &&
    Object.getPrototypeOf(bitmap) === NativeBitmap.prototype &&
    !Object.hasOwn(bitmap, 'frame') &&
    Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'frame')?.value === bitmapFrameMethod
  )
    return Reflect.apply(bitmapFrameMethod, bitmap, [{ ...options, [ownedBitmapAccess]: true }]);
  return options ? bitmap.frame(options) : bitmap.frame();
}
const typedArray = Object.getPrototypeOf(Uint8ClampedArray.prototype),
  ordinaryTypedProperties = new Map(
    ['buffer', 'byteOffset', 'length', 'set', 'subarray'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(typedArray, key),
    ]),
  ),
  resizableBuffer = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get;
function bitmapBlendWords(bytes) {
  if (!ArrayBuffer.isView(bytes) || Object.getPrototypeOf(bytes) !== Uint8ClampedArray.prototype)
    return null;
  for (const [key, original] of ordinaryTypedProperties) {
    const current = Object.getOwnPropertyDescriptor(typedArray, key);
    if (
      Object.hasOwn(bytes, key) ||
      Object.hasOwn(Uint8ClampedArray.prototype, key) ||
      current?.get !== original.get ||
      current?.value !== original.value
    )
      return null;
  }
  if (
    !(bytes.buffer instanceof ArrayBuffer) ||
    (resizableBuffer && Reflect.apply(resizableBuffer, bytes.buffer, []))
  )
    return null;
  return packedBitmapWords(bytes);
}
const pixelSlice = Object.getOwnPropertyDescriptor(typedArray, 'slice')?.value;
export function nativePublicationPixels(bytes) {
  return (
    !Object.hasOwn(bytes ?? {}, 'slice') &&
    !Object.hasOwn(Uint8ClampedArray.prototype, 'slice') &&
    Object.getOwnPropertyDescriptor(typedArray, 'slice')?.value === pixelSlice &&
    bitmapBlendWords(bytes) !== null
  );
}
const dimensions = (width, height, empty = false) => {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < (empty ? 0 : 1) ||
    height < (empty ? 0 : 1)
  )
    throw new Error(`Invalid native bitmap size ${width}×${height}`);
};
const size = (width, height, empty = false) => {
  dimensions(width, height, empty);
  if (width * height > 64 * 1024 * 1024)
    throw new Error(`Invalid native bitmap size ${width}×${height}`);
};
const intersect = (a, b) => {
  const rect = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return rect[0] < rect[2] && rect[1] < rect[3] ? rect : [0, 0, 0, 0];
};

function cloneBitmapState(state) {
  const out = {};
  for (const [key, value] of Object.entries(state)) {
    if (key === 'owner') continue;
    if (value === null || typeof value !== 'object') out[key] = value;
    else if (value instanceof Uint8ClampedArray || value instanceof Uint8Array)
      out[key] = value.slice();
    else if (
      Array.isArray(value) &&
      (value.length === 0 || value.every((item) => item === null || typeof item !== 'object'))
    )
      out[key] = value.slice();
    else out[key] = structuredClone(value);
  }
  return out;
}

export class NativeBitmap {
  constructor(registry, state, { dataHandle = 0, owner = state?.owner ?? null } = {}) {
    ownedBitmaps.add(this);
    this.registry = registry;
    this.dataHandle = dataHandle;
    this.owner = owner;
    this._state = state ? cloneBitmapState(state) : null;
    if (this._state) {
      ownedBitmapStates.add(this._state);
      this._state.revision ??= 0;
    }
    this.cachedFrame = null;
    this.canvas = null;
    this.canvasDirty = false;
    this.canvasRevision = -1;
  }
  get state() {
    settleBitmapObservation(this);
    const state = bitmapStorage(this);
    if (ownedBitmaps.has(this)) markBitmapBorrow(this);
    return state;
  }
  set state(value) {
    const text = this.registry?.world?.text;
    if (text?.publications?.size) {
      const vram = this.registry.handles.records.get(
        this.registry.world.graphics.vramHandle,
      )?.value;
      if (vram?.dataHandle === this.dataHandle) text.settlePublications();
    }
    if (value && typeof value === 'object') {
      borrowedBitmapStates.add(value);
      const view = Object.getOwnPropertyDescriptor(value, 'rgba')?.value;
      if (ArrayBuffer.isView(view)) borrowedBitmapBuffers.add(bitmapViewBuffer(view));
    }
    if (this.dataHandle) {
      this.registry.handles.get(this.dataHandle, 'bitmap-data');
      if (!this.registry.nativeMemory?.replace(this.dataHandle, value))
        this.registry.handles.records.get(this.dataHandle).value = value;
    } else this._state = value;
  }
  get width() {
    return nativeBitmapState(this).width;
  }
  get height() {
    return nativeBitmapState(this).height;
  }
  retainedBacking() {
    const state = nativeBitmapState(this),
      slot = retainedBackings.get(state),
      backing = slot?.current;
    if (
      this.canvasDirty ||
      !backing ||
      backing.borrowed ||
      backing.publishing ||
      Object.getOwnPropertyDescriptor(state, 'rgba')?.get !== slot.read
    )
      return null;
    if (ownedBitmaps.has(this)) markBitmapBorrow(this);
    return backing;
  }
  publishRetainedBacking(pixels) {
    settleBitmapObservation(this);
    const state = nativeBitmapState(this),
      property = Object.getOwnPropertyDescriptor(state, 'rgba'),
      previous = retainedBackings.get(state),
      backing = { pixels, borrowed: false, publishing: false };
    if (previous && property?.get === previous.read) {
      previous.current = backing;
      return backing;
    }
    state.rgba = pixels;
    if (!property?.configurable || !property.writable) return null;
    // A fresh Draw allocation may be reused up to its first raw read, including
    // reads via another wrapper of the same data record or via a snapshot.
    const slot = {
      current: backing,
      read() {
        slot.current.borrowed = true;
        return slot.current.pixels;
      },
    };
    Object.defineProperty(state, 'rgba', {
      configurable: true,
      enumerable: property.enumerable,
      get: slot.read,
      set(value) {
        slot.current = { pixels: value, borrowed: true };
      },
    });
    retainedBackings.set(state, slot);
    return backing;
  }
  async pixels({ textPublication = null, [ownedBitmapAccess]: owned = false } = {}) {
    const text = this.registry?.world?.text;
    if (
      (text?.publications?.size || text?.flushingPublication) &&
      (!textPublication || textPublication !== text.flushingToken) &&
      this.registry.handles.records.get(this.registry.world.graphics.vramHandle)?.value
        .dataHandle === this.dataHandle
    )
      await text.flushPublications();
    if (
      this.dataHandle &&
      this.registry.nativeMemory?.refs.data.has(this.dataHandle) &&
      !this.registry.nativeMemory.isOwned?.(this.dataHandle)
    )
      return this.registry.nativeMemory.pixels(this.dataHandle);
    if (!nativeBitmapState(this).rgba) {
      const { source, width, height } = nativeBitmapState(this);
      if (source) {
        const image = await this.registry.images.load(source.file),
          frame = image.frame(source.id);
        if (!frame) throw new Error(`Native bitmap source ${source.file}:${source.id} disappeared`);
        await image.decode(frame);
        nativeBitmapState(this).rgba = new Uint8ClampedArray(frame.rgba);
      } else nativeBitmapState(this).rgba = new Uint8ClampedArray(width * height * 4);
    }
    const result = nativeBitmapState(this).rgba;
    if (!owned && ownedBitmaps.has(this)) markBitmapBorrow(this, result);
    return result;
  }
  async hasAlpha() {
    if (nativeBitmapState(this).bpp <= 3) return false;
    if (!nativeBitmapState(this).alphaHint) {
      const rgba = await nativeBitmapPixels(this);
      nativeBitmapState(this).alphaHint = rgba.some(
        (word, index) => index % 4 === 3 && word !== 255,
      )
        ? 2
        : 1;
      await this.changed();
    }
    return nativeBitmapState(this).alphaHint === 2;
  }
  changed(revisionSteps = 1) {
    settleBitmapObservation(this);
    for (let i = 0; i < revisionSteps; i++)
      nativeBitmapState(this).revision = (nativeBitmapState(this).revision || 0) + 1;
    this.cachedFrame = null;
    this.canvas = null;
    return this.registry?.nativeMemory?.changed(this.dataHandle);
  }
  async frame({ textPublication = null, [ownedBitmapAccess]: owned = false } = {}) {
    const text = this.registry?.world?.text;
    if (
      (text?.publications?.size || text?.flushingPublication) &&
      (!textPublication || textPublication !== text.flushingToken) &&
      this.registry.handles.records.get(this.registry.world.graphics.vramHandle)?.value
        .dataHandle === this.dataHandle
    )
      await text.flushPublications();
    if (
      this.dataHandle &&
      this.registry.nativeMemory?.refs.data.has(this.dataHandle) &&
      !this.registry.nativeMemory.isOwned?.(this.dataHandle)
    )
      await (textPublication
        ? nativeBitmapPixels(this, { textPublication })
        : nativeBitmapPixels(this));
    if (!this.cachedFrame || this.cachedFrame.revision !== nativeBitmapState(this).revision)
      this.cachedFrame = {
        width: this.width,
        height: this.height,
        rgba: await (textPublication
          ? nativeBitmapPixels(this, { textPublication })
          : nativeBitmapPixels(this)),
        revision: nativeBitmapState(this).revision,
      };
    if (!owned && ownedBitmaps.has(this)) markBitmapBorrow(this, this.cachedFrame.rgba);
    return this.cachedFrame;
  }
  async context() {
    settleBitmapObservation(this);
    if (ownedBitmaps.has(this)) markBitmapBorrow(this);
    if (
      this.dataHandle &&
      this.registry.nativeMemory?.refs.data.has(this.dataHandle) &&
      !this.registry.nativeMemory.isOwned?.(this.dataHandle)
    )
      await nativeBitmapPixels(this);
    if (!this.canvas || this.canvasRevision !== nativeBitmapState(this).revision) {
      this.canvas = new OffscreenCanvas(this.width, this.height);
      const frame = await this.frame();
      if (frame.width && frame.height)
        this.canvas
          .getContext('2d')
          .putImageData(new ImageData(frame.rgba, frame.width, frame.height), 0, 0);
      this.canvasRevision = nativeBitmapState(this).revision;
      this.canvasDirty = false;
      const context = this.canvas.getContext('2d');
      for (const name of [
        'clearRect',
        'fillRect',
        'strokeRect',
        'fill',
        'stroke',
        'drawImage',
        'putImageData',
        'fillText',
        'strokeText',
        'reset',
        'drawFocusIfNeeded',
      ]) {
        if (typeof context[name] !== 'function') continue;
        const draw = context[name].bind(context);
        context[name] = (...args) => {
          this.canvasDirty = true;
          return draw(...args);
        };
      }
    }
    return this.canvas.getContext('2d');
  }
  commitCanvas() {
    settleBitmapObservation(this);
    if (
      !this.canvas ||
      !this.canvasDirty ||
      this.canvasRevision !== nativeBitmapState(this).revision
    )
      return;
    nativeBitmapState(this).rgba =
      this.width && this.height
        ? this.canvas.getContext('2d').getImageData(0, 0, this.width, this.height).data
        : new Uint8ClampedArray();
    nativeBitmapState(this).source = null;
    nativeBitmapState(this).revision++;
    this.canvasRevision = nativeBitmapState(this).revision;
    this.canvasDirty = false;
    this.cachedFrame = null;
  }
  clone() {
    this.commitCanvas();
    const source = nativeBitmapState(this),
      state =
        this.width && this.height
          ? {
              ...source,
              canvasWidth: source.canvasWidth || this.width,
              canvasHeight: source.canvasHeight || this.height,
              clip: [0, 0, this.width, this.height],
            }
          : {
              width: this.width,
              height: this.height,
              bpp: source.bpp,
              canvasWidth: 0,
              canvasHeight: 0,
              offsetX: 0,
              offsetY: 0,
              baseX: 0,
              baseY: 0,
              clip: [0, 0, this.width, this.height],
              attributes: [],
              source: null,
              rgba: new Uint8ClampedArray(),
            };
    return new NativeBitmap(this.registry, state, { owner: this.owner });
  }
  async crop(left, top, width, height) {
    settleBitmapObservation(this);
    // Copy raw bitmap pixels and reset canvas, anchor and clip
    // metadata. The source clip rectangle does not limit the copy.
    if (left < 0 || top < 0)
      throw new RangeError('Native bitmap crop starts before the source bitmap');
    width = Math.min(width, this.width - left);
    height = Math.min(height, this.height - top);
    if (width <= 0 || height <= 0) return null;
    size(width, height);
    this.commitCanvas();
    const input = await nativeBitmapPixels(this),
      rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const at = ((top + y) * this.width + left) * 4;
      rgba.set(input.subarray(at, at + width * 4), y * width * 4);
    }
    return new NativeBitmap(
      this.registry,
      {
        width,
        height,
        canvasWidth: width,
        canvasHeight: height,
        offsetX: 0,
        offsetY: 0,
        baseX: 0,
        baseY: 0,
        bpp: nativeBitmapState(this).bpp,
        clip: [0, 0, width, height],
        attributes: [],
        source: null,
        rgba,
      },
      { owner: this.owner },
    );
  }
  async fill(x, y, width, height, color) {
    settleBitmapObservation(this);
    const w = this.width,
      h = this.height,
      rect = intersect([x | 0, y | 0, (x + width) | 0, (y + height) | 0], [0, 0, w, h]);
    if (rect[0] === rect[2] || rect[1] === rect[3]) return false;
    const rgba = await nativeBitmapPixels(this),
      r = (color >>> 16) & 255,
      g = (color >>> 8) & 255,
      b = color & 255,
      a = color >>> 24,
      words = packedBitmapWords(rgba);
    if (words) {
      const packed = (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;
      if (rect[0] === 0 && rect[2] === w) words.fill(packed, rect[1] * w, rect[3] * w);
      else
        for (let row = rect[1]; row < rect[3]; row++) {
          const base = row * w;
          words.fill(packed, base + rect[0], base + rect[2]);
        }
    } else {
      for (let row = rect[1]; row < rect[3]; row++) {
        let at = (row * w + rect[0]) * 4;
        const end = (row * w + rect[2]) * 4;
        for (; at < end; at += 4) {
          rgba[at] = r;
          rgba[at + 1] = g;
          rgba[at + 2] = b;
          rgba[at + 3] = a;
        }
      }
    }
    nativeBitmapState(this).source = null;
    await this.changed();
    return true;
  }
  async tone(red, green, blue) {
    settleBitmapObservation(this);
    if (nativeBitmapState(this).bpp !== 4 || (red === 100 && green === 100 && blue === 100)) return;
    const table = [red, green, blue].map((percent) =>
      Uint8Array.from({ length: 256 }, (_, i) =>
        Math.min(255, Math.floor((Math.imul(i, percent) >>> 0) / 100)),
      ),
    );
    const rgba = await nativeBitmapPixels(this);
    for (let i = 0; i < rgba.length; i += 4)
      for (let c = 0; c < 3; c++) rgba[i + c] = table[c][rgba[i + c]];
    nativeBitmapState(this).source = null;
    await this.changed();
  }
  async blit(
    source,
    {
      dx = 0,
      dy = 0,
      sx = 0,
      sy = 0,
      width = source.width,
      height = source.height,
      copy = false,
      alpha = 255,
      flipY = false,
      blendType = 0,
      textPublication = null,
      revisionSteps = 1,
    } = {},
  ) {
    // Clip source and destination independently, then limit both to
    // the smaller extent. A negative destination does not advance the source.
    settleBitmapObservation(this);
    settleBitmapObservation(source);
    const blend = blendType ?? 0;
    let destBpp = 4;
    if (blend !== 0) {
      if (!Number.isInteger(blend) || blend < 1 || blend > 5)
        throw new Error(`Unsupported bitmap blend type ${blend}`);
      const sourceBpp =
        (source instanceof NativeBitmap ? nativeBitmapState(source).bpp : source.state?.bpp) ?? 4;
      destBpp = nativeBitmapState(this).bpp ?? 4;
      if (sourceBpp !== 4 || (destBpp !== 3 && destBpp !== 4)) return false;
    }
    const plainGeom = hasPlainBitmapGeometry(source) && hasPlainBitmapGeometry(this),
      srcWidth = source.width,
      srcHeight = source.height,
      dstWidth = this.width,
      dstHeight = this.height;
    const sr = intersect([sx, sy, sx + width, sy + height], [0, 0, srcWidth, srcHeight]);
    const dr = intersect([dx, dy, dx + width, dy + height], [0, 0, dstWidth, dstHeight]);
    const count = Math.min(sr[2] - sr[0], dr[2] - dr[0]),
      rows = Math.min(sr[3] - sr[1], dr[3] - dr[1]);
    if (!count || !rows) return false;
    const dest = await (textPublication
        ? nativeBitmapPixels(this, { textPublication })
        : nativeBitmapPixels(this)),
      input = await (textPublication
        ? nativeBitmapPixels(source, { textPublication })
        : nativeBitmapPixels(source));
    const data = source === this ? new Uint8ClampedArray(input) : input;
    const copyPixels = Boolean(copy) && !blend;
    const bulkCopy =
      copyPixels &&
      (data.buffer !== dest.buffer ||
        data.byteOffset + data.byteLength <= dest.byteOffset ||
        dest.byteOffset + dest.byteLength <= data.byteOffset);
    const rowBytes = count * 4;
    if (
      plainGeom &&
      bulkCopy &&
      !flipY &&
      sr[0] === 0 &&
      dr[0] === 0 &&
      count === srcWidth &&
      count === dstWidth
    ) {
      copyBitmapRow(dest, dr[1] * rowBytes, data, sr[1] * rowBytes, rows * rowBytes);
    } else
      for (let y = 0; y < rows; y++) {
        const sHeight = plainGeom ? srcHeight : source.height,
          sWidth = plainGeom ? srcWidth : source.width,
          dWidth = plainGeom ? dstWidth : this.width;
        const sourceY = flipY ? sHeight - 1 - (sr[1] + y) : sr[1] + y;
        const start = (sourceY * sWidth + sr[0]) * 4,
          output = ((dr[1] + y) * dWidth + dr[0]) * 4;
        if (bulkCopy) {
          copyBitmapRow(dest, output, data, start, rowBytes);
          continue;
        }
        if (
          !copyPixels &&
          !blend &&
          dr[0] > 0 &&
          dest.subarray(output - 4, output).every((v) => !v)
        )
          dest.set([data[start], data[start + 1], data[start + 2], 0], output - 4);
        // Check after the live geometry/edge reads. Unknown pixel methods and
        // aliased or unusual storage keep their existing per-pixel call order.
        const outputWords =
            !copyPixels && !blend && typeof alpha === 'number' ? bitmapBlendWords(dest) : null,
          inputWords = outputWords ? bitmapBlendWords(data) : null,
          packed =
            inputWords && outputWords.buffer !== inputWords.buffer && Number.isInteger(count);
        if (
          packed &&
          Number.isInteger(start) &&
          Number.isInteger(output) &&
          start % 4 === 0 &&
          output % 4 === 0 &&
          start >= 0 &&
          output >= 0 &&
          start + count * 4 <= data.length &&
          output + count * 4 <= dest.length
        )
          blendPackedRow(dest, output, data, start, count, outputWords, inputWords, alpha);
        else
          for (let x = 0; x < count; x++) {
            const src = start + x * 4,
              at = output + x * 4;
            if (copyPixels) dest.set(data.subarray(src, src + 4), at);
            else if (blend) {
              if (destBpp === 3) blendTypeRGBBitmapPixel(dest, at, data, src, alpha, blend);
              else blendTypePixel(dest, at, data, src, alpha, blend, false);
            } else blendBitmapPixel(dest, at, data, src, alpha);
          }
        if (
          !copyPixels &&
          !blend &&
          dr[0] + count < this.width &&
          dest.subarray(output + count * 4, output + count * 4 + 4).every((v) => !v)
        ) {
          const last = start + (count - 1) * 4;
          dest.set([data[last], data[last + 1], data[last + 2], 0], output + count * 4);
        }
      }
    nativeBitmapState(this).source = null;
    await (textPublication ? this.changed(revisionSteps) : this.changed());
    return true;
  }
  async resize(width, height, { legacyCells = false } = {}) {
    settleBitmapObservation(this);
    const old = nativeBitmapState(this);
    if (
      !legacyCells &&
      old.bpp !== 4 &&
      !(
        old.bpp === 3 &&
        nativeABI(this.registry.world.profile ?? originalView(this.registry.world, 'profile'))
          .graphics.resizeRGB24
      )
    )
      return;
    if (legacyCells && old.bpp === 1) return;
    // The target describes the virtual canvas. Only the cropped backing
    // computed below consumes pixels and is subject to the allocation limit.
    dimensions(width, height, legacyCells);
    const ratioX = f(
        f(width) / f(legacyCells ? old.canvasWidth >>> 0 : old.canvasWidth || old.width),
      ),
      ratioY = f(
        f(height) / f(legacyCells ? old.canvasHeight >>> 0 : old.canvasHeight || old.height),
      );
    const round = (value, ratio) => Math.trunc(f(f(f(value) * ratio) + 0.5));
    const nextWidth = legacyCells ? round(old.width, ratioX) >>> 0 : round(old.width, ratioX),
      nextHeight = legacyCells ? round(old.height, ratioY) >>> 0 : round(old.height, ratioY),
      empty = nextWidth === 0 || nextHeight === 0,
      cells = legacyCells && (old.width > 4 * nextWidth || old.height > 4 * nextHeight),
      sameSize = old.width === nextWidth && old.height === nextHeight;
    size(nextWidth, nextHeight, legacyCells);
    if (legacyCells) {
      if (![2, 3, 4].includes(old.bpp))
        throw new TypeError('Native bitmap resize requires a known packed layout');
      if (nextWidth > 0x7fffffff || nextHeight > 0x7fffffff)
        throw new RangeError('Native bitmap resize exceeds signed raster dimensions');
      if (cells && !empty && old.bpp === 3)
        throw new RangeError(
          'Legacy 24-bit bitmap source boundary is undefined for cell averaging',
        );
      if (
        cells &&
        !empty &&
        (old.width * nextWidth > 0x7fffffff || old.height * nextHeight > 0x7fffffff)
      )
        throw new RangeError('Native bitmap resize exceeds signed cell coordinates');
      if (old.bpp !== 4 && !sameSize && !cells) return;
      if (old.attributes?.length && (!Number.isFinite(ratioX) || !Number.isFinite(ratioY)))
        throw new RangeError('Native bitmap resize has undefined attribute coordinates');
      this.commitCanvas();
    }
    const pixels = new Uint8ClampedArray(nextWidth * nextHeight * 4);
    if (!empty && !(cells && old.bpp === 2)) {
      const logical = await nativeBitmapPixels(this),
        physical = new Uint8ClampedArray(logical.length);
      for (let y = 0; y < old.height; y++)
        physical.set(
          logical.subarray(y * old.width * 4, (y + 1) * old.width * 4),
          (old.height - 1 - y) * old.width * 4,
        );
      const sampled = cells
        ? averageBitmapCells(physical, old.width, old.height, nextWidth, nextHeight)
        : resampleBitmap(physical, old.width, old.height, nextWidth, nextHeight);
      for (let y = 0; y < nextHeight; y++)
        pixels.set(
          sampled.subarray(y * nextWidth * 4, (y + 1) * nextWidth * 4),
          (nextHeight - 1 - y) * nextWidth * 4,
        );
    }
    this.state = {
      ...old,
      width: nextWidth,
      height: nextHeight,
      rgba: pixels,
      source: null,
      canvasWidth: round(old.canvasWidth, ratioX) >>> 0,
      canvasHeight: round(old.canvasHeight, ratioY) >>> 0,
      offsetX: round(old.offsetX >>> 0, ratioX) >>> 0,
      offsetY: round(old.offsetY >>> 0, ratioY) >>> 0,
      baseX: round(old.baseX, ratioX) | 0,
      baseY: round(old.baseY, ratioY) | 0,
      clip: [0, 0, nextWidth, nextHeight],
      attributes: (old.attributes || []).map((attribute) => ({
        ...attribute,
        rect: attribute.rect.map((v, i) => Math.trunc(f(f(v) * (i & 1 ? ratioY : ratioX)))),
      })),
    };
    await this.changed();
  }
  snapshot() {
    this.commitCanvas();
    return structuredClone(nativeBitmapState(this));
  }
}

function averageBitmapCells(source, width, height, nextWidth, nextHeight) {
  const pixels = new Uint8ClampedArray(nextWidth * nextHeight * 4);
  for (let y = 0; y < nextHeight; y++) {
    const top = Math.floor((y * height) / nextHeight),
      bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / nextHeight));
    for (let x = 0; x < nextWidth; x++) {
      const left = Math.floor((x * width) / nextWidth),
        right = Math.max(left + 1, Math.floor(((x + 1) * width) / nextWidth)),
        count = (right - left) * (bottom - top);
      for (let channel = 0; channel < 4; channel++) {
        let sum = 0;
        for (let row = top; row < bottom; row++)
          for (let column = left; column < right; column++)
            sum = (sum + source[(row * width + column) * 4 + channel]) | 0;
        pixels[(y * nextWidth + x) * 4 + channel] = Math.trunc(sum / count) & 255;
      }
    }
  }
  return pixels;
}

const BLEND_RECIPROCAL = Uint32Array.from({ length: 256 }, (_, i) =>
  i ? Math.floor(65536 / i) : 0,
);
const defaultTypedSet = ordinaryTypedProperties.get('set')?.value;

function writeBlendPixel(destination, at, r, g, b, a) {
  if (destination.set === defaultTypedSet) {
    destination[at] = r;
    destination[at + 1] = g;
    destination[at + 2] = b;
    destination[at + 3] = a;
  } else destination.set([r, g, b, a], at);
}

export function blendBitmapPixel(destination, at, source, src, opacity = 255) {
  const alpha = (((source[src + 3] + 1) * (opacity & 65535)) >>> 8) & 255,
    oldAlpha = destination[at + 3];
  if (alpha === 0) {
    if (!destination[at] && !destination[at + 1] && !destination[at + 2] && !oldAlpha)
      writeBlendPixel(destination, at, source[src], source[src + 1], source[src + 2], 0);
  } else if (alpha === 255 || oldAlpha === 0) {
    writeBlendPixel(destination, at, source[src], source[src + 1], source[src + 2], alpha);
  } else if (oldAlpha === 255) {
    destination[at] += Math.imul(source[src] - destination[at], alpha) >> 8;
    destination[at + 1] += Math.imul(source[src + 1] - destination[at + 1], alpha) >> 8;
    destination[at + 2] += Math.imul(source[src + 2] - destination[at + 2], alpha) >> 8;
  } else {
    const overlap = Math.imul(alpha, oldAlpha) >> 8,
      srcOnly = Math.imul(256 - oldAlpha, alpha) >> 8,
      destOnly = Math.imul(256 - alpha, oldAlpha) >> 8,
      total = (overlap + srcOnly + destOnly) | 1,
      reciprocal = BLEND_RECIPROCAL[total],
      srcWeight = overlap + srcOnly;
    writeBlendPixel(
      destination,
      at,
      (Math.imul(source[src] * srcWeight + destination[at] * destOnly, reciprocal) >>> 16) & 255,
      (Math.imul(source[src + 1] * srcWeight + destination[at + 1] * destOnly, reciprocal) >>> 16) &
        255,
      (Math.imul(source[src + 2] * srcWeight + destination[at + 2] * destOnly, reciprocal) >>> 16) &
        255,
      total & 255,
    );
  }
}

const blendTypeRGBScratch = new Uint8Array(4);

function blendTypeRGBBitmapPixel(destination, at, source, src, opacity, mode) {
  if (opacity === 255) {
    blendTypeRGBPixel(destination, at, source, src, mode);
    return;
  }
  const effectiveAlpha = (((source[src + 3] + 1) * (opacity & 65535)) >>> 8) & 255;
  if (!effectiveAlpha) return;
  blendTypeRGBScratch[0] = source[src];
  blendTypeRGBScratch[1] = source[src + 1];
  blendTypeRGBScratch[2] = source[src + 2];
  blendTypeRGBScratch[3] = effectiveAlpha;
  blendTypeRGBPixel(destination, at, blendTypeRGBScratch, 0, mode);
}

export function resampleBitmap(
  source,
  width,
  height,
  nextWidth,
  nextHeight,
  region = null,
  target = null,
) {
  size(width, height);
  size(nextWidth, nextHeight);
  if (!region && !target && width === nextWidth && height === nextHeight)
    return new Uint8ClampedArray(source);
  const regionWidth = region?.width ?? width,
    regionHeight = region?.height ?? height;
  const output = target?.pixels ?? new Uint8ClampedArray(nextWidth * nextHeight * 4),
    outputWidth = target?.width ?? nextWidth,
    outputOffset = target ? target.y * outputWidth + target.x : 0,
    packed = target?.bpp === 2;
  const pixelOrigin = Boolean(region?.pixelOrigin),
    boxThreshold = pixelOrigin ? 2 : 4;
  if (regionWidth > boxThreshold * nextWidth || regionHeight > boxThreshold * nextHeight) {
    const bounded = region?.boundedSource,
      originX = bounded || pixelOrigin ? (region.x ?? 0) : 0,
      originY = bounded || pixelOrigin ? (region.y ?? 0) : 0;
    if (
      bounded &&
      (originX < 0 ||
        originY < 0 ||
        regionWidth <= 0 ||
        regionHeight <= 0 ||
        originX + regionWidth > width ||
        originY + regionHeight > height)
    )
      throw new RangeError('Legacy glyph averaging requires a crop fully inside its atlas');
    // The old glyph reducer consumes integer crop origins and advances each
    // cell to its next truncated endpoint, including the last partial cell.
    const rx = f(f(regionWidth) / f(nextWidth)),
      ry = f(f(regionHeight) / f(nextHeight)),
      nx = Math.max(1, Math.trunc(rx)),
      ny = Math.max(1, Math.trunc(ry));
    for (let y = 0; y < nextHeight; y++)
      for (let x = 0; x < nextWidth; x++) {
        const x0 = Math.trunc(f(f(x) * rx)),
          y0 = Math.trunc(f(f(y) * ry)),
          sx = originX + x0,
          sy = originY + y0,
          columns = bounded ? Math.max(1, Math.trunc(f(f(x + 1) * rx)) - x0) : nx,
          rows = bounded ? Math.max(1, Math.trunc(f(f(y + 1) * ry)) - y0) : ny;
        for (let c = 0; c < 4; c++) {
          let sum = 0;
          for (let j = 0; j < rows; j++)
            for (let i = 0; i < columns; i++) sum += source[((sy + j) * width + sx + i) * 4 + c];
          const channel = Math.floor(sum / (columns * rows));
          output[(outputOffset + y * outputWidth + x) * 4 + c] = packed
            ? (channel >>> 4) * 17
            : channel;
        }
      }
    return output;
  }
  const stepX = Math.trunc((regionWidth << 15) / nextWidth),
    stepY = Math.trunc((regionHeight << 15) / nextHeight),
    rxOff = pixelOrigin ? (region.x ?? 0) << 15 : (region?.x ?? 0),
    ryOff = pixelOrigin ? (region.y ?? 0) << 15 : (region?.y ?? 0),
    boundedSource = Boolean(region?.boundedSource),
    maxX = pixelOrigin ? Math.min(width, (region.x ?? 0) + regionWidth) : width,
    maxY = pixelOrigin ? Math.min(height, (region.y ?? 0) + regionHeight) : height;
  for (let y = 0; y < nextHeight; y++) {
    const fy = Math.imul(y, stepY) + ryOff,
      sy = fy >> 15;
    if (sy >= maxY || (boundedSource && sy < 0)) continue;
    const ty = fy & 32767,
      ity = 32768 - ty,
      hasNextY = sy < maxY - 1,
      rowBase = sy * width,
      dstRow = (outputOffset + y * outputWidth) * 4;
    for (let x = 0; x < nextWidth; x++) {
      const fx = Math.imul(x, stepX) + rxOff,
        sx = fx >> 15;
      if (sx >= maxX || (boundedSource && sx < 0)) continue;
      const a = (rowBase + sx) * 4,
        hasNextX = sx < maxX - 1,
        b = hasNextX ? a + 4 : a,
        c = hasNextY ? a + width * 4 : a,
        d = hasNextX && hasNextY ? c + 4 : a,
        a3 = source[a + 3],
        b3 = source[b + 3],
        c3 = source[c + 3],
        d3 = source[d + 3],
        sumA = a3 + b3 + c3 + d3;
      if (!sumA) continue;
      const tx = fx & 32767,
        itx = 32768 - tx,
        w0 = Math.imul(itx, ity) >> 15,
        w1 = Math.imul(tx, ity) >> 15,
        w2 = Math.imul(ty, itx) >> 15,
        w3 = Math.imul(tx, ty) >> 15,
        dst = dstRow + x * 4,
        v0 = (w0 * source[a] + w1 * source[b] + w2 * source[c] + w3 * source[d]) >>> 15,
        v1 =
          (w0 * source[a + 1] + w1 * source[b + 1] + w2 * source[c + 1] + w3 * source[d + 1]) >>>
          15,
        v2 =
          (w0 * source[a + 2] + w1 * source[b + 2] + w2 * source[c + 2] + w3 * source[d + 2]) >>>
          15,
        v3 = sumA === 1020 ? 255 : (w0 * a3 + w1 * b3 + w2 * c3 + w3 * d3) >>> 15;
      if (packed) {
        output[dst] = (v0 >>> 4) * 17;
        output[dst + 1] = (v1 >>> 4) * 17;
        output[dst + 2] = (v2 >>> 4) * 17;
        output[dst + 3] = (v3 >>> 4) * 17;
      } else {
        output[dst] = v0;
        output[dst + 1] = v1;
        output[dst + 2] = v2;
        output[dst + 3] = v3;
      }
    }
  }
  return output;
}

const bitmapStateGetter = Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'state').get,
  bitmapWidthGetter = Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'width').get,
  bitmapHeightGetter = Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'height').get,
  bitmapPixelsMethod = NativeBitmap.prototype.pixels,
  bitmapFrameMethod = NativeBitmap.prototype.frame;

function hasPlainBitmapGeometry(obj) {
  if (obj instanceof NativeBitmap) {
    if (
      Object.getPrototypeOf(obj) !== NativeBitmap.prototype ||
      Object.hasOwn(obj, 'width') ||
      Object.hasOwn(obj, 'height') ||
      Object.hasOwn(obj, 'state')
    )
      return false;
    return (
      Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'width')?.get === bitmapWidthGetter &&
      Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'height')?.get ===
        bitmapHeightGetter &&
      Object.getOwnPropertyDescriptor(NativeBitmap.prototype, 'state')?.get === bitmapStateGetter
    );
  }
  const wDesc = Object.getOwnPropertyDescriptor(obj, 'width'),
    hDesc = Object.getOwnPropertyDescriptor(obj, 'height');
  return Boolean(
    wDesc &&
      Object.hasOwn(wDesc, 'value') &&
      typeof wDesc.value === 'number' &&
      hDesc &&
      Object.hasOwn(hDesc, 'value') &&
      typeof hDesc.value === 'number',
  );
}
export class NativeImages {
  constructor(world) {
    this.world = world;
    this.assets = new Map();
    this.handles = world.runtime.handles;
    this.scenePreparation = new SceneImagePreparation(this);
    const readMounted = (hit) => this.scenePreparation.read(hit);
    this.images =
      typeof world.images?.load === 'function' && !(world.images instanceof ImageStore)
        ? world.images
        : new ImageStore({
            ...world.game,
            resolveCategory: (file) => nativeCategoryFilename(world.game, file, 'image'),
            require: async (file) => {
              const bytes = await readNativeResource(world, file, 3, undefined, readMounted);
              if (bytes === null) throw new Error('Missing image resource: ' + file);
              return bytes;
            },
          });
    this.handles.registerType('bitmap-data', {
      snapshot: (state) => {
        // A bitmap's backing resource precedes its wrapper in handle order.
        // Commit its matching canvas before encoding that one shared resource.
        for (const { type, value } of this.handles.records.values())
          if (type === 'bitmap' && nativeBitmapState(value) === state) value.commitCanvas();
        const native = this.nativeMemory?.snapshotState(state);
        return (
          native || {
            ...structuredClone({ ...state, rgba: null }),
            rgba: state.rgba == null ? state.rgba : encodeSparseBytes(state.rgba),
          }
        );
      },
      restore: (state) => {
        size(state.width, state.height, true);
        if (state.rgba == null) return state;
        if (state.rgba.length !== state.width * state.height * 4)
          throw new Error('Native bitmap checkpoint pixels do not match its dimensions');
        const value = {
          ...state,
          rgba: new Uint8ClampedArray(decodeSparseBytes(state.rgba).buffer),
        };
        ownedBitmapStates.add(value);
        return value;
      },
    });
    this.handles.registerType('bitmap', {
      snapshot: (bitmap) => {
        return { dataHandle: bitmap.dataHandle, owner: bitmap.owner };
      },
      restore: ({ dataHandle, owner }) => new NativeBitmap(this, null, { dataHandle, owner }),
    });
  }
  get nativeMemory() {
    return originalView(this.world, 'bitmapMemory');
  }
  get(handle) {
    return this.handles.get(handle, 'bitmap');
  }
  add(bitmap) {
    if (!bitmap.dataHandle) {
      bitmap.dataHandle = this.handles.add('bitmap-data', bitmap._state);
      bitmap._state = null;
    }
    const handle = this.handles.add('bitmap', bitmap);
    this.nativeMemory?.addAlias(handle, bitmap.dataHandle);
    return handle;
  }
  alias(handle, owner = null) {
    const bitmap = this.get(handle);
    if (!bitmap.dataHandle) return this.createEmpty(owner);
    return this.add(new NativeBitmap(this, null, { dataHandle: bitmap.dataHandle, owner }));
  }
  createEmpty(owner = null) {
    return this.handles.add('bitmap', new NativeBitmap(this, null, { owner }));
  }
  create(width, height, owner = null) {
    size(width, height, true);
    return this.add(
      new NativeBitmap(this, {
        width,
        height,
        canvasWidth: 0,
        canvasHeight: 0,
        offsetX: 0,
        offsetY: 0,
        baseX: 0,
        baseY: 0,
        bpp: 4,
        clip: [0, 0, width, height],
        attributes: [],
        source: null,
        rgba: null,
        owner,
      }),
    );
  }

  snapshotAssets() {
    return [...this.assets].map(([key, state]) => [
      key,
      { ...state, rgba: encodeSparseBytes(state.rgba) },
    ]);
  }
  restoreAssets(assets) {
    this.assets = new Map(
      assets.map(([key, state]) => [
        key,
        { ...state, rgba: new Uint8ClampedArray(decodeSparseBytes(state.rgba).buffer) },
      ]),
    );
  }
  async load(file, id = 0, owner = null) {
    const key = file.toLowerCase() + ':' + id;
    const cached = this.assets.get(key);
    let bitmap;
    if (cached) bitmap = new NativeBitmap(this, cached, { owner });
    else {
      const game = this.world.game,
        resolved = game.resolveCategory
          ? game.resolveCategory(file, 'image')
          : this.images instanceof ImageStore
            ? this.images.resolve(file)
            : file;
      if (!resolved) return 0;
      let image, frame, source;
      try {
        image = await this.images.load(file);
        const bmpInfo = rasterImageHeader(image),
          bmp = nativeBmpDisposition(bmpInfo, nativeABI(this.world.profile).graphics.nativeBmp);
        if (bmp === 'rejected' || bmp === 'guarded')
          throw new UnsupportedNativeImageFormat('Native BMP layout is ' + bmp, bmpInfo);
        frame = image.frame(id);
        if (!frame) return 0;
        this.scenePreparation.apply(image, frame);
        const header = rasterImageHeader(image),
          graphics = nativeABI(this.world.profile).graphics,
          psd = graphics.nativePsd,
          kcf = graphics.nativeKcf;
        if (
          header?.format === 'KCF' &&
          kcf &&
          (!kcf.pixelSizes.includes(header.pixelSize) ||
            !kcf.modes.includes(header.mode) ||
            header.stride !== ((frame.width * header.pixelSize + 3) & ~3))
        )
          throw new UnsupportedNativeImageFormat(
            'The KCF layout has no reviewed ABI binding',
            header,
          );
        if (header?.format === 'PSD' && psd) {
          if (
            header.mode !== psd.mode ||
            !psd.channels.includes(header.channels) ||
            !psd.compressions[header.depth]?.includes(header.compression)
          )
            throw new UnsupportedNativeImageFormat(
              'The PSD layout has no reviewed ABI binding',
              header,
            );
          source = new PSD(image.bytes, { rleChannels: psd.rleChannels }).decode();
        } else {
          if (!frame.rgba) await this.scenePreparation.decodeHG3(image, frame);
          await image.decode(frame);
          source = frame.rgba;
        }
      } catch (error) {
        this.world.host?.nativeDiagnostic?.({ type: 'image-invalid', file, error: error.message });
        if (
          error instanceof UnsupportedNativeImageFormat &&
          nativeBmpDisposition(error.details, nativeABI(this.world.profile).graphics.nativeBmp) ===
            'rejected'
        )
          return 0;
        if (
          error instanceof UnsupportedNativeImageFormat &&
          nativeABI(this.world.profile).graphics.unsupportedRasterFormatsAreGuarded
        )
          throw error;
        return 0;
      }
      const state = this.decodedState(image, frame, source),
        ownsPixels =
          ArrayBuffer.isView(source) &&
          state.rgba.buffer instanceof ArrayBuffer &&
          state.rgba.buffer !== source.buffer,
        metadata = ownsPixels ? { ...state, rgba: null } : state,
        asset = structuredClone(metadata);
      // A decoded view produced its own allocation. A raw buffer can instead
      // form an aliased view and follows the original cloning path.
      if (ownsPixels) asset.rgba = state.rgba.slice();
      this.assets.set(key, asset);
      while (this.assets.size > 32) this.assets.delete(this.assets.keys().next().value);
      bitmap = new NativeBitmap(this, metadata, { owner });
      if (ownsPixels) nativeBitmapState(bitmap).rgba = state.rgba;
    }
    this.world.imageLoaded?.({ file, frameID: id, owner, native: 'image' });
    return this.add(bitmap);
  }
  decodedState(image, frame, pixels = frame.rgba) {
    const header = rasterImageHeader(image),
      graphics = nativeABI(this.world.profile).graphics,
      psd = header?.format === 'PSD' ? graphics.nativePsd : null,
      kcf = header?.format === 'KCF' ? graphics.nativeKcf : null;
    return {
      width: frame.width,
      height: frame.height,
      canvasWidth: frame.canvasWidth,
      canvasHeight: frame.canvasHeight,
      offsetX: frame.offsetX,
      offsetY: frame.offsetY,
      baseX: frame.baseX,
      baseY: frame.baseY,
      alphaHint: frame.alpha === undefined ? (frame.alphaHint ?? 0) : Number(frame.alpha) + 1,
      bpp: kcf
        ? header.pixelSize
        : frame.bpp === 24 && (!(image instanceof HG3) || graphics.preserveRGB24)
          ? 3
          : 4,
      clip: psd?.clip ? [...psd.clip] : [0, 0, frame.width, frame.height],
      attributes: frame.attributes ?? [],
      blendType: frame.blendType ?? 0,
      imageMode: frame.imageMode ?? 0,
      source: null,
      rgba: new Uint8ClampedArray(pixels),
    };
  }
  addDecoded(image, frame) {
    return this.add(new NativeBitmap(this, this.decodedState(image, frame)));
  }
  async formattedLoad(text, owner) {
    let handle = 0;
    const physical = nativeABI(this.world.profile).graphics.formattedBitmapPhysical;
    for (const token of text.split(' ').filter(Boolean)) {
      const { stem, extension } = nativeImagePathParts(token),
        match = (physical ? /^([^:]*):(.*)$/ : /^(.*):([+-]?\d+)$/).exec(stem),
        frame = match && (physical ? parseNativeInteger(match[2]) : Number(match[2])),
        next = await this.load(match ? match[1] + extension : token, (frame ?? 0) >>> 0, owner);
      if (!handle) handle = next;
      else if (next) {
        const destination = this.get(handle),
          source = this.get(next),
          sourceState = nativeBitmapState(source),
          blendType = sourceState.blendType ?? 0,
          x = sourceState.offsetX - nativeBitmapState(destination).offsetX,
          y = sourceState.offsetY - nativeBitmapState(destination).offsetY;
        try {
          if (physical) {
            const dx = Math.max(0, x),
              bottom = Math.max(0, y),
              height = Math.min(source.height, destination.height - bottom);
            if (
              x + source.width > 0 &&
              y + source.height > 0 &&
              dx < destination.width &&
              height > 0
            )
              await destination.blit(source, {
                dx,
                dy: destination.height - bottom - height,
                sy: source.height - height,
                height,
                blendType,
              });
          } else await destination.blit(source, { dx: x, dy: y, blendType });
        } finally {
          await this.release(next);
        }
      }
    }
    return handle;
  }
  async release(handle, options) {
    const text = this.world.text;
    if (text?.publications?.size) {
      const record = this.handles.records.get(handle),
        vram = this.handles.records.get(this.world.graphics.vramHandle)?.value;
      if (record?.type === 'bitmap' && vram && record.value.dataHandle === vram.dataHandle)
        await text.flushPublications();
    }
    const bitmap = this.handles.release(handle, 'bitmap');
    originalView(this.world, 'forgetImage', handle);
    if (
      bitmap.dataHandle &&
      ![...this.handles.records.values()].some(
        (record) => record.type === 'bitmap' && record.value.dataHandle === bitmap.dataHandle,
      )
    )
      this.handles.release(bitmap.dataHandle, 'bitmap-data');
    await this.nativeMemory?.release(handle, options);
    return bitmap;
  }
  async releaseOwner(owner) {
    for (const [handle, resource] of this.handles.records)
      if (resource.type === 'bitmap' && resource.value.owner === owner) await this.release(handle);
    await originalView(this.world, 'disposeBitmapContext', owner);
  }
}

export const NATIVE_IMAGE_IDS = Object.freeze([0x6f, 0x70, 0x72, 0x75, 0x76, 0x77, 0x79, 0x7a]);
export async function nativeImage(id, args, machine, task, world) {
  if (!NATIVE_IMAGE_IDS.includes(id)) return undefined;
  if (id === 0x7a && world.bitmapOperations)
    return world.bitmapOperations.apply(id, args, machine, task);
  if (id === 0x7a) return undefined;
  return (world.bitmapFactories ?? new NativeBitmapFactories(world)).apply(id, args, machine, task);
}
