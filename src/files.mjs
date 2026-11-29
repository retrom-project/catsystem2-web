// SPDX-License-Identifier: MPL-2.0
import { Binary, decodeText, boundedCount } from './binary.mjs';
import { sourceIdentity } from './identity.mjs';
import { parseNativeXML, findNativeXML } from './native/xml.mjs';
import { decodeNarrowBytes, detectShortNarrowEncoding } from './native/data-text.mjs';
import { parseNativeInteger } from './native/standard.mjs';
import { NativeResources } from './native/resources.mjs';
import { NativeResourceSearch, nativeUpdatePriority } from './native/resource-search.mjs';
import { StartupBlowfish } from './native/startup-blowfish.mjs';
import { readNativeStartupVCode2 } from './native/startup-resources.mjs';
import { NativeMT19937 } from './ppi/random.mjs';

const KIF_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const KIF_KEY_ENTRY = '__key__.dat';
const sjisDecoder = new TextDecoder('shift_jis');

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

function declaredXMLEncoding(bytes) {
  let head = '';
  const limit = Math.min(bytes.length, 256);
  for (let i = 0; i < limit; i++) head += String.fromCharCode(bytes[i]);
  return head.match(/<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? null;
}

function decodeStartupTitle(startup, narrowEncoding = null) {
  const titleBytes = extractXMLTagBytes(startup, 'title');
  if (!titleBytes || !titleBytes.length) return '';
  const xmlEncoding = declaredXMLEncoding(startup);
  if (xmlEncoding === 'utf-8' || xmlEncoding === 'utf8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(titleBytes).replace(/^\uFEFF/, '');
    } catch {
      // Fall back to narrow detection below if a fan patch wrote non-UTF-8 bytes.
    }
  } else if (!xmlEncoding) {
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
  return decodeNarrowBytes(titleBytes, encoding);
}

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

function decryptKifFilename(raw, v2Hash, index) {
  const k = new NativeMT19937((v2Hash + index) >>> 0).nextUint32(),
    baseShift = ((k >>> 24) + ((k >>> 16) & 0xff) + ((k >>> 8) & 0xff) + (k & 0xff)) & 0xff,
    out = new Uint8Array(raw.length);
  let len = 0;
  for (let j = 0; j < raw.length && raw[j] !== 0; j++) {
    const c = raw[j],
      p = c >= 0x61 && c <= 0x7a ? c - 0x61 : c >= 0x41 && c <= 0x5a ? c - 0x41 + 26 : -1;
    out[len++] =
      p >= 0 ? KIF_ALPHABET.charCodeAt((((51 - ((baseShift + j) % 52) - p) % 52) + 52) % 52) : c;
  }
  return sjisDecoder.decode(out.subarray(0, len));
}

function kifVCode2Bytes(vcode2) {
  if (typeof vcode2 === 'string') return new TextEncoder().encode(vcode2);
  if (vcode2 instanceof Uint8Array) return vcode2;
  return null;
}

function isKifKeyEntry(table, offset) {
  const bytes = table.range(offset, 64),
    end = bytes.indexOf(0),
    len = end < 0 ? bytes.length : end;
  if (len !== KIF_KEY_ENTRY.length) return false;
  for (let i = 0; i < len; i++) if (bytes[i] !== KIF_KEY_ENTRY.charCodeAt(i)) return false;
  return true;
}

class EncryptedKIFFile {
  #archive;
  #offset;

  constructor(archive, offset, size, modifiedMs) {
    this.#archive = archive;
    this.#offset = offset;
    this.size = size;
    this.modifiedMs = modifiedMs;
    Object.freeze(this);
  }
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
  constructor(url, size, modifiedMs) {
    this.url = url;
    this.size = size;
    this.modifiedMs = modifiedMs;
  }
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
  constructor(blob) {
    this.blob = blob;
    this.size = blob.size;
    this.modifiedMs = blob.lastModified;
  }
  async read(at, count) {
    if (at < 0 || count < 0 || at + count > this.size) throw new Error('File read out of bounds');
    return new Uint8Array(await this.blob.slice(at, at + count).arrayBuffer());
  }
}

// A host transfers ownership of each read result and keeps the mounted file
// immutable for the lifetime of this backing.
export class RangeFile {
  #readAt;

  constructor(size, readAt, modifiedMs) {
    if (!Number.isSafeInteger(size) || size < 0 || typeof readAt !== 'function')
      throw new TypeError('Host range backing requires an exact file size and readAt callback');
    this.size = size;
    this.modifiedMs = modifiedMs;
    this.#readAt = readAt;
    Object.freeze(this);
  }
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

const mountedBacking = (file) => {
  if (file instanceof BlobFile) return file.blob;
  return file instanceof RangeFile || file instanceof EncryptedKIFFile ? file : file.url;
};

export function hasMountedRangeBacking(file) {
  return (
    (file instanceof HTTPFile && file.read === HTTPFile.prototype.read) ||
    (file instanceof BlobFile && file.read === BlobFile.prototype.read) ||
    (file instanceof RangeFile && file.read === RangeFile.prototype.read) ||
    (file instanceof EncryptedKIFFile && file.read === EncryptedKIFFile.prototype.read)
  );
}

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
  static async open(file, name, { vcode2, resolveVCode2 } = {}) {
    const header = new Binary(await file.read(0, 8), name);
    if (!header.magic('KIF\0')) throw new Error(`${name}: expected KIF archive`);
    const count = boundedCount(header.u32(4), 100000, 'KIF entries');
    const table = new Binary(await file.read(8, count * 72), name);
    const minOffset = 8 + count * 72;
    const archive = new KIFArchive();
    archive.file = file;
    archive.name = name;
    archive.entries = [];
    archive.encrypted = false;
    let keyIndex = -1;
    for (let i = 0; i < count; i++) {
      if (!isKifKeyEntry(table, i * 72)) continue;
      if (keyIndex >= 0) throw new Error(`${name}: duplicate ${KIF_KEY_ENTRY} entry`);
      keyIndex = i;
    }
    if (keyIndex >= 0) {
      const codeBytes = kifVCode2Bytes(vcode2 ?? (resolveVCode2 ? await resolveVCode2() : null));
      if (!codeBytes?.length)
        throw new Error(
          `${name}: encrypted KIF; requires V_CODE2 key or a prepared/decrypted game directory`,
        );
      const v2Hash = kifHash(codeBytes),
        seed = table.u32(keyIndex * 72 + 68),
        fileKey = new NativeMT19937(seed).nextUint32(),
        keyBytes = new Uint8Array(4);
      new DataView(keyBytes.buffer).setUint32(0, fileKey, true);
      archive.cipher = new StartupBlowfish(keyBytes);
      archive.encrypted = true;
      const pair = new Uint8Array(8),
        pairView = new DataView(pair.buffer);
      for (let i = 0; i < count; i++) {
        if (i === keyIndex) continue;
        const at = i * 72;
        pairView.setUint32(0, (table.u32(at + 64) + i) >>> 0, true);
        pairView.setUint32(4, table.u32(at + 68), true);
        archive.cipher.decryptInto(pair, pair);
        const offset = pairView.getUint32(0, true),
          size = pairView.getUint32(4, true);
        if (offset < minOffset || size > file.size - offset)
          throw new Error(`${name}: invalid entry ${i}`);
        archive.entries.push({
          name: decryptKifFilename(table.range(at, 64), v2Hash, i),
          offset,
          size,
          file: new EncryptedKIFFile(archive, offset, size, file.modifiedMs),
        });
      }
      return archive;
    }
    for (let i = 0; i < count; i++) {
      const at = i * 72,
        entry = { name: table.str(at, 64), offset: table.u32(at + 64), size: table.u32(at + 68) };
      if (entry.offset < minOffset || entry.size > file.size - entry.offset)
        throw new Error(`${name}: invalid entry ${i}`);
      archive.entries.push(entry);
    }
    return archive;
  }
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
      this.cipher.decryptInto(view, view);
    }
    return rawStart === at && rawEnd === at + count
      ? raw
      : raw.slice(at - rawStart, at - rawStart + count);
  }
  async read(entry) {
    return entry.file ? entry.file.read(0, entry.size) : this.file.read(entry.offset, entry.size);
  }
}

