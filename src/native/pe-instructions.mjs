// SPDX-License-Identifier: MPL-2.0
// Bounded legacy x86 instruction lengths for static PE metadata. This reader
// never follows control flow, maps a process or executes an instruction.
// @ts-check

/**
 * @typedef {{
 *   offset: number; opcodeOffset: number; opcode: number; opcode2?: number;
 *   length: number; immediateOffset: number; immediateSize: number;
 * }} PEInstruction
 * @typedef {{ modRM: boolean; immediateSize: number }} OperandShape
 */

const prefixes = new Set([0x26, 0x2e, 0x36, 0x3e, 0x64, 0x65, 0x66, 0x67, 0xf0, 0xf2, 0xf3]);
const singleByte = new Set([
  0x60, 0x61, 0x6c, 0x6d, 0x6e, 0x6f, 0x9b, 0x9c, 0x9d, 0x9e, 0x9f, 0xc3, 0xc9, 0xcb, 0xcc, 0xce,
  0xcf, 0xd6, 0xd7, 0xf1, 0xf4, 0xf5,
]);
const twoByte = new Set([
  0x05, 0x06, 0x07, 0x08, 0x09, 0x0b, 0x0e, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x37, 0x77, 0xa0,
  0xa1, 0xa2, 0xa8, 0xa9, 0xaa,
]);

/** @param {number} op @param {number} word @param {number} address @returns {OperandShape | null} */
function primaryShape(op, word, address) {
  if (op < 0x40) {
    const tail = op & 7;
    return { modRM: tail < 4, immediateSize: tail === 4 ? 1 : tail === 5 ? word : 0 };
  }
  if ((op >= 0x40 && op <= 0x5f) || (op >= 0x90 && op <= 0x99) || singleByte.has(op))
    return { modRM: false, immediateSize: 0 };
  if (op === 0x62 || op === 0x63) return { modRM: true, immediateSize: 0 };
  if (op === 0x68 || op === 0x69) return { modRM: op === 0x69, immediateSize: word };
  if (op === 0x6a || op === 0x6b) return { modRM: op === 0x6b, immediateSize: 1 };
  if ((op >= 0x70 && op <= 0x7f) || (op >= 0xb0 && op <= 0xb7))
    return { modRM: false, immediateSize: 1 };
  if (op >= 0x80 && op <= 0x8f)
    return { modRM: true, immediateSize: op <= 0x83 ? (op === 0x81 ? word : 1) : 0 };
  if (op === 0x9a || op === 0xea) return { modRM: false, immediateSize: word + 2 };
  if (op >= 0xa0 && op <= 0xa3) return { modRM: false, immediateSize: address };
  if ((op >= 0xa4 && op <= 0xa7) || (op >= 0xaa && op <= 0xaf))
    return { modRM: false, immediateSize: 0 };
  if (op === 0xa8 || op === 0xa9) return { modRM: false, immediateSize: op === 0xa8 ? 1 : word };
  if (op >= 0xb8 && op <= 0xbf) return { modRM: false, immediateSize: word };
  if (op === 0xc0 || op === 0xc1 || op === 0xc6) return { modRM: true, immediateSize: 1 };
  if (op === 0xc2 || op === 0xca) return { modRM: false, immediateSize: 2 };
  if (op === 0xc4 || op === 0xc5 || (op >= 0xd0 && op <= 0xd3) || (op >= 0xd8 && op <= 0xdf))
    return { modRM: true, immediateSize: 0 };
  if (op === 0xc7) return { modRM: true, immediateSize: word };
  if (op === 0xc8) return { modRM: false, immediateSize: 3 };
  if (op === 0xcd || op === 0xd4 || op === 0xd5 || (op >= 0xe0 && op <= 0xe7) || op === 0xeb)
    return { modRM: false, immediateSize: 1 };
  if (op === 0xe8 || op === 0xe9) return { modRM: false, immediateSize: word };
  if ((op >= 0xec && op <= 0xef) || (op >= 0xf8 && op <= 0xfd))
    return { modRM: false, immediateSize: 0 };
  if (op === 0xf6 || op === 0xf7 || op === 0xfe || op === 0xff)
    return { modRM: true, immediateSize: 0 };
  return null;
}

