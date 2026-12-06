// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { encodeCP932 } from '../kcs/strings.mjs';
/** @typedef {import('../../types/engine.d.ts').NarrowEncoding} NarrowEncoding */
/** @typedef {import('../../types/engine.d.ts').NarrowPairPolicy} NarrowPairPolicy */
/** @typedef {import('../../types/engine.d.ts').NarrowPunctuation} NarrowPunctuation */
/** @typedef {import('../../types/engine.d.ts').NativeVMMachine} NativeVMMachine */
/** @typedef {import('../../types/engine.d.ts').NativeVMFormatServices} NativeVMFormatServices */

/**
 * @param {readonly number[]} args
 * @param {NativeVMMachine} machine
 * @param {number} index
 * @returns {number}
 */
export function nativeDataArgument(args, machine, index) {
  return index < args.length ? args[index] : machine.nativeArgument(index);
}
/**
 * @param {NativeVMMachine} machine
 * @param {number} address
 * @returns {boolean}
 */
export function nativeDataMapped(machine, address) {
  try {
    machine.region(address >>> 0, 1);
    return true;
  } catch {
    return false;
  }
}
/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
export function nativeDataString(bytes) {
  const end = bytes.indexOf(0);
  return end < 0 ? bytes : bytes.subarray(0, end);
}
/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function nativeDataKey(bytes) {
  return Array.from(nativeDataString(bytes), (byte) => String.fromCharCode(byte)).join('');
}
/**
 * @param {readonly number[]} args
 * @param {NativeVMMachine} machine
 * @param {NativeVMFormatServices} services
 * @param {number} index
 * @returns {Uint8Array | null}
 */
export function nativeDataFormat(args, machine, services, index) {
  const address = nativeDataArgument(args, machine, index);
  if (!nativeDataMapped(machine, address)) return null;
  return nativeDataString(
    services.formatBytes
      ? services.formatBytes(address, machine)
      : encodeCP932(services.format(address, machine)),
  );
}

/**
 * @param {string} text
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function nativeDataBytes(text) {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}
/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array<ArrayBuffer>[]}
 */
export function nativeDataLines(bytes) {
  const lines = nativeDataKey(bytes).split(/\r\n|\r|\n/),
    result = [];
  let comment = false;
  for (const line of lines) {
    let text = '';
    for (let i = 0; i < line.length; i++) {
      if (comment) {
        if (line[i] === '*' && line[i + 1] === '/') {
          comment = false;
          i++;
        }
      } else if (line[i] === '/' && line[i + 1] === '/') break;
      else if (line[i] === '/' && line[i + 1] === '*') {
        comment = true;
        i++;
      } else text += line[i];
    }
    text = text.replaceAll('\t', ' ').replace(/ +/g, ' ').replace(/^ | $/g, '');
    if (text) result.push(nativeDataBytes(text));
  }
  return result;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} at
 * @param {NarrowPairPolicy} [policy]
 * @returns {boolean}
 */
export function nativeDataPair(bytes, at, policy = 'standard') {
  const first = bytes[at],
    second = bytes[at + 1];
  if (policy === 'wide') return first >= 0x81 && first <= 0xfe && second >= 0x40 && second <= 0xfe;
  if (policy !== 'standard') throw new Error('Unreviewed native data pair policy');
  return (
    ((first >= 0x81 && first <= 0x9f) || (first >= 0xe0 && first <= 0xef)) &&
    ((second >= 0x40 && second <= 0x7e) || (second >= 0x80 && second <= 0xfc))
  );
}

/** @type {Readonly<Record<NarrowEncoding, string>>} */
const NARROW_DECODER_LABELS = Object.freeze({
  cp932: 'shift_jis',
  gbk: 'gbk',
  big5: 'big5',
});
/** @type {Readonly<Record<NarrowEncoding, NarrowPunctuation>>} */
const NARROW_PUNCTUATION = Object.freeze({
  cp932: Object.freeze({ space: 0x8140, period: 0x8142, quoteOpen: 0x8175 }),
  gbk: Object.freeze({ space: 0xa1a1, period: 0xa1a3, quoteOpen: 0xa1b8 }),
  big5: Object.freeze({ space: 0xa140, period: 0xa143, quoteOpen: 0xa175 }),
});
/** @type {Map<NarrowEncoding, TextDecoder>} */
const narrowDecoders = new Map();
/** @type {Map<NarrowEncoding, Map<string, [number, number]>>} */
const narrowEncoders = new Map();

