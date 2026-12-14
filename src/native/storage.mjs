// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { SaveStore } from '../saves.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { nativeABI } from './abi/index.mjs';
import {
  nativeDataArgument,
  nativeDataCString,
  nativeDataFormat,
  nativeDataMapped,
} from './data-text.mjs';
import {
  gameSaveFileKind,
  NativeGameSaveProgress,
  NativeGameSaveView,
  selectedGameSave,
} from './game-save.mjs';
/** @typedef {import('../../types/files.d.ts').FileHit} FileHit */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveFile} NativeGameSaveFile */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveStatus} NativeGameSaveStatus */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveExport} NativeGameSaveExport */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveFileMetadata} NativeGameSaveFileMetadata */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileMetadata} NativeFileMetadata */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileTimes} NativeFileTimes */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileRecordData} NativeFileRecordData */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileRecord} NativeFileRecord */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileListEntry} NativeFileListEntry */
/** @typedef {import('../../types/checkpoint.d.ts').NativeDiskSpace} NativeDiskSpace */
/** @typedef {import('../../types/checkpoint.d.ts').SaveCompanion} SaveCompanion */
/** @typedef {import('../../types/checkpoint.d.ts').SaveRecord} SaveRecord */
/** @typedef {import('../../types/checkpoint.d.ts').ToolbarQuickSaveRequest} ToolbarQuickSaveRequest */
/** @typedef {import('../../types/engine.d.ts').ReclaimStorageCallback} ReclaimStorageCallback */
/** @typedef {import('../../types/engine.d.ts').NativeVMMachine} NativeVMMachine */
/** @typedef {import('../../types/engine.d.ts').NativeVMFormatServices} NativeVMFormatServices */
/** @typedef {import('../../types/engine.d.ts').NativeReply} NativeReply */
/** @typedef {import('../files.mjs').GameFiles} GameFiles */

/** @typedef {import('../../types/handles.d.ts').NativeOpenFile} NativeOpenFile */
/** @typedef {Pick<import('./handles.mjs').NativeHandles, 'records' | 'add' | 'get' | 'release'>} NativeFileHandles */
/** @typedef {Partial<NativeVMFormatServices> & { files?: NativeFileAccess; profile?: string }} NativeFileServices */

const toolbarQuickSaveSlot = 'toolbar-quick-save';

/**
 * @param {string} name
 * @returns {string}
 */
function path(name) {
  if (typeof name !== 'string' || name.includes('\0')) throw new Error('Invalid native file name');
  const normalized = name.replaceAll('\\', '/').replace(/^c:\/catsystem2-web(?:\/|$)/i, '');
  if (normalized.startsWith('/') || /^[a-z]:/i.test(normalized))
    throw new Error('Native file path escapes the virtual game directory');
  /** @type {string[]} */
  const parts = [];
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) throw new Error('Native file path escapes the virtual game directory');
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/').toLowerCase();
}

/** @param {unknown} error */
const isQuotaError = (error) =>
  Boolean(
    error && typeof error === 'object' && 'name' in error && error.name === 'QuotaExceededError',
  );

// Native writes have their own per-game namespace in the browser's persistent
// store. Mounted SDK/game inputs remain read-only.
export class NativeFileStorage {
  /** @type {ToolbarQuickSaveRequest | null} */
  #quickSave = null;
  /** @type {NativeGameSaveProgress | null} */
  #gameSave = null;
  /** @type {NativeGameSaveView | null} */
  #selectedSave = null;
  #preparingGameSave = false;
  #gameSaveWrites = 0;
  /** @type {ReclaimStorageCallback | null} */
  #reclaimStorage = null;

