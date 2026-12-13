// SPDX-License-Identifier: MPL-2.0
// Inspect data directories only. No native image is mapped or executed here.
import { Binary } from '../binary.mjs';
import { nativeABI } from './abi/index.mjs';
import { StartupBlowfish } from './startup-blowfish.mjs';
import { checkNativeStartupAuthor, nativeStartupCode } from './startup-author.mjs';

// Bounded lookup of a named type/name, independent of executable code sections.
export function findNativeStartupResource(bytes, type, name, language = 0) {
  const b = new Binary(bytes, 'PE startup resource');
  if (!b.magic('MZ')) return null;
  const pe = b.u32(0x3c);
  if (!b.magic('PE\0\0', pe)) throw new Error('Invalid PE signature');
  const optional = pe + 24,
    magic = b.u16(optional),
    directory = optional + (magic === 0x10b ? 96 : magic === 0x20b ? 112 : 0);
  if (directory === optional) throw new Error('Unsupported PE optional header');
  const rva = b.u32(directory + 16),
    size = b.u32(directory + 20);
  if (!rva || !size) return null;
  const sections = Array.from({ length: b.u16(pe + 6) }, (_, i) => {
    const at = optional + b.u16(pe + 20) + i * 40;
    return { rva: b.u32(at + 12), size: b.u32(at + 16), offset: b.u32(at + 20) };
  });
  const map = (address, length) => {
    const section = sections.find((s) => address >= s.rva && address + length <= s.rva + s.size);
    if (!section) throw new Error('PE resource RVA exceeds file sections');
    const at = section.offset + address - section.rva;
    b.range(at, length);
    return at;
  };
  const base = map(rva, size),
    range = (at, length) => {
      if (at < 0 || at + length > size) throw new Error('Invalid PE startup resource offset');
      return base + at;
    },
    identifier = (value) => {
      if (!(value & 0x80000000)) return value;
      const at = range(value & 0x7fffffff, 2),
        length = b.u16(at);
      return new TextDecoder('utf-16le').decode(
        b.range(range(at - base + 2, length * 2), length * 2),
      );
    };
  let offset = 0;
  for (const key of [type, name]) {
    const at = range(offset, 16),
      count = b.u16(at + 12) + b.u16(at + 14);
    range(offset + 16, count * 8);
    let target = null;
    for (let i = 0; i < count; i++) {
      const entry = at + 16 + i * 8;
      if (identifier(b.u32(entry)) === key) {
        target = b.u32(entry + 4);
        break;
      }
    }
    if (target === null) return null;
    if (!(target & 0x80000000)) throw new Error('Invalid PE startup resource nesting');
    offset = target & 0x7fffffff;
  }
  const at = range(offset, 16),
    count = b.u16(at + 12) + b.u16(at + 14);
  range(offset + 16, count * 8);
  const languages = new Map();
  for (let i = 0; i < count; i++) {
    const entry = at + 16 + i * 8,
      id = b.u32(entry),
      target = b.u32(entry + 4);
    if (target & 0x80000000) throw new Error('Invalid PE startup resource language entry');
    const data = range(target, 16),
      length = b.u32(data + 4),
      address = b.u32(data);
    languages.set(id, { size: length, read: () => b.range(map(address, length), length) });
  }
  // The existing Win32 resource service's neutral-language fallback order.
  for (const candidate of [0, language & 65535, language & 0x3ff, 0x411, 0x11, 0x409])
    if (languages.has(candidate)) return languages.get(candidate);
  return languages.values().next().value ?? null;
}

function cString(bytes) {
  const end = bytes.indexOf(0);
  return bytes.subarray(0, end < 0 ? bytes.length : end);
}

