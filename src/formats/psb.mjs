// SPDX-License-Identifier: MPL-2.0
// Adapted from CatSystemKit PSB (OWCramer).
import { Binary, inflate, boundedCount } from '../binary.mjs';
export async function readPSB(bytes, options) {
  const b = new Binary(bytes, 'PSZ');
  if (b.magic('PSZ\0')) bytes = await inflate(b.range(16, b.u32(4)), b.u32(8));
  return new PSB(bytes, options);
}
const utf8 = new TextDecoder();

function createPSBXorStream(key) {
  let x = 123456789,
    y = 362436069,
    z = 521288629,
    w = key >>> 0,
    current = 0;
  return (output, start, end) => {
    for (let i = start; i < end; i++) {
      if (current === 0) {
        const t = (x ^ (x << 11)) >>> 0;
        x = y;
        y = z;
        z = w;
        w = (w ^ (w >>> 19) ^ t ^ (t >>> 8)) >>> 0;
        current = w;
      }
      output[i] ^= current & 0xff;
      current >>>= 8;
    }
  };
}

function psbHeaderAdler32(bytes, version) {
  let s1 = 1,
    s2 = 0;
  const update = (start, end) => {
    for (let i = start; i < end; i++) {
      s1 = (s1 + bytes[i]) % 65521;
      s2 = (s2 + s1) % 65521;
    }
  };
  update(8, 40);
  if (version >= 4) update(44, 56);
  return ((s2 << 16) | s1) >>> 0;
}

export function decryptPSBBody(bytes, key) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 40 || key == null) return bytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, false) !== 0x50534200) return bytes;
  const version = view.getUint16(4, true),
    flags = view.getUint16(6, true);
  if (version === 2) {
    if (flags !== 0) return bytes;
    const start = view.getUint32(12, true),
      end = view.getUint32(24, true);
    if (start < 40 || end <= start || end > bytes.length) return bytes;
    const tag = bytes[start];
    if (tag >= 13 && tag <= 20) return bytes;
    const output = bytes.slice();
    createPSBXorStream(key)(output, start, end);
    return output;
  }
  if (version !== 3 && version !== 4) return bytes;
  const headerSize = version >= 4 ? 56 : 44;
  if (bytes.length < headerSize || (flags & 3) === 0) return bytes;
  const output = bytes.slice(),
    outView = new DataView(output.buffer, output.byteOffset, output.byteLength),
    xorRange = createPSBXorStream(key);
  if (flags & 1) {
    xorRange(output, 8, 44);
    if (version >= 4) xorRange(output, 44, 56);
    if (psbHeaderAdler32(output, version) !== outView.getUint32(40, true)) return bytes;
  }
  if (flags & 2) {
    const start = outView.getUint32(8, true),
      end = outView.getUint32(version >= 4 ? 44 : 24, true);
    if (start < headerSize || end < start || end > output.length) return bytes;
    xorRange(output, start, end);
  }
  outView.setUint16(6, flags & ~3, true);
  return output;
}

export class PSB {
  #rootStrings = null;

