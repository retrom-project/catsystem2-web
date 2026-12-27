// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Read-only subcontracts, not a new admission path. Never execute PE code.
import { ContractReader, platformImport } from './mid-emote-evidence.mjs';
import { HEADER_CGL_CODE as memoryCode } from './mid-emote-code.mjs';
import { readPEHandlerInstructions } from '../pe-instructions.mjs';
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

const widePercentSUnderscore = Uint8Array.of(0x25, 0x00, 0x73, 0x00, 0x5f, 0x00, 0x00, 0x00);
const remainingWrapperPrefix8 = '8b4c24088b018b40108d542408528b5424108b126a006a006a0068';
const remainingWrapperPrefix7 = '8b4c24088b018b400c8d542408528b5424108b126a006a006a0068';
const remainingWrapperSuffix = '528b510452ffd08b4c24108b5424088911b801000000c21000';

/**
 * Inspect slot 616 and `.?AVkcTaskStringPlane2@@`'s message receiver (vtable[7] or legacy vtable[6])
 * to determine whether the CP932 remaining query (op 5) negates its pending-glyph
 * count into a completion boolean (`neg eax; sbb eax,eax; inc eax` or `cmp [edi+disp], 0; sete al`)
 * or stores the raw remaining count directly. Returns:
 * - `true` when the verified op 5 branch returns a completion boolean;
 * - `false` when the verified op 5 branch stores the raw count directly;
 * - `undefined` when the wrapper or receiver shape is absent.
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @returns {boolean | undefined}
 */
export function nativeCP932RemainingIsComplete(bytes, inspection) {
  const at616 = inspection.slotOffset(616);
  if (at616 < 0) return undefined;
  const prefixLen = remainingWrapperPrefix8.length / 2,
    suffixLen = remainingWrapperSuffix.length / 2;
  if (at616 + prefixLen + 4 + suffixLen > bytes.length) return undefined;
  const matchedPrefix = hex(bytes, at616, prefixLen);
  const legacyVtable7 = matchedPrefix === remainingWrapperPrefix7;
  if (matchedPrefix !== remainingWrapperPrefix8 && !legacyVtable7) return undefined;
  const immediate = at616 + prefixLen;
  if (hex(bytes, immediate + 4, suffixLen) !== remainingWrapperSuffix) return undefined;
  const reader = new ContractReader(bytes, inspection),
    view = reader.view,
    rawMessage = view.getUint32(immediate, true);
  if (rawMessage < 340 || rawMessage > 520) return undefined;
  const receiver = reader.virtualMethod(
    '.?AVkcTaskStringPlane2@@',
    legacyVtable7 ? 6 : 7,
    legacyVtable7 ? 7 : 8,
  );
  if (receiver < 0) return undefined;
  const scanEnd = Math.min(bytes.length - 22, receiver + 768);
  for (let at = receiver; at <= scanEnd; at++) {
    if (
      bytes[at] !== 0x8d ||
      bytes[at + 1] !== 0x88 ||
      bytes[at + 6] !== 0x83 ||
      bytes[at + 7] !== 0xf9 ||
      bytes[at + 9] !== 0x0f ||
      bytes[at + 10] !== 0x87 ||
      bytes[at + 15] !== 0xff ||
      bytes[at + 16] !== 0x24 ||
      bytes[at + 17] !== 0x8d
    )
      continue;
    const sub = -view.getInt32(at + 2, true),
      maxOp = bytes[at + 8],
      index = rawMessage - sub;
    if (index < 0 || index > maxOp) continue;
    const table = inspection.rawFromVA(view.getUint32(at + 18, true));
    if (table < 0 || table + (index + 1) * 4 > bytes.length) continue;
    const branch = inspection.rawFromVA(view.getUint32(table + index * 4, true));
    if (branch < receiver || branch >= receiver + 4096 || branch + 18 > bytes.length) continue;
    // Legacy 7-slot receiver direct zero-check:
    // mov ecx, [ebp+0x1c]; xor eax, eax; cmp [edi+disp32], eax; sete al; mov [ecx], eax; xor eax, eax
    if (
      bytes[branch] === 0x8b &&
      bytes[branch + 1] === 0x4d &&
      bytes[branch + 2] === 0x1c &&
      bytes[branch + 3] === 0x33 &&
      bytes[branch + 4] === 0xc0 &&
      bytes[branch + 5] === 0x39 &&
      bytes[branch + 6] === 0x87 &&
      hex(bytes, branch + 11, 7) === '0f94c0890133c0'
    )
      return true;
    if (branch + 19 > bytes.length) continue;
    if (
      bytes[branch] !== 0x8b ||
      bytes[branch + 1] !== 0x96 ||
      bytes[branch + 6] !== 0x52 ||
      bytes[branch + 7] !== 0xe8 ||
      bytes[branch + 12] !== 0x8b ||
      bytes[branch + 13] !== 0x4d ||
      bytes[branch + 14] !== 0x1c
    )
      continue;
    const nextVA = inspection.vaFromRaw(branch + 12);
    if (nextVA < 0) continue;
    const targetVA = (nextVA + view.getInt32(branch + 8, true)) >>> 0;
    if (!inspection.isCodeVA(targetVA)) continue;
    if (branch + 24 <= bytes.length && hex(bytes, branch + 15, 9) === 'f7d81bc040890133c0')
      return true;
    if (hex(bytes, branch + 15, 4) === '890133c0') return false;
  }
  return undefined;
}

