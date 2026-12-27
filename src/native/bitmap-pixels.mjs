// SPDX-License-Identifier: MPL-2.0
import { originalOwner, originalOperation } from './original-adapter.mjs';
import { nativeABI } from './abi/index.mjs';
// Integer bitmap arithmetic follows the reviewed packed-pixel algorithms.
import { blendBitmapPixel, resampleBitmap } from './image.mjs';
import { flipBitmapRows, blendTypePixel, blendTypeRGBPixel } from './raster-kernel.mjs';
const f = Math.fround;
export async function bitmapColor(bitmap, mode, argument) {
  const s = bitmap.state;
  if (
    s.bpp !== 4 ||
    (mode === 'alpha' && argument === 100) ||
    (mode === 'filter' && ![1, 2, 3].includes(argument))
  )
    return;
  const pixels = await bitmap.pixels(),
    packed = argument >>> 0;
  const lut =
    mode === 'alpha'
      ? Uint8Array.from({ length: 256 }, (_, i) =>
          Math.min(255, Math.floor((Math.imul(i, argument) >>> 0) / 100)),
        )
      : null;
  const scales = [0.29891199, 0.58661097, 0.114478].map((v) =>
    Uint8Array.from({ length: 256 }, (_, i) => Math.trunc(f(f(i) * f(v)))),
  );
  for (let at = 0; at < pixels.length; at += 4) {
    if (mode === 'multiply') {
      for (let c = 0; c < 3; c++)
        pixels[at + c] = Math.floor((pixels[at + c] * ((packed >>> (16 - 8 * c)) & 255)) / 255);
      pixels[at + 3] = Math.floor((pixels[at + 3] * (packed >>> 24)) / 255);
    } else if (mode === 'alpha') pixels[at + 3] = lut[pixels[at + 3]];
    else if (argument === 3) for (let c = 0; c < 3; c++) pixels[at + c] = 255 - pixels[at + c];
    else {
      const y = scales[0][pixels[at]] + scales[1][pixels[at + 1]] + scales[2][pixels[at + 2]];
      pixels.set(
        argument === 2
          ? [Math.min(255, y + 30), Math.min(255, y + 5), Math.max(0, y - 35)]
          : [y, y, y],
        at,
      );
    }
  }
  s.source = null;
  await bitmap.changed();
}
export async function bitmapSample(bitmap, x, y, color = false) {
  const s = bitmap.state,
    px = ((x | 0) - s.offsetX) >>> 0,
    py = ((y | 0) - s.offsetY) >>> 0;
  if (!color && s.bpp === 3) return 255;
  if (px >= s.width || py >= s.height) return 0;
  const pixels = await bitmap.pixels(),
    at = ((s.height - 1 - py) * s.width + px) * 4;
  const channels = Array.from(pixels.subarray(at, at + 4));
  if (s.bpp === 2) for (let c = 0; c < 4; c++) channels[c] = Math.floor(channels[c] / 17);
  if (!color) return channels[3];
  if (s.bpp === 2) for (let c = 0; c < 4; c++) channels[c] <<= 4;
  return (
    (((s.bpp === 3 ? 0 : channels[3]) << 24) |
      (channels[0] << 16) |
      (channels[1] << 8) |
      channels[2]) >>>
    0
  );
}
export async function bitmapTransform(bitmap, mode, argument) {
  const s = bitmap.state,
    W = s.width,
    H = s.height,
    CW = s.canvasWidth,
    CH = s.canvasHeight;
  if (mode === 'rotate' && ![90, 180, 270].includes(argument)) return;
  const swap = mode === 'rotate' && argument !== 180,
    nw = swap ? H : W,
    nh = swap ? W : H;
  if (mode === 'rotate' && nw * s.bpp > 4 && (nw * s.bpp) % 4)
    throw new RangeError(
      `Original bitmap rotation cannot fit a ${nw * s.bpp}-byte row in a four-byte stride`,
    );
  const source = await bitmap.pixels(),
    rgba = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [dx, dy] =
        mode === 'mirror'
          ? argument
            ? [W - 1 - x, y]
            : [x, H - 1 - y]
          : argument === 90
            ? [y, W - 1 - x]
            : argument === 180
              ? [W - 1 - x, H - 1 - y]
              : [H - 1 - y, x];
      rgba.set(source.subarray((y * W + x) * 4, (y * W + x) * 4 + 4), (dy * nw + dx) * 4);
    }
  const transform = (x, y) =>
    mode === 'mirror'
      ? argument
        ? [CW - x, y]
        : [x, CH - y]
      : argument === 90
        ? [CH - y, x]
        : argument === 180
          ? [CW - x, CH - y]
          : [y, CW - x];
  [s.baseX, s.baseY] = transform(s.baseX, s.baseY);
  [s.offsetX, s.offsetY] =
    mode === 'mirror'
      ? argument
        ? [CW - W - s.offsetX, s.offsetY]
        : [s.offsetX, CH - H - s.offsetY]
      : argument === 90
        ? [CH - H - s.offsetY, s.offsetX]
        : argument === 180
          ? [CW - W - s.offsetX, CH - H - s.offsetY]
          : [s.offsetY, CW - W - s.offsetX];
  for (const attr of s.attributes ?? [])
    [attr.rect[0], attr.rect[1]] = transform(attr.rect[0], attr.rect[1]);
  Object.assign(s, { width: nw, height: nh, rgba, source: null });
  if (mode === 'rotate') {
    if (swap) [s.canvasWidth, s.canvasHeight] = [CH, CW];
    s.clip = [0, 0, nw, nh];
  }
  await bitmap.changed();
}
export async function bitmapTransfer(world, destination, source, args, copy, task) {
  if (!destination) {
    if (originalOwner(world)) return originalOperation(world, 'bitmapVRAM', source, args, task);
    return copyBitmapToVRAM(world.graphics, source, ...args.slice(6, 10), args[1], args[2]);
  }
  let [sx, sy, width, height] = args.slice(6, 10).map((v) => v | 0);
  let dx = (args[1] + source.state.offsetX) | 0,
    dy = (args[2] + source.state.offsetY) | 0;
  const intersect = (r, b) => [
    Math.max(r[0], b[0]),
    Math.max(r[1], b[1]),
    Math.min(r[2], b[2]),
    Math.min(r[3], b[3]),
  ];
  const crop = (r, s) => {
    const ox = s.offsetX,
      oy = s.offsetY,
      b = intersect(r, [ox, oy, ox + s.width, oy + s.height]);
    return [b[0] - ox, b[1] - oy, b[2] - ox, b[3] - oy];
  };
  const clipped = copy || args.operation === 'clipped-blend';
  const sr = clipped
    ? crop([sx, sy, sx + width, sy + height], source.state)
    : intersect([sx, sy, sx + width, sy + height], [0, 0, source.width, source.height]);
  const dr = clipped
    ? crop([dx, dy, dx + (args[3] | 0), dy + (args[4] | 0)], destination.state)
    : intersect([dx, dy, dx + width, dy + height], [0, 0, destination.width, destination.height]);
  if (sr[0] >= sr[2] || sr[1] >= sr[3] || dr[0] >= dr[2] || dr[1] >= dr[3]) return;
  const sameBacking = destination.state === source.state;
  const sameSizeCopy =
    copy &&
    world.profile &&
    nativeABI(world.profile).graphics.sameSizeBitmapCopyClips &&
    (args[3] | 0) === width &&
    (args[4] | 0) === height;
  if (
    copy &&
    !sameSizeCopy &&
    (sr[2] - sr[0] !== dr[2] - dr[0] || sr[3] - sr[1] !== dr[3] - dr[1])
  ) {
    const outputBpp = destination.state.bpp;
    if (args.copyPhysicalRows && (source.state.bpp !== 4 || ![2, 4].includes(outputBpp))) return;
    const sw = sr[2] - sr[0],
      sh = sr[3] - sr[1],
      dw = dr[2] - dr[0],
      dh = dr[3] - dr[1],
      sourcePixels = await source.pixels(),
      physical = flipBitmapRows(sourcePixels, source.width, source.height);
    const region = {
      width: sw,
      height: sh,
      x: sr[0],
      y: sr[1],
    };
    if (args.copyPhysicalRows || (source.state.bpp === 4 && outputBpp === 4)) {
      // An empty source sample preserves the destination. Aliased layers reuse
      // the physical input buffer so the next sample sees earlier writes.
      const pixels = sameBacking ? sourcePixels : await destination.pixels(),
        output = sameBacking
          ? physical
          : flipBitmapRows(pixels, destination.width, destination.height);
      resampleBitmap(physical, source.width, source.height, dw, dh, region, {
        pixels: output,
        width: destination.width,
        x: dr[0],
        y: dr[1],
        bpp: outputBpp,
      });
      // Copy back into the live allocation: neither this operation nor the
      // physical-row variant changes the destination geometry or pixel format.
      pixels.set(flipBitmapRows(output, destination.width, destination.height));
      destination.state.source = null;
      return destination.changed();
    }
    const scaled = resampleBitmap(physical, source.width, source.height, dw, dh, region),
      logical = flipBitmapRows(scaled, dw, dh);
    return destination.blit(
      { width: dw, height: dh, pixels: async () => logical },
      { dx: dr[0], dy: destination.height - dr[1] - dh, width: dw, height: dh, copy: true },
    );
  }
  width = Math.min(sr[2] - sr[0], (args.useSourceSize ? destination.width : dr[2]) - dr[0]);
  height = Math.min(sr[3] - sr[1], (args.useSourceSize ? destination.height : dr[3]) - dr[1]);
  sx = sr[0];
  sy = sr[1];
  dx = dr[0];
  dy = dr[1];
  if (args.blendPhysicalRows) {
    if (
      args.transparentEdges &&
      source.state.bpp === 4 &&
      destination.state.bpp === 4 &&
      !source.state.mask &&
      !args.blendType
    )
      return destination.blit(source, {
        sx,
        sy: source.height - sy - height,
        dx,
        dy: destination.height - dy - height,
        width,
        height,
      });
    const pixels = await destination.pixels(),
      input = sameBacking ? pixels : await source.pixels();
    for (let row = 0; row < height; row++)
      for (let x = 0; x < width; x++) {
        const from = ((source.height - 1 - sy - row) * source.width + sx + x) * 4,
          to = ((destination.height - 1 - dy - row) * destination.width + dx + x) * 4,
          mask = source.state.mask >>> 0;
        if (args.blendType) {
          if (destination.state.bpp === 3)
            blendTypeRGBPixel(pixels, to, input, from, args.blendType);
          else if (input[from + 3])
            blendTypePixel(pixels, to, input, from, 255, args.blendType, false);
        } else if (mask) {
          const channel = [2, 1, 0, 3][mask - 1];
          pixels[to + 3] = (((pixels[to + 3] + 1) * (input[from + channel] + 1) - 1) >>> 8) & 255;
        } else if (input[from + 3]) {
          // The old scalar RGBA helper skips zero-alpha samples and touches
          // only the clipped rectangle, including its otherwise invisible RGB.
          blendBitmapPixel(pixels, to, input, from);
        }
      }
    destination.state.source = null;
    return destination.changed();
  }
  if (args.copyPhysicalRows) {
    const pixels = await destination.pixels(),
      input = sameBacking ? pixels : await source.pixels(),
      fromBpp = source.state.bpp,
      toBpp = destination.state.bpp;
    for (let row = 0; row < height; row++) {
      const from = ((source.height - 1 - sy - row) * source.width + sx) * 4,
        to = ((destination.height - 1 - dy - row) * destination.width + dx) * 4;
      if (sameBacking) pixels.copyWithin(to, from, from + width * 4);
      else pixels.set(input.subarray(from, from + width * 4), to);
      if (toBpp === 3 || fromBpp === 3)
        for (let at = to + 3; at < to + width * 4; at += 4) pixels[at] = 255;
      if (toBpp === 2)
        for (let at = to; at < to + width * 4; at++) pixels[at] = (pixels[at] >>> 4) * 17;
    }
    destination.state.source = null;
    return destination.changed();
  }
  return destination.blit(source, {
    sx,
    sy: source.height - sy - height,
    dx,
    dy: destination.height - dy - height,
    width,
    height,
    copy,
  });
}
export async function bitmapBlur(bitmap, radiusX, radiusY, { updateBase = true } = {}) {
  const s = bitmap.state;
  if (![3, 4].includes(s.bpp)) return;
  const rx = Math.max(0, Math.min(255, radiusX | 0)),
    ry = Math.max(0, Math.min(255, radiusY | 0));
  const ex = s.bpp === 4 ? rx : radiusX | 0,
    ey = s.bpp === 4 ? ry : radiusY | 0;
  if (ex < 0 || ey < 0 || !s.width || !s.height) return;
  const oldX = s.offsetX,
    oldY = s.offsetY;
  if (!(await bitmapExpand(bitmap, ex, s.bpp === 3 ? ey : ex, s.bpp === 3 ? ex : ey, ey))) return;
  const { width, height } = s,
    input = await bitmap.pixels();
  function pass(source, radius, vertical) {
    if (!radius) return source.slice();
    const output = new Uint8ClampedArray(source.length),
      bpp = s.bpp,
      reciprocal = Math.trunc((bpp === 4 ? 65536 : 256) / (radius + 1)),
      span = radius * 2 + 1,
      weights = new Int32Array(span);
    let weightSum = 0;
    for (let i = 0; i < span; i++) {
      const w = Math.trunc(
        ((radius + 1 - Math.abs(i - radius)) * 256 + (radius >> 1)) / (radius + 1),
      );
      weights[i] = w;
      weightSum = (weightSum + w) | 0;
    }
    if (bpp === 3) {
      if (!vertical) {
        const w3 = width * 3;
        for (let y = 0; y < height; y++) {
          const rowBase = y * width * 4,
            rawRow = y * w3;
          for (let x = 0; x < width; x++) {
            let sumB = 0;
            for (let i = 0; i < span; i++) {
              let sx = x + i - radius;
              if (sx < 0) sx = 0;
              else if (sx >= width) sx = width - 1;
              sumB = (sumB + weights[i] * source[rowBase + sx * 4 + 2]) | 0;
            }
            const value = (Math.imul(reciprocal, sumB) >>> 0) >>> 16,
              raw = rawRow + x,
              pixel = Math.trunc(raw / 3),
              channel = 2 - (raw % 3);
            output[pixel * 4 + channel] = value;
            output[rowBase + x * 4 + 3] = 255;
          }
        }
      } else {
        for (let y = 0; y < height; y++) {
          const rowBase = y * width * 4;
          for (let x = 0; x < width; x++) {
            let sum0 = 0,
              sum1 = 0,
              sum2 = 0;
            for (let i = 0; i < span; i++) {
              let sy = y + i - radius;
              if (sy < 0) sy = 0;
              else if (sy >= height) sy = height - 1;
              const at = (sy * width + x) * 4,
                w = weights[i];
              sum0 = (sum0 + w * source[at]) | 0;
              sum1 = (sum1 + w * source[at + 1]) | 0;
              sum2 = (sum2 + w * source[at + 2]) | 0;
            }
            const dst = rowBase + x * 4;
            output[dst] = (Math.imul(reciprocal, sum0) >>> 0) >>> 16;
            output[dst + 1] = (Math.imul(reciprocal, sum1) >>> 0) >>> 16;
            output[dst + 2] = (Math.imul(reciprocal, sum2) >>> 0) >>> 16;
            output[dst + 3] = 255;
          }
        }
      }
      return output;
    }
    // bpp === 4: detect fully opaque images once to skip per-pixel mean blending.
    let allOpaque = true;
    for (let i = 3; i < source.length; i += 4) {
      if (source[i] !== 255) {
        allOpaque = false;
        break;
      }
    }
    const opaqueAlphaProduct = Math.imul(reciprocal, Math.imul(weightSum, 255) | 0) >>> 0,
      opaqueAlpha = (opaqueAlphaProduct >>> 24) + ((opaqueAlphaProduct >>> 23) & 1);
    if (allOpaque) {
      if (!vertical) {
        const innerStart = Math.min(radius, width),
          innerEnd = Math.max(innerStart, width - radius);
        for (let y = 0; y < height; y++) {
          const rowBase = y * width * 4;
          for (let x = 0; x < innerStart; x++) {
            let s0 = 0,
              s1 = 0,
              s2 = 0;
            for (let i = 0; i < span; i++) {
              let sx = x + i - radius;
              if (sx < 0) sx = 0;
              else if (sx >= width) sx = width - 1;
              const at = rowBase + sx * 4,
                w = weights[i];
              s0 = (s0 + w * source[at]) | 0;
              s1 = (s1 + w * source[at + 1]) | 0;
              s2 = (s2 + w * source[at + 2]) | 0;
            }
            const dst = rowBase + x * 4,
              p0 = Math.imul(reciprocal, s0) >>> 0,
              p1 = Math.imul(reciprocal, s1) >>> 0,
              p2 = Math.imul(reciprocal, s2) >>> 0;
            output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
            output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
            output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
            output[dst + 3] = opaqueAlpha;
          }
          for (let x = innerStart; x < innerEnd; x++) {
            let s0 = 0,
              s1 = 0,
              s2 = 0,
              at = rowBase + (x - radius) * 4;
            for (let i = 0; i < span; i++, at += 4) {
              const w = weights[i];
              s0 = (s0 + w * source[at]) | 0;
              s1 = (s1 + w * source[at + 1]) | 0;
              s2 = (s2 + w * source[at + 2]) | 0;
            }
            const dst = rowBase + x * 4,
              p0 = Math.imul(reciprocal, s0) >>> 0,
              p1 = Math.imul(reciprocal, s1) >>> 0,
              p2 = Math.imul(reciprocal, s2) >>> 0;
            output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
            output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
            output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
            output[dst + 3] = opaqueAlpha;
          }
          for (let x = innerEnd; x < width; x++) {
            let s0 = 0,
              s1 = 0,
              s2 = 0;
            for (let i = 0; i < span; i++) {
              let sx = x + i - radius;
              if (sx < 0) sx = 0;
              else if (sx >= width) sx = width - 1;
              const at = rowBase + sx * 4,
                w = weights[i];
              s0 = (s0 + w * source[at]) | 0;
              s1 = (s1 + w * source[at + 1]) | 0;
              s2 = (s2 + w * source[at + 2]) | 0;
            }
            const dst = rowBase + x * 4,
              p0 = Math.imul(reciprocal, s0) >>> 0,
              p1 = Math.imul(reciprocal, s1) >>> 0,
              p2 = Math.imul(reciprocal, s2) >>> 0;
            output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
            output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
            output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
            output[dst + 3] = opaqueAlpha;
          }
        }
      } else {
        const stride = width * 4,
          rowStarts = new Int32Array(span);
        for (let y = 0; y < height; y++) {
          for (let i = 0; i < span; i++) {
            let sy = y + i - radius;
            if (sy < 0) sy = 0;
            else if (sy >= height) sy = height - 1;
            rowStarts[i] = sy * stride;
          }
          const dstRow = y * stride;
          for (let x = 0, off = 0; x < width; x++, off += 4) {
            let s0 = 0,
              s1 = 0,
              s2 = 0;
            for (let i = 0; i < span; i++) {
              const at = rowStarts[i] + off,
                w = weights[i];
              s0 = (s0 + w * source[at]) | 0;
              s1 = (s1 + w * source[at + 1]) | 0;
              s2 = (s2 + w * source[at + 2]) | 0;
            }
            const dst = dstRow + off,
              p0 = Math.imul(reciprocal, s0) >>> 0,
              p1 = Math.imul(reciprocal, s1) >>> 0,
              p2 = Math.imul(reciprocal, s2) >>> 0;
            output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
            output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
            output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
            output[dst + 3] = opaqueAlpha;
          }
        }
      }
      return output;
    }
    const offsets = new Int32Array(span);
    for (let y = 0; y < height; y++) {
      const rowBase = y * width * 4;
      for (let x = 0; x < width; x++) {
        let nonzero = 0,
          opaque = 0,
          m0 = 0,
          m1 = 0,
          m2 = 0;
        for (let i = 0; i < span; i++) {
          const d = i - radius,
            sx = vertical ? x : x + d < 0 ? 0 : x + d >= width ? width - 1 : x + d,
            sy = vertical ? (y + d < 0 ? 0 : y + d >= height ? height - 1 : y + d) : y,
            at = (sy * width + sx) * 4;
          offsets[i] = at;
          const a = source[at + 3];
          if (a) {
            nonzero++;
            if (a === 255) opaque++;
            m0 += source[at];
            m1 += source[at + 1];
            m2 += source[at + 2];
          }
        }
        if (!nonzero) continue;
        let s0 = 0,
          s1 = 0,
          s2 = 0,
          s3 = 0;
        if (opaque === span) {
          for (let i = 0; i < span; i++) {
            const at = offsets[i],
              w = weights[i];
            s0 = (s0 + w * source[at]) | 0;
            s1 = (s1 + w * source[at + 1]) | 0;
            s2 = (s2 + w * source[at + 2]) | 0;
          }
          const dst = rowBase + x * 4,
            p0 = Math.imul(reciprocal, s0) >>> 0,
            p1 = Math.imul(reciprocal, s1) >>> 0,
            p2 = Math.imul(reciprocal, s2) >>> 0;
          output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
          output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
          output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
          output[dst + 3] = opaqueAlpha;
          continue;
        }
        const mean0 = Math.trunc(m0 / nonzero),
          mean1 = Math.trunc(m1 / nonzero),
          mean2 = Math.trunc(m2 / nonzero);
        for (let i = 0; i < span; i++) {
          const at = offsets[i],
            w = weights[i],
            a = source[at + 3];
          if (a === 255) {
            s0 = (s0 + w * source[at]) | 0;
            s1 = (s1 + w * source[at + 1]) | 0;
            s2 = (s2 + w * source[at + 2]) | 0;
            s3 = (s3 + w * 255) | 0;
          } else if (a) {
            const inv = 255 - a;
            s0 = (s0 + w * ((mean0 * inv + a * source[at]) >>> 8)) | 0;
            s1 = (s1 + w * ((mean1 * inv + a * source[at + 1]) >>> 8)) | 0;
            s2 = (s2 + w * ((mean2 * inv + a * source[at + 2]) >>> 8)) | 0;
            s3 = (s3 + w * a) | 0;
          } else {
            s0 = (s0 + w * mean0) | 0;
            s1 = (s1 + w * mean1) | 0;
            s2 = (s2 + w * mean2) | 0;
          }
        }
        const dst = rowBase + x * 4,
          p0 = Math.imul(reciprocal, s0) >>> 0,
          p1 = Math.imul(reciprocal, s1) >>> 0,
          p2 = Math.imul(reciprocal, s2) >>> 0,
          p3 = Math.imul(reciprocal, s3) >>> 0;
        output[dst] = (p0 >>> 24) + ((p0 >>> 23) & 1);
        output[dst + 1] = (p1 >>> 24) + ((p1 >>> 23) & 1);
        output[dst + 2] = (p2 >>> 24) + ((p2 >>> 23) & 1);
        output[dst + 3] = (p3 >>> 24) + ((p3 >>> 23) & 1);
      }
    }
    return output;
  }
  const rgba = pass(pass(input, rx, false), ry, true);
  Object.assign(s, {
    ...(updateBase ? { baseX: s.baseX + oldX - s.offsetX, baseY: s.baseY + oldY - s.offsetY } : {}),
    rgba,
    source: null,
  });
  await bitmap.changed();
}

