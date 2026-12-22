// SPDX-License-Identifier: MPL-2.0
// CPU effects address bitmap storage rows, independently of logical image Y.
const littleEndian = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
// Bit-exact 4-channel blend: each 16-bit lane sums at most 255 * 256 = 0xff00,
// so no carry crosses between lanes and the result matches (s * inv + d * w) >> 8.
function blendWord(s, d, invWeight, weight) {
  const rb = (((s & 0x00ff00ff) * invWeight + (d & 0x00ff00ff) * weight) >>> 8) & 0x00ff00ff,
    ga = (((s >>> 8) & 0x00ff00ff) * invWeight + ((d >>> 8) & 0x00ff00ff) * weight) & 0xff00ff00;
  return (rb | ga) >>> 0;
}
export function physicalPixel(frame, x, y) {
  return ((frame.height - 1 - y) * frame.width + x) * 4;
}
export function blendAreaPixels(
  {
    kind,
    source,
    destination,
    mask,
    sourceOrigin,
    destinationOrigin,
    maskOrigin,
    width,
    height,
    duration,
    blendDuration,
    elapsed,
    fadeIn,
    positionedWipeMask,
    blendWidth = width,
    blendHeight = height,
    bounds = null,
  },
  output,
) {
  const alpha = kind === 28 || kind === 31,
    extended = kind === 30 || kind === 31,
    placed = alpha || positionedWipeMask,
    placeX = placed ? maskOrigin[0] : 0,
    placeY = placed ? maskOrigin[1] : 0,
    maskX = placed ? 0 : maskOrigin[0],
    maskY = placed ? 0 : maskOrigin[1],
    srcRgba = source.rgba,
    srcW = source.width,
    srcH = source.height,
    srcBaseX = sourceOrigin[0] + placeX,
    srcBaseY = sourceOrigin[1] + placeY,
    dstRgba = destination?.rgba ?? null,
    dstW = destination?.width ?? 0,
    dstH = destination?.height ?? 0,
    dstBaseX = destination ? destinationOrigin[0] + placeX : 0,
    dstBaseY = destination ? destinationOrigin[1] + placeY : 0,
    maskRgba = mask?.rgba ?? null,
    maskW = mask?.width ?? 0,
    maskH = mask?.height ?? 0;

  let constWeight = 0,
    weightLut = null,
    wipeThreshold = 0;
  if (kind === 27) {
    constWeight = Math.min(256, Math.floor((Math.imul(elapsed, 256) >>> 0) / duration));
  } else if (kind === 29) {
    wipeThreshold = 256 - Math.floor((Math.imul(elapsed, 256) >>> 0) / duration);
  } else if (extended) {
    weightLut = new Uint16Array(256);
    for (let level = 0; level < 256; level++) {
      const delay = duration - Math.floor(Math.imul(duration, level) / 255);
      weightLut[level] = Math.max(
        0,
        Math.min(256, Math.floor(Math.imul(elapsed - delay, 256) / blendDuration)),
      );
    }
  } else {
    const base = Math.floor((Math.imul(elapsed, 512) >>> 0) / duration) - 256;
    weightLut = new Uint16Array(256);
    for (let level = 0; level < 256; level++)
      weightLut[level] = Math.max(0, Math.min(256, base + level));
  }

  if (alpha) {
    for (let y = 0; y < blendHeight; y++) {
      let srcAt = ((srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX) * 4,
        outAt = ((height - 1 - y - placeY) * width + placeX) * 4,
        maskAt = maskRgba ? ((maskH - 1 - (y + maskY)) * maskW + maskX) * 4 + 2 : 0;
      for (let x = 0; x < blendWidth; x++, srcAt += 4, outAt += 4, maskAt += 4) {
        const weight = weightLut[maskRgba ? maskRgba[maskAt] : 0],
          a = (srcRgba[srcAt + 3] * weight) >> 8;
        output[outAt + 3] = fadeIn ? a : 255 - a;
      }
    }
    return;
  }

  const aligned =
    dstRgba !== null &&
    (srcRgba.byteOffset & 3) === 0 &&
    (dstRgba.byteOffset & 3) === 0 &&
    (output.byteOffset & 3) === 0;

  if (kind === 29) {
    if (aligned) {
      const src32 = new Uint32Array(srcRgba.buffer, srcRgba.byteOffset, srcRgba.byteLength >>> 2),
        dst32 = new Uint32Array(dstRgba.buffer, dstRgba.byteOffset, dstRgba.byteLength >>> 2),
        out32 = new Uint32Array(output.buffer, output.byteOffset, output.byteLength >>> 2);
      for (let y = 0; y < blendHeight; y++) {
        let si = (srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX,
          di = (dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX,
          oi = (height - 1 - y - placeY) * width + placeX;
        if (!maskRgba) {
          out32.set(
            0 < wipeThreshold
              ? src32.subarray(si, si + blendWidth)
              : dst32.subarray(di, di + blendWidth),
            oi,
          );
          continue;
        }
        let maskAt = ((maskH - 1 - (y + maskY)) * maskW + maskX) * 4 + 2;
        for (let x = 0; x < blendWidth; x++, si++, di++, oi++, maskAt += 4)
          out32[oi] = maskRgba[maskAt] < wipeThreshold ? src32[si] : dst32[di];
      }
      return;
    }
    for (let y = 0; y < blendHeight; y++) {
      let srcAt = ((srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX) * 4,
        dstAt = ((dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX) * 4,
        outAt = ((height - 1 - y - placeY) * width + placeX) * 4,
        maskAt = maskRgba ? ((maskH - 1 - (y + maskY)) * maskW + maskX) * 4 + 2 : 0;
      for (let x = 0; x < blendWidth; x++, srcAt += 4, dstAt += 4, outAt += 4, maskAt += 4) {
        const level = maskRgba ? maskRgba[maskAt] : 0;
        if (level < wipeThreshold) {
          output[outAt] = srcRgba[srcAt];
          output[outAt + 1] = srcRgba[srcAt + 1];
          output[outAt + 2] = srcRgba[srcAt + 2];
          output[outAt + 3] = srcRgba[srcAt + 3];
        } else {
          output[outAt] = dstRgba[dstAt];
          output[outAt + 1] = dstRgba[dstAt + 1];
          output[outAt + 2] = dstRgba[dstAt + 2];
          output[outAt + 3] = dstRgba[dstAt + 3];
        }
      }
    }
    return;
  }

  if (kind === 27) {
    const invWeight = 256 - constWeight,
      startX = bounds ? bounds[0] : 0,
      startY = bounds ? bounds[1] : 0,
      endX = bounds ? bounds[2] : blendWidth,
      endY = bounds ? bounds[3] : blendHeight;
    if (aligned) {
      const src32 = new Uint32Array(srcRgba.buffer, srcRgba.byteOffset, srcRgba.byteLength >>> 2),
        dst32 = new Uint32Array(dstRgba.buffer, dstRgba.byteOffset, dstRgba.byteLength >>> 2),
        out32 = new Uint32Array(output.buffer, output.byteOffset, output.byteLength >>> 2);
      let minX = endX,
        minY = endY,
        maxX = startX - 1,
        maxY = startY - 1;
      for (let y = startY; y < endY; y++) {
        let si = (srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX + startX,
          di = (dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX + startX,
          oi = (height - 1 - y - placeY) * width + placeX + startX;
        for (let x = startX; x < endX; x++, si++, di++, oi++) {
          const s = src32[si],
            d = dst32[di];
          if (s === d) {
            if (out32[oi] !== s) {
              out32[oi] = s;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
            continue;
          }
          const blended =
            constWeight === 0
              ? s
              : constWeight === 256
                ? d
                : blendWord(s, d, invWeight, constWeight);
          if (out32[oi] !== blended) {
            out32[oi] = blended;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      return maxX >= minX
        ? [placeX + minX, placeY + minY, placeX + maxX + 1, placeY + maxY + 1]
        : [placeX, placeY, placeX, placeY];
    }
    for (let y = startY; y < endY; y++) {
      let srcAt = ((srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX + startX) * 4,
        dstAt = ((dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX + startX) * 4,
        outAt = ((height - 1 - y - placeY) * width + placeX + startX) * 4;
      for (let x = startX; x < endX; x++, srcAt += 4, dstAt += 4, outAt += 4) {
        output[outAt] = (srcRgba[srcAt] * invWeight + dstRgba[dstAt] * constWeight) >> 8;
        output[outAt + 1] =
          (srcRgba[srcAt + 1] * invWeight + dstRgba[dstAt + 1] * constWeight) >> 8;
        output[outAt + 2] =
          (srcRgba[srcAt + 2] * invWeight + dstRgba[dstAt + 2] * constWeight) >> 8;
        output[outAt + 3] =
          (srcRgba[srcAt + 3] * invWeight + dstRgba[dstAt + 3] * constWeight) >> 8;
      }
    }
    return null;
  }

  if (aligned) {
    const src32 = new Uint32Array(srcRgba.buffer, srcRgba.byteOffset, srcRgba.byteLength >>> 2),
      dst32 = new Uint32Array(dstRgba.buffer, dstRgba.byteOffset, dstRgba.byteLength >>> 2),
      out32 = new Uint32Array(output.buffer, output.byteOffset, output.byteLength >>> 2);
    if (!maskRgba) {
      const weight = weightLut[0],
        invWeight = 256 - weight;
      for (let y = 0; y < blendHeight; y++) {
        let si = (srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX,
          di = (dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX,
          oi = (height - 1 - y - placeY) * width + placeX;
        if (weight === 0) out32.set(src32.subarray(si, si + blendWidth), oi);
        else if (weight === 256) out32.set(dst32.subarray(di, di + blendWidth), oi);
        else
          for (let x = 0; x < blendWidth; x++, si++, di++, oi++) {
            const s = src32[si],
              d = dst32[di];
            out32[oi] = s === d ? s : blendWord(s, d, invWeight, weight);
          }
      }
      return;
    }
    for (let y = 0; y < blendHeight; y++) {
      let si = (srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX,
        di = (dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX,
        oi = (height - 1 - y - placeY) * width + placeX,
        maskAt = ((maskH - 1 - (y + maskY)) * maskW + maskX) * 4 + 2;
      for (let x = 0; x < blendWidth; x++, si++, di++, oi++, maskAt += 4) {
        const weight = weightLut[maskRgba[maskAt]];
        if (weight === 0) out32[oi] = src32[si];
        else if (weight === 256) out32[oi] = dst32[di];
        else {
          const s = src32[si],
            d = dst32[di];
          out32[oi] = s === d ? s : blendWord(s, d, 256 - weight, weight);
        }
      }
    }
    return;
  }

  for (let y = 0; y < blendHeight; y++) {
    let srcAt = ((srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX) * 4,
      dstAt = ((dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX) * 4,
      outAt = ((height - 1 - y - placeY) * width + placeX) * 4,
      maskAt = maskRgba ? ((maskH - 1 - (y + maskY)) * maskW + maskX) * 4 + 2 : 0;
    for (let x = 0; x < blendWidth; x++, srcAt += 4, dstAt += 4, outAt += 4, maskAt += 4) {
      const weight = weightLut[maskRgba ? maskRgba[maskAt] : 0],
        invWeight = 256 - weight;
      output[outAt] = (srcRgba[srcAt] * invWeight + dstRgba[dstAt] * weight) >> 8;
      output[outAt + 1] = (srcRgba[srcAt + 1] * invWeight + dstRgba[dstAt + 1] * weight) >> 8;
      output[outAt + 2] = (srcRgba[srcAt + 2] * invWeight + dstRgba[dstAt + 2] * weight) >> 8;
      output[outAt + 3] = (srcRgba[srcAt + 3] * invWeight + dstRgba[dstAt + 3] * weight) >> 8;
    }
  }
}
// Only the hidden RGB of fully transparent borrowed pixels is replaced.
export async function prepareAreaWipeSource(
  source,
  destination,
  sourceOrigin,
  destinationOrigin,
  [width, height] = [source.width, source.height],
) {
  const input = await source.pixels(),
    output = await destination.pixels(),
    [sx, sy] = sourceOrigin,
    [dx, dy] = destinationOrigin,
    sw = source.width,
    sh = source.height,
    dw = destination.width,
    dh = destination.height;
  let changed = false;
  if (
    sx >= 0 &&
    sy >= 0 &&
    dx >= 0 &&
    dy >= 0 &&
    sx + width <= sw &&
    sy + height <= sh &&
    dx + width <= dw &&
    dy + height <= dh
  ) {
    for (let y = 0; y < height; y++) {
      let at = ((sh - 1 - (sy + y)) * sw + sx) * 4,
        target = ((dh - 1 - (dy + y)) * dw + dx) * 4;
      for (let x = 0; x < width; x++, at += 4, target += 4) {
        if (input[at + 3]) continue;
        input[at] = output[target];
        input[at + 1] = output[target + 1];
        input[at + 2] = output[target + 2];
        changed = true;
      }
    }
  } else {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = physicalPixel(source, sx + x, sy + y),
          target = physicalPixel(destination, dx + x, dy + y);
        if (
          at < 0 ||
          at + 3 >= input.length ||
          target < 0 ||
          target + 3 >= output.length ||
          input[at + 3]
        )
          continue;
        input[at] = output[target];
        input[at + 1] = output[target + 1];
        input[at + 2] = output[target + 2];
        changed = true;
      }
  }
  if (changed) {
    source.state.source = null;
    await source.changed();
  }
}

// The old receivers walk physical DWORD scanlines from each bitmap's origin.
export async function prepareLegacyAreaColors(
  source,
  target,
  [sx, sy],
  [dx, dy],
  [width, height],
  fade,
) {
  const input = await source.pixels(),
    output = await target.pixels(),
    sw = source.width,
    sh = source.height,
    tw = target.width,
    th = target.height,
    srcPixels = input.length >>> 2,
    dstPixels = output.length >>> 2,
    firstSource = sy * sw + sx,
    firstTarget = dy * tw + dx,
    lastSource = firstSource + (height - 1) * sw + width - 1,
    lastTarget = firstTarget + (height - 1) * tw + width - 1;
  const pixelOffset = (image, index) =>
    physicalPixel(image, index % image.width, Math.floor(index / image.width));
  const invalid = () => new RangeError('Area effect RGB preparation exceeds its borrowed bitmap');
  if (lastSource >= srcPixels) throw invalid();
  if (lastTarget >= dstPixels) {
    for (let y = 0; y < height; y++) {
      const from = firstSource + y * sw,
        to = firstTarget + y * tw;
      for (let x = 0; x < width; x++)
        if (to + x >= dstPixels && (fade || !input[pixelOffset(source, from + x) + 3]))
          throw invalid();
    }
  }
  let sourceChanged = false,
    targetChanged = false;
  if (
    sx >= 0 &&
    sy >= 0 &&
    dx >= 0 &&
    dy >= 0 &&
    sx + width <= sw &&
    sy + height <= sh &&
    dx + width <= tw &&
    dy + height <= th
  ) {
    if (littleEndian && (input.byteOffset & 3) === 0 && (output.byteOffset & 3) === 0) {
      const in32 = new Uint32Array(input.buffer, input.byteOffset, srcPixels),
        out32 = new Uint32Array(output.buffer, output.byteOffset, dstPixels);
      for (let y = 0; y < height; y++) {
        let si = (sh - 1 - (sy + y)) * sw + sx,
          di = (th - 1 - (dy + y)) * tw + dx;
        for (let x = 0; x < width; x++, si++, di++) {
          const s = in32[si],
            d = out32[di];
          if ((s & 0xff000000) === 0) {
            if ((s & 0xffffff) !== (d & 0xffffff)) {
              in32[si] = d & 0xffffff;
            }
            sourceChanged = true;
          } else if (fade && (d & 0xff000000) === 0) {
            if ((d & 0xffffff) !== (s & 0xffffff)) {
              out32[di] = s & 0xffffff;
            }
            targetChanged = true;
          }
        }
      }
    } else {
      for (let y = 0; y < height; y++) {
        let a = ((sh - 1 - (sy + y)) * sw + sx) * 4,
          b = ((th - 1 - (dy + y)) * tw + dx) * 4;
        for (let x = 0; x < width; x++, a += 4, b += 4) {
          if (!input[a + 3]) {
            input[a] = output[b];
            input[a + 1] = output[b + 1];
            input[a + 2] = output[b + 2];
            sourceChanged = true;
          } else if (fade && !output[b + 3]) {
            output[b] = input[a];
            output[b + 1] = input[a + 1];
            output[b + 2] = input[a + 2];
            targetChanged = true;
          }
        }
      }
    }
  } else {
    for (let y = 0; y < height; y++) {
      const from = firstSource + y * sw,
        to = firstTarget + y * tw;
      for (let x = 0; x < width; x++) {
        const a = pixelOffset(source, from + x),
          b = pixelOffset(target, to + x);
        if (!input[a + 3]) {
          input[a] = output[b];
          input[a + 1] = output[b + 1];
          input[a + 2] = output[b + 2];
          sourceChanged = true;
        } else if (fade && !output[b + 3]) {
          output[b] = input[a];
          output[b + 1] = input[a + 1];
          output[b + 2] = input[a + 2];
          targetChanged = true;
        }
      }
    }
  }
  if (sourceChanged) {
    source.state.source = null;
    await source.changed();
  }
  if (targetChanged) {
    target.state.source = null;
    await target.changed();
  }
}
