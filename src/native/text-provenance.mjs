// SPDX-License-Identifier: MPL-2.0
// @ts-check
// CST display-record provenance for RTXTTHK1 `byId` lookup.
// Kept out of guest memory and component wire state, with optional portable
// checkpoint snapshot/hydration at the NativeWorld boundary.

const MAX_RECENT_MACHINE_SOURCES = 32;

/**
 * @typedef {{
 *   script: string;
 *   fileMarker?: string;
 *   block?: number | null;
 *   line?: number | null;
 *   entry?: number | null;
 *   kind?: number | null;
 *   singleDialogueInBlock?: boolean;
 * }} TextSource
 */

/**
 * @typedef {{
 *   offset: number;
 *   length: number;
 *   source: TextSource;
 * }} TextSourceSpan
 */

/**
 * @typedef {{
 *   bytes: Uint8Array;
 *   source: TextSource;
 * }} MachineSourceRecord
 */

/**
 * @typedef {{
 *   byAddress: Map<number, MachineSourceRecord>;
 *   recent: MachineSourceRecord[];
 * }} MachineProvenanceState
 */

/** @type {WeakMap<object, MachineProvenanceState>} */
const machineTextSources = new WeakMap();

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
function cstringSlice(bytes) {
  const end = bytes.indexOf(0);
  return end < 0 ? bytes : bytes.subarray(0, end);
}

/**
 * @param {Uint8Array} a
 * @param {Uint8Array} b
 * @returns {boolean}
 */
function bytesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * @param {TextSource | null | undefined} a
 * @param {TextSource | null | undefined} b
 * @returns {boolean}
 */
export function sameTextSource(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.script === b.script &&
    (a.fileMarker ?? '') === (b.fileMarker ?? '') &&
    (a.block ?? null) === (b.block ?? null) &&
    (a.line ?? null) === (b.line ?? null) &&
    (a.entry ?? null) === (b.entry ?? null) &&
    (a.kind ?? null) === (b.kind ?? null) &&
    Boolean(a.singleDialogueInBlock) === Boolean(b.singleDialogueInBlock)
  );
}

/**
 * Record transient CST provenance for a byte sequence written into KCS VM memory.
 * Never mutates guest memory and is never serialized into checkpoints.
 *
 * @param {unknown} machine
 * @param {number} address
 * @param {Uint8Array} bytes
 * @param {TextSource | null | undefined} source
 */
export function recordMachineTextSource(machine, address, bytes, source) {
  if (!machine || typeof machine !== 'object' || !(bytes instanceof Uint8Array)) return;
  const raw = cstringSlice(bytes);
  let state = machineTextSources.get(machine);
  if (!source || !raw.length) {
    state?.byAddress.delete(address >>> 0);
    return;
  }
  if (!state) {
    state = { byAddress: new Map(), recent: [] };
    machineTextSources.set(machine, state);
  }
  const entry = { bytes: raw.slice(), source };
  state.byAddress.set(address >>> 0, entry);
  state.recent.push(entry);
  if (state.recent.length > MAX_RECENT_MACHINE_SOURCES) state.recent.shift();
}

/**
 * Clear exact-address provenance when a KCS buffer is overwritten by non-CST data.
 *
 * @param {unknown} machine
 * @param {number} address
 */
export function clearMachineTextSource(machine, address) {
  if (!machine || typeof machine !== 'object') return;
  machineTextSources.get(machine)?.byAddress.delete(address >>> 0);
}

/**
 * Look up transient CST provenance for bytes read from KCS VM memory.
 * Checks exact `(address, bytes)` first, then falls back to the bounded recent-read
 * list so stack copies / `strcpy` / `%s` forwarding preserve provenance cleanly.
 *
 * @param {unknown} machine
 * @param {number | null | undefined} address
 * @param {Uint8Array} bytes
 * @returns {TextSource | null}
 */
export function lookupMachineTextSource(machine, address, bytes) {
  if (!machine || typeof machine !== 'object' || !(bytes instanceof Uint8Array)) return null;
  const state = machineTextSources.get(machine);
  if (!state) return null;
  const raw = cstringSlice(bytes);
  if (!raw.length) return null;
  if (address != null) {
    const exact = state.byAddress.get(address >>> 0);
    if (exact && bytesEqual(exact.bytes, raw)) return exact.source;
  }
  for (let i = state.recent.length - 1; i >= 0; i--) {
    const entry = state.recent[i];
    if (bytesEqual(entry.bytes, raw)) return entry.source;
  }
  return null;
}