/**
 * @param {string | null | undefined} [encoding]
 * @returns {NarrowEncoding}
 */
export function normalizeNarrowEncoding(encoding = 'cp932') {
  const key = encoding == null ? 'cp932' : String(encoding).toLowerCase();
  if (!Object.hasOwn(NARROW_DECODER_LABELS, key))
    throw new Error(`Unsupported narrow text encoding: ${encoding}`);
  return /** @type {NarrowEncoding} */ (key);
}

/**
 * A patch's complete byte-code to BMP display table is data, never executable code.
 * @param {Uint8Array} bytes
 * @returns {Uint16Array}
 */
export function readTextCharacterMap(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== 131072)
    throw new TypeError('Text codepage requires exactly 65536 little-endian words');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    map = new Uint16Array(65536);
  for (let code = 0; code < map.length; code++) map[code] = view.getUint16(code * 2, true);
  validateTextCharacterMap(map);
  return map;
}

/** @param {Uint16Array | null | undefined} map @returns {Uint16Array | undefined} */
export function copyTextCharacterMap(map) {
  if (map == null) return undefined;
  validateTextCharacterMap(map);
  return map.slice();
}

/** @typedef {{offset: number; length: number; encoding: 'cp932'}} DisplayTextSpan */
/** @param {readonly DisplayTextSpan[]} spans @param {number} length @returns {DisplayTextSpan[]} */
export function copyDisplayTextSpans(spans, length) {
  if (!Array.isArray(spans)) throw new TypeError('Invalid display text provenance');
  let end = 0;
  /** @type {DisplayTextSpan[]} */
  const copied = [];
  for (const span of spans) {
    if (
      !span ||
      span.encoding !== 'cp932' ||
      !Number.isSafeInteger(span.offset) ||
      !Number.isSafeInteger(span.length) ||
      span.offset < end ||
      span.length < 1 ||
      span.offset + span.length > length
    )
      throw new TypeError('Invalid display text provenance');
    end = span.offset + span.length;
    const previous = copied.at(-1);
    if (previous && previous.offset + previous.length === span.offset)
      previous.length += span.length;
    else copied.push({ offset: span.offset, length: span.length, encoding: span.encoding });
  }
  return copied;
}
/** @param {readonly DisplayTextSpan[]} spans @param {number} start @param {number} end @returns {DisplayTextSpan[]} */
export function sliceDisplayTextSpans(spans, start, end) {
  return spans.flatMap((span) => {
    const left = Math.max(start, span.offset),
      right = Math.min(end, span.offset + span.length);
    return left < right
      ? [{ offset: left - start, length: right - left, encoding: span.encoding }]
      : [];
  });
}

/** @param {Uint16Array} map */
function validateTextCharacterMap(map) {
  if (
    !(map instanceof Uint16Array) ||
    map.length !== 65536 ||
    map.some(
      (character, code) =>
        (code < 128 && character !== code) || (character >= 0xd800 && character <= 0xdfff),
    )
  )
    throw new TypeError('Invalid text codepage character map');
}

/**
 * @param {Uint8Array} bytes
 * @param {string | null | undefined} [encoding]
 * @param {Uint16Array | null | undefined} [characterMap]
 * @returns {string}
 */
export function decodeNarrowBytes(bytes, encoding = 'cp932', characterMap) {
  const key = normalizeNarrowEncoding(encoding);
  if (characterMap) {
    let text = '';
    for (let at = 0; at < bytes.length; ) {
      const pair = nativeDataPair(bytes, at, narrowPairPolicy(key)),
        code = pair ? (bytes[at] << 8) | bytes[at + 1] : bytes[at];
      text += String.fromCharCode(characterMap[code] || (code === 0 ? 0 : 0xfffd));
      at += pair ? 2 : 1;
    }
    return text;
  }
  let decoder = narrowDecoders.get(key);
  if (!decoder) {
    decoder = new TextDecoder(NARROW_DECODER_LABELS[key]);
    narrowDecoders.set(key, decoder);
  }
  return decoder.decode(bytes);
}

/**
 * @param {NarrowEncoding} encoding
 * @returns {Map<string, [number, number]>}
 */
