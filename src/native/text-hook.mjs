// SPDX-License-Identifier: MPL-2.0
// @ts-check
// In-memory `RTXTTHK1` external TextHook dictionary for zero-latency translation.

export const TEXT_HOOK_MAGIC = 'RTXTTHK1';
export const TEXT_HOOK_VERSION = 1;
export const TEXT_HOOK_FLAG_FONT_PRIORITY = 1;

const MAGIC_BYTES = Object.freeze([0x52, 0x54, 0x58, 0x54, 0x54, 0x48, 0x4b, 0x31]);
const MAX_TEXT_HOOK_BYTES = 64 * 1024 * 1024;
const MAX_SECTION_ENTRIES = 2_000_000;
const MAX_STRING_BYTES = 1024 * 1024;
const MAX_TRANSLATED_OUTPUTS = 16384;

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
const objectToString = Object.prototype.toString;

const CS2_TAG_STICKY = new RegExp(
  [
    '\\\\c(?:[drs](?:0x[0-9a-f]+|\\d+);?|[drs];|(?:0x[0-9a-f]+|\\d+);?|;|(?=$|\\\\|[^0-9a-zA-Z;]))',
    '\\\\f(?:(?:ll?|ss?|n);?|(?:[+\\-r](?:0x[0-9a-f]+|\\d+)|(?:0x[0-9a-f]+|\\d+));?|r;|;)',
    '\\\\p[lcr]',
    '\\\\w(?:r|f(?:0x[0-9a-f]+|\\d+);?|(?:0x[0-9a-f]+|\\d+);?)',
    '\\\\[xy](?:0x[0-9a-f]+|\\d+);?',
    '\\\\id(?:0x[0-9a-f]+|\\d+)(?::(?:0x[0-9a-f]+|\\d+))?;?',
    '\\\\[@nr]',
  ].join('|'),
  'iy',
);

const WHITESPACE_CHAR = /\s/;

/**
 * Cross-realm-safe normalization of an optional `RTXTTHK1` binary buffer.
 * Returns a fresh owned `Uint8Array` copy, or `null` when `raw` is `null`/`undefined`.
 *
 * @param {unknown} raw
 * @returns {Uint8Array | null}
 */
export function normalizeTextHookBytes(raw) {
  if (raw == null) return null;
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice();
  }
  if (Reflect.apply(objectToString, raw, []) === '[object ArrayBuffer]') {
    return new Uint8Array(/** @type {ArrayBuffer} */ (raw)).slice();
  }
  throw new TypeError('RTXTTHK1 textHook must be a Uint8Array or ArrayBuffer');
}

/**
 * Decode a length-delimited UTF-8 field from an `RTXTTHK1` section with
 * strict validation and an explicit `RTXTTHK1` error prefix.
 *
 * @param {Uint8Array} bytes
 * @param {number} start
 * @param {number} length
 * @param {string} label
 * @param {number} index
 * @param {'key' | 'value'} field
 * @returns {string}
 */
function decodeUtf8Field(bytes, start, length, label, index, field) {
  try {
    return utf8FatalDecoder.decode(bytes.subarray(start, start + length));
  } catch (cause) {
    throw new Error(`RTXTTHK1 ${label}[${index}] ${field} is invalid UTF-8`, { cause });
  }
}

/**
 * @param {Uint8Array} bytes
 * @param {DataView} view
 * @param {number} offset
 * @param {string} label
 * @returns {{ map: Map<string, string>; nextOffset: number }}
 */
