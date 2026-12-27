// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { Binary, decodeText, boundedCount } from './binary.mjs';
import { sourceIdentity } from './identity.mjs';
import { parseNativeXML, findNativeXML } from './native/xml.mjs';
import { extractIniKeyBytes, isStartupIniBytes, parseStartupIni } from './native/startup-ini.mjs';
import {
  decodeNarrowBytes,
  detectShortNarrowEncoding,
  readTextCharacterMap,
} from './native/data-text.mjs';
import { parseNativeInteger } from './native/standard.mjs';
import { NativeResources } from './native/resources.mjs';
import { NativeResourceSearch, nativeUpdatePriority } from './native/resource-search.mjs';
import { StartupBlowfish } from './native/startup-blowfish.mjs';
import { readNativeStartupVCode2 } from './native/startup-resources.mjs';
import { NativeMT19937 } from './ppi/random.mjs';
import {
  reservedResourcePath,
  resourceOverlayRoots,
  resourceEnginePath,
  resourceOverlayFont,
  resourceOverlayCodepage,
  selectedResourceLayers,
  resourceOverlayLooseHit,
} from './resource-overlays.mjs';
/** @typedef {import('../types/files.d.ts').RangeReadCallback} RangeReadCallback */
/** @typedef {import('../types/files.d.ts').ReadableFile} ReadableFile */
/** @typedef {import('../types/files.d.ts').FileHit} FileHit */
/** @typedef {import('../types/files.d.ts').CapturedArchiveRange} CapturedArchiveRange */
/** @typedef {import('../types/files.d.ts').KIFArchiveEntry} KIFArchiveEntry */
/** @typedef {import('../types/files.d.ts').KIFOpenOptions} KIFOpenOptions */
/** @typedef {import('../types/files.d.ts').MovieStream} MovieStream */
/** @typedef {import('../types/files.d.ts').MovieCanPlayType} MovieCanPlayType */
/** @typedef {import('../types/files.d.ts').ConvertedMovieCallback} ConvertedMovieCallback */
/** @typedef {import('../types/files.d.ts').MovieSource} MovieSource */
/** @typedef {import('../types/files.d.ts').HTTPMediaRecord} HTTPMediaRecord */
/** @typedef {import('../types/files.d.ts').HTTPManifest} HTTPManifest */
/** @typedef {import('../types/files.d.ts').GameFilesOptions} GameFilesOptions */
/** @typedef {import('../types/files.d.ts').MountedArchiveTable} MountedArchiveTable */
/** @typedef {import('../types/files.d.ts').NativeListRow} NativeListRow */
/** @typedef {import('../types/files.d.ts').NativeSearchSources} NativeSearchSources */
/** @typedef {import('../types/files.d.ts').NativeSearchCandidate} NativeSearchCandidate */
/** @typedef {import('../types/engine.d.ts').NarrowEncoding} NarrowEncoding */

const KIF_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const KIF_KEY_ENTRY = '__key__.dat';
const sjisDecoder = new TextDecoder('shift_jis');

/**
 * @param {Uint8Array} bytes
 * @param {string} tagName
 * @returns {Uint8Array | null}
 */
function extractXMLTagBytes(bytes, tagName) {
  let latin = '';
  for (let at = 0; at < bytes.length; at += 16384)
    latin += String.fromCharCode(...bytes.subarray(at, at + 16384));
  const lower = latin.toLowerCase(),
    needle = `<${tagName}`;
  for (let at = 0; at < lower.length; ) {
    const comment = lower.indexOf('<!--', at),
      open = lower.indexOf(needle, at);
    if (open < 0) return null;
    if (comment >= 0 && comment < open) {
      const commentEnd = lower.indexOf('-->', comment + 4);
      if (commentEnd < 0) return null;
      at = commentEnd + 3;
      continue;
    }
    const boundary = lower[open + needle.length];
    if (
      boundary !== '>' &&
      boundary !== ' ' &&
      boundary !== '\t' &&
      boundary !== '\r' &&
      boundary !== '\n'
    ) {
      at = open + needle.length;
      continue;
    }
    const gt = lower.indexOf('>', open + needle.length);
    if (gt < 0) return null;
    const close = lower.indexOf(`</${tagName}>`, gt + 1);
    if (close < 0) return null;
    return bytes.subarray(gt + 1, close);
  }
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
function declaredXMLEncoding(bytes) {
  let head = '';
  const limit = Math.min(bytes.length, 256);
  for (let i = 0; i < limit; i++) head += String.fromCharCode(bytes[i]);
  return head.match(/<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? null;
}

/**
 * @param {Uint8Array} startup
 * @param {NarrowEncoding | null} [narrowEncoding]
 * @param {Uint16Array} [textCharacterMap]
 * @returns {string}
 */
function decodeStartupTitle(startup, narrowEncoding = null, textCharacterMap) {
  const titleBytes =
    extractXMLTagBytes(startup, 'title') ??
    (isStartupIniBytes(startup) ? extractIniKeyBytes(startup, 'APP', 'title') : null);
  if (!titleBytes || !titleBytes.length) return '';
  const xmlEncoding = declaredXMLEncoding(startup);
  if (xmlEncoding === 'utf-8' || xmlEncoding === 'utf8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(titleBytes).replace(/^\uFEFF/, '');
    } catch {
      // Fall back to narrow detection below if a fan patch wrote non-UTF-8 bytes.
    }
  } else if (!xmlEncoding && !isStartupIniBytes(startup)) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(titleBytes).replace(/^\uFEFF/, '');
    } catch {
      // Fall back to narrow encoding detection below.
    }
  }
  const encoding =
    narrowEncoding && narrowEncoding !== 'cp932'
      ? narrowEncoding
      : detectShortNarrowEncoding(titleBytes);
  return decodeNarrowBytes(titleBytes, encoding, textCharacterMap);
}

/**
 * @param {Uint8Array} bytes
 * @returns {number}
 */
function kifHash(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit++)
      crc = ((crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0)) >>> 0;
    crc = ~crc >>> 0;
  }
  return crc >>> 0;
}

const KIF_ALPHABET_CODES = Uint8Array.from(KIF_ALPHABET, (ch) => ch.charCodeAt(0));
const kifFilenameScratch = new Uint8Array(64);
let KIF_LCG794_A = 1,
  KIF_LCG794_C = 0;
for (let i = 0; i < 794; i++) {
  KIF_LCG794_A = Math.imul(KIF_LCG794_A, 69069) >>> 0;
  KIF_LCG794_C = (Math.imul(KIF_LCG794_C, 69069) + 1) >>> 0;
}
/**
 * @param {number} seed
 * @returns {number}
 */
function kifFirstUint32(seed) {
  const n0 = seed >>> 0,
    n1 = (Math.imul(69069, n0) + 1) >>> 0,
    mt0 = ((n0 & 0xffff0000) | (n1 >>> 16)) >>> 0,
    n2 = (Math.imul(69069, n1) + 1) >>> 0,
    n3 = (Math.imul(69069, n2) + 1) >>> 0,
    mt1 = ((n2 & 0xffff0000) | (n3 >>> 16)) >>> 0,
    n794 = (Math.imul(KIF_LCG794_A, n0) + KIF_LCG794_C) >>> 0,
    n795 = (Math.imul(69069, n794) + 1) >>> 0,
    mt397 = ((n794 & 0xffff0000) | (n795 >>> 16)) >>> 0,
    y = ((mt0 & 0x80000000) | (mt1 & 0x7fffffff)) >>> 0;
  let r = (mt397 ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)) >>> 0;
  r ^= r >>> 11;
  r ^= (r << 7) & 0x9d2c5680;
  r ^= (r << 15) & 0xefc60000;
  return (r ^ (r >>> 18)) >>> 0;
}

/**
 * @param {Uint8Array} raw
 * @param {number} v2Hash
 * @param {number} index
 * @returns {string}
 */
function decryptKifFilename(raw, v2Hash, index) {
  const k = kifFirstUint32((v2Hash + index) >>> 0),
    baseShift = ((k >>> 24) + ((k >>> 16) & 0xff) + ((k >>> 8) & 0xff) + (k & 0xff)) & 0xff,
    out = raw.length <= kifFilenameScratch.length ? kifFilenameScratch : new Uint8Array(raw.length);
  let len = 0;
  for (let j = 0; j < raw.length && raw[j] !== 0; j++) {
    const c = raw[j],
      p = c >= 0x61 && c <= 0x7a ? c - 0x61 : c >= 0x41 && c <= 0x5a ? c - 0x41 + 26 : -1;
    out[len++] =
      p >= 0 ? KIF_ALPHABET_CODES[(((51 - ((baseShift + j) % 52) - p) % 52) + 52) % 52] : c;
  }
  return sjisDecoder.decode(out.subarray(0, len));
}