function narrowEncoderTable(encoding) {
  let table = narrowEncoders.get(encoding);
  if (table) return table;
  table = new Map();
  const decoder = new TextDecoder(NARROW_DECODER_LABELS[encoding]);
  const pair = new Uint8Array(2);
  for (let hi = 0x81; hi <= 0xfe; hi++) {
    pair[0] = hi;
    for (let lo = 0x40; lo <= 0xfe; lo++) {
      if (lo === 0x7f) continue;
      pair[1] = lo;
      const ch = decoder.decode(pair);
      if (ch.length === 1 && ch !== '\ufffd' && !table.has(ch)) table.set(ch, [hi, lo]);
    }
  }
  narrowEncoders.set(encoding, table);
  return table;
}

/** @param {Uint16Array} characterMap @param {NarrowEncoding} encoding */
function mappedNarrowEncoderTable(characterMap, encoding) {
  const table = new Map(),
    pair = new Uint8Array(2),
    policy = narrowPairPolicy(encoding);
  for (let code = 128; code < characterMap.length; code++) {
    const character = characterMap[code];
    if (!character) continue;
    /** @type {number[]} */
    let encoded;
    if (code < 256) {
      pair[0] = code;
      pair[1] = 0x40;
      // A lead byte alone would consume the next character's first byte.
      if (nativeDataPair(pair, 0, policy)) continue;
      encoded = [code];
    } else {
      pair[0] = code >>> 8;
      pair[1] = code & 255;
      if (!nativeDataPair(pair, 0, policy)) continue;
      encoded = [pair[0], pair[1]];
    }
    const text = String.fromCharCode(character);
    if (!table.has(text)) table.set(text, encoded);
  }
  return table;
}

/**
 * @param {string | null | undefined} text
 * @param {string | null | undefined} [encoding]
 * @param {Uint16Array | null | undefined} [characterMap]
 * @returns {Uint8Array}
 */
export function encodeNarrowBytes(text, encoding = 'cp932', characterMap) {
  const key = normalizeNarrowEncoding(encoding);
  if (key === 'cp932' && !characterMap) return encodeCP932(text);
  const table = characterMap
      ? mappedNarrowEncoderTable(characterMap, key)
      : narrowEncoderTable(key),
    /** @type {number[]} */
    out = [];
  for (const ch of String(text ?? '')) {
    const code = ch.charCodeAt(0);
    if (ch.length === 1 && code < 0x80) out.push(code);
    else {
      const pair = table.get(ch);
      if (pair) out.push(...pair);
      else out.push(0x3f);
    }
  }
  return Uint8Array.from(out);
}

/**
 * @param {number} code
 * @param {string | null | undefined} [encoding]
 * @param {Uint16Array | null | undefined} [characterMap]
 * @returns {string}
 */
export function decodeNarrowUnit(code, encoding = 'cp932', characterMap) {
  return decodeNarrowBytes(
    Uint8Array.from(code > 255 ? [(code >>> 8) & 255, code & 255] : [code & 255]),
    encoding,
    characterMap,
  );
}

/**
 * @param {string | null | undefined} [encoding]
 * @param {NarrowPairPolicy} [abiPolicy]
 * @returns {NarrowPairPolicy}
 */
export function narrowPairPolicy(encoding = 'cp932', abiPolicy = 'standard') {
  const key = normalizeNarrowEncoding(encoding);
  return key === 'cp932' ? abiPolicy : 'wide';
}

/**
 * @param {string | null | undefined} [encoding]
 * @returns {NarrowPunctuation}
 */
export function narrowPunctuation(encoding = 'cp932') {
  return NARROW_PUNCTUATION[normalizeNarrowEncoding(encoding)];
}

/**
 * @param {Uint8Array} bytes
 * @returns {NarrowEncoding}
 */
export function detectNarrowEncodingFromBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return 'cp932';
  let gbkHanzi = 0,
    gbkTotalPairs = 0,
    gbkBadHigh = 0;
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    const b = bytes[i + 1];
    if (a >= 0x81 && a <= 0xfe && b >= 0x40 && b <= 0xfe && b !== 0x7f) {
      gbkTotalPairs++;
      if (a >= 0xb0 && a <= 0xf7 && b >= 0xa1 && b <= 0xfe) gbkHanzi++;
      i += 2;
    } else {
      gbkBadHigh++;
      i++;
    }
  }
  if (gbkHanzi < 20 || gbkBadHigh * 8 > gbkTotalPairs) return 'cp932';
  let sjisKana = 0,
    sjisHalfwidth = 0;
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    if (a >= 0xa1 && a <= 0xdf) {
      sjisHalfwidth++;
      i++;
      continue;
    }
    if (nativeDataPair(bytes, i, 'standard')) {
      const code = (a << 8) | bytes[i + 1];
      if ((code >= 0x829f && code <= 0x82f1) || (code >= 0x8340 && code <= 0x8396)) sjisKana++;
      i += 2;
    } else i++;
  }
  if (gbkHanzi >= sjisKana * 4 && sjisHalfwidth >= 20) return 'gbk';
  return 'cp932';
}
/**
 * @param {Uint8Array} bytes
 * @returns {NarrowEncoding}
 */