/**
 * Normalize non-overlapping text-source spans bounded to `[0, length]`,
 * merging adjacent spans that share identical provenance.
 *
 * @param {readonly TextSourceSpan[] | null | undefined} spans
 * @param {number} length
 * @returns {TextSourceSpan[]}
 */
export function copyTextSourceSpans(spans, length) {
  if (!spans?.length || length <= 0) return [];
  /** @type {TextSourceSpan[]} */
  const out = [];
  let cursor = 0;
  for (const span of spans) {
    if (!span || !span.source || span.length <= 0) continue;
    const start = Math.max(cursor, span.offset | 0);
    const end = Math.min(length, (span.offset | 0) + (span.length | 0));
    if (end <= start) continue;
    const prev = out.at(-1);
    if (prev && prev.offset + prev.length === start && sameTextSource(prev.source, span.source)) {
      prev.length += end - start;
    } else {
      out.push({ offset: start, length: end - start, source: span.source });
    }
    cursor = end;
  }
  return out;
}

/**
 * Slice text-source spans to `[start, end)` and rebase offsets to `0`.
 *
 * @param {readonly TextSourceSpan[] | null | undefined} spans
 * @param {number} start
 * @param {number} end
 * @returns {TextSourceSpan[]}
 */
export function sliceTextSourceSpans(spans, start, end) {
  if (!spans?.length || end <= start) return [];
  /** @type {TextSourceSpan[]} */
  const out = [];
  for (const span of spans) {
    if (!span || !span.source || span.length <= 0) continue;
    const from = Math.max(start, span.offset);
    const to = Math.min(end, span.offset + span.length);
    if (to <= from) continue;
    out.push({ offset: from - start, length: to - from, source: span.source });
  }
  return copyTextSourceSpans(out, end - start);
}

/**
 * Return the sole `TextSource` when `spans` covers the exact range `[0, length)`.
 *
 * @param {readonly TextSourceSpan[] | null | undefined} spans
 * @param {number} length
 * @returns {TextSource | null}
 */
export function singleSpanTextSource(spans, length) {
  if (!spans?.length || length <= 0) return null;
  if (spans.length === 1 && spans[0].offset === 0 && spans[0].length === length) {
    return spans[0].source;
  }
  return null;
}

/**
 * Validate and clone a plain `TextSource` record for portable checkpoint storage or hydration.
 *
 * @param {unknown} raw
 * @returns {TextSource | null}
 */
export function cloneTextSource(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = /** @type {Record<string, unknown>} */ (raw);
  if (typeof candidate.script !== 'string') return null;
  const fileMarker = typeof candidate.fileMarker === 'string' ? candidate.fileMarker : '';
  /** @param {unknown} value @returns {number | null} */
  const optionalInt = (value) =>
    value == null ? null : typeof value === 'number' && Number.isSafeInteger(value) ? value : NaN;
  const block = optionalInt(candidate.block);
  const line = optionalInt(candidate.line);
  const entry = optionalInt(candidate.entry);
  const kind = optionalInt(candidate.kind);
  if (Number.isNaN(block) || Number.isNaN(line) || Number.isNaN(entry) || Number.isNaN(kind)) {
    return null;
  }
  return {
    script: candidate.script,
    fileMarker,
    block,
    line,
    entry,
    kind,
    singleDialogueInBlock: Boolean(candidate.singleDialogueInBlock),
  };
}

/**
 * Snapshot normalized text-source spans as plain portable records.
 *
 * @param {readonly TextSourceSpan[] | null | undefined} spans
 * @param {number} length
 * @returns {TextSourceSpan[]}
 */
export function snapshotTextSourceSpans(spans, length) {
  const normalized = copyTextSourceSpans(spans, length);
  /** @type {TextSourceSpan[]} */
  const out = [];
  for (const span of normalized) {
    const source = cloneTextSource(span.source);
    if (source) out.push({ offset: span.offset, length: span.length, source });
  }
  return out;
}

/**
 * Validate and hydrate text-source spans from a portable checkpoint.
 *
 * @param {unknown} saved
 * @param {number} length
 * @returns {TextSourceSpan[]}
 */
