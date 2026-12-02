// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { nativeABI } from './index.mjs';

/** @typedef {import('../../../types/abi.d.ts').ABIMessageDirection} ABIMessageDirection */
/** @typedef {import('../../../types/abi.d.ts').MapABIMessageOptions} MapABIMessageOptions */

/**
 * @param {string} profile
 * @param {string} channel
 * @param {ABIMessageDirection} direction
 * @param {number} message
 * @param {number} [kind]
 * @param {MapABIMessageOptions} [options]
 * @returns {number | undefined}
 */
export function mapABIMessage(
  profile,
  channel,
  direction,
  message,
  kind,
  { required = true } = {},
) {
  const definition = nativeABI(profile).messages.channels[channel],
    rules = definition?.[direction];
  if (!rules) throw new Error(`Unknown ABI message channel ${channel}/${direction}`);
  for (const rule of rules) {
    if (
      (rule.min === null || message >= rule.min) &&
      (rule.max === null || message <= rule.max) &&
      (!rule.kinds || (kind !== undefined && rule.kinds.includes(kind))) &&
      (!rule.exceptKinds || kind === undefined || !rule.exceptKinds.includes(kind))
    )
      return message + rule.offset;
  }
  if (!required) return undefined;
  if (definition.unmapped === 'reject')
    throw new Error(`Unreviewed ABI message ${profile}/${channel}/${direction}/${message}`);
  return message;
}
