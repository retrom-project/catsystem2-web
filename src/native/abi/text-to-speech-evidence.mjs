// SPDX-License-Identifier: MPL-2.0
import { ContractReader } from './mid-emote-evidence.mjs';
import { TEXT_TO_SPEECH_CODE as code } from './text-to-speech-code.mjs';

function imported(reader, role, name) {
  const { view, inspection, bytes } = reader,
    optional = view.getUint32(60, true) + 24,
    base = view.getUint32(optional + 28, true),
    directory = inspection.rawFromVA(base + view.getUint32(optional + 104, true));
  if (directory < 0) return false;
  for (let index = 0; index < 128; index++) {
    const at = directory + index * 20;
    if (at + 20 > bytes.length || !view.getUint32(at + 12, true)) return false;
    const names = view.getUint32(at, true),
      first = view.getUint32(at + 16, true),
      thunk = inspection.rawFromVA(base + names);
    if (thunk < 0) continue;
    for (let n = 0; n < 4096; n++) {
      if (thunk + n * 4 + 4 > bytes.length) break;
      const value = view.getUint32(thunk + n * 4, true);
      if (!value) break;
      if (base + first + n * 4 === reader.roles.get(role))
        return !(value & 0x80000000) && reader.string(name, inspection.rawFromVA(base + value) + 2);
    }
  }
  return false;
}

function scan(bytes, inspection) {
  if (inspection.main.count <= 1073) return false;
  const r = new ContractReader(bytes, inspection);
  // The UTF-8 payload uses the existing ordinary formatter, not another
  // function which merely returns a pointer with a matching call signature.
  if (!r.match(inspection.slotOffset(155), code.main155)) return false;
  for (const id of [1070, 1071, 1072, 1073])
    if (!r.match(inspection.slotOffset(id), code['main' + id])) return false;
  const receiver = r.virtualMethod('.?AVkcTaskSound@@', 7),
    load = r.virtualMethod('.?AVkcWLJTalkStream@@', 1),
    read = r.virtualMethod('.?AVkcWLJTalkStream@@', 2);
  if (!r.match(receiver, code.receiver)) return false;
  const indices = inspection.rawFromVA(r.roles.get('soundIndices')),
    table = inspection.rawFromVA(r.roles.get('soundCases')),
    branches = [];
  if (indices < 0 || indices + 208 >= bytes.length || table < 0) return false;
  for (const message of [225, 226, 227]) {
    const index = bytes[indices + message - 19],
      at = table + index * 4;
    if (at + 4 > bytes.length) return false;
    const branch = inspection.rawFromVA(r.view.getUint32(at, true));
    if (!r.match(branch, code['case' + message])) return false;
    branches.push(branch);
  }
  if (
    inspection.rawFromVA(r.roles.get('groupResult')) !== branches[1] + 378 ||
    r.roles.get('returnZero') + 9 !== r.roles.get('receiverReturn') ||
    !r.callee('returnZero', '33c0eb05b801000000') ||
    !r.callee('returnMinusOne', 'c701ffffffff33c0e9 @c(receiverReturn)')
  )
    return false;
  if (!r.match(load, code.streamLoad) || !r.match(read, code.streamRead)) return false;
  for (const role of [
    'loadSpeech',
    'loadSpeechBank',
    'loadSpeechBuffer',
    'constructSpeechStream',
    'utf8ToCP932',
    'divide64',
  ])
    if (!r.callee(role, code[role])) return false;
  const vtable = inspection.rawFromVA(r.roles.get('streamVTable'));
  if (
    vtable < 0 ||
    r.view.getUint32(vtable + 4, true) !== inspection.vaFromRaw(load) ||
    r.view.getUint32(vtable + 8, true) !== inspection.vaFromRaw(read)
  )
    return false;
  return (
    imported(r, 'narrowToWideIAT', 'MultiByteToWideChar') &&
    imported(r, 'wideToNarrowIAT', 'WideCharToMultiByte')
  );
}

const cache = new WeakMap();
/** Bounded connected compiler shape; no version/hash, marker or table-length grant. */
export function nativeTextToSpeechEvidence(bytes, inspection) {
  if (!cache.has(bytes)) {
    let proved = false;
    try {
      proved = scan(bytes, inspection);
    } catch {
      /* malformed or incomplete evidence retains old behavior */
    }
    cache.set(bytes, proved);
  }
  return cache.get(bytes);
}
