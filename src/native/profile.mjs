// SPDX-License-Identifier: MPL-2.0
// @ts-check
import {
  nativeABI,
  nativeABIByVersion,
  deriveRuntimeNativeABI,
  refineVerifiedNativeABI,
  runtimeNativeABIObservation,
} from './abi/index.mjs';
import { mapABIMessage } from './abi/messages.mjs';
import { Binary } from '../binary.mjs';
import { binaryIdentity } from '../identity.mjs';
import { readPEHandlerInstructions } from './pe-instructions.mjs';
import { nativeWrapperEvidence } from './abi/wrapper-evidence.mjs';
import { nativeTextToSpeechEvidence } from './abi/text-to-speech-evidence.mjs';
import {
  nativeMidEmoteEvidence,
  nativeMidActiveFESEvidence,
  nativeMidSoundLevelsEvidence,
  nativeEarlyTextTaskKind47Evidence,
  hasProvedNativeEmote,
} from './abi/mid-emote-evidence.mjs';
/** @typedef {import('../../types/abi.d.ts').NativeABI} NativeABI */
/** @typedef {import('../../types/abi.d.ts').RuntimeNativeAnchors} RuntimeNativeAnchors */
/** @typedef {import('../../types/engine.d.ts').NarrowEncoding} NarrowEncoding */
/** @typedef {import('../../types/engine.d.ts').NativeModuleMetadata} NativeModuleMetadata */
/** @typedef {import('../../types/engine.d.ts').SelectedNativeProfile} SelectedNativeProfile */
/** @typedef {import('../../types/engine.d.ts').VerifiedExecutableStructure} VerifiedExecutableStructure */
/** @typedef {import('../../types/checkpoint.d.ts').NativeWorldCheckpoint} NativeWorldCheckpoint */

/**
 * @typedef {{
 *   readonly profile: string;
 *   readonly narrowEncoding?: NarrowEncoding;
 *   readonly localized?: boolean;
 * }} ReviewedBuildEntry
 * @typedef {{
 *   names?(extension: string): string[];
 *   nativeExecutableNames?(): string[];
 *   lookup?(name: string): { path: string } | undefined;
 *   takeCachedExe?(name: string): Uint8Array | null;
 *   clearExeCache?(): void;
 *   require(name: string): Promise<Uint8Array | ArrayLike<number>>;
 * }} ProfileGameSource
 * @typedef {{
 *   profile: string;
 *   narrowEncoding: NarrowEncoding;
 *   localized: boolean;
 *   bytes: Uint8Array;
 *   sha256: string;
 *   name: string;
 *   depth: number;
 *   abiObservation?: import('../../types/abi.d.ts').NativeABIObservationOrigin;
 * }} ProfileCandidate
 */

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array | null}
 */
