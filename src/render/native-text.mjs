// SPDX-License-Identifier: MPL-2.0
// Canvas supplies glyph masks; the JS parser owns layout and reveal.
// The default is a pinned OFL font; localized content can opt into CJK families.
export const FIXED_TEXT_FAMILY = 'CatSystem2 Noto Sans JP';
export const CJK_TEXT_FALLBACKS = Object.freeze({
  cp932: Object.freeze([]),
  gbk: Object.freeze([
    'Noto Sans CJK SC',
    'Noto Sans SC',
    'Source Han Sans SC',
    'PingFang SC',
    'Hiragino Sans GB',
    'Microsoft YaHei',
    'WenQuanYi Micro Hei',
    FIXED_TEXT_FAMILY,
    'Droid Sans Fallback',
    'sans-serif',
  ]),
  big5: Object.freeze([
    'Noto Sans CJK TC',
    'Noto Sans TC',
    'Source Han Sans TC',
    'PingFang TC',
    'Microsoft JhengHei',
    FIXED_TEXT_FAMILY,
    'Droid Sans Fallback',
    'sans-serif',
  ]),
});
const GENERIC_FAMILIES = new Set(['sans-serif', 'serif', 'monospace', 'system-ui']);
const BASELINE_PROBE_TEXT = 'Hg國鬱直然';
let fixedFontLoading;

function outerBorderSolidOpaque(rgba, width, height) {
  for (let x = 0; x < width; x++)
    if (rgba[x * 4 + 3] !== 255 || rgba[((height - 1) * width + x) * 4 + 3] !== 255) return false;
  for (let y = 1; y < height - 1; y++)
    if (rgba[y * width * 4 + 3] !== 255 || rgba[(y * width + width - 1) * 4 + 3] !== 255)
      return false;
  return true;
}

