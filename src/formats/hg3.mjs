// SPDX-License-Identifier: MPL-2.0
// Adapted from CatSystemKit HGImage (OWCramer); HG decoding derives from GARbro (MIT, see NOTICE).
import { Binary, inflate } from '../binary.mjs';
import { unpackHG32RGBA, unpackHGPixels } from './hg-codec.mjs';
import { HG2 } from './hg2.mjs';
import { RasterImage } from './raster.mjs';
import { decodeNativeJPEG } from './jpeg.mjs';
import { nativeInflate } from '../native/zlib.mjs';

const littleEndian = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;

export class HG3 {
  constructor(bytes) {
    this.binary = new Binary(bytes, 'HG3');
    const b = this.binary;
    if (!b.magic('HG-3')) throw new Error('Expected HG-3');
    this.frames = [];
    let at = b.u32(4);
    for (let i = 0; i < 10000; i++) {
      const next = b.u32(at),
        id = b.u32(at + 4),
        sections = new Map();
      let tag = at + 8;
      for (let j = 0; j < 10000; j++) {
        const name = b.str(tag, 8, 'utf-8'),
          step = b.u32(tag + 8),
          size = b.u32(tag + 12);
        b.range(tag + 16, size);
        sections.set(name, { at: tag + 16, size });
        if (!step) break;
        if (step < 16) throw new Error('HG3 invalid section link');
        tag += step;
      }
      const info = sections.get('stdinfo');
      if (!info || info.size < 40) throw new Error('HG3 missing stdinfo');
      const p = info.at,
        frame = {
          id,
          width: b.u32(p),
          height: b.u32(p + 4),
          bpp: b.u32(p + 8),
          offsetX: b.i32(p + 12),
          offsetY: b.i32(p + 16),
          canvasWidth: b.u32(p + 20),
          canvasHeight: b.u32(p + 24),
          alphaHint: b.u32(p + 28) ? 2 : 1,
          blendType: sections.has('cptype') ? b.u32(sections.get('cptype').at) : 0,
          imageMode: sections.has('imgmode')
            ? b.u32(sections.get('imgmode').at)
            : Number(sections.has('img_jpg') || sections.has('img_jpa')),
          attributes: [...sections]
            .filter(
              ([name, tag]) =>
                /^ats[+-]?(?:0[xX][0-9a-fA-F]*|\d+)(?!\.)/.test(name) && tag.size >= 20,
            )
            .map(([name, tag]) => ({
              id:
                Number.parseInt(name.slice(3), /^[-+]?0[xX]/.test(name.slice(3)) ? 16 : 10) & 65535,
              rect: Array.from({ length: 4 }, (_, i) => b.i32(tag.at + i * 4)),
              color: b.u32(tag.at + 16),
            })),
          baseX: b.i32(p + 32),
          baseY: b.i32(p + 36),
          sections,
        };
      if (frame.width < 1 || frame.height < 1 || frame.width * frame.height > 64 * 1024 * 1024)
        throw new Error('HG3 unreasonable dimensions');
      this.frames.push(frame);
      if (!next) return;
      if (next < 8) throw new Error('HG3 invalid frame link');
      at += next;
    }
    throw new Error('HG3 frame limit exceeded');
  }
  frame(id = 0) {
    return this.frames.find((f) => f.id === id);
  }
  async decode(frame) {
    if (frame.rgba) return frame;
    const b = this.binary,
      { width, height, sections } = frame;
    if (sections.has('img_wbp') || sections.has('img_jpg')) {
      const webp = sections.has('img_wbp'),
        jpg = sections.get(webp ? 'img_wbp' : 'img_jpg');
      let rgba;
      if (webp) {
        if (typeof createImageBitmap === 'undefined')
          throw new Error('WEBP decoding needs a browser image decoder');
        const image = await createImageBitmap(
            new Blob([b.range(jpg.at, jpg.size)], { type: 'image/webp' }),
            { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' },
          ),
          canvas = new OffscreenCanvas(width, height),
          context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        image.close();
        rgba = context.getImageData(0, 0, width, height).data;
      } else {
        const decoded = decodeNativeJPEG(b.range(jpg.at, jpg.size));
        if (decoded.width !== width || decoded.height !== height)
          throw new Error('HG3 JPEG dimensions disagree with frame');
        rgba = decoded.data;
      }
      const alpha = sections.get('img_al');
      if (alpha) {
        const packedLength = b.u32(alpha.at),
          length = b.u32(alpha.at + 4);
        if (packedLength > alpha.size - 8) throw new Error('HG3 invalid alpha bounds');
        if (length !== width * height) throw new Error('HG3 invalid alpha dimensions');
        const packed = b.range(alpha.at + 8, packedLength);
        let values;
        try {
          values = await inflate(packed, length);
        } catch (error) {
          if (webp) throw error;
          // The JPEG path inflates into at least 1024 bytes. It applies the
          // alpha plane only when the legacy inflater returns its declared size.
          const legacy = await nativeInflate(packed, new Uint8Array(Math.max(1024, length)));
          if (legacy.result === length) values = legacy.bytes;
        }
        if (values) for (let i = 0; i < length; i++) rgba[i * 4 + 3] = values[i];
      }
      // Both img_jpg and img_wbp decode raw scanlines into native bottom-up DIB
      // storage, so both must be flipped vertically to logical top-down rows.
      // Native CImage interprets imageMode === 0 as BGR and imageMode === 1 as RGB:
      // - decodeNativeJPEG() already swaps R<->B for standalone BGR DIB loads, so
      //   swap back to true RGB when imageMode === 1 (standard RGB JPEG in HG3).
      // - WebP decodes raw RGBA without swapping, so swap R<->B when imageMode === 0
      //   (BGR DIB pixels encoded directly as WebP RGBA).
      const swapRB = webp ? frame.imageMode === 0 : frame.imageMode === 1;
      frame.rgba = new Uint8ClampedArray(rgba.length);
      for (let y = 0; y < height; y++) {
        const srcRow = y * width * 4,
          dstRow = (height - 1 - y) * width * 4;
        if (swapRB) {
          for (let x = 0; x < width * 4; x += 4) {
            frame.rgba[dstRow + x] = rgba[srcRow + x + 2];
            frame.rgba[dstRow + x + 1] = rgba[srcRow + x + 1];
            frame.rgba[dstRow + x + 2] = rgba[srcRow + x];
            frame.rgba[dstRow + x + 3] = rgba[srcRow + x + 3];
          }
        } else frame.rgba.set(rgba.subarray(srcRow, srcRow + width * 4), dstRow);
      }
    } else {
      frame.rgba = new Uint8ClampedArray(width * height * 4);
      const parts = [...sections].filter(([name]) => /^img\d+$/.test(name));
      if (!parts.length) throw new Error('HG3 missing pixels');
      for (const [, part] of parts) await this.decodePart(frame, part);
    }
    return frame;
  }
  async decodePart(frame, part) {
    const b = this.binary,
      p = part.at;
    if (part.size < 24 || ![24, 32].includes(frame.bpp))
      throw new Error('Unsupported HG3 pixel encoding');
    const top = b.u32(p),
      rows = b.u32(p + 4),
      packed = b.u32(p + 8),
      controlPacked = b.u32(p + 16);
    const [data, control] = await Promise.all([
      inflate(b.range(p + 24, packed), b.u32(p + 12)),
      inflate(b.range(p + 24 + packed, controlPacked), b.u32(p + 20)),
    ]);
    if (!rows || top + rows > frame.height || 24 + packed + controlPacked > part.size)
      throw new Error('HG3 part bounds');
    const pixelSize = frame.bpp / 8,
      stride = frame.width * pixelSize;
    if (
      pixelSize === 4 &&
      littleEndian &&
      frame.rgba instanceof Uint8ClampedArray &&
      frame.rgba.byteOffset % 4 === 0 &&
      frame.rgba.byteLength >= (top + rows) * stride
    ) {
      const output = new Uint32Array(
        frame.rgba.buffer,
        frame.rgba.byteOffset + top * stride,
        rows * frame.width,
      );
      unpackHG32RGBA(data, control, frame.width, rows, output);
      return;
    }
    const pixels = unpackHGPixels(data, control, frame.width, rows, pixelSize);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < frame.width; x++) {
        // The native HG3 decoder writes the first expanded row through its
        // logical (0, partTop) accessor, then advances down the image. Its DIB
        // storage is bottom-up; the public RGBA frame already uses logical rows.
        const src = y * stride + x * pixelSize,
          dst = ((top + y) * frame.width + x) * 4;
        frame.rgba[dst] = pixels[src + 2];
        frame.rgba[dst + 1] = pixels[src + 1];
        frame.rgba[dst + 2] = pixels[src];
        frame.rgba[dst + 3] = pixelSize === 4 ? pixels[src + 3] : 255;
      }
  }
}

