// SPDX-License-Identifier: MPL-2.0

import type { GameFiles } from '../src/files.mjs';
import type { CatSystem2Checkpoint, NativeGameSaveFile } from './checkpoint.d.ts';
import type { NativeControlCode, NativeTableName } from './abi.d.ts';
import type { KCSMachine } from '../src/kcs/vm.mjs';
import type { KCSScheduler } from '../src/kcs/scheduler.mjs';

export type NarrowEncoding = 'cp932' | 'gbk' | 'big5';
export type SceneTextEncoding = NarrowEncoding | 'utf8';
export type NarrowPairPolicy = 'standard' | 'wide';

export interface NarrowPunctuation {
  readonly space: number;
  readonly period: number;
  readonly quoteOpen: number;
}

export type EngineMode = 'loading' | 'running' | 'title' | 'story' | 'closed';

export interface FrameSource {
  now(): number;
}

export interface ReclaimStorageRequest {
  targetBytes: number;
}

export type ReclaimStorageCallback = (request: ReclaimStorageRequest) => Promise<unknown>;

export type SceneWorkerKind = 'model' | 'image';

export interface SceneWorkerLease {
  send(data: unknown, transfer: Transferable[], signal?: AbortSignal): Promise<unknown>;
  release(): void;
}

export interface SceneWorkerPool {
  enabled(kind: SceneWorkerKind): boolean;
  acquire(kind: SceneWorkerKind): SceneWorkerLease | null;
  close(): void;
}

export interface PrepareBrowserModulesOptions {
  signal?: AbortSignal;
  profile?: string | null;
  prepareSceneWorkers?: boolean;
}

export interface EngineGamepadButton {
  readonly pressed: boolean;
}

export interface EngineGamepad {
  readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly (EngineGamepadButton | undefined)[];
}

export type KeyboardSample = Pick<KeyboardEvent, 'code' | 'keyCode' | 'isComposing' | 'repeat'>;

export type TouchContactPhase = 'down' | 'move' | 'up';

export type InputCategory = 'keyboard' | 'mouse' | 'joypad' | 'touch';

export interface NativeInputBindingsContract {
  readonly configuration: { readonly keys: { readonly enableJoypad: number } };
  gamepad(pads: Iterable<EngineGamepad | null> | ArrayLike<EngineGamepad | null>): void;
  acceptsKeyboard(event: KeyboardSample): boolean;
  keyboard(event: KeyboardSample, down: boolean): void;
  wheel(up: boolean): void;
  releasePointer(): void;
  releaseAll(): void;
}

export interface NativeModuleMetadata {
  name: string;
  resource: Uint8Array;
}

export interface NativeExecutableBytes {
  name: string;
  bytes: Uint8Array;
  sha256?: string;
  abiObservation?: import('./abi.d.ts').NativeABIObservationOrigin;
}

export interface SelectedNativeProfile {
  profile: string;
  narrowEncoding?: NarrowEncoding;
  module: NativeModuleMetadata | null;
  executable: NativeExecutableBytes | null;
}

export interface VerifiedExecutableStructure {
  mainCount: number;
  blockSizes: number[];
}

export interface NativePEInspection {
  readonly main: { readonly va: number; readonly rawOffset: number; readonly count: number };
  readonly genericCount?: number;
  slotOffset(slot: number): number;
  rawFromVA(va: number): number;
  vaFromRaw(raw: number): number;
  isCodeVA(va: number): boolean;
  isImageVA(va: number): boolean;
}

export interface SteamProvider {
  initialize?(): boolean | number | Promise<boolean | number>;
  statsReady?: boolean;
  achievements?: Map<string, boolean | number>;
  achievement?(name: string): void | Promise<void>;
  resetAllStats?(flag: number): void | Promise<void>;
  enableScreenshot?(word: number): void;
  isBroadcasting?(): void | Promise<void>;
  shutdown?(): void | Promise<void>;
}

export interface TransitionalExeAdapter {
  ownsWorld?(world: unknown): boolean;
  worldOperation?(world: unknown, operation: string, args: unknown[]): unknown;
  worldState?(world: unknown, name: string, args: unknown[]): unknown;
  hasWorldCheckpoint?(state: unknown): boolean;
  restoreWorld?(...args: unknown[]): unknown;
  checkpointLimit?(profile: string): number;
  checkpointBytes?(state: unknown, profile?: string): number;
  [key: string]: unknown;
}

export interface LanguageEntry {
  code: string;
  name: string;
}

export interface EngineError extends Error {
  details?: unknown;
  kcs?: unknown;
  nativeFault?: unknown;
}

export interface CatSystem2Options {
  game: GameFiles;
  canvas: HTMLCanvasElement;
  audioContext: AudioContext;
  video?: HTMLVideoElement | null;
  nativeProfile?: string;
  textEncoding?: 'auto' | SceneTextEncoding;
  textHook?: ArrayBufferView | ArrayBuffer | null;
  uiLanguage?: number;
  steam?: SteamProvider | null;
  randomSeed?: number;
  storageNamespace?: string;
  reclaimStorage?: ReclaimStorageCallback | null;
  prepareSceneWorkers?: boolean;
  sceneWorkers?: SceneWorkerPool | null;
  transitionalExe?: TransitionalExeAdapter | null;
  frameSource?: FrameSource | null;
  onState?: (status: CatSystem2Status) => void;
  onClosed?: () => void;
}

export interface CatSystem2InitializeOptions {
  checkpoint?: CatSystem2Checkpoint;
  gameSave?: readonly NativeGameSaveFile[] | null;
  signal?: AbortSignal;
}

