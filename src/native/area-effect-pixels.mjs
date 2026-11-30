// SPDX-License-Identifier: MPL-2.0
// CPU effects address bitmap storage rows, independently of logical image Y.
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

  if (kind === 29) {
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
    const invWeight = 256 - constWeight;
    for (let y = 0; y < blendHeight; y++) {
      let srcAt = ((srcH - 1 - (srcBaseY + y)) * srcW + srcBaseX) * 4,
        dstAt = ((dstH - 1 - (dstBaseY + y)) * dstW + dstBaseX) * 4,
        outAt = ((height - 1 - y - placeY) * width + placeX) * 4;
      for (let x = 0; x < blendWidth; x++, srcAt += 4, dstAt += 4, outAt += 4) {
        output[outAt] = (srcRgba[srcAt] * invWeight + dstRgba[dstAt] * constWeight) >> 8;
        output[outAt + 1] =
          (srcRgba[srcAt + 1] * invWeight + dstRgba[dstAt + 1] * constWeight) >> 8;
        output[outAt + 2] =
          (srcRgba[srcAt + 2] * invWeight + dstRgba[dstAt + 2] * constWeight) >> 8;
        output[outAt + 3] =
          (srcRgba[srcAt + 3] * invWeight + dstRgba[dstAt + 3] * constWeight) >> 8;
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
    output = await destination.pixels();
  let changed = false;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = physicalPixel(source, sourceOrigin[0] + x, sourceOrigin[1] + y),
        target = physicalPixel(destination, destinationOrigin[0] + x, destinationOrigin[1] + y);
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
    firstSource = sy * source.width + sx,
    firstTarget = dy * target.width + dx,
    lastSource = firstSource + (height - 1) * source.width + width - 1;
  const pixelOffset = (image, index) =>
    physicalPixel(image, index % image.width, Math.floor(index / image.width));
  const invalid = () => new RangeError('Area effect RGB preparation exceeds its borrowed bitmap');
  if (lastSource >= input.length / 4) throw invalid();
  for (let y = 0; y < height; y++) {
    const from = firstSource + y * source.width,
      to = firstTarget + y * target.width;
    for (let x = 0; x < width; x++)
      if (to + x >= output.length / 4 && (fade || !input[pixelOffset(source, from + x) + 3]))
        throw invalid();
  }
  let sourceChanged = false,
    targetChanged = false;
  for (let y = 0; y < height; y++) {
    const from = firstSource + y * source.width,
      to = firstTarget + y * target.width;
    for (let x = 0; x < width; x++) {
      const a = pixelOffset(source, from + x),
        b = pixelOffset(target, to + x);
      if (!input[a + 3]) {
        input.set(output.subarray(b, b + 3), a);
        sourceChanged = true;
      } else if (fade && !output[b + 3]) {
        output.set(input.subarray(a, a + 3), b);
        targetChanged = true;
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