/**
 * Inspect slot 0x1cc's composite image factory to determine whether it formats
 * the narrow CP932 basename directly through wsprintfW(L"%s_") without first
 * converting it via MultiByteToWideChar. Returns:
 * - `true` when the wide L"%s_" wsprintfW call omits narrow-to-wide conversion;
 * - `false` when narrow-to-wide conversion precedes wsprintfW(L"%s_");
 * - `undefined` when no wide L"%s_" composite factory is present.
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @returns {boolean | undefined}
 */
export function nativeCompositeWideBase(bytes, inspection) {
  const at1cc = inspection.slotOffset(0x1cc);
  if (at1cc < 0) return undefined;
  const reader = new ContractReader(bytes, inspection),
    view = reader.view;
  const resolveImport = (/** @type {readonly string[]} */ libs, /** @type {string} */ sym) => {
    for (const lib of libs) {
      const va = platformImport(reader, lib, sym);
      if (va !== null) return va;
    }
    return null;
  };
  const wsprintfW = resolveImport(['USER32.dll', 'USER32.DLL', 'user32.dll'], 'wsprintfW');
  if (wsprintfW === null) return undefined;
  const mb2wc = resolveImport(
    ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'],
    'MultiByteToWideChar',
  );
  const handlerInsts = readPEHandlerInstructions(bytes, at1cc, 180);
  if (!handlerInsts) return undefined;
  /** @param {import('../pe-instructions.mjs').PEInstruction} inst */
  const directCallTarget = (inst) => {
    if (inst.opcode !== 0xe8 || inst.immediateSize !== 4) return null;
    const nextVA = inspection.vaFromRaw(inst.offset + inst.length);
    if (nextVA < 0) return null;
    const target = (nextVA + view.getInt32(inst.immediateOffset, true)) >>> 0;
    return inspection.isCodeVA(target) ? target : null;
  };
  /** @param {import('../pe-instructions.mjs').PEInstruction} inst @param {number | null} iatVA */
  const isIndirectCallTo = (inst, iatVA) =>
    iatVA !== null &&
    inst.opcode === 0xff &&
    inst.length >= 6 &&
    bytes[inst.opcodeOffset + 1] === 0x15 &&
    view.getUint32(inst.opcodeOffset + 2, true) === iatVA;
  /** @param {number} va */
  const isWideBaseFmt = (va) => {
    const raw = inspection.rawFromVA(va);
    if (raw < 0 || raw + widePercentSUnderscore.length > bytes.length) return false;
    return widePercentSUnderscore.every((b, idx) => bytes[raw + idx] === b);
  };
  /** @param {import('../pe-instructions.mjs').PEInstruction} inst */
  const isBranch = (inst) =>
    (inst.opcode >= 0x70 && inst.opcode <= 0x7f) ||
    inst.opcode === 0xeb ||
    inst.opcode === 0xe9 ||
    (inst.opcode === 0x0f &&
      inst.opcode2 !== undefined &&
      inst.opcode2 >= 0x80 &&
      inst.opcode2 <= 0x8f);
  /** @param {number} codeVA @param {number} depth @returns {boolean} */
  const callsMb2Wc = (codeVA, depth) => {
    if (mb2wc === null || depth < 0 || !inspection.isCodeVA(codeVA)) return false;
    const raw = inspection.rawFromVA(codeVA);
    if (raw < 0) return false;
    const insts = readPEHandlerInstructions(bytes, raw, 96);
    if (!insts) return false;
    for (const inst of insts) {
      if (isIndirectCallTo(inst, mb2wc)) return true;
      if (depth > 0) {
        const callee = directCallTarget(inst);
        if (callee !== null && callsMb2Wc(callee, depth - 1)) return true;
      }
    }
    return false;
  };
  for (const inst of handlerInsts) {
    const factoryVA = directCallTarget(inst);
    if (factoryVA === null) continue;
    const factoryRaw = inspection.rawFromVA(factoryVA);
    if (factoryRaw < 0) continue;
    const factoryInsts = readPEHandlerInstructions(bytes, factoryRaw, 768);
    if (!factoryInsts) continue;
    for (let i = 0; i < factoryInsts.length; i++) {
      if (!isIndirectCallTo(factoryInsts[i], wsprintfW)) continue;
      let pushesWideBaseFmt = false;
      for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
        const prev = factoryInsts[j];
        if (isBranch(prev)) break;
        if (
          prev.opcode === 0x68 &&
          prev.immediateSize === 4 &&
          isWideBaseFmt(view.getUint32(prev.immediateOffset, true))
        ) {
          pushesWideBaseFmt = true;
          break;
        }
      }
      if (!pushesWideBaseFmt) continue;
      let convertsNarrowBase = false;
      for (let j = i - 1; j >= Math.max(0, i - 16); j--) {
        const prev = factoryInsts[j];
        if (isBranch(prev)) break;
        if (isIndirectCallTo(prev, mb2wc)) {
          convertsNarrowBase = true;
          break;
        }
        const callee = directCallTarget(prev);
        if (callee !== null && callsMb2Wc(callee, 2)) {
          convertsNarrowBase = true;
          break;
        }
      }
      return !convertsNarrowBase;
    }
  }
  return undefined;
}