function captureGlyphMask(glyphs, font, text, metric, size) {
  const left = Math.floor(-metric.actualBoundingBoxLeft),
    right = Math.ceil(metric.actualBoundingBoxRight),
    top = Math.ceil(metric.actualBoundingBoxAscent),
    bottom = Math.ceil(metric.actualBoundingBoxDescent),
    width = Math.max(0, right - left),
    height = Math.max(0, top + bottom);
  if (!width || !height) return { left, top, width, height, alpha: new Uint8Array(0) };
  const pad = Math.min(8, Math.max(2, Math.ceil(size / 8))),
    captureWidth = width + pad * 2,
    captureHeight = height + pad * 2;
  glyphs.canvas.width = captureWidth;
  glyphs.canvas.height = captureHeight;
  glyphs.prepare(font);
  glyphs.ctx.clearRect(0, 0, captureWidth, captureHeight);
  glyphs.ctx.fillStyle = 'white';
  glyphs.ctx.fillText(text, -left + pad, top + pad);
  const rgba = glyphs.ctx.getImageData(0, 0, captureWidth, captureHeight).data;
  let minX = pad,
    maxX = pad + width - 1,
    minY = pad,
    maxY = pad + height - 1;
  if (!outerBorderSolidOpaque(rgba, captureWidth, captureHeight)) {
    for (let yy = 0; yy < captureHeight; yy++)
      for (let xx = 0; xx < captureWidth; xx++) {
        if (yy >= minY && yy <= maxY && xx >= minX && xx <= maxX) continue;
        if (rgba[(yy * captureWidth + xx) * 4 + 3] !== 0) {
          if (xx < minX) minX = xx;
          if (xx > maxX) maxX = xx;
          if (yy < minY) minY = yy;
          if (yy > maxY) maxY = yy;
        }
      }
  }
  const outWidth = maxX - minX + 1,
    outHeight = maxY - minY + 1,
    alpha = new Uint8Array(outWidth * outHeight);
  for (let yy = 0; yy < outHeight; yy++)
    for (let xx = 0; xx < outWidth; xx++)
      alpha[yy * outWidth + xx] = rgba[((minY + yy) * captureWidth + (minX + xx)) * 4 + 3];
  return {
    left: left - (pad - minX),
    top: top + (pad - minY),
    width: outWidth,
    height: outHeight,
    alpha,
  };
}
export class CanvasTextGlyphs {
  /** @param {import('../../types/world.d.ts').CanvasTextGlyphsOptions} [options] */
  constructor({
    family = () => FIXED_TEXT_FAMILY,
    priorityFamilies = () => [],
    fallbackFamilies = () => [],
    ensureFamily = null,
    canvas = () => new OffscreenCanvas(1, 1),
  } = {}) {
    Object.assign(this, {
      family,
      priorityFamilies,
      fallbackFamilies,
      ensureFamily,
      canvasFactory: canvas,
    });
    this.canvas = null;
    this.ctx = null;
    this.cache = new Map();
    this.baselineCache = new Map();
  }
  async ensureFont(face) {
    if (!this.ensureFamily) return;
    for (const priority of this.priorityFamilies(face || '') ?? [])
      await this.ensureFamily(priority);
    await this.ensureFamily(face || '');
    for (const fallback of this.fallbackFamilies(face || '') ?? [])
      await this.ensureFamily(fallback);
  }
  async ready() {
    if (typeof FontFace === 'undefined') return;
    fixedFontLoading ??= (async () => {
      const bytes = await (
        await fetch(new URL('../../third_party/fonts/noto-sans-jp/NotoSansJP.ttf', import.meta.url))
      ).arrayBuffer();
      const face = new FontFace(FIXED_TEXT_FAMILY, bytes, { weight: '100 900' });
      await face.load();
      (globalThis.document?.fonts ?? globalThis.fonts).add(face);
      return face;
    })();
    await fixedFontLoading;
  }
  prepare(font, context) {
    if (!this.ctx) {
      this.canvas = this.canvasFactory();
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
      if (!this.ctx) throw new Error('Native text requires a Canvas2D glyph context');
    }
    context ||= this.ctx;
    if (font.escapement || font.orientation)
      throw new Error('Native text GDI rotated font orientation is not recovered');
    const primary = this.family(font.face || '');
    const priorityRaw = this.priorityFamilies(font.face || '') ?? [];
    const extras = this.fallbackFamilies(font.face || '') ?? [];
    const generic = (family) =>
      typeof family === 'string' && GENERIC_FAMILIES.has(family.toLowerCase());
    const priority = priorityRaw.filter((family) => !generic(family));
    const rawChain = priority.length
      ? [
          ...priority,
          ...(primary ? [primary] : []),
          ...extras.filter((family) => !generic(family)),
          FIXED_TEXT_FAMILY,
          ...extras.filter(generic),
          ...priorityRaw.filter(generic),
          'sans-serif',
        ]
      : primary
        ? [primary, ...extras]
        : [
            ...extras.filter((family) => !generic(family)),
            FIXED_TEXT_FAMILY,
            ...extras.filter(generic),
          ];
    const chain = [];
    for (const item of rawChain)
      if (typeof item === 'string' && item && !chain.includes(item)) chain.push(item);
    if (!chain.length) throw new Error(`Native text font family ${font.face} is unavailable`);
    const size = Math.abs(font.height) || 16;
    const families = chain
      .map((item) => (GENERIC_FAMILIES.has(item.toLowerCase()) ? item : JSON.stringify(item)))
      .join(', ');
    context.font = `${font.italic ? 'italic ' : ''}${font.weight || 400} ${size}px ${families}`;
    context.fontKerning = 'none';
    context.textBaseline = 'alphabetic';
    context.textAlign = 'left';
    return size;
  }
  measure(font, text) {
    const size = this.prepare(font),
      metric = this.ctx.measureText(text),
      ascent = Math.ceil(metric.fontBoundingBoxAscent ?? metric.actualBoundingBoxAscent ?? size),
      descent = Math.ceil(metric.fontBoundingBoxDescent ?? metric.actualBoundingBoxDescent ?? 0);
    return {
      width: Math.round(metric.width),
      height: ascent + descent,
      ascent,
      descent,
      averageWidth: Math.round(this.ctx.measureText('x').width),
      maximumWidth: Math.round(this.ctx.measureText('W').width),
    };
  }
  glyph(font, character) {
    const key = JSON.stringify([font, character]);
    if (this.cache.has(key)) return this.cache.get(key);
    const size = this.prepare(font);
    const metric = this.ctx.measureText(character);
    let emAscent;
    this.ctx.textBaseline = 'top';
    try {
      emAscent =
        metric.actualBoundingBoxAscent - this.ctx.measureText(character).actualBoundingBoxAscent;
    } finally {
      this.ctx.textBaseline = 'alphabetic';
    }
    let resolvedEmAscent;
    if (Number.isFinite(emAscent) && emAscent > 0) {
      const baselineKey = this.ctx.font;
      let probeTop = this.baselineCache.get(baselineKey);
      if (probeTop === undefined) {
        const probe = this.ctx.measureText(BASELINE_PROBE_TEXT);
        if (
          Number.isFinite(probe?.actualBoundingBoxAscent) &&
          Number.isFinite(probe?.actualBoundingBoxDescent) &&
          Number.isFinite(probe?.actualBoundingBoxLeft) &&
          Number.isFinite(probe?.actualBoundingBoxRight)
        ) {
          probeTop = captureGlyphMask(this, font, BASELINE_PROBE_TEXT, probe, size).top;
        } else {
          probeTop = Number.isFinite(probe?.actualBoundingBoxAscent)
            ? Math.ceil(probe.actualBoundingBoxAscent)
            : 0;
        }
        this.baselineCache.set(baselineKey, probeTop);
        if (this.baselineCache.size > 256)
          this.baselineCache.delete(this.baselineCache.keys().next().value);
      }
      resolvedEmAscent = Math.max(Math.trunc(emAscent), probeTop);
    }
    const mask = captureGlyphMask(this, font, character, metric, size);
    const glyph = {
      width: mask.width,
      height: mask.height,
      originX: mask.left,
      originY: mask.top,
      // STRING requests an em height, rather than the full font bounding box.
      // Keep the resolved font-level em ascent consistent across all glyphs on
      // a line so tall characters do not fall back to the larger font ascent
      // and misalign next to shorter neighbors.
      ...(resolvedEmAscent !== undefined ? { emAscent: resolvedEmAscent } : {}),
      advanceX: Math.round(metric.width),
      advanceY: 0,
      alpha: mask.alpha,
    };
    this.cache.set(key, glyph);
    if (this.cache.size > 4096) this.cache.delete(this.cache.keys().next().value);
    return glyph;
  }
}