export async function bitmapExpand(bitmap, left, right, bottom, top) {
  const s = bitmap.state;
  if ([left, right, bottom, top].some((v) => v < 0) || !s.width || !s.height) return false;
  left = Math.min(left, s.offsetX);
  bottom = Math.min(bottom, s.offsetY);
  right = Math.min(right, s.canvasWidth - s.width - s.offsetX);
  top = Math.min(top, s.canvasHeight - s.height - s.offsetY);
  const width = s.width + left + right,
    height = s.height + top + bottom;
  if (width < 0 || height < 0)
    throw new RangeError('Bitmap canvas does not contain its physical image');
  const old = await bitmap.pixels(),
    rgba = new Uint8ClampedArray(width * height * 4);
  if (s.bpp === 3) for (let at = 3; at < rgba.length; at += 4) rgba[at] = 255;
  const srcW = s.width,
    srcH = s.height,
    copyStartX = Math.max(0, -left),
    copyEndX = Math.min(srcW, width - left),
    copyStartY = Math.max(0, -top),
    copyEndY = Math.min(srcH, height - top);
  if (copyStartX < copyEndX && copyStartY < copyEndY) {
    const copyBytes = (copyEndX - copyStartX) * 4;
    for (let y = copyStartY; y < copyEndY; y++) {
      const srcOffset = (y * srcW + copyStartX) * 4,
        dstOffset = ((y + top) * width + (copyStartX + left)) * 4;
      rgba.set(old.subarray(srcOffset, srcOffset + copyBytes), dstOffset);
    }
  }
  Object.assign(s, {
    width,
    height,
    offsetX: s.offsetX - left,
    offsetY: s.offsetY - bottom,
    clip: [0, 0, width, height],
    rgba,
    source: null,
  });
  await bitmap.changed();
  return true;
}