function readSection(bytes, view, offset, label) {
  if (offset + 4 > bytes.byteLength) {
    throw new Error(`RTXTTHK1 truncated reading ${label} count`);
  }
  const count = view.getUint32(offset, true);
  if (count > MAX_SECTION_ENTRIES) {
    throw new Error(`RTXTTHK1 ${label} entry count ${count} exceeds limit`);
  }
  let pos = offset + 4;
  /** @type {Map<string, string>} */
  const map = new Map();
  for (let i = 0; i < count; i++) {
    if (pos + 4 > bytes.byteLength) {
      throw new Error(`RTXTTHK1 truncated reading ${label}[${i}] key length`);
    }
    const keyLen = view.getUint32(pos, true);
    pos += 4;
    if (keyLen > MAX_STRING_BYTES || pos + keyLen > bytes.byteLength) {
      throw new Error(`RTXTTHK1 ${label}[${i}] key length ${keyLen} is out of bounds`);
    }
    const key = decodeUtf8Field(bytes, pos, keyLen, label, i, 'key');
    pos += keyLen;
    if (pos + 4 > bytes.byteLength) {
      throw new Error(`RTXTTHK1 truncated reading ${label}[${i}] value length`);
    }
    const valLen = view.getUint32(pos, true);
    pos += 4;
    if (valLen > MAX_STRING_BYTES || pos + valLen > bytes.byteLength) {
      throw new Error(`RTXTTHK1 ${label}[${i}] value length ${valLen} is out of bounds`);
    }
    const value = decodeUtf8Field(bytes, pos, valLen, label, i, 'value');
    pos += valLen;
    map.set(key, value);
  }
  return { map, nextOffset: pos };
}

/**
 * Strictly decode and validate an `RTXTTHK1` binary dictionary.
 *
 * @param {Uint8Array} bytes
 * @returns {{
 *   version: number;
 *   fontPriority: boolean;
 *   speakers: Map<string, string>;
 *   byId: Map<string, string>;
 *   byText: Map<string, string>;
 * }}
 */
