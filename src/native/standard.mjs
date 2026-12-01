// SPDX-License-Identifier: MPL-2.0
// Main-table standard primitives. IDs are not valid in the MOT/PTCL tables.
import { nativeReply, floatBits, bitsFloat, NATIVE_RESULT_SENTINEL } from '../kcs/vm.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { degreeToRadian, radianToDegree, x87AngleConversion } from '../ppi/numeric.mjs';
import { nativeCalendar } from './calendar.mjs';
import { nativeCommaFields, parseNativeResourceSelection } from './resource-selection.mjs';
import { nativeABI } from './abi/index.mjs';
import { nativeDataMapped, nativeDataPair, narrowPairPolicy } from './data-text.mjs';
import { nativeLogBytes } from '../kcs.mjs';

const value = (n) => {
  if (!Number.isInteger(n)) throw new TypeError('A native result must be a 32-bit integer');
  return nativeReply(1, n >>> 0);
};
const done = () => nativeReply(2);
const signedByte = (n) => (n << 24) >> 24;
const alphabetic = (n) => (n >= 65 && n <= 90) || (n >= 97 && n <= 122);

function cstring(m, address) {
  const bytes = [];
  for (let i = 0; ; i++) {
    const byte = m.load(address + i, 1);
    if (!byte) return Uint8Array.from(bytes);
    bytes.push(byte);
  }
}
function write(m, address, bytes, zeroes = 2) {
  const target = m.bytes(address, bytes.length + zeroes);
  target.set(bytes);
  target.fill(0, bytes.length);
}
function forwardsIntoSource(source, destination) {
  return (
    source.buffer === destination.buffer &&
    destination.byteOffset > source.byteOffset &&
    destination.byteOffset < source.byteOffset + source.byteLength
  );
}
function appendCString(m, address, tail, source, zeroes = 2) {
  const append = address + cstring(m, address).length;
  if (source !== undefined) {
    const from = m.bytes(source, tail.length + 1),
      to = m.bytes(append, from.length);
    if (forwardsIntoSource(from, to)) {
      // The original copies DWORDs and then individual bytes, including the
      // first NUL. With overlap, each read can see earlier stores.
      const input = new DataView(from.buffer, from.byteOffset, from.length),
        output = new DataView(to.buffer, to.byteOffset, to.length);
      let at = 0;
      for (; at + 4 <= from.length; at += 4) output.setUint32(at, input.getUint32(at, true), true);
      for (; at < from.length; at++) to[at] = from[at];
      const [buffer, offset] = m.region(address),
        end = buffer.indexOf(0, offset);
      if (end < 0) throw new Error('Native string append removed the terminating NUL');
      m.store(address + end - offset, 0, zeroes);
      return;
    }
  }
  write(m, append, tail, zeroes);
}
function formattedCString(services, m, address) {
  const bytes = formatBytes(services, m, address),
    end = bytes?.indexOf(0);
  return end >= 0 ? bytes.subarray(0, end) : bytes;
}
function sdkDebugMessage(bytes, limit) {
  return new TextDecoder('shift_jis').decode(nativeLogBytes(bytes, { escapePercent: true, limit }));
}
function doubleByte(bytes, at) {
  const lead = bytes[at],
    trail = bytes[at + 1];
  return (
    ((lead >= 0x81 && lead <= 0x9f) || (lead >= 0xe0 && lead <= 0xef)) &&
    ((trail >= 0x40 && trail <= 0x7e) || (trail >= 0x80 && trail <= 0xfc))
  );
}
function comparison(a, b, ignoreCase = false) {
  const lower = (n) => (ignoreCase && n >= 65 && n <= 90 ? n + 32 : n);
  for (let i = 0; ; i++) {
    const x = lower(a[i] || 0),
      y = lower(b[i] || 0);
    if (x !== y) return ignoreCase ? x - y : signedByte(x) - signedByte(y);
    if (!x) return 0;
  }
}
export function parseNativeIntegerPrefix(text) {
  let at = 0,
    negative = false,
    result = 0;
  if (text[at] === '-' || text[at] === '+') negative = text[at++] === '-';
  if (!/[0-9]/.test(text[at] || '')) return null;
  const hexadecimal = text[at] === '0' && /[xX]/.test(text[at + 1] || '');
  if (hexadecimal) at += 2;
  const radix = hexadecimal ? 16 : 10;
  while (at < text.length) {
    const digit = Number.parseInt(text[at], radix);
    if (!Number.isInteger(digit) || digit >= radix) break;
    result = (Math.imul(result, radix) + digit) | 0;
    at++;
  }
  if (!hexadecimal && text[at] === '.') return null;
  return { value: (negative ? -result : result) | 0, count: at };
}
export function parseNativeInteger(text) {
  return parseNativeIntegerPrefix(text)?.value ?? null;
}
function parseNativeFloat(text) {
  // These CRTs consume an ASCII decimal prefix, including a D exponent.
  const prefix = /^[\t-\r ]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?/.exec(text);
  return prefix ? Number.parseFloat(prefix[0].replace(/[dD]/, 'e')) : 0;
}
function format(services, m, address) {
  if (typeof services.format !== 'function') return undefined;
  const text = services.format(address, m);
  if (typeof text !== 'string') throw new TypeError('Native format service must return text');
  return text;
}
function formatBytes(services, m, address) {
  if (typeof services.formatBytes === 'function') {
    const bytes = services.formatBytes(address, m);
    if (!(bytes instanceof Uint8Array))
      throw new TypeError('Native byte formatter must return bytes');
    return bytes;
  }
  const text = format(services, m, address);
  return text === undefined ? undefined : encodeCP932(text);
}
function delimiters(bytes, formatted) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    // The formatted native checks an actual tab after a backslash.
    if (bytes[i] === 92 && bytes[i + 1] === (formatted ? 9 : 116)) {
      out.push(9);
      i++;
    } else out.push(bytes[i]);
  }
  return new Set(out);
}
function groupEnd(bytes, start) {
  let level = 0;
  for (let at = start; at < bytes.length; at++) {
    if (bytes[at] === 40) level++;
    if (bytes[at] === 41 && --level === 0) return at + 1;
  }
  return bytes.length;
}
function split(m, destination, bytes, separator, groups, stripLiteralGroup = true) {
  let at = 0,
    out = 0,
    separated = true,
    previous = 0;
  while (at < bytes.length) {
    const byte = bytes[at];
    if (groups && byte === 40) {
      if (alphabetic(previous) && !separated) m.store(destination + out++, 0, 1);
      const end = groupEnd(bytes, at),
        literal = stripLiteralGroup && bytes[at + 1] === 58,
        length = end - at;
      write(m, destination + out, bytes.subarray(at, end));
      if (literal) {
        if (length > 3)
          m.bytes(destination + out, length - 3).set(m.bytes(destination + out + 2, length - 3));
        if (length >= 2) m.store(destination + out + length - 3, 0, 1);
        out -= 3;
      }
      out += length;
      at = end;
      separated = false;
    } else if (separator.has(byte)) {
      if (!separated) m.store(destination + out++, 0, 1);
      separated = true;
      previous = 0;
      at++;
    } else {
      m.store(destination + out++, byte, 1);
      if (!groups && doubleByte(bytes, at)) m.store(destination + out++, bytes[++at], 1);
      previous = byte;
      separated = false;
      at++;
    }
  }
  m.store(destination + out, 0, 2);
}
function copyParenthesis(m, destination, source) {
  if (m.load(source, 1) !== 40) return 0;
  let size = 1,
    level = 1;
  m.store(destination, 40, 1);
  for (let byte; (byte = m.load(source + size, 1)); ) {
    m.store(destination + size++, byte, 1);
    if (byte === 40) level++;
    if (byte !== 41) continue;
    m.store(destination + size, 0, 2);
    if (!--level) return size;
  }
  m.store(destination + size, 0, 2);
  return size;
}
function splitLiveTokens(m, destination, source, separators, groups) {
  if (![destination, source, separators].every((address) => nativeDataMapped(m, address))) return;
  let read = 0,
    written = 0,
    separated = true,
    previous = 0;
  for (let byte; (byte = m.load(source + read, 1)); ) {
    if (groups && byte === 40) {
      if (alphabetic(previous) && !separated) m.store(destination + written++, 0, 1);
      const size = copyParenthesis(m, destination + written, source + read);
      read += size;
      written += size;
      separated = false;
    } else {
      let delimiter = m.load(separators, 1);
      for (let at = separators + 1; delimiter && delimiter !== byte; at++)
        delimiter = m.load(at, 1);
      if (delimiter) {
        if (!separated) m.store(destination + written++, 0, 1);
      } else m.store(destination + written++, byte, 1);
      previous = delimiter ? 0 : byte;
      separated = delimiter;
      read++;
    }
  }
  m.store(destination + written, 0, 2);
}
function listEntry(m, address, index) {
  let at = address;
  for (let i = 0; i < (index | 0) && m.load(at, 1); i++) at += cstring(m, at).length + 1;
  return { address: at, bytes: cstring(m, at) };
}
function indexOfBytes(haystack, needle, start = 0, pairPolicy = null) {
  for (
    let at = start;
    at < haystack.length;
    at += pairPolicy && nativeDataPair(haystack, at, pairPolicy) ? 2 : 1
  ) {
    let i = 0;
    while (i < needle.length && at + i < haystack.length && haystack[at + i] === needle[i]) i++;
    if (i === needle.length) return at;
  }
  return -1;
}
function indexOfLiveCString(machine, source, needle) {
  for (let offset = 0; machine.load(source + offset, 1); offset++) {
    let matched = 0;
    for (;;) {
      const next = machine.load(needle + matched, 1);
      if (!next) return offset;
      if (machine.load(source + offset + matched, 1) !== next) break;
      matched++;
    }
  }
  return -1;
}

