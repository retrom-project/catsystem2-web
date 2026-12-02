// SPDX-License-Identifier: MPL-2.0
// @ts-check
/** @typedef {import('../../types/engine.d.ts').NativeReply} NativeReply */
/** @typedef {import('../../types/engine.d.ts').NativeResultReply} NativeResultReply */
/** @typedef {import('../../types/engine.d.ts').NativeVoidReply} NativeVoidReply */

/**
 * @overload
 * @param {NativeResultReply['control']} control
 * @param {number} value
 * @param {unknown} [wait]
 * @returns {NativeResultReply}
 */
/**
 * @overload
 * @param {NativeVoidReply['control']} control
 * @param {undefined} [value]
 * @param {unknown} [wait]
 * @returns {NativeVoidReply}
 */
/**
 * @param {NativeReply['control']} control
 * @param {number} [value]
 * @param {unknown} [wait]
 * @returns {NativeReply}
 */
export function nativeReply(control, value, wait) {
  if (!Number.isInteger(control) || control < 0 || control > 5)
    throw new Error(`Invalid KCS native control ${control}`);
  /** @type {NativeReply} */
  let reply;
  if (control === 1 || control === 3) {
    if (typeof value !== 'number' || !Number.isInteger(value))
      throw new Error('A KCS result native must supply a 32-bit result');
    reply = { control, value: value >>> 0 };
  } else {
    if (value !== undefined) throw new Error('A void KCS native cannot supply a result');
    reply = { control };
  }
  if (wait) reply.wait = wait;
  return reply;
}
