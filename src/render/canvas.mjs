// SPDX-License-Identifier: MPL-2.0
import { readFontNames, readFontNamesFromFile } from '../formats/font.mjs';
export class CanvasRenderer {
  constructor(canvas, images) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { alpha: false });
    this.images = images;
    this.frames = new WeakMap();
    this.fonts = new Map();
    this.loadedFaces = new Set();
    this.fontFaces = new Set();
    this.fontMetadata = [];
    this.pendingFonts = new Map();
    this._base = null;
    this._baseContext = null;
    this._buffer = null;
    this._ctx = null;
    this._direct = false;
  }
  get directContext() {
    return this.context;
  }
  setDirect(enabled) {
    this._direct = Boolean(enabled) && Boolean(this.context);
  }
  get base() {
    return (this._base ??= new OffscreenCanvas(this.canvas.width, this.canvas.height));
  }
  set base(value) {
    this._base = value;
  }
  get baseContext() {
    return (this._baseContext ??= this.base.getContext('2d'));
  }
  set baseContext(value) {
    this._baseContext = value;
  }
  get buffer() {
    return (this._buffer ??= new OffscreenCanvas(this.canvas.width, this.canvas.height));
  }
  set buffer(value) {
    this._buffer = value;
  }
  get ctx() {
    return (this._ctx ??= this.buffer.getContext('2d'));
  }
  set ctx(value) {
    this._ctx = value;
  }
  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
    if (this._base) {
      this._base.width = width;
      this._base.height = height;
    }
    if (this._buffer) {
      this._buffer.width = width;
      this._buffer.height = height;
    }
  }
  frameCanvas(frame) {
    if (!this.frames.has(frame)) {
      const c = new OffscreenCanvas(frame.width, frame.height);
      if (frame.width && frame.height)
        c.getContext('2d').putImageData(
          new ImageData(new Uint8ClampedArray(frame.rgba), frame.width, frame.height),
          0,
          0,
        );
      this.frames.set(frame, c);
    }
    return this.frames.get(frame);
  }
  snapshotBase() {
    this.baseContext.clearRect(0, 0, this.base.width, this.base.height);
    this.baseContext.drawImage(this.canvas, 0, 0);
  }
  clearBase() {
    this.baseContext.clearRect(0, 0, this.base.width, this.base.height);
  }
  begin(context = this.ctx) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#000';
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  }
  present() {
    if (this._direct) {
      this._direct = false;
      return;
    }
    this.context.drawImage(this.buffer, 0, 0);
  }
  async image(name, id, x, y, alpha = 1, options = {}) {
    const frame = await this.images.frame(name, id),
      ctx = options.context || this.ctx;
    if (!frame.width || !frame.height) return frame;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    ctx.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
    if (options.filter) ctx.filter = options.filter;
    ctx.drawImage(
      this.frameCanvas(frame),
      options.flipX ? -(options.width || frame.width) : 0,
      options.flipY ? -(options.height || frame.height) : 0,
      options.width || frame.width,
      options.height || frame.height,
    );
    ctx.restore();
    return frame;
  }
  async fes(players, overlay = false, context = this.ctx) {
    if (!overlay) {
      context.reset();
      context.fillStyle = '#000';
      context.fillRect(0, 0, context.canvas.width, context.canvas.height);
      context.drawImage(this.base, 0, 0);
    }
    const drawImage = (name, id, x, y, alpha = 1, options = {}) =>
      this.image(name, id, x, y, alpha, { ...options, context });
    const text = (value, x, y, width, style = {}) => this.text(value, x, y, width, style, context);
    const draws = [];
    for (const player of Array.isArray(players) ? players : [players])
      for (const s of player.instances)
        for (const o of s.objects) {
          const at = s.placement(o);
          if (!o.disp || !at.shown || at.alpha <= 0) continue;
          const plane = s.plane(o);
          draws.push({
            player,
            s,
            o,
            at,
            pri: o.plane && plane ? plane.pri : o.pri,
            sub: o.plane ? o.pri : -Infinity,
          });
        }
    draws.sort((a, b) => a.pri - b.pri || a.sub - b.sub);
    for (const { player, s, o, at } of draws) {
      const ctx = context;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, at.alpha / 255));
      if (o.rotation) {
        ctx.translate(at.x, at.y);
        ctx.rotate((o.rotation * Math.PI) / 180);
        ctx.translate(-at.x, -at.y);
      }
      if (o.type === 'STRING8')
        text(
          o.text.slice(0, o.reveal(player.frameCount)),
          at.x,
          at.y,
          o.areaWidth || context.canvas.width - at.x,
          o.style,
        );
      else if (o.type === 'DIFIMAGE') await player.host.drawFace?.(o, ctx, at);
      else if (o.type === 'LOGSTRING8') {
        for (let i = 0; i < o.count; i++) {
          const entry = player.host.log?.[o.top + i];
          if (!entry) continue;
          const area = player.picture(o.areaFile)?.frame((o.areaID || 0) + i);
          text(
            entry.text,
            area?.offsetX ?? at.x,
            area?.offsetY ?? at.y + i * 155,
            area?.width || 802,
            { ...o.style, color: o.highlighted[i] ? [255, 192, 128] : o.style.color },
          );
        }
      } else if (o.type === 'SAVEPANEL' && o.file) {
        const image = player.picture(o.file);
        for (const id of o.shownIDs.toSorted((a, b) => a - b)) {
          const f = image?.frame(id);
          if (!f) continue;
          const info = player.host.saveInfo?.(o.slot);
          if (o.simage[id] && info?.thumbnail) {
            const thumb = await this.thumbnail(info.thumbnail);
            ctx.drawImage(thumb, at.x + f.offsetX, at.y + f.offsetY, ...o.simage[id]);
          } else await drawImage(player.expand(o.file), id, at.x + f.offsetX, at.y + f.offsetY);
        }
      } else if (['SLIDER', 'SCROLL2'].includes(o.type) && o.file) {
        const k = player.knob(s, o);
        if (k) {
          if (o.type === 'SLIDER')
            await drawImage(
              player.expand(o.file),
              player.dragging?.o === o ? 3 : player.focused?.o === o ? 2 : o.enable ? 0 : 1,
              k.x,
              k.y,
            );
          else {
            const top = player.picture(o.file)?.frame(1),
              bottom = player.picture(o.file)?.frame(2);
            await drawImage(player.expand(o.file), 1, k.x, k.y);
            await drawImage(player.expand(o.file), 0, k.x, k.y + (top?.height || 0), 1, {
              width: k.w,
              height: Math.max(1, k.h - (top?.height || 0) - (bottom?.height || 0)),
            });
            await drawImage(player.expand(o.file), 2, k.x, k.y + k.h - (bottom?.height || 0));
          }
        }
      } else if (o.color !== undefined && o.width > 0) {
        const a = ['CPLANE', 'CIMAGE'].includes(o.type) ? 255 : o.color >>> 24;
        ctx.fillStyle = `rgba(${(o.color >>> 16) & 255},${(o.color >>> 8) & 255},${o.color & 255},${a / 255})`;
        ctx.fillRect(at.x, at.y, o.width, o.height);
      } else if (o.file && player.picture(o.file)) {
        const image = player.picture(o.file),
          f = image.frame(o.currentID) || (!o.ids.length ? image.frames[0] : null);
        if (f)
          await drawImage(player.expand(o.file), f.id, at.x + f.offsetX, at.y + f.offsetY, 1, {
            width: f.width * o.scaleX,
            height: f.height * o.scaleY,
          });
      }
      ctx.restore();
    }
  }
  text(text, x, y, maxWidth, style = {}, context = this.ctx) {
    const ctx = context,
      size = style.size || 26,
      family = this.fonts.get(style.font?.toLowerCase()) || this.defaultFont || 'sans-serif';
    ctx.save();
    ctx.font = `${size}px "${family}"`;
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.fillStyle = `rgb(${(style.color || [255, 255, 255]).join(',')})`;
    ctx.strokeStyle = `rgb(${(style.edge || [0, 0, 0]).join(',')})`;
    ctx.lineWidth = style.outline ?? 2;
    const words = text.match(/[A-Za-z0-9'’.,!?;:()-]+|[^\n]|\n/g) || [];
    let line = '',
      atY = y;
    const draw = () => {
      if (ctx.lineWidth) ctx.strokeText(line, x, atY);
      ctx.fillText(line, x, atY);
      line = '';
      atY += size * 1.35;
    };
    for (const word of words) {
      if (word === '\n') {
        draw();
        continue;
      }
      if (line && ctx.measureText(line + word).width > maxWidth) draw();
      line += word;
    }
    draw();
    ctx.restore();
    return atY;
  }
  async thumbnail(data) {
    this.thumbs ||= new Map();
    if (!this.thumbs.has(data))
      this.thumbs.set(data, createImageBitmap(await (await fetch(data)).blob()));
    return this.thumbs.get(data);
  }
  async loadFonts(game) {
    const preferred = game.overlayFontName;
    const names = [
      ...new Set([...game.names('ttf'), ...game.names('otf'), ...(preferred ? [preferred] : [])]),
    ];
    if (!names.length) return;
    const entries = await Promise.all(
      names.map(async (name) => {
        const selected = preferred && name.toLowerCase() === preferred.toLowerCase();
        const hit =
          selected && typeof game.overlayFontFile === 'function'
            ? game.overlayFontFile()
            : typeof game.lookup === 'function'
              ? game.lookup(name)
              : null;
        const metadata =
          hit?.file && typeof hit.file.read === 'function'
            ? await readFontNamesFromFile(hit.file, hit.offset, hit.size)
            : readFontNames(await game.require(name));
        return {
          name,
          metadata,
          read:
            selected && hit ? () => hit.file.read(hit.offset, hit.size) : () => game.require(name),
        };
      }),
    );
    for (const { name, metadata, read } of entries) {
      const family = `cat_${name.replace(/[^\w]/g, '_')}`;
      this.pendingFonts.set(family, {
        game,
        name,
        family,
        weight: String(metadata.weight),
        promise: null,
        read,
      });
      this.fontMetadata.push(metadata);
      this.fonts.set(name.toLowerCase(), family);
      for (const face of metadata.names) {
        this.fonts.set(face.toLowerCase(), family);
        this.loadedFaces.add(face.toLowerCase());
      }
      if (!this.defaultFont || /gothic|goth|noto|sans/i.test(name)) this.defaultFont = family;
    }
    if (preferred) this.defaultFont = this.fonts.get(preferred.toLowerCase());
  }
  async ensureFontLoaded(nameOrFamily) {
    if (!nameOrFamily || typeof FontFace === 'undefined') return;
    const family = this.pendingFonts.has(nameOrFamily)
      ? nameOrFamily
      : this.fonts.get(String(nameOrFamily).toLowerCase());
    if (!family) return;
    const entry = this.pendingFonts.get(family);
    if (!entry) return;
    entry.promise ??= (async () => {
      const bytes = await entry.read(),
        font = new FontFace(entry.family, bytes, { weight: entry.weight });
      await font.load();
      document.fonts.add(font);
      this.fontFaces.add(font);
      this.pendingFonts.delete(family);
    })().catch((error) => {
      entry.promise = null;
      throw error;
    });
    await entry.promise;
  }
  async ensureAllFontsLoaded() {
    if (!this.pendingFonts.size || typeof FontFace === 'undefined') return;
    await Promise.all([...this.pendingFonts.keys()].map((family) => this.ensureFontLoaded(family)));
  }
  fontAvailable(name) {
    return this.loadedFaces.has(name.toLowerCase());
  }
  nativeFontFamilies(language) {
    return this.fontMetadata.flatMap((font) => {
      const name = (id) => {
        const records = font.records.filter((row) => row.id === id);
        return (
          records.find((row) => row.platform === 3 && row.language === language)?.text ??
          records.find((row) => row.platform === 3 && row.language === 0x409)?.text ??
          records[0]?.text
        );
      };
      const face = name(1) ?? name(16);
      return face
        ? [
            {
              ...font.windows,
              face,
              fullName: name(4) ?? face,
              style: name(2) ?? name(17),
              weight: font.weight,
            },
          ]
        : [];
    });
  }
  async dispose() {
    for (const face of this.fontFaces) document.fonts.delete(face);
    this.fontFaces.clear();
    this.pendingFonts.clear();
    this.fontMetadata.length = 0;
    this.fonts.clear();
    this.loadedFaces.clear();
    this.frames = new WeakMap();
    for (const thumbnail of this.thumbs?.values() || []) (await thumbnail).close();
    this.thumbs?.clear();
    this.base.width = this.base.height = this.buffer.width = this.buffer.height = 0;
  }
}
