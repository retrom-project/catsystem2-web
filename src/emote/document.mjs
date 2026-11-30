// SPDX-License-Identifier: MPL-2.0
import { PSB, readPSB } from '../formats/psb.mjs';
import { boundedCount } from '../binary.mjs';

function dimensions(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
    throw new Error('E-mote texture dimensions must be positive integers');
  return boundedCount(width * height, 67108864, 'E-mote texture pixels') * 4;
}

// PSB RGBA8 payloads use the DLL's BGRA byte order. Return canonical RGBA
// exactly once per source; StageRenderer owns the resulting texture upload.
function decodeTexture(psb, data) {
  if (data.type !== 'RGBA8') throw new Error(`Unsupported E-mote texture type ${data.type}`);
  const count = dimensions(data.width, data.height),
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
        length = (repeat ? (marker & 127) + 3 : marker + 1) * 4;
      if (output + length > count || input + (repeat ? 4 : length) > stored.length)
        throw new Error('E-mote RL texture bounds');
      for (let i = 0; i < length; i += 4)
        pixels.set(
          stored.subarray(input + (repeat ? 0 : i), input + (repeat ? 4 : i + 4)),
          output + i,
        );
      input += repeat ? 4 : length;
      output += length;
    }
    if (input !== stored.length) throw new Error('Trailing E-mote RL texture bytes');
  } else {
    if (stored.length !== count) throw new Error('E-mote texture resource size mismatch');
  }
  const width = data.truncated_width ?? data.width,
    height = data.truncated_height ?? data.height;
  dimensions(width, height);
  if (width > data.width || height > data.height)
    throw new Error('E-mote truncated texture exceeds resource dimensions');
  const rgba = new Uint8Array(width * height * 4),
    sourceView = new DataView(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    targetView = new DataView(rgba.buffer),
    sourceStride = data.width * 4,
    targetStride = width * 4;
  for (let y = 0; y < height; y++)
    for (let x = 0, source = y * sourceStride, target = y * targetStride; x < width; x++) {
      const bgra = sourceView.getUint32(source, true);
      // Swap the blue and red bytes while retaining green and alpha.
      targetView.setUint32(
        target,
        (bgra & 0xff00ff00) | ((bgra & 0xff) << 16) | ((bgra >>> 16) & 0xff),
        true,
      );
      source += 4;
      target += 4;
    }
  return { width, height, rgba };
}

const readyAtlases = new WeakMap();

function holdPreparedAtlas(document, atlas) {
  if (!atlas) return;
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
  readyAtlases.set(document, { atlas, read, consume: release });
}

function dropPreparedAtlas(document) {
  const held = readyAtlases.get(document);
  if (!held) return null;
  if (Object.getOwnPropertyDescriptor(document, 'psb')?.get !== held.read) {
    readyAtlases.delete(document);
    return null;
  }
  held.consume();
  return held.atlas;
}

function preparedTexture(document, source, data) {
  const atlas = dropPreparedAtlas(document);
  if (
    !atlas ||
    atlas.name !== source ||
    atlas.resource !== data.pixel?.resource ||
    data.type !== 'RGBA8' ||
    data.compress ||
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
      (metadata.variableList ?? []).map((variable) => [variable.label, variable]),
    );
    this.timelines = new Map(
      (metadata.timelineControl ?? []).map((timeline) => [timeline.label, timeline]),
    );
    this.textures = new Map();
  }
  discardPreparedAtlas() {
    dropPreparedAtlas(this);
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
        this.psb?.b &&
        !Object.isFrozen(this.psb) &&
        this.expectedTextures.size > 0 &&
        this.textures.size >= this.expectedTextures.size
      ) {
        let allLoaded = true;
        for (const expected of this.expectedTextures)
          if (!this.textures.has(expected)) {
            allLoaded = false;
            break;
          }
        if (allLoaded) this.psb.b = null;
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