/**
 * @param {string | Uint8Array | null | undefined} vcode2
 * @returns {Uint8Array | null}
 */
function kifVCode2Bytes(vcode2) {
  if (typeof vcode2 === 'string') return new TextEncoder().encode(vcode2);
  if (vcode2 instanceof Uint8Array) return vcode2;
  return null;
}

/**
 * @param {Binary} table
 * @param {number} offset
 * @param {number} [nameBytes]
 * @returns {boolean}
 */
function isKifKeyEntry(table, offset, nameBytes = 64) {
  const bytes = table.range(offset, nameBytes),
    end = bytes.indexOf(0),
    len = end < 0 ? bytes.length : end;
  if (len !== KIF_KEY_ENTRY.length) return false;
  for (let i = 0; i < len; i++) if (bytes[i] !== KIF_KEY_ENTRY.charCodeAt(i)) return false;
  return true;
}

/** @type {WeakMap<ReadableFile, { archive: KIFArchive; offset: number; size: number }>} */
const encryptedKifLocations = new WeakMap();

class EncryptedKIFFile {
  /** @type {KIFArchive} */
  #archive;
  /** @type {number} */
  #offset;

  /**
   * @param {KIFArchive} archive
   * @param {number} offset
   * @param {number} size
   * @param {number | undefined} modifiedMs
   */
  constructor(archive, offset, size, modifiedMs) {
    this.#archive = archive;
    this.#offset = offset;
    this.size = size;
    this.modifiedMs = modifiedMs;
    encryptedKifLocations.set(this, { archive, offset, size });
    Object.freeze(this);
  }
  /**
   * @param {number} at
   * @param {number} count
   * @param {AbortSignal} [signal]
   * @returns {Promise<Uint8Array>}
   */
  async read(at, count, signal) {
    if (
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(count) ||
      at < 0 ||
      count < 0 ||
      count > this.size - at
    )
      throw new Error('File read out of bounds');
    signal?.throwIfAborted();
    if (!count) return new Uint8Array();
    return this.#archive.readDecryptedRange(this.#offset, this.size, at, count, signal);
  }
}

export class HTTPFile {
  /**
   * @param {string} url
   * @param {number} size
   * @param {number} [modifiedMs]
   */
  constructor(url, size, modifiedMs) {
    this.url = url;
    this.size = size;
    this.modifiedMs = modifiedMs;
  }
  /**
   * @param {number} at
   * @param {number} count
   * @param {AbortSignal} [signal]
   * @returns {Promise<Uint8Array>}
   */
  async read(at, count, signal) {
    if (at < 0 || count < 0 || at + count > this.size) throw new Error('File read out of bounds');
    if (!count) return new Uint8Array();
    const headers = { Range: `bytes=${at}-${at + count - 1}` };
    const response = await fetch(this.url, signal ? { headers, signal } : { headers });
    if (
      response.status !== 206 ||
      response.headers.get('content-range') !== `bytes ${at}-${at + count - 1}/${this.size}`
    )
      throw new Error(`${this.url}: server must support exact HTTP byte ranges`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== count) throw new Error(`${this.url}: truncated range`);
    return bytes;
  }
}

export class BlobFile {
  /** @param {File | (Blob & { lastModified?: number })} blob */
  constructor(blob) {
    this.blob = blob;
    this.size = blob.size;
    this.modifiedMs = blob.lastModified;
  }
  /**
   * @param {number} at
   * @param {number} count
   * @returns {Promise<Uint8Array>}
   */
  async read(at, count) {
    if (at < 0 || count < 0 || at + count > this.size) throw new Error('File read out of bounds');
    return new Uint8Array(await this.blob.slice(at, at + count).arrayBuffer());
  }
}

// A host transfers ownership of each read result and keeps the mounted file
// immutable for the lifetime of this backing.
export class RangeFile {
  /** @type {RangeReadCallback} */
  #readAt;

  /**
   * @param {number} size
   * @param {RangeReadCallback} readAt
   * @param {number} [modifiedMs]
   */
  constructor(size, readAt, modifiedMs) {
    if (!Number.isSafeInteger(size) || size < 0 || typeof readAt !== 'function')
      throw new TypeError('Host range backing requires an exact file size and readAt callback');
    this.size = size;
    this.modifiedMs = modifiedMs;
    this.#readAt = readAt;
    Object.freeze(this);
  }
  /**
   * @param {number} at
   * @param {number} count
   * @param {AbortSignal} [signal]
   * @returns {Promise<Uint8Array>}
   */
  async read(at, count, signal) {
    if (
      !Number.isSafeInteger(at) ||
      !Number.isSafeInteger(count) ||
      at < 0 ||
      count < 0 ||
      count > this.size - at
    )
      throw new Error('File read out of bounds');
    signal?.throwIfAborted();
    if (!count) return new Uint8Array();
    const bytes = await this.#readAt(at, count, signal);
    signal?.throwIfAborted();
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== count)
      throw new Error('Host readAt did not return the exact byte range');
    return bytes;
  }
}

/**
 * @param {ReadableFile} file
 * @returns {Blob | ReadableFile | string | undefined}
 */
const mountedBacking = (file) => {
  if (file instanceof BlobFile) return file.blob;
  return file instanceof RangeFile || file instanceof EncryptedKIFFile ? file : file.url;
};

/**
 * @param {ReadableFile} file
 * @returns {boolean}
 */
export function hasMountedRangeBacking(file) {
  return (
    (file instanceof HTTPFile && file.read === HTTPFile.prototype.read) ||
    (file instanceof BlobFile && file.read === BlobFile.prototype.read) ||
    (file instanceof RangeFile && file.read === RangeFile.prototype.read) ||
    (file instanceof EncryptedKIFFile && file.read === EncryptedKIFFile.prototype.read)
  );
}

/**
 * @param {FileHit} hit
 * @param {object | null | undefined} epoch
 * @returns {CapturedArchiveRange | null}
 */
export function captureArchiveRange(hit, epoch) {
  const { file, offset, size } = hit;
  if (!epoch || !hasMountedRangeBacking(file)) return null;
  return {
    epoch,
    file,
    offset,
    size,
    backing: mountedBacking(file),
    sourceSize: file.size,
    modifiedMs: file.modifiedMs,
    read: file.read,
  };
}

/**
 * @param {CapturedArchiveRange} range
 * @param {FileHit} hit
 * @param {object | null | undefined} epoch
 * @returns {boolean}
 */
export function matchesArchiveRange(range, hit, epoch) {
  const { file, offset, size } = hit;
  return (
    range.epoch === epoch &&
    range.file === file &&
    range.offset === offset &&
    range.size === size &&
    range.backing === mountedBacking(file) &&
    range.sourceSize === file.size &&
    range.modifiedMs === file.modifiedMs &&
    range.read === file.read
  );
}

export class KIFArchive {
  /**
   * @param {ReadableFile} file
   * @param {string} name
   */
  constructor(file, name) {
    this.file = file;
    this.name = name;
    /** @type {KIFArchiveEntry[]} */
    this.entries = [];
    this.encrypted = false;
    /** @type {StartupBlowfish | undefined} */
    this.cipher = undefined;
  }

