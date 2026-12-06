// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { NativeGlobalFile, nativeSavePath, nativeSaveSlotName } from './persistence.mjs';
import { tokenizeNativeFESSoundConfiguration } from './fes-sound-config.mjs';
import { nativeFileTime, nativeSystemTime } from './file-time.mjs';
import { nativeABI } from './abi/index.mjs';
/** @typedef {import('./storage.mjs').NativeFileStorage} NativeFileStorage */

/**
 * @typedef {{ slot: number; time: bigint; exists: boolean }} SaveSlotRow
 * @typedef {{
 *   runtimeID: number;
 *   argumentBytes(token: unknown): Uint8Array;
 *   value(text: string): number;
 *   setGlobal(index: number, value: number): void;
 * }} SaveSlotFESInstance
 * @typedef {{
 *   profile: string;
 *   storage: NativeFileStorage;
 *   objects: {
 *     objects: Map<
 *       number,
 *       { kind: number; context: { contextName?: string; stringBank?: number } }
 *     >;
 *   };
 *   runtime: {
 *     handles: {
 *       get(id: number, type: 'global-file'): NativeGlobalFile;
 *       get(id: number, type: 'string-bank'): { setBytes(index: number, bytes: Uint8Array): void };
 *     };
 *     services?: { localOffsetMinutes?(): number };
 *   };
 * }} SaveSlotWorld
 */

export const NATIVE_FES_SAVE_COMMANDS = Object.freeze([
  'saveexist',
  'datasave',
  'savedelete',
  'saveexchg',
  'savecopy',
  'newsave',
  'saveapend_str',
  'saveget_str',
  'sortsave',
  'sortsave2',
  'saveget_date',
]);
const decoder = new TextDecoder('shift_jis');
// The original partition moves the middle pivot first. Its comparator returns
// zero for both equal and older timestamps, so equal-date ordering is visible.
/**
 * @param {SaveSlotRow[]} rows
 * @param {number} first
 * @param {number} last
 */
function sortSlots(rows, first = 0, last = rows.length - 1) {
  while (first < last) {
    const middle = (first + last) >>> 1,
      pivot = rows[middle];
    rows[middle] = rows[first];
    let position = first;
    for (let index = first + 1; index <= last; index++)
      if (rows[index].time > pivot.time) {
        position++;
        [rows[position], rows[index]] = [rows[index], rows[position]];
      }
    rows[first] = rows[position];
    rows[position] = pivot;
    sortSlots(rows, first, position - 1);
    first = position + 1;
  }
}
/**
 * @param {number} first
 * @param {number} last
 * @returns {number[]}
 */
