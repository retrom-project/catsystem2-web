// SPDX-License-Identifier: MPL-2.0
import { nativeABI } from './abi/index.mjs';
import { NativeTextParser } from './text-parser.mjs';
import { textVisible } from './text-layout.mjs';
import { textConfig, textPacket } from './text-config.mjs';
import { NativeTextFonts, nativeTextFontPublication } from './font-backend.mjs';
import { CanvasTextGlyphs } from '../render/native-text.mjs';
import { NativeTextObjects } from './text-objects.mjs';
import { rasterTextGlyph, compositeTextGlyph } from './text-raster.mjs';
import { openImage } from '../formats/hg3.mjs';
import { nativeTextUnits } from './text-scanner.mjs';
import {
  narrowPunctuation,
  narrowPairPolicy,
  normalizeNarrowEncoding,
  sliceDisplayTextSpans,
  decodeNarrowBytes,
  decodeNarrowUnit,
  lookupNarrowCharacterMap,
} from './data-text.mjs';
import { packedBitmapWords } from './raster-kernel.mjs';
import { nativePublicationPixels } from './image.mjs';
import { copyTextSourceSpans, singleSpanTextSource } from './text-provenance.mjs';
const ownedWriters = new WeakSet(),
  ownedImageFonts = new WeakMap(),
  utf8Encoder = new TextEncoder(),
  utf8Decoder = new TextDecoder('utf-8');
