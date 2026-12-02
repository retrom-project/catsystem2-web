// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Format logic adapted from CatSystemKit (OWCramer), commit 02873f0becbdab5fd992cd9f3dcd50edd3937d78.
export class Binary {
  /**
   * @param {Uint8Array | ArrayBuffer | ArrayLike<number>} bytes
   * @param {string} [label]
   */
  constructor(bytes, label = 'binary') {
    this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.label = label;
  }
  /**
   * @param {number} at
   * @param {number} count
   */
  #requireRange(at, count) {
    if (
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(count) ||
      at < 0 ||
      count < 0 ||
      at + count > this.bytes.length
    )
      throw new Error(`${this.label}: range ${at}+${count} exceeds ${this.bytes.length}`);
  }
  /**
   * @param {number} at
   * @param {number} count
   */
  requireRange(at, count) {
    this.#requireRange(at, count);
  }
  /**
   * @param {number} at
   * @param {number} count
   * @returns {Uint8Array}
   */
  range(at, count) {
    this.#requireRange(at, count);
    return this.bytes.subarray(at, at + count);
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  u8(at) {
    this.#requireRange(at, 1);
    return this.bytes[at];
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  u16(at) {
    this.#requireRange(at, 2);
    return this.view.getUint16(at, true);
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  u32(at) {
    this.#requireRange(at, 4);
    return this.view.getUint32(at, true);
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  i32(at) {
    return this.u32(at) | 0;
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  f32(at) {
    this.#requireRange(at, 4);
    return this.view.getFloat32(at, true);
  }
  /**
   * @param {number} at
   * @returns {number}
   */
  f64(at) {
    this.#requireRange(at, 8);
    return this.view.getFloat64(at, true);
  }
  /**
   * @param {number} at
   * @param {number} [max]
   * @param {string} [encoding]
   * @returns {string}
   */
  str(at, max = this.bytes.length - at, encoding = 'shift_jis') {
    const b = this.range(at, max),
      end = b.indexOf(0);
    return new TextDecoder(encoding).decode(end < 0 ? b : b.subarray(0, end));
  }
  /**
   * @param {string} text
   * @param {number} [at]
   * @returns {boolean}
   */
  magic(text, at = 0) {
    return [...text].every((c, i) => this.bytes[at + i] === c.charCodeAt(0));
  }
}

const INFLATE_INPUT_CHUNK = 64 * 1024;

/**
 * @param {Uint8Array} bytes
 * @returns {ReadableStream<Uint8Array<ArrayBuffer>>}
 */
function snapshotChunks(bytes) {
  const snapshot = new Uint8Array(bytes);
  let at = 0;
  return new ReadableStream(
    {
      pull(controller) {
        const end = Math.min(at + INFLATE_INPUT_CHUNK, snapshot.length);
        controller.enqueue(snapshot.subarray(at, end));
        at = end;
        if (at === snapshot.length) controller.close();
      },
    },
    { highWaterMark: 0 },
  );
}

/**
 * @param {Uint8Array[]} chunks
 * @param {number} length
 * @returns {Uint8Array<ArrayBuffer>}
 */
function joinInflateChunks(chunks, length) {
  const result = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    result.set(chunk, at);
    at += chunk.length;
  }
  return result;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} [expected]
 * @param {number} [limit]
 * @param {AbortSignal} [signal]
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function inflate(bytes, expected, limit = 256 * 1024 * 1024, signal) {
  signal?.throwIfAborted();
  if (
    expected !== undefined &&
    (!Number.isSafeInteger(expected) || expected < 0 || expected > limit)
  )
    throw new Error(`Invalid inflated size ${expected}`);
  const snapshotInput =
    expected !== undefined &&
    bytes instanceof Uint8Array &&
    bytes.buffer instanceof ArrayBuffer &&
    !bytes.buffer.resizable;
  const streamLargeInput = snapshotInput && bytes.byteLength > INFLATE_INPUT_CHUNK;
  // Feed the snapshot directly so small frames avoid waiting on Blob stream I/O.
  const stream = snapshotInput
    ? snapshotChunks(bytes)
    : new Blob([/** @type {BlobPart} */ (bytes)]).stream();
  const reader = stream.pipeThrough(new DecompressionStream('deflate')).getReader();
  let length = 0;
  /** @type {Uint8Array[]} */
  const chunks = [];
  /** @type {Uint8Array<ArrayBuffer> | null} */
  let output = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      const end = length + value.length;
      if (end > (expected ?? limit)) throw new Error('Inflated data exceeds declared size');
      if (output) output.set(value, length);
      else {
        chunks.push(value);
        // Wait for output before reserving the declared size.
        if (expected !== undefined && streamLargeInput && end >= expected / 2) {
          output = joinInflateChunks(chunks, expected);
          chunks.length = 0;
        }
      }
      length = end;
    }
  } finally {
    await reader.cancel();
  }
  signal?.throwIfAborted();
  if (expected !== undefined && length !== expected)
    throw new Error(`Inflated size ${length}, expected ${expected}`);
  return output ?? joinInflateChunks(chunks, length);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

/**
 * @param {number} value
 * @param {number} limit
 * @param {string} label
 * @returns {number}
 */
export function boundedCount(value, limit, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > limit)
    throw new Error(`${label}: invalid count ${value}`);
  return value;
}
