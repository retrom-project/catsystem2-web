// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Legacy CatSystem2 startup.ini / setup.ini (Shift_JIS) parser into NativeXMLNode trees.
import { encodeCP932 } from '../kcs/strings.mjs';
import { NativeXMLNode } from './xml-node.mjs';
import { parseNativeXML } from './xml.mjs';

const asciiDecoder = new TextDecoder('latin1');
const sjisDecoder = new TextDecoder('shift_jis');

/**
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
export function isStartupIniBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) return false;
  let at = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) at = 3;
  while (
    at < bytes.length &&
    (bytes[at] === 0x20 || bytes[at] === 0x09 || bytes[at] === 0x0d || bytes[at] === 0x0a)
  )
    at++;
  if (at >= bytes.length || bytes[at] === 0x3c /* '<' */) return false;
  const sample = asciiDecoder.decode(bytes.subarray(at, Math.min(bytes.length, at + 4096)));
  return /^\s*\[[A-Za-z0-9_]+\]\s*(?:\r?\n|$)/m.test(sample);
}

/**
 * Trim leading/trailing ASCII whitespace (space, tab, CR) from a byte slice.
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
function trimAsciiBytes(bytes) {
  let start = 0,
    end = bytes.length;
  while (start < end && (bytes[start] === 0x20 || bytes[start] === 0x09 || bytes[start] === 0x0d))
    start++;
  while (
    end > start &&
    (bytes[end - 1] === 0x20 || bytes[end - 1] === 0x09 || bytes[end - 1] === 0x0d)
  )
    end--;
  return bytes.subarray(start, end);
}

/**
 * Parse CP932 INI bytes into a Map<UPPER_SECTION, Map<lower_key, Uint8Array>>.
 * Preserves raw CP932 value bytes for exact native encoding fidelity.
 * @param {Uint8Array} bytes
 * @returns {Map<string, Map<string, Uint8Array>>}
 */
export function parseIniSections(bytes) {
  /** @type {Map<string, Map<string, Uint8Array>>} */
  const sections = new Map();
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const nul = bytes.indexOf(0, start);
  const limit = nul >= 0 ? nul : bytes.length;
  /** @type {Map<string, Uint8Array> | null} */
  let current = null;
  for (let at = start; at < limit; ) {
    let end = bytes.indexOf(0x0a, at);
    if (end < 0 || end > limit) end = limit;
    const line = trimAsciiBytes(bytes.subarray(at, end));
    at = end + 1;
    if (!line.length) continue;
    const first = line[0];
    if (first === 0x23 /* '#' */ || first === 0x3b /* ';' */) continue;
    if (first === 0x2f /* '/' */ && line.length > 1 && line[1] === 0x2f) continue;
    if (first === 0x5b /* '[' */) {
      const close = line.indexOf(0x5d /* ']' */);
      if (close > 1) {
        const name = asciiDecoder.decode(trimAsciiBytes(line.subarray(1, close))).toUpperCase();
        current = sections.get(name) ?? new Map();
        sections.set(name, current);
      }
      continue;
    }
    if (!current) continue;
    const eq = line.indexOf(0x3d /* '=' */);
    if (eq <= 0) continue;
    const key = asciiDecoder.decode(trimAsciiBytes(line.subarray(0, eq))).toLowerCase();
    let value = trimAsciiBytes(line.subarray(eq + 1));
    if (
      value.length >= 2 &&
      ((value[0] === 0x22 && value[value.length - 1] === 0x22) ||
        (value[0] === 0x27 && value[value.length - 1] === 0x27))
    )
      value = value.subarray(1, value.length - 1);
    if (!current.has(key)) current.set(key, value);
  }
  return sections;
}

/**
 * Extract raw CP932 value bytes for a single [section] key from INI bytes.
 * @param {Uint8Array} bytes
 * @param {string} section
 * @param {string} key
 * @returns {Uint8Array | null}
 */
export function extractIniKeyBytes(bytes, section, key) {
  return parseIniSections(bytes).get(section.toUpperCase())?.get(key.toLowerCase()) ?? null;
}

/**
 * @param {string} name
 * @param {Uint8Array} bytes
 * @returns {NativeXMLNode}
 */
