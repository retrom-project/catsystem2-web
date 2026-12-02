// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { checkpointBytes } from './checkpoint.mjs';
/** @typedef {import('../types/checkpoint.d.ts').SaveRecordInfo} SaveRecordInfo */
/** @typedef {import('../types/checkpoint.d.ts').SaveCompanion} SaveCompanion */

/**
 * @template [TData=unknown]
 */
export class SaveStore {
  /**
   * @param {string} namespace
   * @param {string} [database]
   */
  constructor(namespace, database = 'catsystem2-web') {
    this.namespace = namespace;
    this.database = database;
    /** @type {Map<string | number, import('../types/checkpoint.d.ts').SaveRecord<TData>>} */
    this.records = new Map();
    /** @type {IDBDatabase | undefined} */
    this.db = undefined;
  }
  async open() {
    this.db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(this.database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('saves', { keyPath: 'key' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const all = await this.request('readonly', (store) => store.getAll());
    for (const record of all)
      if (record.namespace === this.namespace) this.records.set(record.slot, record);
  }
  /**
   * @template TResult
   * @param {IDBTransactionMode} mode
   * @param {(store: IDBObjectStore) => IDBRequest<TResult>} action
   * @returns {Promise<TResult>}
   */
  request(mode, action) {
    return new Promise((resolve, reject) => {
      const tx = /** @type {IDBDatabase} */ (this.db).transaction('saves', mode);
      /** @type {IDBRequest<TResult>} */
      let request;
      try {
        request = action(tx.objectStore('saves'));
      } catch (error) {
        tx.abort();
        throw error;
      }
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || request.error || new Error('Save transaction aborted'));
      tx.onerror = () => reject(tx.error);
    });
  }
  /**
   * @param {string | number} slot
   * @param {TData} data
   * @param {SaveRecordInfo} info
   * @returns {import('../types/checkpoint.d.ts').SaveRecord<TData>}
   */
  #makeRecord(slot, data, info) {
    const size = checkpointBytes(data);
    if (!size) throw new Error('Save must be nonempty');
    return {
      ...info,
      key: `${this.namespace}:${slot}`,
      namespace: this.namespace,
      slot,
      data,
      date: Date.now(),
    };
  }
  /**
   * @param {string | number} slot
   * @param {TData} data
   * @param {SaveRecordInfo} info
   * @param {SaveCompanion} [companion]
   * @returns {Promise<import('../types/checkpoint.d.ts').SaveRecord<TData>>}
   */
  async put(slot, data, info, companion) {
    const record = this.#makeRecord(slot, data, info);
    if (companion && companion.store.database !== this.database)
      throw new Error('Linked saves require the same database');
    const linked = companion
      ? companion.store.#makeRecord(companion.slot, companion.data, companion.info)
      : undefined;
    await this.request('readwrite', (store) => {
      if (linked) store.put(linked);
      return store.put(record);
    });
    this.records.set(slot, record);
    if (linked && companion) companion.store.records.set(linked.slot, linked);
    return record;
  }
  /**
   * @param {string | number} slot
   * @returns {import('../types/checkpoint.d.ts').SaveRecord<TData> | undefined}
   */
  get(slot) {
    return this.records.get(slot);
  }
  /**
   * @param {string | number} slot
   */
  async delete(slot) {
    await this.request('readwrite', (store) => store.delete(`${this.namespace}:${slot}`));
    this.records.delete(slot);
  }
  /**
   * @param {string | number} from
   * @param {string | number} to
   * @returns {Promise<boolean>}
   */
  async move(from, to) {
    const source = this.get(from);
    if (!source || this.get(to)) return false;
    const next = { ...source, key: `${this.namespace}:${to}`, slot: to };
    await this.request('readwrite', (store) => {
      store.put(next);
      return store.delete(`${this.namespace}:${from}`);
    });
    this.records.delete(from);
    this.records.set(to, next);
    return true;
  }
  /**
   * @param {number} from
   * @param {number} count
   * @returns {number}
   */
  newest(from, count) {
    const latest = [...this.records.values()]
      .filter((r) => typeof r.slot === 'number' && r.slot >= from && r.slot < from + count)
      .sort((a, b) => b.date - a.date)[0]?.slot;
    return typeof latest === 'number' ? latest : -1;
  }
  close() {
    this.db?.close();
  }
}
