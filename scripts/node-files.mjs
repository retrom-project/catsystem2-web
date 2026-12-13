// SPDX-License-Identifier: MPL-2.0
import { open, readdir, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createInflateRaw, inflateRawSync } from 'node:zlib';
import { GameFiles } from '../src/files.mjs';

const MAX_READ_CHUNK = 16 * 1024 * 1024;
const MAX_DEFLATE_CACHE_BYTES = 32 * 1024 * 1024;

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CD_ENTRY_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const utf8Fatal = new TextDecoder('utf-8', { fatal: true });
const sjisDecoder = new TextDecoder('shift_jis');

function decodeZipName(bytes, flags) {
  if (flags & 0x800) return new TextDecoder('utf-8').decode(bytes);
  try {
    return utf8Fatal.decode(bytes);
  } catch {
    return sjisDecoder.decode(bytes);
  }
}

function dosTimestampToMs(dosTime, dosDate) {
  const year = ((dosDate >>> 9) & 0x7f) + 1980,
    month = Math.max(1, (dosDate >>> 5) & 0x0f) - 1,
    day = Math.max(1, dosDate & 0x1f),
    hours = (dosTime >>> 11) & 0x1f,
    minutes = (dosTime >>> 5) & 0x3f,
    seconds = (dosTime & 0x1f) * 2;
  return Date.UTC(year, month, day, hours, minutes, seconds);
}

async function readExact(handle, offset, count) {
  const bytes = new Uint8Array(count);
  let done = 0;
  while (done < count) {
    const chunk = Math.min(count - done, MAX_READ_CHUNK);
    const { bytesRead } = await handle.read(bytes, done, chunk, offset + done);
    if (!bytesRead) throw new Error('Truncated file');
    done += bytesRead;
  }
  return bytes;
}

async function inflateRange(archive, dataOffset, compressedSize, at, count) {
  const targetEnd = at + count;
  const out = new Uint8Array(count);
  let written = 0;
  let inflatedPos = 0;
  const inflater = createInflateRaw();
  let streamError = null;
  let finished = false;
  inflater.on('error', (err) => {
    streamError = err;
  });
  inflater.on('end', () => {
    finished = true;
  });
  inflater.on('data', (chunk) => {
    if (written >= count) return;
    const chunkStart = inflatedPos;
    const chunkEnd = chunkStart + chunk.length;
    inflatedPos = chunkEnd;
    if (chunkEnd <= at || chunkStart >= targetEnd) return;
    const srcStart = Math.max(0, at - chunkStart);
    const srcEnd = Math.min(chunk.length, targetEnd - chunkStart);
    const dstStart = Math.max(0, chunkStart - at);
    out.set(chunk.subarray(srcStart, srcEnd), dstStart);
    written += srcEnd - srcStart;
  });

  const inputChunkSize = 256 * 1024;
  let compOffset = 0;
  try {
    while (compOffset < compressedSize && written < count && !finished && !streamError) {
      const len = Math.min(inputChunkSize, compressedSize - compOffset);
      const raw = await archive.readRaw(dataOffset + compOffset, len);
      compOffset += len;
      await new Promise((resolve, reject) => {
        if (streamError) return reject(streamError);
        const onErr = (err) => reject(err);
        inflater.once('error', onErr);
        inflater.write(raw, () => {
          inflater.off('error', onErr);
          resolve();
        });
      });
    }
    if (!finished && !streamError && written < count) {
      await new Promise((resolve, reject) => {
        inflater.once('error', reject);
        inflater.once('end', resolve);
        inflater.end();
      });
    }
  } finally {
    inflater.destroy();
  }
  if (streamError) throw streamError;
  if (written < count) throw new Error('Truncated deflated ZIP entry');
  return out;
}

export class NodeFile {
  constructor(path, size, modifiedMs) {
    this.path = path;
    this.size = size;
    this.modifiedMs = modifiedMs;
  }
  async read(at, count) {
    if (at < 0 || count < 0 || at + count > this.size) throw new Error('File read out of bounds');
    if (count === 0) return new Uint8Array(0);
    const handle = await open(this.path, 'r');
    try {
      return await readExact(handle, at, count);
    } finally {
      await handle.close();
    }
  }
}