  /**
   * @param {ReadableFile} file
   * @param {string} name
   * @param {KIFOpenOptions} [options]
   * @returns {Promise<KIFArchive>}
   */
  static async open(file, name, { vcode2, resolveVCode2 } = {}) {
    const header = new Binary(await file.read(0, 8), name);
    if (!header.magic('KIF\0')) throw new Error(`${name}: expected KIF archive`);
    const count = boundedCount(header.u32(4), 100000, 'KIF entries');
    if (count === 0) return new KIFArchive(file, name);
    const fits72 = 8 + count * 72 <= file.size;
    const fits40 = 8 + count * 40 <= file.size;
    const tableBytes = await file.read(8, fits72 ? count * 72 : fits40 ? count * 40 : count * 72);
    const table = new Binary(tableBytes, name);
    /** @type {Uint8Array | null | undefined} */
    let resolvedCodeBytes = undefined;
    const getCodeBytes = async () => {
      if (resolvedCodeBytes === undefined)
        resolvedCodeBytes = kifVCode2Bytes(
          vcode2 ?? (resolveVCode2 ? await resolveVCode2() : null),
        );
      return resolvedCodeBytes;
    };
    /** @param {72 | 40} stride */
    const openWithStride = async (stride) => {
      const nameBytes = stride - 8;
      const minOffset = 8 + count * stride;
      if (minOffset > file.size || count * stride > tableBytes.length)
        throw new Error(`${name}: invalid entry 0`);
      const archive = new KIFArchive(file, name);
      let keyIndex = -1;
      for (let i = 0; i < count; i++) {
        if (!isKifKeyEntry(table, i * stride, nameBytes)) continue;
        if (keyIndex >= 0) throw new Error(`${name}: duplicate ${KIF_KEY_ENTRY} entry`);
        keyIndex = i;
      }
      if (keyIndex >= 0) {
        const codeBytes = await getCodeBytes();
        if (!codeBytes?.length)
          throw new Error(
            `${name}: encrypted KIF; requires V_CODE2 key or a prepared/decrypted game directory`,
          );
        const v2Hash = kifHash(codeBytes),
          seed = table.u32(keyIndex * stride + nameBytes + 4),
          fileKey = new NativeMT19937(seed).nextUint32(),
          keyBytes = new Uint8Array(4);
        new DataView(keyBytes.buffer).setUint32(0, fileKey, true);
        archive.cipher = new StartupBlowfish(keyBytes);
        archive.encrypted = true;
        const pair = new Uint8Array(8),
          pairView = new DataView(pair.buffer);
        for (let i = 0; i < count; i++) {
          if (i === keyIndex) continue;
          const at = i * stride;
          pairView.setUint32(0, (table.u32(at + nameBytes) + i) >>> 0, true);
          pairView.setUint32(4, table.u32(at + nameBytes + 4), true);
          archive.cipher.decryptInto(pair, pair);
          const offset = pairView.getUint32(0, true),
            size = pairView.getUint32(4, true);
          if (offset < minOffset || size > file.size - offset)
            throw new Error(`${name}: invalid entry ${i}`);
          archive.entries.push({
            name: decryptKifFilename(table.range(at, nameBytes), v2Hash, i),
            offset,
            size,
            file: new EncryptedKIFFile(archive, offset, size, file.modifiedMs),
          });
        }
        return archive;
      }
      for (let i = 0; i < count; i++) {
        const at = i * stride,
          entry = {
            name: table.str(at, nameBytes),
            offset: table.u32(at + nameBytes),
            size: table.u32(at + nameBytes + 4),
          };
        if (entry.offset < minOffset || entry.size > file.size - entry.offset)
          throw new Error(`${name}: invalid entry ${i}`);
        archive.entries.push(entry);
      }
      return archive;
    };
    if (!fits72) return await openWithStride(40);
    /** @param {string} value */
    const validPlainEntryName = (value) => {
      if (!value.length) return false;
      for (let i = 0; i < value.length; i++) if (value.charCodeAt(i) < 32) return false;
      return true;
    };
    if (fits40 && !isKifKeyEntry(table, 0, 64)) {
      /** @type {KIFArchive | null} */
      let maybe40 = null;
      try {
        maybe40 = await openWithStride(40);
      } catch {
        maybe40 = null;
      }
      if (
        maybe40 &&
        !maybe40.encrypted &&
        maybe40.entries.length === count &&
        maybe40.entries[0].offset === 8 + count * 40 &&
        maybe40.entries.every((e) => validPlainEntryName(e.name))
      ) {
        /** @type {KIFArchive | null} */
        let maybe72 = null;
        try {
          maybe72 = await openWithStride(72);
        } catch {
          maybe72 = null;
        }
        const entry0Name = table.range(0, 64),
          nul = entry0Name.indexOf(0),
          cleanStride72Padding = nul < 0 || entry0Name.subarray(nul).every((b) => b === 0);
        const end40 = maybe40.entries[count - 1].offset + maybe40.entries[count - 1].size,
          end72 = maybe72
            ? maybe72.entries[count - 1].offset + maybe72.entries[count - 1].size
            : -1;
        const looks72 =
          maybe72 &&
          !maybe72.encrypted &&
          maybe72.entries.length === count &&
          maybe72.entries[0].offset === 8 + count * 72 &&
          cleanStride72Padding &&
          (end40 !== file.size || end72 === file.size) &&
          maybe72.entries.every((e) => validPlainEntryName(e.name));
        if (!looks72) return maybe40;
      }
    }
    try {
      return await openWithStride(72);
    } catch (primaryError) {
      if (primaryError instanceof Error && primaryError.message.includes('requires V_CODE2'))
        throw primaryError;
      try {
        return await openWithStride(40);
      } catch {
        throw primaryError;
      }
    }
  }
  /**
   * @param {number} entryOffset
   * @param {number} entrySize
   * @param {number} at
   * @param {number} count
   * @param {AbortSignal} [signal]
   * @returns {Promise<Uint8Array>}
   */
  async readDecryptedRange(entryOffset, entrySize, at, count, signal) {
    const encryptedEnd = entrySize & ~7;
    if (at >= encryptedEnd) return this.file.read(entryOffset + at, count, signal);
    const encStart = at & ~7,
      encStop = Math.min((at + count + 7) & ~7, encryptedEnd),
      rawStart = encStart,
      rawEnd = Math.max(at + count, encStop),
      raw = await this.file.read(entryOffset + rawStart, rawEnd - rawStart, signal),
      encLen = encStop - rawStart;
    if (encLen > 0) {
      const view = raw.subarray(0, encLen);
      /** @type {StartupBlowfish} */ (this.cipher).decryptInto(view, view);
    }
    return rawStart === at && rawEnd === at + count
      ? raw
      : raw.slice(at - rawStart, at - rawStart + count);
  }
  /**
   * @param {KIFArchiveEntry} entry
   * @returns {Promise<Uint8Array>}
   */
  async read(entry) {
    return entry.file ? entry.file.read(0, entry.size) : this.file.read(entry.offset, entry.size);
  }
}

// Keep only requested list prefixes, with each bucket in its source membership order.
// New list aliases can themselves supply later rows, so the index stays appendable.
class ListPrefixIndex {
  /**
   * @param {Iterable<string>} names
   * @param {Set<string>} prefixes
   */
  constructor(names, prefixes) {
    /** @type {Map<string, string[]>} */
    this.buckets = new Map([...prefixes].map((prefix) => [prefix, []]));
    if (this.buckets.size) for (const name of names) this.add(name);
  }
  /** @param {string} name */
  add(name) {
    if (!this.buckets.size) return;
    this.buckets.get('')?.push(name);
    for (let at = name.indexOf('/'); at >= 0; at = name.indexOf('/', at + 1))
      this.buckets.get(name.slice(0, at + 1))?.push(name);
  }
  /** @param {string} prefix */
  matches(prefix) {
    return this.buckets.get(prefix) ?? [];
  }
}

