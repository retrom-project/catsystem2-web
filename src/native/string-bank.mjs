// SPDX-License-Identifier: MPL-2.0
import { nativeABIBehavior } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { parseNativeIntegerPrefix } from './standard.mjs';
import { copyDisplayTextSpans, sliceDisplayTextSpans } from './data-text.mjs';

const decoder = new TextDecoder('shift_jis');
function cstring(machine, address) {
  const bytes = [];
  for (let at = address; ; at++) {
    const byte = machine.load(at, 1);
    if (!byte) return Uint8Array.from(bytes);
    bytes.push(byte);
  }
}
function mapped(machine, address) {
  try {
    machine.region(address >>> 0, 1);
    return true;
  } catch {
    return false;
  }
}

function expandStringBytes(source, entries, displayEntries, sourceSpans = []) {
  const out = [],
    spans = [];
  copyDisplayTextSpans(sourceSpans, source.length);
  const retain = (at) => {
    const sourceSpan = sourceSpans.find(
      (span) => at >= span.offset && at < span.offset + span.length,
    );
    if (sourceSpan) {
      const last = spans.at(-1);
      if (last && last.offset + last.length === out.length && last.encoding === sourceSpan.encoding)
        last.length++;
      else spans.push({ offset: out.length, length: 1, encoding: sourceSpan.encoding });
    }
    out.push(source[at]);
  };
  for (let at = 0; at < source.length && source[at]; ) {
    if (
      source[at] === 36 &&
      source[at + 1] === 115 &&
      source[at + 2] === 116 &&
      source[at + 3] === 114
    ) {
      // Native parsing is signed decimal/hex with no whitespace skipping.
      let suffix = '';
      for (let i = at + 4; i < source.length && source[i] && source[i] < 128; i++)
        suffix += String.fromCharCode(source[i]);
      const number = parseNativeIntegerPrefix(suffix);
      if (number) {
        if (!entries) throw new Error('Native string expansion requires the caller string bank');
        const replacement = entries.get(number.value >>> 0);
        if (replacement) {
          if (displayEntries)
            for (const span of displayEntries.get(number.value >>> 0) ?? [])
              spans.push({ ...span, offset: out.length + span.offset });
          for (const byte of replacement) out.push(byte);
        }
        at += number.count + 4;
        continue;
      }
    }
    retain(at++);
  }
  const bytes = Uint8Array.from(out);
  return { bytes, spans: copyDisplayTextSpans(spans, bytes.length) };
}

export class NativeStringBank {
  constructor() {
    this.entries = new Map();
    this.displaySpans = new Map();
    this.dirty = false;
  }
  get(index) {
    const bytes = this.entries.get(index >>> 0);
    return bytes === undefined ? undefined : decoder.decode(bytes);
  }
  set(index, text) {
    const bytes = encodeCP932(text);
    this.setBytes(
      index,
      bytes,
      bytes.length ? [{ offset: 0, length: bytes.length, encoding: 'cp932' }] : [],
    );
  }
  getBytes(index) {
    return this.entries.get(index >>> 0);
  }
  setBytes(index, bytes, displaySpans = []) {
    const end = bytes.indexOf(0);
    const length = end < 0 ? bytes.length : end;
    const spans = copyDisplayTextSpans(displaySpans, bytes.length);
    this.entries.set(index >>> 0, bytes.slice(0, length));
    const retained = sliceDisplayTextSpans(spans, 0, length);
    if (retained.length) this.displaySpans.set(index >>> 0, retained);
    else this.displaySpans.delete(index >>> 0);
    this.dirty = true;
  }
  markDisplayCP932(index) {
    const bytes = this.getBytes(index);
    if (bytes === undefined) throw new Error('Display provenance requires an existing string');
    if (bytes.length)
      this.displaySpans.set(index >>> 0, [{ offset: 0, length: bytes.length, encoding: 'cp932' }]);
    else this.displaySpans.delete(index >>> 0);
  }
  copy(target, source) {
    const bytes = this.getBytes(source);
    this.setBytes(target, bytes ?? new Uint8Array(), this.displaySpans.get(source >>> 0) ?? []);
  }
  expandBytes(source) {
    return expandStringBytes(source, this.entries).bytes;
  }
  expandDisplayBytes(source, sourceSpans = []) {
    return expandStringBytes(source, this.entries, this.displaySpans, sourceSpans);
  }
  expand(text) {
    return decoder.decode(this.expandBytes(encodeCP932(text)));
  }
  snapshot() {
    return {
      entries: structuredClone(this.entries),
      displaySpans: structuredClone(this.displaySpans),
      dirty: this.dirty,
    };
  }
  restore(state) {
    if (!(state.entries instanceof Map)) throw new Error('Invalid native string bank checkpoint');
    for (const [index, bytes] of state.entries)
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index > 0xffffffff ||
        !(bytes instanceof Uint8Array) ||
        bytes.includes(0)
      )
        throw new Error('Invalid native string bank entry');
    this.entries = structuredClone(state.entries);
    if (!(state.displaySpans instanceof Map)) throw new Error('Invalid string display provenance');
    this.displaySpans = new Map(
      [...state.displaySpans].map(([index, spans]) => {
        const bytes = this.entries.get(index);
        if (!bytes) throw new Error('Display provenance has no string');
        return [index, copyDisplayTextSpans(spans, bytes.length)];
      }),
    );
    this.dirty = Boolean(state.dirty);
  }
}

export function nativeStringBank(id, args, machine, services = {}) {
  if (id < 0x114 || id > 0x116) return undefined;
  const count = id === 0x116 ? 1 : 2;
  if (args.length !== count)
    throw new Error(`KCS string bank native 0x${id.toString(16)} expects ${count} arguments`);
  const bank = services.strings;
  if (id === 0x116 && bank !== undefined) {
    const source = cstring(machine, args[0]),
      bytes = bank ? bank.expandBytes(source) : expandStringBytes(source).bytes;
    machine.bytes(args[0], bytes.length + 2).set(bytes);
    machine.store(args[0] + bytes.length, 0, 2);
    return nativeReply(2);
  }
  if (!bank) return undefined;
  if (id === 0x114) {
    bank.setBytes(args[0], mapped(machine, args[1]) ? cstring(machine, args[1]) : new Uint8Array());
    services.markStringsDirty?.();
  } else if (id === 0x115) {
    const bytes = bank.getBytes(args[0]);
    if (bytes !== undefined) {
      if (mapped(machine, args[1])) machine.writeStringBytes(bytes, args[1]);
      const emptyResult = services.profile
        ? nativeABIBehavior(services.profile, 'stringBank.emptyGetResult')
        : 1;
      return nativeReply(1, bytes.length ? 1 : emptyResult);
    }
    machine.store(args[1], 0, 1);
    return nativeReply(1, 0);
  }
  return nativeReply(2);
}