export function decodeTextHookBinary(bytes) {
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError('RTXTTHK1 decoder requires a Uint8Array');
  }
  if (bytes.byteLength < 28 || bytes.byteLength > MAX_TEXT_HOOK_BYTES) {
    throw new Error(`RTXTTHK1 payload size ${bytes.byteLength} is out of bounds`);
  }
  for (let i = 0; i < MAGIC_BYTES.length; i++) {
    if (bytes[i] !== MAGIC_BYTES[i]) {
      throw new Error('RTXTTHK1 has invalid magic');
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(8, true);
  if (version !== TEXT_HOOK_VERSION) {
    throw new Error(`RTXTTHK1 unsupported version ${version}`);
  }
  const flags = view.getUint32(12, true);
  const fontPriority = (flags & TEXT_HOOK_FLAG_FONT_PRIORITY) !== 0;

  let pos = 16;
  const speakers = readSection(bytes, view, pos, 'speakers');
  pos = speakers.nextOffset;
  const byId = readSection(bytes, view, pos, 'byId');
  pos = byId.nextOffset;
  const byText = readSection(bytes, view, pos, 'byText');
  pos = byText.nextOffset;
  if (pos !== bytes.byteLength) {
    throw new Error(`RTXTTHK1 has ${bytes.byteLength - pos} trailing bytes`);
  }

  return {
    version,
    fontPriority,
    speakers: speakers.map,
    byId: byId.map,
    byText: byText.map,
  };
}

/**
 * @param {string} text
 * @returns {[string, string, string]}
 */
function splitOuterWhitespace(text) {
  const trimmedStart = text.trimStart();
  const prefixLen = text.length - trimmedStart.length;
  const trimmed = trimmedStart.trimEnd();
  const suffixStart = prefixLen + trimmed.length;
  return [text.slice(0, prefixLen), trimmed, text.slice(suffixStart)];
}

/**
 * @param {string} text
 * @returns {string | null}
 */
function stripSpeakerBrackets(text) {
  if (text.length <= 2 || !text.startsWith('\u3010') || !text.endsWith('\u3011')) return null;
  const inner = text.slice(1, -1);
  if (inner.includes('\u3010') || inner.includes('\u3011')) return null;
  return inner;
}

/**
 * Peel outer whitespace and CatSystem2 control tags (`\c...;`, `\f...;`, `\p[lcr]`,
 * `\w...;`, `\x...;`, `\y...;`, `\id...;`, `\@`, `\n`, `\r`) while respecting escaped `\\`.
 *
 * @param {string} text
 * @returns {[string, string, string]}
 */
function splitOuterTagsAndWhitespace(text) {
  const length = text.length;
  let leadEnd = 0;
  while (leadEnd < length) {
    if (WHITESPACE_CHAR.test(text[leadEnd])) {
      leadEnd++;
      continue;
    }
    if (text[leadEnd] === '\\' && text[leadEnd + 1] !== '\\') {
      CS2_TAG_STICKY.lastIndex = leadEnd;
      const match = CS2_TAG_STICKY.exec(text);
      if (match) {
        leadEnd = CS2_TAG_STICKY.lastIndex;
        continue;
      }
    }
    break;
  }
  if (leadEnd >= length) return [text, '', ''];

  let contentEnd = leadEnd;
  let i = leadEnd;
  while (i < length) {
    if (WHITESPACE_CHAR.test(text[i])) {
      i++;
      continue;
    }
    if (text[i] === '\\') {
      if (text[i + 1] === '\\') {
        i += 2;
        contentEnd = i;
        continue;
      }
      CS2_TAG_STICKY.lastIndex = i;
      const match = CS2_TAG_STICKY.exec(text);
      if (match) {
        i = CS2_TAG_STICKY.lastIndex;
        continue;
      }
      i = Math.min(length, i + 2);
      contentEnd = i;
      continue;
    }
    i++;
    contentEnd = i;
  }

  return [text.slice(0, leadEnd), text.slice(leadEnd, contentEnd), text.slice(contentEnd)];
}

/**
 * Strip CatSystem2 inline ruby `[base/reading]` -> `base`, preserving escaped `\[` and `\\`.
 *
 * @param {string} text
 * @returns {string}
 */
function stripCatSystem2Ruby(text) {
  if (!text.includes('[')) return text;
  let out = '';
  for (let i = 0; i < text.length; ) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      out += ch + text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '[') {
      let j = i + 1;
      let base = '';
      let sawSlash = false;
      let closed = false;
      while (j < text.length) {
        const inner = text[j];
        if (inner === '\\' && j + 1 < text.length) {
          if (!sawSlash) base += inner + text[j + 1];
          j += 2;
          continue;
        }
        if (inner === '/' && !sawSlash) {
          sawSlash = true;
          j++;
          continue;
        }
        if (inner === ']') {
          closed = true;
          j++;
          break;
        }
        if (!sawSlash) base += inner;
        j++;
      }
      if (closed && sawSlash) {
        out += base;
        i = j;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Split a string on unescaped CatSystem2 segment delimiters (`\@`, `\r`, `\n`, `\uffff`,
 * and actual `\r\n` / `\r` / `\n`) while preserving exact delimiter sequences.
 *
 * @param {string} text
 * @returns {{ segments: string[]; delimiters: string[] } | null}
 */
function splitTextSegments(text) {
  /** @type {string[]} */
  const segments = [];
  /** @type {string[]} */
  const delimiters = [];
  let start = 0;
  let i = 0;
  const length = text.length;

  /** @param {number} at @returns {number} */
  const delimiterLength = (at) => {
    const ch = text[at];
    if (ch === '\\' && at + 1 < length) {
      const next = text[at + 1];
      if (next === '@' || next === 'r' || next === 'R' || next === 'n' || next === 'N') return 2;
    } else if (ch === '\r') {
      return text[at + 1] === '\n' ? 2 : 1;
    } else if (ch === '\n' || ch === '\uffff') {
      return 1;
    }
    return 0;
  };

  while (i < length) {
    if (text[i] === '\\' && text[i + 1] === '\\') {
      i += 2;
      continue;
    }
    const step = delimiterLength(i);
    if (step > 0) {
      segments.push(text.slice(start, i));
      const delimStart = i;
      i += step;
      while (i < length) {
        const more = delimiterLength(i);
        if (!more) break;
        i += more;
      }
      delimiters.push(text.slice(delimStart, i));
      start = i;
      continue;
    }
    i++;
  }
  if (!delimiters.length) return null;
  segments.push(text.slice(start));
  return { segments, delimiters };
}

/**
 * @param {string | null | undefined} raw
 * @param {string[]} out
 * @param {Set<string>} seen
 */
function addScriptVariants(raw, out, seen) {
  if (typeof raw !== 'string') return;
  const trimmed = raw.trim();
  if (!trimmed.length) return;
  const push = (/** @type {string} */ value) => {
    if (value.length && !seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  };
  const normalized = trimmed.replace(/\\/g, '/');
  const slashAt = normalized.lastIndexOf('/');
  const base = slashAt >= 0 ? normalized.slice(slashAt + 1) : normalized;
  const pushVariants = (/** @type {string} */ value, /** @type {string} */ leaf) => {
    push(value);
    const lower = value.toLowerCase();
    push(lower);
    if (lower.endsWith('.cst') && value.length > 4) {
      const stem = value.slice(0, -4);
      push(stem);
      push(stem.toLowerCase());
    } else if (!leaf.includes('.')) {
      push(`${value}.cst`);
      push(`${lower}.cst`);
    }
  };
  if (trimmed !== normalized) {
    push(trimmed);
    push(trimmed.toLowerCase());
  }
  pushVariants(normalized, base);
  if (base !== normalized) pushVariants(base, base);
}

/**
 * Build deduplicated, ordered script key candidates for collision-safe `byId` lookup.
 * Never produces bare integer keys and never synthesizes `.json` extensions.
 *
 * @param {string | null | undefined} script
 * @param {string | null | undefined} fileMarker
 * @returns {string[]}
 */
function scriptCandidates(script, fileMarker) {
  /** @type {string[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set();
  addScriptVariants(script, out, seen);
  addScriptVariants(fileMarker, out, seen);
  return out;
}

/**
 * @typedef {{
 *   id?: string | number | null;
 *   script?: string | null;
 *   fileMarker?: string | null;
 *   block?: number | null;
 *   line?: number | null;
 *   entry?: number | null;
 *   kind?: number | null;
 *   singleDialogueInBlock?: boolean;
 * }} TextHookResolveOptions
 */

export class NativeTextHook {
  /**
   * @param {{
   *   fontPriority?: boolean;
   *   speakers?: Map<string, string>;
   *   byId?: Map<string, string>;
   *   byText?: Map<string, string>;
   * }} parsed
   */
  constructor({
    fontPriority = false,
    speakers = new Map(),
    byId = new Map(),
    byText = new Map(),
  } = {}) {
    this.fontPriority = Boolean(fontPriority);
    this.speakers = speakers;
    this.byId = byId;
    this.byText = byText;
    this.hasTextRules = speakers.size > 0 || byId.size > 0 || byText.size > 0;
    this.active = this.hasTextRules || this.fontPriority;
    /** @type {Set<string>} */
    this.translatedOutputs = new Set();
  }

  /**
   * @param {unknown} raw
   * @returns {NativeTextHook}
   */
  static parse(raw) {
    const bytes = normalizeTextHookBytes(raw);
    if (!bytes) {
      throw new TypeError('RTXTTHK1 textHook must be a Uint8Array or ArrayBuffer');
    }
    return new NativeTextHook(decodeTextHookBinary(bytes));
  }

  /**
   * Record a translated output string to prevent double-translation on re-entry.
   *
   * @param {string} output
   */
  noteTranslated(output) {
    if (typeof output !== 'string' || !output.length) return;
    const add = (/** @type {string} */ value) => {
      if (!value.length) return;
      if (this.translatedOutputs.has(value)) return;
      this.translatedOutputs.add(value);
      if (this.translatedOutputs.size > MAX_TRANSLATED_OUTPUTS) {
        const oldest = this.translatedOutputs.values().next().value;
        if (oldest !== undefined) this.translatedOutputs.delete(oldest);
      }
    };
    add(output);
    const [, trimmed] = splitOuterWhitespace(output);
    if (trimmed && trimmed !== output) add(trimmed);
    const [, inner] = splitOuterTagsAndWhitespace(output);
    if (inner && inner !== output) add(inner);
    const bracketed = stripSpeakerBrackets(trimmed || output);
    if (bracketed) add(bracketed);
  }

  /**
   * @param {string} candidate
   * @param {boolean} preferSpeaker
   * @returns {string | null}
   */
  #lookupDirect(candidate, preferSpeaker) {
    const primary = preferSpeaker ? this.speakers : this.byText;
    const secondary = preferSpeaker ? this.byText : this.speakers;
    const first = primary.get(candidate);
    if (first !== undefined) return first;
    const second = secondary.get(candidate);
    if (second !== undefined) return second;
    const bracketed = stripSpeakerBrackets(candidate);
    if (bracketed !== null) {
      const mapped = this.speakers.get(bracketed);
      if (mapped !== undefined) return `\u3010${mapped}\u3011`;
    }
    return null;
  }

  /**
   * @param {string} candidate
   * @param {boolean} preferSpeaker
   * @returns {string | null}
   */
  #lookupNormalized(candidate, preferSpeaker) {
    const direct = this.#lookupDirect(candidate, preferSpeaker);
    if (direct !== null) return direct;
    if (candidate.includes('\r\n')) {
      const normalized = candidate.replace(/\r\n/g, '\n');
      if (this.translatedOutputs.has(normalized)) return null;
      return this.#lookupDirect(normalized, preferSpeaker);
    }
    return null;
  }

  /**
   * Resolve a single unsplit text unit through exact, `\r\n`-normalized,
   * whitespace-trimmed, outer-tag-stripped, and ruby-stripped fallbacks.
   *
   * @param {string} input
   * @param {boolean} preferSpeaker
   * @returns {string | null}
   */
  #resolveSingle(input, preferSpeaker) {
    if (!input.length || this.translatedOutputs.has(input)) return null;

    const exact = this.#lookupNormalized(input, preferSpeaker);
    if (exact !== null) return exact;

    const [wsPre, trimmed, wsPost] = splitOuterWhitespace(input);
    if (!trimmed.length) return null;
    if (trimmed !== input) {
      if (this.translatedOutputs.has(trimmed)) return null;
      const mapped = this.#lookupNormalized(trimmed, preferSpeaker);
      if (mapped !== null) return wsPre + mapped + wsPost;
    }

    const [tagPre, inner, tagPost] = splitOuterTagsAndWhitespace(input);
    if (!inner.length) return null;
    if (tagPre || tagPost) {
      if (this.translatedOutputs.has(inner)) return null;
      const mapped = this.#lookupNormalized(inner, preferSpeaker);
      if (mapped !== null) return tagPre + mapped + tagPost;
    }

    const core = tagPre || tagPost ? inner : trimmed;
    const outerPre = tagPre || tagPost ? tagPre : wsPre;
    const outerPost = tagPre || tagPost ? tagPost : wsPost;
    const stripped = stripCatSystem2Ruby(core);
    if (stripped !== core) {
      if (this.translatedOutputs.has(stripped)) return null;
      const mapped = this.#lookupNormalized(stripped, preferSpeaker);
      if (mapped !== null) return outerPre + mapped + outerPost;
    }

    return null;
  }

  /**
   * Look up a `byId` entry without cross-format key collisions.
   *
   * - Direct `id` or bare `line` (when `script`, `fileMarker`, `block`, `entry` are all absent)
   *   preserves the direct caller API.
   * - When `script` or `fileMarker` is provided, only script-qualified `<cand>\0<coord>` keys
   *   are consulted (never bare integer keys and never `.json` extensions).
   * - Speaker lookups (`preferSpeaker` or `kind === 0x21`) only match explicit `id`,
   *   `<cand>\0<block>:<line>`, or (when `block == null`) `<cand>\0<line>`, never bare
   *   integer `<cand>\0<entry>` / `<cand>\0<block>`, so a speaker record at `entry === 0`
   *   or `entry < blockCount` can never collide with a block-indexed dialogue entry.
   *
   * @param {TextHookResolveOptions | null | undefined} options
   * @param {boolean} preferSpeaker
   * @returns {string | null}
   */
  #lookupById(options, preferSpeaker) {
    if (!options || this.byId.size === 0) return null;
    if (options.id != null) {
      const hit = this.byId.get(String(options.id));
      return hit !== undefined ? hit : null;
    }
    const hasScript =
      (typeof options.script === 'string' && options.script.trim().length > 0) ||
      (typeof options.fileMarker === 'string' && options.fileMarker.trim().length > 0);
    if (!hasScript) {
      if (
        options.script == null &&
        options.fileMarker == null &&
        options.block == null &&
        options.entry == null &&
        options.line != null
      ) {
        const hit = this.byId.get(String(options.line));
        return hit !== undefined ? hit : null;
      }
      return null;
    }
    const candidates = scriptCandidates(options.script, options.fileMarker);
    if (!candidates.length) return null;

    /** @type {string[]} */
    const coords = [];
    if (options.block != null && options.line != null) {
      coords.push(`${options.block}:${options.line}`);
    }
    if (!preferSpeaker && options.entry != null) {
      coords.push(String(options.entry));
    }
    if (options.line != null && options.block == null) {
      coords.push(String(options.line));
    }
    if (
      !preferSpeaker &&
      options.block != null &&
      (options.singleDialogueInBlock || options.line == null)
    ) {
      coords.push(String(options.block));
    }
    if (!coords.length) return null;

    for (const coord of coords) {
      for (const cand of candidates) {
        const hit = this.byId.get(`${cand}\0${coord}`);
        if (hit !== undefined) return hit;
      }
    }
    return null;
  }

  /**
   * @param {string} text
   * @param {boolean} preferSpeaker
   * @param {TextHookResolveOptions | null} [options]
   * @returns {string | null}
   */
  #resolve(text, preferSpeaker, options = null) {
    if (!this.hasTextRules || typeof text !== 'string' || !text.length) return null;
    if (this.translatedOutputs.has(text)) return null;

    const effectiveSpeaker = preferSpeaker || options?.kind === 0x21;
    if (this.byId.size > 0 && options) {
      const byIdHit = this.#lookupById(options, effectiveSpeaker);
      if (byIdHit !== null) {
        this.noteTranslated(byIdHit);
        return byIdHit;
      }
    }

    const single = this.#resolveSingle(text, effectiveSpeaker);
    if (single !== null) {
      this.noteTranslated(single);
      return single;
    }

    const [tagPre, inner, tagPost] = splitOuterTagsAndWhitespace(text);
    if (!inner.length || this.translatedOutputs.has(inner)) return null;
    const split = splitTextSegments(inner);
    if (!split) return null;

    let anyMatched = false;
    /** @type {string[]} */
    const matchedSegments = [];
    let rebuilt = '';
    for (let i = 0; i < split.segments.length; i++) {
      const seg = split.segments[i];
      if (seg.length) {
        const translated = this.#resolveSingle(seg, effectiveSpeaker);
        if (translated !== null) {
          anyMatched = true;
          matchedSegments.push(translated);
          rebuilt += translated;
        } else {
          rebuilt += seg;
        }
      }
      if (i < split.delimiters.length) rebuilt += split.delimiters[i];
    }
    if (!anyMatched) return null;

    const full = tagPre + rebuilt + tagPost;
    this.noteTranslated(full);
    for (const seg of matchedSegments) this.noteTranslated(seg);
    return full;
  }

  /**
   * Resolve text strictly through `byId` using script/coordinate provenance.
   *
   * @param {string} text
   * @param {TextHookResolveOptions | null} [options]
   * @param {boolean} [preferSpeaker]
   * @returns {string | null}
   */
  resolveById(text, options = null, preferSpeaker = false) {
    if (!this.hasTextRules || this.byId.size === 0 || typeof text !== 'string' || !text.length) {
      return null;
    }
    if (this.translatedOutputs.has(text)) return null;
    const hit = this.#lookupById(options, preferSpeaker || options?.kind === 0x21);
    if (hit !== null) {
      this.noteTranslated(hit);
      return hit;
    }
    return null;
  }

  /**
   * Resolve dialogue or UI text through `RTXTTHK1`.
   *
   * @param {string} text
   * @param {TextHookResolveOptions | null} [options]
   * @returns {string | null}
   */
  resolveText(text, options = null) {
    return this.#resolve(text, false, options);
  }

  /**
   * Resolve speaker name through `RTXTTHK1` (preferring `byId`, then `speakers` table).
   *
   * @param {string} name
   * @param {TextHookResolveOptions | null} [options]
   * @returns {string | null}
   */
  resolveSpeaker(name, options = null) {
    return this.#resolve(name, true, options);
  }
}
