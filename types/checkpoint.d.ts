// SPDX-License-Identifier: MPL-2.0

import type { SaveStore } from '../src/saves.mjs';

export interface NativeSaveReference {
  slot: string;
  revision: string;
}

export interface SaveRecordInfo {
  title?: string;
  comment?: string;
  thumbnail?: string;
  createdMs?: number;
  accessedMs?: number;
  modifiedMs?: number;
  attributes?: number;
  nativeSave?: NativeSaveReference;
}

export interface SaveRecord<TData = unknown> extends SaveRecordInfo {
  key: string;
  namespace: string;
  slot: string | number;
  data: TData;
  date: number;
}

export interface SaveCompanion<TData = unknown> {
  store: SaveStore<TData>;
  slot: string | number;
  data: TData;
  info: SaveRecordInfo;
}

export type GameSaveFileKind = 'index' | 'scratch' | 'slot' | 'preferences';

export interface NativeFileTimes {
  createdMs?: number;
  accessedMs?: number;
  modifiedMs?: number;
}

export interface NativeFileMetadata extends NativeFileTimes {
  modifiedMs: number;
  attributes?: number;
}

export interface NativeGameSaveFileMetadata {
  createdMs: number;
  accessedMs: number;
  modifiedMs: number;
  attributes: number;
}

export interface NativeGameSaveFile extends NativeGameSaveFileMetadata {
  path: string;
  bytes: Uint8Array;
}

export interface NativeGameSaveStatus {
  progress: boolean;
  revision: string;
  slotRevision: string;
  busy?: boolean;
}

export interface NativeGameSaveExport {
  files: NativeGameSaveFile[];
  revision: string;
}

export interface NativeFileRecordData {
  bytes: Uint8Array;
  quickSaveRevision?: string;
}

export interface NativeFileRecord extends NativeGameSaveFileMetadata {
  slot: string;
  data: NativeFileRecordData;
  key?: string;
  namespace?: string;
  date?: number;
}

export interface NativeFileListEntry {
  name: string;
  size: number;
  createdMs?: number;
  accessedMs?: number;
  modifiedMs?: number;
  attributes?: number;
}

export interface NativeDiskSpace {
  availableBytes: number;
  totalBytes: number;
  freeBytes: number;
  estimated: boolean;
}

export interface ToolbarQuickSaveRequest {
  writer: object;
  firstSlot: number;
  endSlot: number;
  checkpoint: Uint8Array;
  saves: SaveStore;
  stillAtStoryPoint(): boolean;
  failed(error: unknown): void;
}

export interface NativeModuleCheckpoint {
  name: string;
  resource: Uint8Array;
}

export interface NativeWorldCheckpoint {
  configuration?: { profile?: string };
  nativeModule?: NativeModuleCheckpoint | null;
  nativeEngine?: unknown;
  [key: string]: unknown;
}

export interface NativeEngineCheckpoint {
  format: 'catsystem2-web';
  sourceIdentity: string;
  world: NativeWorldCheckpoint;
  audio: unknown;
  emote: unknown;
}

export interface LegacyEngineCheckpoint {
  format: 'catsystem2-web';
  sourceIdentity: string;
  world?: undefined;
  globals: Record<number, number>;
  strings: Record<number, string>;
  settings: Record<string, unknown>;
  history: [number, unknown][];
  scene: {
    stack: { name: string }[];
    log?: unknown[];
    [key: string]: unknown;
  };
  emote: unknown;
  audio: unknown;
  particles: unknown;
  random: unknown;
  themeName: string | null;
  ui: {
    window?: unknown;
    extra?: unknown;
    touchEnabled: boolean;
    modal: {
      name: string;
      state: unknown;
      thumbnail: string | null;
    } | null;
  } | null;
}

export type CatSystem2Checkpoint = NativeEngineCheckpoint | LegacyEngineCheckpoint;
