// SPDX-License-Identifier: MPL-2.0
// @ts-check

/**
 * Recursively freezes a plain-data ABI object or array tree in place.
 *
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
