// SPDX-License-Identifier: MPL-2.0
import { Binary, boundedCount, inflate } from '../binary.mjs';

// Some distributed CST members additionally mask the compressed bytes with a
// self-keyed DWORD stream. The two state words and a tail derived from the
// complete 16-byte block count remain clear. Recognize this representation by
// a complete, bounded zlib stream and a valid CST body, never by a file name.
function unmask(bytes, restoredStep) {
  const blocks = Math.floor(bytes.length / 16),
    stateAt = blocks * 4 - 4;
  if (stateAt < 8 || stateAt + 8 > bytes.length) return null;
  const output = new Uint8Array(bytes),
    view = new DataView(output.buffer, output.byteOffset, output.byteLength),
    step = restoredStep ?? view.getUint32(stateAt + 4, true);
  let key = view.getUint32(stateAt, true) ^ step;
  for (let at = 16; at < blocks * 16 - 12; at += 4) {
    if (at === stateAt) {
      at += 4;
      continue;
    }
    view.setUint32(at, view.getUint32(at, true) ^ key, true);
    key = (key + step) >>> 0;
  }
  return output;
}

function shortMaskSteps(size) {
  // In a 64..79 byte member, the state pair starts in the outer header and
  // masking overwrites its second word, the first compressed DWORD. A fixed
  // Huffman block's first 16 bits follow from the known first body DWORD
  // (size - 16). Try only its two BFINAL values and four standard zlib flags.
  let bits = 2,
    count = 3,
    value = size - 16;
  while (count < 16) {
    const byte = value & 255,
      length = byte < 144 ? 8 : 9;
    let code = byte < 144 ? byte + 0x30 : byte - 144 + 0x190,
      reversed = 0;
    for (let bit = 0; bit < length; bit++, code >>>= 1) reversed = (reversed << 1) | (code & 1);
    bits |= reversed << count;
    count += length;
    value >>>= 8;
  }
  return [0, 1].flatMap((final) =>
    [0x01, 0x5e, 0x9c, 0xda].map(
      (flags) => (0x78 | (flags << 8) | (((bits | final) & 0xffff) << 16)) >>> 0,
    ),
  );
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
    // Some distributed members omit the last zero byte of Adler-32. The
    // original reader uses the completed output even when zlib awaits that
    // byte. Restore only this one value, then require the complete checksum,
    // declared output length and CST structure; never accept partial output.
    // Reject non-zlib/masked headers before copying or retrying the payload.
    if (
      payload.length >= 5 &&
      (payload[0] & 15) === 8 &&
      payload[0] >>> 4 <= 7 &&
      ((payload[0] << 8) | payload[1]) % 31 === 0 &&
      !(payload[1] & 0x20)
    ) {
      const terminated = new Uint8Array(payload.length + 1);
      terminated.set(payload);
      try {
        const body = await inflate(terminated, size);
        validateEncodedBody(body);
        return body;
      } catch {
        // Other corruption must still satisfy the independent masked format.
      }
    }
    const steps =
      Math.floor(bytes.length / 16) === 4 && size >= 16 && file.u32(16) === size
        ? shortMaskSteps(size)
        : [undefined];
    let result = null;
    for (const step of steps) {
      const decoded = unmask(bytes, step);
      if (!decoded) continue;
      let body;
      try {
        body = await inflate(decoded.subarray(16), size);
        validateEncodedBody(body);
      } catch {
        continue;
      }
      if (result) throw error;
      result = body;
    }
    if (result) return result;
    throw error;
  }
}