export class ZipEntryFile {
  constructor(archive, entry) {
    this.archive = archive;
    this.path = entry.path;
    this.size = entry.size;
    this.compressedSize = entry.compressedSize;
    this.method = entry.method;
    this.localHeaderOffset = entry.localHeaderOffset;
    this.modifiedMs = entry.modifiedMs;
    this.dataOffset = null;
    this.inflated = null;
  }
  async resolveDataOffset() {
    if (this.dataOffset !== null) return this.dataOffset;
    const header = await this.archive.readRaw(this.localHeaderOffset, 30),
      view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    if (view.getUint32(0, true) !== LFH_SIG)
      throw new Error(`Invalid ZIP local file header for ${this.path}`);
    const nameLen = view.getUint16(26, true),
      extraLen = view.getUint16(28, true);
    this.dataOffset = this.localHeaderOffset + 30 + nameLen + extraLen;
    return this.dataOffset;
  }
  async read(at, count) {
    if (at < 0 || count < 0 || at + count > this.size)
      throw new Error(`ZIP entry read out of bounds: ${this.path}`);
    if (count === 0) return new Uint8Array(0);
    const offset = await this.resolveDataOffset();
    if (this.method === 0) return this.archive.readRaw(offset + at, count);
    if (this.method === 8) {
      if (this.inflated) return this.inflated.slice(at, at + count);
      if (this.size <= MAX_DEFLATE_CACHE_BYTES) {
        const compressed = await this.archive.readRaw(offset, this.compressedSize),
          raw = inflateRawSync(compressed);
        this.inflated = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
        return this.inflated.slice(at, at + count);
      }
      return inflateRange(this.archive, offset, this.compressedSize, at, count);
    }
    throw new Error(`Unsupported ZIP compression method ${this.method} for ${this.path}`);
  }
}

export class ZipArchiveReader {
  constructor(path, size, handle, entries) {
    this.path = path;
    this.size = size;
    this.handle = handle;
    this.entries = entries;
    this.closed = false;
  }
  async readRaw(offset, count) {
    if (this.closed) throw new Error(`ZIP archive is closed: ${this.path}`);
    if (offset < 0 || count < 0 || offset + count > this.size)
      throw new Error(`ZIP read out of bounds: ${this.path}`);
    return readExact(this.handle, offset, count);
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const entry of this.entries) entry.inflated = null;
    await this.handle.close();
  }
}

