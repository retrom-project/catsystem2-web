// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Transient, non-serialized CST display-record provenance for RTXTTHK1 `byId` lookup.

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