  /**
   * @param {GameFiles} game
   * @param {string} namespace
   * @param {string} [database]
   * @param {{ reclaimStorage?: ReclaimStorageCallback | null }} [options]
   */
  constructor(game, namespace, database, { reclaimStorage = null } = {}) {
    this.game = game;
    this.#reclaimStorage = typeof reclaimStorage === 'function' ? reclaimStorage : null;
    /** @type {SaveStore<NativeFileRecordData>} */
    this.store = new SaveStore(`${namespace}:native-files`, database);
    /** @type {SaveStore<{ bytes: Uint8Array }>} */
    this.platformStore = new SaveStore(`${namespace}:native-platform`, database);
  }
  async open() {
    const results = await Promise.allSettled([this.store.open(), this.platformStore.open()]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) {
      this.close();
      throw failed.reason;
    }
  }
  /**
   * @param {readonly NativeGameSaveFile[] | null} files
   * @param {{ signal?: AbortSignal }} [options]
   */
  async prepareGameSave(files, { signal } = {}) {
    signal?.throwIfAborted();
    if (this.#preparingGameSave || this.#gameSave)
      throw new Error('Native game save files are already configured');
    this.#preparingGameSave = true;
    try {
      if (files === null)
        this.#gameSave = await NativeGameSaveProgress.fromLocal(this.store.records, signal);
      else {
        const selected = await selectedGameSave(files, path, signal, this.store.records);
        signal?.throwIfAborted();
        this.#selectedSave = new NativeGameSaveView(selected);
        this.#gameSave = new NativeGameSaveProgress(selected);
      }
    } finally {
      this.#preparingGameSave = false;
    }
  }
  get gameSaveEnabled() {
    return this.#gameSave !== null;
  }
  /** @returns {NativeGameSaveStatus} */
  gameSaveStatus() {
    /** @type {NativeGameSaveStatus} */
    const status = this.#gameSave?.status() ?? {
      progress: false,
      revision: '0',
      slotRevision: '0',
    };
    if (this.#gameSaveWrites || this.#preparingGameSave) status.busy = true;
    return status;
  }
  /**
   * @template T
   * @param {readonly string[]} names
   * @param {() => Promise<T>} write
   * @returns {Promise<T>}
   */
  withGameSaveWrite(names, write) {
    if (!this.#gameSave || !names.some((name) => this.#tracks(path(name)))) return write();
    return this.#pendingGameSaveWrite(write);
  }
  /**
   * @template T
   * @param {() => Promise<T>} write
   * @returns {Promise<T>}
   */
  async #pendingGameSaveWrite(write) {
    this.#gameSaveWrites++;
    try {
      return await write();
    } finally {
      this.#gameSaveWrites--;
    }
  }
  /**
   * @param {{ signal?: AbortSignal }} [options]
   * @returns {NativeGameSaveExport | null}
   */
  exportGameSave({ signal } = {}) {
    signal?.throwIfAborted();
    if (this.#gameSaveWrites || this.#preparingGameSave)
      throw new Error('Native game save files are still being committed');
    return this.#gameSave?.export(signal) ?? null;
  }
  /**
   * @param {string} name
   * @returns {SaveStore<NativeFileRecordData> | NativeGameSaveView}
   */
  #files(name) {
    return this.#selectedSave && gameSaveFileKind(name) ? this.#selectedSave : this.store;
  }
  /**
   * @param {string} name
   * @returns {boolean}
   */
  #tracks(name) {
    if (!this.#gameSave) return false;
    const kind = gameSaveFileKind(name);
    return kind === 'slot' || kind === 'index' || kind === 'preferences';
  }
  /**
   * @template T
   * @param {SaveStore<NativeFileRecordData> | SaveStore<{ bytes: Uint8Array }> | NativeGameSaveView} files
   * @param {number | undefined} byteLength
   * @param {() => Promise<T> | T} action
   * @returns {Promise<T>}
   */
  async #withQuotaReclaim(files, byteLength, action) {
    try {
      return await action();
    } catch (error) {
      if (
        (files !== this.store && files !== this.platformStore) ||
        !this.#reclaimStorage ||
        !isQuotaError(error)
      )
        throw error;
      const targetBytes = Math.max(32 * 1024 * 1024, (byteLength ?? 0) * 2);
      try {
        await this.#reclaimStorage({ targetBytes });
      } catch {
        throw error;
      }
      return await action();
    }
  }
  /**
   * @param {SaveStore<NativeFileRecordData> | NativeGameSaveView} files
   * @param {string} name
   * @param {NativeFileRecordData} data
   * @param {NativeGameSaveFileMetadata} info
   * @param {SaveCompanion} [companion]
   * @returns {Promise<NativeFileRecord>}
   */
  async #putRecord(files, name, data, info, companion) {
    return this.#withQuotaReclaim(
      files,
      data?.bytes?.length,
      async () =>
        /** @type {NativeFileRecord} */ (
          files instanceof NativeGameSaveView
            ? files.put(name, data, info)
            : await files.put(name, data, info, companion)
        ),
    );
  }
  /**
   * @param {string} name
   * @param {NativeFileRecordData} data
   * @param {NativeGameSaveFileMetadata} info
   * @param {SaveCompanion} [companion]
   * @param {boolean} [ignoreAutomaticTime]
   * @returns {Promise<NativeFileRecord>}
   */
  async #put(name, data, info, companion, ignoreAutomaticTime = false) {
    const files = this.#files(name);
    if (!this.#tracks(name)) return this.#putRecord(files, name, data, info, companion);
    const gameSave = /** @type {NativeGameSaveProgress} */ (this.#gameSave);
    this.#gameSaveWrites++;
    try {
      const record = await this.#putRecord(files, name, data, info, companion);
      const valid = await gameSave.accepts(name, data.bytes);
      if (files.get(name) === record)
        gameSave.committed([[name, valid ? record : null]], ignoreAutomaticTime);
      return record;
    } finally {
      this.#gameSaveWrites--;
    }
  }
  /** @returns {Generator<[string, NativeFileRecord]>} */
  *savedEntries() {
    for (const [name, record] of this.store.records)
      if (typeof name === 'string' && this.#files(name) === this.store)
        yield [name, /** @type {NativeFileRecord} */ (record)];
    if (this.#selectedSave) yield* this.#selectedSave.records;
  }
  /**
   * @param {string} name
   * @returns {boolean}
   */
  hasSaved(name) {
    const key = path(name);
    return !!this.#files(key).get(key);
  }
  /**
   * @param {string} name
   * @returns {string}
   */
  platformKey(name) {
    if (typeof name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(name))
      throw new TypeError('Native platform state requires a component key');
    return name;
  }
  /**
   * @param {string} name
   * @returns {Promise<Uint8Array | null>}
   */
  async readPlatform(name) {
    const record = this.platformStore.get(this.platformKey(name));
    return record ? record.data.bytes.slice() : null;
  }
  /**
   * @param {string} name
   * @param {Uint8Array} bytes
   * @returns {Promise<boolean>}
   */
  async writePlatform(name, bytes) {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('Native platform state requires bytes');
    await this.#withQuotaReclaim(this.platformStore, bytes.length, () =>
      this.platformStore.put(this.platformKey(name), { bytes: bytes.slice() }, {}),
    );
    return true;
  }
  /**
   * @param {string} key
   * @param {FileHit | null | undefined} rawHit
   * @returns {FileHit | null}
   */
  #resolveMountedHit(key, rawHit) {
    const saveFile = gameSaveFileKind(key) !== null;
    if (rawHit) {
      if (rawHit.archive) {
        if (!saveFile) return rawHit;
      } else if (key.includes('/') || typeof rawHit.path !== 'string') {
        return rawHit;
      } else if (path(rawHit.path).replace(/^patch\//, '') === key) {
        return rawHit;
      }
    }
    if (key.includes('/')) return null;
    // Bare virtual-root paths must not resolve through GameFiles' flat basename
    // index into loose files stored in unrelated subdirectories (e.g. bonus
    // save folders). Check exact root entries and, for non-saves, archives.
    for (const overlay of this.game.overlayGames ?? []) {
      const exact = overlay.qualifiedIndex?.get(key);
      if (exact && !exact.archive) return exact;
    }
    if (!saveFile) {
      for (const overlay of this.game.overlayGames ?? []) {
        const candidate = overlay.nativeCandidates?.(key, 2).find((entry) => entry.hit);
        if (candidate?.hit) return candidate.hit;
      }
    }
    const exact = this.game.qualifiedIndex?.get(key);
    if (
      exact &&
      !exact.archive &&
      typeof exact.path === 'string' &&
      /^patch[\\/]/i.test(exact.path)
    )
      return exact;
    if (!saveFile) {
      const archived = this.game.archiveIndex?.get(key);
      if (archived) return archived;
    }
    return exact && !exact.archive ? exact : null;
  }
  /**
   * @param {string} key
   * @returns {FileHit | null}
   */
  #mountedHit(key) {
    if (typeof this.game.lookup !== 'function') return null;
    return this.#resolveMountedHit(key, this.game.lookup(key));
  }
  /**
   * @param {string} name
   * @returns {boolean}
   */
  has(name) {
    // Same saved-file / mounted-input namespace as read(), without reading
    // file contents or mistaking a missing timestamp for file absence.
    const key = path(name);
    return !!this.#files(key).get(key) || !!this.#mountedHit(key);
  }
  /**
   * @param {string} name
   * @returns {number | null}
   */
  size(name) {
    // Same saved-first lookup as read/has. A missing timestamp says nothing
    // about existence; null alone represents an absent file.
    const key = path(name),
      saved = this.#files(key).get(key),
      hit = saved ? null : this.#mountedHit(key);
    if (!saved && !hit) return null;
    const size = saved ? saved.data.bytes.length : /** @type {FileHit} */ (hit).size;
    if (!Number.isSafeInteger(size) || size < 0)
      throw new Error('Native file metadata has an invalid length');
    return size;
  }
  /**
   * @param {string} name
   * @param {(hit: FileHit) => Promise<Uint8Array | null>} [readHit]
   * @returns {Promise<Uint8Array | null>}
   */
  async read(name, readHit) {
    const key = path(name),
      saved = this.#files(key).get(key);
    if (saved) return saved.data.bytes.slice();
    if (typeof this.game.lookup === 'function') {
      const rawHit = this.game.lookup(key),
        hit = this.#resolveMountedHit(key, rawHit);
      if (hit !== (rawHit ?? null)) {
        if (!hit) return null;
        return readHit ? readHit(hit) : hit.file.read(hit.offset, hit.size);
      }
    }
    return readHit ? this.game.read(key, readHit) : this.game.read(key);
  }
  /**
   * @param {string} name
   * @returns {FileHit | null | undefined}
   */
  mountedHit(name) {
    const key = path(name);
    // A saved file wins the same path and is never a preparation source.
    return this.#files(key).get(key) ? undefined : this.#mountedHit(key);
  }
  /**
   * @param {string} name
   * @returns {Promise<Uint8Array | null>}
   */
  async readSaved(name) {
    const key = path(name),
      saved = this.#files(key).get(key);
    return saved ? saved.data.bytes.slice() : null;
  }
  get toolbarQuickSavePending() {
    return !!this.#quickSave?.stillAtStoryPoint();
  }
  pruneToolbarQuickSave() {
    if (this.#quickSave && !this.#quickSave.stillAtStoryPoint()) this.#quickSave = null;
  }
  /**
   * @param {ToolbarQuickSaveRequest} request
   * @returns {() => void}
   */
  armToolbarQuickSave(request) {
    this.#quickSave = request;
    return () => {
      if (this.#quickSave === request) this.#quickSave = null;
    };
  }
  /**
   * @param {SaveStore} saves
   * @returns {Promise<Uint8Array | null>}
   */
  async readToolbarQuickSave(saves) {
    /** @type {Uint8Array | null} */
    let checkpoint = null;
    await saves.request('readonly', (store) => {
      const owner = store.get(`${saves.namespace}:${toolbarQuickSaveSlot}`);
      owner.onsuccess = () => {
        const saved = owner.result,
          reference = saved?.nativeSave;
        if (
          saved?.namespace !== saves.namespace ||
          typeof reference?.slot !== 'string' ||
          typeof reference.revision !== 'string'
        )
          return;
        const file = store.get(`${this.store.namespace}:${reference.slot}`);
        file.onsuccess = () => {
          if (
            file.result?.namespace === this.store.namespace &&
            file.result.data?.quickSaveRevision === reference.revision
          )
            checkpoint = saved.data;
        };
      };
      return owner;
    });
    return checkpoint;
  }
  /**
   * @param {string} name
   * @param {Uint8Array} bytes
   * @param {{ updateModified?: boolean }} [options]
   * @param {object | null} [nativeSaveWriter]
   * @returns {Promise<boolean>}
   */
  async write(name, bytes, { updateModified = true } = {}, nativeSaveWriter = null) {
    const key = path(name),
      files = this.#files(key),
      previous = files.get(key),
      now = Date.now();
    const pending = this.#quickSave;
    /** @type {SaveCompanion | undefined} */
    let companion;
    /** @type {string | undefined} */
    let revision;
    if (pending && files === this.store && nativeSaveWriter === pending.writer && updateModified) {
      const match = /(?:^|\/)save(\d+)\.dat$/.exec(key),
        slot = match && Number(match[1]);
      if (!pending.stillAtStoryPoint()) this.#quickSave = null;
      else if (slot !== null && slot >= pending.firstSlot && slot < pending.endSlot) {
        this.#quickSave = null;
        revision = crypto.randomUUID();
        companion = {
          store: pending.saves,
          slot: toolbarQuickSaveSlot,
          data: pending.checkpoint,
          info: { nativeSave: { slot: key, revision } },
        };
      }
    }
    if ((previous?.attributes ?? 0) & 1) return false;
    /** @type {NativeFileRecordData} */
    const data = { bytes: bytes.slice() },
      /** @type {NativeGameSaveFileMetadata} */
      info = {
        createdMs: previous?.createdMs ?? now,
        accessedMs: previous?.accessedMs ?? now,
        modifiedMs: updateModified || !previous ? now : (previous.modifiedMs ?? now),
        attributes: previous?.attributes ?? 0x80,
      };
    if (companion) data.quickSaveRevision = revision;
    try {
      await this.#put(key, data, info, companion, true);
    } catch (error) {
      if (!companion || !pending) throw error;
      pending.failed(error);
      return false;
    }
    return true;
  }
  /**
   * @param {string} name
   * @returns {Promise<boolean>}
   */
  async remove(name) {
    const key = path(name);
    const files = this.#files(key),
      record = files.get(key);
    if (!record || (record.attributes ?? 0) & 1) return false;
    const tracked = this.#tracks(key);
    if (tracked) this.#gameSaveWrites++;
    try {
      await files.delete(key);
      if (tracked && !files.get(key)) this.#gameSave?.committed([[key, null]]);
      return true;
    } finally {
      if (tracked) this.#gameSaveWrites--;
    }
  }
  /**
   * @param {string} from
   * @param {string} to
   * @param {boolean} [failIfExists]
   * @returns {Promise<boolean>}
   */
  async copy(from, to, failIfExists = true) {
    return this.withGameSaveWrite([to], async () => {
      const input = await this.read(from);
      if (input === null || (failIfExists && (await this.read(to)) !== null)) return false;
      const key = path(to);
      if ((this.#files(key).get(key)?.attributes ?? 0) & 1) return false;
      const info = await this.stat(from),
        now = Date.now();
      await this.#put(
        key,
        { bytes: input.slice() },
        {
          createdMs: now,
          accessedMs: now,
          modifiedMs: info?.modifiedMs ?? now,
          attributes: info?.attributes ?? 0x80,
        },
      );
      return true;
    });
  }
  /**
   * @param {string} from
   * @param {string} to
   * @returns {Promise<boolean>}
   */
  async move(from, to) {
    const a = path(from),
      b = path(to),
      files = this.#files(a);
    if (files !== this.#files(b)) return false;
    return this.withGameSaveWrite([a, b], async () => {
      if ((await this.read(b)) !== null) return false;
      const trackFrom = this.#tracks(a),
        trackTo = this.#tracks(b),
        moveBytes = files.get(a)?.data?.bytes?.length,
        moved = () => this.#withQuotaReclaim(files, moveBytes, () => files.move(a, b));
      if (!trackFrom && !trackTo) return moved();
      if (!(await moved())) return false;
      const gameSave = /** @type {NativeGameSaveProgress} */ (this.#gameSave);
      const record = /** @type {NativeFileRecord | undefined} */ (files.get(b)),
        valid = trackTo && record && (await gameSave.accepts(b, record.data.bytes));
      /** @type {[string, NativeFileRecord | null][]} */
      const changes = [];
      if (trackFrom && !files.get(a)) changes.push([a, null]);
      if (trackTo && files.get(b) === record) changes.push([b, valid ? record : null]);
      if (changes.length) gameSave.committed(changes);
      return true;
    });
  }
  /** @returns {Promise<NativeDiskSpace | null>} */
  async diskSpace() {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    try {
      const { quota, usage } = await navigator.storage.estimate();
      if (
        typeof quota !== 'number' ||
        typeof usage !== 'number' ||
        !Number.isFinite(quota) ||
        !Number.isFinite(usage)
      )
        return null;
      const totalBytes = Math.floor(quota),
        freeBytes = Math.max(0, Math.floor(quota - usage));
      return { availableBytes: freeBytes, totalBytes, freeBytes, estimated: true };
    } catch {
      return null;
    }
  }
  /** @returns {Promise<NativeFileListEntry[]>} */
  async list() {
    /** @type {Map<string, NativeFileListEntry>} */
    const entries = new Map();
    for (const [name, record] of this.savedEntries())
      entries.set(name, {
        name,
        size: record.data.bytes.length,
        createdMs: record.createdMs,
        accessedMs: record.accessedMs,
        modifiedMs: record.modifiedMs,
        attributes: record.attributes,
      });
    for (const [name, file] of this.game.looseIndex ?? [])
      if (!entries.has(name))
        entries.set(name, { name, size: file.size, modifiedMs: file.modifiedMs });
    return [...entries.values()];
  }
  /**
   * @param {string} name
   * @returns {Promise<NativeFileMetadata | null>}
   */
  async stat(name) {
    const key = path(name),
      saved = this.#files(key).get(key);
    if (saved)
      return {
        createdMs: saved.createdMs,
        accessedMs: saved.accessedMs,
        modifiedMs: /** @type {number} */ (saved.modifiedMs),
        attributes: saved.attributes,
      };
    const hit = this.#mountedHit(key);
    return hit?.file.modifiedMs === undefined ? null : { modifiedMs: hit.file.modifiedMs };
  }
  /**
   * @param {string} name
   * @param {NativeFileTimes} times
   * @returns {Promise<boolean>}
   */
  async setTimes(name, times) {
    const key = path(name),
      saved = this.#files(key).get(key);
    if (!saved) return false;
    for (const [field, value] of Object.entries(times))
      if (
        !['createdMs', 'accessedMs', 'modifiedMs'].includes(field) ||
        !Number.isSafeInteger(value)
      )
        throw new Error('Invalid native file timestamp');
    await this.#put(key, saved.data, {
      createdMs: /** @type {number} */ (saved.createdMs),
      accessedMs: /** @type {number} */ (saved.accessedMs),
      modifiedMs: /** @type {number} */ (saved.modifiedMs),
      attributes: /** @type {number} */ (saved.attributes),
      ...times,
    });
    return true;
  }
  /**
   * @param {string} name
   * @param {number} attributes
   * @returns {Promise<boolean>}
   */
  async setAttributes(name, attributes) {
    const key = path(name),
      saved = this.#files(key).get(key);
    if (!saved) return false;
    await this.#put(key, saved.data, {
      createdMs: /** @type {number} */ (saved.createdMs),
      accessedMs: /** @type {number} */ (saved.accessedMs),
      modifiedMs: /** @type {number} */ (saved.modifiedMs),
      attributes: attributes >>> 0,
    });
    return true;
  }
  close() {
    this.#quickSave = null;
    this.store.close();
    this.platformStore.close();
  }
}

export class NativeFileAccess {
  /**
   * @param {NativeFileStorage} storage
   * @param {() => NativeFileHandles} handles
   */
  constructor(storage, handles) {
    this.storage = storage;
    this.handles = handles;
  }
  /**
   * @param {string} name
   * @param {string | Uint8Array} mode
   * @param {{ defaultReadOnly?: boolean }} [options]
   * @returns {Promise<number>}
   */
  async open(name, mode, { defaultReadOnly = false } = {}) {
    // Native 0x1D scans for the first lowercase r/w; '+' and 'a' do not
    // implement CRT fopen modes. The ABI selects the access for other modes.
    const first =
        mode instanceof Uint8Array
          ? String.fromCharCode(mode.find((byte) => byte === 114 || byte === 119) ?? 0)
          : /[rw]/.exec(mode)?.[0],
      writable = first === 'w' || (!defaultReadOnly && first !== 'r'),
      readable = first !== 'w';
    const bytes = first === 'w' ? new Uint8Array() : await this.storage.read(name);
    if (bytes === null) return 0;
    return this.handles().add('file', {
      name,
      bytes,
      position: 0,
      readable,
      writable,
      dirty: first === 'w',
    });
  }
  /**
   * @param {number} handle
   * @param {number} count
   * @param {(bytes: Uint8Array) => void} [consume]
   * @returns {Uint8Array | null}
   */
  read(handle, count, consume) {
    if (!handle) return null;
    const file = this.handles().get(handle, 'file');
    if (!file.readable) return null;
    const bytes = file.bytes.slice(file.position, file.position + count);
    consume?.(bytes);
    file.position += bytes.length;
    return bytes;
  }
  /**
   * @param {number} handle
   * @param {Uint8Array} bytes
   * @returns {number}
   */
  write(handle, bytes) {
    if (!handle) return -1;
    const file = this.handles().get(handle, 'file');
    if (!file.writable) return -1;
    const output = new Uint8Array(Math.max(file.bytes.length, file.position + bytes.length));
    output.set(file.bytes);
    output.set(bytes, file.position);
    file.bytes = output;
    file.position += bytes.length;
    file.dirty = true;
    return bytes.length;
  }
  /** @param {number} handle */
  async close(handle) {
    if (!handle) return;
    const file = this.handles().get(handle, 'file');
    if (file.dirty) await this.storage.write(file.name, file.bytes);
    this.handles().release(handle, 'file');
  }
  async flushAll() {
    for (const [id, record] of this.handles().records) {
      if (record.type !== 'file') continue;
      const file = this.handles().get(id, 'file');
      if (!file.dirty) continue;
      if (!(await this.storage.write(file.name, file.bytes)))
        throw new Error(`Native file write failed: ${file.name}`);
      file.dirty = false;
    }
  }
  /** @param {{ flush?: boolean }} [options] */
  async closeAll({ flush = true } = {}) {
    /** @type {unknown[]} */
    const errors = [];
    for (const [id, record] of [...this.handles().records])
      if (record.type === 'file') {
        try {
          if (flush) await this.close(id);
          else this.handles().release(id, 'file');
        } catch (error) {
          errors.push(error);
        }
      }
    if (errors.length) throw new AggregateError(errors, 'Native file cleanup failed');
  }
}

/**
 * @param {number} id
 * @param {readonly number[]} args
 * @param {NativeVMMachine} machine
 * @param {NativeFileServices} [services]
 * @returns {NativeReply | Promise<NativeReply> | undefined}
 */
export function nativeFiles(id, args, machine, services = {}) {
  const { files, profile } = services;
  if (!(files instanceof NativeFileAccess) || id < 0x1d || id > 0x20) return undefined;
  const behavior = profile ? nativeABI(profile).fileIO : undefined;
  if (!behavior?.rawModeAndBoundedBuffer && id !== 0x1d && id !== 0x20) return undefined;
  const count = [2, 4, 4, 1][id - 0x1d];
  if (args.length !== count)
    throw new Error(`KCS file native 0x${id.toString(16)} expects ${count} arguments`);
  if (id === 0x20) return files.close(args[0]).then(() => nativeReply(2));
  if (id === 0x1e || id === 0x1f) {
    const [address, elementBytes, elements, handle] = args,
      size = Math.imul(elementBytes, elements) >>> 0;
    if (!handle || !nativeDataMapped(machine, address)) return nativeReply(1, 0);
    if (id === 0x1e) {
      const bytes = files.read(handle, size, (data) =>
        machine.bytes(address, data.length).set(data),
      );
      return nativeReply(1, bytes?.length ?? 0);
    }
    return nativeReply(1, Math.max(0, files.write(handle, machine.bytes(address, size))));
  }
  if (!services.format) return undefined;
  const formatServices = /** @type {NativeVMFormatServices} */ (services);
  const name = formatServices.format(args[0], machine),
    mode = behavior?.rawModeAndBoundedBuffer
      ? nativeDataFormat(args, machine, formatServices, 1)
      : formatServices.format(args[1], machine);
  if (mode === null) return nativeReply(1, 0);
  return files
    .open(name, mode, { defaultReadOnly: behavior?.defaultReadOnly })
    .then((handle) => nativeReply(1, handle));
}

/**
 * @param {{
 *   storage: NativeFileStorage;
 *   runtime: {
 *     services: NativeVMFormatServices;
 *     register(
 *       table: import('../../types/abi.d.ts').NativeTableName,
 *       id: number,
 *       handler: (args: readonly number[], machine: NativeVMMachine) => Promise<NativeReply>,
 *     ): void;
 *   };
 * }} world
 */
export function installNativeFormattedFileOutput(world) {
  world.runtime.register('main', 0x237, async (args, machine) => {
    const bytes = nativeDataCString(machine, nativeDataArgument(args, machine, 0)),
      formatted = nativeDataFormat(args, machine, world.runtime.services, 1);
    if (formatted === null) throw new Error('Native file output reads an unmapped format');
    const filename = new TextDecoder('shift_jis').decode(bytes);
    if (!filename || ((await world.storage.stat?.(filename))?.attributes ?? 0) & 1)
      return nativeReply(2);
    const previous = (await world.storage.read(filename)) ?? new Uint8Array(),
      offset = Math.max(0, previous.length - 1),
      output = new Uint8Array(offset + formatted.length + 2);
    output.set(previous.subarray(0, offset));
    output.set(formatted, offset);
    output.set([13, 10], offset + formatted.length);
    await world.storage.write(filename, output);
    return nativeReply(2);
  });
}