/**
 * Inspect slot 0x21a (direct bitmap blur) -> CBitmap::Blur dispatcher to
 * determine whether CBitmap::Blur preserves baseX/baseY (2.6.1.18..2.6.1.67)
 * or shifts baseX/baseY by the expansion offset delta (2.6.1.70+).
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @returns {boolean | undefined}
 */
export function nativeBitmapBlurPreservesBase(bytes, inspection) {
  const at21a = inspection.slotOffset(0x21a);
  if (at21a < 0) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** @param {import('../pe-instructions.mjs').PEInstruction} inst */
  const directTarget = (inst) => {
    if ((inst.opcode !== 0xe8 && inst.opcode !== 0xe9) || inst.immediateSize !== 4) return null;
    const nextVA = inspection.vaFromRaw(inst.offset + inst.length);
    if (nextVA < 0) return null;
    const target = (nextVA + view.getInt32(inst.immediateOffset, true)) >>> 0;
    return inspection.isCodeVA(target) ? target : null;
  };
  /** @param {number} raw @param {number} depth @returns {boolean | undefined} */
  const inspectDispatcher = (raw, depth) => {
    const insts = readPEHandlerInstructions(bytes, raw, 128);
    if (!insts) return undefined;
    let cmpBpp3 = false,
      cmpBpp4 = false,
      addsBaseX = false,
      addsBaseY = false;
    for (const inst of insts) {
      // cmp dword ptr [reg+0x18], 3/4  (83 78..7f 18 03/04)
      if (inst.opcode === 0x83 && inst.length === 4) {
        const modrm = bytes[inst.opcodeOffset + 1],
          disp = bytes[inst.opcodeOffset + 2],
          imm = bytes[inst.opcodeOffset + 3];
        if ((modrm & 0xf8) === 0x78 && disp === 0x18) {
          if (imm === 3) cmpBpp3 = true;
          else if (imm === 4) cmpBpp4 = true;
        }
      }
      // cmp eax, 3/4 after loading [reg+0x18] (83 f8 03/04)
      if (inst.opcode === 0x83 && inst.length === 3 && bytes[inst.opcodeOffset + 1] === 0xf8) {
        const imm = bytes[inst.opcodeOffset + 2];
        if (imm === 3) cmpBpp3 = true;
        else if (imm === 4) cmpBpp4 = true;
      }
      // add dword ptr [reg+0x30/0x34], reg  (01 40..7f 30/34)
      if (inst.opcode === 0x01 && inst.length === 3) {
        const modrm = bytes[inst.opcodeOffset + 1],
          disp = bytes[inst.opcodeOffset + 2];
        if ((modrm & 0xc0) === 0x40 && (modrm & 7) !== 4) {
          if (disp === 0x30) addsBaseX = true;
          else if (disp === 0x34) addsBaseY = true;
        }
      }
    }
    if (cmpBpp3 && cmpBpp4) return !(addsBaseX && addsBaseY);
    if (depth <= 0) return undefined;
    for (const inst of insts) {
      const targetVA = directTarget(inst);
      if (targetVA === null) continue;
      const targetRaw = inspection.rawFromVA(targetVA);
      if (targetRaw < 0) continue;
      const found = inspectDispatcher(targetRaw, depth - 1);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return inspectDispatcher(at21a, 2);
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
    growthBytes = globalFileGrowth(bytes, inspection),
    compositeWideBase = nativeCompositeWideBase(bytes, inspection),
    bitmapBlurPreservesBase = nativeBitmapBlurPreservesBase(bytes, inspection),
    cp932RemainingIsComplete = nativeCP932RemainingIsComplete(bytes, inspection);
  return {
    ...(growthBytes !== null ? { globalFileGrowthBytes: growthBytes } : {}),
    ...(compositeWideBase !== undefined ? { compositeWideBase } : {}),
    ...(bitmapBlurPreservesBase !== undefined ? { bitmapBlurPreservesBase } : {}),
    ...(cp932RemainingIsComplete !== undefined ? { cp932RemainingIsComplete } : {}),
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