// All inputs are read-only. Archive payloads are fetched on demand, never preloaded as one game-sized buffer.
export class GameFiles {
  /**
   * @param {ReadonlyMap<string, ReadableFile>} files
   * @param {GameFilesOptions} [options]
   */
  constructor(
    files,
    { identity, convertedMovie, overlayRoots, overlayFontPath, textCodepagePath, enginePath } = {},
  ) {
    this.overlayRoots = resourceOverlayRoots(overlayRoots);
    this.enginePath = resourceEnginePath(enginePath);
    this.overlayFont = resourceOverlayFont(overlayFontPath, this.overlayRoots);
    this.overlayFontName = this.overlayFont?.name;
    this.textCodepage = resourceOverlayCodepage(textCodepagePath, this.overlayRoots);
    /** @type {Uint16Array | undefined} */
    this.textCharacterMap = undefined;
    /** @type {GameFiles[]} */
    this.overlayGames = [];
    /** @type {Set<ReadableFile>} */
    this.activeOverlayFiles = new Set();
    /** @type {string | undefined} */
    this.identity = undefined;
    /** @type {Promise<string> | undefined} */
    this.identityPromise = undefined;
    /** @type {ConvertedMovieCallback | undefined} */
    this.convertedMovie = undefined;
    /** @type {Record<string, HTTPMediaRecord> | undefined} */
    this.media = undefined;
    /** @type {KIFArchive[]} */
    this.archives = [];
    /** @type {Map<string, FileHit | undefined> | undefined} */
    this.startupAliases = undefined;
    /** @type {NativeResources | undefined} */
    this.nativeResources = undefined;
    /** @type {Uint8Array | null} */
    this.startupBytes = null;
    /** @type {string[]} */
    this.installationMediaPaths = [];
    /** @type {NativeResourceSearch | undefined} */
    this.nativeSearch = undefined;
    if (identity !== undefined) {
      if (typeof identity !== 'string' || !/^[0-9a-f]{64}$/.test(identity))
        throw new TypeError('Invalid mounted game identity');
      this.identity = identity;
    }
    if (convertedMovie !== undefined) {
      if (typeof convertedMovie !== 'function')
        throw new TypeError('Invalid host movie conversion callback');
      this.convertedMovie = convertedMovie;
    }
    this.input = files;
    /** @type {Map<string, FileHit>} */
    this.index = new Map();
    /** @type {Map<string, FileHit>} */
    this.qualifiedIndex = new Map();
    /** @type {Set<string>} */
    this.looseQualifiedKeys = new Set();
    /** @type {Map<string, ReadableFile>} */
    this.looseIndex = new Map();
    /** @type {Map<string, FileHit>} */
    this.archiveIndex = new Map();
    /** @type {Map<string, FileHit>} */
    this.archiveQualifiedIndex = new Map();
    /** @type {Map<string, Uint8Array>} */
    this.exeBytesCache = new Map();
    this.width = 1280;
    this.height = 720;
    this.title = 'CatSystem2';
  }
  /**
   * @param {string} manifestURL
   * @returns {Promise<GameFiles>}
   */
  static async fromHTTP(manifestURL) {
    const response = await fetch(manifestURL);
    if (!response.ok) throw new Error(`Game manifest: HTTP ${response.status}`);
    /** @type {HTTPManifest} */
    const manifest = await response.json(),
      base = new URL(manifestURL, location.href);
    /** @type {Map<string, ReadableFile>} */
    const files = new Map(
      manifest.files.map((f) => [
        f.path,
        new HTTPFile(new URL(f.url, base).href, f.size, f.modifiedMs),
      ]),
    );
    const game = new GameFiles(files);
    if (/^[0-9a-f]{64}$/.test(manifest.identity || '')) game.identity = manifest.identity;
    game.media = Object.fromEntries(
      Object.entries(manifest.media || {}).map(([name, record]) => {
        if (
          record.sourceIdentity !== game.identity ||
          !/^[0-9a-f]{64}$/.test(record.sourceSha256) ||
          !/^[0-9a-f]{64}$/.test(record.outputSha256) ||
          !Number.isSafeInteger(record.sourceSize)
        )
          throw new Error('Movie sidecar provenance does not match the mounted game');
        return [resourcePath(name), { ...record, url: new URL(record.url, base).href }];
      }),
    );
    await game.open();
    return game;
  }
  /**
   * @param {FileList | Iterable<File> | ArrayLike<File>} files
   * @returns {Promise<GameFiles>}
   */
  static async fromFileList(files) {
    const list = Array.from(files),
      prefix = list[0]?.webkitRelativePath.split('/')[0] + '/';
    const game = new GameFiles(
      new Map(
        list.map((f) => [
          (f.webkitRelativePath || f.name).replace(new RegExp(`^${escapeRegExp(prefix)}`), ''),
          new BlobFile(f),
        ]),
      ),
    );
    await game.open();
    return game;
  }
  async open() {
    await this.#open(false);
  }
  /**
   * @param {boolean} resourceLayer
   * @param {(() => Promise<Uint8Array | null>) | undefined} [parentVCode2]
   * @param {Uint8Array | null} [inheritedStartup]
   */
  async #open(resourceLayer, parentVCode2, inheritedStartup = null) {
    /** @param {string} path */
    const isPatchPath = (path) => /(^|\/)patch\//i.test(path);
    /** @param {string} path */
    const pathDepth = (path) => resourcePath(path).split('/').length - 1;
    const rooted = resolveGameRootEntries([...this.input]),
      layers = selectedResourceLayers(rooted, this.overlayRoots);
    const entries = rooted
      .filter(([path]) => !reservedResourcePath(path))
      .sort(
        ([a], [b]) =>
          Number(isPatchPath(a)) - Number(isPatchPath(b)) ||
          pathDepth(a) - pathDepth(b) ||
          a.toLowerCase().localeCompare(b.toLowerCase()),
      );
    // FWP is installer input, even when its bytes happen to form a valid KIF.
    // Retain names only for diagnostics; never open or index its payload.
    this.installationMediaPaths = entries
      .filter(([path]) => isInstallationMediaPath(path))
      .map(([path]) => path);
    const ordered = entries.filter(([path]) => !isInstallationMediaPath(path));
    this.archives = [];
    /** @type {Map<string, MountedArchiveTable>} */
    const nativeArchives = new Map(),
      /** @type {Map<string, FileHit>} */
      nativeLoose = new Map(),
      /** @type {Map<string, NativeListRow[]>} */
      nativeLists = new Map(),
      /** @type {Set<string>} */
      directories = new Set();
    for (const [path] of ordered) {
      const parts = resourcePath(path)
        .replace(/^patch\//i, '')
        .split('/');
      parts.pop();
      while (parts.length) {
        directories.add(parts.join('/'));
        parts.pop();
      }
    }
    /**
     * @param {string} name
     * @param {FileHit} hit
     * @param {boolean} patch
     * @returns {string | null}
     */
    const add = (name, hit, patch) => {
      const key = resourcePath(name);
      if (patch || !this.qualifiedIndex.has(key)) {
        this.qualifiedIndex.set(key, hit);
        if (!isArchiveHit(hit)) this.looseQualifiedKeys.add(key);
        else this.looseQualifiedKeys.delete(key);
        return key;
      }
      return null;
    };
    /** @type {Promise<Uint8Array | null> | null} */
    let resolvedVCode2Promise = null;
    const resolveVCode2 = () => {
      if (resolvedVCode2Promise) return resolvedVCode2Promise;
      resolvedVCode2Promise = (async () => {
        /** @type {Uint8Array | null} */
        let fallbackCode = null;
        const preferred = layers.flat().filter(([path]) => /\.exe$/i.test(path));
        const selectedEngine = this.enginePath && resourcePath(this.enginePath),
          baseExecutables = selectedEngine
            ? [...ordered].sort(
                ([a], [b]) =>
                  Number(resourcePath(b) === selectedEngine) -
                  Number(resourcePath(a) === selectedEngine),
              )
            : ordered;
        const executables = preferred.length ? [...preferred, ...baseExecutables] : baseExecutables;
        for (const [path, file] of executables) {
          if (!/\.exe$/i.test(path)) continue;
          try {
            const exeBytes = await file.read(0, file.size);
            this.exeBytesCache.set(resourcePath(path), exeBytes);
            const basename = resourcePath(path).split('/').pop();
            if (basename && !this.exeBytesCache.has(basename))
              this.exeBytesCache.set(basename, exeBytes);
            /** @type {Uint8Array | null} */
            const code = readNativeStartupVCode2(exeBytes);
            if (!code?.length) continue;
            const isToken = code.every(
              (b) =>
                (b >= 0x30 && b <= 0x39) ||
                (b >= 0x41 && b <= 0x5a) ||
                (b >= 0x61 && b <= 0x7a) ||
                b === 0x2d ||
                b === 0x5f,
            );
            if (isToken) return code;
            fallbackCode ??= code;
          } catch {
            // Non-CatSystem2 or malformed helper executables do not supply V_CODE2.
          }
        }
        return fallbackCode ?? (parentVCode2 ? await parentVCode2() : null);
      })();
      return resolvedVCode2Promise;
    };
    const intEntries = ordered.filter(([p, file]) => isArchivePath(p) && file.size >= 8);
    /** @type {(KIFArchive | null)[]} */
    const openedArchives = new Array(intEntries.length).fill(null);
    if (intEntries.length) {
      let cursor = 0;
      const concurrency = Math.min(6, intEntries.length);
      const worker = async () => {
        while (cursor < intEntries.length) {
          const idx = cursor++,
            [path, file] = intEntries[idx];
          try {
            openedArchives[idx] = await KIFArchive.open(file, path, { resolveVCode2 });
          } catch (error) {
            if (
              error &&
              typeof error === 'object' &&
              'message' in error &&
              error.message === `${path}: expected KIF archive`
            )
              continue;
            throw error;
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));
    }
    for (let i = 0; i < intEntries.length; i++) {
      const archive = openedArchives[i];
      if (!archive) continue;
      const [path] = intEntries[i];
      this.archives.push(archive);
      const patch = isPatchPath(path);
      const logicalArchive = logicalArchiveName(path),
        /** @type {MountedArchiveTable} */
        mountedArchive = { name: logicalArchive, entries: new Map() };
      if (patch || !nativeArchives.has(logicalArchive))
        nativeArchives.set(logicalArchive, mountedArchive);
      const archivePath = logicalArchive,
        archiveStem = archivePath.replace(/\.int$/i, '');
      for (const entry of archive.entries) {
        if (isInstallationMediaPath(entry.name)) continue;
        const entryResource = resourcePath(entry.name),
          slash = entryResource.lastIndexOf('/'),
          key = slash >= 0 ? entryResource.slice(slash + 1) : entryResource,
          /** @type {FileHit} */
          hit = archive.encrypted
            ? {
                file: /** @type {ReadableFile} */ (entry.file),
                offset: 0,
                size: entry.size,
                path,
                archive: true,
              }
            : { file: archive.file, offset: entry.offset, size: entry.size, path, archive: true };
        if (!mountedArchive.entries.has(entryResource))
          mountedArchive.entries.set(entryResource, hit);
        if (patch || !this.index.has(key)) this.index.set(key, hit);
        if (patch || !this.archiveIndex.has(key)) this.archiveIndex.set(key, hit);
        const q1 = `${archivePath}/${entryResource}`,
          q2 = `${archiveStem}/${entryResource}`;
        if (patch || !this.archiveQualifiedIndex.has(q1)) this.archiveQualifiedIndex.set(q1, hit);
        if (patch || !this.archiveQualifiedIndex.has(q2)) this.archiveQualifiedIndex.set(q2, hit);
        if (patch || !this.qualifiedIndex.has(q1)) this.qualifiedIndex.set(q1, hit);
        if (patch || !this.qualifiedIndex.has(q2)) this.qualifiedIndex.set(q2, hit);
      }
    }
    // Loose patch files override archives; base loose files supply startup.xml, fonts, etc.
    for (const [path, file] of ordered) {
      if (isArchivePath(path)) continue;
      const exact = resourcePath(path);
      if (!this.looseIndex.has(exact)) this.looseIndex.set(exact, file);
      const key = (path.split('/').pop() ?? '').toLowerCase();
      const patch = isPatchPath(path),
        /** @type {FileHit} */
        hit = { file, offset: 0, size: file.size, path },
        logicalPath = resourcePath(path).replace(/^patch\//i, '');
      if (patch || !nativeLoose.has(logicalPath)) nativeLoose.set(logicalPath, hit);
      if (!this.index.has(key) || patch) this.index.set(key, hit);
      add(logicalPath, hit, patch);
      const slash = logicalPath.indexOf('/');
      if (slash > 0 && !logicalPath.slice(0, slash).endsWith('.int'))
        add(`${logicalPath.slice(0, slash)}.int${logicalPath.slice(slash)}`, hit, patch);
    }
    const listEntries = ordered.filter(([name]) => /\.lst$/i.test(name));
    if (listEntries.length) {
      /** @type {[string, [string, string][]][]} */
      const listMounts = [];
      /** @type {Set<string>} */
      const loosePrefixes = new Set(),
        /** @type {Set<string>} */
        archivePrefixes = new Set();
      for (const [path, file] of listEntries) {
        const list = resourcePath(path),
          text = decodeText(await file.read(0, file.size));
        /** @type {NativeListRow[]} */
        const rows = [];
        /** @type {[string, string][]} */
        const mountRows = [];
        nativeLists.set(list, rows);
        listMounts.push([list, mountRows]);
        for (const line of text.split(/\r\n|\r|\n/)) {
          const source = line
            .replace(/\/\/.*$/, '')
            .replaceAll('"', '')
            .trim();
          if (!source) continue;
          // The list parser splits the first literal '/' into a loose
          // directory and an archive name. Backslashes belong to the directory.
          const slash = source.indexOf('/');
          const directory = slash < 0 ? source : source.slice(0, slash);
          const archive = slash < 0 ? '' : source.slice(slash + 1);
          const row = {
            directory: directory ? resourcePath(directory) : '',
            archive: archive ? resourcePath(archive) : '',
          };
          rows.push(row);
          // A non-empty spelling such as '.' still appends '/', even when
          // normalization removes its directory or archive components.
          const loosePrefix = directory ? `${row.directory}/` : '',
            archivePrefix = archive ? `${row.archive}/` : '';
          mountRows.push([loosePrefix, archivePrefix]);
          loosePrefixes.add(loosePrefix);
          if (archivePrefix) archivePrefixes.add(archivePrefix);
        }
      }
      if (loosePrefixes.size || archivePrefixes.size) {
        const loosePrefixesIndex = new ListPrefixIndex(this.looseQualifiedKeys, loosePrefixes),
          archivePrefixesIndex = new ListPrefixIndex(this.qualifiedIndex.keys(), archivePrefixes);
        /**
         * @param {string} alias
         * @param {FileHit} hit
         */
        const addAlias = (alias, hit) => {
          const key = add(alias, hit, false);
          if (key === null) return;
          archivePrefixesIndex.add(key);
          if (!isArchiveHit(hit)) loosePrefixesIndex.add(key);
        };
        for (const [list, rows] of listMounts)
          for (const [loosePrefix, prefix] of rows) {
            /** @type {[string, FileHit][]} */
            const pendingLoose = [];
            for (const name of loosePrefixesIndex.matches(loosePrefix)) {
              const hit = this.qualifiedIndex.get(name);
              if (hit && !isArchiveHit(hit))
                pendingLoose.push([`${list}/${name.slice(loosePrefix.length)}`, hit]);
            }
            for (const [alias, hit] of pendingLoose) addAlias(alias, hit);
            if (!prefix) continue;
            /** @type {[string, FileHit][]} */
            const pendingArchive = [];
            for (const name of archivePrefixesIndex.matches(prefix)) {
              const hit = this.qualifiedIndex.get(name);
              if (hit) pendingArchive.push([`${list}/${name.slice(prefix.length)}`, hit]);
            }
            for (const [alias, hit] of pendingArchive) addAlias(alias, hit);
          }
      }
    }
    if (!resourceLayer && !layers.length && !this.archives.length && !this.index.has('main.kcs')) {
      const media = this.installationMediaPaths[0];
      if (media) throw installationRequired(media.replace(/\.fwp$/i, ''), media);
      throw new Error('No CatSystem2 archives or scripts found');
    }
    const overrides = [...nativeArchives.values()]
      .filter((archive) => nativeUpdatePriority(archive.name) !== null)
      .sort((a, b) => (nativeUpdatePriority(b.name) ?? 0) - (nativeUpdatePriority(a.name) ?? 0));
    const readStartupBytes = async () =>
      (await this.read('startup.xml')) ??
      (await this.read('startup.ini')) ??
      (await this.read('config/startup.ini'));
    const startup = (await readStartupBytes()) ?? inheritedStartup;
    for (const layer of layers) {
      for (const [, file] of layer) this.activeOverlayFiles.add(file);
      const game = new GameFiles(new Map(layer.map(([path, file]) => [`patch/${path}`, file])));
      await game.#open(true, resolveVCode2, startup);
      if (game.nativeSearch)
        game.nativeSearch.overrides = [...game.nativeSearch.archives.values()].sort(
          (a, b) => (nativeUpdatePriority(b.name) ?? -1) - (nativeUpdatePriority(a.name) ?? -1),
        );
      this.overlayGames.push(game);
    }
    if (this.textCodepage) {
      const { layer, name } = this.textCodepage,
        hit = resourceOverlayLooseHit(this.overlayGames[layer], name);
      if (!hit || hit.size !== 131072)
        throw new Error('Selected text codepage is missing or has an invalid size');
      this.textCharacterMap = readTextCharacterMap(await hit.file.read(hit.offset, hit.size));
    }
    if (
      this.enginePath &&
      !this.index.has(resourcePath(this.enginePath)) &&
      !this.qualifiedIndex.has(resourcePath(this.enginePath))
    )
      throw new Error('Selected base executable is not mounted');
    if (this.overlayFont && !this.overlayFontFile())
      throw new Error('Selected overlay font is not mounted');
    this.applyStartup((await readStartupBytes()) ?? startup, {
      archives: nativeArchives,
      loose: nativeLoose,
      directories,
      lists: nativeLists,
      overrides,
    });
  }
  /**
   * @param {Uint8Array | null} startup
   * @returns {GameFiles}
   */
  withStartup(startup) {
    // A Core can select its startup mounts without changing the shared game index.
    /** @type {GameFiles} */
    const game = Object.create(this);
    game.width = 800;
    game.height = 600;
    game.title = 'CatSystem2';
    game.qualifiedIndex = new Map(this.qualifiedIndex);
    game.looseQualifiedKeys = new Set(this.looseQualifiedKeys);
    game.applyStartup(startup, /** @type {NativeResourceSearch} */ (this.nativeSearch));
    return game;
  }
  /**
   * @param {Uint8Array | null} startup
   * @param {NativeSearchSources} sources
   * @param {{ narrowEncoding?: NarrowEncoding | null }} [options]
   */
  applyStartup(startup, sources, { narrowEncoding = null } = {}) {
    for (const [name, previous] of this.startupAliases ?? []) {
      if (previous) {
        this.qualifiedIndex.set(name, previous);
        if (!isArchiveHit(previous)) this.looseQualifiedKeys.add(name);
        else this.looseQualifiedKeys.delete(name);
      } else {
        this.qualifiedIndex.delete(name);
        this.looseQualifiedKeys.delete(name);
      }
    }
    this.startupAliases = new Map();
    /** @type {{ archive: string; directory: string }[]} */
    this.ignoredStartupDirectories = [];
    this.nativeResources = undefined;
    this.startupBytes = startup ?? null;
    if (startup) {
      const xml = decodeText(startup);
      /** @param {string} name */
      const tag = (name) => xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, 'i'))?.[1];
      this.width = Number(tag('width')) || 1280;
      this.height = Number(tag('height')) || 720;
      this.title = decodeStartupTitle(startup, narrowEncoding) || tag('title') || this.title;
      const configuration = /^\s*<\?xml/i.test(xml)
        ? parseNativeXML(startup)
        : isStartupIniBytes(startup)
          ? parseStartupIni(startup)
          : null;
      if (configuration) {
        /**
         * @param {string} name
         * @param {number} fallback
         */
        const dimension = (name, fallback) => {
          const value = findNativeXML(configuration, `SCREEN/${name}`);
          return value ? (parseNativeInteger(value.text) ?? 0) & 65535 : fallback;
        };
        this.width = dimension('v_width', 800);
        this.height = dimension('v_height', 600);
        this.nativeResources = new NativeResources(configuration);
        for (const entry of this.nativeResources.entries) {
          if (!entry.archive || !entry.directory || isInstallationMediaPath(entry.archive))
            continue;
          const directoryPath = tryResourcePath(entry.directory);
          if (!directoryPath) {
            this.ignoredStartupDirectories.push({
              archive: entry.archive,
              directory: entry.directory,
            });
            continue;
          }
          const prefix = `${directoryPath}/`,
            archivePrefix = `${resourcePath(entry.archive)}/`,
            snapshotLoose = [...this.looseQualifiedKeys];
          for (const name of snapshotLoose) {
            if (!name.startsWith(prefix)) continue;
            const hit = this.qualifiedIndex.get(name);
            if (!hit || isArchiveHit(hit)) continue;
            const key = `${archivePrefix}${name.slice(prefix.length)}`;
            if (!this.qualifiedIndex.has(key) || /^patch\//i.test(hit.path)) {
              if (!this.startupAliases.has(key))
                this.startupAliases.set(key, this.qualifiedIndex.get(key));
              this.qualifiedIndex.set(key, hit);
              this.looseQualifiedKeys.add(key);
            }
          }
        }
      }
    }
    this.nativeSearch = new NativeResourceSearch({
      archives: sources.archives,
      loose: sources.loose,
      directories: sources.directories,
      lists: sources.lists,
      overrides: sources.overrides,
      mounts: this.nativeResources
        ? this.nativeResources.entries.filter(
            (entry) => entry.archive && !isInstallationMediaPath(entry.archive),
          )
        : [...sources.archives.values()]
            .filter((archive) => nativeUpdatePriority(archive.name) === null)
            .map((archive) => ({ archive: archive.name, directory: '' })),
    });
    for (const entry of this.nativeResources?.entries ?? []) {
      if (!entry.archive || sources.archives.has(resourcePath(entry.archive))) continue;
      const media = this.installationMediaPaths.find(
        (path) => logicalArchiveName(path) === `${resourcePath(entry.archive)}.fwp`,
      );
      if (!media) continue;
      const directoryPath = entry.directory ? tryResourcePath(entry.directory) : '',
        prefix = directoryPath ? `${directoryPath}/` : '',
        suffix = entry.extension ? `.${entry.extension.toLowerCase()}` : '',
        loose =
          directoryPath !== null &&
          [...sources.loose.keys()].some(
            (path) => path.startsWith(prefix) && (!suffix || path.endsWith(suffix)),
          ),
        patch = sources.overrides.some((archive) =>
          [...archive.entries.keys()].some((path) => !suffix || path.endsWith(suffix)),
        );
      if (!loose && !patch) throw installationRequired(entry.archive, media);
    }
  }
  /** @param {NarrowEncoding | null} narrowEncoding */
  applyStartupTitleEncoding(narrowEncoding) {
    if (!this.startupBytes) return;
    const decoded = decodeStartupTitle(this.startupBytes, narrowEncoding, this.textCharacterMap);
    if (decoded) this.title = decoded;
  }
  /**
   * @param {string} name
   * @returns {boolean}
   */
  has(name) {
    return !!this.lookup(name);
  }
  /** @returns {FileHit | undefined} */
  overlayFontFile() {
    const selected = this.overlayFont;
    return selected
      ? resourceOverlayLooseHit(this.overlayGames[selected.layer], selected.name)
      : undefined;
  }
  /**
   * @param {string} name
   * @returns {FileHit | undefined}
   */
  lookup(name) {
    for (const game of this.overlayGames) {
      const hit = resourceOverlayLooseHit(game, name);
      if (hit) return hit;
    }
    for (const game of this.overlayGames) {
      const candidate = game.nativeCandidates(name, 2).find((entry) => entry.hit);
      if (candidate?.hit) return candidate.hit;
    }
    const key = resourcePath(name);
    return key.includes('/') ? this.qualifiedIndex.get(key) : this.index.get(key);
  }
  /**
   * @param {string} extension
   * @returns {string[]}
   */
  names(extension) {
    return [
      ...new Set([
        ...this.overlayGames.flatMap((game) => game.names(extension)),
        ...this.index.keys(),
      ]),
    ].filter((n) => n.endsWith(`.${extension}`));
  }
  /** @returns {string[]} */
  nativeExecutableNames() {
    for (const game of this.overlayGames) {
      const names = game.names('exe');
      if (names.length) return names;
    }
    return this.enginePath ? [this.enginePath] : this.names('exe');
  }
  /**
   * @param {string} name
   * @param {(hit: FileHit) => Promise<Uint8Array | null>} [readHit]
   * @returns {Promise<Uint8Array | null>}
   */
  async read(name, readHit) {
    const hit = this.lookup(name);
    if (!hit) return !readHit && this.nativeSearch ? this.readNative(name, 3) : null;
    return readHit ? readHit(hit) : hit.file.read(hit.offset, hit.size);
  }
  /**
   * @param {string} name
   * @returns {Promise<Uint8Array | null>}
   */
  async readLoose(name) {
    for (const game of this.overlayGames) {
      const hit = resourceOverlayLooseHit(game, name);
      if (hit) return hit.file.read(hit.offset, hit.size);
    }
    const file = this.looseIndex.get(resourcePath(name));
    return file ? file.read(0, file.size) : null;
  }
  /**
   * @param {string} name
   * @returns {Promise<Uint8Array | null>}
   */
  async readArchive(name) {
    for (const game of this.overlayGames) {
      const hit = game.nativeCandidates(name, 2).find((candidate) => candidate.hit)?.hit;
      if (hit) return hit.file.read(hit.offset, hit.size);
    }
    const key = resourcePath(name),
      hit = key.includes('/') ? this.archiveQualifiedIndex.get(key) : this.archiveIndex.get(key);
    return hit ? hit.file.read(hit.offset, hit.size) : null;
  }
  /**
   * @param {string} name
   * @param {number} [mode]
   * @returns {NativeSearchCandidate[]}
   */
  nativeCandidates(name, mode = 3) {
    const path = resourcePath(name);
    if (/\.fwp(?:\/|$)/i.test(path)) return [];
    if (!this.nativeSearch) throw new Error('Native resource mounts have not been initialized');
    const loose = this.overlayGames.flatMap((game) => {
      const hit = resourceOverlayLooseHit(game, name);
      return hit ? [{ kind: /** @type {const} */ ('loose'), path, hit }] : [];
    });
    const archives = this.overlayGames.flatMap((game) =>
      game.nativeCandidates(name, 2).filter((candidate) => candidate.hit),
    );
    return [...loose, ...archives, ...this.nativeSearch.candidates(name, mode)];
  }
  /**
   * @param {string} name
   * @param {number} [mode]
   * @param {(candidate: NativeSearchCandidate) => Promise<Uint8Array | null>} [readHit]
   * @returns {Promise<Uint8Array | null>}
   */
  async readNative(name, mode = 3, readHit) {
    const candidate = this.nativeCandidates(name, mode).find((item) => item.hit);
    if (!candidate?.hit) return null;
    const { file, offset, size } = candidate.hit;
    return readHit ? readHit(candidate) : file.read(offset, size);
  }
  /**
   * @param {string} name
   * @returns {Promise<Uint8Array>}
   */
  async require(name) {
    const bytes = await this.read(name);
    if (!bytes) throw new Error(`Missing resource: ${name}`);
    return bytes;
  }
  /**
   * @param {string} name
   * @returns {Uint8Array | null}
   */
  takeCachedExe(name) {
    for (const game of this.overlayGames) if (game.lookup(name)) return game.takeCachedExe(name);
    if (!this.exeBytesCache?.size) return null;
    const key = resourcePath(name),
      bytes = this.exeBytesCache.get(key);
    if (!bytes) return null;
    for (const [k, v] of this.exeBytesCache) if (v === bytes) this.exeBytesCache.delete(k);
    return bytes;
  }
  clearExeCache() {
    for (const game of this.overlayGames) game.clearExeCache();
    this.exeBytesCache?.clear();
  }
  /**
   * @param {Iterable<string>} names
   * @returns {Promise<Map<string, Uint8Array>>}
   */
  async readMany(names) {
    /** @type {Map<string, Uint8Array>} */
    const results = new Map(),
      /** @type {Map<KIFArchive | ReadableFile, { file: ReadableFile; cipher: StartupBlowfish | null; entries: { name: string; offset: number; size: number }[]; minStart: number; maxEnd: number; totalSizes: number }>} */
      groups = new Map(),
      /** @type {string[]} */
      singles = [];
    for (const name of names) {
      const hit = this.lookup(name);
      if (!hit) {
        singles.push(name);
        continue;
      }
      const enc = encryptedKifLocations.get(hit.file);
      if (enc) {
        const key = enc.archive;
        let group = groups.get(key);
        if (!group) {
          group = {
            file: enc.archive.file,
            cipher: enc.archive.cipher ?? null,
            entries: [],
            minStart: Infinity,
            maxEnd: 0,
            totalSizes: 0,
          };
          groups.set(key, group);
        }
        const start = enc.offset,
          end = start + enc.size;
        group.entries.push({ name, offset: start, size: enc.size });
        if (start < group.minStart) group.minStart = start;
        if (end > group.maxEnd) group.maxEnd = end;
        group.totalSizes += enc.size;
      } else if (hit.archive && typeof hit.file?.read === 'function') {
        const key = hit.file;
        let group = groups.get(key);
        if (!group) {
          group = {
            file: hit.file,
            cipher: null,
            entries: [],
            minStart: Infinity,
            maxEnd: 0,
            totalSizes: 0,
          };
          groups.set(key, group);
        }
        const start = hit.offset,
          end = start + hit.size;
        group.entries.push({ name, offset: start, size: hit.size });
        if (start < group.minStart) group.minStart = start;
        if (end > group.maxEnd) group.maxEnd = end;
        group.totalSizes += hit.size;
      } else singles.push(name);
    }
    /** @type {Promise<unknown>[]} */
    const tasks = [];
    for (const group of groups.values()) {
      const span = group.maxEnd - group.minStart;
      if (
        group.entries.length >= 2 &&
        span > 0 &&
        span <= 16 * 1024 * 1024 &&
        span <= group.totalSizes * 4 + 262144
      ) {
        tasks.push(
          (async () => {
            const raw = await group.file.read(group.minStart, span);
            for (const { name, offset, size } of group.entries) {
              const rel = offset - group.minStart;
              if (group.cipher) {
                const copy = raw.slice(rel, rel + size),
                  encLen = size & ~7;
                if (encLen > 0) {
                  const view = copy.subarray(0, encLen);
                  group.cipher.decryptInto(view, view);
                }
                results.set(name, copy);
              } else results.set(name, raw.slice(rel, rel + size));
            }
          })(),
        );
      } else {
        for (const { name } of group.entries) singles.push(name);
      }
    }
    if (singles.length)
      tasks.push(
        Promise.all(
          singles.map(async (name) => {
            results.set(name, await this.require(name));
          }),
        ),
      );
    await Promise.all(tasks);
    return results;
  }
  /**
   * @param {string} name
   * @param {readonly string[]} extensions
   * @returns {string | undefined}
   */
  resolve(name, extensions) {
    if (this.has(name)) return name;
    return extensions.map((e) => `${name}.${e}`).find((n) => this.has(n));
  }
  /**
   * @param {string} name
   * @param {string} category
   * @returns {string | null}
   */
  resolveCategory(name, category) {
    if (!this.nativeResources) return this.has(name) ? name : null;
    const resolved = this.nativeResources.resolve(name, category);
    if (resolved === null) return null;
    if (this.has(resolved)) return resolved;
    return this.nativeSearch?.candidates(resolved, 3).some((item) => item.hit) ? resolved : null;
  }
  /**
   * @param {string} name
   * @param {string} category
   * @returns {Promise<Uint8Array | null>}
   */
  async readCategory(name, category) {
    const resolved = this.resolveCategory(name, category);
    if (resolved === null) return null;
    if (this.nativeSearch) {
      const bytes = await this.readNative(resolved, 3);
      if (bytes !== null) return bytes;
    }
    return this.read(resolved);
  }
  /**
   * @param {string} name
   * @param {string} category
   * @returns {Promise<Uint8Array>}
   */
  async requireCategory(name, category) {
    const bytes = await this.readCategory(name, category);
    if (bytes === null) throw new Error(`Missing ${category} resource: ${name}`);
    return bytes;
  }
  /**
   * @param {string} name
   * @param {MovieCanPlayType} canPlayType
   * @param {MovieStream | null} [stream]
   * @returns {Promise<MovieSource | null>}
   */
  async movieSource(name, canPlayType, stream = null) {
    const candidate =
      !stream && this.nativeSearch && typeof name === 'string' && !name.includes('\0')
        ? (this.nativeCandidates(name, 3).find((entry) => entry.hit) ?? null)
        : null;
    const hit = stream ? null : (candidate?.hit ?? this.lookup(name) ?? null);
    if (!stream && !hit) return null;
    const path = resourcePath(name);
    if (this.convertedMovie) {
      const prepared = await this.convertedMovie(path, hit, stream, canPlayType);
      if (prepared != null) {
        if (typeof prepared.release !== 'function')
          throw new Error('Host movie conversion requires a releasable Blob');
        let retained = false;
        try {
          const { blob } = prepared;
          if (
            !(blob instanceof Blob) ||
            !blob.size ||
            !['video/mp4', 'video/webm'].includes(blob.type)
          )
            throw new Error('Host movie conversion requires a verified MP4 or WebM Blob');
          if (!canPlayType(blob.type)) return null;
          const source = movieBlob(blob, () => prepared.release());
          retained = true;
          return source;
        } finally {
          if (!retained) prepared.release();
        }
      }
    }
    const resolvedPath = candidate
      ? candidate.kind === 'archive'
        ? `${candidate.archive}/${candidate.path}`
        : candidate.path
      : path;
    const named = this.media?.[resolvedPath] ?? this.media?.[path];
    /** @param {HTTPMediaRecord | undefined} record */
    const matches = (record) =>
      Boolean(
        stream &&
          record?.sourceSize === stream.bytes.length &&
          record.sourceSha256 === stream.sha256,
      );
    const converted =
      stream && !matches(named) ? Object.values(this.media ?? {}).find(matches) : named;
    if (converted) {
      if (
        converted.sourceIdentity !== (await this.fingerprint()) ||
        converted.sourceSize !== (stream?.bytes.length ?? hit?.size)
      )
        throw new Error('Movie sidecar source differs from the mounted resource');
      return canPlayType(converted.mime) ? { url: converted.url } : null;
    }
    const extension = (name.split('.').at(-1) ?? '').toLowerCase();
    /** @type {Record<string, string>} */
    const mimeByExtension = {
      mp4: 'video/mp4',
      m4v: 'video/mp4',
      webm: 'video/webm',
      ogv: 'video/ogg',
      wmv: 'video/x-ms-wmv',
      avi: 'video/x-msvideo',
      mpg: 'video/mpeg',
      mpeg: 'video/mpeg',
    };
    const mime = stream?.mime ?? mimeByExtension[extension];
    if (!mime || !canPlayType(mime)) return null;
    if (hit && hit.offset === 0 && hit.size === hit.file.size && hit.file.url)
      return { url: hit.file.url };
    const payload =
      stream?.bytes ??
      (await /** @type {FileHit} */ (hit).file.read(
        /** @type {FileHit} */ (hit).offset,
        /** @type {FileHit} */ (hit).size,
      ));
    return movieBlob(new Blob([/** @type {BlobPart} */ (payload)], { type: mime }));
  }
  /** @returns {Promise<string>} */
  async fingerprint() {
    if (this.identity) return this.identity;
    this.identityPromise ||= sourceIdentity(
      [...this.input].filter(
        ([path, file]) =>
          !isInstallationMediaPath(path) &&
          (!reservedResourcePath(path) || this.activeOverlayFiles.has(file)),
      ),
    );
    this.identity = await this.identityPromise;
    return this.identity;
  }
}