/** @param {number} op @param {number} word @returns {OperandShape | null} */
function secondaryShape(op, word) {
  if (twoByte.has(op) || (op >= 0xc8 && op <= 0xcf)) return { modRM: false, immediateSize: 0 };
  if (op >= 0x80 && op <= 0x8f) return { modRM: false, immediateSize: word };
  if ([0x0f, 0x70, 0x71, 0x72, 0x73, 0xa4, 0xac, 0xba, 0xc2, 0xc4, 0xc5, 0xc6].includes(op))
    return { modRM: true, immediateSize: 1 };
  if (
    op <= 3 ||
    op === 0x0d ||
    (op >= 0x10 && op <= 0x26) ||
    (op >= 0x28 && op <= 0x2f) ||
    (op >= 0x40 && op <= 0x6f) ||
    (op >= 0x74 && op <= 0x76) ||
    (op >= 0x7c && op <= 0x7f) ||
    (op >= 0x90 && op <= 0x9f) ||
    [0xa3, 0xa5, 0xab, 0xad, 0xae, 0xaf].includes(op) ||
    (op >= 0xb0 && op <= 0xb9) ||
    (op >= 0xbb && op <= 0xc1) ||
    op === 0xc3 ||
    op === 0xc7 ||
    op >= 0xd0
  )
    return { modRM: true, immediateSize: 0 };
  return null;
}

/** @param {Uint8Array} bytes @param {number} at @param {number} end @param {number} address */
function modRMEnd(bytes, at, end, address) {
  if (at >= end) return null;
  const modRM = bytes[at++],
    mod = modRM >>> 6,
    rm = modRM & 7;
  if (mod === 3) return at;
  if (address === 2) return at + (mod === 0 && rm === 6 ? 2 : mod === 1 ? 1 : mod === 2 ? 2 : 0);
  if (rm === 4) {
    if (at >= end) return null;
    const sib = bytes[at++];
    if (mod === 0 && (sib & 7) === 5) at += 4;
  } else if (mod === 0 && rm === 5) at += 4;
  return at + (mod === 1 ? 1 : mod === 2 ? 4 : 0);
}

/** @param {Uint8Array} bytes @param {number} offset @param {number} end @returns {PEInstruction | 'truncated' | null} */
function readInstruction(bytes, offset, end) {
  let at = offset,
    word = 4,
    address = 4;
  while (at < end && prefixes.has(bytes[at])) {
    if (bytes[at] === 0x66) word = 2;
    if (bytes[at] === 0x67) address = 2;
    if (++at - offset >= 15) return null;
  }
  if (at >= end) return 'truncated';
  const opcodeOffset = at,
    opcode = bytes[at++];
  let opcode2, shape;
  if (opcode === 0x0f) {
    if (at >= end) return 'truncated';
    opcode2 = bytes[at++];
    if (opcode2 === 0x38 || opcode2 === 0x3a) {
      if (at >= end) return 'truncated';
      at++;
      shape = { modRM: true, immediateSize: opcode2 === 0x3a ? 1 : 0 };
    } else shape = secondaryShape(opcode2, word);
  } else shape = primaryShape(opcode, word, address);
  if (!shape) return null;
  if (shape.modRM) {
    if (at >= end) return 'truncated';
    const modRM = bytes[at],
      group = (modRM >>> 3) & 7;
    // Register forms would introduce VEX/EVEX or XOP encoding, which is not
    // part of these legacy PE handlers. Do not guess their boundaries.
    if ([0x62, 0xc4, 0xc5].includes(opcode) && modRM >= 0xc0) return null;
    if (opcode === 0x8f && group !== 0) return null;
    if ((opcode === 0xf6 || opcode === 0xf7) && group <= 1)
      shape.immediateSize = opcode === 0xf6 ? 1 : word;
    const next = modRMEnd(bytes, at, end, address);
    if (next === null) return 'truncated';
    at = next;
  }
  const immediateOffset = at;
  at += shape.immediateSize;
  if (at - offset > 15) return null;
  if (at > end) return 'truncated';
  return {
    offset,
    opcodeOffset,
    opcode,
    opcode2,
    length: at - offset,
    immediateOffset,
    immediateSize: shape.immediateSize,
  };
}

/**
 * Unknown instructions or truncated input invalidate the observation. A scan
 * budget may stop before the next complete instruction; its partial bytes are
 * not observed. Operands are never rescanned as opcodes.
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} limit
 * @returns {PEInstruction[] | null}
 */
export function readPEHandlerInstructions(bytes, offset, limit) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= bytes.length ||
    !Number.isSafeInteger(limit) ||
    limit <= 0
  )
    return null;
  const end = Math.min(bytes.length, offset + limit),
    instructions = [];
  for (let at = offset; at < end; ) {
    const instruction = readInstruction(bytes, at, end);
    if (instruction === 'truncated') return end < bytes.length ? instructions : null;
    if (!instruction) return null;
    instructions.push(instruction);
    at += instruction.length;
    if ([0xc2, 0xc3, 0xca, 0xcb].includes(instruction.opcode)) break;
  }
  return instructions;
}
