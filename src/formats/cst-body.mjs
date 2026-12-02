// SPDX-License-Identifier: MPL-2.0
import { Binary, boundedCount, inflate } from '../binary.mjs';

// Some distributed CST members additionally mask the compressed bytes with a
// self-keyed DWORD stream. The two state words and a tail derived from the
// complete 16-byte block count remain clear. Recognize this representation by a complete, bounded
// zlib stream and a valid CST body, never by an archive or executable name.
function unmask(bytes) {
  const blocks = Math.floor(bytes.length / 16),
    stateAt = blocks * 4 - 4;
  if (stateAt < 8 || stateAt + 8 > bytes.length) return null;
  const output = new Uint8Array(bytes),
    view = new DataView(output.buffer, output.byteOffset, output.byteLength),
    step = view.getUint32(stateAt + 4, true);
  let key = view.getUint32(stateAt, true) ^ step;
  for (let at = 16; at < blocks * 16 - 12; at += 4) {
    if (at === stateAt || at === stateAt + 4) continue;
    view.setUint32(at, view.getUint32(at, true) ^ key, true);
    key = (key + step) >>> 0;
  }
  return output;
}

function validateEncodedBody(bytes) {
  const body = new Binary(bytes, 'Encoded CatScene body'),
    blocks = boundedCount(body.u32(4), 1000000, 'Scene blocks'),
    offsets = 16 + body.u32(8),
    strings = 16 + body.u32(12);
  if (
    body.u32(0) !== bytes.length - 16 ||
    offsets < 16 + blocks * 8 ||
    strings < offsets ||
    (strings - offsets) % 4
  )
    throw new Error('Invalid encoded scene tables');
  body.range(0, strings);
  const lines = (strings - offsets) / 4;
  for (let i = 0; i < blocks; i++) {
    const count = body.u32(16 + i * 8),
      start = body.u32(20 + i * 8);
    if (start > lines || count > lines - start) throw new Error('Invalid encoded scene block');
  }
  for (let i = 0; i < lines; i++) {
    const at = strings + body.u32(offsets + i * 4);
    body.range(at, 3);
    if (body.u8(at) !== 1 || bytes.indexOf(0, at + 2) < 0)
      throw new Error('Invalid encoded scene line');
  }
}

export async function readSceneBody(bytes) {
  const file = new Binary(bytes, 'CatScene'),
    packed = file.u32(8),
    size = file.u32(12);
  if (!packed) return file.range(16, size);
  const payload = file.range(16, packed);
  try {
    return await inflate(payload, size);
  } catch (error) {
    // Keep the normal decoder's error, including size-limit failures. A
    // fallback may neither reinterpret a partial member nor relax its limit.
    if (bytes.length !== 16 + packed || size > 256 * 1024 * 1024) throw error;
    const decoded = unmask(bytes);
    if (!decoded) throw error;
    try {
      const body = await inflate(decoded.subarray(16), size);
      validateEncodedBody(body);
      return body;
    } catch {
      throw error;
    }
  }
}