// Services are synchronous host operations. A host that needs asynchronous I/O
// must suspend/retry the GCALL before invoking this dispatcher.
export function nativeStandard(id, args, m, services = {}) {
  if (services.profile && (id === 1 || id === 14))
    args = Array.from({ length: id === 1 ? 1 : 2 }, (_, i) =>
      i < args.length ? args[i] : m.nativeArgument(i),
    );
  const datePolicy =
    id === 11 && services.profile ? nativeABI(services.profile).calendar : undefined;
  if (datePolicy?.localDateReadsFrame)
    args = Array.from({ length: 7 }, (_, i) => (i < args.length ? args[i] : m.nativeArgument(i)));
  const calendar = nativeCalendar(id, args, services.profile);
  if (calendar !== undefined) return calendar;
  const requireArguments = (count) => {
    if (args.length !== count)
      throw new Error(
        `KCS native 0x${id.toString(16)} expects ${count} arguments; received ${args.length}`,
      );
  };
  const formatted = (at) => format(services, m, at);
  let a, b, out;
  switch (id) {
    // These exact pinned handlers return control 1 without storing their
    // output. GCALL initializes that word afresh and pushes its sentinel.
    case 0x8c:
    case 0x8e:
    case 0x225:
      return value(NATIVE_RESULT_SENTINEL);
    case 0:
    case 2:
    case 3:
      return done();
    case 1: {
      requireArguments(1);
      if (typeof services.log !== 'function') return undefined;
      const limit = services.profile && nativeABI(services.profile).text.debugPrintByteLimit;
      const message = limit ? formattedCString(services, m, args[0]) : formatted(args[0]);
      if (message === undefined) return undefined;
      services.log(limit ? sdkDebugMessage(message, limit) : message);
      return done();
    }
    case 4: {
      requireArguments(0);
      if (typeof services.clock !== 'function') return undefined;
      const milliseconds = services.clock();
      if (typeof milliseconds !== 'number' || !Number.isFinite(milliseconds))
        throw new TypeError('Native millisecond clock requires a finite platform value');
      return value(Math.trunc(milliseconds) >>> 0);
    }
    case 6:
      requireArguments(1);
      return value(args[0]);
    case 9:
      requireArguments(1);
      if (typeof services.exit !== 'function') return undefined;
      services.exit(Boolean(args[0]));
      return done();
    case 10:
      requireArguments(1);
      a = formatted(args[0]);
      if (a === undefined || typeof services.clipboard !== 'function') return undefined;
      services.clipboard(a.replaceAll('\\n', '\r\n'));
      return done();
    case 11: {
      requireArguments(7);
      for (const address of args) m.bytes(address, 4);
      const date = services.date ? services.date() : new Date();
      [
        date.getFullYear(),
        date.getMonth() + 1,
        date.getDay(),
        date.getDate(),
        date.getHours(),
        date.getMinutes(),
        date.getSeconds(),
      ].forEach((n, i) =>
        m.store(args[i], datePolicy?.localDateUsesSystemTimeWords ? n & 0xffff : n),
      );
      return done();
    }
    case 0x0d:
    case 0x0e:
    case 0x0f:
    case 0x10:
      requireArguments(2);
      b = id === 0x0e || id === 0x10 ? formattedCString(services, m, args[1]) : cstring(m, args[1]);
      if (b === undefined) return undefined;
      if (id >= 0x0f) appendCString(m, args[0], b, id === 0x0f ? args[1] : undefined);
      else {
        if (id === 0x0d && forwardsIntoSource(m.bytes(args[1], b.length + 1), m.bytes(args[0], 1)))
          throw new Error('Native string copy overlaps its unread source and terminating NUL');
        write(m, args[0], b);
      }
      return value(args[0]);
    case 0x11:
    case 0x12:
      requireArguments(1);
      a = id === 0x12 ? formattedCString(services, m, args[0]) : cstring(m, args[0]);
      return a === undefined ? undefined : value(a.length);
    case 0x13:
    case 0x14:
    case 0x15:
    case 0x16:
      requireArguments(2);
      if (id === 0x14 || id === 0x16) {
        a = formattedCString(services, m, args[0]);
        b = formattedCString(services, m, args[1]);
        // The two original formatter destinations are 1,024 bytes apart.
        const secondBeforeFirst =
          services.profile && nativeABI(services.profile).text.formattedComparisonSecondBeforeFirst;
        if (secondBeforeFirst) {
          if (a && b?.length >= 1024) a = b.subarray(1024);
        } else if (a?.length >= 1024 && b) {
          out = new Uint8Array(1024 + b.length);
          out.set(a.subarray(0, 1024));
          out.set(b, 1024);
          a = out;
        }
      } else {
        a = cstring(m, args[1]);
        b = cstring(m, args[0]);
      }
      return a === undefined || b === undefined ? undefined : value(comparison(a, b, id >= 0x15));
    case 0x17:
    case 0x18: {
      requireArguments(2);
      const [bytes, start] = m.region(args[0], 1),
        limit = args[1] >>> 0,
        pairs = narrowPairPolicy(
          services.narrowEncoding,
          services.profile ? nativeABI(services.profile).text.characterLengthPairs : undefined,
        );
      let at = start;
      for (let characters = 0; at < bytes.length && bytes[at]; characters++) {
        if (id === 0x18 && characters >= limit) break;
        const width = nativeDataPair(bytes, at, pairs) ? 2 : 1;
        if (id === 0x17 && at - start + width >= limit) break;
        at += width;
      }
      const kept = at - start;
      m.bytes(args[0] + kept, 2).fill(0);
      return value(kept);
    }
    case 0x19:
    case 0x1a: {
      requireArguments(1);
      a = formatted(args[0]);
      if (a === undefined) return undefined;
      if (id === 0x19) return value(parseNativeInteger(a) ?? 0);
      return value(floatBits(parseNativeFloat(a)));
    }
    case 0x1b:
      requireArguments(1);
      return value(m.allocate(args[0] >>> 0));
    case 0x1c:
      requireArguments(1);
      return value(Number(m.free(args[0])));
    case 0xed:
      requireArguments(1);
      m.free(args[0]);
      return done();
    case 0x1d:
      requireArguments(2);
      if (!services.files) return undefined;
      a = formatted(args[0]);
      b = formatted(args[1]);
      if (a === undefined || b === undefined) return undefined;
      return value(services.files.open(a, b));
    case 0x1e:
    case 0x1f: {
      requireArguments(4);
      if (!services.files) return undefined;
      const size = Math.imul(args[1], args[2]) >>> 0;
      if (id === 0x1e) {
        const bytes = services.files.read(args[3], size);
        if (bytes === null) return value(0);
        if (!(bytes instanceof Uint8Array) || bytes.length > size)
          throw new TypeError('Native file read must return a bounded Uint8Array or null');
        m.bytes(args[0], bytes.length).set(bytes);
        return value(bytes.length);
      }
      const written = services.files.write(args[3], m.bytes(args[0], size));
      return value(written === -1 ? 0 : written);
    }
    case 0x20:
      requireArguments(1);
      if (!services.files) return undefined;
      services.files.close(args[0]);
      return done();
    case 0x21:
    case 0x22:
      requireArguments(0);
      if (!services.random) return undefined;
      return value(
        id === 0x21
          ? services.random.rand()
          : floatBits(services.random.frand(services.math?.randomFloatUsesX87)),
      );
    case 0x23: {
      requireArguments(3);
      const [destination, source, size] = args,
        memory = services.profile && nativeABI(services.profile).memory,
        mmx = memory?.copyUsesMMX;
      if (mmx && !size) return done();
      // VM addresses are not raw process pointers. A native physical-NULL
      // shortcut does not qualify unknown VM spans; validate both below.
      const from = m.bytes(source, size),
        to = m.bytes(destination, size);
      const overlap =
        from.buffer === to.buffer &&
        to.byteOffset > from.byteOffset &&
        to.byteOffset < from.byteOffset + size;
      if (mmx && overlap && !(size & 3)) {
        // x86 MMX copies one forward 64-bit or 32-bit chunk at a time.
        const width = size & 7 ? 4 : 8;
        for (let offset = 0; offset < size; offset += width)
          to.set(from.subarray(offset, offset + width), offset);
      } else to.set(from);
      return done();
    }
    case 0x24:
      requireArguments(3);
      m.bytes(args[0], args[2]).fill(args[1]);
      return done();
    case 0x25: {
      requireArguments(3);
      const number = args[1] | 0,
        reversed = [];
      let remaining = Math.abs(number) | 0,
        digits = 0;
      if (!remaining) reversed.push(48);
      while (remaining) {
        if (digits === 3) {
          reversed.push(44);
          digits = 0;
        }
        const next = Math.trunc(remaining / 10);
        reversed.push((remaining - next * 10 + 48) & 255);
        remaining = next;
        digits++;
      }
      if (number < 0) reversed.push(45);
      else if (number > 0 && args[2]) reversed.push(43);
      write(m, args[0], reversed.reverse());
      return done();
    }
    case 0x26:
    case 0x27: {
      requireArguments(4);
      const limit = ((args[3] >>> 0) - 2) >>> 0,
        text = services.profile && nativeABI(services.profile).text,
        formattedTokens = id === 0x27 && !text?.formattedTokenBackslashT;
      if (id === 0x26 && text?.tokenLiveCopy) {
        const separators = delimiters(cstring(m, args[2]), false);
        let length = 0;
        while (length < limit) {
          const byte = m.load(args[1] + length, 1);
          if (!byte || separators.has(byte)) break;
          m.store(args[0] + length, byte, 1);
          length++;
        }
        m.store(args[0] + length, 0, 2);
        return value(length);
      }
      a =
        id === 0x26
          ? cstring(m, args[1])
          : formattedTokens
            ? formatBytes(services, m, args[1])
            : formattedCString(services, m, args[1]);
      if (a === undefined) return undefined;
      const separators = delimiters(cstring(m, args[2]), formattedTokens);
      let length = 0;
      while (length < a.length && length < limit && !separators.has(a[length])) length++;
      write(m, args[0], a.subarray(0, length));
      return value(length);
    }
    case 0x28: {
      requireArguments(1);
      const text = services.profile && nativeABI(services.profile).text;
      if (text?.doubleByteUnmappedSourceIsFalse && !nativeDataMapped(m, args[0])) return value(0);
      a = cstring(m, args[0]);
      return value(
        Number(
          nativeDataPair(a, 0, narrowPairPolicy(services.narrowEncoding, text?.doubleBytePairs)),
        ),
      );
    }
    case 0x29:
    case 0x2b: {
      requireArguments(3);
      const text = services.profile && nativeABI(services.profile).text,
        groups = id === 0x2b;
      if (groups ? text?.plainParenthesisTokens : text?.tokenSplitBytewise)
        splitLiveTokens(m, ...args, groups);
      else split(m, args[0], cstring(m, args[1]), new Set(cstring(m, args[2])), groups);
      return done();
    }
    case 0x2a: {
      requireArguments(3);
      const selected = listEntry(m, args[1], args[2]);
      if (services.profile && nativeABI(services.profile).text.listEntryLiveCopy) {
        m.copyString(args[0], selected.address);
        m.store(args[0] + cstring(m, args[0]).length, 0, 2);
        return value(Number(m.load(selected.address, 1) !== 0));
      }
      write(m, args[0], selected.bytes);
      return value(Number(selected.bytes.length > 0));
    }
    case 0x207: {
      requireArguments(3);
      // The wrapper clears its destination before reading the source. Aliases
      // must observe that byte; missing tokens do not clear a second byte.
      m.store(args[0], 0, 1);
      const text = services.profile ? nativeABI(services.profile).text : undefined;
      if (text?.spaceGroupUnmappedSourceIsEmpty && !nativeDataMapped(m, args[1])) return value(0);
      const source = cstring(m, args[1]),
        scratch = new Uint8Array(source.length * 2 + 8),
        memory = {
          load: (at) => new DataView(scratch.buffer).getUint8(at),
          store: (at, word, size) => {
            const view = new DataView(scratch.buffer);
            if (size === 1) view.setUint8(at, word);
            else view.setUint16(at, word, true);
          },
          bytes: (at, size) => scratch.subarray(at, at + size),
        };
      split(memory, 0, source, new Set([32]), true, !text?.plainParenthesisTokens);
      let at = 0,
        index = 0;
      while (index < args[2] >>> 0 && scratch[at]) {
        while (scratch[at]) at++;
        at++;
        index++;
      }
      const token = cstring(memory, at);
      if (token.length) write(m, args[0], token);
      return value(Number(Boolean(token.length)));
    }
    case 0x256: {
      requireArguments(2);
      const source = formatBytes(services, m, args[0]);
      if (source === undefined) return undefined;
      const selected = parseNativeResourceSelection(source);
      if (!selected) return value(0);
      if (selected.selectors.length > 64)
        throw new RangeError('Native resource selector exceeds its original 64-word scratch');
      write(m, args[1], selected.base, 1);
      return value(1);
    }
    case 0x388: {
      requireArguments(2);
      const replacement = formatBytes(services, m, args[1]);
      if (replacement === undefined) return undefined;
      // Both lists are snapshotted before the first destination byte is cleared.
      const fields = nativeCommaFields(replacement),
        previous = nativeCommaFields(cstring(m, args[0]));
      m.store(args[0], 0, 1);
      let offset = 0;
      fields.forEach((field, index) => {
        const selected =
          field.length === 1 && field[0] === 64 ? (previous[index] ?? Uint8Array.of(48)) : field;
        if (index) write(m, args[0] + offset++, Uint8Array.of(44), 1);
        write(m, args[0] + offset, selected, 1);
        offset += selected.length;
      });
      return done();
    }
    case 0x2c: {
      requireArguments(4);
      const live = services.profile && nativeABI(services.profile).text.listJoinLiveCopy;
      if (live) m.store(args[0], 0, 1);
      out = [];
      let selected = listEntry(m, args[1], args[2]),
        index = Math.max(0, args[2] | 0);
      const last = (args[3] | 0) === -1 ? 0x7fffffff : args[3] | 0;
      while (selected.bytes.length && index <= last) {
        if (live) {
          appendCString(m, args[0], selected.bytes, selected.address, 1);
          m.store(args[0] + cstring(m, args[0]).length, 32, 2);
        } else out.push(...selected.bytes, 32);
        const length = live ? cstring(m, selected.address).length : selected.bytes.length;
        index++;
        if (index <= last) selected = listEntry(m, selected.address + length + 1, 0);
      }
      if (!live) write(m, args[0], out, 1);
      return done();
    }
    case 0x2d: {
      requireArguments(4);
      const [destination, , needle, replacement] = args,
        needleLength = cstring(m, needle).length,
        replacementLength = cstring(m, replacement).length;
      let source = args[1],
        written = 0;
      m.store(destination, 0, 1);
      for (let found; (found = indexOfLiveCString(m, source, needle)) >= 0; ) {
        const advance = found + needleLength;
        if (!advance) throw new Error('KCS replacement with an empty needle does not advance');
        for (let i = 0; i < found; i++) m.store(destination + written++, m.load(source + i, 1), 1);
        for (let i = 0; i < replacementLength; i++)
          m.store(destination + written++, m.load(replacement + i, 1), 1);
        source += advance;
      }
      m.store(destination + written, 0, 2);
      appendCString(m, destination, cstring(m, source), source, 1);
      return done();
    }
    case 0x2e: {
      requireArguments(2);
      let region;
      try {
        region = m.region(args[0] >>> 0);
      } catch {
        return done();
      }
      const [buffer, start] = region,
        end = buffer.indexOf(0, start);
      if (end < 0) throw new Error('Native percent operand is not NUL terminated');
      if (end > start && buffer[end - 1] === 37) {
        const number = parseNativeInteger(
          new TextDecoder('shift_jis').decode(buffer.subarray(start, end)),
        );
        if (number === null) return done();
        const baseWord = args[1] >>> 0,
          base = Math.fround(baseWord),
          precision = services.profile && nativeABI(services.profile).text.percentProduct;
        let product;
        if (precision === 'x87-integer') {
          // FILD loads a signed DWORD exactly. Only a negative base goes
          // through the unsigned conversion addition before FIMUL.
          product = Math.fround(number * (baseWord >= 0x80000000 ? base : baseWord));
        } else if (precision === 'final-f32') product = number * base;
        else product = Math.fround(Math.fround(number) * base);
        const scaled = Math.fround(product / 100);
        const n =
          Number.isFinite(scaled) && scaled >= -2147483648 && scaled < 2147483648
            ? Math.trunc(scaled)
            : -2147483648;
        write(m, args[0], encodeCP932(String(n)), 1);
      }
      return done();
    }
    case 0x2f:
    case 0x30: {
      requireArguments(1);
      a = id === 0x30 ? formatBytes(services, m, args[0]) : cstring(m, args[0]);
      if (a === undefined) return undefined;
      const policy = narrowPairPolicy(
        services.narrowEncoding,
        services.profile
          ? nativeABI(services.profile).text[
              id === 0x2f ? 'characterLengthPairs' : 'formattedCharacterLengthPairs'
            ]
          : undefined,
      );
      let count = 0;
      for (let at = 0; at < a.length; count++) at += nativeDataPair(a, at, policy) ? 2 : 1;
      return value(count);
    }
    case 0x31: {
      requireArguments(2);
      a = cstring(m, args[0]);
      b = cstring(m, args[1]);
      const policy = narrowPairPolicy(
        services.narrowEncoding,
        services.profile ? nativeABI(services.profile).text.characterLengthPairs : undefined,
      );
      out = indexOfBytes(a, b, 0, policy ?? 'standard');
      return value(out < 0 ? a.length : out);
    }
    case 0x32:
    case 0x33:
    case 0x34:
    case 0x35:
    case 0x36:
    case 0x37:
    case 0x38:
    case 0x39:
    case 0x3a:
    case 0x3c:
      requireArguments(1);
      a = bitsFloat(args[0]);
      out = {
        0x32: Math.sin,
        0x33: Math.cos,
        0x34: Math.tan,
        0x35: Math.asin,
        0x36: Math.acos,
        0x37: Math.atan,
        0x38: Math.ceil,
        0x39: Math.abs,
        0x3a: Math.floor,
        0x3c: Math.sqrt,
      }[id](a);
      return value(floatBits(out));
    case 0x3e:
    case 0x3f: {
      requireArguments(1);
      const angle = bitsFloat(args[0]),
        toRadians = id === 0x3e;
      if (!services.profile || !nativeABI(services.profile).math?.anglesUseX87)
        return value(floatBits(toRadians ? degreeToRadian(angle) : radianToDegree(angle)));
      return value(floatBits(x87AngleConversion(angle, toRadians)));
    }
    case 0x3b:
    case 0x3d:
      requireArguments(2);
      a = bitsFloat(args[0]);
      b = bitsFloat(args[1]);
      out = id === 0x3b ? a % b : Math.pow(a, b);
      return value(floatBits(id === 0x3b && a === 0 ? 0 : out));
    case 0x40:
      requireArguments(1);
      return value(Math.abs(args[0] | 0));
    case 0x41:
      requireArguments(0);
      return nativeReply(4);
    default:
      return undefined;
  }
}