// Same clipped upload geometry as the accepted graphics-process copyBitmap
// projection; the bitmap and VRAM are the actual ordinary graphics owners.
export async function copyBitmapToVRAM(graphics, bitmap, sx, sy, width, height, dx, dy) {
  if (!bitmap || (width | 0) <= 0 || (height | 0) <= 0) return 0;
  const ox = bitmap.state.offsetX | 0,
    oy = bitmap.state.offsetY | 0,
    left = Math.max(sx | 0, ox),
    top = Math.max(sy | 0, oy),
    right = Math.min(((sx | 0) + (width | 0)) | 0, (ox + bitmap.width) | 0),
    bottom = Math.min(((sy | 0) + (height | 0)) | 0, (oy + bitmap.height) | 0);
  if (left >= right || top >= bottom) return 0;
  const area = [left - ox, top - oy, right - ox, bottom - oy],
    x = ((dx | 0) + ox) | 0,
    y = ((dy | 0) + oy) | 0;
  if (x < 0) area[0] = Math.min(area[2], area[0] - x);
  if (y < 0) area[1] = Math.min(area[3], area[1] - y);
  if (area[0] < area[2] && area[1] < area[3])
    // NativeBitmap stores bottom-up DIB rows (matching HG-2/HG-3 and CBitmap),
    // while shared VRAM and texture pages are top-down; flip vertically on upload.
    await graphics.output(bitmap, [Math.max(x, 0) - area[0], Math.max(y, 0) - area[1]], area, {
      upload: true,
      flipY: true,
    });
  return 1;
}
