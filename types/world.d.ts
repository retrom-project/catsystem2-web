// SPDX-License-Identifier: MPL-2.0
import type { AudioMixer } from '../src/audio.mjs';
import type { GameFiles } from '../src/files.mjs';
import type { ImageStore } from '../src/formats/hg3.mjs';
import type { MotionLibrary } from '../src/motion/library.mjs';
import type { NativeConfiguration } from '../src/native/config.mjs';
import type { NativeInputBindings } from '../src/native/input-bindings.mjs';
import type { NativeSteam } from '../src/native/steam.mjs';
import type { NativeFileStorage } from '../src/native/storage.mjs';
import type { NativeTextHook } from '../src/native/text-hook.mjs';
import type { NativeWorld } from '../src/native/world.mjs';
import type { ParticleRandom } from '../src/ppi/random.mjs';
import type { CanvasTextGlyphs } from '../src/render/native-text.mjs';
import type {
  FrameSource,
  NarrowEncoding,
  SceneTextEncoding,
  NativeExecutableBytes,
  NativeModuleMetadata,
  SceneWorkerPool,
  TransitionalExeAdapter,
} from './engine.d.ts';

export interface MotionLibraryOptions {
  profile?: string | null;
  random?: ParticleRandom;
  onDebug?: ((detail: unknown) => void) | null;
  calculations?: { matrix: Uint8Array } | null;
  read?: ((name: string) => Promise<Uint8Array | null>) | null;
}

export interface CanvasTextGlyphsOptions {
  family?: (name: string) => string | undefined;
  priorityFamilies?: (face?: string) => string[];
  fallbackFamilies?: (face?: string) => string[];
  ensureFamily?: ((name: string) => Promise<void>) | null;
  canvas?: () => OffscreenCanvas | HTMLCanvasElement;
}

export interface NativeConfigurationLanguageEntry {
  lang?: string;
  prefix: string;
  [key: string]: unknown;
}

export interface NativeConfigurationLanguage {
  default: number;
  ui: number;
  main: number;
  sub: number;
  entries: NativeConfigurationLanguageEntry[];
  optionTable: string;
}

export interface NativeConfigurationKeyRow {
  name: string;
  enabled: number;
  hide?: number;
  keyboard: Uint8Array;
  mouse: Uint8Array;
  joypad: Uint8Array;
  touch?: Uint8Array;
  rep_keyboard: Uint8Array;
  rep_mouse: Uint8Array;
  rep_joypad: Uint8Array;
  rep_touch?: Uint8Array;
}

export interface NativeConfigurationKeys {
  enableJoypad: number;
  rows: NativeConfigurationKeyRow[];
}

export interface NativeConfigurationOptions {
  profile?: string;
  startup?: unknown;
  gamedef?: unknown;
  preferences?: unknown;
  authorMode?: number;
  uiLanguage?: number;
  fontAvailability?: unknown;
  displayModes?: unknown;
  narrowEncoding?: NarrowEncoding;
  textCharacterMap?: Uint16Array;
}

export interface ParticlesOptions {
  game?: GameFiles;
  images?: ImageStore;
  registry?: unknown;
  profile?: string | null;
  random?: ParticleRandom;
  fps?: number;
  attachment?: unknown;
  deferGraphAttachment?: boolean;
  scriptLoadsBeforeTexture?: boolean;
  readScript?: unknown;
  now?: () => number;
  clock?: unknown;
  epoch?: number;
  onDebug?: ((detail: unknown) => void) | null;
  atlas?: unknown;
  projectGeometry?: (particles: unknown, options: unknown) => unknown;
  scriptBounds?: unknown;
  refBufferMemory?: unknown;
}

export interface NativeBootstrapOwnerOptions {
  executable?: NativeExecutableBytes | null;
  executableResources?: boolean;
  embeddedJavaScript?: boolean;
  seedFromClock?: boolean;
  explicitSeed?: number;
  glyphs?: CanvasTextGlyphs;
  fontFamilies?: () => unknown[];
}

export interface NativeWorldOptions {
  game: GameFiles;
  images: ImageStore;
  host: object;
  profile: string;
  nativeModule?: NativeModuleMetadata | null;
  configuration: NativeConfiguration;
  soundConfiguration?: unknown;
  storage: NativeFileStorage;
  audio?: AudioMixer | null;
  random: ParticleRandom;
  motionLibrary: MotionLibrary;
  sceneLanguages?: string[];
  steam?: NativeSteam | null;
  factories?: Record<number, unknown>;
  bootstrapOwner?: NativeBootstrapOwnerOptions | null;
  startupDocument?: unknown;
  transitionalExe?: TransitionalExeAdapter | null;
  prepareSceneWorkers?: boolean;
  sceneWorkers?: SceneWorkerPool | null;
  installM2?: (world: NativeWorld) => void;
  particleRegistry?: unknown;
  frameSource?: FrameSource | null;
  narrowEncoding?: NarrowEncoding;
  sceneTextEncoding?: SceneTextEncoding;
  textCharacterMap?: Uint16Array;
  textHook?: NativeTextHook | ArrayBufferView | ArrayBuffer | null;
}

export interface NativeWorldGraphics {
  cursor: {
    changed(): void;
    setVisible(visible: boolean): void;
  };
  view: {
    configure(options: {
      clientWidth?: number;
      clientHeight?: number;
      [key: string]: unknown;
    }): void;
  };
  stage: unknown;
  [key: string]: unknown;
}

export interface NativeWorldMovies {
  readonly renderGate: boolean;
  activate(): void;
  settle(): Promise<void>;
  [key: string]: unknown;
}

export interface NativeWorldParticles {
  host?: {
    unsupported?: Iterable<string>;
    events?: unknown[];
    [key: string]: unknown;
  };
  drawItems(): unknown[];
  [key: string]: unknown;
}

export interface NativeWorldM2 {
  scenePreparation?: {
    resume(): void;
  };
  [key: string]: unknown;
}

export interface SceneStackFrame {
  name: string;
  line: number;
  messageIndex: number;
  messageLine: number | null;
}

export interface SceneLogEntry {
  scene: string;
  index: number;
  sequence: number;
  speaker?: string | null;
  originalSpeaker?: string | null;
  text: string;
  nameID?: number;
  [key: string]: unknown;
}

export interface SceneScriptTranslationEntry {
  text?: string;
  speaker?: string;
}

export interface SceneScriptRecord {
  translation?: Record<string, SceneScriptTranslationEntry[] | undefined> | null;
  [key: string]: unknown;
}

export interface StageActorRecord {
  model?: unknown;
  touch?: unknown;
  [key: string]: unknown;
}

export type FESObjectType = keyof typeof import('../src/fes/types.mjs').FES_OBJECT_TYPES;

export interface FESObjectRecord {
  type: FESObjectType;
  key: string;
  text: string;
  reveal(frameCount: number): number;
}

export type NativeWorldInputBindings = NativeInputBindings;