function extractCompiledDefaultStartupKey(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 256) return null;
  let b;
  try {
    b = new Binary(bytes, 'PE startup key');
    if (!b.magic('MZ')) return null;
    const pe = b.u32(0x3c);
    if (!b.magic('PE\0\0', pe)) return null;
    const optional = pe + 24;
    if (b.u16(optional) !== 0x10b || b.u16(pe + 20) < 96) return null;
    const imageBase = b.u32(optional + 28),
      sectionCount = b.u16(pe + 6),
      sections = [];
    for (let i = 0; i < sectionCount; i++) {
      const at = optional + b.u16(pe + 20) + i * 40,
        virtualSize = b.u32(at + 8),
        rva = b.u32(at + 12),
        rawSize = b.u32(at + 16),
        rawOffset = b.u32(at + 20),
        characteristics = b.u32(at + 36);
      if (rawOffset + rawSize > bytes.length) continue;
      sections.push({
        va: imageBase + rva,
        size: Math.max(virtualSize, rawSize),
        rawOffset,
        rawSize,
        executable: (characteristics & 0x20000000) !== 0,
      });
    }
    const vaFromRaw = (raw) => {
        const s = sections.find((sec) => raw >= sec.rawOffset && raw < sec.rawOffset + sec.rawSize);
        return s ? s.va + (raw - s.rawOffset) : -1;
      },
      rawFromVA = (va) => {
        const s = sections.find((sec) => va >= sec.va && va < sec.va + sec.size);
        return s && va - s.va < s.rawSize ? s.rawOffset + (va - s.va) : -1;
      },
      readAsciiCStringAtVA = (va, maxLength = 64) => {
        const raw = rawFromVA(va);
        if (raw < 0) return null;
        const limit = Math.min(bytes.length, raw + maxLength + 1);
        let end = raw;
        while (end < limit && bytes[end] !== 0) {
          if (bytes[end] < 0x20 || bytes[end] > 0x7e) return null;
          end++;
        }
        if (end === raw || end >= limit || bytes[end] !== 0) return null;
        return bytes.subarray(raw, end);
      },
      findStringVAs = (needle) => {
        const encoded = new TextEncoder().encode(`${needle}\0`),
          vas = [];
        for (let i = 0; i + encoded.length <= bytes.length; i++) {
          let matched = true;
          for (let j = 0; j < encoded.length; j++) {
            if (bytes[i + j] !== encoded[j]) {
              matched = false;
              break;
            }
          }
          if (matched) {
            const va = vaFromRaw(i);
            if (va > 0) vas.push(va);
          }
        }
        return vas;
      };
    const vcodeVAs = findStringVAs('V_CODE');
    if (!vcodeVAs.length) return null;
    for (const sec of sections) {
      if (!sec.executable) continue;
      const start = sec.rawOffset,
        end = sec.rawOffset + sec.rawSize;
      for (const vcodeVA of vcodeVAs) {
        const b0 = vcodeVA & 0xff,
          b1 = (vcodeVA >>> 8) & 0xff,
          b2 = (vcodeVA >>> 16) & 0xff,
          b3 = (vcodeVA >>> 24) & 0xff;
        for (let at = start + 8; at + 10 <= end; at++) {
          if (
            bytes[at] !== 0x68 ||
            bytes[at + 1] !== b0 ||
            bytes[at + 2] !== b1 ||
            bytes[at + 3] !== b2 ||
            bytes[at + 4] !== b3
          )
            continue;
          // Confirm nearby push "DATA" (FindResourceA(hMod, "DATA", "V_CODE")).
          let hasDataPush = false;
          for (let probe = at + 5; probe + 5 <= Math.min(end, at + 16); probe++) {
            if (bytes[probe] !== 0x68) continue;
            const text = readAsciiCStringAtVA(b.u32(probe + 1), 8);
            if (text && new TextDecoder('ascii').decode(text) === 'DATA') {
              hasDataPush = true;
              break;
            }
          }
          if (!hasDataPush) continue;
          // Look back for CBlowFish::Initialize(key, len) right before FindResourceA:
          // push <len> (6a len | 68 len32); push <keyVA> (68 keyVA); ... call <rel32> (e8 ...)
          const windowStart = Math.max(start, at - 40);
          for (let callAt = at - 5; callAt >= windowStart + 7; callAt--) {
            if (bytes[callAt] !== 0xe8) continue;
            for (
              let keyPush = callAt - 5;
              keyPush >= Math.max(windowStart + 2, callAt - 20);
              keyPush--
            ) {
              if (bytes[keyPush] !== 0x68) continue;
              const candidate = readAsciiCStringAtVA(b.u32(keyPush + 1), 64);
              if (!candidate) continue;
              const len = candidate.length;
              if (
                (keyPush >= windowStart + 2 &&
                  bytes[keyPush - 2] === 0x6a &&
                  bytes[keyPush - 1] === len) ||
                (keyPush >= windowStart + 5 &&
                  bytes[keyPush - 5] === 0x68 &&
                  b.u32(keyPush - 4) === len)
              ) {
                return candidate.slice();
              }
            }
          }
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function startupResourceCipher(bytes, language = 0) {
  const keyResource = findNativeStartupResource(bytes, 'KEY_CODE', 'KEY', language);
  let key = keyResource
    ? new TextEncoder().encode('open_cs2')
    : (extractCompiledDefaultStartupKey(bytes) ?? new TextEncoder().encode('open_cs2'));
  if (keyResource) {
    let source;
    // Original optional-key load/size/lock failures keep the default key.
    try {
      if (keyResource.size > 0 && keyResource.size <= 512) source = keyResource.read();
    } catch {
      source = undefined;
    }
    if (source) {
      if (source.length === 512)
        throw new RangeError('Startup KEY_CODE size 512 enters the original unsafe boundary');
      const decoded = Uint8Array.from(source, (byte) => byte ^ 0xcd);
      key = cString(decoded);
    }
  }
  return new StartupBlowfish(key);
}

export function readNativeStartupVCode2(bytes, language = 0) {
  const input =
    findNativeStartupResource(bytes, 'V_CODE2', 'DATA', language) ??
    findNativeStartupResource(bytes, 'V_CODE', 'DATA', language);
  if (!input || !input.size) return null;
  const cipher = startupResourceCipher(bytes, language),
    output = cipher.decryptResource(input.read()),
    code = cString(output);
  return code.length ? code.slice() : null;
}

export async function checkNativeStartupResources(world) {
  const { profile } = world,
    abi = nativeABI(profile),
    code = nativeStartupCode(world.startupDocument, abi.startup.verification),
    author = await checkNativeStartupAuthor(world, code);
  const executable = world.bootstrapOwner?.executable;
  if (executable) {
    const { name: file, bytes } = executable,
      language = world.configuration.fields.uiLanguage ?? 0,
      resource = (type, name) => findNativeStartupResource(bytes, type, name, language),
      cipher = startupResourceCipher(bytes, language);
    for (const type of ['V_CODE', 'V_CODE2']) {
      const input = resource(type, 'DATA');
      if (!input) continue;
      if (!input.size) throw new Error(`${file}: ${type}/DATA startup resource has size zero`);
      let output;
      try {
        output = cipher.decryptResource(input.read());
      } catch (cause) {
        throw new Error(`${file}: ${type}/DATA startup resource read failed`, { cause });
      }
      if (type === 'V_CODE') {
        const decrypted = cString(output),
          matchesCode = (candidate) =>
            code.length === candidate.length && code.every((v, i) => v === candidate[i]);
        // The open SDK build compares against literal open_cs2, while commercial
        // builds on the same engine version compare their decrypted V_CODE bytes.
        if (abi.startup.verification.comparison === 'open-cs2-literal') {
          const openLiteral = new TextEncoder().encode('open_cs2');
          if (!author && !(decrypted.length && matchesCode(decrypted)) && !matchesCode(openLiteral))
            throw new Error(`${file}: V_CODE/DATA does not match startup v_code`);
        } else if (!author && !matchesCode(decrypted)) {
          throw new Error(`${file}: V_CODE/DATA does not match startup v_code`);
        }
      }
    }
  }
}