export async function openImage(bytes) {
  const b = new Binary(bytes);
  if (b.magic('HG-2')) return new HG2(bytes);
  if (b.magic('HG-3')) return new HG3(bytes);
  return new RasterImage(bytes).initialize();
}

export class ImageStore {
  constructor(game, budget = 128 * 1024 * 1024) {
    this.game = game;
    this.images = new Map();
    this.pending = new Map();
    this.budget = budget;
    this.memory = 0;
  }
  resolve(name) {
    return this.game.resolveCategory
      ? this.game.resolveCategory(name, 'image')
      : this.game.resolve?.(name, [
          'hg3',
          'hg2',
          'png',
          'jpg',
          'jpeg',
          'bmp',
          'kcf',
          'webp',
          'psd',
        ]) || name;
  }
  async load(name) {
    const file = this.resolve(name);
    if (file === null) throw new Error(`Missing image resource: ${name}`);
    const key = file.toLowerCase();
    if (this.images.has(key)) {
      const image = this.images.get(key);
      this.images.delete(key);
      this.images.set(key, image);
      return image;
    }
    if (!this.pending.has(key))
      this.pending.set(
        key,
        (this.game.requireCategory
          ? this.game.requireCategory(name, 'image')
          : this.game.require(file)
        )
          .then(async (b) => {
            const image = await openImage(b);
            this.images.set(key, image);
            return image;
          })
          .finally(() => this.pending.delete(key)),
      );
    return this.pending.get(key);
  }
  async frame(name, id = 0) {
    const image = await this.load(name),
      frame = image.frame(id) || image.frames[0];
    if (!frame.rgba) {
      await image.decode(frame);
      this.memory += frame.rgba.byteLength;
    }
    while (this.memory > this.budget && this.images.size > 1) {
      const first = this.images.keys().next().value,
        old = this.images.get(first);
      this.images.delete(first);
      for (const f of old.frames) this.memory -= f.rgba?.byteLength || 0;
    }
    return frame;
  }
}