  constructor(bytes, { allowUnverifiedVersion = false, psbKey = null } = {}) {
    if (psbKey != null) bytes = decryptPSBBody(bytes, psbKey);
    this.b = new Binary(bytes, 'PSB');
    if (!this.b.magic('PSB\0')) throw new Error('Expected PSB');
    this.version = this.b.u16(4);
    if (![2, 3, 4].includes(this.version) && !allowUnverifiedVersion)
      throw new Error(`Unsupported PSB ${this.version}`);
    if (this.b.u16(6)) throw new Error('Encrypted PSB: use a prepared/decrypted game directory');
    const b = this.b;
    this.names = [];
    const pointer = { at: b.u32(12) },
      charset = this.integers(pointer),
      data = this.integers(pointer),
      tree = this.integers(pointer);
    for (const index of tree) {
      if (index >= data.length) throw new Error('Invalid PSB name index');
      const out = [];
      let chr = data[index];
      while (chr) {
        if (chr >= data.length || data[chr] >= charset.length || out.length > 1024)
          throw new Error('Invalid PSB name trie');
        const code = data[chr];
        out.push((chr - charset[code]) & 255);
        chr = code;
      }
      this.names.push(utf8.decode(new Uint8Array(out.reverse())));
    }
    this.strings = this.integers({ at: b.u32(16) });
    this.stringData = b.u32(20);
    this.chunkOffsets = this.integers({ at: b.u32(24) });
    this.chunkLengths = this.integers({ at: b.u32(28) });
    this.chunkData = b.u32(32);
    if (this.chunkOffsets.length !== this.chunkLengths.length)
      throw new Error('PSB chunk table mismatch');
    for (let i = 0; i < this.chunkOffsets.length; i++)
      b.requireRange(this.chunkData + this.chunkOffsets[i], this.chunkLengths[i]);
    this.nodes = 0;
    // Repeated string references in the graph share the decode during this
    // synchronous parse. Later calls to value() still read the backing bytes.
    if (b.bytes.buffer instanceof ArrayBuffer) this.#rootStrings = new Map();
    try {
      this.root = this.value(b.u32(36));
    } finally {
      this.#rootStrings = null;
    }
  }
  uint(at, count) {
    if (count < 1 || count > 8) throw new Error('PSB invalid integer width');
    this.b.requireRange(at, count);
    const bytes = this.b.bytes;
    if (count === 1) return bytes[at];
    if (count === 2) return bytes[at + 1] * 256 + bytes[at];
    let value = 0;
    for (let i = count - 1; i >= 0; i--) value = value * 256 + bytes[at + i];
    if (!Number.isSafeInteger(value)) throw new Error('PSB integer exceeds JavaScript exact range');
    return value;
  }
  integers(pointer) {
    const countWidth = this.b.u8(pointer.at++) - 12,
      count = boundedCount(this.uint(pointer.at, countWidth), 16000000, 'PSB array');
    pointer.at += countWidth;
    const width = this.b.u8(pointer.at++) - 12;
    this.b.requireRange(pointer.at, count * width);
    const values = new Array(count);
    for (let i = 0; i < count; i++) values[i] = this.uint(pointer.at + i * width, width);
    pointer.at += count * width;
    return values;
  }
  value(at, depth = 0) {
    if (depth > 128 || ++this.nodes > 4000000) throw new Error('PSB tree limit exceeded');
    const b = this.b,
      type = b.u8(at);
    if (type === 1) return null;
    if (type === 2 || type === 3) return type === 3;
    if (type === 4 || type === 29) return 0;
    if (type >= 5 && type <= 12) {
      const width = type - 4;
      if (width === 8) {
        b.requireRange(at + 1, 8);
        const v = b.view.getBigInt64(at + 1, true);
        if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER))
          throw new Error('PSB int64 exceeds exact range');
        return Number(v);
      }
      const v = this.uint(at + 1, width);
      return v >= 2 ** (width * 8 - 1) ? v - 2 ** (width * 8) : v;
    }
    if (type >= 13 && type <= 20) return this.integers({ at });
    if (type >= 21 && type <= 24) {
      const index = this.uint(at + 1, type - 20);
      if (index >= this.strings.length) throw new Error('PSB invalid string reference');
      const cached = this.#rootStrings?.get(index);
      if (cached !== undefined) return cached;
      const value = b.str(this.stringData + this.strings[index], undefined, 'utf-8');
      if (this.#rootStrings?.size < 8192) this.#rootStrings.set(index, value);
      return value;
    }
    if (type >= 25 && type <= 28) return { resource: this.uint(at + 1, type - 24) };
    if (type === 30) return b.f32(at + 1);
    if (type === 31) return b.f64(at + 1);
    if (type === 32 || type === 33) {
      const pointer = { at: at + 1 },
        keys = type === 33 ? this.integers(pointer) : null,
        offsets = this.integers(pointer);
      if (!keys) return offsets.map((o) => this.value(pointer.at + o, depth + 1));
      if (keys.length !== offsets.length) throw new Error('PSB dictionary table mismatch');
      const dict = Object.create(null);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] >= this.names.length) throw new Error('PSB invalid key');
        dict[this.names[keys[i]]] = this.value(pointer.at + offsets[i], depth + 1);
      }
      return dict;
    }
    if (type >= 34 && type <= 37) return { extraResource: this.uint(at + 1, type - 33) };
    throw new Error(`PSB value type ${type} at ${at}`);
  }
  resource(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.chunkOffsets.length)
      throw new Error('Invalid PSB resource');
    return this.b.range(this.chunkData + this.chunkOffsets[index], this.chunkLengths[index]);
  }
}