export async function openZipArchive(zipPath) {
  const info = await stat(zipPath),
    size = info.size,
    handle = await open(zipPath, 'r');
  try {
    if (size < 22) throw new Error(`Not a valid ZIP archive (too small): ${zipPath}`);
    const tailLen = Math.min(size, 65557),
      tailStart = size - tailLen,
      tail = await readExact(handle, tailStart, tailLen),
      tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
    let eocdInTail = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (
        tailView.getUint32(i, true) === EOCD_SIG &&
        i + 22 + tailView.getUint16(i + 20, true) === tailLen
      ) {
        eocdInTail = i;
        break;
      }
    }
    if (eocdInTail < 0) throw new Error(`ZIP end-of-central-directory not found: ${zipPath}`);
    let cdSize = tailView.getUint32(eocdInTail + 12, true),
      cdOffset = tailView.getUint32(eocdInTail + 16, true),
      totalEntries = tailView.getUint16(eocdInTail + 10, true);
    const eocdAbs = tailStart + eocdInTail;
    if (eocdAbs >= 20) {
      const locator =
        eocdInTail >= 20
          ? tail.subarray(eocdInTail - 20, eocdInTail)
          : await readExact(handle, eocdAbs - 20, 20);
      const locView = new DataView(locator.buffer, locator.byteOffset, locator.byteLength);
      if (locView.getUint32(0, true) === ZIP64_LOCATOR_SIG) {
        const z64Offset = Number(locView.getBigUint64(8, true)),
          z64 = await readExact(handle, z64Offset, 56),
          z64View = new DataView(z64.buffer, z64.byteOffset, z64.byteLength);
        if (z64View.getUint32(0, true) !== ZIP64_EOCD_SIG)
          throw new Error(`Invalid ZIP64 EOCD header: ${zipPath}`);
        totalEntries = Number(z64View.getBigUint64(32, true));
        cdSize = Number(z64View.getBigUint64(40, true));
        cdOffset = Number(z64View.getBigUint64(48, true));
      }
    }
    const cd = await readExact(handle, cdOffset, cdSize),
      cdView = new DataView(cd.buffer, cd.byteOffset, cd.byteLength),
      entries = [];
    const reader = new ZipArchiveReader(zipPath, size, handle, entries);
    let at = 0;
    for (let i = 0; i < totalEntries && at + 46 <= cd.length; i++) {
      if (cdView.getUint32(at, true) !== CD_ENTRY_SIG)
        throw new Error(`Invalid ZIP central directory entry at ${at} in ${zipPath}`);
      const flags = cdView.getUint16(at + 8, true),
        method = cdView.getUint16(at + 10, true),
        dosTime = cdView.getUint16(at + 12, true),
        dosDate = cdView.getUint16(at + 14, true);
      let compSize = cdView.getUint32(at + 20, true),
        uncompSize = cdView.getUint32(at + 24, true),
        localHeaderOffset = cdView.getUint32(at + 42, true);
      const nameLen = cdView.getUint16(at + 28, true),
        extraLen = cdView.getUint16(at + 30, true),
        commentLen = cdView.getUint16(at + 32, true),
        nameBytes = cd.subarray(at + 46, at + 46 + nameLen),
        extraStart = at + 46 + nameLen,
        extraEnd = extraStart + extraLen;
      if (
        uncompSize === 0xffffffff ||
        compSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        let ex = extraStart;
        while (ex + 4 <= extraEnd) {
          const id = cdView.getUint16(ex, true),
            len = cdView.getUint16(ex + 2, true);
          if (id === 0x0001) {
            let field = ex + 4;
            if (uncompSize === 0xffffffff && field + 8 <= ex + 4 + len) {
              uncompSize = Number(cdView.getBigUint64(field, true));
              field += 8;
            }
            if (compSize === 0xffffffff && field + 8 <= ex + 4 + len) {
              compSize = Number(cdView.getBigUint64(field, true));
              field += 8;
            }
            if (localHeaderOffset === 0xffffffff && field + 8 <= ex + 4 + len) {
              localHeaderOffset = Number(cdView.getBigUint64(field, true));
              field += 8;
            }
            break;
          }
          ex += 4 + len;
        }
      }
      at = extraEnd + commentLen;
      const rawName = decodeZipName(nameBytes, flags).split('\\').join('/').replace(/^\/+/, '');
      if (!rawName || rawName.endsWith('/')) continue;
      entries.push(
        new ZipEntryFile(reader, {
          path: rawName,
          size: uncompSize,
          compressedSize: compSize,
          method,
          localHeaderOffset,
          modifiedMs: dosTimestampToMs(dosTime, dosDate),
        }),
      );
    }
    return reader;
  } catch (error) {
    await handle.close();
    throw error;
  }
}

export async function walk(root, directory = root) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(root, path)));
    else if (entry.isFile()) {
      const info = await stat(path);
      result.push({
        path: relative(root, path).split('\\').join('/'),
        size: info.size,
        modifiedMs: info.mtimeMs,
      });
    }
  }
  return result;
}

export async function nodeGame(root) {
  const info = await stat(root);
  if (info.isFile() && /\.zip$/i.test(root)) {
    const archive = await openZipArchive(root);
    try {
      const game = new GameFiles(new Map(archive.entries.map((entry) => [entry.path, entry])));
      await game.open();
      game.close = () => archive.close();
      return game;
    } catch (error) {
      await archive.close();
      throw error;
    }
  }
  const files = await walk(root),
    game = new GameFiles(
      new Map(files.map((f) => [f.path, new NodeFile(join(root, f.path), f.size, f.modifiedMs)])),
    );
  await game.open();
  game.close = async () => {};
  return game;
}
