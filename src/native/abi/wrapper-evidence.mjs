// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Read-only subcontracts, not a new admission path. Never execute PE code.
import { ContractReader, platformImport } from './mid-emote-evidence.mjs';
import { HEADER_CGL_CODE as memoryCode } from './mid-emote-code.mjs';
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

const globalFileCode = {
  main244: [
    '568b742410578b3e85ff75148b4424185f5ec70000000000b801000000c21000ff760c8b4c2410e8 @c(_) 85c074dcff76088bcf50ff7604e8 @c(globalWrite) 8b4424185f5ec70001000000b801000000c21000',
    '568b742410578b3e85ff7432ff760c8b4c2410e8 @c(_) 85c07422ff76088bcf50ff7604e8 @c(globalWrite) 8b4424185f5ec70001000000b801000000c210008b4424185f5ec70000000000b801000000c21000',
  ],
  entry:
    '558bec83ec088b4508568b7510578945f88bf96a088d45f88975fc50e8 @c(globalAppend) 56ff750c8bcfe8 @c(globalAppend) 5fb8010000005e8be55dc20c00',
  append: [
    '558bec53578bf98b078b40088bd803450cc1eb13c1e8133bc3764d568d6424008b07438b308b400405 @u(globalGrowth) 506a00e8 @c(globalAllocate) 8b0f89018b07ff700456ff30e8 @c(globalCopyBytes) 56e8 @c(globalRelease) 8b0783c418814004 @u(globalGrowth) 8b078b400803450cc1e8133bc377b95e8b0f8b5d0c53ff75088b4108030150e8 @c(globalCopyBytes) 8b0783c40c0158088b075f5b8b40085dc20800',
    '558bec53578bf98b0f8b41088bd803450cc1eb13c1e8133bc3764d560f1f40008b07438b308b400405 @u(globalGrowth) 506a00e8 @c(globalAllocate) 8b0f89018b07ff700456ff30e8 @c(globalCopyBytes) 56e8 @c(globalRelease) 8b0783c418814004 @u(globalGrowth) 8b0f8b410803450cc1e8133bc377b95e8b5d0c8b4108030153ff750850e8 @c(globalCopyBytes) 8b0783c40c0158088b075f5b8b40085dc20800',
  ],
  copyBytes:
    '558bec538b5d1085db0f84b4000000568b750885f60f84a7000000578b7d0c85ff0f849a0000008b0d @d(_) 85c90f84810000006a00e8 @c(_) 83782800744ef6c30775218b750c8b7d088b4d10c1e9030f6f0683c6080f7f0783c708e2f20f775f5e5b5dc38bc383e00375268b750c8b7d088b4d10c1e9020f6e0683c6040f7e0783c704e2f20f775f5e5b5dc38bc383e00385c0751d8b750c8b7d088b4d10c1e9028b1683c604891783c704e2f45f5e5b5dc3535756e8 @c(_) 83c40c5f5e5b5dc3',
};

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection */
function globalFileGrowth(bytes, inspection) {
  for (const wrapper of globalFileCode.main244) {
    for (const append of globalFileCode.append) {
      const reader = new ContractReader(bytes, inspection);
      if (
        !reader.match(inspection.slotOffset(244), wrapper) ||
        !reader.callee('globalWrite', globalFileCode.entry) ||
        !reader.callee('globalAppend', append) ||
        reader.roles.get('globalGrowth') !== 0x80000 ||
        !reader.callee('globalAllocate', memoryCode.allocate.replaceAll('cgl', 'global')) ||
        !reader.callee('globalRelease', memoryCode.release.replaceAll('cgl', 'global'))
      )
        continue;
      if (
        !reader.callee('globalCopyBytes', memoryCode.copyBytes) &&
        !reader.callee('globalCopyBytes', globalFileCode.copyBytes)
      )
        continue;
      if (
        ['HeapAlloc', 'HeapFree'].every((symbol) =>
          ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'].some((library) => {
            const imported = platformImport(reader, library, symbol);
            return imported !== null && imported === reader.roles.get('global' + symbol);
          }),
        )
      )
        return 0x80000;
    }
  }
  return null;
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
    detach = sendWrapper(bytes, inspection, 1067, 1),
    growthBytes = globalFileGrowth(bytes, inspection);
  return {
    ...(growthBytes !== null ? { globalFileGrowthBytes: growthBytes } : {}),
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
