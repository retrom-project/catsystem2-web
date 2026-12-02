// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { findNativeXML } from './xml.mjs';
/** @typedef {import('./xml-node.mjs').NativeXMLNode} NativeXMLNode */

/** @param {string} s */
const lower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
export class NativeResources {
  /**
   * @param {NativeXMLNode} startup
   * @param {{ soundCategory?: (name: string) => string | null }} [options]
   */
  constructor(startup, { soundCategory } = {}) {
    this.soundCategory = soundCategory;
    this.entries = Array.from({ length: 128 }, (_, i) => {
      const root = `INT/int${String(i).padStart(2, '0')}`;
      /** @param {string} field */
      const read = (field) => findNativeXML(startup, `${root}/${field}`)?.text ?? '';
      return {
        id: i,
        name: read('name'),
        archive: read('int'),
        extension: read('ext'),
        directory: read('dir'),
      };
    });
  }
  /**
   * @param {string} name
   * @param {string | undefined} category
   * @returns {string | null}
   */
  resolve(name, category) {
    if (/[\\/]/.test(name) || category === undefined) return name;
    if (lower(category) === 'sound') {
      if (typeof this.soundCategory !== 'function')
        throw new Error('Native sound resource classification is unavailable');
      const mapped = this.soundCategory(name);
      if (mapped === null) return null;
      category = mapped;
    }
    const entry = this.entries.find((entry) => lower(entry.name) === lower(category));
    if (!entry) return null;
    if (!name.includes('.')) name = `${name}.${entry.extension}`;
    return entry.archive ? `${entry.archive}/${name}` : name;
  }
  /**
   * @param {string} name
   * @param {string} category
   * @returns {string | null}
   */
  resolveLoose(name, category) {
    if (Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) > 0) return name;
    const entry = this.entries.find((entry) => lower(entry.name) === lower(category));
    if (!entry) return null;
    if (!name.includes('.')) name = `${name}.${entry.extension}`;
    return entry.directory ? `${entry.directory}\\${name}` : name;
  }
}
