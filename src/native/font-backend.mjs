// SPDX-License-Identifier: MPL-2.0
import { nativeABI } from './abi/index.mjs';
import { NativeTextParser } from './text-parser.mjs';
import { nativeCategoryFilename, readNativeResource } from './resource-file.mjs';
import { CanvasTextGlyphs } from '../render/native-text.mjs';
import { decodeNarrowUnit, normalizeNarrowEncoding } from './data-text.mjs';
const pending = new Map(),
  verifiedAdvance = new WeakMap(),
  rasterOwners = new WeakMap(),
  readySources = new WeakMap();

function ordinaryMethods(owner, prototype, methods) {
  return (
    Object.getPrototypeOf(owner) === prototype &&
    methods.every(
      ([key, value]) =>
        !Object.hasOwn(owner, key) &&
        Object.getOwnPropertyDescriptor(prototype, key)?.value === value,
    )
  );
}

// A publication transaction must not cross a font read, provider callback or
// replaced WASM export. Read descriptors without invoking unknown accessors.
export function nativeTextFontPublication(owner, parser, config) {
  if (!ordinaryMethods(owner, NativeTextFonts.prototype, fontMethods)) return false;
  const ready = readySources.get(owner),
    module = Object.getOwnPropertyDescriptor(owner, 'module')?.value,
    source = Object.getOwnPropertyDescriptor(owner, 'source')?.value,
    verified = verifiedAdvance.get(module);
  if (
    !ready ||
    ready.module !== module ||
    ready.source !== source ||
    !verified ||
    !ordinaryMethods(source, CanvasTextGlyphs.prototype, canvasMethods) ||
    Object.getPrototypeOf(owner.fonts) !== Map.prototype ||
    !['advance', 'glyph', 'malloc', 'free'].every(
      (key) =>
        Object.getOwnPropertyDescriptor(module, verified[key + 'Name'])?.value === verified[key],
    )
  )
    return false;
  for (const bytes of [parser.config, config]) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== parser.config.length) return false;
    const font = Reflect.apply(
        parserFont,
        {
          profile: parser.profile,
          utf8: parser.utf8,
          narrowEncoding: parser.narrowEncoding,
          textCharacterMap: parser.textCharacterMap,
          textHook: parser.textHook,
          config: bytes,
        },
        [new Int32Array(22)],
      ),
      record = owner.fonts.get(font.face || 'default.ttf');
    if (
      !font.backend ||
      !record ||
      !owner.ownedFonts.has(record) ||
      !Object.getOwnPropertyDescriptor(record, 'face')?.value
    )
      return false;
  }
  return true;
}