function slotRange(first, last) {
  const count = Math.max(0, (last | 0) - (first | 0) + 1);
  if (count > 0x1000000) throw new RangeError('Native save slot range exceeds its resource limit');
  return Array.from({ length: count }, (_, index) => (first + index) | 0);
}
export class NativeSaveSlots {
  /** @param {SaveSlotWorld} world */
  constructor(world) {
    this.world = world;
  }
  /**
   * @param {string} command
   * @returns {boolean}
   */
  supports(command) {
    return NATIVE_FES_SAVE_COMMANDS.includes(command);
  }
  /**
   * @template T
   * @param {readonly string[]} names
   * @param {() => Promise<T>} action
   * @returns {Promise<T>}
   */
  #mutate(names, action) {
    const storage = this.world.storage;
    return storage.gameSaveEnabled ? storage.withGameSaveWrite(names, action) : action();
  }
  /**
   * @param {string} name
   * @returns {Promise<boolean>}
   */
  async remove(name) {
    const storage = this.world.storage;
    return this.#mutate([name], async () => {
      if ((await storage.read(name)) === null) return false;
      await storage.setAttributes?.(name, 0x80);
      return storage.remove?.(name) ?? false;
    });
  }
  /**
   * @param {string} name
   * @returns {Promise<NativeGlobalFile | null>}
   */
  async load(name) {
    const bytes = await this.world.storage.read(name);
    if (!bytes) return null;
    try {
      return await NativeGlobalFile.fromFile(
        bytes,
        nativeABI(this.world.profile).globalFile?.growthBytes,
      );
    } catch {
      return null;
    }
  }
  /**
   * @param {string} name
   * @param {NativeGlobalFile} file
   * @param {boolean} [updateModified]
   * @returns {Promise<boolean>}
   */
  async write(name, file, updateModified = true) {
    const storage = this.world.storage;
    return this.#mutate([name], async () => {
      const bytes = await file.file(),
        space = await storage.diskSpace?.(),
        info = await storage.stat?.(name);
      // Browser storage.estimate() is a coarse origin-wide approximation that
      // includes evictable content caches; do not reject writes before trying
      // the actual store (which also handles in-memory views and cache reclaim).
      if (
        (space && !space.estimated && space.availableBytes < bytes.length) ||
        (info?.attributes ?? 0) & 1
      )
        return false;
      try {
        if (!(await storage.write(name, bytes, { updateModified }))) return false;
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'name' in error &&
          error.name === 'QuotaExceededError'
        )
          return false;
        throw error;
      }
      if (!updateModified && info) await storage.setTimes?.(name, { modifiedMs: info.modifiedMs });
      return true;
    });
  }
  /**
   * @param {string} first
   * @param {string} second
   * @param {string} directory
   */
  async exchange(first, second, directory) {
    const storage = this.world.storage;
    return this.#mutate([first, second], async () => {
      const a = await storage.read(first),
        b = await storage.read(second);
      if (!a) {
        if (b) await storage.move?.(second, first);
        return;
      }
      if (!b) {
        await storage.move?.(first, second);
        return;
      }
      const tempA = nativeSavePath(directory, 'tmp_save_1.tmp'),
        tempB = nativeSavePath(directory, 'tmp_save_2.tmp');
      if (
        !(await storage.copy?.(first, tempA, false)) ||
        !(await storage.copy?.(second, tempB, false))
      )
        return;
      const ok =
        (await this.remove(first)) &&
        (await this.remove(second)) &&
        (await storage.copy?.(tempA, second, false)) &&
        (await storage.copy?.(tempB, first, false));
      if (!ok) {
        await storage.copy?.(tempA, first, false);
        await storage.copy?.(tempB, second, false);
      }
      await this.remove(tempA);
      await this.remove(tempB);
    });
  }
  /**
   * @param {SaveSlotFESInstance} instance
   * @param {string} command
   * @param {Uint8Array | string} source
   * @returns {Promise<number>}
   */
  async command(instance, command, source) {
    if (!this.supports(command)) throw new Error(`Unknown native FES save command ${command}`);
    const world = this.world,
      record = world.objects.objects.get(instance.runtimeID);
    if (!record || record.kind !== 34)
      throw new Error('Native FES save command requires its live interpreter task');
    const directory = record.context.contextName;
    if (typeof directory !== 'string')
      throw new Error('Native FES save command requires its initialized context directory');
    const tokens = tokenizeNativeFESSoundConfiguration(source, world.profile).slice(1);
    /** @param {number} index */
    const bytes = (index) => instance.argumentBytes(tokens[index]);
    /** @param {number} index */
    const number = (index) => instance.value(decoder.decode(bytes(index))) | 0;
    /** @param {number} index */
    const name = (index) => nativeSavePath(directory, nativeSaveSlotName(number(index)));
    /**
     * @param {number} index
     * @param {number} value
     */
    const set = (index, value) => instance.setGlobal(index >>> 0, value >>> 0);
    const storage = world.storage;
    if (!tokens.length) return 0;
    if (command === 'datasave') {
      if (tokens.length < 2 || !number(1)) return 0;
      await this.write(name(0), world.runtime.handles.get(number(1) >>> 0, 'global-file'));
    } else if (command === 'savedelete') {
      await this.remove(name(0));
    } else if (command === 'savecopy' || command === 'saveexchg') {
      if (tokens.length < 2) return 0;
      const first = name(0),
        second = name(1);
      if (command === 'saveexchg') await this.exchange(first, second, directory);
      else
        await this.#mutate([second], async () => {
          const a = await storage.read(first),
            b = await storage.read(second);
          if (a) {
            if (b) await this.remove(second);
            await storage.copy?.(first, second, false);
          }
        });
    } else if (command === 'saveexist') {
      let at = 1,
        filename = nativeSaveSlotName(number(0));
      if (number(0) < 0) {
        if (tokens.length < 2) return 0;
        const raw = bytes(1);
        // The wide engine passes the narrow token directly to its wide %s.
        filename =
          nativeABI(world.profile).text.settingsCharacterBytes === 2
            ? new TextDecoder('utf-16le').decode(
                Uint8Array.from([...raw, 0].slice(0, (raw.length + 1) & ~1)),
              )
            : decoder.decode(raw);
        at++;
      }
      if (tokens.length <= at) return 0;
      const destination = number(at++),
        min = tokens.length > at ? number(at++) >>> 0 : 0xffffffff,
        max = tokens.length > at ? number(at) >>> 0 : min,
        file = await this.load(nativeSavePath(directory, filename));
      set(
        destination,
        file ? (min !== 0xffffffff && (file.tag < min || file.tag > max) ? -1 : 1) : 0,
      );
    } else if (command === 'saveget_str' || command === 'saveapend_str') {
      if (tokens.length < 3) return 0;
      const filename = name(0);
      if (command === 'saveapend_str') {
        await this.#mutate([filename], async () => {
          const file = await this.load(filename);
          if (!file) return;
          const text = bytes(2),
            data = new Uint8Array(text.length + 4);
          data.set(text);
          file.remove(number(1));
          file.write(number(1), data);
          await this.write(filename, file, false);
        });
      } else {
        const file = await this.load(filename);
        if (!file) return 0;
        const data = file.read(number(1));
        if (data && record.context.stringBank) {
          const end = data.indexOf(0);
          world.runtime.handles
            .get(record.context.stringBank, 'string-bank')
            .setBytes(number(2) >>> 0, data.subarray(0, end < 0 ? data.length : end));
        }
      }
    } else if (command === 'saveget_date') {
      const filename = name(0),
        data = await storage.read(filename),
        info = await storage.stat?.(filename);
      if (
        !data ||
        data.length < 4 ||
        new DataView(data.buffer, data.byteOffset).getUint32(0, true) !==
          0x535343 /* CSS file signature  */ ||
        !info
      )
        return 0;
      const time = nativeFileTime(info.modifiedMs),
        offset = world.runtime.services?.localOffsetMinutes?.() ?? -new Date().getTimezoneOffset(),
        date = time === null ? null : nativeSystemTime(time + BigInt(offset) * 600000000n);
      if (date)
        [date[0], date[1], date[3], date[4], date[5], date[6]].forEach((value, index) => {
          if (tokens.length > index + 1 && number(index + 1) !== -1) set(number(index + 1), value);
        });
    } else {
      if (tokens.length < (command === 'sortsave2' ? 2 : 3)) return 0;
      const destination = number(0),
        slots =
          command === 'sortsave2'
            ? tokens.slice(1).map((_, index) => number(index + 1))
            : slotRange(number(1), number(2));
      if (command === 'sortsave' && slots.length < 2) return 0;
      /** @type {SaveSlotRow[]} */
      const rows = [];
      for (const slot of slots) {
        const info = await storage.stat?.(nativeSavePath(directory, nativeSaveSlotName(slot)));
        rows.push({
          slot,
          time: info ? (nativeFileTime(info.modifiedMs) ?? 0n) : 0n,
          exists: Boolean(info),
        });
      }
      if (command === 'newsave') {
        /** @type {SaveSlotRow | null} */
        let latest = null;
        for (const row of rows) if (row.exists && (!latest || row.time > latest.time)) latest = row;
        set(destination, latest?.slot ?? -1);
      } else {
        sortSlots(rows);
        rows.forEach((row, index) => set(destination + index, row.slot));
      }
    }
    return 0;
  }
}
