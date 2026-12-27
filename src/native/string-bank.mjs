// SPDX-License-Identifier: MPL-2.0
import { nativeABI, nativeABIBehavior } from './abi/index.mjs';
import { nativeReply } from '../kcs/vm.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { parseNativeIntegerPrefix } from './standard.mjs';
import { copyDisplayTextSpans, sliceDisplayTextSpans } from './data-text.mjs';
import {
  clearMachineTextSource,
  copyTextSourceSpans,
  lookupMachineTextSource,
  recordMachineTextSource,
  sameTextSource,
  singleSpanTextSource,
} from './text-provenance.mjs';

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

function expandStringBytes(
  source,
  entries,
  displayEntries,
  sourceSpans = [],
  textSourceEntries = null,
  sourceTextSpans = [],
) {
  const out = [],
    spans = [],
    textSourceSpans = [];
  copyDisplayTextSpans(sourceSpans, source.length);
  const normalizedTextSpans = copyTextSourceSpans(sourceTextSpans, source.length);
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
    if (normalizedTextSpans.length) {
      const sourceTextSpan = normalizedTextSpans.find(
        (span) => at >= span.offset && at < span.offset + span.length,
      );
      if (sourceTextSpan) {
        const last = textSourceSpans.at(-1);
        if (
          last &&
          last.offset + last.length === out.length &&
          sameTextSource(last.source, sourceTextSpan.source)
        )
          last.length++;
        else textSourceSpans.push({ offset: out.length, length: 1, source: sourceTextSpan.source });
      }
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
        const key = number.value >>> 0;
        const replacement = entries.get(key);
        if (replacement) {
          if (displayEntries)
            for (const span of displayEntries.get(key) ?? [])
              spans.push({ ...span, offset: out.length + span.offset });
          const textSource = textSourceEntries?.get(key);
          if (textSource && replacement.length) {
            textSourceSpans.push({
              offset: out.length,
              length: replacement.length,
              source: textSource,
            });
          }
          for (const byte of replacement) out.push(byte);
        }
        at += number.count + 4;
        continue;
      }
    }
    retain(at++);
  }
  const bytes = Uint8Array.from(out);
  const normalizedOutTextSpans = copyTextSourceSpans(textSourceSpans, bytes.length);
  return normalizedOutTextSpans.length
    ? {
        bytes,
        spans: copyDisplayTextSpans(spans, bytes.length),
        textSourceSpans: normalizedOutTextSpans,
      }
    : {
        bytes,
        spans: copyDisplayTextSpans(spans, bytes.length),
      };
}

export class NativeStringBank {
  constructor() {
    this.entries = new Map();
    this.displaySpans = new Map();
    this.textSources = new Map();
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
  getTextSource(index) {
    return this.textSources.get(index >>> 0) ?? null;
  }
  setBytes(index, bytes, displaySpans = [], textSource = null) {
    const end = bytes.indexOf(0);
    const length = end < 0 ? bytes.length : end;
    const spans = copyDisplayTextSpans(displaySpans, bytes.length);
    const key = index >>> 0;
    this.entries.set(key, bytes.slice(0, length));
    const retained = sliceDisplayTextSpans(spans, 0, length);
    if (retained.length) this.displaySpans.set(key, retained);
    else this.displaySpans.delete(key);
    if (textSource && length > 0) this.textSources.set(key, textSource);
    else this.textSources.delete(key);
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
    const key = source >>> 0;
    const bytes = this.getBytes(source);
    this.setBytes(
      target,
      bytes ?? new Uint8Array(),
      this.displaySpans.get(key) ?? [],
      this.textSources.get(key) ?? null,
    );
  }
  expandBytes(source) {
    return expandStringBytes(source, this.entries).bytes;
  }
  expandDisplayBytes(source, sourceSpans = [], sourceTextSpans = []) {
    return expandStringBytes(
      source,
      this.entries,
      this.displaySpans,
      sourceSpans,
      this.textSources,
      sourceTextSpans,
    );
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
    this.textSources.clear();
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
      existingSource = lookupMachineTextSource(machine, args[0], source),
      expanded = bank ? bank.expandDisplayBytes(source) : expandStringBytes(source),
      bytes = expanded.bytes;
    machine.bytes(args[0], bytes.length + 2).set(bytes);
    machine.store(args[0] + bytes.length, 0, 2);
    const nextSource =
      existingSource ?? singleSpanTextSource(expanded.textSourceSpans, bytes.length);
    if (nextSource && bytes.length) recordMachineTextSource(machine, args[0], bytes, nextSource);
    else clearMachineTextSource(machine, args[0]);
    return nativeReply(2);
  }
  if (!bank) return undefined;
  if (id === 0x114) {
    const bytes = mapped(machine, args[1]) ? cstring(machine, args[1]) : new Uint8Array();
    const textSource = bytes.length ? lookupMachineTextSource(machine, args[1], bytes) : null;
    bank.setBytes(args[0], bytes, [], textSource);
    services.markStringsDirty?.();
  } else if (id === 0x115) {
    const bytes = bank.getBytes(args[0]);
    if (bytes !== undefined) {
      if (mapped(machine, args[1])) {
        machine.writeStringBytes(bytes, args[1]);
        const textSource = bank.getTextSource(args[0]);
        if (textSource && bytes.length)
          recordMachineTextSource(machine, args[1], bytes, textSource);
        else clearMachineTextSource(machine, args[1]);
      }
      if (services.profile && nativeABI(services.profile).stringBank?.hitReturnsControl2)
        return nativeReply(2);
      const emptyResult = services.profile
        ? nativeABIBehavior(services.profile, 'stringBank.emptyGetResult')
        : 1;
      return nativeReply(1, bytes.length ? 1 : emptyResult);
    }
    machine.store(args[1], 0, 1);
    clearMachineTextSource(machine, args[1]);
    return nativeReply(1, 0);
  }
  return nativeReply(2);
}
