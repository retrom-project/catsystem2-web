// SPDX-License-Identifier: MPL-2.0
import { Binary, inflate } from '../binary.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { nativeABI, nativeABIBehavior } from './abi/index.mjs';
import { nativeDeflate } from './zlib.mjs';
import { nativeFileTime, nativeSystemTime } from './file-time.mjs';
import { nativeVirtualFilePath } from './file-path.mjs';

export function nativeSavePath(directory, filename) {
  const name = filename.replaceAll('\\', '/'),
    root = directory.replaceAll('\\', '/').replace(/\/+$/, '');
  return root ? `${root}/${name}` : name;
}

export function nativeSaveSlotName(slot) {
  const value = slot | 0;
  return `save${value < 0 ? '-' + String(-value).padStart(3, '0') : String(value).padStart(4, '0')}.dat`;
}

function readCSSHeader(bytes) {
  const b = new Binary(bytes, 'CSS saved file');
  if (b.u32(0) !== 0x00535343 /* CSS file signature  */)
    throw new Error('Invalid CSS saved-file signature');
  return { compressed: b.range(16, b.u32(4)), length: b.u32(8), tag: b.u32(12) };
}

async function readCSS(bytes, limit, signal) {
  const { compressed, length, tag } = readCSSHeader(bytes);
  signal?.throwIfAborted();
  return {
    payload: length ? await inflate(compressed, length, limit, signal) : new Uint8Array(),
    tag,
  };
}

function readGlobalFileEntries(bytes, append, limit = Infinity) {
  const b = new Binary(bytes, 'global-file records');
  let count = 0;
  for (let at = 0; at < bytes.length; count++) {
    if (count === limit) throw new Error('Native game save CSS file exceeds its record limit');
    const id = b.u32(at),
      size = b.u32(at + 4);
    if (append) append(id, b.range(at + 8, size));
    else b.requireRange(at + 8, size);
    at += size + 8;
  }
  return count;
}

const word = (bytes, offset, value) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(
    offset,
    value >>> 0,
    true,
  );
const mapped = (machine, address) => {
  try {
    machine.region(address >>> 0, 1);
    return true;
  } catch {
    return false;
  }
};

