// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { encodeCP932 } from '../kcs/strings.mjs';
/** @typedef {import('../../types/engine.d.ts').NarrowEncoding} NarrowEncoding */
/** @typedef {import('../../types/engine.d.ts').SceneTextEncoding} SceneTextEncoding */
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
/** @type {TextDecoder | null} */
let utf8StrictDecoder = null;
/** @type {TextDecoder | null} */
let cp932StrictDecoder = null;
/** @type {TextDecoder | null} */
let gbkStrictDecoder = null;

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

/**
 * Collect contiguous non-ASCII CP932 byte spans (including double-byte pairs whose trail byte
 * is in 0x40..0x7E) up to the first NUL byte, leaving pure-ASCII stretches untagged.
 * @param {Uint8Array} bytes
 * @returns {DisplayTextSpan[]}
 */
export function cp932LiteralDisplaySpans(bytes) {
  /** @type {DisplayTextSpan[]} */
  const spans = [];
  for (let i = 0; i < bytes.length && bytes[i]; ) {
    if (bytes[i] < 0x80) {
      i++;
      continue;
    }
    const start = i;
    while (i < bytes.length && bytes[i] >= 0x80) {
      if (nativeDataPair(bytes, i, 'standard')) i += 2;
      else i++;
    }
    spans.push({ offset: start, length: i - start, encoding: 'cp932' });
  }
  return spans;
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

/** @type {WeakMap<ReadonlyMap<number, unknown>, { encoding: NarrowEncoding; characterMap: Uint16Array | null | undefined; keys: number[]; byUnicode: Map<number, number> }>} */
const narrowCharacterUnicodeCache = new WeakMap();

/**
 * Look up a character code in a map keyed by narrow 16-bit codes (e.g. CP932 `0x8740`
 * for `①`), bridging UTF-16 code units (`0x2460`) back to their registered narrow keys
 * when `isUnicode` is true (such as under external Unicode translation hooks).
 *
 * @template T
 * @param {ReadonlyMap<number, T>} map
 * @param {number} code
 * @param {boolean} isUnicode
 * @param {string | null | undefined} [encoding]
 * @param {Uint16Array | null | undefined} [characterMap]
 * @returns {T | undefined}
 */
export function lookupNarrowCharacterMap(map, code, isUnicode, encoding = 'cp932', characterMap) {
  if (!map || !map.size) return undefined;
  if (!isUnicode || code < 0x80) return map.get(code);
  const key = normalizeNarrowEncoding(encoding);
  let cached = narrowCharacterUnicodeCache.get(map);
  if (
    !cached ||
    cached.encoding !== key ||
    cached.characterMap !== characterMap ||
    cached.keys.length !== map.size ||
    cached.keys.some((narrowCode) => !map.has(narrowCode))
  ) {
    /** @type {number[]} */
    const keys = [];
    /** @type {Map<number, number>} */
    const byUnicode = new Map();
    for (const narrowCode of map.keys()) {
      keys.push(narrowCode);
      if (narrowCode < 0x80) continue;
      const decoded = decodeNarrowUnit(narrowCode, key, characterMap);
      if (decoded.length === 1) {
        const unit = decoded.charCodeAt(0);
        if (unit !== 0xfffd && !byUnicode.has(unit)) byUnicode.set(unit, narrowCode);
      }
    }
    cached = { encoding: key, characterMap, keys, byUnicode };
    narrowCharacterUnicodeCache.set(map, cached);
  }
  const narrowCode = cached.byUnicode.get(code);
  return narrowCode === undefined ? undefined : map.get(narrowCode);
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

const GBK_COMMON_PUNCT = new Set([0xa1a3, 0xa3ac, 0xa3a1, 0xa3bf, 0xa1b0, 0xa1b1, 0xa1b8, 0xa1b9]);

/**
 * Classify CatScene (`0x20` dialogue / `0x21` speaker) raw byte slices into
 * `'utf8'`, `'gbk'`, or `'cp932'`.
 * @param {readonly Uint8Array[]} chunks
 * @returns {SceneTextEncoding}
 */
export function detectSceneTextEncodingFromChunks(chunks) {
  if (!Array.isArray(chunks) || !chunks.length) return 'cp932';
  /** @type {Uint8Array[]} */
  const nonAscii = [];
  let totalBytes = 0;
  for (const chunk of chunks) {
    if (!(chunk instanceof Uint8Array) || !chunk.length) continue;
    let hasHigh = false;
    for (let i = 0; i < chunk.length; i++) {
      if (chunk[i] >= 0x80) {
        hasHigh = true;
        break;
      }
    }
    if (hasHigh) {
      nonAscii.push(chunk);
      totalBytes += chunk.length;
    }
  }
  if (!nonAscii.length) return 'cp932';

  utf8StrictDecoder ??= new TextDecoder('utf-8', { fatal: true });
  cp932StrictDecoder ??= new TextDecoder('shift_jis', { fatal: true });
  gbkStrictDecoder ??= new TextDecoder('gbk', { fatal: true });

  let allValidUtf8 = true,
    utf8Multibyte = 0,
    utf8Cjk3Byte = 0,
    sjisInvalidSlices = 0,
    gbkInvalidSlices = 0,
    gbkHanzi = 0,
    gbkPunct = 0,
    gbkTotalPairs = 0,
    sjisKana = 0,
    sjisHalfwidth = 0;

  const sample = new Uint8Array(totalBytes);
  let sampleOffset = 0;
  for (const slice of nonAscii) {
    sample.set(slice, sampleOffset);
    sampleOffset += slice.length;

    if (allValidUtf8) {
      try {
        utf8StrictDecoder.decode(slice);
        for (let i = 0; i < slice.length; ) {
          const b0 = slice[i];
          if (b0 < 0x80) {
            i++;
          } else if (b0 >= 0xc2 && b0 <= 0xdf) {
            utf8Multibyte++;
            i += 2;
          } else if (b0 >= 0xe0 && b0 <= 0xef) {
            utf8Multibyte++;
            if (b0 >= 0xe3 && b0 <= 0xe9) utf8Cjk3Byte++;
            i += 3;
          } else if (b0 >= 0xf0 && b0 <= 0xf4) {
            utf8Multibyte++;
            i += 4;
          } else {
            i++;
          }
        }
      } catch {
        allValidUtf8 = false;
      }
    }

    try {
      cp932StrictDecoder.decode(slice);
    } catch {
      sjisInvalidSlices++;
    }
    try {
      gbkStrictDecoder.decode(slice);
    } catch {
      gbkInvalidSlices++;
    }

    for (let i = 0; i < slice.length; ) {
      const a = slice[i];
      if (a < 0x80) {
        i++;
        continue;
      }
      const b = slice[i + 1];
      if (a >= 0x81 && a <= 0xfe && b >= 0x40 && b <= 0xfe && b !== 0x7f) {
        gbkTotalPairs++;
        const code = (a << 8) | b;
        if (a >= 0xb0 && a <= 0xf7 && b >= 0xa1 && b <= 0xfe) gbkHanzi++;
        else if (GBK_COMMON_PUNCT.has(code)) gbkPunct++;
        i += 2;
      } else {
        i++;
      }
    }
    for (let i = 0; i < slice.length; ) {
      const a = slice[i];
      if (a < 0x80) {
        i++;
        continue;
      }
      if (a >= 0xa1 && a <= 0xdf) {
        sjisHalfwidth++;
        i++;
        continue;
      }
      if (nativeDataPair(slice, i, 'standard')) {
        const code = (a << 8) | slice[i + 1];
        if ((code >= 0x829f && code <= 0x82f1) || (code >= 0x8340 && code <= 0x8396)) sjisKana++;
        i += 2;
      } else i++;
    }
  }

  if (
    allValidUtf8 &&
    utf8Multibyte >= 16 &&
    (utf8Cjk3Byte > 0 || (sjisInvalidSlices >= 1 && gbkInvalidSlices > 0))
  )
    return 'utf8';

  const gbkValidRatio = (nonAscii.length - gbkInvalidSlices) / nonAscii.length;
  if (gbkValidRatio >= 0.98) {
    if (detectNarrowEncodingFromBytes(sample) === 'gbk') return 'gbk';
    if (sjisInvalidSlices >= 2 && gbkHanzi >= 20 && gbkHanzi >= sjisKana * 4) return 'gbk';
    if (
      gbkTotalPairs > 0 &&
      sjisKana * 50 < gbkTotalPairs &&
      gbkHanzi >= 40 &&
      gbkPunct >= 8 &&
      sjisHalfwidth > gbkHanzi * 0.5
    )
      return 'gbk';
  }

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

/** @param {Uint8Array} bytes @returns {number} */
function countNonAsciiBytes(bytes) {
  let count = 0;
  for (let i = 0; i < bytes.length && bytes[i]; i++) if (bytes[i] >= 0x80) count++;
  return count;
}

/**
 * Count bytes belonging to non-ASCII characters, including ASCII-range trail bytes
 * of CP932 double-byte pairs (0x40..0x7E) so CP932 is not under-weighted vs UTF-8.
 * @param {Uint8Array} bytes
 * @param {SceneTextEncoding} encoding
 * @returns {number}
 */
function countEncodedNonAsciiBytes(bytes, encoding) {
  if (encoding === 'cp932') {
    let count = 0;
    for (let i = 0; i < bytes.length && bytes[i]; ) {
      if (bytes[i] < 0x80) {
        i++;
      } else if (nativeDataPair(bytes, i, 'standard')) {
        count += 2;
        i += 2;
      } else {
        count++;
        i++;
      }
    }
    return count;
  }
  return countNonAsciiBytes(bytes);
}

/** @param {Uint8Array} bytes @returns {string} */
function asciiHeadToken(bytes) {
  let at = 0;
  while (at < bytes.length && (bytes[at] === 0x20 || bytes[at] === 0x09)) at++;
  let end = at;
  while (end < bytes.length && bytes[end] > 0x20 && bytes[end] < 0x80 && bytes[end] !== 0x5b) end++;
  let text = '';
  for (let i = at; i < end; i++) text += String.fromCharCode(bytes[i]);
  return text;
}

/** @param {readonly Uint8Array[] | undefined} definitions @returns {Set<string>} */
function utf8DefinedObjectNames(definitions) {
  /** @type {Set<string>} */
  const names = new Set();
  if (!definitions) return names;
  for (const row of definitions) {
    if (!(row instanceof Uint8Array)) continue;
    let at = 0;
    while (at < row.length && (row[at] === 0x20 || row[at] === 0x09)) at++;
    const type = asciiHeadToken(row.subarray(at)).toUpperCase();
    if (type !== 'STRING8' && type !== 'NVSTRING8' && type !== 'LOGSTRING8') continue;
    at += type.length;
    while (at < row.length && (row[at] === 0x20 || row[at] === 0x09)) at++;
    const name = asciiHeadToken(row.subarray(at));
    if (name) names.add(name);
  }
  return names;
}

/** @param {Uint8Array} bytes @returns {boolean} */
function isFESDebugStringLine(bytes) {
  const head = asciiHeadToken(bytes).toLowerCase();
  return head === 'dbgstr' || head === 'dbgstru8';
}

/**
 * Classify a FES byte line or buffer containing non-ASCII text into its encoding
 * (`'cp932'`, `'gbk'`, `'big5'`, `'utf8'`), or `null` when pure ASCII.
 * @param {Uint8Array} bytes
 * @param {string | null | undefined} [fallbackNarrow]
 * @returns {SceneTextEncoding | null}
 */
export function detectFESTextEncoding(bytes, fallbackNarrow = 'cp932') {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return null;
  const view = nativeDataString(bytes);
  if (!countNonAsciiBytes(view)) return null;
  const fallback = normalizeNarrowEncoding(fallbackNarrow);

  let validUtf8 = false;
  let utf8Multibyte3Plus = 0;
  try {
    utf8StrictDecoder ??= new TextDecoder('utf-8', { fatal: true });
    utf8StrictDecoder.decode(view);
    validUtf8 = true;
    for (let i = 0; i < view.length; ) {
      const b = view[i];
      if (b < 0x80) i++;
      else if (b >= 0xc2 && b <= 0xdf) i += 2;
      else if (b >= 0xe0 && b <= 0xef) {
        utf8Multibyte3Plus++;
        i += 3;
      } else if (b >= 0xf0 && b <= 0xf4) {
        utf8Multibyte3Plus++;
        i += 4;
      } else i++;
    }
  } catch {
    validUtf8 = false;
  }

  let sjisPairs = 0,
    sjisKana = 0,
    sjisPunctOrFullwidth = 0,
    sjisL1Kanji = 0,
    sjisL2Kanji = 0,
    sjisHalfwidth = 0,
    sjisBad = 0;
  for (let i = 0; i < view.length; ) {
    const a = view[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    if (a >= 0xa1 && a <= 0xdf) {
      sjisHalfwidth++;
      i++;
      continue;
    }
    if (nativeDataPair(view, i, 'standard')) {
      const code = (a << 8) | view[i + 1];
      sjisPairs++;
      if ((code >= 0x829f && code <= 0x82f1) || (code >= 0x8340 && code <= 0x8396)) sjisKana++;
      else if (code >= 0x8140 && code <= 0x829a) sjisPunctOrFullwidth++;
      else if (code >= 0x889f && code <= 0x9872) sjisL1Kanji++;
      else if ((code >= 0x989f && code <= 0x9ffc) || (code >= 0xe040 && code <= 0xeaa4))
        sjisL2Kanji++;
      i += 2;
    } else {
      sjisBad++;
      i++;
    }
  }

  let gbkPairs = 0,
    gbkGb2312Hanzi = 0,
    gbkGb2312Punct = 0,
    gbkBad = 0;
  let big5Common = 0,
    big5Bad = 0;
  for (let i = 0; i < view.length; ) {
    const a = view[i];
    if (a < 0x80) {
      i++;
      continue;
    }
    const b = view[i + 1];
    if (a >= 0x81 && a <= 0xfe && b >= 0x40 && b <= 0xfe && b !== 0x7f) {
      gbkPairs++;
      if (a >= 0xb0 && a <= 0xf7 && b >= 0xa1 && b <= 0xfe) gbkGb2312Hanzi++;
      else if (a >= 0xa1 && a <= 0xa9 && b >= 0xa1 && b <= 0xfe) gbkGb2312Punct++;
      if (a >= 0xa1 && a <= 0xf9 && ((b >= 0x40 && b <= 0x7e) || (b >= 0xa1 && b <= 0xfe))) {
        if (a >= 0xa1 && a <= 0xc6) big5Common++;
      } else big5Bad++;
      i += 2;
    } else {
      gbkBad++;
      big5Bad++;
      i++;
    }
  }

  const gbkSignal = gbkGb2312Hanzi + gbkGb2312Punct;
  if (validUtf8) {
    if (utf8Multibyte3Plus > 0) {
      if (!(fallback === 'gbk' && gbkBad === 0 && gbkPairs > 0 && gbkSignal === gbkPairs))
        return 'utf8';
    } else if (sjisBad > 0) {
      if (!(fallback === 'gbk' && gbkBad === 0 && gbkSignal > 0)) return 'utf8';
    }
  }

  if (
    fallback === 'big5' &&
    big5Bad === 0 &&
    big5Common > 0 &&
    (sjisBad > 0 || sjisHalfwidth > 0) &&
    sjisKana === 0
  )
    return 'big5';

  const sjisStrong = sjisKana + sjisPunctOrFullwidth + sjisL1Kanji;
  if (gbkBad === 0 && gbkSignal > 0) {
    if ((sjisBad > 0 || sjisHalfwidth > 0) && gbkSignal > sjisKana * 2) return 'gbk';
    if (sjisStrong === 0 && gbkGb2312Hanzi > 0 && sjisL2Kanji === gbkGb2312Hanzi) return 'gbk';
  }

  if (
    sjisBad === 0 &&
    sjisPairs > 0 &&
    (sjisHalfwidth === 0 || (sjisKana > 0 && sjisPairs > sjisHalfwidth))
  ) {
    try {
      cp932StrictDecoder ??= new TextDecoder('shift_jis', { fatal: true });
      cp932StrictDecoder.decode(view);
      return 'cp932';
    } catch {
      // Unassigned CP932 lead/trail pair: fall through to fallback classification.
    }
  }

  if (validUtf8) return 'utf8';
  return fallback;
}

/**
 * Classify a parsed FES program's literal text encoding across its executable lines,
 * preferring non-`dbgstr` narrow lines so untranslated debug logs or UTF-8 `STRING8`
 * lines do not mask localized narrow UI text.
 * @param {{
 *   definitions?: readonly Uint8Array[];
 *   blocks?: Record<string, readonly Uint8Array[]>;
 *   tables?: readonly { rows?: readonly { source: Uint8Array }[] }[];
 *   macros?: readonly (readonly (Uint8Array | undefined)[])[];
 *   sources?: readonly { bytes: Uint8Array }[];
 * } | null | undefined} program
 * @param {string | null | undefined} [fallbackNarrow]
 * @returns {SceneTextEncoding | null}
 */
export function detectFESProgramEncoding(program, fallbackNarrow = 'cp932') {
  if (!program) return null;
  const fallback = normalizeNarrowEncoding(fallbackNarrow);
  const utf8Objects = utf8DefinedObjectNames(program.definitions);
  /** @type {Uint8Array[]} */
  const narrowNonDbg = [];
  /** @type {Uint8Array[]} */
  const nonDbg = [];
  /** @type {Uint8Array[]} */
  const all = [];
  if (program.blocks) {
    for (const lines of Object.values(program.blocks)) {
      for (const line of lines) {
        if (!(line instanceof Uint8Array) || !countNonAsciiBytes(line)) continue;
        all.push(line);
        if (!isFESDebugStringLine(line)) {
          nonDbg.push(line);
          if (!utf8Objects.size || !utf8Objects.has(asciiHeadToken(line))) narrowNonDbg.push(line);
        }
      }
    }
  }
  if (program.tables) {
    for (const table of program.tables) {
      for (const row of table.rows ?? []) {
        const line = row.source;
        if (!(line instanceof Uint8Array) || !countNonAsciiBytes(line)) continue;
        all.push(line);
        nonDbg.push(line);
        if (!utf8Objects.size || !utf8Objects.has(asciiHeadToken(line))) narrowNonDbg.push(line);
      }
    }
  }
  if (program.macros) {
    for (const pair of program.macros) {
      const value = pair[1];
      if (!(value instanceof Uint8Array) || !countNonAsciiBytes(value)) continue;
      all.push(value);
      nonDbg.push(value);
      narrowNonDbg.push(value);
    }
  }
  if (!all.length && program.sources) {
    for (const entry of program.sources) {
      if (!(entry?.bytes instanceof Uint8Array) || !countNonAsciiBytes(entry.bytes)) continue;
      all.push(entry.bytes);
    }
  }
  const sample = narrowNonDbg.length ? narrowNonDbg : nonDbg.length ? nonDbg : all;
  if (!sample.length) return null;

  /** @type {Record<SceneTextEncoding, number>} */
  const weights = { cp932: 0, gbk: 0, big5: 0, utf8: 0 };
  for (const line of sample) {
    const detected = detectFESTextEncoding(line, fallback);
    if (detected) weights[detected] += countEncodedNonAsciiBytes(line, detected);
  }
  const targetWeight = fallback === 'cp932' ? 0 : weights[fallback];
  if (weights.utf8 > 0 && weights.utf8 >= (weights.cp932 + targetWeight) * 4) return 'utf8';
  if (targetWeight > 0 && targetWeight >= weights.cp932) return fallback;
  if (weights.cp932 > 0) return 'cp932';
  if (weights.utf8 > 0) return 'utf8';
  if (weights.gbk > 0) return 'gbk';
  if (weights.big5 > 0) return 'big5';
  return fallback;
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
/**
 * Parse RFC-style comma-separated rows from raw byte data, preserving raw byte
 * cells and stopping at an embedded NUL terminator.
 * @param {Uint8Array} bytes
 * @returns {Uint8Array<ArrayBuffer>[][]}
 */
export function nativeDataCSV(bytes) {
  const view = nativeDataString(bytes);
  /** @type {Uint8Array<ArrayBuffer>[][]} */
  const rows = [];
  let at = 0;
  while (at < view.length) {
    /** @type {Uint8Array<ArrayBuffer>[]} */
    const fields = [];
    while (at < view.length && view[at] !== 13 && view[at] !== 10) {
      /** @type {number[]} */
      const field = [],
        quoted = view[at] === 34;
      if (quoted) at++;
      let end = false;
      while (at < view.length && !end) {
        const byte = view[at];
        if (!quoted && (byte === 44 || byte === 13 || byte === 10)) break;
        if (quoted && byte === 34) {
          if (view[at + 1] === 34) {
            field.push(34);
            at += 2;
          } else {
            at++;
            end = true;
          }
        } else if (quoted && (byte === 13 || byte === 10)) {
          at++;
          if (view[at] === (byte === 13 ? 10 : 13)) at++;
        } else {
          field.push(byte);
          at++;
        }
      }
      while (at < view.length && view[at] !== 44 && view[at] !== 13 && view[at] !== 10) at++;
      const hadComma = view[at] === 44;
      if (hadComma) at++;
      fields.push(Uint8Array.from(field));
      if (hadComma && (at >= view.length || view[at] === 13 || view[at] === 10))
        fields.push(new Uint8Array());
    }
    rows.push(fields);
    if (at < view.length) {
      const newline = view[at++];
      if (newline === 13 && view[at] === 10) at++;
    }
  }
  return rows;
}