export function detectShortNarrowEncoding(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return 'cp932';
  let gbkHanzi = 0,
    gbkTotal = 0,
    gbkBad = 0;
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    const b = bytes[i + 1];
    if (a >= 0x81 && a <= 0xfe && b >= 0x40 && b <= 0xfe && b !== 0x7f) {
      gbkTotal++;
      if (a >= 0xb0 && a <= 0xf7 && b >= 0xa1 && b <= 0xfe) gbkHanzi++;
      i += 2;
    } else {
      gbkBad++;
      i++;
    }
  }
  if (gbkHanzi < 2 || gbkBad > 0 || gbkTotal < 2) return 'cp932';
  let sjisKana = 0,
    sjisSuspect = 0;
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    if (a >= 0xa1 && a <= 0xdf) {
      sjisSuspect++;
      i++;
      continue;
    }
    if (a >= 0xf0 && a <= 0xfe) {
      sjisSuspect++;
      i += nativeDataPair(bytes, i, 'standard') ? 2 : 1;
      continue;
    }
    if (nativeDataPair(bytes, i, 'standard')) {
      const code = (a << 8) | bytes[i + 1];
      if ((code >= 0x829f && code <= 0x82f1) || (code >= 0x8340 && code <= 0x8396)) sjisKana++;
      i += 2;
    } else {
      sjisSuspect++;
      i++;
    }
  }
  return sjisKana === 0 && sjisSuspect >= 2 ? 'gbk' : 'cp932';
}
/**
 * @param {NativeVMMachine} machine
 * @param {number} address
 * @param {number} [capacity]
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function nativeDataCString(machine, address, capacity = 0x10000000) {
  /** @type {number[]} */
  const bytes = [];
  for (let at = 0; at < capacity; at++) {
    const byte = machine.load((address + at) >>> 0, 1);
    if (!byte) return Uint8Array.from(bytes);
    bytes.push(byte);
  }
  throw new RangeError('Native data string exceeds its destination capacity');
}
/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array<ArrayBuffer>[][]}
 */
export function nativeDataTSV(bytes) {
  /** @type {Uint8Array<ArrayBuffer>[][]} */
  const rows = [];
  let at = 0;
  while (at < bytes.length) {
    /** @type {Uint8Array<ArrayBuffer>[]} */
    const fields = [];
    while (at < bytes.length && bytes[at] !== 13 && bytes[at] !== 10) {
      /** @type {number[]} */
      const field = [],
        quoted = bytes[at] === 34;
      if (quoted) at++;
      let end = false;
      while (at < bytes.length && !end) {
        const byte = bytes[at];
        if (!byte) throw new Error('Native TSV stops advancing at an embedded NUL');
        if ((byte === 9 && !quoted) || ((byte === 13 || byte === 10) && !quoted)) break;
        if (byte === 34) {
          if (bytes[at + 1] === 34) {
            field.push(34);
            at += 2;
          } else {
            at++;
            end = true;
          }
        } else if (byte === 13 || byte === 10) {
          at++;
          if (bytes[at] === (byte === 13 ? 10 : 13)) at++;
        } else if (nativeDataPair(bytes, at)) {
          field.push(byte, bytes[at + 1]);
          at += 2;
        } else {
          field.push(byte);
          at++;
        }
      }
      while (at < bytes.length && ![9, 10, 13].includes(bytes[at])) {
        if (!bytes[at]) throw new Error('Native TSV stops advancing at an embedded NUL');
        at += nativeDataPair(bytes, at) ? 2 : 1;
      }
      if (bytes[at] === 9) at++;
      fields.push(Uint8Array.from(field));
    }
    rows.push(fields);
    const newline = bytes[at++];
    if (newline === 13 && bytes[at] === 10) at++;
  }
  return rows;
}
