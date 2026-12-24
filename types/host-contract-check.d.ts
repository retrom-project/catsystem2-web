// SPDX-License-Identifier: MPL-2.0
// Compile-time verification that public runtime exports satisfy the embedding
// host contract consumed by retrom-runtime (`src/catsystem2/core.ts`).

import type { CatSystem2, prepareBrowserModules } from '../src/engine.mjs';
import type { GameFiles, RangeFile } from '../src/files.mjs';

type AssertAssignable<Actual extends Expected, Expected> = Actual;

type HostCatSystem2File = {
  size: number;
  read(offset: number, count: number, signal?: AbortSignal): Promise<Uint8Array>;
};

type HostCatSystem2SaveFile = {
  path: string;
  bytes: Uint8Array;
  createdMs: number;
  accessedMs: number;
  modifiedMs: number;
  attributes: number;
};

type HostPreparedMovie = { blob: Blob; release(): void };
type HostMovieRange = { file: HostCatSystem2File; offset: number; size: number };
type HostMovieStream = { bytes: Uint8Array; sha256: string };
type HostConvertedMovie = (
  name: string,
  hit: HostMovieRange | null,
  stream: HostMovieStream | null,
  canPlayType: (mime: string) => string,
) => Promise<HostPreparedMovie | null>;

type HostCatSystem2Pad = {
  connected: boolean;
  axes: readonly number[];
  buttons: readonly Pick<GamepadButton, 'pressed'>[];
};

type HostKeyboardSample = Pick<KeyboardEvent, 'code' | 'keyCode' | 'isComposing' | 'repeat'>;

type HostInputBindings = {
  configuration: { keys: { enableJoypad: number } };
  gamepad(pads: readonly HostCatSystem2Pad[]): void;
  acceptsKeyboard(event: HostKeyboardSample): boolean;
  keyboard(event: HostKeyboardSample, down: boolean): void;
  wheel(up: boolean): void;
  releasePointer(): void;
  releaseAll(): void;
};

type HostCatSystem2Engine = {
  readonly inputBindings: HostInputBindings;
  readonly storageNamespace: string | undefined;
  readonly importedGameSaveRevision: string | null;
  initialize(options: {
    gameSave: readonly HostCatSystem2SaveFile[] | null;
    signal: AbortSignal;
  }): Promise<void>;
  gameSaveStatus(): {
    progress: boolean;
    revision: string;
    slotRevision?: string;
    busy?: boolean;
  };
  exportGameSave(options?: {
    signal?: AbortSignal;
  }): Promise<{ files: readonly HostCatSystem2SaveFile[]; revision: string } | null>;
  cancelHostModal(): void;
  dispose(): Promise<void>;
  beginFrameWait(): object | null;
  frameWaitTime(frameWait: object): number | null;
  suspendFramePacing(): void;
  step(count: number, frameWait?: object | null, frameTimer?: number | null): Promise<void>;
  render(): Promise<void>;
  hover(x: number | null, y: number | null): void;
  pointerButton(x: number, y: number, button: number, down: boolean): void;
};

type HostGame = { open(): Promise<void> };
type HostSceneWorkers = { close(): void };

type HostEngineOptions = {
  game: GameFiles;
  canvas: HTMLCanvasElement;
  video: HTMLVideoElement;
  audioContext: AudioContext;
  storageNamespace: string;
  prepareSceneWorkers?: boolean;
  sceneWorkers?: Awaited<ReturnType<typeof prepareBrowserModules>>;
  frameSource: { now(): number };
  textHook?: Uint8Array | ArrayBuffer | null;
  reclaimStorage?: (request: { targetBytes: number }) => Promise<unknown>;
  onClosed(): void;
};

export type _VerifyRangeFileContract = AssertAssignable<
  typeof RangeFile,
  new (size: number, read: HostCatSystem2File['read']) => HostCatSystem2File
>;

export type _VerifyGameFilesContract = AssertAssignable<
  typeof GameFiles,
  new (
    files: Map<string, HostCatSystem2File>,
    options: { identity: string; convertedMovie?: HostConvertedMovie },
  ) => HostGame
>;

export type _VerifyPrepareBrowserModulesContract = AssertAssignable<
  typeof prepareBrowserModules,
  (options: {
    signal?: AbortSignal;
    prepareSceneWorkers?: boolean;
  }) => Promise<HostSceneWorkers | undefined>
>;

export type _VerifyCatSystem2ConstructorContract = AssertAssignable<
  typeof CatSystem2,
  new (options: HostEngineOptions) => HostCatSystem2Engine
>;
