// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Read-only subcontracts, not a new admission path. Never execute PE code.
/** @typedef {import('../../../types/engine.d.ts').NativePEInspection} NativePEInspection */
/** @param {Uint8Array} bytes @param {number} at @param {number} size */
const hex = (bytes, at, size) =>
  Array.from(bytes.subarray(at, at + size), (byte) => byte.toString(16).padStart(2, '0')).join('');
const prefix = '8b4c24088d442408508b4424106a008b11';
const suffix = 'ff30ff7104ff5210b802000000c21000';

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection @param {number} slot @param {1 | 2} words */
function sendWrapper(bytes, inspection, slot, words) {
  const at = inspection.slotOffset(slot);
  if (at < 0) return null;
  const args = words === 2 ? 'ff70046a00' : '6a006a00',
    head = prefix + args + '68';
  if (hex(bytes, at, head.length / 2) !== head) return null;
  const immediate = at + head.length / 2;
  if (hex(bytes, immediate + 4, suffix.length / 2) !== suffix) return null;
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(immediate, true);
}

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection @param {number} rawMessage */
function nativeDrawValueGate(bytes, inspection, rawMessage) {
  if (rawMessage < 286 || rawMessage > 319) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    word = (/** @type {number} */ at) => view.getUint32(at, true),
    occurrences = (/** @type {number} */ value) => {
      const found = [];
      for (let at = 0; at + 4 <= bytes.length; at += 4) if (word(at) === value) found.push(at);
      return found;
    },
    needle = new TextEncoder().encode('.?AVkcTaskImageList@@\0');
  let typeAt = -1;
  for (let at = bytes.indexOf(needle[0]); at >= 0; at = bytes.indexOf(needle[0], at + 1)) {
    if (needle.every((byte, i) => bytes[at + i] === byte)) {
      typeAt = at - 8;
      break;
    }
  }
  if (typeAt < 0) return false;
  const typeVA = inspection.vaFromRaw(typeAt);
  if (typeVA < 0) return false;
  for (const reference of occurrences(typeVA)) {
    const locator = reference - 12;
    if (locator < 0 || word(locator) || word(locator + 4) || word(locator + 8)) continue;
    const locatorVA = inspection.vaFromRaw(locator);
    if (locatorVA < 0) continue;
    for (const reference of occurrences(locatorVA)) {
      const vtable = reference + 4;
      if (vtable + 32 > bytes.length) continue;
      if (!Array.from({ length: 8 }, (_, i) => word(vtable + i * 4)).every(inspection.isCodeVA))
        continue;
      const receiver = inspection.rawFromVA(word(vtable + 28));
      if (receiver < 0) continue;
      const body = hex(bytes, receiver, 768);
      // The original ImageList receiver reads message and lParam from this
      // call frame, then dispatches the bounded 286..319 message jump table.
      if (!body.includes('8bd9') || !body.includes('8b7514') || !body.includes('8b450c')) continue;
      const match = /05e2feffff83f8210f87[0-9a-f]{8}ff2485([0-9a-f]{8})/.exec(body);
      if (!match || match.index % 2) continue;
      const table = inspection.rawFromVA(word(receiver + match.index / 2 + 17));
      if (table < 0 || table + (rawMessage - 286 + 1) * 4 > bytes.length) continue;
      const branch = inspection.rawFromVA(word(table + (rawMessage - 286) * 4));
      if (branch < 0) continue;
      // pending=l; enabled=l; if(l) dirty=1; result=0. Branch destinations are
      // local to this receiver; no normalized callee identity is assumed.
      const leaf = hex(bytes, branch, 34);
      if (
        !/^89b38000000089737c85f60f84[0-9a-f]{8}c783900000000100000033c0e9[0-9a-f]{8}$/.test(leaf)
      )
        continue;
      const zero = branch + 17 + view.getInt32(branch + 13, true),
        done = branch + 34 + view.getInt32(branch + 30, true);
      if (zero < receiver || zero >= receiver + 4096 || done < receiver || done >= receiver + 4096)
        continue;
      if (
        !/^33c0e9[0-9a-f]{8}$/.test(hex(bytes, zero, 7)) ||
        zero + 7 + view.getInt32(zero + 3, true) !== done
      )
        continue;
      return true;
    }
  }
  return false;
}

/**
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @returns {NonNullable<import('../../../types/abi.d.ts').RuntimeNativeAnchors['wrapperEvidence']>}
 */
function scanNativeWrapperEvidence(bytes, inspection) {
  const drawMessage = sendWrapper(bytes, inspection, 262, 2),
    reset = sendWrapper(bytes, inspection, 1065, 1),
    attach = sendWrapper(bytes, inspection, 1066, 2),
    detach = sendWrapper(bytes, inspection, 1067, 1);
  return {
    drawRasterGate:
      drawMessage !== null && nativeDrawValueGate(bytes, inspection, drawMessage)
        ? {
            rawMessage: drawMessage,
            canonicalMessage: 286,
            contract: 'pending-enabled-value-and-dirty',
            wrapper: 'two-word-lparam-control2',
            receiver: 'rtti-image-list-value-gate',
          }
        : null,
    camera:
      reset !== null &&
      attach === reset + 1 &&
      detach === reset + 2 &&
      sendWrapper(bytes, inspection, 1068, 2) === attach &&
      sendWrapper(bytes, inspection, 1069, 1) === detach
        ? { reset, attach, detach, contract: 'one-two-one-word-camera-send-group-control2' }
        : null,
  };
}

/**
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @returns {NonNullable<import('../../../types/abi.d.ts').RuntimeNativeAnchors['wrapperEvidence']>}
 */
export function nativeWrapperEvidence(bytes, inspection) {
  try {
    return scanNativeWrapperEvidence(bytes, inspection);
  } catch {
    // Optional observation evidence cannot reject an otherwise admitted PE.
    return { drawRasterGate: null, camera: null };
  }
}
