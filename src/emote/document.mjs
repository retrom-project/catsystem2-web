// SPDX-License-Identifier: MPL-2.0
import { PSB, readPSB } from '../formats/psb.mjs';
import { boundedCount } from '../binary.mjs';

function pixelCount(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
    throw new Error('E-mote texture dimensions must be positive integers');
  return boundedCount(width * height, 67108864, 'E-mote texture pixels');
}

function textureBytesPerPixel(type) {
  if (type === 'RGBA8') return 4;
  if (type === 'A8L8') return 2;
  if (type === 'A8' || type === 'L8') return 1;
  throw new Error(`Unsupported E-mote texture type ${type}`);
}

const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

// PSB RGBA8 payloads use the DLL's BGRA byte order; A8/L8/A8L8 expand to
// equivalent canonical RGBA once per source (A8 -> white RGB + alpha matches
// D3D9's diffuse-only color stage). StageRenderer owns the resulting upload.
function decodeTexture(psb, data) {
  const bpp = textureBytesPerPixel(data.type),
    count = pixelCount(data.width, data.height) * bpp,
    stored = psb.resource(data.pixel?.resource);
  let pixels = stored;
  if (data.compress && data.compress !== 'RL')
    throw new Error(`Unsupported E-mote texture compression ${data.compress}`);
  if (data.compress === 'RL') {
    pixels = new Uint8Array(count);
    let input = 0,
      output = 0;
    while (output < count) {
      if (input >= stored.length) throw new Error('Truncated E-mote RL texture');
      const marker = stored[input++],
        repeat = Boolean(marker & 128),
        length = (repeat ? (marker & 127) + 3 : marker + 1) * bpp;
      if (output + length > count || input + (repeat ? bpp : length) > stored.length)
        throw new Error('E-mote RL texture bounds');
      if (!repeat) {
        pixels.set(stored.subarray(input, input + length), output);
      } else if (bpp === 4) {
        const b0 = stored[input],
          b1 = stored[input + 1],
          b2 = stored[input + 2],
          b3 = stored[input + 3];
        for (let o = output, end = output + length; o < end; o += 4) {
          pixels[o] = b0;
          pixels[o + 1] = b1;
          pixels[o + 2] = b2;
          pixels[o + 3] = b3;
        }
      } else if (bpp === 2) {
        const b0 = stored[input],
          b1 = stored[input + 1];
        for (let o = output, end = output + length; o < end; o += 2) {
          pixels[o] = b0;
          pixels[o + 1] = b1;
        }
      } else {
        pixels.fill(stored[input], output, output + length);
      }
      input += repeat ? bpp : length;
      output += length;
    }
    if (input !== stored.length) throw new Error('Trailing E-mote RL texture bytes');
  } else {
    if (stored.length !== count) throw new Error('E-mote texture resource size mismatch');
  }
  const width = data.truncated_width ?? data.width,
    height = data.truncated_height ?? data.height;
  pixelCount(width, height);
  if (width > data.width || height > data.height)
    throw new Error('E-mote truncated texture exceeds resource dimensions');
  const rgba = new Uint8Array(width * height * 4),
    sourceStride = data.width * bpp;
  if (littleEndian) {
    const targetWords = new Uint32Array(rgba.buffer);
    if (data.type === 'RGBA8') {
      if ((pixels.byteOffset & 3) === 0 && (sourceStride & 3) === 0) {
        const sourceWords = new Uint32Array(
            pixels.buffer,
            pixels.byteOffset,
            pixels.byteLength >>> 2,
          ),
          wordStride = sourceStride >>> 2;
        for (let y = 0; y < height; y++) {
          for (let x = 0, s = y * wordStride, t = y * width; x < width; x++, s++, t++) {
            const bgra = sourceWords[s];
            targetWords[t] = (bgra & 0xff00ff00) | ((bgra & 0xff) << 16) | ((bgra >>> 16) & 0xff);
          }
        }
      } else {
        const targetStride = width * 4;
        for (let y = 0; y < height; y++) {
          for (
            let x = 0, s = y * sourceStride, t = y * targetStride;
            x < width;
            x++, s += 4, t += 4
          ) {
            rgba[t] = pixels[s + 2];
            rgba[t + 1] = pixels[s + 1];
            rgba[t + 2] = pixels[s];
            rgba[t + 3] = pixels[s + 3];
          }
        }
      }
    } else if (data.type === 'A8') {
      for (let y = 0; y < height; y++)
        for (let x = 0, s = y * sourceStride, t = y * width; x < width; x++, s++, t++)
          targetWords[t] = ((pixels[s] << 24) | 0x00ffffff) >>> 0;
    } else if (data.type === 'L8') {
      for (let y = 0; y < height; y++)
        for (let x = 0, s = y * sourceStride, t = y * width; x < width; x++, s++, t++) {
          const l = pixels[s];
          targetWords[t] = (0xff000000 | (l << 16) | (l << 8) | l) >>> 0;
        }
    } else {
      for (let y = 0; y < height; y++)
        for (let x = 0, s = y * sourceStride, t = y * width; x < width; x++, s += 2, t++) {
          const l = pixels[s],
            a = pixels[s + 1];
          targetWords[t] = ((a << 24) | (l << 16) | (l << 8) | l) >>> 0;
        }
    }
    return { width, height, rgba };
  }
  const sourceView = new DataView(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    targetView = new DataView(rgba.buffer),
    targetStride = width * 4;
  for (let y = 0; y < height; y++)
    for (let x = 0, source = y * sourceStride, target = y * targetStride; x < width; x++) {
      let packed;
      if (data.type === 'RGBA8') {
        const bgra = sourceView.getUint32(source, true);
        packed = (bgra & 0xff00ff00) | ((bgra & 0xff) << 16) | ((bgra >>> 16) & 0xff);
      } else if (data.type === 'A8') {
        packed = ((pixels[source] << 24) | 0x00ffffff) >>> 0;
      } else if (data.type === 'L8') {
        const l = pixels[source];
        packed = (0xff000000 | (l << 16) | (l << 8) | l) >>> 0;
      } else {
        const l = pixels[source],
          a = pixels[source + 1];
        packed = ((a << 24) | (l << 16) | (l << 8) | l) >>> 0;
      }
      targetView.setUint32(target, packed, true);
      source += bpp;
      target += 4;
    }
  return { width, height, rgba };
}

function collectMotionVariables(objects) {
  const entries = [];
  const seen = new Set();
  for (const object of objects.values())
    for (const motion of Object.values(object?.motion ?? {}))
      for (const param of motion?.parameter ?? [])
        if (typeof param?.id === 'string' && param.id && !seen.has(param.id)) {
          seen.add(param.id);
          entries.push([
            param.id,
            { label: param.id, rangeBegin: param.rangeBegin, rangeEnd: param.rangeEnd },
          ]);
        }
  return entries;
}

const readyAtlases = new WeakMap();

function holdPreparedAtlas(document, atlas) {
  if (!atlas) return;
  const list = Array.isArray(atlas) ? atlas : [atlas];
  if (!list.length) return;
  const entries = new Map();
  for (const entry of list) if (entry?.name) entries.set(entry.name, entry);
  if (!entries.size) return;
  let psb = document.psb;
  const release = () => {
    readyAtlases.delete(document);
    if (Object.getOwnPropertyDescriptor(document, 'psb')?.configurable)
      Object.defineProperty(document, 'psb', {
        value: psb,
        writable: true,
        enumerable: true,
        configurable: true,
      });
  };
  // A borrower can mutate the backing PSB before texture() first reads it.
  const read = () => {
    release();
    return psb;
  };
  Object.defineProperty(document, 'psb', {
    get: read,
    set(value) {
      if (Object.isFrozen(document)) throw new TypeError('E-mote document is frozen');
      psb = value;
      release();
    },
    enumerable: true,
    configurable: true,
  });
  readyAtlases.set(document, { entries, read, consume: release });
}

function dropPreparedAtlas(document) {
  const held = readyAtlases.get(document);
  if (!held) return null;
  if (Object.getOwnPropertyDescriptor(document, 'psb')?.get !== held.read) {
    readyAtlases.delete(document);
    return null;
  }
  held.consume();
  return held.entries;
}

function preparedTexture(document, source, data) {
  const held = readyAtlases.get(document);
  if (!held) return null;
  if (Object.getOwnPropertyDescriptor(document, 'psb')?.get !== held.read) {
    readyAtlases.delete(document);
    return null;
  }
  const atlas = held.entries.get(source);
  if (!atlas) return null;
  held.entries.delete(source);
  if (held.entries.size === 0) held.consume();
  if (
    atlas.name !== source ||
    atlas.resource !== data.pixel?.resource ||
    data.type !== 'RGBA8' ||
    (data.compress ?? null) !== (atlas.compress ?? null) ||
    data.width !== atlas.storedWidth ||
    data.height !== atlas.storedHeight ||
    (data.truncated_width ?? data.width) !== atlas.texture.width ||
    (data.truncated_height ?? data.height) !== atlas.texture.height
  )
    return null;
  return atlas.texture;
}

const warnedVersions = new Set();
export class EmoteDocument {
  static async open(
    bytes,
    {
      warn = (message) => console.warn(message),
      expandedPSB,
      preparedAtlas,
      psbKey = null,
      ...options
    } = {},
  ) {
    const psbOptions = { allowUnverifiedVersion: true, psbKey };
    const psb = expandedPSB ? new PSB(expandedPSB, psbOptions) : await readPSB(bytes, psbOptions);
    const document = new EmoteDocument(psb, { ...options, ownedPSB: true });
    if (
      ![3, 4].includes(document.containerVersion) ||
      Math.fround(document.motionVersion) !== Math.fround(3.03) ||
      (document.metadata.version != null && document.metadata.version !== 1)
    ) {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        hash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join(''),
        version = `${document.containerVersion}/${document.motionVersion}/${document.metadata.version ?? 'absent'}`,
        key = `${document.name}/${version}/${hash}`;
      if (!warnedVersions.has(key)) {
        warnedVersions.add(key);
        warn(
          `Unverified E-mote ${document.name}: PSB/motion/metadata=${version}, sha256=${hash}; continuing with emote-js`,
        );
      }
    }
    holdPreparedAtlas(document, preparedAtlas);
    return document;
  }
  constructor(psb, { name = '', ownedPSB = false } = {}) {
    const root = psb.root;
    if (root?.id !== 'motion' || !['win', 'krkr'].includes(root.spec))
      throw new Error(`Unsupported E-mote document ${name}: id=${root?.id}, spec=${root?.spec}`);
    if (!Number.isFinite(root.version) || root.version <= 0)
      throw new Error(`Unsupported E-mote motion version ${root.version} (${name})`);
    const metadata = root.metadata ?? {};
    if (metadata.format != null && metadata.format !== 'emote')
      throw new Error(
        `Unsupported E-mote metadata ${metadata.format}/${metadata.version} (${name})`,
      );
    if (!root.object || !root.source) throw new Error(`Incomplete E-mote document ${name}`);
    this.psb = psb;
    this.ownedPSB = ownedPSB;
    this.name = name;
    this.containerVersion = psb.version;
    this.motionVersion = root.version;
    this.root = root;
    this.metadata = metadata;
    this.objects = new Map(Object.entries(root.object));
    this.sources = new Map(Object.entries(root.source));
    this.expectedTextures = new Set();
    for (const [sourceName, source] of this.sources) {
      if (source?.texture?.pixel) this.expectedTextures.add(sourceName);
      else if (source?.icon)
        for (const [iconName, icon] of Object.entries(source.icon))
          if (icon?.pixel) this.expectedTextures.add(`${sourceName}/${iconName}`);
    }
    this.variables = new Map(
      metadata.variableList != null
        ? metadata.variableList.map((variable) => [variable.label, variable])
        : collectMotionVariables(this.objects),
    );
    this.timelines = new Map(
      (metadata.timelineControl ?? []).map((timeline) => [timeline.label, timeline]),
    );
    this.textures = new Map();
  }
  discardPreparedAtlas() {
    dropPreparedAtlas(this);
  }
  hasMotion(object, name) {
    return Boolean(this.objects.get(object)?.motion?.[name]);
  }
  hasIcon(sourceName, iconName) {
    return Boolean(this.sources.get(sourceName)?.icon?.[iconName]);
  }
  defaultMotion() {
    const base = this.metadata.base;
    if (base?.chara != null && base?.motion != null)
      return { object: base.chara, motion: base.motion };
    const referenced = new Set();
    const walk = (layers) => {
      for (const layer of layers ?? []) {
        if (layer.type === 3)
          for (const frame of layer.frameList ?? [])
            if (frame.type && frame.content?.src && frame.content?.icon)
              referenced.add(`${frame.content.src}/${frame.content.icon}`);
        walk(layer.children);
      }
    };
    for (const object of this.objects.values())
      for (const motion of Object.values(object?.motion ?? {})) walk(motion?.layer);
    const hasChildMotion = (layers) => {
      for (const layer of layers ?? [])
        if (layer.type === 3 || hasChildMotion(layer.children)) return true;
      return false;
    };
    let firstAny = null,
      firstNonEmpty = null,
      firstUnreferenced = null;
    for (const [objectName, object] of this.objects)
      for (const [motionName, motion] of Object.entries(object?.motion ?? {})) {
        const candidate = { object: objectName, motion: motionName };
        firstAny ??= candidate;
        if (!motion?.layer?.length) continue;
        firstNonEmpty ??= candidate;
        if (referenced.has(`${objectName}/${motionName}`)) continue;
        firstUnreferenced ??= candidate;
        if (hasChildMotion(motion.layer)) return candidate;
      }
    return (
      firstUnreferenced ?? firstNonEmpty ?? firstAny ?? { object: undefined, motion: undefined }
    );
  }
  motion(object, name) {
    const motion = this.objects.get(object)?.motion?.[name];
    if (!motion) throw new Error(`Unknown E-mote motion ${object}/${name} (${this.name})`);
    return motion;
  }
  texture(sourceName, iconName) {
    const source = this.sources.get(sourceName),
      data = source?.texture ?? source?.icon?.[iconName],
      key = source?.texture ? sourceName : `${sourceName}/${iconName}`;
    if (!data?.pixel) throw new Error(`Unknown E-mote texture ${key} (${this.name})`);
    if (!this.textures.has(key)) {
      const texture = preparedTexture(this, sourceName, data) ?? decodeTexture(this.psb, data);
      this.textures.set(key, texture);
      if (
        this.ownedPSB &&
        this.expectedTextures.size > 0 &&
        this.textures.size >= this.expectedTextures.size
      ) {
        let allLoaded = true;
        for (const expected of this.expectedTextures)
          if (!this.textures.has(expected)) {
            allLoaded = false;
            break;
          }
        if (allLoaded && this.psb?.b && !Object.isFrozen(this.psb)) this.psb.b = null;
      }
    }
    return this.textures.get(key);
  }
  icon(sourceName, iconName) {
    const source = this.sources.get(sourceName),
      icon = source?.icon?.[iconName];
    if (!icon) throw new Error(`Unknown E-mote icon ${sourceName}/${iconName} (${this.name})`);
    const texture = this.texture(sourceName, iconName),
      left = source.texture ? (icon.left ?? 0) : 0,
      top = source.texture ? (icon.top ?? 0) : 0;
    if (
      ![left, top, icon.width, icon.height].every(Number.isSafeInteger) ||
      left < 0 ||
      top < 0 ||
      icon.width < 1 ||
      icon.height < 1 ||
      left + icon.width > texture.width ||
      top + icon.height > texture.height
    )
      throw new Error(`E-mote icon outside its texture: ${sourceName}/${iconName}`);
    return { ...icon, left, top, texture };
  }
}