export function readPEVersionResource(bytes) {
  const b = new Binary(bytes, 'PE version');
  if (!b.magic('MZ')) return null;
  const pe = b.u32(0x3c);
  if (!b.magic('PE\0\0', pe)) throw new Error('Invalid PE signature');
  const sections = b.u16(pe + 6),
    optionalSize = b.u16(pe + 20),
    optional = pe + 24;
  const magic = b.u16(optional),
    directory = optional + (magic === 0x10b ? 96 : magic === 0x20b ? 112 : 0);
  if (directory === optional) throw new Error('Unsupported PE optional header');
  const resourceRVA = b.u32(directory + 16),
    resourceSize = b.u32(directory + 20);
  if (!resourceRVA || !resourceSize) return null;
  const headers = Array.from({ length: sections }, (_, i) => {
    const at = optional + optionalSize + i * 40;
    return { rva: b.u32(at + 12), size: b.u32(at + 16), offset: b.u32(at + 20) };
  });
  /**
   * @param {number} rva
   * @param {number} length
   * @returns {number}
   */
  const map = (rva, length) => {
    const section = headers.find((s) => rva >= s.rva && rva + length <= s.rva + s.size);
    if (!section) throw new Error('PE resource RVA exceeds file sections');
    const at = section.offset + rva - section.rva;
    b.range(at, length);
    return at;
  };
  const base = map(resourceRVA, resourceSize);
  let at = base,
    dataAt = null;
  for (let depth = 0; depth < 3; depth++) {
    b.range(at, 16);
    const count = b.u16(at + 12) + b.u16(at + 14);
    if (count > resourceSize / 8 || at < base || at + 16 + count * 8 > base + resourceSize)
      throw new Error('PE resource directory exceeds resource section');
    let entry = null;
    for (let n = 0; n < count; n++) {
      const position = at + 16 + n * 8;
      if (depth > 0 || b.u32(position) === 16) {
        entry = b.u32(position + 4);
        break;
      }
    }
    if (entry === null) return null;
    const offset = entry & 0x7fffffff;
    if (offset + 16 > resourceSize) throw new Error('Invalid PE resource offset');
    if (!(entry & 0x80000000)) {
      dataAt = base + offset;
      break;
    }
    at = base + offset;
  }
  if (dataAt === null) throw new Error('PE version resource nesting exceeds native layout');
  const size = b.u32(dataAt + 4);
  return b.range(map(b.u32(dataAt), size), size);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
export function readEngineVersion(bytes) {
  const resource = readPEVersionResource(bytes);
  if (!resource) return null;
  return readResourceEngineVersion(resource);
}

/**
 * @param {Uint8Array} resource
 * @returns {string}
 */
function readResourceEngineVersion(resource) {
  const value = new Binary(resource, 'VS_VERSION_INFO');
  const length = value.u16(0),
    valueLength = value.u16(2);
  value.range(0, length);
  let keyAt = 6,
    key = '';
  while (keyAt < length && value.u16(keyAt)) {
    key += String.fromCharCode(value.u16(keyAt));
    keyAt += 2;
  }
  const fixedAt = (keyAt + 2 + 3) & ~3;
  if (key !== 'VS_VERSION_INFO' || valueLength < 52 || value.u32(fixedAt) !== 0xfeef04bd)
    throw new Error('Invalid fixed PE version information');
  const ms = value.u32(fixedAt + 8),
    ls = value.u32(fixedAt + 12);
  return [ms >>> 16, ms & 65535, ls >>> 16, ls & 65535].join('.');
}

// Only version-resource data crosses into an ordinary World, never executable
// mappings, a process or its heap. Each World owns its immutable metadata copy.
/**
 * @param {string} profile
 * @param {{ name?: unknown; resource?: unknown } | null | undefined} module
 * @returns {NativeModuleMetadata | null}
 */
export function nativeModuleMetadata(profile, module) {
  if (module === null) return null;
  if (
    !module ||
    typeof module.name !== 'string' ||
    !module.name ||
    module.name.includes('\0') ||
    !(module.resource instanceof Uint8Array) ||
    readResourceEngineVersion(module.resource) !== nativeABI(profile).engineVersion
  )
    throw new Error('Invalid or unregistered main module metadata');
  return { name: module.name, resource: module.resource.slice() };
}

// Only exact, independently reviewed executable bytes enable these tables.
// Content metadata and caller options cannot extend this registry.
/** @type {Readonly<Record<string, string | ReviewedBuildEntry>>} */
const reviewedBuilds = Object.freeze({
  d64ab86658427268e892baddc0a1bd14b25aefc209c7b0b0652e37d1f0f1f35d: Object.freeze({
    profile: 'amakano-engine-2.6.1.73',
    narrowEncoding: 'gbk',
    localized: true,
  }),
  '0e1dde51e86e9152d8e1d27b82efb15916cb9f82d23dd30990212fafd96c8b9f': 'sdk-4.01-engine-2.6.1.74',
  '8d19d81e0516b85be17af6f11482d96da3da3cae297e9fe90d3614aac4d27fd4':
    'amakano-ss-plus-engine-2.6.1.74',
  '66825cea7b9a4e237681958ea98b934cbf823eae42d37b58f7504768933b94bd': Object.freeze({
    profile: 'amakano-ss-plus-engine-2.6.1.74',
    narrowEncoding: 'gbk',
    localized: true,
  }),
  ee6bf5cbb84191f3e998d033cdcd774763a78cd06912f7da053b329038bc8be0: 'nekopara-vol3-engine-2.6.1.76',
  // Identical 2.6.1.76 build (same timestamp; byte-identical .rdata/.data/_RDATA/.rsrc)
  // with SteamStub .bind wrapper section.
  '638e1bfc27fcde4d52f1f7749ad84b31fc1fb8ec79599037000cf126139866c0':
    'nekopara-vol3-engine-2.6.1.76',
  '4ccb48ad4bb6bfb5a15a45b8e1f2c2e62072cfad9f1487f869561a473770ed94': 'island-engine-2.6.1.80',
  dea4bad7c2e9e1dace04ba54f804ae2284a5c00329a4252c4e6da05372737ce0: 'island-engine-2.6.1.80',
  '8c64af7a27380e088cf6bbaa916eb4c15f5d32e360eb6668f1d5f4a0c61e8fa4': 'amakano2-engine-2.6.1.90',
  '24bc01435108ee9341b852caddaba7c5c8903460a28b810ced5658ae6c2b1784': 'amakano2-engine-2.6.1.90',
  '63de0e14cd8ce11ad2d68e7ed6076641ff5e5b73d822603cc52764009d812976': 'amakano2-engine-2.6.1.90',
  '5869b7d03a636c200f5042f0c3fc37878a362615bf724f58d47aec5eb8b2d44c': 'amakano2-engine-2.6.1.90',
  '25e982fc8148c4d9d064b9a3948caad806fba8d4ecab9987211a2426b102efb1': 'witchgarden-engine-2.6.1.92',
  '69a06b969d65ae2a52e9ca86da2044d441cb9b7e3d394fcf58ca60f21b76e1f1':
    'amakano2-plus-engine-2.6.1.92',
  '9f3a5ad0ed22074420685f1e2a3bc92436d68289c7bac854d5f7d7331dc3ef67': 'grisaia-jp-engine-2.6.1.23',
  a9f8b08713aac278671853b2293a13b2623a122ede9341cb921901b09601cb52: 'utatemeguri-engine-2.5.3.19',
  ac226c8455eff72114d6b1b9929fae01ac49ba90b8ba579f049f179c4c6dd8d5: 'grisaia2-jp-engine-2.6.1.37',
  '21129f60de6bb6bd96f8ebcfef5c4b47ca6e4b6a18672fc976662c53ef23737e': 'futsuuno-engine-2.6.1.39',
  c2af2ee9baf4b26a3c2cf8a1c867f15f92b54ad1ac5fac381858046a47818f6c: 'grisaia3-jp-engine-2.6.1.58',
  // 37-byte GBK charset/DBCS patch over Grisaia3.exe (2.6.1.58).
  f36f63798eb27b1eb6742c2fe7c3a13f172a249ee6623a12fc79fd8c3dee3cfe: Object.freeze({
    profile: 'grisaia3-jp-engine-2.6.1.58',
    narrowEncoding: 'gbk',
    localized: true,
  }),
  // Same 2.6.1.58 build timestamp and byte-identical .rdata as Grisaia3.exe.
  db0cd534e0df4c90ace8296d1f2ac5d59d2ea4697c5303275109d4afc539c45a: 'grisaia3-jp-engine-2.6.1.58',
  c8d4d7091347fc35b22b2dc0cb02793671cd726781d8462134ea602b191c729a: 'rebellions-jp-engine-2.6.1.63',
  // 1-byte SHIFTJIS_CHARSET -> GB2312_CHARSET patch over REBELLIONS_JP.exe (2.6.1.63).
  '5b23ff571e6806fd604fbd02541484d4169a675f0ecc327cedac781ab6b3f199': Object.freeze({
    profile: 'rebellions-jp-engine-2.6.1.63',
    narrowEncoding: 'gbk',
    localized: true,
  }),
  d1889d60dbe3350b068605f94a49ae8e93eb388ce66e7abc36607eed2eda7010: 'bokutomo-engine-2.6.1.67',
  '4adfffc5eed9b7cabbea6f2ea7a39eee829e51407975ce92f7420a5e9869814f': 'bokutomo-engine-2.6.1.67',
  '4be604808454875e3974d474d5c42700b028f8b3cc6423e48251943de02d0d09': 'bokutomo-engine-2.6.1.67',
  fa0f5c5908f483972f91a710b2de6d614064ddfffabb4d4ca9cd15fff101a208: 'harukaze-engine-2.6.1.68',
});

const wrapperSectionPattern = /^(\.bind|\.enigma\d*|\.vmp\d*|upx\d*|\.adata)$/i;
const localizedExecutablePattern =
  /(?:_chs|_cn|_zh|_sc|_tc|_chinesize|chs\.exe|cn\.exe|chinesize\.exe|汉化|中文|翻译|翻譯|机翻|機翻|简中|簡中|繁中)/i;

/** @param {string} name */
export function isLocalizedExecutableName(name) {
  return localizedExecutablePattern.test(name);
}

/**
 * @param {Uint8Array} bytes
 * @param {string} marker
 * @returns {boolean}
 */
function hasAsciiMarker(bytes, marker) {
  const len = marker.length;
  if (!len || bytes.length < len) return false;
  const first = marker.charCodeAt(0),
    limit = bytes.length - len;
  let i = bytes.indexOf(first, 0);
  while (i !== -1 && i <= limit) {
    let j = 1;
    for (; j < len; j++) if (bytes[i + j] !== marker.charCodeAt(j)) break;
    if (j === len) return true;
    i = bytes.indexOf(first, i + 1);
  }
  return false;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} [limit]
 * @returns {number[]}
 */
function scanHandlerPushImmediates(bytes, offset, limit = 160) {
  const instructions = readPEHandlerInstructions(bytes, offset, limit),
    /** @type {number[]} */
    values = [];
  if (!instructions) return values;
  for (const instruction of instructions) {
    if (instruction.opcode !== 0x68 && instruction.opcode !== 0x6a) continue;
    let value = 0;
    for (let i = 0; i < instruction.immediateSize; i++)
      value |= bytes[instruction.immediateOffset + i] << (i * 8);
    value >>>= 0;
    if (value >= 10 && value <= (instruction.opcode === 0x6a ? 127 : 8000)) values.push(value);
  }
  return values;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @returns {number}
 */
function readInt32LE(bytes, offset) {
  return (
    bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)
  );
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} [limit]
 * @returns {number | null}
 */
function extractSysVoiceRows(bytes, offset, limit = 160) {
  const instructions = readPEHandlerInstructions(bytes, offset, limit);
  if (!instructions) return null;
  for (const { opcodeOffset: i } of instructions) {
    if (
      bytes[i] === 0x83 &&
      bytes[i + 1] >= 0xf8 &&
      bytes[i + 1] <= 0xff &&
      (bytes[i + 2] === 0x20 || bytes[i + 2] === 0x30)
    )
      return bytes[i + 2];
  }
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} [limit]
 * @returns {number | null}
 */
function extractScaledDisp32(bytes, offset, limit = 96) {
  const instructions = readPEHandlerInstructions(bytes, offset, limit);
  if (!instructions) return null;
  for (const { opcodeOffset: i, immediateOffset } of instructions) {
    if (
      immediateOffset - i === 7 &&
      bytes[i] === 0x8b &&
      (bytes[i + 1] & 0xc7) === 0x84 &&
      (bytes[i + 2] & 0xc0) === 0x80
    ) {
      const disp = readInt32LE(bytes, i + 3);
      if (disp >= 0x1000 && disp <= 0x40000) return disp;
    }
  }
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} [limit]
 * @returns {number | null}
 */
function extractFieldDisp32(bytes, offset, limit = 128) {
  const instructions = readPEHandlerInstructions(bytes, offset, limit);
  if (!instructions) return null;
  /** @type {number[]} */
  const found = [];
  for (const { opcodeOffset: i, immediateOffset } of instructions) {
    if (
      immediateOffset - i === 6 &&
      bytes[i] === 0x8b &&
      (bytes[i + 1] & 0xc0) === 0x80 &&
      (bytes[i + 1] & 0x07) !== 0x04
    ) {
      const disp = readInt32LE(bytes, i + 2);
      if (disp >= 0x1000 && disp <= 0x40000) found.push(disp);
    }
  }
  return found.length >= 2 && found[1] === found[0] + 4 ? found[0] : (found[0] ?? null);
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @returns {boolean}
 */
function isUtf8FromCP932Stub(bytes, offset) {
  if (offset < 0 || offset + 48 > bytes.length) return false;
  const imms = scanHandlerPushImmediates(bytes, offset, 80);
  return (
    bytes[offset] === 0x8b &&
    bytes[offset + 1] === 0x4c &&
    bytes[offset + 2] === 0x24 &&
    bytes[offset + 3] === 0x04 &&
    imms.includes(0x100)
  );
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @returns {boolean}
 */
function isNoopStub(bytes, offset) {
  if (offset < 0 || offset + 8 > bytes.length) return true;
  return (
    bytes[offset] === 0xb8 &&
    (bytes[offset + 1] === 0x01 || bytes[offset + 1] === 0x02) &&
    bytes[offset + 2] === 0x00 &&
    bytes[offset + 3] === 0x00 &&
    bytes[offset + 4] === 0x00 &&
    bytes[offset + 5] === 0xc2 &&
    bytes[offset + 6] === 0x10 &&
    bytes[offset + 7] === 0x00
  );
}

/**
 * @param {Uint8Array} bytes
 * @param {number} offset
 * @param {number} [limit]
 * @returns {number | null}
 */
function returnControlCode(bytes, offset, limit = 140) {
  const instructions = readPEHandlerInstructions(bytes, offset, limit);
  if (!instructions) return null;
  /** @type {number | null} */
  let code = null;
  for (const { opcodeOffset: i, opcode } of instructions) {
    if (
      opcode === 0xb8 &&
      i + 5 <= bytes.length &&
      (bytes[i + 1] === 0x01 || bytes[i + 1] === 0x02) &&
      bytes[i + 2] === 0x00 &&
      bytes[i + 3] === 0x00 &&
      bytes[i + 4] === 0x00
    ) {
      code = bytes[i + 1];
    } else if (opcode === 0xc2 && code !== null) {
      return code;
    }
  }
  return code;
}

/**
 * @param {Uint8Array} bytes
 * @param {{ genericCount?: number; particleV1Count?: number; particleV2Count?: number }} [options]
 * @returns {import('../../types/engine.d.ts').NativePEInspection | null}
 */
function inspectNativePE(bytes, { genericCount, particleV1Count = 44, particleV2Count = 51 } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 256) return null;
  /** @type {{ b: Binary; sections: { name: string; va: number; virtualSize: number; rawOffset: number; rawSize: number; executable: boolean; writable: boolean }[] }} */
  let pe;
  try {
    const b = new Binary(bytes, 'PE structure');
    if (!b.magic('MZ')) return null;
    const nt = b.u32(0x3c);
    if (!b.magic('PE\0\0', nt)) return null;
    const sectionCount = b.u16(nt + 6),
      optionalSize = b.u16(nt + 20),
      optional = nt + 24;
    if (b.u16(optional) !== 0x10b || optionalSize < 96) return null;
    const imageBase = b.u32(optional + 28),
      sections = [];
    for (let i = 0; i < sectionCount; i++) {
      const at = optional + optionalSize + i * 40;
      const nameBytes = b.range(at, 8);
      let nameEnd = nameBytes.indexOf(0);
      if (nameEnd < 0) nameEnd = 8;
      const name = String.fromCharCode(...nameBytes.subarray(0, nameEnd)),
        virtualSize = b.u32(at + 8),
        rva = b.u32(at + 12),
        rawSize = b.u32(at + 16),
        rawOffset = b.u32(at + 20),
        flags = b.u32(at + 36);
      if (rawOffset + rawSize > bytes.length) return null;
      if (wrapperSectionPattern.test(name)) return null;
      sections.push({
        name,
        va: (imageBase + rva) >>> 0,
        virtualSize,
        rawOffset,
        rawSize,
        // These flags classify static code bytes, not permission to execute.
        // Full table and handler anchors still determine structural admission.
        executable: Boolean(flags & 0x20000020),
        writable: Boolean(flags & 0x80000000),
      });
    }
    pe = { b, sections };
  } catch {
    return null;
  }
  const executableSections = pe.sections.filter((s) => s.executable);
  if (!executableSections.length) return null;
  /** @param {number} va */
  const isCodeVA = (va) =>
    executableSections.some((s) => va >= s.va && va < s.va + Math.min(s.virtualSize, s.rawSize));
  /** @param {number} va */
  const vaToOffset = (va) => {
    for (const s of pe.sections) {
      const span = Math.min(s.virtualSize, s.rawSize);
      if (va >= s.va && va < s.va + span) return s.rawOffset + (va - s.va);
    }
    return -1;
  };
  /** @type {{ va: number; rawOffset: number; count: number }[]} */
  const candidates = [];
  for (const section of pe.sections) {
    if (section.executable || !section.writable) continue;
    const end = section.rawOffset + section.rawSize;
    for (let at = section.rawOffset; at + 4 <= end; ) {
      const start = at;
      while (at + 4 <= end && isCodeVA(pe.b.u32(at))) at += 4;
      const count = (at - start) / 4;
      if (count >= 40 && at + 4 <= end && pe.b.u32(at) === 0)
        candidates.push({
          va: (section.va + start - section.rawOffset) >>> 0,
          rawOffset: start,
          count,
        });
      at = Math.max(at, start + 4);
    }
  }
  const mains = candidates.filter((c) => c.count >= 256).sort((a, b) => b.count - a.count),
    generic =
      genericCount !== undefined
        ? candidates.filter((c) => c.count === genericCount)
        : (() => {
            const modern = candidates.filter((c) => c.count === 45);
            if (modern.length === 1) return modern;
            return candidates.filter((c) => c.count === 43);
          })(),
    pairs = candidates
      .filter((c) => c.count === particleV1Count)
      .flatMap((first) =>
        candidates
          .filter(
            (second) => second.count === particleV2Count && second.va === (first.va + 184) >>> 0,
          )
          .map((second) => [first, second]),
      );
  if (
    !mains.length ||
    mains[0].count === mains[1]?.count ||
    generic.length !== 1 ||
    pairs.length !== 1
  )
    return null;
  const main = mains[0];
  /** @param {number} slot */
  const slotOffset = (slot) =>
    slot >= 0 && slot < main.count ? vaToOffset(pe.b.u32(main.rawOffset + slot * 4)) : -1;
  return {
    main,
    genericCount: generic[0].count,
    slotOffset,
    rawFromVA: vaToOffset,
    vaFromRaw: (raw) => {
      const section = pe.sections.find((s) => raw >= s.rawOffset && raw < s.rawOffset + s.rawSize);
      return section ? section.va + raw - section.rawOffset : -1;
    },
    isCodeVA,
    isImageVA: (va) =>
      pe.sections.some((section) => va >= section.va && va < section.va + section.virtualSize),
  };
}

/**
 * @param {Uint8Array} bytes
 * @param {NativeABI} abi
 * @returns {VerifiedExecutableStructure | null}
 */
export function verifyNativeExecutableStructure(bytes, abi) {
  const inspected = inspectNativePE(bytes, {
    genericCount: abi.tables.generic.count,
    particleV1Count: abi.tables['particle-v1'].count,
    particleV2Count: abi.tables['particle-v2'].count,
  });
  if (!inspected) return null;
  const { main, slotOffset } = inspected;
  if (Math.abs(main.count - abi.tables.main.count) > 32) return null;
  if (hasAsciiMarker(bytes, 'STRING8') !== Boolean(abi.capabilities.utf8Text)) return null;
  /** @param {number} slot */
  const readSlotImmediates = (slot) => {
    const handlerOffset = slotOffset(slot);
    return handlerOffset >= 0 ? scanHandlerPushImmediates(bytes, handlerOffset) : null;
  };
  const blockImmediates = readSlotImmediates(360);
  const expectedBlocks = abi.configuration.blockSizes.slice(0, 3);
  if (
    !blockImmediates ||
    blockImmediates.length < 3 ||
    expectedBlocks.some((size, index) => blockImmediates[index] !== size)
  )
    return null;
  const expectedScriptNotification = abi.messages.scriptNotifications?.[570];
  if (expectedScriptNotification !== undefined) {
    const notifyImmediates = readSlotImmediates(570);
    if (!notifyImmediates || !notifyImmediates.includes(expectedScriptNotification)) return null;
  }
  return {
    mainCount: main.count,
    blockSizes: [...blockImmediates.slice(0, 3), 12],
  };
}

/**
 * Locate displayLog.setBlockLimit in pre-2.6.1.23 builds whose main table is
 * shorter than 2.6.1.23 (e.g. 2.6.1.14, 770 slots), where selectionDatabase
 * and displayLog.setBlockLimit..movie.rectangle sit earlier because fewer
 * questionDatabase slots existed.
 * @param {Uint8Array} bytes
 * @param {(slot: number) => number} slotOffset
 * @param {number} mainCount
 * @returns {number | null}
 */
function findLegacy23DisplayLogLimitSlot(bytes, slotOffset, mainCount) {
  if (mainCount >= 869 || mainCount < 750) return null;
  const setLimitPrefix = [
    0x8b, 0x4c, 0x24, 0x0c, 0x8b, 0x01, 0x85, 0xc0, 0x74, 0x0f, 0x8b, 0x49, 0x04, 0x50, 0x89, 0x88,
    0xec, 0x00, 0x00, 0x00, 0xe8,
  ];
  const selCreateTail = [0xba, 0x08, 0x00, 0x00, 0x00, 0xe8];
  for (let slot = 0x2ec; slot < mainCount; slot++) {
    const off = slotOffset(slot);
    if (off < 0 || off + setLimitPrefix.length > bytes.length) continue;
    if (!setLimitPrefix.every((b, i) => bytes[off + i] === b)) continue;
    const selOff = slotOffset(slot - 6);
    if (
      selOff >= 0 &&
      selOff + 11 <= bytes.length &&
      bytes[selOff] === 0xb9 &&
      selCreateTail.every((b, i) => bytes[selOff + 5 + i] === b)
    )
      return slot;
  }
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @returns {RuntimeNativeAnchors | null}
 */
export function extractRuntimeNativeAnchors(bytes) {
  const inspected = inspectNativePE(bytes);
  if (!inspected) return null;
  const { main, slotOffset } = inspected;
  if (main.count < 420) return null;
  /**
   * @param {number} slot
   * @param {number} [minValue]
   */
  const singleImm = (slot, minValue = 128) => {
    const off = slotOffset(slot);
    if (off < 0) return null;
    const imms = scanHandlerPushImmediates(bytes, off, 140).filter(
      (value) => value >= minValue && value <= 700,
    );
    return imms[0] ?? null;
  };
  const off360 = slotOffset(360);
  const imms360 = off360 >= 0 ? scanHandlerPushImmediates(bytes, off360, 180) : [];
  if (imms360.length < 3) return null;
  const blockSizes = [...imms360.slice(0, 3), 12];
  const off583 = slotOffset(583),
    systemVoiceRows = off583 >= 0 ? extractSysVoiceRows(bytes, off583) : null;
  const off582 = slotOffset(582),
    off589 = slotOffset(589),
    sysplayOffset = off582 >= 0 ? extractScaledDisp32(bytes, off582) : null,
    queryOffset = off589 >= 0 ? extractFieldDisp32(bytes, off589) : null,
    systemVoiceQueryWordIndex =
      sysplayOffset !== null && queryOffset !== null && (queryOffset - sysplayOffset) % 4 === 0
        ? (queryOffset - sysplayOffset) / 4
        : null;
  const particleFirst = singleImm(272),
    notify570 = singleImm(570),
    notify571 = singleImm(571),
    notify572 = singleImm(572);
  /**
   * Slot 690 normally pushes `screenMosaicFirst` near its entry, while some
   * earlier builds (e.g. 2.6.1.18) have a larger stack setup before pushing it.
   * When the short scan misses, fail closed by requiring slot 691's immediate
   * (`screenMosaicFirst + 1`) to match a push of `v691 - 1` in slot 690.
   * @returns {number | null}
   */
  const extractScreenMosaicFirst = () => {
    const direct = singleImm(690);
    if (direct !== null) return direct;
    const next = singleImm(691);
    if (next === null || next <= 128) return null;
    const off690 = slotOffset(690);
    if (off690 < 0) return null;
    const expected = next - 1;
    const wide = scanHandlerPushImmediates(bytes, off690, 1024);
    return wide.includes(expected) ? expected : null;
  };
  const imm77 = singleImm(77, 16);
  const rootStart = imm77 !== null && imm77 >= 16 && imm77 <= 64 ? imm77 - 1 : null;
  const tilePlaneCommand = singleImm(433, 16);
  const movieInputQuery = singleImm(144, 16);
  const off268 = slotOffset(268);
  const movieInputGate = (() => {
    if (off268 < 0) return null;
    const imms = scanHandlerPushImmediates(bytes, off268, 320);
    const first = imms.find((value) => value >= 80 && value <= 180 && value !== movieInputQuery);
    if (first !== undefined) return first;
    // Main 268 often returns early on null movie pointer before sending movieInput.gate.
    const insts = readPEHandlerInstructions(bytes, off268, 96);
    const last = insts?.at(-1);
    if (!last) return null;
    const bodyImms = scanHandlerPushImmediates(bytes, last.offset + last.length, 256);
    return (
      bodyImms.find((value) => value >= 80 && value <= 180 && value !== movieInputQuery) ?? null
    );
  })();
  const hasLegacyMain2 = !isNoopStub(bytes, slotOffset(2));
  const hasLegacyAnm = !isNoopStub(bytes, slotOffset(429));
  const main98ControlCode = returnControlCode(bytes, slotOffset(98));
  const hasView3d =
    main.count >= 582 &&
    !isNoopStub(bytes, slotOffset(543)) &&
    !isNoopStub(bytes, slotOffset(548)) &&
    hasAsciiMarker(bytes, '.?AVkcTask3DView@@');
  const imm548 = hasView3d ? singleImm(548) : null;
  const imm581 = hasView3d ? singleImm(581) : null;
  const view3dBase =
    imm548 !== null && imm581 !== null && imm548 - 6 === imm581 - 20 ? imm548 - 6 : null;
  const hasChangeWP =
    main.count >= 602 && !isNoopStub(bytes, slotOffset(600)) && !isNoopStub(bytes, slotOffset(601));
  const configFormat = hasAsciiMarker(bytes, 'startup.xml')
    ? 'xml'
    : hasAsciiMarker(bytes, 'startup.ini')
      ? 'ini'
      : null;
  return {
    mainCount: main.count,
    genericCount: inspected.genericCount,
    blockSizes,
    systemVoiceRows,
    systemVoiceQueryWordIndex,
    features: {
      string8: hasAsciiMarker(bytes, 'STRING8'),
      freeType: hasAsciiMarker(bytes, 'FreeType'),
      m2Plane: hasAsciiMarker(bytes, 'M2PLANE'),
      redirectHeads: hasAsciiMarker(bytes, '_redirect'),
      soundConfigEx: hasAsciiMarker(bytes, 'getsndconfex') && hasAsciiMarker(bytes, 'setsndconfex'),
      viewport: hasAsciiMarker(bytes, 'VIEWPORT'),
      tips: hasAsciiMarker(bytes, '\0TIPS\0'),
      effekseer: hasAsciiMarker(bytes, '.?AVkcTaskEffekseer@@'),
    },
    soundFirst: singleImm(156),
    drawEnable: singleImm(262),
    particleTaskMessageStart: particleFirst !== null ? particleFirst - 1 : null,
    controlFirst: singleImm(520),
    scriptNotifications:
      notify570 !== null && notify571 !== null && notify572 !== null
        ? { 570: notify570, 571: notify571, 572: notify572 }
        : null,
    observedScriptNotifications: { 570: notify570, 571: notify571, 572: notify572 },
    textCp932First: singleImm(611),
    screenMosaicFirst: extractScreenMosaicFirst(),
    rootStart,
    tilePlaneCommand,
    movieInputQuery,
    movieInputGate,
    hasLegacyMain2,
    hasLegacyAnm,
    main98ControlCode,
    hasView3d,
    view3dBase,
    hasChangeWP,
    configFormat,
    legacy23DisplayLogLimitSlot: findLegacy23DisplayLogLimitSlot(bytes, slotOffset, main.count),
    ...(main.count < 869 && nativeEarlyTextTaskKind47Evidence(bytes, inspected)
      ? { earlyTextTaskKind47: true }
      : {}),
    hasUtf8FromCP932At1063: main.count > 1063 && isUtf8FromCP932Stub(bytes, slotOffset(1063)),
    wrapperEvidence: nativeWrapperEvidence(bytes, inspected),
    midEmote: nativeMidEmoteEvidence(bytes, inspected),
    textToSpeech: nativeTextToSpeechEvidence(bytes, inspected),
  };
}

/**
 * Resolve only the newly reviewed common records for this World. Structural
 * admission still inherits its existing ABI; lack of evidence retains the
 * previous pending binding rather than granting the new active operations.
 * Explicit profile-only callers already provide the reviewed ABI contract.
 * @param {string} profile
 * @param {import('../../types/engine.d.ts').NativeExecutableBytes | null | undefined} executable
 */
export function nativeFESCommonHeadsForExecutable(profile, executable) {
  const registration = nativeABI(profile).fes.commonHeads,
    additions = new Set(['mid-common-resetactive-null', 'mid-common-lockactive-int32']);
  if (!executable?.bytes || !registration.reviewedBindings.some((id) => additions.has(id)))
    return registration;
  const inspection = inspectNativePE(executable.bytes);
  if (inspection && nativeMidActiveFESEvidence(executable.bytes, inspection)) return registration;
  return {
    ...registration,
    reviewedBindings: registration.reviewedBindings.filter((id) => !additions.has(id)),
  };
}

/**
 * Reuse a verified ABI's level packet directly; structural reuse checks the
 * current bytes. This is execution capability data, independent of observation.
 * @param {string} profile
 * @param {import('../../types/engine.d.ts').NativeExecutableBytes | null | undefined} executable
 */
export function nativeM2LevelMessageForExecutable(profile, executable) {
  const abi = nativeABI(profile),
    message = abi.sound.m2LevelArrayMessage;
  if (message === undefined) return null;
  if (!executable || (executable.sha256 && executable.sha256 === abi.executableSha256))
    return message;
  const inspection = inspectNativePE(executable.bytes);
  return inspection && nativeMidSoundLevelsEvidence(executable.bytes, inspection) ? message : null;
}

/**
 * Newly recovered text-stream semantics belong to the verified executable's
 * contract. Other bytes require the connected producer/receiver/PCM proof;
 * missing proof retains the previous behavior. Profile-only clients explicitly
 * supply that verified ABI contract.
 * @param {string} profile
 * @param {import('../../types/engine.d.ts').NativeExecutableBytes | null | undefined} executable
 */
export function nativeTextToSpeechForExecutable(profile, executable) {
  if (!nativeABI(profile).sound.textToSpeech) return false;
  if (
    !executable ||
    (executable.sha256 && reviewedBuildRecord(executable.sha256)?.profile === profile)
  )
    return true;
  const inspection = inspectNativePE(executable.bytes);
  return !!inspection && nativeTextToSpeechEvidence(executable.bytes, inspection);
}

/**
 * @param {string} sha256
 * @returns {{ profile: string; narrowEncoding: NarrowEncoding; localized: boolean } | null}
 */
function reviewedBuildRecord(sha256) {
  if (!Object.hasOwn(reviewedBuilds, sha256)) return null;
  const entry = reviewedBuilds[sha256];
  return typeof entry === 'string'
    ? { profile: entry, narrowEncoding: 'cp932', localized: false }
    : {
        profile: entry.profile,
        narrowEncoding: entry.narrowEncoding ?? 'cp932',
        localized: Boolean(entry.localized),
      };
}

/**
 * @param {ProfileGameSource} game
 * @param {string} name
 * @returns {number}
 */
function executableDepth(game, name) {
  const path = typeof game.lookup === 'function' ? game.lookup(name)?.path : null;
  if (typeof path !== 'string') return 0;
  return path.replaceAll('\\', '/').split('/').length - 1;
}

/**
 * @param {ProfileGameSource} game
 * @param {string} [explicit]
 * @returns {Promise<SelectedNativeProfile>}
 */
export async function selectNativeProfile(game, explicit) {
  try {
    return await selectNativeProfileInner(game, explicit);
  } finally {
    if (typeof game?.clearExeCache === 'function') game.clearExeCache();
  }
}

/**
 * @param {ProfileGameSource} game
 * @param {string} [explicit]
 * @returns {Promise<SelectedNativeProfile>}
 */
async function selectNativeProfileInner(game, explicit) {
  const requested = explicit ? nativeABI(explicit).profile : null,
    names =
      typeof game.nativeExecutableNames === 'function'
        ? game.nativeExecutableNames()
        : typeof game.names === 'function'
          ? game.names('exe')
          : [];
  // Explicit executable-free authoring is a separate low-level boundary.
  // Production automatic content loading always requires a reviewed PE.
  if (requested && !names.length) return { profile: requested, module: null, executable: null };
  /** @type {ProfileCandidate[]} */
  const found = [],
    /** @type {ProfileCandidate[]} */
    fallback = [],
    /** @type {ProfileCandidate[]} */
    dynamic = [],
    /** @type {{ name: string; version: string | null; sha256: string; reason: string }[]} */
    observed = [],
    /** @type {{ name: string; version: string | null; sha256: string }[]} */
    unreviewedKnown = [];
  /** @type {Error | null} */
  let unreadableError = null;
  for (const name of names) {
    const raw =
        (typeof game.takeCachedExe === 'function' && game.takeCachedExe(name)) ||
        (await game.require(name)),
      // Bind verification and later resource reads to this owned snapshot.
      bytes = Uint8Array.from(raw),
      sha256 = await binaryIdentity(bytes);
    /** @type {string | null} */
    let version;
    try {
      version = readEngineVersion(bytes);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      unreadableError ??= new Error(
        `Native executable ${name}: version unreadable, SHA-256 ${sha256}: ${detail}`,
        { cause },
      );
      observed.push({ name, version: null, sha256, reason: 'version unreadable' });
      continue;
    }
    const build = reviewedBuildRecord(sha256),
      profile = build?.profile ?? null,
      abi = profile ? nativeABI(profile) : null;
    if (build && profile && abi) {
      observed.push({ name, version, sha256, reason: 'reviewed build' });
      if (version !== abi.engineVersion || (requested && requested !== profile))
        throw new Error(
          `Native executable ${name}: version ${version}, SHA-256 ${sha256}: does not match requested profile ${requested ?? profile}`,
        );
      found.push({
        profile,
        narrowEncoding: build.narrowEncoding,
        localized: build.localized,
        bytes,
        sha256,
        name,
        depth: executableDepth(game, name),
      });
      continue;
    }
    const versionABI = version ? nativeABIByVersion(version) : null;
    const verified = versionABI ? verifyNativeExecutableStructure(bytes, versionABI) : null;
    const structuralAnchors =
      versionABI && verified && verified.mainCount <= versionABI.tables.main.count
        ? extractRuntimeNativeAnchors(bytes)
        : null;
    const placeholderDowngrade =
      versionABI?.plugins.emoteDriver === 'placeholder' && hasProvedNativeEmote(structuralAnchors);
    const modernAnchorDrift =
      versionABI?.capabilities?.utf8Text && structuralAnchors
        ? (structuralAnchors.soundFirst !== null &&
            structuralAnchors.soundFirst !== versionABI.sound.firstMessage + 2) ||
          (structuralAnchors.particleTaskMessageStart !== null &&
            structuralAnchors.particleTaskMessageStart !== versionABI.particle.taskMessageStart) ||
          (structuralAnchors.controlFirst !== null &&
            structuralAnchors.controlFirst !==
              mapABIMessage(versionABI.profile, 'screen', 'raw', 377)) ||
          (structuralAnchors.textCp932First !== null &&
            structuralAnchors.textCp932First !== versionABI.text.resourceMessages.first.cp932) ||
          (structuralAnchors.screenMosaicFirst !== null &&
            structuralAnchors.screenMosaicFirst !==
              (mapABIMessage(versionABI.profile, 'screen', 'raw', 516) ?? 516) - 9)
        : false;
    if (
      versionABI &&
      verified &&
      verified.mainCount <= versionABI.tables.main.count &&
      !placeholderDowngrade &&
      !modernAnchorDrift
    ) {
      observed.push({ name, version, sha256, reason: 'verified version structure fallback' });
      const anchors = structuralAnchors,
        refined = refineVerifiedNativeABI(versionABI, {
          executableSha256: sha256,
          anchors,
          structure: verified,
        });
      if (requested && requested !== versionABI.profile && requested !== refined.profile)
        throw new Error(
          `Native executable ${name}: version ${version}, SHA-256 ${sha256}: does not match requested profile ${requested}`,
        );
      fallback.push({
        profile: refined.profile,
        narrowEncoding: 'cp932',
        localized: localizedExecutablePattern.test(name),
        bytes,
        sha256,
        name,
        depth: executableDepth(game, name),
        abiObservation: runtimeNativeABIObservation(refined.profile) ?? {
          route: 'structural',
          executableSha256: sha256,
          structure: verified,
          anchors,
        },
      });
      continue;
    }
    if (typeof version === 'string') {
      const anchors = extractRuntimeNativeAnchors(bytes);
      const derived = anchors
        ? deriveRuntimeNativeABI({ engineVersion: version, executableSha256: sha256, anchors })
        : null;
      if (derived) {
        observed.push({ name, version, sha256, reason: 'runtime derived unregistered version' });
        if (requested && requested !== derived.profile)
          throw new Error(
            `Native executable ${name}: version ${version}, SHA-256 ${sha256}: does not match requested profile ${requested}`,
          );
        dynamic.push({
          profile: derived.profile,
          narrowEncoding: 'cp932',
          localized: localizedExecutablePattern.test(name),
          bytes,
          sha256,
          name,
          depth: executableDepth(game, name),
          abiObservation: runtimeNativeABIObservation(derived.profile) ?? undefined,
        });
        continue;
      }
    }
    observed.push({ name, version, sha256, reason: 'unreviewed executable fingerprint' });
    if (versionABI) unreviewedKnown.push({ name, version, sha256 });
  }
  const candidates = found.length ? found : fallback.length ? fallback : dynamic;
  if (!candidates.length) {
    if (unreadableError) throw unreadableError;
    if (unreviewedKnown.length) {
      const first = unreviewedKnown[0];
      throw new Error(
        `Native executable ${first.name}: version ${first.version}, SHA-256 ${first.sha256}: unreviewed executable fingerprint`,
      );
    }
    throw new Error(
      `A unique reviewed CatSystem2 executable fingerprint is required. Found ${JSON.stringify(observed)}.`,
    );
  }
  let selected = candidates;
  if (selected.length > 1) {
    const shallowest = Math.min(...selected.map((item) => item.depth));
    selected = selected.filter((item) => item.depth === shallowest);
  }
  if (selected.length > 1) {
    const localized = selected.filter((item) => item.localized);
    if (localized.length === 1) selected = localized;
  }
  if (selected.length > 1) {
    const versions = new Set(selected.map((item) => nativeABI(item.profile).engineVersion));
    if (versions.size === 1) {
      const canonical = selected.filter(
        (item) =>
          (item.name.replaceAll('\\', '/').split('/').pop() ?? '').toLowerCase() === 'cs2.exe',
      );
      if (canonical.length === 1) selected = canonical;
    }
  }
  if (selected.length !== 1)
    throw new Error(
      `A unique reviewed CatSystem2 executable fingerprint is required. Found ${JSON.stringify(observed)}.`,
    );
  const { profile, narrowEncoding, name, bytes, sha256, abiObservation } = selected[0];
  return {
    profile,
    ...(narrowEncoding !== 'cp932' ? { narrowEncoding } : {}),
    module: nativeModuleMetadata(profile, { name, resource: readPEVersionResource(bytes) }),
    executable: {
      name,
      bytes,
      sha256,
      ...(abiObservation ? { abiObservation: { ...abiObservation, name } } : {}),
    },
  };
}

/**
 * @param {unknown} profile
 * @returns {NativeABI | null}
 */
function tryNativeABI(profile) {
  try {
    return typeof profile === 'string' ? nativeABI(profile) : null;
  } catch {
    return null;
  }
}

/**
 * @param {ProfileGameSource} game
 * @param {NativeWorldCheckpoint} state
 * @param {string} [explicit]
 * @returns {Promise<SelectedNativeProfile>}
 */
export async function selectNativeCheckpointProfile(game, state, explicit) {
  const savedProfileName = state.configuration?.profile;
  const coldDynamic =
    typeof savedProfileName === 'string' &&
    savedProfileName.startsWith('dynamic-engine-') &&
    !tryNativeABI(savedProfileName);
  /** @type {SelectedNativeProfile | null} */
  let selected = null;
  if (coldDynamic) {
    const coldExplicit =
      typeof explicit === 'string' &&
      explicit.startsWith('dynamic-engine-') &&
      !tryNativeABI(explicit)
        ? undefined
        : explicit;
    selected = await selectNativeProfile(game, coldExplicit);
  }
  const profile = nativeABI(/** @type {string} */ (savedProfileName)).profile;
  const origin = runtimeNativeABIObservation(profile);
  if (
    explicit &&
    nativeABI(explicit).profile !== profile &&
    !(origin?.route === 'structural' && origin.templateProfile === nativeABI(explicit).profile)
  )
    throw new Error('Checkpoint does not match the requested native profile');
  if (!selected) selected = await selectNativeProfile(game, explicit);
  if (selected.profile !== profile)
    throw new Error('Checkpoint does not match the current native profile');
  const saved = nativeModuleMetadata(profile, state.nativeModule),
    current = selected.module;
  if (
    Boolean(saved) !== Boolean(current) ||
    (saved &&
      current &&
      (saved.name !== current.name ||
        saved.resource.length !== current.resource.length ||
        saved.resource.some((byte, i) => byte !== current.resource[i])))
  )
    throw new Error('Checkpoint main module differs from the current reviewed executable');
  return selected;
}