export interface CatSystem2RestoreOptions {
  preserveInput?: boolean;
}

export interface CatSystem2ExportGameSaveOptions {
  signal?: AbortSignal;
}

export interface NativeTaskSummary {
  id: number;
  kind: number;
  parent: number | null;
  name: string;
  exitCode: number | null;
}

export interface NativeScriptSummary {
  id: number;
  name: string;
  status: string;
  pc: number;
  steps: number;
  error: unknown;
}

export interface StoryMessageState {
  scene: string;
  index: number;
  text: string;
  speaker?: string | null;
  original?: string;
  originalSpeaker?: string | null;
  sequence?: number;
  continues?: boolean;
  nameID?: number;
  runs?: unknown[];
}

export interface CatSystem2Status {
  mode: EngineMode;
  sourceIdentity: string | undefined;
  profile?: string;
  frame?: number;
  stack: string[];
  tasks?: NativeTaskSummary[];
  scripts?: NativeScriptSummary[];
  nativeCalls?: Record<string, number>;
  story?: unknown;
  message?: StoryMessageState | null;
  waiting?: string;
  actors?: number;
  unsupported: string[];
  audio: AudioContextState;
  resources?: number;
}

export type DiagnosticMatchMode = 'reviewed' | 'structural' | 'dynamic' | 'legacy';

export type DiagnosticMessageSource = 'native-diagnostic' | 'audio-warning' | 'unsupported';

export interface DiagnosticRecentGCALL {
  table: string;
  id: number;
  name: string | null;
  status: string;
  controlCode: number | null;
}

export interface DiagnosticMessageEntry {
  source: DiagnosticMessageSource;
  type: string;
  message: string | null;
  code: string | number | null;
}

export interface DiagnosticSceneHandleSummary {
  handle: number;
  blockCount: number;
  currentBlock: number;
  currentLine: number;
  historyPathLength: number;
  historySeenCount: number;
  hasTranslations: boolean;
}

export interface DiagnosticScriptTaskSummary {
  id: number;
  name: string;
  status: string;
  pc: number;
  steps: number;
  hasError: boolean;
}

export interface DiagnosticBundle {
  schema: 'catsystem2-web.diagnostic-bundle.v1';
  exportedAt: string;
  engine: {
    version: string | null;
    profile: string | null;
    matchMode: DiagnosticMatchMode;
    mode: EngineMode;
    frame: number;
    narrowEncoding: NarrowEncoding | null;
    sceneTextEncoding: SceneTextEncoding | null;
    textHookActive: boolean;
    textHookFontPriority: boolean;
  };
  scene: {
    activeSceneCount: number;
    sceneHandles: DiagnosticSceneHandleSummary[];
    legacyStackDepth: number;
  };
  tasks: {
    totalCount: number;
    countsByKind: Record<string, number>;
    activeScripts: DiagnosticScriptTaskSummary[];
    fesTaskCount: number;
    displayLogCount: number;
  };
  recentGcalls: DiagnosticRecentGCALL[];
  diagnostics: {
    capacity: number;
    dropped: number;
    entries: DiagnosticMessageEntry[];
  };
  graphics: {
    status: string;
    deviceGeneration: number;
    attachment: string | null;
    hasRebuildError: boolean;
    surfaceTargets: {
      total: number;
      valid: number;
      invalid: number;
    };
    textures: {
      cachedCount: number;
      usedBytes: number;
      budgetBytes: number;
    };
  };
  workers: {
    modelWorkerEnabled: boolean;
    imageWorkerEnabled: boolean;
    modelOffloads: number;
    imageOffloads: number;
    m2DocumentCacheCount: number;
    m2DocumentCacheBytes: number;
  };
  audio: {
    contextState: string;
    totalChannels: number;
    activeChannels: number;
    hardwareLoopChannels: number;
    streamChannels: number;
    warningCount: number;
  };
}

export type FrameWaitLease = Readonly<Record<string, never>>;

export interface NativeVMMachine {
  load(address: number, size?: number): number;
  store(address: number, value: number, size?: number): void;
  bytes(address: number, size: number): Uint8Array;
  region(address: number, size?: number): [Uint8Array, number];
  nativeArgument(index: number): number;
}

export interface NativeVMFormatServices {
  format(address: number, machine: NativeVMMachine): string;
  formatBytes?(address: number, machine: NativeVMMachine): Uint8Array;
}

export interface NativeResultReply {
  control: Extract<NativeControlCode, 1 | 3>;
  value: number;
  wait?: unknown;
}

export interface NativeVoidReply {
  control: Exclude<NativeControlCode, 1 | 3>;
  value?: undefined;
  wait?: unknown;
}

export type NativeReply = NativeResultReply | NativeVoidReply;

export interface NativeVMCallSite {
  id: number;
  pc: number;
  argumentWords: number;
}

export interface NativeVMHost {
  nativeCallSites?: boolean;
  native?(
    id: number,
    args: readonly number[],
    machine: KCSMachine,
    site?: NativeVMCallSite,
  ): NativeReply;
  diagnostic?(detail: { type: 'native-result-sentinel'; id: number; pc: number }): void;
}

export interface NativeVMTask {
  readonly id: number;
  readonly name: string;
  readonly parent: number | null;
  readonly machine: KCSMachine;
  readonly abi: NativeTableName;
  context: Record<string, unknown>;
}

export type NativeHandler = (
  args: readonly number[],
  machine: KCSMachine,
  task: import('./kcs.d.ts').KCSTask,
  scheduler: KCSScheduler,
) => NativeReply | Promise<NativeReply>;

declare global {
  var catSystem2: import('../src/engine.mjs').CatSystem2 | undefined;
}
