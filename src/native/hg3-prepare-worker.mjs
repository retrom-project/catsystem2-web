// SPDX-License-Identifier: MPL-2.0
import { HG3 } from '../formats/hg3.mjs';

const MAX_FRAME_RGBA = 16 * 1024 * 1024;
const MAX_PART_DECODE = 32 * 1024 * 1024;

globalThis.onmessage = async ({ data }) => {
  if (data === 'ready') {
    globalThis.postMessage('ready');
    return;
  }
  try {
    const { bytes, remaining = MAX_FRAME_RGBA, selector = 0 } = data,
      image = new HG3(bytes),
      frame = image.frame(selector >>> 0);
    if (
      !frame ||
      (frame.bpp !== 32 && frame.bpp !== 24) ||
      frame.width * frame.height * 4 > Math.min(MAX_FRAME_RGBA, remaining)
    ) {
      globalThis.postMessage(null);
      return;
    }
    if (frame.sections.has('img_wbp') && typeof createImageBitmap !== 'function') {
      globalThis.postMessage(null);
      return;
    }
    if (!frame.sections.has('img_jpg') && !frame.sections.has('img_wbp')) {
      const b = image.binary,
        parts = [...frame.sections].filter(([tag]) => /^img\d+$/.test(tag));
      if (!parts.length) {
        globalThis.postMessage(null);
        return;
      }
      for (const [, part] of parts) {
        const at = part.at;
        if (part.size < 24 || b.u32(at + 12) + b.u32(at + 20) > MAX_PART_DECODE) {
          globalThis.postMessage(null);
          return;
        }
      }
    }
    await image.decode(frame);
    const { width, height, rgba } = frame;
    globalThis.postMessage({ width, height, rgba }, [rgba.buffer]);
  } catch {
    globalThis.postMessage(null);
  }
};