function leafBytes(name, bytes) {
  return new NativeXMLNode(name, 'Shift_JIS', Uint8Array.from(bytes));
}

/**
 * @param {string} name
 * @param {string | number} value
 * @returns {NativeXMLNode}
 */
function leafText(name, value) {
  return new NativeXMLNode(name, 'Shift_JIS', encodeCP932(String(value)));
}

/**
 * @param {string} name
 * @param {NativeXMLNode[]} children
 * @returns {NativeXMLNode}
 */
function container(name, children = []) {
  return new NativeXMLNode(name, 'Shift_JIS', new Uint8Array(), children);
}

/**
 * Derive a logical category name from an archive filename (e.g. "image.int" -> "image").
 * @param {string} archive
 * @returns {string}
 */
function archiveStem(archive) {
  const base = archive.replaceAll('\\', '/').split('/').pop() ?? '';
  return base.replace(/\.int$/i, '');
}

/**
 * Convert legacy startup.ini CP932 bytes into a NativeXMLNode('document') tree
 * compatible with NativeResources, NativeConfiguration, NativeConfigurationFields,
 * GameFiles, and CatSystem2Engine.
 * @param {Uint8Array} bytes
 * @returns {NativeXMLNode}
 */
export function parseStartupIni(bytes) {
  const sections = parseIniSections(bytes);
  /** @type {NativeXMLNode[]} */
  const rootChildren = [];

  /**
   * @param {string} sectionName
   * @param {readonly string[]} keys
   * @param {string} [xmlSectionName]
   */
  const copyDirect = (sectionName, keys, xmlSectionName = sectionName) => {
    const map = sections.get(sectionName);
    if (!map) return;
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const key of keys) {
      const value = map.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container(xmlSectionName, children));
  };

  copyDirect('VERSION', ['ini', 'major', 'minor']);
  copyDirect('APP', [
    'title',
    'brand',
    'mutex',
    'mutex_cfg',
    'v_code',
    'cdid',
    'icon',
    'iconno',
    'banner',
    'imgcache',
    'dualcore',
  ]);
  copyDirect('WEB', ['url']);
  copyDirect('MANUAL', ['path']);
  copyDirect('SCRIPT', ['start']);
  copyDirect('CURSOR', ['default', 'hx', 'hy', 'mode']);
  copyDirect('FOLDER', ['save', 'default']);
  copyDirect('ETC', ['heap', 'cache', 'dragwnd']);
  copyDirect('SOUND', ['use3d', 'sticky']);
  copyDirect('GENERAL', ['screensaver', 'camouflage', 'gamemode']);
  copyDirect('SHADER', ['vertex_ma', 'vertex_mi', 'pixel_ma', 'pixel_mi']);
  copyDirect('CONFIG_B', ['mode', 'key', 'snd', 'eff', 'wnd', 'mes', 'font', 'wnd_alpha']);

  // [SCREEN]: if v_width/v_height are omitted, default them to width/height.
  const screen = sections.get('SCREEN');
  if (screen) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const key of ['width', 'height', 'v_width', 'v_height', 'fps', 'no_skip']) {
      const value = screen.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (!screen.has('v_width') && screen.has('width'))
      children.push(leafBytes('v_width', /** @type {Uint8Array} */ (screen.get('width'))));
    if (!screen.has('v_height') && screen.has('height'))
      children.push(leafBytes('v_height', /** @type {Uint8Array} */ (screen.get('height'))));
    if (children.length) rootChildren.push(container('SCREEN', children));
  }

  // [GAME]: wndcolor (direct packed u32), enabledrag
  const game = sections.get('GAME');
  if (game) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const key of ['wndcolor', 'enabledrag']) {
      const value = game.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container('GAME', children));
  }

  // [FONT]: face -> FONT/face/f00, fontshadowtype -> FONT/fontshadowtype + FONT/shadow/{around,rightdown}
  const font = sections.get('FONT');
  if (font) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    const face = font.get('face');
    if (face !== undefined) children.push(container('face', [leafBytes('f00', face)]));
    const shadowType = font.get('fontshadowtype');
    if (shadowType !== undefined) {
      children.push(leafBytes('fontshadowtype', shadowType));
      const mode = Number.parseInt(asciiDecoder.decode(shadowType), 10);
      if (Number.isInteger(mode)) {
        const around = mode === 0 ? 0 : 1,
          rightdown = mode === 1 ? 1 : 0;
        children.push(
          container('shadow', [leafText('around', around), leafText('rightdown', rightdown)]),
        );
      }
    }
    if (children.length) rootChildren.push(container('FONT', children));
  }

  // [TEXTURE]: size_x/y -> TEXTURE/size/{x,y}, vt_x/y -> TEXTURE/vt/{x,y},
  // sx_N/sy_N/dx_N/dy_N -> TEXTURE/area0N/{sx,sy,dx,dy}, plus direct scalars.
  const texture = sections.get('TEXTURE');
  if (texture) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    const sizeChildren = [];
    if (texture.has('size_x'))
      sizeChildren.push(leafBytes('x', /** @type {Uint8Array} */ (texture.get('size_x'))));
    if (texture.has('size_y'))
      sizeChildren.push(leafBytes('y', /** @type {Uint8Array} */ (texture.get('size_y'))));
    if (sizeChildren.length) children.push(container('size', sizeChildren));
    const vtChildren = [];
    if (texture.has('vt_x'))
      vtChildren.push(leafBytes('x', /** @type {Uint8Array} */ (texture.get('vt_x'))));
    if (texture.has('vt_y'))
      vtChildren.push(leafBytes('y', /** @type {Uint8Array} */ (texture.get('vt_y'))));
    if (vtChildren.length) children.push(container('vt', vtChildren));
    for (let i = 0; i < 8; i++) {
      const areaChildren = [];
      for (const field of ['sx', 'sy', 'dx', 'dy']) {
        const value = texture.get(`${field}_${i}`);
        if (value !== undefined) areaChildren.push(leafBytes(field, value));
      }
      if (areaChildren.length)
        children.push(container(`area${String(i).padStart(2, '0')}`, areaChildren));
    }
    for (const key of ['bpp32y', 'bpp16y', 'bpp', 'filter_min', 'filter_mag', 'dither']) {
      const value = texture.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container('TEXTURE', children));
  }

  // [INT]: needNN, intNN, extNN, dirNN -> INT/intNN/{need,int,ext,dir,name}
  const intSec = sections.get('INT');
  if (intSec) {
    /** @type {Set<number>} */
    const indices = new Set();
    for (const key of intSec.keys()) {
      const match = /^(?:need|int|ext|dir)(\d{1,3})$/.exec(key);
      if (match) indices.add(Number(match[1]));
    }
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const index of [...indices].sort((a, b) => a - b)) {
      const tag = String(index).padStart(2, '0');
      /** @type {NativeXMLNode[]} */
      const entryChildren = [];
      const archiveBytes = intSec.get(`int${tag}`);
      for (const field of ['need', 'int', 'ext', 'dir']) {
        const value = intSec.get(`${field}${tag}`);
        if (value !== undefined) entryChildren.push(leafBytes(field, value));
      }
      if (archiveBytes?.length) {
        const stem = archiveStem(sjisDecoder.decode(archiveBytes));
        if (stem) entryChildren.push(leafText('name', stem));
      }
      if (entryChildren.length) children.push(container(`int${tag}`, entryChildren));
    }
    if (children.length) rootChildren.push(container('INT', children));
  }

  // [KEYCUSTOMIZE]: keyNN_<field> -> KEYCUSTOMIZE/keyNN/<field>
  const keySec = sections.get('KEYCUSTOMIZE');
  if (keySec) {
    /** @type {Map<number, NativeXMLNode[]>} */
    const rows = new Map();
    for (const [key, value] of keySec) {
      const match = /^key(\d{1,2})_(.+)$/.exec(key);
      if (!match) continue;
      const index = Number(match[1]),
        field = match[2];
      let list = rows.get(index);
      if (!list) {
        list = [];
        rows.set(index, list);
      }
      list.push(leafBytes(field, value));
    }
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const index of [...rows.keys()].sort((a, b) => a - b)) {
      children.push(
        container(
          `key${String(index).padStart(2, '0')}`,
          /** @type {NativeXMLNode[]} */ (rows.get(index)),
        ),
      );
    }
    if (children.length) rootChildren.push(container('KEYCUSTOMIZE', children));
  }

  // [VOICE]: voiceNN -> VOICE/vNN/voice, mastervolNN -> VOICE/vNN/mastervol,
  // vol_{master,bgm,se,voice,play} -> VOICE/vol/{...}
  const voiceSec = sections.get('VOICE');
  if (voiceSec) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    /** @type {Set<number>} */
    const indices = new Set();
    for (const key of voiceSec.keys()) {
      const match = /^(?:voice|mastervol)(\d{1,2})$/.exec(key);
      if (match) indices.add(Number(match[1]));
    }
    for (const index of [...indices].sort((a, b) => a - b)) {
      const tag = String(index).padStart(2, '0');
      /** @type {NativeXMLNode[]} */
      const rowChildren = [];
      const nameBytes = voiceSec.get(`voice${tag}`);
      if (nameBytes !== undefined) rowChildren.push(leafBytes('voice', nameBytes));
      const masterBytes = voiceSec.get(`mastervol${tag}`);
      if (masterBytes !== undefined) rowChildren.push(leafBytes('mastervol', masterBytes));
      if (rowChildren.length) children.push(container(`v${tag}`, rowChildren));
    }
    /** @type {NativeXMLNode[]} */
    const volChildren = [];
    for (const name of ['master', 'bgm', 'se', 'voice', 'play']) {
      const value = voiceSec.get(`vol_${name}`);
      if (value !== undefined) volChildren.push(leafBytes(name, value));
    }
    if (volChildren.length) children.push(container('vol', volChildren));
    if (children.length) rootChildren.push(container('VOICE', children));
  }

  // [SYSTEMVOICE]: nameNN/playNN -> SYSTEMVOICE/chNN/{name,play}
  const sysVoiceSec = sections.get('SYSTEMVOICE');
  if (sysVoiceSec) {
    /** @type {Set<number>} */
    const indices = new Set();
    for (const key of sysVoiceSec.keys()) {
      const match = /^(?:name|play)(\d{1,2})$/.exec(key);
      if (match) indices.add(Number(match[1]));
    }
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const index of [...indices].sort((a, b) => a - b)) {
      const tag = String(index).padStart(2, '0');
      /** @type {NativeXMLNode[]} */
      const rowChildren = [];
      const nameBytes = sysVoiceSec.get(`name${tag}`);
      if (nameBytes !== undefined) rowChildren.push(leafBytes('name', nameBytes));
      const playBytes = sysVoiceSec.get(`play${tag}`);
      if (playBytes !== undefined) rowChildren.push(leafBytes('play', playBytes));
      if (rowChildren.length) children.push(container(`ch${tag}`, rowChildren));
    }
    if (children.length) rootChildren.push(container('SYSTEMVOICE', children));
  }

  return container('document', rootChildren);
}

