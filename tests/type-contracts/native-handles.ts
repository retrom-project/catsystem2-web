// SPDX-License-Identifier: MPL-2.0
// Compile-only coverage of the real registry, file consumer and codec boundary.
import { NativeHandles } from '../../src/native/handles.mjs';
import { NativeFileAccess, NativeFileStorage } from '../../src/native/storage.mjs';
import type { NativeHandlesCheckpoint, NativeOpenFile } from '../../types/handles.d.ts';

const handles = new NativeHandles();
declare const storage: NativeFileStorage;
const file: NativeOpenFile = {
  name: 'save.dat',
  bytes: new Uint8Array(),
  position: 0,
  readable: true,
  writable: false,
  dirty: false,
};
const id = handles.add('file', file);
handles.get(id, 'file').bytes.subarray(0);
handles.get(id, 'xml').bytes();
new NativeFileAccess(storage, () => handles);
const checkpoint: NativeHandlesCheckpoint = handles.snapshot();
handles.restore(checkpoint);
handles.registerType('extension', {
  snapshot: (value) => value,
  restore: (state) => state,
  release: (value, handle) => [{ value, handle, type: 'extension' }],
});
// Extension resources are accepted without inventing a model for their payload.
handles.add('extension', { data: new Map([[1, new Uint8Array()]]) });

// @ts-expect-error A file resource must contain bytes, not text.
handles.add('file', { ...file, bytes: 'not bytes' });
// @ts-expect-error Unknown resource domains need narrowing before use.
handles.get(id, 'extension').madeUp();
// @ts-expect-error A resource ID is a number, not an object record.
handles.release(file, 'file');
// @ts-expect-error A checkpoint sequence is numeric.
handles.restore({ next: 'not a sequence', records: [] });
// @ts-expect-error Records retain the numeric handle/record tuple.
checkpoint.records.push(['not an ID', { type: 'extension', value: null }]);
handles.registerType('invalid', {
  snapshot: (value) => value,
  restore: (state) => state,
  // @ts-expect-error Cleanup plans retain handle, type and borrowed value identity.
  release: (value) => [{ handle: 'wrong', type: 'invalid', value }],
});
// @ts-expect-error Persisted codec payloads are not already live resource values.
const decodedFile: NativeOpenFile = checkpoint.records[0][1].value;
void decodedFile;

handles.registerType('file', {
  snapshot: (value) => value.bytes,
  restore: () => file,
});
handles.registerType('file', {
  snapshot: (value) => value.bytes,
  // @ts-expect-error Known codecs must restore the live value associated with their tag.
  restore: () => 'not a live file',
});