export class NativeGlobalFile {
  constructor(tag = 0, growthBytes = 0x10000) {
    if (![0x10000, 0x80000].includes(growthBytes))
      throw new Error('Unreviewed global-file growth size');
    this.growthBytes = growthBytes;
    this.tag = tag >>> 0;
    this.capacity = 0x80000;
    this.records = [];
  }
  get used() {
    return this.records.reduce((size, record) => size + record.bytes.length + 8, 0);
  }
  read(id) {
    return this.records.find((record) => record.id === id >>> 0)?.bytes ?? null;
  }
  clear() {
    this.capacity = 0x80000;
    this.records = [];
  }
  clone() {
    const copy = new NativeGlobalFile(0, this.growthBytes);
    copy.restore(this.snapshot());
    return copy;
  }
  write(id, bytes) {
    let used = this.used,
      capacity = this.capacity;
    for (const size of [8, bytes.length]) {
      const previousBucket = used >>> 19,
        nextBucket = (used + size) >>> 19;
      capacity += (nextBucket - previousBucket) * this.growthBytes;
      used += size;
      if (used > capacity)
        throw new Error('Native global-file capacity growth would overflow its buffer');
    }
    this.capacity = capacity;
    this.records.push({ id: id >>> 0, bytes: bytes.slice() });
  }
  remove(id) {
    let at = 0;
    for (let i = 0; i < this.records.length; i++) {
      const record = this.records[i],
        size = record.bytes.length + 8;
      if (record.id === id >>> 0) {
        // The native only removes a record when bytes remain in allocated capacity.
        if (at + size >= this.capacity) return;
        this.capacity -= size;
        this.records.splice(i, 1);
        return;
      }
      at += size;
    }
  }
  payload() {
    const out = new Uint8Array(this.used);
    let at = 0;
    for (const { id, bytes } of this.records) {
      word(out, at, id);
      word(out, at + 4, bytes.length);
      out.set(bytes, at + 8);
      at += 8 + bytes.length;
    }
    return out;
  }
  raw() {
    const out = new Uint8Array(this.used + 16);
    // Word zero is an ignored process pointer in native memory snapshots.
    word(out, 4, this.capacity);
    word(out, 8, this.used);
    word(out, 12, this.tag);
    out.set(this.payload(), 16);
    return out;
  }
  static fromPayload(
    bytes,
    tag = 0,
    capacity = ((bytes.length >>> 19) + 1) * 0x80000,
    growthBytes = 0x10000,
  ) {
    if (!Number.isInteger(capacity) || capacity < bytes.length || capacity > 256 * 1024 * 1024)
      throw new Error('Invalid native global-file capacity');
    const file = new NativeGlobalFile(tag, growthBytes);
    file.capacity = capacity;
    readGlobalFileEntries(bytes, (id, bytes) => file.records.push({ id, bytes: bytes.slice() }));
    return file;
  }
  static fromRaw(bytes, growthBytes = 0x10000) {
    const b = new Binary(bytes, 'global-file memory record');
    return NativeGlobalFile.fromPayload(b.range(16, b.u32(8)), b.u32(12), b.u32(4), growthBytes);
  }
  async file() {
    const payload = this.payload();
    const encoded = await nativeDeflate(payload, new Uint8Array(Math.max(64, payload.length * 2)));
    if (encoded.result < 0 || encoded.result > encoded.bytes.length)
      throw new Error('Native CSS compression failed');
    const compressed = encoded.bytes.subarray(0, encoded.result);
    const out = new Uint8Array(compressed.length + 16);
    word(out, 0, 0x00535343 /* CSS file signature  */);
    word(out, 4, compressed.length);
    word(out, 8, payload.length);
    word(out, 12, this.tag);
    out.set(compressed, 16);
    return out;
  }
  static async fromFile(bytes, growthBytes = 0x10000) {
    const { payload, tag } = await readCSS(bytes);
    return NativeGlobalFile.fromPayload(payload, tag, undefined, growthBytes);
  }
  static declaredFilePayloadLength(bytes) {
    return readCSSHeader(bytes).length;
  }
  static async countFileEntries(bytes, { byteLimit, recordLimit, signal }) {
    const { payload } = await readCSS(bytes, byteLimit, signal);
    return readGlobalFileEntries(payload, null, recordLimit);
  }
  snapshot() {
    return { tag: this.tag, capacity: this.capacity, records: structuredClone(this.records) };
  }
  restore(state) {
    if (!Array.isArray(state.records)) throw new Error('Invalid global-file checkpoint records');
    let used = 0;
    for (const record of state.records) {
      if (
        !Number.isInteger(record.id) ||
        record.id < 0 ||
        record.id > 0xffffffff ||
        !(record.bytes instanceof Uint8Array)
      )
        throw new Error('Invalid global-file checkpoint record');
      used += record.bytes.length + 8;
    }
    if (
      !Number.isInteger(state.capacity) ||
      state.capacity < used ||
      state.capacity > 256 * 1024 * 1024
    )
      throw new Error('Invalid global-file checkpoint capacity');
    this.tag = state.tag >>> 0;
    this.capacity = state.capacity;
    this.records = structuredClone(state.records);
  }
}

export function createGlobalEntries(handles) {
  return {
    read: (handle, id) => (handle ? handles.get(handle, 'global-file').read(id) : null),
    write: (handle, id, bytes) => handles.get(handle, 'global-file').write(id, bytes),
  };
}

export function serializeStringBank(bank) {
  const entries = [...bank.entries].sort(([a], [b]) => a - b);
  // Native reports eight unused trailing bytes; readers ignore this padding.
  const out = new Uint8Array(12 + entries.reduce((size, [, bytes]) => size + 5 + bytes.length, 0));
  word(out, 0, entries.length);
  let at = 4;
  for (const [id, bytes] of entries) {
    word(out, at, id);
    out.set(bytes, at + 4);
    at += 5 + bytes.length;
  }
  return out;
}
export function importStringBank(bank, bytes) {
  const b = new Binary(bytes, 'string variable bank'),
    count = b.u32(0),
    entries = new Map();
  if (count > bytes.length / 5) throw new Error('String bank count exceeds its buffer');
  let at = 4;
  for (let i = 0; i < count; i++) {
    const id = b.u32(at),
      end = bytes.indexOf(0, at + 4);
    if (end < 0) throw new Error('Unterminated string bank entry');
    if (!entries.has(id)) entries.set(id, b.range(at + 4, end - at - 4).slice());
    at = end + 1;
  }
  bank.entries = entries;
  bank.displaySpans.clear();
  bank.dirty = true;
}