/**
 * @param {Blob} blob
 * @param {() => void} [release]
 * @returns {MovieSource}
 */
function movieBlob(blob, release) {
  const url = URL.createObjectURL(blob);
  let retained = true;
  return {
    url,
    release() {
      if (!retained) return;
      retained = false;
      try {
        URL.revokeObjectURL(url);
      } finally {
        release?.();
      }
    },
  };
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isArchivePath(path) {
  return /\.int$/i.test(path);
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isInstallationMediaPath(path) {
  return /\.fwp$/i.test(path);
}

/**
 * @param {string} missing
 * @param {string} media
 * @returns {Error}
 */
function installationRequired(missing, media) {
  return new Error(
    `Missing installed CatSystem2 resource "${missing}". Found installation media "${media}". Install the game, then import its installed game folder.`,
  );
}

/**
 * @param {FileHit | null | undefined} hit
 * @returns {boolean}
 */
function isArchiveHit(hit) {
  return Boolean(hit?.archive || isArchivePath(hit?.path ?? ''));
}

/**
 * @param {string} path
 * @returns {string}
 */
function logicalArchiveName(path) {
  return resourcePath(path).replace(/^patch\//i, '');
}

/**
 * @param {[string, ReadableFile][]} entries
 * @returns {[string, ReadableFile][]}
 */
function resolveGameRootEntries(entries) {
  const visible = entries.filter(([path]) => !reservedResourcePath(path));
  const hasRootCoreMarkers = visible.some(([path]) => {
    const normalized = resourcePath(path).replace(/^patch\//i, '');
    return (
      normalized === 'main.kcs' ||
      normalized === 'kcs/main.kcs' ||
      /^(?:config|kcs|scene)\.int$/i.test(normalized)
    );
  });
  if (hasRootCoreMarkers) return entries;
  const hasRootStartup = visible.some(([path]) => {
    const normalized = resourcePath(path).replace(/^patch\//i, '');
    return (
      normalized === 'startup.xml' ||
      normalized === 'config/startup.xml' ||
      normalized === 'startup.ini' ||
      normalized === 'config/startup.ini'
    );
  });
  /** @type {Set<string>} */
  const startupDirs = new Set(),
    /** @type {Set<string>} */
    archiveDirs = new Set(),
    /** @type {Set<string>} */
    coreArchiveDirs = new Set();
  for (const [path] of visible) {
    const normalized = resourcePath(path);
    if (/^(?:patch|backup)\//i.test(normalized)) continue;
    const startupMatch =
      /^(.+)\/config\/startup\.(?:xml|ini)$/i.exec(normalized) ??
      /^(.+)\/startup\.(?:xml|ini)$/i.exec(normalized);
    if (startupMatch && !/(?:^|\/)(?:patch|backup)$/i.test(startupMatch[1]))
      startupDirs.add(startupMatch[1]);
    const archiveMatch =
      /^(.+)\/[^/]+\.int$/i.exec(normalized) ??
      /^(.+)\/kcs\/main\.kcs$/i.exec(normalized) ??
      /^(.+)\/main\.kcs$/i.exec(normalized);
    if (archiveMatch && !/(?:^|\/)(?:patch|backup)$/i.test(archiveMatch[1]))
      archiveDirs.add(archiveMatch[1]);
    const coreMatch =
      /^(.+)\/(?:config|kcs|scene)\.int$/i.exec(normalized) ??
      /^(.+)\/kcs\/main\.kcs$/i.exec(normalized) ??
      /^(.+)\/main\.kcs$/i.exec(normalized);
    if (coreMatch && !/(?:^|\/)(?:patch|backup)$/i.test(coreMatch[1]))
      coreArchiveDirs.add(coreMatch[1]);
  }
  const candidates = [...startupDirs].filter((dir) =>
    hasRootStartup ? coreArchiveDirs.has(dir) : archiveDirs.has(dir),
  );
  if (!candidates.length) return entries;
  const minDepth = Math.min(...candidates.map((dir) => dir.split('/').length)),
    shallowest = candidates.filter((dir) => dir.split('/').length === minDepth);
  if (shallowest.length !== 1) return entries;
  const prefix = `${shallowest[0]}/`,
    /** @type {[string, ReadableFile][]} */
    rebased = [],
    /** @type {Set<string>} */
    preserved = new Set();
  if (hasRootStartup) {
    // Split-root layout (e.g. root holds patch/config/exe while base archives live in setup/):
    // retain root-level and .retrom overlay files, and rebase missing base entries from the subdir.
    for (const [path, file] of entries) {
      const normalized = resourcePath(path);
      if (normalized.startsWith(prefix)) continue;
      preserved.add(normalized);
      rebased.push([path, file]);
    }
  }
  for (const [path, file] of entries) {
    const normalized = resourcePath(path);
    if (!normalized.startsWith(prefix)) continue;
    const parts = path
      .replaceAll('\\', '/')
      .split('/')
      .filter((part) => part && part !== '.');
    const target = parts.slice(minDepth).join('/');
    if (hasRootStartup && preserved.has(resourcePath(target))) continue;
    rebased.push([target, file]);
  }
  return rebased.length ? rebased : entries;
}

/**
 * @param {string} name
 * @returns {string | null}
 */
function tryResourcePath(name) {
  try {
    return resourcePath(name);
  } catch {
    return null;
  }
}

/**
 * @param {string} name
 * @returns {string}
 */
function resourcePath(name) {
  if (typeof name !== 'string' || name.includes('\0'))
    throw new Error('Invalid game resource name');
  const path = name.replaceAll('\\', '/');
  if (path.startsWith('/') || /^[a-z]:/i.test(path))
    throw new Error('Game resource path must be relative');
  const parts = path.split('/').filter((part) => part && part !== '.');
  if (parts.includes('..')) throw new Error('Game resource path escapes its namespace');
  return parts.join('/').toLowerCase();
}