function decodeHookSource(bytes, utf8, narrowEncoding, textCharacterMap, displaySpans, pairPolicy) {
  const raw = bytes.subarray(0, bytes.includes(0) ? bytes.indexOf(0) : bytes.length);
  if (!raw.length) return '';
  if (utf8) {
    if (!displaySpans?.length) return utf8Decoder.decode(raw);
    return nativeTextUnits(raw, true, 'standard', displaySpans)
      .map((code) =>
        code > 65535 ? decodeNarrowUnit(code & 65535, 'cp932') : String.fromCharCode(code),
      )
      .join('');
  }
  if (!displaySpans?.length && !raw.includes(255))
    return decodeNarrowBytes(raw, narrowEncoding, textCharacterMap);
  return nativeTextUnits(raw, false, pairPolicy, displaySpans)
    .map((code) =>
      code === 65535
        ? '\uffff'
        : code > 65535
          ? decodeNarrowUnit(code & 65535, 'cp932')
          : decodeNarrowUnit(code, narrowEncoding, textCharacterMap),
    )
    .join('');
}
function resolveHookWithProvenance(
  hook,
  raw,
  utf8,
  narrowEncoding,
  textCharacterMap,
  displaySpans,
  pairPolicy,
  options,
  preferSpeaker = false,
) {
  if (!hook?.hasTextRules || !raw.length) return null;
  const spans =
    !options?.textSource && options?.textSourceSpans?.length && hook.byId.size > 0
      ? copyTextSourceSpans(options.textSourceSpans, raw.length)
      : null;
  const fullSource =
    options?.textSource ?? (spans ? singleSpanTextSource(spans, raw.length) : null);
  if (fullSource) {
    const decoded = decodeHookSource(
      raw,
      utf8,
      narrowEncoding,
      textCharacterMap,
      displaySpans,
      pairPolicy,
    );
    return preferSpeaker || fullSource.kind === 0x21
      ? hook.resolveSpeaker(decoded, fullSource)
      : hook.resolveText(decoded, fullSource);
  }
  if (spans?.length) {
    /** @type {{ text: string; source: any; matched: boolean }[]} */
    const parts = [];
    let cursor = 0;
    let anyByIdHit = false;
    for (const span of spans) {
      if (span.offset > cursor) {
        parts.push({
          text: decodeHookSource(
            raw.subarray(cursor, span.offset),
            utf8,
            narrowEncoding,
            textCharacterMap,
            sliceDisplayTextSpans(displaySpans, cursor, span.offset),
            pairPolicy,
          ),
          source: null,
          matched: false,
        });
      }
      const end = span.offset + span.length;
      const segDecoded = decodeHookSource(
        raw.subarray(span.offset, end),
        utf8,
        narrowEncoding,
        textCharacterMap,
        sliceDisplayTextSpans(displaySpans, span.offset, end),
        pairPolicy,
      );
      const segSpeaker = preferSpeaker || span.source.kind === 0x21;
      const byIdHit = hook.resolveById(segDecoded, span.source, segSpeaker);
      if (byIdHit !== null) {
        anyByIdHit = true;
        parts.push({ text: byIdHit, source: span.source, matched: true });
      } else {
        parts.push({ text: segDecoded, source: span.source, matched: false });
      }
      cursor = end;
    }
    if (cursor < raw.length) {
      parts.push({
        text: decodeHookSource(
          raw.subarray(cursor),
          utf8,
          narrowEncoding,
          textCharacterMap,
          sliceDisplayTextSpans(displaySpans, cursor, raw.length),
          pairPolicy,
        ),
        source: null,
        matched: false,
      });
    }
    if (anyByIdHit) {
      let assembled = '';
      for (const part of parts) {
        if (part.matched || !part.source || !part.text.length) {
          assembled += part.text;
        } else {
          const segSpeaker = preferSpeaker || part.source.kind === 0x21;
          const fallback = segSpeaker
            ? hook.resolveSpeaker(part.text, part.source)
            : hook.resolveText(part.text, part.source);
          assembled += fallback !== null ? fallback : part.text;
        }
      }
      hook.noteTranslated(assembled);
      return assembled;
    }
  }
  const decoded = decodeHookSource(
    raw,
    utf8,
    narrowEncoding,
    textCharacterMap,
    displaySpans,
    pairPolicy,
  );
  return preferSpeaker ? hook.resolveSpeaker(decoded, null) : hook.resolveText(decoded, null);
}
const join = (arrays) => {
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) {
    out.set(a, at);
    at += a.length;
  }
  return out;
};
export class JSTextRuntime {
  constructor(
    engine,
    {
      world,
      glyphs,
      rate,
      narrowEncoding,
      textCharacterMap = world?.textCharacterMap,
      textHook = world?.textHook ?? null,
    } = {},
  ) {
    Object.assign(this, { engine, world, profile: engine.profile });
    this.narrowEncoding = normalizeNarrowEncoding(
      narrowEncoding ?? world?.narrowEncoding ?? 'cp932',
    );
    this.textCharacterMap = textCharacterMap;
    this.textHook = textHook;
    this.glyphs = new NativeTextFonts(
      glyphs ?? engine.textWindows?.glyphs ?? new CanvasTextGlyphs(),
      world,
      engine.profile,
      this.narrowEncoding,
      this.textCharacterMap,
    );
    this.rate = rate ?? world?.configuration?.getField?.('scene.textFrame') ?? 0;
    this.writers = new Map();
    this.nextWriter = 1;
    this.windows = engine.textWindows ?? new NativeTextObjects({ glyphs: this.glyphs });
    if (engine.registerWindows)
      for (const [name, definition] of this.windows.definitions)
        engine.registerWindows?.(
          /^(?:SetRect|CopyRect|IsRect|EqualRect|IntersectRect|UnionRect|OffsetRect|InflateRect|GetDC|ReleaseDC|FillRect)/.test(
            name,
          )
            ? 'USER32.dll'
            : /^lstr/.test(name)
              ? 'KERNEL32.dll'
              : 'GDI32.dll',
          name,
          definition,
        );
    engine.registerFeature?.('text', this);
  }
  async ready() {
    await this.glyphs.ready();
  }
  async fromHost(fn) {
    return fn();
  }
  bindings(mode) {
    const cores = nativeABI(this.profile).layouts.textCores;
    if (mode === 'nv8' && cores.utf8) {
      const configSize = 24 + cores.utf8.configSize + 16 + cores.utf8.configSize;
      return { configSize, packetSize: 4 + configSize + 12 };
    }
    const b = cores[mode];
    if (!b) throw new Error(`Unavailable text mode ${mode}`);
    return b;
  }
  async create(mode, config) {
    this.bindings(mode);
    await this.glyphs.ready?.();
    const writer = new (mode === 'nv' || mode === 'nv8' ? JSNVTextWriter : JSTextWriter)(this, {
      pointer: this.nextWriter++,
      mode,
    });
    this.writers.set(writer.pointer, writer);
    if (config) await writer.configure(config);
    return writer;
  }
  get(id) {
    const writer = this.writers.get(id);
    if (!writer) throw new Error(`Text writer ${id} is not active`);
    return writer;
  }
  async defaultPacket(mode) {
    return textPacket(this.profile, mode, this.world?.configuration);
  }
  snapshot({ windows = true } = {}) {
    return {
      nextWriter: this.nextWriter,
      writers: [...this.writers.values()].map((w) => w.snapshot()),
      ...(windows ? { windows: this.windows.snapshot() } : {}),
      fonts: this.glyphs.snapshot(),
    };
  }
  restore(saved, { windows = true } = {}) {
    this.glyphs.restore(saved.fonts ?? []);
    this.nextWriter = saved.nextWriter;
    if (windows) this.windows.restore(saved.windows);
    this.writers = new Map(
      saved.writers.map((s) => {
        const w = new (s.mode === 'nv' || s.mode === 'nv8' ? JSNVTextWriter : JSTextWriter)(
          this,
          s,
        );
        w.restore(s);
        return [w.pointer, w];
      }),
    );
  }
  async close() {
    for (const w of [...this.writers.values()]) await w.close();
    this.glyphs.close();
  }
  async fesLayout(type) {
    const { NativeFESTextLayout } = await import('./fes-text-layout.mjs');
    const layout = new NativeFESTextLayout({ profile: this.profile, type });
    layout.bytes.set(
      textConfig(
        this.profile,
        type === 37 || type === 39 ? 'utf8' : 'cp932',
        this.world?.configuration,
        {
          fes: true,
        },
      ),
      764,
    );
    return layout;
  }
}
export class JSTextWriter {
  constructor(runtime, { pointer, mode }) {
    Object.assign(this, { runtime, pointer, mode });
    ownedWriters.add(this);
    this.parser = this.newParser();
    this.config = null;
    this.pixels = null;
    this.damage = [0, 0, 0, 0];
    this.speedValue = 10;
    this.maximumTime = 0;
    this.lastFrame = 0;
    this.baseTime = 0;
    this.baseFrame = 0;
    this.fontImages = new Map();
    this.categories = new Map();
    ownedImageFonts.set(this, {
      source: undefined,
      decoded: undefined,
      map: this.fontImages,
      frames: new WeakSet(),
    });
  }
  newParser(config) {
    return new NativeTextParser({
      profile: this.runtime.profile,
      mode: this.mode === 'nv' ? 'cp932' : this.mode === 'nv8' ? 'utf8' : this.mode,
      narrowEncoding: this.runtime.narrowEncoding,
      textCharacterMap: this.runtime.textCharacterMap,
      textHook: this.runtime.textHook,
      glyphs: this.runtime.glyphs,
      rate: this.runtime.rate,
      config,
    });
  }
  get bindings() {
    return this.runtime.bindings(this.mode);
  }
  enginePointer() {
    return this.pointer;
  }
  defaultConfig() {
    return this.parser.config.slice();
  }
  async configure(config) {
    if (config.length !== this.bindings.configSize)
      throw new Error('Text configuration size differs');
    await this.runtime.glyphs.prepareConfiguration(this.runtime.profile, this.mode, config);
    // Readiness can yield. Settle earlier writes before a newly replaced
    // layout/glyph provider runs, even if it changed inside that await.
    const text = this.runtime.world?.text;
    for (const batch of text?.publications?.values() ?? [])
      if (batch.task.text.writer === this.pointer && !batch.eligible(config)) {
        await text.flushPublications();
        break;
      }
    this.config = config.slice();
    this.parser.configure(config);
    this.maximumTime = this.lastFrame = this.baseTime = this.baseFrame = 0;
    this.completePixels = null;
    this.pixels = {
      width: this.parser.c(4),
      height: this.parser.c(5),
      rgba: new Uint8ClampedArray(this.parser.c(4) * this.parser.c(5) * 4),
    };
    this.damage = [0, 0, this.pixels.width, this.pixels.height];
    return this.config.slice();
  }
  async append(text, options = null) {
    const input = String(text);
    const hook = this.runtime.textHook;
    if (hook?.hasTextRules) {
      const textSource = options?.textSource ?? null;
      const resolved =
        textSource?.kind === 0x21
          ? hook.resolveSpeaker(input, textSource)
          : hook.resolveText(input, textSource);
      if (resolved !== null) {
        if (this.mode === 'utf8') this.parser.appendText(resolved);
        else this.parser.appendUnicodeText(resolved);
        return;
      }
    }
    this.parser.appendText(input);
  }
  async appendSource(text, options = null) {
    return this.append(text, options);
  }
  async appendEncoded(bytes, displaySpans = [], options = null) {
    const raw = bytes.subarray(0, bytes.includes(0) ? bytes.indexOf(0) : bytes.length);
    const hook = this.runtime.textHook;
    if (options?.utf8Bytes) {
      let decoded = utf8Decoder.decode(raw);
      if (!options.translated && hook?.hasTextRules && decoded.length) {
        const textSource = options.textSource ?? null;
        const resolved =
          textSource?.kind === 0x21
            ? hook.resolveSpeaker(decoded, textSource)
            : hook.resolveText(decoded, textSource);
        if (resolved !== null) decoded = resolved;
      }
      if (this.mode === 'utf8') {
        this.parser.append(utf8Encoder.encode(decoded), []);
        return decoded;
      }
      this.parser.appendUnicodeText(decoded);
      return '';
    }
    if (!options?.translated && hook?.hasTextRules && raw.length) {
      const pairPolicy = narrowPairPolicy(
        this.runtime.narrowEncoding,
        nativeABI(this.runtime.profile).text.characterLengthPairs,
      );
      const resolved = resolveHookWithProvenance(
        hook,
        raw,
        this.mode === 'utf8',
        this.runtime.narrowEncoding,
        this.runtime.textCharacterMap,
        displaySpans,
        pairPolicy,
        options,
        false,
      );
      if (resolved !== null) {
        if (this.mode === 'utf8') {
          this.parser.append(utf8Encoder.encode(resolved), []);
          return resolved;
        }
        this.parser.appendUnicodeText(resolved);
        return '';
      }
    }
    this.parser.append(bytes, displaySpans);
    return this.mode === 'utf8'
      ? nativeTextUnits(bytes, true, 'standard', displaySpans)
          .map((code) =>
            code > 65535 ? decodeNarrowUnit(code & 65535, 'cp932') : String.fromCharCode(code),
          )
          .join('')
      : '';
  }
  async parse() {
    this.parser.parse();
  }
  async clear() {
    this.parser.clear();
    this.maximumTime = this.lastFrame = this.baseTime = this.baseFrame = 0;
    if (this.pixels) this.pixels.rgba.fill(0);
    this.completePixels = null;
  }
  async mark() {
    this.parser.mark();
  }
  async remaining(page = -1) {
    if (this.parser.dirty) return -1;
    let pages = 0,
      count = 0;
    for (const r of this.parser.rows) {
      if (r[1] === 65535) {
        if (page !== -1 && page <= pages) return count;
        pages++;
      } else if (textVisible(r) && r[15] !== 1) count++;
    }
    return count;
  }
  async complete() {
    // Early STRING receivers inspect already parsed records without parsing
    // pending source. A drawn record is complete once its draw flag is nonzero.
    return this.parser.rows.every((r) => !textVisible(r) || r[15] !== 0);
  }
  async speed(value) {
    value >>>= 0;
    let result = value;
    if (this.speedValue !== value) {
      this.speedValue = value;
      this.baseTime = this.maximumTime;
      result = this.lastFrame;
      this.baseFrame = result;
    }
    return result;
  }
  async lineCount() {
    return this.parser.lineCount();
  }
  async shift(y) {
    const delta = (y | 0) - this.parser.shift[1];
    for (const r of this.parser.rows) r[5] += delta;
    this.parser.shift[1] = y | 0;
    this.repaint();
  }
  repaint() {
    if (!this.pixels) return;
    this.pixels.rgba.fill(0);
    for (const r of this.parser.rows) if (r[15] === 1) this.raster(r);
    this.damage = [0, 0, this.pixels.width, this.pixels.height];
  }
  shape(parser, record) {
    const isNarrowUnicode = record[21] === 1 && this.mode !== 'utf8' && this.mode !== 'nv8',
      selector = lookupNarrowCharacterMap(
        this.fontImages,
        record[1],
        isNarrowUnicode,
        this.runtime.narrowEncoding,
        this.runtime.textCharacterMap,
      ),
      image =
        typeof selector === 'number' ? this.decodedFonts?.find((f) => f.id === selector) : selector;
    if (selector !== undefined && (!image || image.bpp !== 4)) {
      // The UTF-8 writer returns before raster/record writes when its selected
      // image glyph is absent. CP932's distinct branch renders a space instead.
      if (this.mode === 'utf8') return null;
      const space = record.slice(),
        narrowSpace = narrowPunctuation(this.runtime.narrowEncoding).space;
      if (space[21]) {
        space[1] = 0x3000;
      } else {
        space[1] =
          nativeABI(this.runtime.profile).text.freeTypeCharacterEncoding === 'cp932'
            ? narrowSpace
            : 0x3000;
        if (!parser.font(record).backend) space[1] = narrowSpace;
      }
      return rasterTextGlyph(parser, space);
    }
    return rasterTextGlyph(parser, record, {
      image,
      legacyImageAtlas: image != null && typeof selector === 'object',
      legacyKeepsTransparentRgb: true,
    });
  }
  raster(record, parser = this.parser, offset = [0, 0]) {
    if (!this.pixels) return;
    const shape = this.shape(parser, record);
    if (!shape) return;
    record.set(shape.rect, 16);
    compositeTextGlyph(this.pixels, shape, record[4] + offset[0], record[5] + offset[1]);
    this.touch([
      record[4] + offset[0],
      record[5] + offset[1],
      record[4] + offset[0] + shape.width,
      record[5] + offset[1] + shape.height,
    ]);
  }
  touch(rect) {
    const d = this.damage;
    if (d[0] >= d[2] || d[1] >= d[3]) this.damage = rect.slice();
    else
      this.damage = [
        Math.min(d[0], rect[0]),
        Math.min(d[1], rect[1]),
        Math.max(d[2], rect[2]),
        Math.max(d[3], rect[3]),
      ];
  }
  async draw(frame, page = -1) {
    frame >>>= 0;
    page |= 0;
    this.parser.parse();
    let done = true,
      pages = 0;
    const mode = this.parser.c(3),
      rows = this.parser.rows,
      elapsed = ((Math.imul(this.speedValue, (frame - this.baseFrame) >>> 0) >>> 0) / 10) | 0;
    if (mode === 0) {
      for (const r of rows) {
        if (!textVisible(r)) {
          if (r[1] === 65535 && page !== -1 && page < ++pages) return done;
        } else if ((r[11] - this.baseTime) >>> 0 <= elapsed >>> 0 || frame === 0xffffffff) {
          if (!r[15]) {
            this.raster(r);
            r[15] = 1;
          }
          this.maximumTime = Math.max(this.maximumTime, r[11] >>> 0);
        } else done = false;
      }
    }
    if (mode === 1) {
      const pending = [];
      for (const r of rows) {
        if (!textVisible(r)) {
          if (r[1] === 65535 && page !== -1 && page < ++pages) break;
        } else if (!r[15]) {
          r[15] = 2;
          pending.push(r);
        }
      }
      if (pending.length && this.pixels) {
        const visible = this.pixels;
        this.pixels = { ...visible, rgba: this.completePixels ?? visible.rgba.slice() };
        for (const r of pending) this.raster(r);
        this.completePixels = this.pixels.rgba;
        this.pixels = visible;
        // The backing image supplies RGB; incremental appends preserve the
        // alpha already exposed by the wipe in the visible image.
        const rgba = visible.rgba,
          complete = this.completePixels;
        if (
          rgba instanceof Uint8ClampedArray &&
          complete instanceof Uint8ClampedArray &&
          rgba.length === complete.length &&
          rgba.length % 4 === 0
        ) {
          const outputWords = packedBitmapWords(rgba),
            inputWords = packedBitmapWords(complete);
          if (outputWords && inputWords)
            for (let i = 0; i < outputWords.length; i++)
              outputWords[i] = (outputWords[i] & 0xff000000) | (inputWords[i] & 0x00ffffff);
          else
            for (let i = 0; i < rgba.length; i += 4) {
              const red = complete[i],
                green = complete[i + 1],
                blue = complete[i + 2];
              rgba[i] = red;
              rgba[i + 1] = green;
              rgba[i + 2] = blue;
            }
        } else {
          for (let i = 0; i < rgba.length; i += 4) rgba.set(complete.subarray(i, i + 3), i);
        }
      }
      const wipe = new DataView(this.parser.config.buffer).getUint32(
          this.parser.config.length - (this.mode === 'utf8' ? 12 : 8),
          true,
        ),
        rate = this.parser.c(31),
        cursor =
          frame < 0x80000000
            ? rate
              ? ((Math.imul(Math.imul(2, frame), this.parser.c(11)) >>> 0) / rate) >>> 0
              : 0x7fffffff
            : 0x7fffffff;
      pages = 0;
      for (const r of rows) {
        if (!textVisible(r)) {
          if (r[1] === 65535 && page !== -1 && page < ++pages) return done;
          continue;
        }
        if (r[15] === 2) {
          const complete = cursor >= r[12] + r[18] + Math.max(0, wipe);
          if (complete) r[15] = 1;
          else done = false;
          this.applyWipe(r, cursor, wipe);
        } else if (!r[15]) done = false;
      }
    }
    this.lastFrame = frame;
    return done;
  }
  applyWipe(r, cursor, wipe) {
    if (!this.pixels || !this.completePixels || cursor < r[12]) return;
    const { width, height, rgba } = this.pixels;
    for (let y = Math.max(0, r[5] + r[17]); y < Math.min(height - 1, r[5] + r[19]); y++)
      for (let x = Math.max(0, r[4] + r[16]); x < Math.min(width - 1, r[4] + r[18]); x++) {
        const at = (y * width + x) * 4,
          relative = r[12] + x - r[4] - (cursor - wipe);
        if (relative < 0) rgba[at + 3] = this.completePixels[at + 3];
        else if (relative < wipe)
          rgba[at + 3] =
            (this.completePixels[at + 3] * (256 - Math.floor((relative * 255) / wipe))) >>> 8;
      }
    this.touch([r[4], r[5], r[4] + r[18], r[5] + r[19]]);
  }
  setCharacterImage(code, frame) {
    if (!frame) {
      this.fontImages.set(code, null);
      return;
    }
    const width = frame.canvasWidth || frame.width,
      height = frame.canvasHeight || frame.height;
    if (width < 1 || height < 1 || !Number.isSafeInteger(width * height * 4))
      throw new RangeError('Native text image font has invalid canvas dimensions');
    const x = frame.offsetX | 0,
      y = height - frame.height - (frame.offsetY | 0),
      sourceX = Math.max(0, -x),
      sourceY = Math.max(0, -y),
      count = Math.min(frame.width, width - x) - sourceX,
      rows = Math.min(frame.height, height - y),
      rgba = new Uint8ClampedArray(width * height * 4);
    if (count > 0)
      for (let row = sourceY; row < rows; row++) {
        const from = (row * frame.width + sourceX) * 4,
          to = ((row + y) * width + sourceX + x) * 4;
        rgba.set(frame.rgba.subarray(from, from + count * 4), to);
      }
    const image = { width, height, bpp: 4, rgba };
    ownedImageFonts.get(this)?.frames.add(image);
    this.fontImages.set(code, image);
  }
  async userFont(bytes) {
    this.imageFont = bytes?.slice() ?? null;
    this.decodedFonts = [];
    const images = ownedImageFonts.get(this);
    if (images) {
      images.source = this.imageFont;
      images.decoded = this.decodedFonts;
    }
    if (bytes?.length) {
      try {
        const image = await openImage(bytes);
        for (const frame of image.frames) {
          await image.decode(frame);
          const decoded = {
            id: frame.id,
            bpp: frame.bpp / 8,
            width: frame.width,
            height: frame.height,
            canvasWidth: frame.canvasWidth,
            canvasHeight: frame.canvasHeight,
            offsetX: frame.offsetX,
            offsetY: frame.offsetY,
            rgba: frame.rgba.slice(),
          };
          images?.frames.add(decoded);
          this.decodedFonts.push(decoded);
        }
      } catch {
        /* A readable invalid resource clears the old glyph image. */
      }
    }
  }
  async profile(category, text) {
    if (this.mode === 'utf8') return this.profileEncoded(category, new TextEncoder().encode(text));
    const { encodeCP932 } = await import('../kcs/strings.mjs');
    return this.profileEncoded(category, encodeCP932(text));
  }
  async profileEncoded(category, bytes) {
    const units = nativeTextUnits(bytes, this.mode === 'utf8');
    if (category < 5) {
      if (this.mode === 'utf8') {
        const { text } = nativeABI(this.runtime.profile);
        const step =
          Boolean(text.utf8CrBreaksLine) || text.resourceMessages.maxOperation >= 20 ? 1 : 3;
        for (let i = 0; i < units.length; i += step) this.parser.profiles[category].add(units[i]);
      } else for (const code of units) this.parser.profiles[category].add(code);
    }
  }
  async category(category, bytes) {
    // d_prof removes members. Its narrow wrapper inspects the following byte
    // even for SBCS, so "AB" removes 0x4142 and 0x42 rather than 0x41.
    const target = this.parser.profiles[category];
    if (!target) return;
    for (let i = 0; i < bytes.length && bytes[i]; ) {
      const first = bytes[i],
        next = bytes[i + 1] ?? 0;
      target.delete(next ? (first << 8) | next : first >= 128 ? first | 0xff00 : first);
      i += (first >= 0x81 && first <= 0x9f) || (first >= 0xe0 && first <= 0xfc) ? 2 : 1;
    }
  }
  async resourceMessage(operation, w, l) {
    if (operation === 19) {
      this.parser.profiles[w]?.clear();
      this.categories.delete(w);
      return 0;
    }
    if (operation === 10) {
      this.fontImages.set(w, l);
      return 0;
    }
    if (operation === 9 && !l) {
      this.imageFont = null;
      this.decodedFonts = [];
      const images = ownedImageFonts.get(this);
      if (images) {
        images.source = this.imageFont;
        images.decoded = this.decodedFonts;
      }
      return 0;
    }
    if (operation === 13) {
      if (typeof this.runtime.originalStringBytes !== 'function')
        throw new Error('Text category bytes require their actual JS resource owner');
      const bytes = this.runtime.originalStringBytes(l);
      await this.category(w, bytes);
      return 0;
    }
    throw new Error('Text resource bytes must be supplied by their JS owner');
  }
  async input(bytes, fn) {
    if (typeof this.runtime.originalInput !== 'function')
      throw new Error('Text pointer input requires an explicit original oracle adapter');
    return this.runtime.originalInput(bytes, fn);
  }
  async endPosition() {
    return this.parser.cachedEnd.slice();
  }
  async drawArea() {
    this.parser.parse();
    let width = 0,
      height = 0;
    for (const r of this.parser.rows) {
      if (!textVisible(r)) continue;
      const right = (r[4] + r[6]) >>> 0,
        bottom = (r[5] + r[7]) >>> 0;
      if (right > width) width = right;
      if (bottom > height) height = bottom;
    }
    return [width | 0, height | 0];
  }
  records() {
    return this.parser.bytes();
  }
  dirty() {
    return this.damage.slice();
  }
  clearDirty() {
    this.damage = [0, 0, 0, 0];
  }
  frame() {
    if (!this.pixels) throw new Error('Text writer has no configured bitmap');
    return { ...this.pixels, rgba: this.pixels.rgba.slice() };
  }
  snapshot() {
    return structuredClone({
      pointer: this.pointer,
      mode: this.mode,
      config: this.config,
      parser: this.parser.snapshot(),
      pixels: this.pixels,
      damage: this.damage,
      speedValue: this.speedValue,
      maximumTime: this.maximumTime,
      lastFrame: this.lastFrame,
      baseTime: this.baseTime,
      baseFrame: this.baseFrame,
      completePixels: this.completePixels,
      imageFont: this.imageFont,
      decodedFonts: this.decodedFonts,
      fontImages: [...this.fontImages],
      categories: [...this.categories],
    });
  }
  restore(s) {
    for (const k of [
      'config',
      'pixels',
      'damage',
      'speedValue',
      'maximumTime',
      'lastFrame',
      'baseTime',
      'baseFrame',
      'completePixels',
      'imageFont',
      'decodedFonts',
    ])
      this[k] = structuredClone(s[k]);
    this.parser.restore(s.parser);
    this.fontImages = new Map(s.fontImages);
    this.categories = new Map(s.categories);
    const images = {
      source: this.imageFont,
      decoded: this.decodedFonts,
      map: this.fontImages,
      frames: new WeakSet(),
    };
    for (const frame of [...(this.decodedFonts ?? []), ...this.fontImages.values()])
      if (frame && typeof frame === 'object') images.frames.add(frame);
    ownedImageFonts.set(this, images);
  }
  async close() {
    ownedWriters.delete(this);
    ownedImageFonts.delete(this);
    this.runtime.writers.delete(this.pointer);
  }
}
export class JSNVTextWriter extends JSTextWriter {
  constructor(runtime, state) {
    super(runtime, state);
    this.main = [];
    this.sub = [];
    this.nextReset = false;
    this.pendingCR = false;
    this.crCount = this.nv8FullCRScan ? 1 : 0;
  }
  get nv8FullCRScan() {
    const { text } = nativeABI(this.runtime.profile);
    return (
      this.mode === 'nv8' &&
      (Boolean(text.utf8CrBreaksLine) || text.resourceMessages.maxOperation >= 20)
    );
  }
  sections(secondary = false) {
    return (secondary ? this.sub : this.main).map((s) => ({ ...s, parser: s.parser }));
  }
  defaultConfig() {
    if (!this.config) throw new Error('NV text has no configuration');
    return this.config.slice();
  }
  current(secondary = false) {
    return (secondary ? this.sub : this.main).at(-1)?.parser;
  }
  get configView() {
    return new DataView(this.config.buffer);
  }
  get innerMode() {
    return this.mode === 'nv8' ? 'utf8' : 'cp932';
  }
  get parserSize() {
    return nativeABI(this.runtime.profile).layouts.textCores[this.innerMode].configSize;
  }
  get subEnabled() {
    const at = 24 + this.parserSize,
      v = this.configView;
    return (
      v.getInt32(at, true) < v.getInt32(at + 8, true) &&
      v.getInt32(at + 4, true) < v.getInt32(at + 12, true)
    );
  }
  resetClock() {
    this.maximumTime = this.lastFrame = this.baseTime = this.baseFrame = 0;
  }
  async configure(config) {
    if (config.length !== this.bindings.configSize)
      throw new Error('NV configuration size differs');
    await this.runtime.glyphs.prepareConfiguration(
      this.runtime.profile,
      this.innerMode,
      config.slice(24, 24 + this.parserSize),
    );
    await this.runtime.glyphs.prepareConfiguration(
      this.runtime.profile,
      this.innerMode,
      config.slice(24 + this.parserSize + 16),
    );
    this.config = config.slice();
    const v = this.configView,
      w = v.getUint32(0, true),
      h = v.getUint32(4, true);
    this.pixels = { width: w, height: h, rgba: new Uint8ClampedArray(w * h * 4) };
    this.resetClock();
    if (this.nv8FullCRScan) {
      this.pendingCR = false;
      this.crCount = 1;
    }
    for (const s of [...this.main, ...(this.subEnabled ? this.sub : [])]) s.parser.reflow();
    this.damage = [0, 0, w, h];
    return this.config.slice();
  }
  async section() {
    const empty = this.main.length === 0,
      last = this.main.at(-1),
      x = last?.x ?? 0,
      y = last ? last.y + last.parser.highest + last.parser.c(24) : 0;
    for (const [secondary, offset] of [
      [false, 24],
      ...(this.subEnabled ? [[true, 24 + this.parserSize + 16]] : []),
    ]) {
      const cfg = this.config.slice(offset, offset + this.parserSize),
        v = new DataView(cfg.buffer);
      if (secondary) {
        v.setUint32(64, 0, true);
        v.setUint32(72, 0, true);
      }
      if (!empty) v.setUint32(68, 0, true);
      const parser = this.newParser(cfg);
      parser.dirty = true;
      (secondary ? this.sub : this.main).push({ x, y, parser });
    }
    this.parser = this.main.at(-1).parser;
    this.resetClock();
    this.nextReset = true;
    this.pendingCR = false;
    this.crCount = this.nv8FullCRScan ? 1 : 0;
  }
  async append(text, options = null) {
    if (this.innerMode === 'utf8')
      return this.appendEncoded(new TextEncoder().encode(String(text)), [], options);
    const { encodeCP932 } = await import('../kcs/strings.mjs');
    return this.appendEncoded(encodeCP932(String(text)), [], options);
  }
  async appendEncoded(bytes, displaySpans = [], options = null) {
    const p = this.current();
    if (!p) return '';
    const raw = bytes.subarray(0, bytes.includes(0) ? bytes.indexOf(0) : bytes.length);
    const hook = this.runtime.textHook;
    let translated = null;
    if (options?.utf8Bytes) {
      let decoded = utf8Decoder.decode(raw);
      if (!options.translated && hook?.hasTextRules && decoded.length) {
        const textSource = options.textSource ?? null;
        const resolved =
          textSource?.kind === 0x21
            ? hook.resolveSpeaker(decoded, textSource)
            : hook.resolveText(decoded, textSource);
        if (resolved !== null) decoded = resolved;
      }
      if (this.innerMode === 'utf8') {
        bytes = utf8Encoder.encode(decoded);
        displaySpans = [];
      } else {
        translated = decoded;
      }
    } else if (!options?.translated && hook?.hasTextRules && raw.length) {
      const pairPolicy = narrowPairPolicy(
        this.runtime.narrowEncoding,
        nativeABI(this.runtime.profile).text.characterLengthPairs,
      );
      const resolved = resolveHookWithProvenance(
        hook,
        raw,
        this.innerMode === 'utf8',
        this.runtime.narrowEncoding,
        this.runtime.textCharacterMap,
        displaySpans,
        pairPolicy,
        options,
        false,
      );
      if (resolved !== null) {
        if (this.innerMode === 'utf8') {
          bytes = utf8Encoder.encode(resolved);
          displaySpans = [];
        } else {
          translated = resolved;
        }
      }
    }
    if (this.nv8FullCRScan) {
      let length = 0;
      while (length < bytes.length && bytes[length] !== 0) length++;
      for (let i = 0; i + 2 <= length; ) {
        if (bytes[i] === 92 && (bytes[i + 1] === 114 || bytes[i + 1] === 82)) {
          this.crCount++;
          this.pendingCR = true;
          i += 2;
        } else i++;
      }
      if (length > 0) p.append(bytes, displaySpans);
      return '';
    }
    if (translated !== null) {
      let count = 0;
      while (
        translated.charCodeAt(count * 2) === 92 &&
        (translated.charCodeAt(count * 2 + 1) === 114 ||
          translated.charCodeAt(count * 2 + 1) === 82)
      )
        count++;
      if (count) {
        this.pendingCR = true;
        this.crCount = count;
        translated = translated.slice((count - 1) * 2);
      }
      p.appendUnicodeText(translated);
      return '';
    }
    let count = 0;
    while (bytes[count * 2] === 92 && (bytes[count * 2 + 1] === 114 || bytes[count * 2 + 1] === 82))
      count++;
    if (count) {
      this.pendingCR = true;
      this.crCount = count;
      bytes = bytes.subarray((count - 1) * 2);
      displaySpans = sliceDisplayTextSpans(
        displaySpans,
        (count - 1) * 2,
        (count - 1) * 2 + bytes.length,
      );
    }
    p.append(bytes, displaySpans);
    return '';
  }
  async appendSecondary(text, options = null) {
    if (this.innerMode === 'utf8')
      return this.appendSecondaryEncoded(new TextEncoder().encode(String(text)), [], options);
    const { encodeCP932 } = await import('../kcs/strings.mjs');
    return this.appendSecondaryEncoded(encodeCP932(String(text)), [], options);
  }
  async appendSecondaryEncoded(bytes, displaySpans = [], options = null) {
    const p = this.current(true);
    if (!p) return;
    if (this.pendingCR) {
      for (let i = 0; i < this.crCount; i++) {
        this.current()?.append(Uint8Array.of(92, 110));
        p.append(Uint8Array.of(92, 110));
      }
      this.pendingCR = false;
      this.crCount = this.nv8FullCRScan ? 1 : 0;
    }
    const raw = bytes.subarray(0, bytes.includes(0) ? bytes.indexOf(0) : bytes.length);
    const hook = this.runtime.textHook;
    if (options?.utf8Bytes) {
      let decoded = utf8Decoder.decode(raw);
      if (!options.translated && hook?.hasTextRules && decoded.length) {
        const resolved = hook.resolveSpeaker(decoded, options.textSource ?? null);
        if (resolved !== null) decoded = resolved;
      }
      if (this.innerMode === 'utf8') p.append(utf8Encoder.encode(decoded), []);
      else p.appendUnicodeText(decoded);
      return;
    }
    if (!options?.translated && hook?.hasTextRules && raw.length) {
      const pairPolicy = narrowPairPolicy(
        this.runtime.narrowEncoding,
        nativeABI(this.runtime.profile).text.characterLengthPairs,
      );
      const resolved = resolveHookWithProvenance(
        hook,
        raw,
        this.innerMode === 'utf8',
        this.runtime.narrowEncoding,
        this.runtime.textCharacterMap,
        displaySpans,
        pairPolicy,
        options,
        true,
      );
      if (resolved !== null) {
        if (this.innerMode === 'utf8') p.append(utf8Encoder.encode(resolved), []);
        else p.appendUnicodeText(resolved);
        return;
      }
    }
    p.append(bytes, displaySpans);
  }
  async clear() {
    this.main = [];
    if (this.config && this.subEnabled) this.sub = [];
    this.resetClock();
    this.nextReset = false;
    this.pendingCR = false;
    this.crCount = this.nv8FullCRScan ? 1 : 0;
    if (this.pixels) this.pixels.rgba.fill(0);
  }
  async parse() {
    for (const s of [...this.main, ...this.sub]) s.parser.parse();
  }
  async mark() {
    this.current()?.mark();
  }
  async remaining() {
    const p = this.current();
    return !p ? 0 : p.dirty ? -1 : p.rows.filter((r) => textVisible(r) && !r[15]).length;
  }
  async endPosition() {
    const s = this.main.at(-1);
    if (!s)
      return nativeABI(this.runtime.profile).text.nvEndPositionRequiresSection ? null : [0, 0];
    const v = this.configView;
    return [
      s.parser.cachedEnd[0] + s.x + v.getInt32(8, true),
      s.parser.cachedEnd[1] + s.y + v.getInt32(12, true),
    ];
  }
  rasterNV(record, section, secondary) {
    const main = this.current();
    if (!main || !this.pixels) return;
    const parser = section.parser,
      mainFont = main.font(record),
      context = {
        glyphs: parser.glyphs,
        narrowEncoding: parser.narrowEncoding,
        textHook: parser.textHook,
        character: (r) => parser.character(r),
        font: (r) => ({ ...parser.font(r), weight: mainFont.weight, fixed: mainFont.fixed }),
      },
      shape = this.shape(context, record);
    if (!shape) return;
    const at = secondary ? 24 + this.parserSize : 8,
      v = this.configView,
      x = record[4] + section.x + v.getInt32(at, true),
      y = record[5] + section.y + v.getInt32(at + 4, true);
    compositeTextGlyph(this.pixels, shape, x, y);
    this.touch([x, y, x + shape.width, y + shape.height]);
  }
  async draw(frame, page = -1) {
    frame >>>= 0;
    page |= 0;
    let done = true;
    if (this.nextReset) {
      this.maximumTime = this.lastFrame = 0;
      this.nextReset = false;
    }
    for (const [secondary, list] of [
      [false, this.main],
      ...(this.config && this.subEnabled ? [[true, this.sub]] : []),
    ]) {
      const s = list.at(-1);
      if (!s) continue;
      s.parser.parse();
      const elapsed = Math.floor(
        (Math.imul(this.speedValue, (frame - this.baseFrame) >>> 0) >>> 0) / 10,
      );
      let pages = 0,
        early = false,
        complete = true;
      for (const r of s.parser.rows) {
        if (!textVisible(r)) {
          if (r[1] === 65535 && page !== -1 && page < ++pages) {
            early = true;
            break;
          }
        } else if ((r[11] - this.baseTime) >>> 0 <= elapsed || frame === 0xffffffff) {
          if (!r[15]) {
            this.rasterNV(r, s, secondary);
            r[15] = 1;
          }
          this.maximumTime = Math.max(this.maximumTime, r[11] >>> 0);
        } else complete = false;
      }
      if (!early) this.lastFrame = frame;
      done = complete && done;
    }
    return done;
  }
  async erase() {
    this.pixels?.rgba.fill(0);
  }
  async repaintNV(all) {
    for (const [secondary, list] of [
      [false, this.main],
      ...(this.config && this.subEnabled ? [[true, this.sub]] : []),
    ])
      for (const s of list)
        for (const r of s.parser.rows)
          if (all ? textVisible(r) : r[15] === 1) {
            this.rasterNV(r, s, secondary);
            if (all) r[15] = 1;
          }
  }
  async redraw() {
    return this.repaintNV(true);
  }
  async reflow() {
    return this.repaintNV(false);
  }
  records() {
    return join([...this.main, ...this.sub].map((s) => s.parser.bytes()));
  }
  snapshot() {
    return {
      ...super.snapshot(),
      nextReset: this.nextReset,
      pendingCR: this.pendingCR,
      crCount: this.crCount,
      main: this.main.map((s) => ({ ...s, parser: s.parser.snapshot() })),
      sub: this.sub.map((s) => ({ ...s, parser: s.parser.snapshot() })),
    };
  }
  restore(s) {
    super.restore(s);
    this.nextReset = s.nextReset;
    this.pendingCR = s.pendingCR;
    this.crCount = s.crCount;
    for (const key of ['main', 'sub'])
      this[key] = s[key].map((section) => {
        const parser = this.newParser();
        parser.restore(section.parser);
        return { ...section, parser };
      });
    this.parser = this.main.at(-1)?.parser ?? this.parser;
  }
}