/**
 * Convert a legacy Windows setup.ini file into a NativeXMLNode('document') tree
 * compatible with NativeConfiguration.applyUserPreferences().
 * @param {Uint8Array} bytes
 * @returns {NativeXMLNode}
 */
export function parseSetupIni(bytes) {
  const sections = parseIniSections(bytes);
  /** @type {NativeXMLNode[]} */
  const rootChildren = [];

  const screen = sections.get('SCREEN');
  if (screen) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const [iniKey, xmlKey] of [
      ['fullscreen', 'fullscreen'],
      ['width', 'width'],
      ['height', 'height'],
      ['fps', 'fps'],
    ]) {
      const value = screen.get(iniKey);
      if (value !== undefined) children.push(leafBytes(xmlKey, value));
    }
    if (children.length) rootChildren.push(container('WINDOW', children));
  }

  const sound = sections.get('SOUND');
  const voice = sections.get('VOICE');
  if (sound || voice) {
    /** @type {NativeXMLNode[]} */
    const voiceChildren = [];
    for (const key of ['vol_master', 'vol_bgm', 'vol_se', 'vol_voice', 'vol_play', 'cont_voice']) {
      const value = sound?.get(key) ?? voice?.get(key);
      if (value !== undefined) voiceChildren.push(leafBytes(key, value));
    }
    for (let i = 0; i < 32; i++) {
      const tag = String(i).padStart(2, '0');
      const play = sound?.get(`play${tag}`) ?? voice?.get(`play${tag}`);
      if (play !== undefined) voiceChildren.push(leafBytes(`play${tag}`, play));
      const mastervol = sound?.get(`mastervol${tag}`) ?? voice?.get(`mastervol${tag}`);
      if (mastervol !== undefined) voiceChildren.push(leafBytes(`mastervol${tag}`, mastervol));
    }
    if (voiceChildren.length) rootChildren.push(container('VOICE', voiceChildren));
  }

  const sysVoice = sections.get('SYSTEMVOICE');
  if (sysVoice) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (let i = 0; i < 32; i++) {
      const tag = String(i).padStart(2, '0');
      const play = sysVoice.get(`play${tag}`);
      if (play !== undefined) children.push(leafBytes(`play${tag}`, play));
    }
    if (children.length) rootChildren.push(container('SYSTEMVOICE', children));
  }

  const message = sections.get('MESSAGE');
  if (message) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const [iniKey, xmlKey] of [
      ['speed', 'speed'],
      ['auto_p', 'auto_p'],
      ['ind', 'ind'],
      ['base', 'base'],
      ['char', 'CHAR'],
      ['still', 'still'],
      ['cont', 'cont'],
      ['waitpcm', 'waitpcm'],
    ]) {
      const value = message.get(iniKey);
      if (value !== undefined) children.push(leafBytes(xmlKey, value));
    }
    if (children.length) rootChildren.push(container('MESSAGE', children));
  }

  const effect = sections.get('EFFECT');
  if (effect) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const key of ['speed', 'help', 'auto_c', 'auto_cd', 'auto_cds', 'dramatic']) {
      const value = effect.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container('EFFECT', children));
  }

  const win = sections.get('WINDOW');
  if (win) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    for (const key of ['wndcolor', 'enabledrag', 'drawwnd']) {
      const value = win.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container('GAME', children));
  }

  const font = sections.get('FONT');
  if (font) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    const face = font.get('face');
    if (face !== undefined) children.push(leafBytes('face', face));
    const shadow = font.get('shadow');
    const shadowType = font.get('shadow_type');
    if (shadow !== undefined || shadowType !== undefined) {
      /** @type {NativeXMLNode[]} */
      const shadowChildren = [];
      if (shadow !== undefined) shadowChildren.push(leafBytes('around', shadow));
      if (shadowType !== undefined) shadowChildren.push(leafBytes('rightdown', shadowType));
      children.push(container('shadow', shadowChildren));
    }
    for (const key of ['bold', 'proportional']) {
      const value = font.get(key);
      if (value !== undefined) children.push(leafBytes(key, value));
    }
    if (children.length) rootChildren.push(container('FONT', children));
  }

  const keys = sections.get('KEYCUSTOMIZE');
  if (keys) {
    /** @type {NativeXMLNode[]} */
    const children = [];
    const prefixes = [
      'kb1',
      'kb2',
      'ms1',
      'ms2',
      'jp1',
      'jp2',
      'kb1r',
      'kb2r',
      'ms1r',
      'ms2r',
      'jp1r',
      'jp2r',
    ];
    for (let i = 0; i < 64; i++) {
      const tag = String(i).padStart(2, '0');
      const row = keys.get(`key${tag}`);
      if (!row) continue;
      const parts = asciiDecoder
        .decode(row)
        .split(',')
        .map((part) => part.trim());
      if (parts.length >= 13) {
        for (let k = 0; k < prefixes.length; k++)
          children.push(leafText(`${prefixes[k]}_${tag}`, parts[k + 1]));
      }
    }
    if (children.length) rootChildren.push(container('KEY', children));
  }

  return container('document', rootChildren);
}

/**
 * Parse startup bytes as XML or legacy INI depending on document content.
 * @param {Uint8Array} bytes
 * @param {'UTF-8' | 'Shift_JIS'} [xmlEncoding]
 * @returns {NativeXMLNode}
 */
export function parseStartupDocument(bytes, xmlEncoding) {
  if (isStartupIniBytes(bytes)) return parseStartupIni(bytes);
  return parseNativeXML(bytes, xmlEncoding);
}
