// SPDX-License-Identifier: MPL-2.0
// Script-visible log tables, byte columns and CSS wire state belong to JS.
import { nativeABI } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { Binary } from '../binary.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import {
  nativeDataFormat,
  nativeDataPair,
  nativeDataArgument,
  narrowPairPolicy,
  decodeNarrowBytes,
  encodeNarrowBytes,
} from './data-text.mjs';
import { parseNativeIntegerPrefix } from './standard.mjs';
import { readTranslation } from '../formats/scene.mjs';
import { NativeSceneData } from './scene-data.mjs';
import { nativeCategoryFilename, readNativeResource } from './resource-file.mjs';
import { evaluateNativeExpression } from './expression.mjs';
import { lookupMachineTextSource } from './text-provenance.mjs';
export const NATIVE_DISPLAY_LOG_IDS = Object.freeze([
  0x2b8, 0x2b9, 0x2ba, 0x2bb, 0x2bc, 0x311, 0x352, 0x353, 0x36c, 0x3d1, 0x40a, 0x439, 0x43a,
]);
const concat = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
const empty = () => new Uint8Array();
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const cstring = (bytes) => bytes.subarray(0, bytes.includes(0) ? bytes.indexOf(0) : bytes.length);
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8');
const utf8StrictDecoder = new TextDecoder('utf-8', { fatal: true });
const UTF8_FULL_WIDTH_SPACE = utf8Encoder.encode('\u3000');
const unit = (bytes, at, pairs) => {
  const b = bytes[at] ?? 0;
  if (!b) return { code: 0, size: 0 };
  if (nativeDataPair(bytes, at, pairs)) return { code: (b << 8) | bytes[at + 1], size: 2 };
  if (b === 92 && [91, 92, 110].includes(bytes[at + 1]))
    return { code: 0x5c00 | bytes[at + 1], size: 2 };
  return { code: ((b << 24) >> 24) & 65535, size: 1 };
};
export function cleanDisplayLog(input, escape, pairs = 'standard', utf8 = false) {
  const bytes = cstring(input),
    out = [];
  const number = (at) => {
    const source = String.fromCharCode(...bytes.subarray(at, at + 260)),
      n = parseNativeIntegerPrefix(source);
    return n ? n.count + Number(bytes[at + n.count] === 59) : 0;
  };
  for (let at = 0; at < bytes.length; ) {
    if (bytes[at] !== 92) {
      const n = !utf8 && nativeDataPair(bytes, at, pairs) ? 2 : 1;
      out.push(...bytes.subarray(at, at + n));
      at += n;
      continue;
    }
    const q = String.fromCharCode(bytes[at + 1] ?? 0).toLowerCase(),
      r = String.fromCharCode(bytes[at + 2] ?? 0).toLowerCase();
    let skip = 0;
    if (escape) {
      if (q === '@') skip = 2;
      else if (q === 'r') skip = bytes[at + 2] === 92 && [110, 78].includes(bytes[at + 3]) ? 4 : 2;
    } else if (q === '@' || q === 'n') skip = 2;
    else if (q === 'c') skip = ['r', 's'].includes(r) ? 3 + number(at + 3) : 2 + number(at + 2);
    else if (q === 'f') {
      if (['+', '-', 'r'].includes(r)) skip = 3 + number(at + 3);
      else if (r === 'l' || r === 's') {
        skip = String.fromCharCode(bytes[at + 3] ?? 0).toLowerCase() === r ? 4 : 3;
        skip += Number(bytes[at + skip] === 59);
      } else if (r === 'n') skip = bytes[at + 4] === 59 ? 4 : 3;
      else skip = 2 + number(at + 2);
    } else if (q === 'p') skip = 2 + Number(['l', 'c', 'r'].includes(r));
    else if (['w', 'x', 'y'].includes(q)) skip = 2 + number(at + 2);
    else if (q === '[' || q === '\\') {
      out.push(...bytes.subarray(at, at + 2));
      at += 2;
      continue;
    } else skip = 1;
    if (skip) at += skip;
    else out.push(bytes[at++]);
  }
  return Uint8Array.from(out);
}
function rubySpan(bytes, at, pairs) {
  if (bytes[at] !== 91) return null;
  let i = at + 1,
    base = [],
    reading = false;
  while (i < bytes.length) {
    const u = unit(bytes, i, pairs);
    if (!u.size) break;
    if (u.code === 93) return { size: i - at + 1, width: base.length };
    if (u.code === 47 && !reading) reading = true;
    else if (!reading) base.push(...bytes.subarray(i, i + u.size));
    i += u.size;
  }
  return { size: i - at, width: base.length };
}
const firstIndent = new Set([0x8169, 0x816d, 0x816f, 0x8175, 0x8177]);
const unicodeFirstIndent = new Set([
  0x2018, 0x201c, 0x3008, 0x300a, 0x300c, 0x300e, 0x3010, 0xff08, 0xff3b, 0xff5b,
]);
function displayCodePointColumns(cp) {
  return cp < 0x80 || (cp >= 0xff61 && cp <= 0xff9f) ? 1 : 2;
}
function displayStringColumns(text) {
  let columns = 0;
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    columns += displayCodePointColumns(cp);
    i += cp > 0xffff ? 2 : 1;
  }
  return columns;
}
function rubySpanUnicode(text, at) {
  if (text[at] !== '[') return null;
  let i = at + 1,
    width = 0,
    reading = false;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length && (text[i + 1] === '[' || text[i + 1] === '\\')) {
      if (!reading) width += 1;
      i += 2;
      continue;
    }
    const cp = text.codePointAt(i),
      step = cp > 0xffff ? 2 : 1;
    if (cp === 93) return { size: i - at + 1, width };
    if (cp === 47 && !reading) reading = true;
    else if (!reading) width += displayCodePointColumns(cp);
    i += step;
  }
  return { size: i - at, width };
}
function wrapDisplayLogUnicode(bytes, model, speaker, tag, crNext, translated) {
  const cfg = model.config,
    text = utf8Decoder.decode(bytes),
    speakerText = speaker?.length ? utf8Decoder.decode(speaker) : '',
    rows = [],
    col = Math.max(1, cfg.col | 0);
  let at = 0,
    prefix = cfg.dispName && !cfg.nameline ? speakerText : '',
    indent = (cfg.nameindent | 0) - displayStringColumns(prefix);
  const firstCp = text.length ? text.codePointAt(0) : 0,
    pad = unicodeFirstIndent.has(firstCp) ? displayCodePointColumns(firstCp) : 0;
  while (at < text.length) {
    const start = at;
    let padding = '';
    for (let i = 0; i < Math.max(0, indent); i += 2) padding += i + 1 < indent ? '\u3000' : ' ';
    prefix += padding;
    const prefixCols = displayStringColumns(prefix);
    let width = 0,
      cut = 0;
    if (prefixCols < col) {
      while (at < text.length) {
        const ruby = rubySpanUnicode(text, at);
        if (ruby) {
          if (width + ruby.width + prefixCols > col + (cfg.prof | 0) && width > 0) break;
          width += ruby.width;
          at += ruby.size;
          if (width + prefixCols >= col) break;
          continue;
        }
        if (text[at] === '\\' && at + 1 < text.length) {
          const next = text[at + 1];
          if (crNext && (next === 'n' || next === 'N')) {
            at += 2;
            cut = 2;
            break;
          }
          if (next === '[' || next === '\\') {
            if (width + 1 + prefixCols > col && width > 0) break;
            at += 2;
            width += 1;
            if (width + prefixCols >= col) break;
            continue;
          }
        }
        if (text[at] === '\n') {
          at += 1;
          cut = 1;
          break;
        }
        const cp = text.codePointAt(at),
          step = cp > 0xffff ? 2 : 1,
          cols = displayCodePointColumns(cp);
        if (cols + width + prefixCols > col && width > 0) break;
        at += step;
        width += cols;
        if (width + prefixCols >= col) break;
      }
    }
    if (at === start) {
      if (text[at] === '\n') {
        at += 1;
        cut = 1;
      } else {
        const cp = text.codePointAt(at);
        at += cp > 0xffff ? 2 : 1;
      }
    }
    const lineText = prefix + text.slice(start, at - cut);
    rows.push({
      tag,
      first: utf8Encoder.encode(lineText),
      second: empty(),
      utf8: true,
      ...(translated ? { translated: true } : {}),
    });
    prefix = '';
    indent = pad + (cfg.nameindent | 0);
  }
  return rows;
}
export function wrapDisplayLog(
  bytes,
  model,
  speaker,
  tag,
  crNext,
  pairs = 'standard',
  fullWidthSpace = Uint8Array.of(0x81, 0x40),
  options = null,
) {
  if (options?.utf8)
    return wrapDisplayLogUnicode(bytes, model, speaker, tag, crNext, Boolean(options.translated));
  const cfg = model.config,
    rows = [];
  let stalled = null;
  let at = 0,
    prefix = model.config.dispName && !cfg.nameline ? speaker : empty(),
    indent = (cfg.nameindent | 0) - prefix.length;
  const first = unit(bytes, 0, pairs),
    pad = firstIndent.has(first.code) ? first.size : 0;
  while (at < bytes.length) {
    const start = at,
      padding = [];
    for (let i = 0; i < Math.max(0, indent); i += 2)
      padding.push(...(i + 1 < indent ? fullWidthSpace : [32]));
    prefix = concat(prefix, Uint8Array.from(padding));
    let width = 0,
      hard = false;
    if (prefix.length < cfg.col)
      while (at < bytes.length) {
        const ruby = rubySpan(bytes, at, pairs);
        if (ruby) {
          width += ruby.width;
          if (width + prefix.length > cfg.col + cfg.prof) break;
          at += ruby.size;
          if (width + prefix.length >= cfg.col) break;
          continue;
        }
        const u = unit(bytes, at, pairs);
        if (!u.size) break;
        if (crNext && u.code === 0x5c6e) {
          at += u.size;
          hard = true;
          break;
        }
        if (u.size + width + prefix.length >= cfg.col) break;
        at += u.size;
        width += u.size;
        if (width + prefix.length >= cfg.col) break;
      }
    if (at === start) {
      const key = at + ':' + Array.from(prefix).join(',');
      if (stalled === key)
        throw new RangeError('Display log column cannot advance the original byte-width loop');
      stalled = key;
    } else stalled = null;
    // The original kinsoku helpers modify unused candidate scratch, neither
    // this segment's start nor its actual end (verified against instructions).
    rows.push({
      tag,
      first: concat(prefix, bytes.subarray(start, at - (hard ? 2 : 0))),
      second: empty(),
    });
    prefix = empty();
    indent = pad + (cfg.nameindent | 0);
  }
  return rows;
}
export function encodeDisplayLog(model, blockWords = 7) {
  const sections = [[], [], [], []],
    word = (list, n) => list.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24),
    str = (list, b) => list.push(...b, 0);
  word(sections[0], model.scenes.length);
  model.scenes.forEach((b) => str(sections[0], b));
  word(sections[1], model.blocks.length);
  model.blocks.forEach((b) => {
    for (let j = 0; j < blockWords; j++) word(sections[1], b[j] ?? 0xffffffff);
  });
  word(sections[2], model.rows.length);
  model.rows.forEach((r) => {
    word(sections[2], r.tag);
    str(sections[2], r.first);
  });
  word(sections[3], model.speakers.length);
  model.speakers.forEach((b) => str(sections[3], b));
  const out = new Uint8Array(24 + sections.reduce((n, s) => n + s.length, 0)),
    v = new DataView(out.buffer);
  let at = 24;
  sections.forEach((s, i) => {
    v.setUint32(i * 4, at, true);
    out.set(s, at);
    at += s.length;
  });
  v.setUint32(16, model.blockBase, true);
  v.setUint32(20, model.rowBase, true);
  return out;
}
export function decodeDisplayLog(bytes, blockWords = 7) {
  const b = new Binary(bytes, 'Native display log');
  b.range(0, 24);
  const model = {
    blockBase: b.u32(16),
    rowBase: b.u32(20),
    scenes: [],
    blocks: [],
    rows: [],
    speakers: [],
  };
  for (let side = 0; side < 4; side++) {
    const offset = b.u32(side * 4),
      count = b.u32(offset);
    let at = offset + 4;
    if (side === 1) {
      const stride = blockWords * 4,
        storedWords = Math.max(7, blockWords);
      b.range(at, count * stride);
      for (let i = 0; i < count; i++, at += stride)
        model.blocks.push(
          Array.from({ length: storedWords }, (_, j) =>
            j < blockWords ? b.u32(at + j * 4) : 0xffffffff,
          ),
        );
      continue;
    }
    for (let i = 0; i < count; i++) {
      let tag;
      if (side === 2) {
        tag = b.u32(at);
        at += 4;
      }
      const end = bytes.indexOf(0, at);
      if (end < 0) throw new Error('Native display log contains an unterminated string');
      const s = bytes.slice(at, end);
      at = end + 1;
      if (side === 2) model.rows.push({ tag, first: s, second: empty() });
      else (side === 0 ? model.scenes : model.speakers).push(s);
    }
  }
  return model;
}
function normalizeSceneLookupName(name) {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim().replace(/\\/g, '/').toLowerCase();
  if (!trimmed.length) return null;
  const stem = trimmed.endsWith('.cst') ? trimmed.slice(0, -4) : trimmed;
  const slash = stem.lastIndexOf('/');
  const base = slash >= 0 ? stem.slice(slash + 1) : stem;
  return { stem, base };
}
function stripAtSpeakerPrefix(text) {
  const sep = text.indexOf('\uff20');
  return sep < 0 ? text : text.slice(sep + 1);
}
export class NativeDisplayLogs {
  constructor(world) {
    this.world = world;
    this.textHook = world.textHook ?? null;
    this.blockRecordWords = nativeABI(world.profile).displayLog?.blockRecordWords ?? 7;
  }
  findLoadedSceneReader(sceneName) {
    const target = normalizeSceneLookupName(sceneName);
    if (!target) return null;
    let baseMatch = null;
    for (const record of this.world.runtime.handles.records.values()) {
      if (record.type !== 'scene-data') continue;
      const reader = record.value?.reader;
      if (!reader?.body) continue;
      for (const candidateName of [reader.sourceName, reader.filename]) {
        const cand = normalizeSceneLookupName(candidateName);
        if (!cand) continue;
        if (cand.stem === target.stem) return reader;
        if (!baseMatch && cand.base === target.base) baseMatch = reader;
      }
    }
    return baseMatch;
  }
  resolveBlockRecordSources(sceneName, cstBlock, rawName, rawText, inputUtf8) {
    const reader = this.findLoadedSceneReader(sceneName);
    if (!reader || cstBlock < 0 || cstBlock >= reader.blockCount) return null;
    const count = reader.type(cstBlock, -1);
    if (count <= 0) return null;
    const textEncoding = this.world.sceneTextEncoding ?? this.world.narrowEncoding;
    const textCharacterMap = this.world.textCharacterMap;
    const readDecoded = (line) => {
      const bytes = reader.text(cstBlock, line, {
        toUTF8: inputUtf8,
        textEncoding,
        textCharacterMap,
      });
      return bytes ? this.decodeLogBytes(bytes, inputUtf8) : '';
    };
    const speakerLines = [];
    const dialogueLines = [];
    for (let line = 0; line < count; line++) {
      const kind = reader.type(cstBlock, line);
      if (kind === 0x21) speakerLines.push(line);
      else if (kind === 0x20) dialogueLines.push(line);
    }
    let speakerSource = null;
    if (rawName.length && speakerLines.length) {
      const want = this.decodeLogBytes(rawName, inputUtf8);
      const wantStripped = stripAtSpeakerPrefix(want);
      const matches = [];
      for (const line of speakerLines) {
        const decoded = readDecoded(line);
        if (decoded === want || stripAtSpeakerPrefix(decoded) === wantStripped) {
          matches.push(line);
        }
      }
      if (matches.length === 1) {
        speakerSource = reader.recordSource(cstBlock, matches[0]);
      }
    }
    let textSource = null;
    let textParts = null;
    if (rawText.length && dialogueLines.length) {
      const want = this.decodeLogBytes(rawText, inputUtf8);
      if (dialogueLines.length === 1) {
        if (readDecoded(dialogueLines[0]) === want) {
          textSource = reader.recordSource(cstBlock, dialogueLines[0]);
        }
      } else {
        const parts = dialogueLines.map((line) => ({
          text: readDecoded(line),
          source: reader.recordSource(cstBlock, line),
        }));
        const exactMatches = parts.filter((part) => part.text === want);
        if (exactMatches.length === 1) {
          textSource = exactMatches[0].source;
        } else if (parts.map((part) => part.text).join('') === want) {
          textParts = parts;
        }
      }
    }
    return speakerSource || textSource || textParts
      ? { speakerSource, textSource, textParts }
      : null;
  }
  hydrateRestoredTextHook() {
    if (!this.textHook?.hasTextRules) return;
    for (const record of this.world.runtime.handles.records.values()) {
      if (record.type !== 'display-log') continue;
      const model = record.value;
      for (const row of model?.rows ?? []) {
        if (row.translated && row.first?.length)
          this.textHook.noteTranslated(utf8Decoder.decode(row.first));
        if (row.secondTranslated && row.second?.length)
          this.textHook.noteTranslated(utf8Decoder.decode(row.second));
      }
    }
  }
  decodeLogBytes(bytes, utf8Hint = false) {
    const raw = cstring(bytes);
    if (!raw.length) return '';
    if (utf8Hint || this.world.sceneTextEncoding === 'utf8') {
      try {
        return utf8StrictDecoder.decode(raw);
      } catch {
        // Fall back to narrow encoding when the incoming bytes are not valid UTF-8.
      }
    }
    return decodeNarrowBytes(raw, this.world.narrowEncoding, this.world.textCharacterMap);
  }
  resolveLogSpeaker(decoded, options = null) {
    if (!this.textHook?.hasTextRules || !decoded.length) return null;
    const direct = this.textHook.resolveSpeaker(decoded, options);
    if (direct !== null) return direct;
    const sep = decoded.indexOf('\uff20');
    if (sep < 0) return null;
    const before = decoded.slice(0, sep),
      after = decoded.slice(sep + 1);
    if (after.length) {
      const mapped = this.textHook.resolveSpeaker(after, options);
      if (mapped !== null) {
        const result = `${before}\uff20${mapped}`;
        this.textHook.noteTranslated(result);
        return result;
      }
    }
    if (before.length) {
      const mapped = this.textHook.resolveSpeaker(before, options);
      if (mapped !== null) {
        const result = `${mapped}\uff20${after}`;
        this.textHook.noteTranslated(result);
        return result;
      }
    }
    return null;
  }
  get(handle) {
    return this.world.runtime.handles.get(handle, 'display-log');
  }
  create(owner) {
    const config = structuredClone(this.world.configuration.fields.log);
    return this.world.runtime.handles.add('display-log', {
      owner,
      config,
      prefix: encodeCP932(config.nameFirst),
      suffix: encodeCP932(config.nameLast),
      limit: 100,
      blockBase: 0,
      rowBase: 0,
      scenes: [],
      blocks: [],
      rows: [],
      speakers: [],
      revision: 0,
    });
  }
  clear(model) {
    model.scenes = [];
    model.blocks = [];
    model.rows = [];
    model.speakers = [];
    model.revision++;
  }
  prune(model) {
    if (model.limit >>> 0 === 0xffffffff) return;
    while (model.blocks.length > model.limit >>> 0) {
      const b = model.blocks.shift();
      for (let i = b[3] >>> 0; i <= b[4] >>> 0; i++)
        if (i >= model.rowBase) {
          const count = i - model.rowBase + 1;
          model.rows.splice(0, count);
          model.rowBase = (model.rowBase + count) >>> 0;
        }
      while (model.rows.length && model.rows[0].tag === 0xffffffff) {
        model.rows.shift();
        model.rowBase = (model.rowBase + 1) >>> 0;
      }
      model.blockBase = (model.blockBase + 1) >>> 0;
    }
    model.revision++;
  }
  append(
    model,
    scene,
    cstBlock,
    name,
    text,
    voice,
    paragraph,
    path = -1,
    extra = -1,
    fullWidthSpace,
    options = null,
  ) {
    scene = cstring(scene);
    let sceneIndex = -1;
    for (let i = model.scenes.length - 1; i >= 0; i--)
      if (same(model.scenes[i], scene)) {
        sceneIndex = i;
        break;
      }
    if (sceneIndex < 0) {
      sceneIndex = model.scenes.length;
      model.scenes.push(scene.slice());
    }
    const last = model.blocks.at(-1);
    if (last && last[1] === sceneIndex && last[2] === cstBlock >>> 0) return false;
    if (!model.config.space) paragraph = false;
    if (paragraph && model.rows.length)
      model.rows.push({ tag: 0xffffffff, first: empty(), second: empty() });
    const tag = (model.blockBase + model.blocks.length) >>> 0,
      b = [0, sceneIndex, cstBlock >>> 0, 0, 0, 0xffffffff, path >>> 0, extra >>> 0];
    const pairs = narrowPairPolicy(this.world.narrowEncoding);
    const inputUtf8 = Boolean(options?.utf8 || this.world.sceneTextEncoding === 'utf8');
    let nameTranslated = false,
      textTranslated = false,
      decodedName = null,
      decodedText = null;
    const rawName = cstring(name),
      rawText = cstring(text);
    if (this.textHook?.hasTextRules) {
      const sceneName = this.decodeLogBytes(scene, inputUtf8);
      const hydrated =
        this.textHook.byId.size > 0 &&
        sceneName &&
        ((rawName.length && !options?.speakerSource && !options?.speakerTranslated) ||
          (rawText.length && !options?.textSource && !options?.textTranslated))
          ? this.resolveBlockRecordSources(sceneName, cstBlock >>> 0, rawName, rawText, inputUtf8)
          : null;
      const speakerSource =
        options?.speakerSource ??
        hydrated?.speakerSource ??
        (sceneName ? { script: sceneName, block: cstBlock >>> 0, kind: 0x21 } : null);
      const textSource =
        options?.textSource ??
        hydrated?.textSource ??
        (sceneName ? { script: sceneName, block: cstBlock >>> 0, kind: 0x20 } : null);
      if (rawName.length) {
        decodedName = this.decodeLogBytes(rawName, inputUtf8);
        if (options?.speakerTranslated) {
          nameTranslated = true;
        } else {
          const resolved = this.resolveLogSpeaker(decodedName, speakerSource);
          if (resolved !== null) {
            decodedName = resolved;
            nameTranslated = true;
          }
        }
      }
      if (rawText.length) {
        decodedText = this.decodeLogBytes(rawText, inputUtf8);
        if (options?.textTranslated) {
          textTranslated = true;
        } else if (!options?.textSource && hydrated?.textParts?.length > 1) {
          const resolvedParts = [];
          let anyByIdHit = false;
          for (const part of hydrated.textParts) {
            const byIdHit = part.text.length
              ? this.textHook.resolveById(part.text, part.source, false)
              : null;
            if (byIdHit !== null) {
              anyByIdHit = true;
              resolvedParts.push({ text: byIdHit, source: part.source, matched: true });
            } else {
              resolvedParts.push({ text: part.text, source: part.source, matched: false });
            }
          }
          if (anyByIdHit) {
            decodedText = resolvedParts
              .map((part) => {
                if (part.matched || !part.text.length) return part.text;
                const fallback = this.textHook.resolveText(part.text, part.source);
                return fallback !== null ? fallback : part.text;
              })
              .join('');
            this.textHook.noteTranslated(decodedText);
            textTranslated = true;
          } else {
            const resolved = this.textHook.resolveText(decodedText, textSource);
            if (resolved !== null) {
              decodedText = resolved;
              textTranslated = true;
            }
          }
        } else {
          const resolved = this.textHook.resolveText(decodedText, textSource);
          if (resolved !== null) {
            decodedText = resolved;
            textTranslated = true;
          }
        }
      }
    }
    const translated = nameTranslated || textTranslated,
      rowUtf8 = translated;
    if (rowUtf8) {
      if (rawName.length) {
        if (decodedName === null) decodedName = this.decodeLogBytes(rawName, inputUtf8);
        name = utf8Encoder.encode(decodedName);
      } else name = empty();
      if (rawText.length) {
        if (decodedText === null) decodedText = this.decodeLogBytes(rawText, inputUtf8);
        text = utf8Encoder.encode(decodedText);
      } else text = empty();
    }
    name = cleanDisplayLog(name, model.config.escape, pairs, rowUtf8);
    text = cleanDisplayLog(text, model.config.escape, pairs, rowUtf8);
    let speaker = empty(),
      nameRow = -1;
    if (name.length) {
      b[0] |= 2;
      const prefix =
          rowUtf8 && model.prefix.length
            ? utf8Encoder.encode(decodeNarrowBytes(model.prefix, 'cp932'))
            : model.prefix,
        suffix =
          rowUtf8 && model.suffix.length
            ? utf8Encoder.encode(decodeNarrowBytes(model.suffix, 'cp932'))
            : model.suffix;
      speaker = concat(prefix, name, suffix);
      let i = model.speakers.findIndex((n) => same(n, speaker));
      if (i < 0) {
        i = model.speakers.length;
        model.speakers.push(speaker.slice());
      }
      b[5] = i;
      if (model.config.nameline) {
        nameRow = model.rowBase + model.rows.length;
        if (rowUtf8) {
          if (translated) this.textHook?.noteTranslated(utf8Decoder.decode(speaker));
          model.rows.push({
            tag,
            first: speaker,
            second: empty(),
            utf8: true,
            ...(translated ? { translated: true } : {}),
          });
        } else {
          model.rows.push({ tag, first: speaker, second: empty() });
        }
      }
    }
    if (text.length) {
      const rows = wrapDisplayLog(
        text,
        model,
        speaker,
        tag,
        this.world.configuration.fields.log.crNext,
        pairs,
        rowUtf8
          ? UTF8_FULL_WIDTH_SPACE
          : (fullWidthSpace ??
              encodeNarrowBytes('\u3000', this.world.narrowEncoding, this.world.textCharacterMap)),
        rowUtf8 ? { utf8: true, translated } : null,
      );
      if (translated)
        for (const row of rows) this.textHook?.noteTranslated(utf8Decoder.decode(row.first));
      b[0] |= 1;
      b[3] = model.rowBase + model.rows.length;
      model.rows.push(...rows);
      b[4] = model.rowBase + model.rows.length - 1;
    }
    if (nameRow !== -1) b[3] = nameRow;
    if (voice) b[0] |= 4;
    model.blocks.push(b);
    this.prune(model);
    return true;
  }
  async rebuild(model, history, voiceName, paragraphName, language, task, utf8) {
    this.clear(model);
    let start = 0,
      paragraphState = 0;
    if (model.limit !== -1) {
      let n = 0,
        i = history.path.length - 1;
      for (; i > 0 && n < model.limit; i--) n += history.path[i].value - 1;
      start = i === 0 && n < model.limit ? 0 : Math.max(0, i + 1);
    }
    const bank = this.world.runtime.stringBank(task, false),
      expand = (b) => bank?.expandBytes(b) ?? b;
    for (let path = start; path < history.path.length; path++) {
      const entry = history.path[path],
        data = new NativeSceneData({ languages: [] }),
        read = (n, c) =>
          readNativeResource(this.world, nativeCategoryFilename(this.world.game, n, c));
      if (!(await data.load(entry.scene, read))) continue;
      for (let block = 0; block < entry.value; block++) {
        const parts = [],
          partSources = [],
          names = [],
          nameSources = [];
        let voice = false,
          paragraph = !paragraphState,
          extra = -1;
        for (let line = 0; line < data.reader.type(block, -1); line++) {
          const kind = data.reader.type(block, line),
            raw = data.reader.text(block, line, {
              toUTF8: utf8,
              language: utf8 ? language : '',
              textEncoding: this.world.sceneTextEncoding ?? this.world.narrowEncoding,
              textCharacterMap: this.world.textCharacterMap,
            });
          if (raw === null) continue;
          if (kind === 2) paragraph = !paragraphState;
          else if (kind === 3) {
            if (paragraphState) paragraph = true;
          } else if (kind === 32) {
            parts.push(raw);
            if (this.textHook?.byId?.size > 0)
              partSources.push(data.reader.recordSource(block, line));
          } else if (kind === 33) {
            const sep = utf8 ? new TextEncoder().encode('＠') : Uint8Array.of(0x81, 0x97);
            let at = -1;
            for (let i = 0; i <= raw.length - sep.length; i++)
              if (sep.every((b, j) => raw[i + j] === b)) {
                at = i;
                break;
              }
            names.push(at < 0 ? raw : raw.subarray(at + sep.length));
            if (this.textHook?.byId?.size > 0)
              nameSources.push(data.reader.recordSource(block, line));
          } else if (kind === 48) {
            const command = new TextDecoder('shift_jis').decode(raw),
              tokens = command.split(' ').filter(Boolean);
            if (!voice && tokens[0] === voiceName) {
              for (const name of tokens.slice(1))
                if ((await read(name, 'sound')) !== null) {
                  voice = true;
                  break;
                }
            } else if (tokens[0] === 'mestips' && tokens[1] !== undefined) {
              extra =
                evaluateNativeExpression(tokens[1], this.world.runtime.variableBank(task, false)) |
                0;
            } else {
              const token = command.split(' ')[0];
              if (paragraphName.slice(0, token.length).toLowerCase() === token.toLowerCase()) {
                const expression = command.includes(' ')
                  ? command.slice(token.length + 1).split(' ')[0]
                  : '';
                paragraphState = expression
                  ? Number(
                      evaluateNativeExpression(
                        expression,
                        this.world.runtime.variableBank(task, false),
                      ) !== 0,
                    )
                  : 0;
              }
            }
          }
        }
        let expandedName = expand(concat(...names)),
          expandedText = expand(concat(...parts));
        let appendOptions = utf8 ? { utf8: true } : null;
        if (this.textHook?.byId?.size > 0) {
          const speakerSource = nameSources.length === 1 ? nameSources[0] : null;
          let textSource = partSources.length === 1 ? partSources[0] : null;
          let textTranslated = false;
          if (parts.length > 1 && partSources.length === parts.length) {
            const resolvedParts = [];
            let anyByIdHit = false;
            for (let i = 0; i < parts.length; i++) {
              const partBytes = expand(parts[i]);
              const decodedPart = this.decodeLogBytes(partBytes, utf8);
              const byIdHit = decodedPart.length
                ? this.textHook.resolveById(decodedPart, partSources[i], false)
                : null;
              if (byIdHit !== null) {
                anyByIdHit = true;
                resolvedParts.push({ text: byIdHit, source: partSources[i], matched: true });
              } else {
                resolvedParts.push({ text: decodedPart, source: partSources[i], matched: false });
              }
            }
            if (anyByIdHit) {
              const combined = resolvedParts
                .map((part) => {
                  if (part.matched || !part.text.length) return part.text;
                  const fallback = this.textHook.resolveText(part.text, part.source);
                  return fallback !== null ? fallback : part.text;
                })
                .join('');
              this.textHook.noteTranslated(combined);
              expandedText = utf8Encoder.encode(combined);
              textTranslated = true;
              textSource = null;
            }
          }
          if (speakerSource || textSource || textTranslated) {
            appendOptions = {
              ...(appendOptions ?? {}),
              ...(speakerSource ? { speakerSource } : {}),
              ...(textSource ? { textSource } : {}),
              ...(textTranslated ? { utf8: true, textTranslated: true } : {}),
            };
          }
        }
        this.append(
          model,
          encodeCP932(entry.scene),
          block,
          expandedName,
          expandedText,
          voice,
          paragraph,
          path,
          extra,
          utf8 ? UTF8_FULL_WIDTH_SPACE : undefined,
          appendOptions,
        );
      }
    }
  }
  async remake(model, mainLanguage, secondaryLanguage) {
    const scenes = new Map(),
      languages = [mainLanguage, secondaryLanguage].filter((x) => x !== null);
    const read = (name, category) =>
      readNativeResource(this.world, nativeCategoryFilename(this.world.game, name, category));
    for (const row of model.rows) {
      const block = model.blocks[(row.tag - model.blockBase) >>> 0];
      if (!block) continue;
      let data = scenes.get(block[1]);
      if (!data) {
        data = new NativeSceneData({ languages });
        const name = new TextDecoder('shift_jis').decode(model.scenes[block[1]]);
        await data.load(name, read);
        const translations = await read(name.replace(/\.[^\\/.]*$/, '') + '.cstl', 'scene');
        if (translations && languages.length) {
          const entries = readTranslation(translations);
          data.reader.translations = Object.fromEntries(
            Object.entries(entries).filter(([key]) => languages.includes(key)),
          );
        }
        scenes.set(block[1], data);
      }
      const first = [],
        firstSources = [],
        second = [],
        secondSources = [];
      for (let line = 0; line < data.reader.type(block[2], -1); line++)
        if (data.reader.type(block[2], line) === 32) {
          const lineSource = this.textHook?.hasTextRules
            ? data.reader.recordSource(block[2], line)
            : null;
          if (mainLanguage !== null) {
            const bytes = data.reader.text(block[2], line, {
              language: mainLanguage,
              toUTF8: true,
              textEncoding: this.world.sceneTextEncoding ?? this.world.narrowEncoding,
              textCharacterMap: this.world.textCharacterMap,
            });
            if (bytes) {
              first.push(bytes);
              if (lineSource) firstSources.push(lineSource);
            }
          }
          if (secondaryLanguage !== null) {
            const bytes = data.reader.text(block[2], line, {
              language: secondaryLanguage,
              toUTF8: true,
              textEncoding: this.world.sceneTextEncoding ?? this.world.narrowEncoding,
              textCharacterMap: this.world.textCharacterMap,
            });
            if (bytes) {
              second.push(bytes);
              if (lineSource) secondSources.push(lineSource);
            }
          }
        }
      let firstBytes = concat(...first),
        secondBytes = concat(...second);
      if (this.textHook?.hasTextRules) {
        const sceneName =
          data.reader.sourceName || new TextDecoder('shift_jis').decode(model.scenes[block[1]]);
        const blockSource = {
          script: sceneName,
          fileMarker: data.reader.filename || '',
          block: block[2] >>> 0,
          kind: 0x20,
        };
        const resolveRemake = (parts, sources, joinedBytes) => {
          if (!joinedBytes.length) return null;
          if (parts.length === 1 && sources.length === 1) {
            return this.textHook.resolveText(utf8Decoder.decode(joinedBytes), sources[0]);
          }
          if (this.textHook.byId.size > 0 && parts.length > 1 && sources.length === parts.length) {
            const resolvedParts = [];
            let anyByIdHit = false;
            for (let i = 0; i < parts.length; i++) {
              const decodedPart = utf8Decoder.decode(parts[i]);
              const byIdHit = decodedPart.length
                ? this.textHook.resolveById(decodedPart, sources[i], false)
                : null;
              if (byIdHit !== null) {
                anyByIdHit = true;
                resolvedParts.push({ text: byIdHit, source: sources[i], matched: true });
              } else {
                resolvedParts.push({ text: decodedPart, source: sources[i], matched: false });
              }
            }
            if (anyByIdHit) {
              const combined = resolvedParts
                .map((part) => {
                  if (part.matched || !part.text.length) return part.text;
                  const fallback = this.textHook.resolveText(part.text, part.source);
                  return fallback !== null ? fallback : part.text;
                })
                .join('');
              this.textHook.noteTranslated(combined);
              return combined;
            }
          }
          return this.textHook.resolveText(utf8Decoder.decode(joinedBytes), blockSource);
        };
        if (firstBytes.length) {
          const resolved = resolveRemake(first, firstSources, firstBytes);
          if (resolved !== null) {
            firstBytes = utf8Encoder.encode(resolved);
            row.utf8 = true;
            row.translated = true;
          }
        }
        if (secondBytes.length) {
          const resolved = resolveRemake(second, secondSources, secondBytes);
          if (resolved !== null) {
            secondBytes = utf8Encoder.encode(resolved);
            row.secondUtf8 = true;
            row.secondTranslated = true;
          }
        }
      }
      row.first = firstBytes;
      row.second = secondBytes;
    }
    model.revision++;
  }
  async apply(id, args, machine, task) {
    if (!NATIVE_DISPLAY_LOG_IDS.includes(id) || !hasMainSlot(nativeABI(this.world.profile), id))
      return undefined;
    const a = (i) => nativeDataArgument(args, machine, i),
      done = () => nativeReply(2),
      value = (n) => nativeReply(1, n);
    if (id === 0x2b8) return value(this.create(task.id));
    if (id === 0x352 || id === 0x353) {
      if (!a(0) || !a(2)) return value(0);
      const file = this.world.runtime.handles.get(a(0), 'global-file'),
        model = this.get(a(2));
      if (id === 0x352) file.write(a(1), encodeDisplayLog(model, this.blockRecordWords));
      else {
        const bytes = file.read(a(1));
        if (bytes === null) return value(0);
        Object.assign(model, decodeDisplayLog(bytes, this.blockRecordWords));
        model.revision++;
        this.prune(model);
      }
      return value(1);
    }
    if (!a(0)) return done();
    const model = this.get(a(0));
    if (id === 0x2b9) {
      this.world.runtime.handles.release(a(0), 'display-log');
      return done();
    }
    if (id === 0x36c) {
      this.clear(model);
      return done();
    }
    if (id === 0x311) {
      model.limit = a(1) | 0;
      this.prune(model);
      return done();
    }
    const formatted = (i) =>
      nativeDataFormat(args, machine, this.world.runtime.services, i) ?? empty();
    if (id === 0x2ba || id === 0x3d1 || id === 0x43a) {
      const nameBytes = formatted(3),
        textBytes = formatted(4);
      let appendOptions = null;
      if (this.textHook?.byId?.size > 0) {
        const speakerSource = nameBytes.length
          ? lookupMachineTextSource(machine, a(3), nameBytes)
          : null;
        const textSource = textBytes.length
          ? lookupMachineTextSource(machine, a(4), textBytes)
          : null;
        if (speakerSource || textSource) {
          appendOptions = {
            ...(speakerSource ? { speakerSource } : {}),
            ...(textSource ? { textSource } : {}),
          };
        }
      }
      this.append(
        model,
        formatted(1),
        a(2),
        nameBytes,
        textBytes,
        a(5),
        a(6),
        id === 0x3d1 || id === 0x43a ? a(7) : -1,
        id === 0x43a ? a(8) : -1,
        undefined,
        appendOptions,
      );
      return done();
    }
    if (id === 0x439) {
      const row = model.rows[a(1) >>> 0],
        block = row && model.blocks[(row.tag - model.blockBase) >>> 0];
      return value(block ? (block[7] ?? 0xffffffff) | 0 : -1);
    }
    if (id === 0x2bc) {
      const row = model.rows[a(2) >>> 0],
        block = row && model.blocks[(row.tag - model.blockBase) >>> 0],
        name = block && model.speakers[block[5]];
      machine.bytes(a(1), (name?.length ?? 0) + 1).set([...(name ?? []), 0]);
      return done();
    }
    if (id === 0x2bb || id === 0x40a) {
      if (a(1)) {
        const history = this.world.runtime.handles.get(a(1), 'scene-data').history;
        await this.rebuild(
          model,
          history,
          new TextDecoder('shift_jis').decode(formatted(2)),
          new TextDecoder('shift_jis').decode(formatted(3)),
          id === 0x40a ? new TextDecoder('shift_jis').decode(formatted(4)) : '',
          task,
          id === 0x40a,
        );
      }
      return done();
    }
  }
  async lines(handle) {
    return this.get(handle).rows.map((r) => r.first.slice());
  }
  snapshot() {
    return {};
  }
  restore() {}
  close() {}
}
function hasMainSlot(abi, id) {
  return (
    id < abi.tables.main.count ||
    abi.tables.main.entries.some((entry) => entry.canonicalID === id && entry.status !== 'unknown')
  );
}
export function installNativeDisplayLogs(world) {
  const logs = (world.displayLogs = new NativeDisplayLogs(world)),
    abi = nativeABI(world.profile);
  if (abi.messages.legacyTailSlots) return;
  for (const id of NATIVE_DISPLAY_LOG_IDS)
    if (hasMainSlot(abi, id))
      world.runtime.register('main', id, (args, machine, task) =>
        logs.apply(id, args, machine, task),
      );
}
