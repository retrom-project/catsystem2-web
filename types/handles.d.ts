// SPDX-License-Identifier: MPL-2.0
import type { NativeXMLNode } from '../src/native/xml-node.mjs';
import type { NativeGlobalFile } from '../src/native/persistence.mjs';
import type { NativeStringBank } from '../src/native/string-bank.mjs';

export interface NativeOpenFile {
  name: string;
  bytes: Uint8Array;
  position: number;
  readable: boolean;
  writable: boolean;
  dirty: boolean;
}

// Unmodelled resource domains remain opaque. Known tags retain their actual
// value shape rather than letting one resource's handle imply another's value.
export interface NativeHandleTypes {
  file: NativeOpenFile;
  xml: NativeXMLNode;
  'global-file': NativeGlobalFile;
  'string-bank': NativeStringBank;
  [type: string]: unknown;
}

export interface NativeHandleRecord {
  type: string;
  value: unknown;
}

export interface NativeHandleDependent extends NativeHandleRecord {
  handle: number;
}

export interface NativeHandleCodec<Value = unknown> {
  snapshot(value: Value): unknown;
  restore(state: unknown): Value;
  release?(value: Value, handle: number): NativeHandleDependent[] | void;
}

// Serialized codec payloads are untrusted until the registered codec restores
// them. A checkpoint never promises that these are already live resources.
export interface NativeHandlesCheckpoint {
  next: number;
  records: [number, NativeHandleRecord][];
}
