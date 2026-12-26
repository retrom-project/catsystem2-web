// SPDX-License-Identifier: MPL-2.0
// Optional identity diagnostics, not a loader or a condition for JS playback.
export const VERIFIED_EMOTE_DRIVER_RECORDS = Object.freeze({
  '85eb459e94e74ab608f649eb7fb440f2526e90aaa1af7276ed01dc10018903ce': Object.freeze({
    sha256: '85eb459e94e74ab608f649eb7fb440f2526e90aaa1af7276ed01dc10018903ce',
    buildDate: '2017-02-10',
    psbKey: 742877301,
    exports: 12,
  }),
  cf6131d9aa3053ec57cb540ea95d7427198870ef3a916329bf478f6f09a6f629: Object.freeze({
    sha256: 'cf6131d9aa3053ec57cb540ea95d7427198870ef3a916329bf478f6f09a6f629',
    buildDate: '2020-03-10',
    psbKey: 413413189,
    exports: 15,
  }),
  bddcac8d0a6a7df2264c0b59ab71eda809bf0f540fed93b4e85970087ad1857f: Object.freeze({
    sha256: 'bddcac8d0a6a7df2264c0b59ab71eda809bf0f540fed93b4e85970087ad1857f',
    buildDate: '2015-09-30',
    psbKey: 413413189,
    exports: 12,
  }),
  '7934a8ec4baa332ce8421c45dcc3e266ece199cb70ac4e0d343fbe6dccbf5e4d': Object.freeze({
    sha256: '7934a8ec4baa332ce8421c45dcc3e266ece199cb70ac4e0d343fbe6dccbf5e4d',
    buildDate: '2014-09-08',
    psbKey: 1151155262,
    exports: 10,
  }),
  d64344cca91eec04c6b960bea2b370e5df6b430691186c9ebdd673bd4df19eb9: Object.freeze({
    sha256: 'd64344cca91eec04c6b960bea2b370e5df6b430691186c9ebdd673bd4df19eb9',
    buildDate: '2021-11-24',
    psbKey: 1151155262,
    exports: 16,
  }),
});
export const VERIFIED_EMOTE_DRIVERS = Object.freeze(Object.keys(VERIFIED_EMOTE_DRIVER_RECORDS));
const warned = new Set();
const XORSHIFT_X1 = 123456789;
const XORSHIFT_X2 = 362436069;
const XORSHIFT_X3 = 521288629;

export function extractEmotePSBKey(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 0x100) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0, true) !== 0x5a4d) return null;
  const pe = view.getUint32(60, true);
  if (pe + 24 > bytes.length || view.getUint32(pe, true) !== 0x4550) return null;
  const sectionCount = view.getUint16(pe + 6, true),
    optionalSize = view.getUint16(pe + 20, true),
    optional = pe + 24;
  if (optional + optionalSize + sectionCount * 40 > bytes.length) return null;
  if (view.getUint16(optional, true) !== 0x10b) return null;
  const imageBase = view.getUint32(optional + 28, true),
    sections = [];
  for (let i = 0; i < sectionCount; i++) {
    const at = optional + optionalSize + i * 40;
    sections.push({
      virtualSize: view.getUint32(at + 8, true),
      virtualAddress: view.getUint32(at + 12, true),
      rawSize: view.getUint32(at + 16, true),
      rawOffset: view.getUint32(at + 20, true),
    });
  }
  const vaToOffset = (va) => {
    const rva = (va - imageBase) >>> 0;
    for (const s of sections) {
      const span = Math.max(s.virtualSize, s.rawSize);
      if (rva >= s.virtualAddress && rva < s.virtualAddress + span) {
        const off = s.rawOffset + (rva - s.virtualAddress);
        if (off < bytes.length) return off;
      }
    }
    return null;
  };
  const readAsciiDecimal = (offset) => {
    let text = '';
    for (let i = offset; i < bytes.length && text.length < 16; i++) {
      const ch = bytes[i];
      if (ch === 0) break;
      if (ch < 0x30 || ch > 0x39) return null;
      text += String.fromCharCode(ch);
    }
    return text.length >= 6 && text.length <= 10 ? Number(text) >>> 0 : null;
  };
  const code = sections[0];
  if (!code) return null;
  const start = code.rawOffset,
    end = Math.min(bytes.length - 24, code.rawOffset + code.rawSize);
  for (let i = start; i < end; i++) {
    if (view.getUint32(i, true) !== XORSHIFT_X1) continue;
    let hasX2 = false,
      hasX3 = false;
    for (let j = i + 4; j < Math.min(end, i + 40); j++) {
      const w = view.getUint32(j, true);
      if (w === XORSHIFT_X2) hasX2 = true;
      else if (hasX2 && w === XORSHIFT_X3) {
        hasX3 = true;
        break;
      }
    }
    if (!hasX3) continue;
    for (let back = i - 5; back >= Math.max(start, i - 64); back--) {
      if (bytes[back] !== 0x68) continue;
      const va = view.getUint32(back + 1, true),
        strOff = vaToOffset(va);
      if (strOff === null) continue;
      const parsed = readAsciiDecimal(strOff);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

export async function describeEmoteDriver(
  bytes,
  {
    name = 'emotedriver.dll',
    verified = VERIFIED_EMOTE_DRIVERS,
    warn = (message) => console.warn(message),
  } = {},
) {
  const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  let build = 'unknown';
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      pe = view.getUint32(60, true);
    if (view.getUint16(0, true) === 0x5a4d && view.getUint32(pe, true) === 0x4550)
      build =
        'timestamp-' +
        view
          .getUint32(pe + 8, true)
          .toString(16)
          .padStart(8, '0');
  } catch {
    /* Missing metadata never blocks the same JS implementation. */
  }
  if (!verified.includes(sha256)) {
    const key = name + '/' + sha256;
    if (!warned.has(key)) {
      warned.add(key);
      warn(
        'Unverified E-mote driver ' +
          name +
          ': build=' +
          build +
          ', sha256=' +
          sha256 +
          '; continuing with emote-js',
      );
    }
  }
  const psbKey = extractEmotePSBKey(bytes) ?? VERIFIED_EMOTE_DRIVER_RECORDS[sha256]?.psbKey ?? null;
  return { name, build, sha256, psbKey, implementation: 'emote-js' };
}
export async function diagnoseMountedEmoteDriver(game, options) {
  for (const name of game.names?.('dll') ?? []) {
    if (name.replaceAll('\\', '/').split('/').at(-1).toLowerCase() !== 'emotedriver.dll') continue;
    const bytes = await game.read(name);
    if (bytes) return describeEmoteDriver(bytes, { ...options, name });
  }
  return null;
}