// All inputs are read-only. Archive payloads are fetched on demand, never preloaded as one game-sized buffer.
export class GameFiles {
  constructor(files, { identity, convertedMovie } = {}) {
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
    this.index = new Map();
    this.qualifiedIndex = new Map();
    this.looseIndex = new Map();
    this.archiveIndex = new Map();
    this.archiveQualifiedIndex = new Map();
    this.width = 1280;
    this.height = 720;
    this.title = 'CatSystem2';
  }
  static async fromHTTP(manifestURL) {
    const response = await fetch(manifestURL);
    if (!response.ok) throw new Error(`Game manifest: HTTP ${response.status}`);
    const manifest = await response.json(),
      base = new URL(manifestURL, location.href);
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
    const isPatchPath = (path) => /(^|\/)patch\//i.test(path),
      pathDepth = (path) => resourcePath(path).split('/').length - 1,
      ordered = resolveGameRootEntries([...this.input]).sort(
        ([a], [b]) =>
          Number(isPatchPath(a)) - Number(isPatchPath(b)) ||
          pathDepth(a) - pathDepth(b) ||
          a.toLowerCase().localeCompare(b.toLowerCase()),
      );
    this.archives = [];
    const nativeArchives = new Map(),
      nativeLoose = new Map(),
      nativeLists = new Map(),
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
    const add = (name, hit, patch) => {
      const key = resourcePath(name);
      if (patch || !this.qualifiedIndex.has(key)) this.qualifiedIndex.set(key, hit);
    };
    let resolvedVCode2;
    const resolveVCode2 = async () => {
      if (resolvedVCode2 !== undefined) return resolvedVCode2;
      let fallbackCode = null;
      for (const [path, file] of ordered) {
        if (!/\.exe$/i.test(path)) continue;
        try {
          const code = readNativeStartupVCode2(await file.read(0, file.size));
          if (!code?.length) continue;
          const isToken = code.every(
            (b) =>
              (b >= 0x30 && b <= 0x39) ||
              (b >= 0x41 && b <= 0x5a) ||
              (b >= 0x61 && b <= 0x7a) ||
              b === 0x2d ||
              b === 0x5f,
          );
          if (isToken) {
            resolvedVCode2 = code;
            return resolvedVCode2;
          }
          fallbackCode ??= code;
        } catch {
          // Non-CatSystem2 or malformed helper executables do not supply V_CODE2.
        }
      }
      resolvedVCode2 = fallbackCode;
      return resolvedVCode2;
    };
    for (const [path, file] of ordered.filter(([p]) => /\.int$/i.test(p))) {
      // Skip non-KIF auxiliary .int files (e.g., Enigma Virtual Box bundles or
      // fan-patch marker files) while still rejecting malformed KIF\0 archives.
      if (file.size < 8) continue;
      let archive;
      try {
        archive = await KIFArchive.open(file, path, { resolveVCode2 });
      } catch (error) {
        if (error?.message === `${path}: expected KIF archive`) continue;
        throw error;
      }
      this.archives.push(archive);
      const patch = isPatchPath(path);
      const logicalArchive = resourcePath(path).replace(/^patch\//i, ''),
        mountedArchive = { name: logicalArchive, entries: new Map() };
      if (patch || !nativeArchives.has(logicalArchive))
        nativeArchives.set(logicalArchive, mountedArchive);
      for (const entry of archive.entries) {
        const key = resourcePath(entry.name).split('/').pop(),
          hit = archive.encrypted
            ? { file: entry.file, offset: 0, size: entry.size, path, archive: true }
            : { file: archive.file, offset: entry.offset, size: entry.size, path, archive: true };
        if (!mountedArchive.entries.has(resourcePath(entry.name)))
          mountedArchive.entries.set(resourcePath(entry.name), hit);
        if (patch || !this.index.has(key)) this.index.set(key, hit);
        if (patch || !this.archiveIndex.has(key)) this.archiveIndex.set(key, hit);
        const archivePath = resourcePath(path).replace(/^patch\//i, '');
        for (const qualified of [
          `${archivePath}/${entry.name}`,
          `${archivePath.replace(/\.int$/i, '')}/${entry.name}`,
        ]) {
          const name = resourcePath(qualified);
          if (patch || !this.archiveQualifiedIndex.has(name))
            this.archiveQualifiedIndex.set(name, hit);
        }
        add(`${archivePath}/${entry.name}`, hit, patch);
        add(`${archivePath.replace(/\.int$/i, '')}/${entry.name}`, hit, patch);
      }
    }
    // Loose patch files override archives; base loose files supply startup.xml, fonts, etc.
    for (const [path, file] of ordered) {
      if (/\.int$/i.test(path)) continue;
      const exact = resourcePath(path);
      if (!this.looseIndex.has(exact)) this.looseIndex.set(exact, file);
      const key = path.split('/').pop().toLowerCase();
      const patch = isPatchPath(path),
        hit = { file, offset: 0, size: file.size, path },
        logicalPath = resourcePath(path).replace(/^patch\//i, '');
      if (patch || !nativeLoose.has(logicalPath)) nativeLoose.set(logicalPath, hit);
      if (!this.index.has(key) || patch) this.index.set(key, hit);
      add(logicalPath, hit, patch);
      const slash = logicalPath.indexOf('/');
      if (slash > 0 && !logicalPath.slice(0, slash).endsWith('.int'))
        add(`${logicalPath.slice(0, slash)}.int${logicalPath.slice(slash)}`, hit, patch);
    }
    for (const [path, file] of ordered.filter(([name]) => /\.lst$/i.test(name))) {
      const list = resourcePath(path),
        text = decodeText(await file.read(0, file.size));
      const rows = [];
      nativeLists.set(list, rows);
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
        rows.push({
          directory: directory ? resourcePath(directory) : '',
          archive: archive ? resourcePath(archive) : '',
        });
        const loosePrefix = directory ? `${resourcePath(directory)}/` : '';
        for (const [name, hit] of [...this.qualifiedIndex])
          if (name.startsWith(loosePrefix) && !/\.int$/i.test(hit.path))
            add(`${list}/${name.slice(loosePrefix.length)}`, hit, false);
        if (!archive) continue;
        const prefix = `${resourcePath(archive)}/`;
        for (const [name, hit] of [...this.qualifiedIndex])
          if (name.startsWith(prefix)) add(`${list}/${name.slice(prefix.length)}`, hit, false);
      }
    }
    if (!this.archives.length && !this.index.has('main.kcs'))
      throw new Error('No CatSystem2 archives or scripts found');
    const overrides = [...nativeArchives.values()]
      .filter((archive) => nativeUpdatePriority(archive.name) !== null)
      .sort((a, b) => nativeUpdatePriority(b.name) - nativeUpdatePriority(a.name));
    this.applyStartup(await this.read('startup.xml'), {
      archives: nativeArchives,
      loose: nativeLoose,
      directories,
      lists: nativeLists,
      overrides,
    });
  }
  withStartup(startup) {
    // A Core can select its startup mounts without changing the shared game index.
    const game = Object.create(this);
    game.width = 800;
    game.height = 600;
    game.title = 'CatSystem2';
    game.qualifiedIndex = new Map(this.qualifiedIndex);
    game.applyStartup(startup, this.nativeSearch);
    return game;
  }
  applyStartup(startup, sources, { narrowEncoding = null } = {}) {
    for (const [name, previous] of this.startupAliases ?? []) {
      if (previous) this.qualifiedIndex.set(name, previous);
      else this.qualifiedIndex.delete(name);
    }
    this.startupAliases = new Map();
    this.nativeResources = undefined;
    this.startupBytes = startup ?? null;
    if (startup) {
      const xml = decodeText(startup),
        tag = (name) => xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, 'i'))?.[1];
      this.width = Number(tag('width')) || 1280;
      this.height = Number(tag('height')) || 720;
      this.title = decodeStartupTitle(startup, narrowEncoding) || tag('title') || this.title;
      if (/^\s*<\?xml/i.test(xml)) {
        const configuration = parseNativeXML(startup),
          dimension = (name, fallback) => {
            const value = findNativeXML(configuration, `SCREEN/${name}`);
            return value ? (parseNativeInteger(value.text) ?? 0) & 65535 : fallback;
          };
        this.width = dimension('v_width', 800);
        this.height = dimension('v_height', 600);
        this.nativeResources = new NativeResources(configuration);
        for (const entry of this.nativeResources.entries) {
          if (!entry.archive || !entry.directory) continue;
          const prefix = `${resourcePath(entry.directory)}/`;
          for (const [name, hit] of [...this.qualifiedIndex])
            if (name.startsWith(prefix) && !/\.int$/i.test(hit.path)) {
              const key = `${resourcePath(entry.archive)}/${name.slice(prefix.length)}`;
              if (!this.qualifiedIndex.has(key) || /^patch\//i.test(hit.path)) {
                if (!this.startupAliases.has(key))
                  this.startupAliases.set(key, this.qualifiedIndex.get(key));
                this.qualifiedIndex.set(key, hit);
              }
            }
        }
      }
    }
    this.nativeSearch = new NativeResourceSearch({
      ...sources,
      mounts: this.nativeResources
        ? this.nativeResources.entries.filter((entry) => entry.archive)
        : [...sources.archives.values()]
            .filter((archive) => nativeUpdatePriority(archive.name) === null)
            .map((archive) => ({ archive: archive.name, directory: '' })),
    });
  }
  applyStartupTitleEncoding(narrowEncoding) {
    if (!this.startupBytes) return;
    const decoded = decodeStartupTitle(this.startupBytes, narrowEncoding);
    if (decoded) this.title = decoded;
  }
  has(name) {
    return !!this.lookup(name);
  }
  lookup(name) {
    const key = resourcePath(name);
    return key.includes('/') ? this.qualifiedIndex.get(key) : this.index.get(key);
  }
  names(extension) {
    return [...this.index.keys()].filter((n) => n.endsWith(`.${extension}`));
  }
  async read(name, readHit) {
    const hit = this.lookup(name);
    if (!hit) return !readHit && this.nativeSearch ? this.readNative(name, 3) : null;
    return readHit ? readHit(hit) : hit.file.read(hit.offset, hit.size);
  }
  async readLoose(name) {
    const file = this.looseIndex.get(resourcePath(name));
    return file ? file.read(0, file.size) : null;
  }
  async readArchive(name) {
    const key = resourcePath(name),
      hit = key.includes('/') ? this.archiveQualifiedIndex.get(key) : this.archiveIndex.get(key);
    return hit ? hit.file.read(hit.offset, hit.size) : null;
  }
  nativeCandidates(name, mode = 3) {
    resourcePath(name);
    if (!this.nativeSearch) throw new Error('Native resource mounts have not been initialized');
    return this.nativeSearch.candidates(name, mode);
  }
  async readNative(name, mode = 3, readHit) {
    const candidate = this.nativeCandidates(name, mode).find((item) => item.hit);
    if (!candidate) return null;
    const { file, offset, size } = candidate.hit;
    return readHit ? readHit(candidate) : file.read(offset, size);
  }
  async require(name) {
    const bytes = await this.read(name);
    if (!bytes) throw new Error(`Missing resource: ${name}`);
    return bytes;
  }
  resolve(name, extensions) {
    if (this.has(name)) return name;
    return extensions.map((e) => `${name}.${e}`).find((n) => this.has(n));
  }
  resolveCategory(name, category) {
    if (!this.nativeResources) return this.has(name) ? name : null;
    const resolved = this.nativeResources.resolve(name, category);
    if (resolved === null) return null;
    if (this.has(resolved)) return resolved;
    return this.nativeSearch?.candidates(resolved, 3).some((item) => item.hit) ? resolved : null;
  }
  async readCategory(name, category) {
    const resolved = this.resolveCategory(name, category);
    if (resolved === null) return null;
    if (this.nativeSearch) {
      const bytes = await this.readNative(resolved, 3);
      if (bytes !== null) return bytes;
    }
    return this.read(resolved);
  }
  async requireCategory(name, category) {
    const bytes = await this.readCategory(name, category);
    if (bytes === null) throw new Error(`Missing ${category} resource: ${name}`);
    return bytes;
  }
  async movieSource(name, canPlayType, stream = null) {
    const hit = stream ? null : this.lookup(name);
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
    const named = this.media?.[path],
      matches = (record) =>
        record?.sourceSize === stream.bytes.length && record.sourceSha256 === stream.sha256,
      converted = stream && !matches(named) ? Object.values(this.media ?? {}).find(matches) : named;
    if (converted) {
      if (
        converted.sourceIdentity !== (await this.fingerprint()) ||
        converted.sourceSize !== (stream?.bytes.length ?? hit.size)
      )
        throw new Error('Movie sidecar source differs from the mounted resource');
      return canPlayType(converted.mime) ? { url: converted.url } : null;
    }
    const extension = name.split('.').at(-1).toLowerCase(),
      mime =
        stream?.mime ??
        {
          mp4: 'video/mp4',
          m4v: 'video/mp4',
          webm: 'video/webm',
          ogv: 'video/ogg',
          wmv: 'video/x-ms-wmv',
          avi: 'video/x-msvideo',
          mpg: 'video/mpeg',
          mpeg: 'video/mpeg',
        }[extension];
    if (!mime || !canPlayType(mime)) return null;
    if (hit && hit.offset === 0 && hit.size === hit.file.size && hit.file.url)
      return { url: hit.file.url };
    return movieBlob(
      new Blob([stream?.bytes ?? (await hit.file.read(hit.offset, hit.size))], { type: mime }),
    );
  }
  async fingerprint() {
    if (this.identity) return this.identity;
    this.identityPromise ||= sourceIdentity(this.input);
    this.identity = await this.identityPromise;
    return this.identity;
  }
}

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

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveGameRootEntries(entries) {
  const hasRootMarkers = entries.some(([path]) => {
    const normalized = resourcePath(path).replace(/^patch\//i, '');
    return (
      normalized === 'startup.xml' ||
      normalized === 'config/startup.xml' ||
      normalized === 'config.int' ||
      normalized === 'kcs.int' ||
      normalized === 'scene.int'
    );
  });
  if (hasRootMarkers) return entries;
  const startupDirs = new Set(),
    archiveDirs = new Set();
  for (const [path] of entries) {
    const normalized = resourcePath(path);
    if (/^(?:patch|backup)\//i.test(normalized)) continue;
    const startupMatch =
      /^(.+)\/config\/startup\.xml$/i.exec(normalized) ?? /^(.+)\/startup\.xml$/i.exec(normalized);
    if (startupMatch && !/(?:^|\/)(?:patch|backup)$/i.test(startupMatch[1]))
      startupDirs.add(startupMatch[1]);
    const archiveMatch = /^(.+)\/[^/]+\.int$/i.exec(normalized);
    if (archiveMatch && !/(?:^|\/)(?:patch|backup)$/i.test(archiveMatch[1]))
      archiveDirs.add(archiveMatch[1]);
  }
  const candidates = [...startupDirs].filter((dir) => archiveDirs.has(dir));
  if (!candidates.length) return entries;
  const minDepth = Math.min(...candidates.map((dir) => dir.split('/').length)),
    shallowest = candidates.filter((dir) => dir.split('/').length === minDepth);
  if (shallowest.length !== 1) return entries;
  const prefix = `${shallowest[0]}/`,
    rebased = [];
  for (const [path, file] of entries) {
    const normalized = resourcePath(path);
    if (!normalized.startsWith(prefix)) continue;
    const parts = path
      .replaceAll('\\', '/')
      .split('/')
      .filter((part) => part && part !== '.');
    rebased.push([parts.slice(minDepth).join('/'), file]);
  }
  return rebased.length ? rebased : entries;
}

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