const publicationMethods = [JSTextRuntime, JSTextWriter, NativeTextParser].map((type) => [
  type.prototype,
  Object.entries(Object.getOwnPropertyDescriptors(type.prototype)).filter(
    ([key, descriptor]) => key !== 'constructor' && typeof descriptor.value === 'function',
  ),
]);
function ordinaryPublicationObject(value, index) {
  const [prototype, methods] = publicationMethods[index];
  return (
    Object.getPrototypeOf(value) === prototype &&
    methods.every(
      ([key, descriptor]) =>
        !Object.hasOwn(value, key) &&
        Object.getOwnPropertyDescriptor(prototype, key)?.value === descriptor.value,
    )
  );
}
// Only empty STRING clears can defer publication. Loaded image-font records
// remain unused in this region; first loads/replacements and nonempty raster
// consumption keep their complete message order.
export function nativeTextPublicationWriter(writer, config) {
  if (
    !ownedWriters.has(writer) ||
    !ordinaryPublicationObject(writer, 1) ||
    !ordinaryPublicationObject(writer.runtime, 0) ||
    !ordinaryPublicationObject(writer.parser, 2) ||
    writer.runtime.writers.get(writer.pointer) !== writer ||
    writer.mode === 'nv' ||
    writer.mode === 'nv8' ||
    !writer.pixels ||
    !nativePublicationPixels(writer.pixels.rgba) ||
    writer.pixels.rgba.length !== writer.pixels.width * writer.pixels.height * 4
  )
    return false;
  const images = ownedImageFonts.get(writer),
    source = Object.getOwnPropertyDescriptor(writer, 'imageFont'),
    decoded = Object.getOwnPropertyDescriptor(writer, 'decodedFonts'),
    map = Object.getOwnPropertyDescriptor(writer, 'fontImages');
  if (
    !images ||
    (source && !Object.hasOwn(source, 'value')) ||
    (decoded && !Object.hasOwn(decoded, 'value')) ||
    images.source !== source?.value ||
    images.decoded !== decoded?.value ||
    images.map !== map?.value ||
    Object.getPrototypeOf(map.value) !== Map.prototype ||
    ['get', 'set', 'values'].some((key) => Object.hasOwn(map.value, key))
  )
    return false;
  for (const frame of Reflect.apply(Map.prototype.values, map.value, []))
    if (frame !== null && typeof frame !== 'number' && !images.frames.has(frame)) return false;
  if (!(config instanceof Uint8Array) || config.length !== writer.parser.config.length)
    return false;
  const dimensions = new DataView(config.buffer, config.byteOffset, config.byteLength);
  if (
    dimensions.getInt32(4, true) !== writer.pixels.width ||
    dimensions.getInt32(8, true) !== writer.pixels.height
  )
    return false;
  return nativeTextFontPublication(writer.runtime.glyphs, writer.parser, config);
}
