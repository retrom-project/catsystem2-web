// SPDX-License-Identifier: MPL-2.0
// @ts-check
// A mount's archive and loose directory are separate candidates.
// This includes each row of a list mount.
/** @typedef {import('../../types/files.d.ts').FileHit} FileHit */
/** @typedef {import('../../types/files.d.ts').MountedArchiveTable} MountedArchiveTable */
/** @typedef {import('../../types/files.d.ts').NativeListRow} NativeListRow */
/** @typedef {import('../../types/files.d.ts').NativeSearchSources} NativeSearchSources */
/** @typedef {import('../../types/files.d.ts').NativeSearchCandidate} NativeSearchCandidate */

/**
 * @typedef {{ name: string; directory: string; directoryExists: boolean; directoryEscapes: boolean; archive: MountedArchiveTable | null }} NativeResourceSlot
 * @typedef {NativeListRow & { slot: number; directoryExists: boolean; directoryEscapes: boolean }} NativeListGroupRow
 */

/** @param {string} value */
const normalize = (value) => value.replaceAll('\\', '/').toLowerCase();

/** @param {string} value */
function escapesVirtualRoot(value) {
  if (!value) return false;
  if (value.startsWith('/') || /^[a-z]:/i.test(value)) return true;
  let depth = 0;
  for (const part of value.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      depth--;
      if (depth < 0) return true;
    } else depth++;
  }
  return false;
}
export class NativeResourceSearch {
  /**
   * @param {NativeSearchSources & { mounts: readonly { archive: string; directory?: string }[] }} options
   */
  constructor({ archives, loose, directories, lists, mounts, overrides = [] }) {
    this.archives = archives;
    this.loose = loose;
    this.directories = directories;
    this.lists = lists;
    this.overrides = overrides;
    /** @type {(NativeResourceSlot | null)[]} */
    this.slots = new Array(256).fill(null);
    /** @type {Map<string, NativeListGroupRow[]>} */
    this.groups = new Map();
    for (const { archive, directory = '' } of mounts) this.register(archive, directory);
  }
  /**
   * @param {string} name
   * @param {string} directory
   * @param {number} [depth]
   * @returns {number}
   */
  register(name, directory, depth = 0) {
    name = normalize(name);
    directory = normalize(directory);
    if (depth > 256) throw new Error('Native resource list nesting exceeds its mount capacity');
    // Replacing an archive keeps its slot. Missing archives and
    // list placeholders occupy their slots until the server is destroyed.
    for (let i = 0; i < this.slots.length; i++)
      if (this.slots[i]?.archive && this.slots[i]?.name === name) this.slots[i] = null;
    const index = this.slots.indexOf(null);
    if (index === -1) return -1;
    const directoryEscapes = escapesVirtualRoot(directory);
    this.slots[index] = {
      name,
      directory,
      directoryExists: !directoryEscapes && (!directory || this.directories.has(directory)),
      directoryEscapes,
      archive: this.archives.get(name) ?? null,
    };
    if (/\.lst$/i.test(name)) {
      /** @type {NativeListGroupRow[]} */
      const rows = [];
      for (const row of this.lists.get(name) ?? []) {
        const slot = this.register(row.archive, row.directory, depth + 1),
          rowDir = normalize(row.directory),
          rowEscapes = escapesVirtualRoot(rowDir);
        rows.push({
          ...row,
          slot,
          directoryExists: !rowEscapes && this.directories.has(rowDir),
          directoryEscapes: rowEscapes,
        });
      }
      this.groups.set(name, [...(this.groups.get(name) ?? []), ...rows]);
    }
    return index;
  }
  /**
   * @param {string} path
   * @returns {NativeSearchCandidate}
   */
  looseCandidate(path) {
    path = normalize(path);
    return { kind: 'loose', path, hit: this.loose.get(path) ?? null };
  }
  /**
   * @param {MountedArchiveTable} archive
   * @param {string} name
   * @returns {NativeSearchCandidate}
   */
  archiveCandidate(archive, name) {
    const path = normalize(name);
    return { kind: 'archive', archive: archive.name, path, hit: archive.entries.get(path) ?? null };
  }
  /**
   * @param {string} source
   * @param {number} [mode]
   * @returns {NativeSearchCandidate[]}
   */
  candidates(source, mode = 3) {
    if (typeof source !== 'string' || source.includes('\0'))
      throw new Error('Invalid native resource name');
    // The native resource namespace uses the first literal forward slash.
    // Backslashes remain part of a physical Windows path or archive entry.
    const slash = source.indexOf('/'),
      namespace = normalize(slash < 0 ? '' : source.slice(0, slash)),
      filename = slash < 0 ? source : source.slice(slash + 1);
    /** @type {NativeSearchCandidate[]} */
    const output = [];
    for (const archive of this.overrides)
      if (archive.entries.has(normalize(filename)))
        return [this.archiveCandidate(archive, filename)];
    if (mode === 1) return [this.looseCandidate(source)];
    if (![2, 3, 4].includes(mode)) return output;
    /** @param {string} directory */
    const loose = (directory) =>
      this.looseCandidate(directory ? `${directory}/${filename}` : filename);
    /**
     * @param {MountedArchiveTable | null | undefined} archive
     * @param {string} directory
     * @param {boolean | undefined} enabled
     */
    const append = (archive, directory, enabled) => {
      if (mode === 3 && enabled) output.push(loose(directory));
      if (archive) output.push(this.archiveCandidate(archive, filename));
      if (mode === 4 && enabled) output.push(loose(directory));
    };
    if (/\.lst$/i.test(namespace)) {
      for (const row of this.groups.get(namespace) ?? [])
        append(
          this.slots[row.slot]?.archive,
          row.directory,
          !row.directoryEscapes && row.directoryExists,
        );
    } else {
      for (const slot of this.slots) {
        if (namespace !== (slot?.name ?? '') && !(mode === 3 && !namespace)) continue;
        append(
          slot?.archive,
          slot?.directory ?? '',
          !slot?.directoryEscapes && ((mode === 3 && !namespace) || slot?.directoryExists),
        );
      }
    }
    return output;
  }
}

/**
 * @param {string} name
 * @returns {number | null}
 */
export function nativeUpdatePriority(name) {
  if (!/^update..\.int$/i.test(name)) return null;
  const suffix = name.slice(6, 8),
    first = suffix.charCodeAt(0) - 48,
    second = suffix.charCodeAt(1) - 48;
  return first < 0 || first > 9 ? 0 : second >= 0 && second <= 9 ? first * 10 + second : first;
}