export function restoreTextSourceSpans(saved, length) {
  if (!Array.isArray(saved) || length <= 0) return [];
  /** @type {TextSourceSpan[]} */
  const valid = [];
  for (const raw of saved) {
    if (!raw || typeof raw !== 'object') continue;
    const item = /** @type {Record<string, unknown>} */ (raw);
    if (
      typeof item.offset !== 'number' ||
      !Number.isSafeInteger(item.offset) ||
      typeof item.length !== 'number' ||
      !Number.isSafeInteger(item.length) ||
      item.offset < 0 ||
      item.length <= 0
    ) {
      continue;
    }
    const source = cloneTextSource(item.source);
    if (source) valid.push({ offset: item.offset, length: item.length, source });
  }
  return copyTextSourceSpans(valid, length);
}

/**
 * @typedef {{
 *   byAddress: [number, MachineSourceRecord][];
 *   recent: MachineSourceRecord[];
 * }} MachineTextSourcesSnapshot
 */

/**
 * Snapshot a KCS machine's transient CST provenance table, or `null` when empty.
 *
 * @param {unknown} machine
 * @returns {MachineTextSourcesSnapshot | null}
 */
export function snapshotMachineTextSources(machine) {
  if (!machine || typeof machine !== 'object') return null;
  const state = machineTextSources.get(machine);
  if (!state || (!state.byAddress.size && !state.recent.length)) return null;
  /** @type {[number, MachineSourceRecord][]} */
  const byAddress = [];
  for (const [address, record] of state.byAddress) {
    const raw = cstringSlice(record.bytes);
    const source = cloneTextSource(record.source);
    if (raw.length && source) {
      byAddress.push([address >>> 0, { bytes: raw.slice(), source }]);
    }
  }
  /** @type {MachineSourceRecord[]} */
  const recent = [];
  for (const record of state.recent) {
    const raw = cstringSlice(record.bytes);
    const source = cloneTextSource(record.source);
    if (raw.length && source) {
      recent.push({ bytes: raw.slice(), source });
    }
  }
  return byAddress.length || recent.length ? { byAddress, recent } : null;
}

/**
 * Hydrate a KCS machine's CST provenance table from a portable checkpoint snapshot.
 *
 * @param {unknown} machine
 * @param {unknown} saved
 */
export function restoreMachineTextSources(machine, saved) {
  if (!machine || typeof machine !== 'object') return;
  if (!saved || typeof saved !== 'object') {
    machineTextSources.delete(machine);
    return;
  }
  const input = /** @type {Record<string, unknown>} */ (saved);
  /** @type {Map<number, MachineSourceRecord>} */
  const byAddress = new Map();
  if (Array.isArray(input.byAddress)) {
    for (const pair of input.byAddress) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [address, rawRec] = pair;
      if (
        typeof address !== 'number' ||
        !Number.isSafeInteger(address) ||
        address < 0 ||
        address > 0xffffffff ||
        !rawRec ||
        typeof rawRec !== 'object'
      ) {
        continue;
      }
      const rec = /** @type {Record<string, unknown>} */ (rawRec);
      if (!(rec.bytes instanceof Uint8Array)) continue;
      const raw = cstringSlice(rec.bytes);
      const source = cloneTextSource(rec.source);
      if (raw.length && source) {
        byAddress.set(address >>> 0, { bytes: raw.slice(), source });
      }
    }
  }
  /** @type {MachineSourceRecord[]} */
  const recent = [];
  if (Array.isArray(input.recent)) {
    const start = Math.max(0, input.recent.length - MAX_RECENT_MACHINE_SOURCES);
    for (let i = start; i < input.recent.length; i++) {
      const rawRec = input.recent[i];
      if (!rawRec || typeof rawRec !== 'object') continue;
      const rec = /** @type {Record<string, unknown>} */ (rawRec);
      if (!(rec.bytes instanceof Uint8Array)) continue;
      const raw = cstringSlice(rec.bytes);
      const source = cloneTextSource(rec.source);
      if (raw.length && source) {
        recent.push({ bytes: raw.slice(), source });
      }
    }
  }
  if (byAddress.size || recent.length) {
    machineTextSources.set(machine, { byAddress, recent });
  } else {
    machineTextSources.delete(machine);
  }
}
