// SPDX-License-Identifier: MPL-2.0

export type RangeReadCallback = (
  offset: number,
  count: number,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

export interface ReadableFile {
  readonly size: number;
  readonly modifiedMs?: number;
  readonly url?: string;
  read(offset: number, count: number, signal?: AbortSignal): Promise<Uint8Array>;
}

export interface FileHit {
  file: ReadableFile;
  offset: number;
  size: number;
  path: string;
  archive?: boolean;
}

export interface CapturedArchiveRange {
  epoch: object;
  file: ReadableFile;
  offset: number;
  size: number;
  backing: Blob | ReadableFile | string | undefined;
  sourceSize: number;
  modifiedMs: number | undefined;
  read: ReadableFile['read'];
}

export interface KIFArchiveEntry {
  name: string;
  offset: number;
  size: number;
  file?: ReadableFile;
}

export interface KIFOpenOptions {
  vcode2?: string | Uint8Array | null;
  resolveVCode2?: () => Promise<Uint8Array | null>;
}

export interface PreparedMovie {
  blob: Blob;
  release(): void;
}

export interface MovieRange {
  file: ReadableFile;
  offset: number;
  size: number;
}

export interface MovieStream {
  bytes: Uint8Array;
  sha256: string;
  mime?: string;
}

export type MovieCanPlayType = (mime: string) => string;

export type ConvertedMovieCallback = (
  name: string,
  hit: MovieRange | null,
  stream: MovieStream | null,
  canPlayType: MovieCanPlayType,
) => Promise<PreparedMovie | null>;

export interface MovieSource {
  url: string;
  release?(): void;
}

export interface HTTPMediaRecord {
  url: string;
  mime: string;
  sourceIdentity: string;
  sourceSha256: string;
  outputSha256: string;
  sourceSize: number;
}

export interface HTTPManifestFile {
  path: string;
  size: number;
  url: string;
  modifiedMs?: number;
}

export interface HTTPManifest {
  files: HTTPManifestFile[];
  identity?: string;
  media?: Record<string, HTTPMediaRecord>;
}

export interface GameFilesOptions {
  identity?: string;
  convertedMovie?: ConvertedMovieCallback;
  overlayRoots?: readonly string[];
  overlayFontPath?: string;
  textCodepagePath?: string;
  enginePath?: string;
}

export interface MountedArchiveTable {
  name: string;
  entries: Map<string, FileHit>;
}

export interface NativeListRow {
  directory: string;
  archive: string;
}

export interface NativeSearchSources {
  archives: Map<string, MountedArchiveTable>;
  loose: Map<string, FileHit>;
  directories: Set<string>;
  lists: Map<string, NativeListRow[]>;
  overrides: MountedArchiveTable[];
}

export interface NativeSearchCandidate {
  kind: 'loose' | 'archive';
  archive?: string;
  path: string;
  hit: FileHit | null;
}
