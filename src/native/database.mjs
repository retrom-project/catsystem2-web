// SPDX-License-Identifier: MPL-2.0
import { nativeABI, nativeABIBehavior } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { NativeCompiledTable } from './compiled-table.mjs';
import { compareNativeBytes } from './dictionary.mjs';
import {
  nativeDataArgument,
  nativeDataFormat,
  nativeDataKey,
  nativeDataPair,
  nativeDataString,
} from './data-text.mjs';

export const NATIVE_DATABASE_IDS = Object.freeze([
  0x365, 0x366, 0x367, 0x368, 0x369, 0x36d, 0x36e, 0x43e,
]);
const defaultNewlineToken = Uint8Array.of(0x5c, 0x6e);
const joinBytes = (chunks) => {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};
const firstDatabaseCharCode = (bytes) => {
  if (!bytes?.length) return 0;
  if (nativeDataPair(bytes, 0)) return ((bytes[0] << 8) | bytes[1]) & 0xffff;
  return bytes[0];
};
const kana = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょっ',
  plain = 'かきくけこさしすせそたちつてとはひふへほはひふへほあいうえおやゆよつ',
  replacements = new Map(
    Array.from(kana, (character, i) => {
      const from = encodeCP932(character),
        to = encodeCP932(plain[i]);
      return [(from[0] << 8) | from[1], to];
    }),
  );
