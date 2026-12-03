// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { CHECKPOINT_LIMIT } from '../checkpoint.mjs';
import { nativeFileTime } from './file-time.mjs';
import { parseNativeXML } from './xml.mjs';
import { NativeGlobalFile, nativeSaveSlotName } from './persistence.mjs';
/** @typedef {import('../../types/checkpoint.d.ts').GameSaveFileKind} GameSaveFileKind */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveFile} NativeGameSaveFile */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveFileMetadata} NativeGameSaveFileMetadata */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveStatus} NativeGameSaveStatus */
/** @typedef {import('../../types/checkpoint.d.ts').NativeGameSaveExport} NativeGameSaveExport */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileRecord} NativeFileRecord */
/** @typedef {import('../../types/checkpoint.d.ts').NativeFileRecordData} NativeFileRecordData */

const MAX_SAVE_BYTES = 64 * 1024 * 1024;
const MAX_SAVE_FILES = 4096;
const MAX_PREFERENCE_BYTES = 4 * 1024 * 1024;
// Budget for the JS record, its byte array and an array slot, even when empty.
const MAX_SAVE_FILE_RECORDS = MAX_SAVE_BYTES / 256;

/**
 * @param {string} name
 * @returns {GameSaveFileKind | null}
 */
export function gameSaveFileKind(name) {
  if (name === 'setup.xml') return 'preferences';
  const basename = name.slice(name.lastIndexOf('/') + 1);
  if (!basename.startsWith('save') && !basename.startsWith('tmp_save_')) return null;
  if (
    name.length > 4096 ||
    name.includes(':') ||
    Array.from(name).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return null;
  if (basename === 'savegen.dat') return 'index';
  if (basename === 'tmp_save_1.tmp' || basename === 'tmp_save_2.tmp') return 'scratch';
  const match = /^save(-?\d{3,10})\.dat$/.exec(basename);
  if (match && nativeSaveSlotName(Number(match[1])) === basename) return 'slot';
  return null;
}

/** @param {string} name */
const directory = (name) => name.slice(0, name.lastIndexOf('/') + 1);
/**
 * @param {ReadonlyMap<string, NativeFileRecord>} records
 * @returns {Map<string, NativeFileRecord>}
 */
function progressFiles(records) {
  /** @type {Set<string>} */
  const folders = new Set();
  for (const [name] of records) if (gameSaveFileKind(name) === 'slot') folders.add(directory(name));
  if (!folders.size) return new Map();
  // The root index can be shared by multiple slot directories.
  return new Map(
    [...records].filter(
      ([name]) => name === 'setup.xml' || name === 'savegen.dat' || folders.has(directory(name)),
    ),
  );
}

/**
 * @param {Uint8Array} a
 * @param {Uint8Array} b
 * @returns {boolean}
 */
function sameBytes(a, b) {
  return a === b || (a.length === b.length && a.every((value, index) => value === b[index]));
}

/**
 * @param {NativeGameSaveFileMetadata} info
 * @returns {NativeGameSaveFileMetadata}
 */
function fileInfo({ createdMs, accessedMs, modifiedMs, attributes }) {
  if (
    [createdMs, accessedMs, modifiedMs].some((value) => nativeFileTime(value) === null) ||
    !Number.isInteger(attributes) ||
    attributes < 0 ||
    attributes > 0xffffffff
  )
    throw new Error('Invalid native game save file metadata');
  return { createdMs, accessedMs, modifiedMs, attributes };
}

/**
 * @param {ReadonlyMap<string, NativeFileRecord>} records
 * @param {AbortSignal} [signal]
 */
function checkGameSaveBudget(records, signal) {
  if (records.size > MAX_SAVE_FILES) throw new Error('Native game save has too many files');
  let fileBytes = 0,
    expandedBytes = 0;
  for (const [
    name,
    {
      data: { bytes },
    },
  ] of records) {
    signal?.throwIfAborted();
    fileBytes += bytes.length;
    if (fileBytes > MAX_SAVE_BYTES) throw new Error('Native game save exceeds its file budget');
    // The same CSS reader checks the stream against this length during validation.
    const expanded =
      gameSaveFileKind(name) === 'preferences'
        ? bytes.length
        : NativeGlobalFile.declaredFilePayloadLength(bytes);
    if (expanded > MAX_SAVE_BYTES)
      throw new Error('Native game save CSS file exceeds its expanded byte limit');
    expandedBytes += expanded;
    if (expandedBytes > CHECKPOINT_LIMIT)
      throw new Error('Native game save exceeds its combined expanded byte limit');
  }
}

/**
 * @param {string} name
 * @param {Uint8Array} bytes
 * @param {AbortSignal} [signal]
 */
async function validateGameSaveFile(name, bytes, signal) {
  const kind = gameSaveFileKind(name);
  if (kind === 'preferences') {
    signal?.throwIfAborted();
    if (!bytes.length || bytes.length > MAX_PREFERENCE_BYTES)
      throw new Error('Invalid native game save preferences size');
    const document = parseNativeXML(bytes);
    if (document.name !== 'document' || !document.node('GAME') || !document.node('CONFIG'))
      throw new Error('Invalid native game save preferences document');
    return;
  }
  if ((kind !== 'slot' && kind !== 'index') || !bytes.length || bytes.length > MAX_SAVE_BYTES)
    throw new Error('Invalid native game save CSS file');
  const count = await NativeGlobalFile.countFileEntries(bytes, {
    byteLimit: MAX_SAVE_BYTES,
    recordLimit: MAX_SAVE_FILE_RECORDS,
    signal,
  });
  if (kind === 'slot' && count === 0) throw new Error('Native game save slot has no CSS records');
}

/**
 * @param {string} name
 * @param {Uint8Array} bytes
 * @param {AbortSignal} [signal]
 * @returns {Promise<boolean>}
 */
async function validGameSaveFile(name, bytes, signal) {
  try {
    await validateGameSaveFile(name, bytes, signal);
    return true;
  } catch {
    signal?.throwIfAborted();
    return false;
  }
}

/**
 * @param {readonly NativeGameSaveFile[]} files
 * @param {(name: string) => string} normalize
 * @param {AbortSignal} [signal]
 * @param {ReadonlyMap<string | number, import('../../types/checkpoint.d.ts').SaveRecord<NativeFileRecordData>>} [localRecords]
 * @returns {Promise<Map<string, NativeFileRecord>>}
 */
export async function selectedGameSave(files, normalize, signal, localRecords) {
  signal?.throwIfAborted();
  if (!Array.isArray(files) || !files.length || files.length > MAX_SAVE_FILES)
    throw new Error('Invalid native game save file set');
  /** @type {Map<string, NativeFileRecord>} */
  const records = new Map();
  let total = 0;
  for (const { path, bytes, ...info } of files) {
    const kind = typeof path === 'string' ? gameSaveFileKind(path) : null;
    if (
      typeof path !== 'string' ||
      normalize(path) !== path ||
      (kind !== 'slot' && kind !== 'index' && kind !== 'preferences') ||
      records.has(path) ||
      !(bytes instanceof Uint8Array) ||
      !bytes.length ||
      bytes.length > MAX_SAVE_BYTES - total
    )
      throw new Error('Invalid native game save file');
    total += bytes.length;
    records.set(path, { ...fileInfo(info), slot: path, data: { bytes: new Uint8Array(bytes) } });
  }
  if (progressFiles(records).size !== records.size)
    throw new Error('Native game save requires a loadable slot and its own index files');
  checkGameSaveBudget(records, signal);
  for (const [name, record] of records) {
    signal?.throwIfAborted();
    await validateGameSaveFile(name, record.data.bytes, signal);
  }
  // A slot-only selection does not reset the account's existing preferences.
  // Copy into this Launch's isolated view; later writes never mutate the base.
  const local = localRecords?.get('setup.xml');
  if (
    !records.has('setup.xml') &&
    local &&
    (await validGameSaveFile('setup.xml', local.data.bytes, signal))
  )
    records.set('setup.xml', /** @type {NativeFileRecord} */ (local));
  checkGameSaveBudget(records, signal);
  return records;
}

// Selecting a Retrom version starts an isolated file view for this Launch.
// The account's ordinary IndexedDB files remain the base for fresh launches.
export class NativeGameSaveView {
  /** @param {ReadonlyMap<string, NativeFileRecord>} records */
  constructor(records) {
    /** @type {Map<string, NativeFileRecord>} */
    this.records = new Map(records);
  }
  /**
   * @param {string} name
   * @returns {NativeFileRecord | undefined}
   */
  get(name) {
    return this.records.get(name);
  }
  /**
   * @param {string} name
   * @param {NativeFileRecordData} data
   * @param {NativeGameSaveFileMetadata} info
   * @returns {NativeFileRecord}
   */
  put(name, data, info) {
    const record = { ...info, slot: name, data };
    this.records.set(name, record);
    return record;
  }
  /** @param {string} name */
  delete(name) {
    this.records.delete(name);
  }
  /**
   * @param {string} from
   * @param {string} to
   * @returns {boolean}
   */
  move(from, to) {
    const record = this.get(from);
    if (!record || this.get(to)) return false;
    this.records.set(to, { ...record, slot: to });
    this.records.delete(from);
    return true;
  }
}

export class NativeGameSaveProgress {
  /** @type {Map<string, NativeFileRecord>} */
  #valid;
  /** @type {Map<string, NativeFileRecord>} */
  #files;
  #revision = 0;
  #slotRevision = 0;

  /** @param {Map<string, NativeFileRecord>} records */
  constructor(records) {
    this.#valid = records;
    this.#files = progressFiles(records);
  }
  /**
   * @param {ReadonlyMap<string | number, import('../../types/checkpoint.d.ts').SaveRecord<NativeFileRecordData>>} records
   * @param {AbortSignal} [signal]
   * @returns {Promise<NativeGameSaveProgress>}
   */
  static async fromLocal(records, signal) {
    /** @type {Map<string, NativeFileRecord>} */
    const valid = new Map();
    for (const [name, record] of records) {
      if (typeof name !== 'string' || !gameSaveFileKind(name)) continue;
      if (await validGameSaveFile(name, record.data.bytes, signal))
        valid.set(name, /** @type {NativeFileRecord} */ (record));
      signal?.throwIfAborted();
    }
    signal?.throwIfAborted();
    return new NativeGameSaveProgress(valid);
  }
  /**
   * @param {string} name
   * @param {Uint8Array} bytes
   * @returns {Promise<boolean>}
   */
  async accepts(name, bytes) {
    const old = this.#valid.get(name)?.data.bytes;
    return (old && sameBytes(old, bytes)) || (await validGameSaveFile(name, bytes));
  }
  /**
   * @param {readonly [string, NativeFileRecord | null][]} changes
   * @param {boolean} [ignoreAutomaticTime]
   */
  committed(changes, ignoreAutomaticTime = false) {
    for (const [name, record] of changes)
      if (record) this.#valid.set(name, record);
      else this.#valid.delete(name);
    const next = progressFiles(this.#valid);
    /**
     * @param {NativeFileRecord} record
     * @param {NativeFileRecord | undefined} prior
     */
    const changed = (record, prior) =>
      record !== prior &&
      (!prior ||
        record.attributes !== prior.attributes ||
        record.createdMs !== prior.createdMs ||
        record.accessedMs !== prior.accessedMs ||
        (!ignoreAutomaticTime && record.modifiedMs !== prior.modifiedMs) ||
        !sameBytes(record.data.bytes, prior.data.bytes));
    if (
      next.size !== this.#files.size ||
      [...next].some(([name, record]) => changed(record, this.#files.get(name)))
    ) {
      this.#revision++;
      const slotChanged =
        [...next].some(
          ([name, record]) =>
            gameSaveFileKind(name) === 'slot' && changed(record, this.#files.get(name)),
        ) ||
        [...this.#files.keys()].some(
          (name) => gameSaveFileKind(name) === 'slot' && !next.has(name),
        );
      if (slotChanged) this.#slotRevision++;
    }
    this.#files = next;
  }
  /** @returns {NativeGameSaveStatus} */
  status() {
    return {
      progress: this.#files.size > 0,
      revision: String(this.#revision),
      slotRevision: String(this.#slotRevision),
    };
  }
  /**
   * @param {AbortSignal} [signal]
   * @returns {NativeGameSaveExport | null}
   */
  export(signal) {
    signal?.throwIfAborted();
    if (!this.#files.size) return null;
    checkGameSaveBudget(this.#files, signal);
    const files = [...this.#files]
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([path, record]) => ({ path, bytes: record.data.bytes.slice(), ...fileInfo(record) }));
    return { files, revision: String(this.#revision) };
  }
}