// Only ordinary owned native glyphs can enter the pure raster cache. Keep
// provider checks as descriptors so checking an accessor never invokes it.
export function nativeGlyphRasterCache(owner, glyph) {
  const state = rasterOwners.get(owner),
    source = state?.glyphs.get(glyph);
  if (!source) return null;
  const provider =
      Object.getOwnPropertyDescriptor(owner, 'glyphNative') ??
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(owner), 'glyphNative'),
    module = Object.getOwnPropertyDescriptor(owner, 'module')?.value;
  if (source.module !== module || provider?.value !== ordinaryGlyphNative) return null;
  const verified = verifiedAdvance.get(module);
  if (
    !verified ||
    Object.getOwnPropertyDescriptor(module, '_cs2_font_advance')?.value !== verified.advance ||
    Object.getOwnPropertyDescriptor(module, '_cs2_font_glyph')?.value !== verified.glyph
  )
    return null;
  return state.cache;
}
export function loadNativeFreeType(version) {
  const filename = version === '2.4.8' ? 'native_freetype_248.mjs' : 'native_freetype.mjs';
  if (!pending.has(filename))
    pending.set(
      filename,
      (async () => {
        let module;
        try {
          module = await import(new URL('../../vendor/' + filename, import.meta.url));
        } catch (error) {
          if (typeof document !== 'undefined' || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
          module = await import(
            new URL('../../.local/vendor/freetype/' + filename, import.meta.url)
          );
        }
        const backend = await module.default();
        // Resolve a generated lazy export through the reviewed no-face early
        // return. No font size, charmap or glyph slot exists at this point.
        backend._cs2_font_advance(0, 0, 0);
        backend._cs2_font_glyph(0, 0, 0, 0);
        const empty = backend._malloc(0);
        backend._free(empty);
        verifiedAdvance.set(backend, {
          advance: backend._cs2_font_advance,
          glyph: backend._cs2_font_glyph,
          malloc: backend._malloc,
          free: backend._free,
          advanceName: '_cs2_font_advance',
          glyphName: '_cs2_font_glyph',
          mallocName: '_malloc',
          freeName: '_free',
        });
        return backend;
      })().catch((error) => {
        pending.delete(filename);
        throw error;
      }),
    );
  return pending.get(filename);
}
export class NativeTextFonts {
  constructor(
    source,
    world,
    profile,
    narrowEncoding = world?.narrowEncoding ?? 'cp932',
    textCharacterMap = world?.textCharacterMap,
  ) {
    Object.assign(this, {
      source,
      world,
      profile,
      narrowEncoding: normalizeNarrowEncoding(narrowEncoding),
      textCharacterMap,
    });
    this.fonts = new Map();
    this.glyphs = new Map();
    this.advances = new WeakMap();
    this.ownedFonts = new WeakSet();
  }
  async ready() {
    this.module ??= await loadNativeFreeType(nativeABI(this.profile).text.freeTypeVersion);
    await this.source.ready?.();
    if (ordinaryMethods(this.source, CanvasTextGlyphs.prototype, canvasMethods))
      readySources.set(this, { module: this.module, source: this.source });
  }
  async prepareConfiguration(profile, mode, config) {
    await this.ready();
    const parser = new NativeTextParser({
      profile,
      mode,
      narrowEncoding: this.narrowEncoding,
      textCharacterMap: this.textCharacterMap,
      textHook: this.world?.textHook ?? null,
      glyphs: this,
    });
    parser.config = config;
    const font = parser.font(new Int32Array(22));
    if (!font.backend) {
      await this.source.ensureFont?.(font.face);
      return;
    }
    const key = font.face || 'default.ttf';
    if (!this.fonts.has(key)) {
      let bytes = null;
      if (this.world) {
        const path = nativeCategoryFilename(this.world.game, key, 'font');
        if (path !== null) bytes = await readNativeResource(this.world, path);
      }
      this.open(key, bytes);
    }
    if (!this.fonts.get(key)?.face || this.world?.textHook?.active)
      await this.source.ensureFont?.(font.face);
  }
  open(key, bytes) {
    const m = this.module,
      publish = (record) => {
        this.fonts.set(key, record);
        this.ownedFonts.add(record);
      };
    if (!bytes) {
      publish({ bytes: null, face: 0, input: 0, length: 0 });
      return;
    }
    const input = m._malloc(bytes.length);
    m.HEAPU8.set(bytes, input);
    const face = m._cs2_font_open(input, bytes.length, 0);
    if (!face) {
      m._free(input);
      publish({ bytes: bytes.slice(), face: 0, input: 0, length: 0 });
    } else publish({ bytes: null, face, input, length: bytes.length });
  }
  measure(font, text) {
    return this.source.measure(font, text);
  }
  glyph(font, character) {
    return this.source.glyph(font, character);
  }
  code(code, unicode = false) {
    if (
      unicode ||
      (!this.textCharacterMap && nativeABI(this.profile).text.freeTypeCharacterEncoding !== 'cp932')
    )
      return code & 65535;
    return decodeNarrowUnit(code, this.narrowEncoding, this.textCharacterMap).charCodeAt(0) || 0;
  }
  advance(font, code) {
    const f = this.fonts.get(font.face || 'default.ttf');
    if (!f?.face) return 0;
    const module = this.module,
      call = module._cs2_font_advance,
      face = f.face,
      size = Math.abs(font.height),
      unicode = this.code(code, font.unicode),
      descriptor = Object.getOwnPropertyDescriptor(module, '_cs2_font_advance'),
      glyph = Object.getOwnPropertyDescriptor(module, '_cs2_font_glyph'),
      verified = verifiedAdvance.get(module);
    if (
      !this.ownedFonts.has(f) ||
      descriptor?.value !== call ||
      !verified ||
      verified.advance !== call ||
      glyph?.value !== verified.glyph ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > 0x7fffffff ||
      !Number.isInteger(unicode)
    )
      return Reflect.apply(call, module, [face, size, unicode]);
    let cache = this.advances.get(f);
    if (!cache || cache.module !== module || cache.face !== face) {
      cache = { module, face, values: new Map() };
      this.advances.set(f, cache);
    }
    const key = size + '/' + unicode;
    if (cache.values.has(key)) return cache.values.get(key);
    const value = Reflect.apply(call, module, [face, size, unicode]);
    // The wrapper returns zero for absent glyphs and any size/load failure.
    // Recompute those results so a later successful load is never hidden.
    if (value !== 0) {
      cache.values.set(key, value);
      if (cache.values.size > 4096) cache.values.delete(cache.values.keys().next().value);
    }
    return value;
  }
  glyphNative(font, code) {
    const key = JSON.stringify([font.face, font.height, code, Boolean(font.unicode)]);
    if (this.glyphs.has(key)) return this.glyphs.get(key);
    const f = this.fonts.get(font.face || 'default.ttf'),
      m = this.module;
    let glyph = null;
    if (f?.face) {
      const out = m._malloc(32);
      try {
        if (m._cs2_font_glyph(f.face, Math.abs(font.height), this.code(code, font.unicode), out)) {
          const [width, height, originX, originY, advanceX, pointer, pitch, pixelMode] =
              m.HEAP32.slice(out >>> 2, (out >>> 2) + 8),
            alpha = new Uint8Array(width * height);
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++)
              alpha[y * width + x] =
                pixelMode === 1
                  ? m.HEAPU8[pointer + y * pitch + (x >>> 3)] & (0x80 >>> (x & 7))
                    ? 255
                    : 0
                  : m.HEAPU8[pointer + y * pitch + x];
          glyph = { width, height, originX, originY, advanceX, alpha };
          if (this.ownedFonts.has(f)) {
            let state = rasterOwners.get(this);
            if (!state) {
              state = { glyphs: new WeakMap(), cache: { entries: new Map(), bytes: 0 } };
              rasterOwners.set(this, state);
            }
            state.glyphs.set(glyph, { module: m });
          }
        }
      } finally {
        m._free(out);
      }
    }
    this.glyphs.set(key, glyph);
    while (this.glyphs.size > 4096) this.glyphs.delete(this.glyphs.keys().next().value);
    return glyph;
  }
  snapshot() {
    return [...this.fonts].map(([key, f]) => [
      key,
      f.face ? this.module.HEAPU8.slice(f.input, f.input + f.length) : f.bytes,
    ]);
  }
  restore(state) {
    this.close();
    for (const [key, bytes] of state) this.open(key, bytes);
  }
  close() {
    for (const f of this.fonts.values()) {
      if (f.face) this.module._cs2_font_close(f.face);
      if (f.input) this.module._free(f.input);
    }
    this.fonts.clear();
    this.glyphs.clear();
    this.advances = new WeakMap();
    this.ownedFonts = new WeakSet();
    rasterOwners.delete(this);
    // Closing faces does not undo the already completed module/Canvas readiness.
  }
}
const ordinaryGlyphNative = NativeTextFonts.prototype.glyphNative;
const fontMethods = Object.entries(Object.getOwnPropertyDescriptors(NativeTextFonts.prototype))
    .filter(([key, descriptor]) => key !== 'constructor' && typeof descriptor.value === 'function')
    .map(([key, descriptor]) => [key, descriptor.value]),
  canvasMethods = Object.entries(Object.getOwnPropertyDescriptors(CanvasTextGlyphs.prototype))
    .filter(([key, descriptor]) => key !== 'constructor' && typeof descriptor.value === 'function')
    .map(([key, descriptor]) => [key, descriptor.value]),
  parserFont = NativeTextParser.prototype.font;