export function normalizeDatabaseIndex(value) {
  const bytes = nativeDataString(value).slice();
  for (let at = 0; at < bytes.length; at++)
    if (nativeDataPair(bytes, at)) {
      const replacement = replacements.get((bytes[at] << 8) | bytes[at + 1]);
      if (replacement) bytes.set(replacement, at);
      at++;
    }
  // The original long-vowel branch has an impossible signed-byte comparison.
  return bytes;
}
export class NativeDatabase {
  constructor() {
    this.records = new Map();
    this.modified = 0;
    this.filename = '';
    this.newlineToken = defaultNewlineToken.slice();
    this.suffix = defaultNewlineToken.slice();
    this.prefix = new Uint8Array();
  }
  setFormatting(newlineToken, suffix, prefix) {
    if (newlineToken instanceof Uint8Array) this.newlineToken = newlineToken.slice();
    if (suffix instanceof Uint8Array) this.suffix = suffix.slice();
    if (prefix instanceof Uint8Array) this.prefix = prefix.slice();
  }
  replaceNewlines(bytes) {
    if (
      this.newlineToken.length === 2 &&
      this.newlineToken[0] === 0x5c &&
      this.newlineToken[1] === 0x6e
    )
      return bytes.slice();
    const out = [];
    let start = 0;
    for (let i = 0; i + 1 < bytes.length; i++) {
      if (bytes[i] === 0x5c && bytes[i + 1] === 0x6e) {
        if (i > start) out.push(bytes.subarray(start, i));
        if (this.newlineToken.length) out.push(this.newlineToken);
        i++;
        start = i + 1;
      }
    }
    if (!out.length) return bytes.slice();
    if (start < bytes.length) out.push(bytes.subarray(start));
    return joinBytes(out);
  }
  async load(bytes, { preserveFlags = false } = {}) {
    const table = new NativeCompiledTable();
    if (!(await table.load(bytes))) return;
    if (!table.columns.some((column) => column.name === 'ID')) return;
    let scratch = null;
    for (let index = 0; index < table.rows.length; index++) {
      const titleSRaw = table.field(index, 'TITLE_S');
      if (titleSRaw) scratch = titleSRaw;
      const titleRaw = table.field(index, 'TITLE');
      if (titleRaw) scratch = titleRaw;
      const ind = Array.from({ length: 24 }, (_, i) => {
        const field = table.field(index, `IND${i + 1}`);
        if (field) scratch = field;
        const text = field ? nativeDataString(field) : null;
        return text?.length ? this.replaceNewlines(text) : null;
      });
      const indexField = table.field(index, 'INDEX');
      if (indexField) scratch = indexField;
      if (!scratch) throw new Error('Native database index reads an uninitialized field buffer');
      const name = normalizeDatabaseIndex(scratch),
        key = nativeDataKey(name);
      if (name.length > 255) throw new RangeError('Native database index exceeds its export field');
      const titleS = titleSRaw ? nativeDataString(titleSRaw).slice() : new Uint8Array(),
        title = titleRaw ? nativeDataString(titleRaw).slice() : new Uint8Array();
      if (preserveFlags) {
        const existing = this.records.get(key);
        if (!existing) continue;
        existing.titleS = titleS;
        existing.title = title;
        existing.ind ??= new Array(24).fill(null);
        for (let i = 0; i < 24; i++)
          if (existing.ind[i] !== null && ind[i] !== null) existing.ind[i] = ind[i];
      } else if (!this.records.has(key)) {
        this.records.set(key, {
          name,
          titleS,
          title,
          ind,
          flags: new Uint32Array(3),
        });
      }
    }
  }
  sortedEntries() {
    return [...this.records.values()].sort((a, b) => compareNativeBytes(a.name, b.name));
  }
  lookup(keyBytes) {
    return this.records.get(nativeDataKey(normalizeDatabaseIndex(keyBytes))) ?? null;
  }
  find(index, startBytes = null, endBytes = null) {
    const startCode = startBytes?.length ? firstDatabaseCharCode(startBytes) : 0,
      endCode = endBytes?.length ? firstDatabaseCharCode(endBytes) : 0xffff,
      targetIndex = index | 0;
    if (targetIndex < 0) return { found: 0, key: new Uint8Array() };
    const rows = this.sortedEntries();
    let at = 0;
    while (at < rows.length) {
      const code = firstDatabaseCharCode(rows[at].name);
      if (code >= startCode && code <= endCode) break;
      at++;
    }
    let matched = 0;
    for (; at < rows.length; at++) {
      if (firstDatabaseCharCode(rows[at].name) > endCode) break;
      if (matched === targetIndex) return { found: 1, key: rows[at].name.slice() };
      matched++;
    }
    return { found: 0, key: new Uint8Array() };
  }
  appear(keyBytes) {
    const row = this.lookup(keyBytes);
    return row ? row.flags[0] >>> 0 : 0;
  }
  maxAppear(keyBytes) {
    const row = this.lookup(keyBytes);
    if (!row) return 0;
    let mask = 0;
    for (let i = 0; i < 24; i++) if (row.ind?.[i]?.length) mask |= 1 << i;
    return mask >>> 0;
  }
  id(keyBytes) {
    const target = nativeDataKey(normalizeDatabaseIndex(keyBytes)),
      rows = this.sortedEntries(),
      found = rows.findIndex((row) => nativeDataKey(row.name) === target);
    return found >= 0 ? found + 1 : 0;
  }
  title(keyBytes) {
    const row = this.lookup(keyBytes);
    if (!row) return null;
    return {
      title: row.title ? row.title.slice() : new Uint8Array(),
      titleS: row.titleS ? row.titleS.slice() : new Uint8Array(),
    };
  }
  ind(keyBytes) {
    const row = this.lookup(keyBytes);
    if (!row) return null;
    const chunks = [];
    for (let i = 0; i < 24; i++) {
      if ((row.flags[0] & (1 << i)) === 0 || !row.ind?.[i]?.length) continue;
      if (this.prefix.length) chunks.push(this.prefix);
      chunks.push(row.ind[i]);
      if (this.suffix.length) chunks.push(this.suffix);
    }
    return joinBytes(chunks);
  }
  update(keyBytes) {
    const row = this.lookup(keyBytes);
    return row ? { isNew: row.flags[2] >>> 0, bits: row.flags[1] >>> 0 } : { isNew: 0, bits: 0 };
  }
  clearUpdate(keyBytes = null) {
    if (keyBytes !== null) {
      const row = this.lookup(keyBytes);
      if (row) row.flags[1] = row.flags[2] = 0;
      return;
    }
    for (const row of this.records.values()) row.flags[1] = row.flags[2] = 0;
  }
  set(name, bit) {
    const row = this.records.get(nativeDataKey(normalizeDatabaseIndex(name)));
    if (!row) return;
    const mask = 1 << (bit & 31);
    if (!row.flags[0]) {
      row.flags[2] = 1;
      this.modified = 1;
    }
    if (!(row.flags[0] & mask)) {
      row.flags[0] |= mask;
      row.flags[1] |= mask;
      this.modified = 1;
    }
  }
  export() {
    const rows = [...this.records.values()].sort((a, b) => compareNativeBytes(a.name, b.name)),
      bytes = new Uint8Array(4 + rows.length * 268),
      view = new DataView(bytes.buffer);
    view.setUint32(0, rows.length, true);
    rows.forEach((row, i) => {
      const at = 4 + i * 268;
      bytes.set(row.name, at);
      row.flags.forEach((word, j) => view.setUint32(at + 256 + j * 4, word, true));
    });
    return bytes;
  }
  import(memory, pointer) {
    const count = memory.load(pointer);
    for (let i = 0; i < count; i++) {
      const at = pointer + 4 + i * 268,
        raw = memory.read(at, 256),
        name = normalizeDatabaseIndex(raw),
        row = this.records.get(nativeDataKey(name));
      memory.write(at, Uint8Array.from([...name, 0]));
      if (row)
        for (let word = 0; word < 3; word++) row.flags[word] = memory.load(at + 256 + word * 4);
    }
  }
  snapshot() {
    return {
      records: structuredClone([...this.records]),
      modified: this.modified,
      filename: this.filename,
      newlineToken: this.newlineToken.slice(),
      suffix: this.suffix.slice(),
      prefix: this.prefix.slice(),
    };
  }
}
export const nativeDatabaseCodec = Object.freeze({
  snapshot: (database) => database.snapshot(),
  restore: (state) => {
    const database = new NativeDatabase();
    database.records = new Map(structuredClone(state.records));
    database.modified = state.modified;
    database.filename = state.filename ?? '';
    if (state.newlineToken) database.newlineToken = state.newlineToken.slice();
    if (state.suffix) database.suffix = state.suffix.slice();
    if (state.prefix) database.prefix = state.prefix.slice();
    return database;
  },
});
export async function nativeDatabase(id, args, machine, services) {
  const handle = nativeDataArgument(args, machine, 0),
    { handles } = services;
  const format = (index) => {
    const bytes = nativeDataFormat(args, machine, services, index);
    if (
      bytes === null &&
      services.profile &&
      nativeABI(services.profile).database.requiresMappedFormat
    )
      throw new Error('Native database format address is unmapped');
    return bytes;
  };
  if (id === 0x365) {
    const filename = format(0);
    if (filename === null) return nativeReply(1, 0);
    const newlineToken = format(1);
    if (newlineToken === null) return nativeReply(1, 0);
    const suffix = format(2);
    if (suffix === null) return nativeReply(1, 0);
    const prefix = format(3);
    if (prefix === null) return nativeReply(1, 0);
    const database = new NativeDatabase(),
      name = new TextDecoder('shift_jis').decode(filename);
    database.filename = name;
    database.setFormatting(newlineToken, suffix, prefix);
    const first = await services.read(name, 'database');
    if (first?.length) {
      const bytes = await services.read(name, 'database');
      try {
        await database.load(bytes);
      } catch (error) {
        services.diagnostic?.({ native: id, resource: name, error: error.message });
      }
    }
    return nativeReply(1, handles.add('database', database));
  }
  if (id === 0x366) {
    if (handle) handles.release(handle, 'database');
    return nativeReply(2);
  }
  if (id === 0x43e) {
    if (handle) {
      const database = handles.get(handle, 'database');
      if (database.filename) {
        const bytes = await services.read(database.filename, 'database');
        if (bytes?.length) {
          try {
            await database.load(bytes, { preserveFlags: true });
          } catch (error) {
            services.diagnostic?.({
              native: id,
              resource: database.filename,
              error: error.message,
            });
          }
        }
      }
    }
    return nativeReply(2);
  }
  if (!handle) {
    if (
      id === 0x368 &&
      services.profile &&
      nativeABIBehavior(services.profile, 'database.nullExportPolicy') === 'reject-unwritten'
    )
      throw new Error('Native database NULL-handle export has an unwritten result');
    if (
      id === 0x369 &&
      services.profile &&
      nativeABI(services.profile).database.nullImportPolicy === 'reject-unwritten'
    )
      throw new Error('Native database NULL-handle import has an unwritten result');
    return nativeReply(
      id === 0x367 || id === 0x36e ? 2 : 1,
      id === 0x368 || id === 0x369 ? 0xcccccccc : id === 0x36d ? 0 : undefined,
    );
  }
  const database = handles.get(handle, 'database');
  if (id === 0x367) {
    const name = format(2);
    if (name !== null) database.set(name, nativeDataArgument(args, machine, 1));
    return nativeReply(2);
  }
  if (id === 0x36d) return nativeReply(1, database.modified);
  if (id === 0x36e) {
    database.modified = 0;
    return nativeReply(2);
  }
  const pointer = nativeDataArgument(args, machine, 1);
  if (id === 0x368) {
    const bytes = database.export();
    if (pointer) (await services.imageDataBuffers()).process.write(pointer, bytes);
    return nativeReply(1, bytes.length);
  }
  if (!pointer) return nativeReply(1, 0);
  database.import((await services.imageDataBuffers()).process, pointer);
  return nativeReply(1, 1);
}
export function installNativeDatabases(world) {
  for (const id of NATIVE_DATABASE_IDS)
    world.runtime.register('main', id, (args, machine) =>
      nativeDatabase(id, args, machine, world.runtime.services),
    );
}