function validateTaskTree(bytes) {
  // In a packed node, the payload precedes its children and the next sibling.
  const data = new Binary(bytes, 'CSS task tree'),
    pending = [[0, bytes.length]];
  const malformed = () => new Error('Malformed CSS task tree');
  while (pending.length) {
    const [at, limit] = pending.pop();
    if (limit - at < 12) throw malformed();
    const sibling = data.u32(at),
      child = data.u32(at + 4),
      payloadEnd = at + 12 + data.u32(at + 8),
      nodeEnd = sibling ? at + sibling : limit;
    if (payloadEnd > nodeEnd || nodeEnd > limit) throw malformed();
    if (child) {
      if (at + child !== payloadEnd || payloadEnd === nodeEnd) throw malformed();
      pending.push([payloadEnd, nodeEnd]);
    } else if (payloadEnd !== nodeEnd) throw malformed();
    if (sibling) pending.push([nodeEnd, limit]);
  }
}

const counts = new Map([
  [0xee, 1],
  [0xf0, 5],
  [0xf2, 3],
  [0xf3, 2],
  [0xf4, 4],
  [0xf5, 2],
  [0xf6, 1],
  [0xf7, 1],
  [0xf8, 1],
  [0xfa, 4],
  [0xfc, 2],
  [0xfd, 2],
  [0xfe, 4],
  [0xff, 6],
  [0x1d5, 2],
  [0x185, 1],
  [0x186, 1],
  [576, 3],
  [688, 3],
  [689, 3],
  [0x3de, 1],
  [0x407, 2],
]);
export function nativePersistence(id, args, machine, services = {}) {
  if (!counts.has(id)) return undefined;
  const optionalRecord = id === 576 || id === 688 || id === 689;
  if (optionalRecord) {
    const abi = services.profile ? nativeABI(services.profile) : null;
    const entry = abi?.tables.main.entries[id];
    const enabled =
      Boolean(abi?.globalFile.optionalTaskRecords) ||
      (abi?.globalFile.optionalTaskRecords !== false &&
        (entry?.status === 'recovered' || entry?.status === 'declared'));
    if (!enabled) return undefined;
  }
  if (args.length !== counts.get(id))
    throw new Error(
      `KCS persistence native 0x${id.toString(16)} expects ${counts.get(id)} arguments`,
    );
  const handles = services.handles;
  if (!handles) return undefined;
  const result = (value) => nativeReply(1, value >>> 0);
  const file = (handle) => handles.get(handle, 'global-file'),
    growth = () =>
      services.profile ? nativeABIBehavior(services.profile, 'globalFile.growthBytes') : 0x10000;
  if (id === 0xee)
    return result(handles.add('global-file', new NativeGlobalFile(args[0], growth())));
  if (id === 0x185) {
    if (args[0]) file(args[0]).clear();
    return result(Number(Boolean(args[0])));
  }
  if (id === 0x186) return result(args[0] ? handles.add('global-file', file(args[0]).clone()) : 0);
  if (id === 0xf6) {
    if (args[0]) handles.release(args[0], 'global-file');
    return nativeReply(2);
  }
  if (id === 0xf8) return result(args[0] ? file(args[0]).tag : 0);
  if (id === 0x1d5) {
    if (args[0]) file(args[0]).remove(args[1]);
    return nativeReply(2);
  }
  if ([0xf5, 0xf7, 0xff, 0x3de, 0x407].includes(id)) {
    if (!services.format || !services.persistence) return undefined;
    if ([0xf5, 0x407].includes(id) && !args[0]) return result(0);
    const name = nativeVirtualFilePath(
        nativeSavePath(
          services.saveDirectory ?? '',
          services.format(args[id === 0xf5 || id === 0x407 ? 1 : 0], machine),
        ),
      ),
      storage = services.persistence;
    if (id === 0x3de) {
      if (!storage.remove) return undefined;
      const remove = () =>
        Promise.resolve(storage.setAttributes?.(name, 0x80))
          .then(() => storage.remove(name))
          .then(() => nativeReply(2));
      return storage.gameSaveEnabled ? storage.withGameSaveWrite([name], remove) : remove();
    }
    if (id === 0xf5 || id === 0x407) {
      if (!storage.write) return undefined;
      const write = () =>
        file(args[0])
          .file()
          .then((bytes) => {
            const options = { updateModified: id === 0xf5 },
              writer =
                options.updateModified &&
                storage.toolbarQuickSavePending &&
                services.world?.objects.objects.get(services.owner);
            return writer
              ? storage.write(name, bytes, options, writer)
              : storage.write(name, bytes, options);
          });
      const pending = storage.gameSaveEnabled ? storage.withGameSaveWrite([name], write) : write();
      return pending.then((ok) => result(Number(Boolean(ok))));
    }
    if (!storage.read || (id === 0xff && !storage.stat)) return undefined;
    return Promise.resolve(storage.read(name)).then(async (bytes) => {
      if (bytes === null) return result(0);
      if (id === 0xff) {
        const behavior = services.profile && nativeABI(services.profile).globalFile,
          minimum = behavior?.timestampMinimumBytes || 16;
        if (
          bytes.length < minimum ||
          new Binary(bytes).u32(0) !== 0x00535343 /* CSS file signature  */
        )
          return result(0);
        const info = await storage.stat(name);
        if (!info) return result(0);
        const value = nativeFileTime(info.modifiedMs),
          offset = services.localOffsetMinutes?.() ?? -new Date().getTimezoneOffset(),
          date = value === null ? null : nativeSystemTime(value + BigInt(offset) * 600000000n);
        if (!date) return result(0);
        if (behavior?.timestampRequiresMappedOutputs)
          for (const address of args.slice(1)) machine.bytes(address, 4);
        [date[0], date[1], date[3], date[4], date[5]].forEach((n, i) =>
          machine.store(args[i + 1], n),
        );
        return result(1);
      }
      try {
        return result(handles.add('global-file', await NativeGlobalFile.fromFile(bytes, growth())));
      } catch (error) {
        services.diagnostic?.({ resource: name, native: id, error: error.message });
        return result(0);
      }
    });
  }
  if (!args[0]) return result(0);
  const container = file(args[0]);
  if (optionalRecord) {
    const [, entry, target] = args;
    const world = services.world;
    if (id === 688) {
      if (!world) throw new Error('Native CSS task records require a task routing context');
      const owner = world.resolveTaskID(target, services.owner);
      if (owner !== null && ![1, 12].includes(world.objects.objects.get(owner)?.kind))
        throw new Error('Native CSS write reached an unreviewed CSS task recipient');
      // Reviewed Top and Script tasks return no tree handle to raw write queries,
      // leaving the CSS container unchanged and returning 0.
      return result(0);
    }
    const record = container.read(entry);
    if (record === null) {
      if (!(entry >>> 0)) throw new Error('Unreviewed lookup of unwritten CSS record zero');
      return result(0);
    }
    if (!world) throw new Error('Native CSS task records require a task routing context');
    const owner = world.resolveTaskID(target, services.owner);
    if (owner !== null && ![1, 12].includes(world.objects.objects.get(owner)?.kind))
      throw new Error('Native CSS read reached an unreviewed CSS task recipient');
    // These routes leave the CSS and task state unchanged in the fixed PE.
    if (id === 689) validateTaskTree(record);
    return result(1);
  }
  if (id === 0xf4) {
    if (!mapped(machine, args[3])) return result(0);
    container.write(args[1], machine.bytes(args[3], args[2]));
    return result(1);
  }
  if (id === 0xfe) {
    const bytes = container.read(args[1]);
    if (bytes === null || !mapped(machine, args[2])) return result(0);
    const size = Math.min(args[3] >>> 0, bytes.length);
    machine.bytes(args[2], size).set(bytes.subarray(0, size));
    return result(size);
  }
  if (id === 0xf2) {
    if (!args[2]) return result(0);
    container.write(args[1], file(args[2]).raw());
    return result(1);
  }
  if (id === 0xfc) {
    const bytes = container.read(args[1]);
    return result(
      bytes === null ? 0 : handles.add('global-file', NativeGlobalFile.fromRaw(bytes, growth())),
    );
  }
  if (id === 0xf3 || id === 0xfd) {
    if (!services.strings && !services.createStrings) return undefined;
    if (id === 0xf3) {
      if (!services.strings) return result(0);
      container.write(args[1], serializeStringBank(services.strings));
    } else {
      const bytes = container.read(args[1]);
      if (bytes === null) return result(0);
      const strings = services.strings ?? services.createStrings();
      importStringBank(strings, bytes);
      services.markStringsDirty?.();
    }
    return result(1);
  }
  if (id === 0xf0 || id === 0xfa) {
    if (!services.variableBankForTask) return undefined;
    const bank = services.variableBankForTask(args[2]);
    if (!bank?.words) return result(0);
    const first = args[3] >>> 0;
    if (id === 0xf0) {
      const count = first < bank.capacity ? Math.min(args[4] >>> 0, bank.capacity - first) : 0;
      const bytes = new Uint8Array(count * 4);
      for (let i = 0; i < count; i++) word(bytes, i * 4, bank.get(first + i));
      container.write(args[1], bytes);
    } else {
      const bytes = container.read(args[1]);
      if (bytes === null) return result(0);
      const count = first < bank.capacity ? Math.min(bytes.length >>> 2, bank.capacity - first) : 0,
        b = new Binary(bytes);
      for (let i = 0; i < count; i++) bank.set(first + i, b.u32(i * 4));
      bank.dirty = true;
    }
    return result(1);
  }
  return undefined;
}
