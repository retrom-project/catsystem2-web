// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { decodeText } from './binary.mjs';
import { ImageStore } from './formats/hg3.mjs';
import { FESPlayer } from './fes/player.mjs';
import { ScenePlayer, parseMessage } from './scene.mjs';
import { EmoteProfiles } from './emote/profiles.mjs';
import { EmoteRuntime } from './emote/runtime.mjs';
import { EmoteGL } from './render/emote-gl.mjs';
import { CanvasRenderer } from './render/canvas.mjs';
import { CanvasTextGlyphs, CJK_TEXT_FALLBACKS, FIXED_TEXT_FAMILY } from './render/native-text.mjs';
import { AudioMixer } from './audio.mjs';
import { SaveStore } from './saves.mjs';
import { parseXML, XMLNode } from './xml.mjs';
import { EngineHost } from './host.mjs';
import { Particles } from './particles.mjs';
import { Transition } from './render/transition.mjs';
import { selectNativeCheckpointProfile, selectNativeProfile } from './native/profile.mjs';
import { MotionLibrary } from './motion/library.mjs';
import { ParticleRandom } from './ppi/random.mjs';
import { CHECKPOINT_LIMIT, checkpointBytes } from './checkpoint.mjs';
import { NativeWorld } from './native/world.mjs';
import { NativeConfiguration } from './native/config.mjs';
import { NativeFileStorage } from './native/storage.mjs';
import { parseNativeXML } from './native/xml.mjs';
import { isStartupIniBytes, parseStartupDocument } from './native/startup-ini.mjs';
import { nativeABI } from './native/abi/index.mjs';
import { detectSceneTextEncodingFromChunks, normalizeNarrowEncoding } from './native/data-text.mjs';
import { NativeSceneReader } from './native/scene-data.mjs';
import { loadNativeFreeType } from './native/font-backend.mjs';
import { loadNativeZlib } from './native/zlib.mjs';
import { NativeInputBindings } from './native/input-bindings.mjs';
import { prepareSceneWorkerPool } from './native/scene-workers.mjs';
import { browserWindowsLanguageID } from './native/windows-language-ids.mjs';
import { NativeSteam } from './native/steam.mjs';
import { requireCheckpointRestoreOwner } from './native/original-adapter.mjs';
import { NativeTextHook, normalizeTextHookBytes } from './native/text-hook.mjs';
import { DiagnosticMessageRing, buildDiagnosticBundle } from './diagnostic-bundle.mjs';
/** @typedef {import('./files.mjs').GameFiles} GameFiles */
/** @typedef {import('../types/files.d.ts').MovieSource} MovieSource */
/** @typedef {import('../types/checkpoint.d.ts').CatSystem2Checkpoint} CatSystem2Checkpoint */
/** @typedef {import('../types/checkpoint.d.ts').NativeGameSaveStatus} NativeGameSaveStatus */
/** @typedef {import('../types/checkpoint.d.ts').NativeGameSaveExport} NativeGameSaveExport */
/** @typedef {import('../types/engine.d.ts').NarrowEncoding} NarrowEncoding */
/** @typedef {import('../types/engine.d.ts').SceneTextEncoding} SceneTextEncoding */
/** @typedef {import('../types/engine.d.ts').EngineMode} EngineMode */
/** @typedef {import('../types/engine.d.ts').FrameWaitLease} FrameWaitLease */
/** @typedef {import('../types/engine.d.ts').LanguageEntry} LanguageEntry */
/** @typedef {import('../types/engine.d.ts').NativeModuleMetadata} NativeModuleMetadata */
/** @typedef {import('../types/engine.d.ts').NativeExecutableBytes} NativeExecutableBytes */
/** @typedef {import('../types/engine.d.ts').PrepareBrowserModulesOptions} PrepareBrowserModulesOptions */
/** @typedef {import('../types/engine.d.ts').SceneWorkerPool} SceneWorkerPool */
/** @typedef {import('../types/engine.d.ts').DiagnosticBundle} DiagnosticBundle */
/** @typedef {import('../types/engine.d.ts').DiagnosticMessageSource} DiagnosticMessageSource */
/** @typedef {import('../types/engine.d.ts').CatSystem2Options} CatSystem2Options */
/** @typedef {import('../types/engine.d.ts').CatSystem2InitializeOptions} CatSystem2InitializeOptions */
/** @typedef {import('../types/engine.d.ts').CatSystem2RestoreOptions} CatSystem2RestoreOptions */
/** @typedef {import('../types/engine.d.ts').CatSystem2ExportGameSaveOptions} CatSystem2ExportGameSaveOptions */
/** @typedef {import('../types/engine.d.ts').CatSystem2Status} CatSystem2Status */
/** @typedef {import('../types/engine.d.ts').StoryMessageState} StoryMessageState */
/** @typedef {import('../types/engine.d.ts').TouchContactPhase} TouchContactPhase */

/**
 * @param {PrepareBrowserModulesOptions} [options]
 * @returns {Promise<SceneWorkerPool | undefined>}
 */
export async function prepareBrowserModules({
  signal,
  profile = null,
  prepareSceneWorkers = false,
} = {}) {
  signal?.throwIfAborted();
  const freeTypeVersions = profile ? [nativeABI(profile).text.freeTypeVersion] : ['2.7.1', '2.4.8'],
    prepared = Promise.all([
      import('./native/fes-text-layout.mjs'),
      loadNativeZlib(),
      ...freeTypeVersions.map(loadNativeFreeType),
      new CanvasTextGlyphs().ready(),
    ]);
  if (!signal) await prepared;
  else {
    // A launch can stop waiting while the immutable module state remains shared.
    /** @type {() => void} */
    let onAbort = () => {};
    const aborted = new Promise((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      await Promise.race([prepared, aborted]);
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }
  if (prepareSceneWorkers) return await prepareSceneWorkerPool(signal);
}

/** @typedef {{ key: string; size?: number; read: () => Promise<Uint8Array | null> }} SceneSampleCandidate */

/**
 * Collect prioritized CatScene (`.cst`) candidates in three tiers:
 * 1. Active overlay layers (`game.overlayGames`, loose then archive overrides/entries)
 * 2. Base override archives (`update*.int` descending) and base loose `.cst` files
 * 3. Remaining base `.cst` entries (`game.names('cst')`)
 * @param {GameFiles} game
 * @returns {SceneSampleCandidate[][]}
 */
function prioritizedSceneSampleTiers(game) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @param {string} name */
  const baseKey = (name) => {
    const normalized = name.replaceAll('\\', '/').toLowerCase(),
      slash = normalized.lastIndexOf('/');
    return slash >= 0 ? normalized.slice(slash + 1) : normalized;
  };
  /**
   * @param {SceneSampleCandidate[]} bucket
   * @param {string} name
   * @param {import('../types/files.d.ts').FileHit | null | undefined} hit
   */
  const pushHit = (bucket, name, hit) => {
    if (!name.toLowerCase().endsWith('.cst') || !hit) return;
    const key = baseKey(name);
    if (seen.has(key)) return;
    seen.add(key);
    bucket.push({
      key,
      size: hit.size,
      read: () => hit.file.read(hit.offset, hit.size),
    });
  };

  /** @type {SceneSampleCandidate[]} */
  const overlayTier = [];
  for (const layer of game.overlayGames ?? []) {
    if (layer.nativeSearch) {
      for (const [path, hit] of layer.nativeSearch.loose) pushHit(overlayTier, path, hit);
      for (const archive of layer.nativeSearch.overrides)
        for (const [entryName, hit] of archive.entries) pushHit(overlayTier, entryName, hit);
    }
    if (typeof layer.names === 'function') {
      for (const name of layer.names('cst')) {
        const key = baseKey(name);
        if (seen.has(key)) continue;
        const hit = typeof layer.lookup === 'function' ? layer.lookup(name) : null;
        if (hit) pushHit(overlayTier, name, hit);
        else {
          seen.add(key);
          overlayTier.push({ key, read: () => layer.read(name) });
        }
      }
    }
  }

  /** @type {SceneSampleCandidate[]} */
  const patchTier = [];
  if (game.nativeSearch) {
    for (const archive of game.nativeSearch.overrides)
      for (const [entryName, hit] of archive.entries) pushHit(patchTier, entryName, hit);
    for (const [path, hit] of game.nativeSearch.loose) pushHit(patchTier, path, hit);
  }

  /** @type {SceneSampleCandidate[]} */
  const baseTier = [];
  if (typeof game.names === 'function') {
    for (const name of game.names('cst')) {
      const key = baseKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = typeof game.lookup === 'function' ? game.lookup(name) : null;
      baseTier.push({
        key,
        size: hit?.size,
        read: () => (game.readNative ? game.readNative(name, 3) : game.read(name)),
      });
    }
  }

  return [overlayTier, patchTier, baseTier];
}

/**
 * @param {readonly SceneSampleCandidate[]} candidates
 * @returns {Promise<{ chunks: Uint8Array[]; nonAsciiBytes: number }>}
 */
async function sampleSceneTier(candidates) {
  /** @type {Uint8Array[]} */
  const chunks = [];
  let nonAsciiBytes = 0,
    nonAsciiFiles = 0,
    scanned = 0;
  for (const candidate of candidates) {
    if (
      nonAsciiFiles >= 16 ||
      nonAsciiBytes >= 65536 ||
      (nonAsciiFiles >= 4 && nonAsciiBytes >= 8192) ||
      scanned >= 64
    )
      break;
    if (candidate.size !== undefined && candidate.size < 32) continue;
    scanned++;
    let bytes = null;
    try {
      bytes = await candidate.read();
    } catch {
      continue;
    }
    if (!bytes) continue;
    const reader = new NativeSceneReader();
    let loaded = false;
    try {
      loaded = await reader.load(bytes);
    } catch {
      continue;
    }
    if (!loaded) continue;
    let fileNonAscii = 0;
    for (let block = 0; block < reader.blockCount && nonAsciiBytes < 65536; block++) {
      const info = reader.blockInfo(block);
      for (let line = 0; line < info.count && nonAsciiBytes < 65536; line++) {
        const kind = reader.type(block, line);
        if (kind !== 0x20 && kind !== 0x21) continue;
        const text = reader.text(block, line);
        if (!text?.length) continue;
        let high = 0;
        for (let i = 0; i < text.length; i++) if (text[i] >= 0x80) high++;
        if (!high) continue;
        chunks.push(text);
        nonAsciiBytes += high;
        fileNonAscii += high;
      }
    }
    if (fileNonAscii > 0) nonAsciiFiles++;
  }
  return { chunks, nonAsciiBytes };
}

/**
 * @param {GameFiles} game
 * @returns {Promise<SceneTextEncoding>}
 */
export async function detectGameSceneTextEncoding(game) {
  if (typeof game?.names !== 'function' && !game?.overlayGames?.length && !game?.nativeSearch)
    return 'cp932';
  const [overlayTier, patchTier, baseTier] = prioritizedSceneSampleTiers(game);
  if (overlayTier.length) {
    const sample = await sampleSceneTier(overlayTier);
    if (sample.chunks.length) {
      const encoding = detectSceneTextEncodingFromChunks(sample.chunks);
      if (encoding !== 'cp932' || sample.nonAsciiBytes >= 512) return encoding;
    }
  }
  if (patchTier.length) {
    const sample = await sampleSceneTier(patchTier);
    if (sample.chunks.length) {
      const encoding = detectSceneTextEncodingFromChunks(sample.chunks);
      if (encoding !== 'cp932' || sample.nonAsciiBytes >= 1024) return encoding;
    }
  }
  if (baseTier.length) {
    const sample = await sampleSceneTier(baseTier);
    if (sample.chunks.length) return detectSceneTextEncodingFromChunks(sample.chunks);
  }
  return 'cp932';
}

const noopState = () => {};
export class CatSystem2 {
  /** @type {string | undefined} */
  #storageNamespace;
  /** @type {string | null} */
  #importedGameSaveRevision = null;
  /** @type {{ world: NativeWorld; wait: unknown; lease: FrameWaitLease } | null} */
  #hostFrameWait = null;
  #diagnosticRing = new DiagnosticMessageRing();
  #recordedDiagnosticCount = 0;

  /** @param {CatSystem2Options} options */
  constructor({
    game,
    canvas,
    audioContext,
    video,
    nativeProfile,
    textEncoding = 'auto',
    textHook = null,
    uiLanguage,
    steam = null,
    randomSeed,
    storageNamespace,
    reclaimStorage = null,
    prepareSceneWorkers = true,
    sceneWorkers = null,
    transitionalExe = null,
    frameSource = null,
    onState = noopState,
    onClosed = () => {},
  }) {
    if (storageNamespace != null && (typeof storageNamespace !== 'string' || !storageNamespace))
      throw new TypeError('CatSystem2 storage namespace requires a nonempty string');
    this.#storageNamespace = storageNamespace;
    this.game = game;
    this.canvas = canvas;
    this.video = video ?? null;
    this.onState = onState;
    this.onClosed = onClosed;
    this.requestedNativeProfile = nativeProfile;
    if (!['auto', 'cp932', 'gbk', 'big5', 'utf8'].includes(textEncoding))
      throw new TypeError('Unsupported CatSystem2 text encoding');
    this.requestedTextEncoding = textEncoding;
    const textHookBytes = normalizeTextHookBytes(textHook);
    /** @type {NativeTextHook | null} */
    this.textHook = textHookBytes ? NativeTextHook.parse(textHookBytes) : null;
    this.requestedUILanguage = uiLanguage;
    this.randomSeed = randomSeed;
    this.reclaimStorage = reclaimStorage;
    this.prepareSceneWorkers = prepareSceneWorkers;
    this.sceneWorkers = sceneWorkers;
    this.transitionalExe = transitionalExe;
    this.frameSource = frameSource;
    /** @type {Record<number, number>} */
    this.globals = {};
    /** @type {Record<number, string>} */
    this.strings = {};
    /** @type {Set<string>} */
    this.unsupported = new Set();
    /** @type {ScenePlayer | null} */
    this.story = null;
    /** @type {{ name: string; player: FESPlayer; thumbnail: string | null } | null} */
    this.modal = null;
    /** @type {FESPlayer | null} */
    this.windowFES = null;
    /** @type {FESPlayer | null} */
    this.titleFES = null;
    this.skip = false;
    this.auto = false;
    this.skipAllowed = true;
    /** @type {Record<string, unknown>} */
    this.settings = {};
    this.pendingTitle = false;
    /** @type {CatSystem2Checkpoint | null} */
    this.pendingLoad = null;
    this.sceneHidden = false;
    /** @type {string | null} */
    this.themeName = null;
    /** @type {EngineMode} */
    this.mode = 'loading';
    /** @type {unknown[]} */
    this.vmEvidence = [];
    this.disposed = false;
    this.lastWait = false;
    this.frame = 0;
    /** @type {NativeSteam | null} */
    this.steam = steam ? (steam instanceof NativeSteam ? steam : new NativeSteam(steam)) : null;
    /** @type {Map<number, { scene: { stack: { name: string }[]; log: unknown[]; [key: string]: unknown }; globals: Record<number, number>; strings: Record<number, string>; themeName: string | null; audio: unknown }>} */
    this.history = new Map();
    canvas.width = game.width;
    canvas.hidden = false;
    canvas.height = game.height;
    this.images = new ImageStore(game);
    this.renderer = new CanvasRenderer(canvas, this.images);
    this.audio = new AudioMixer(game, audioContext);
    this.host = new EngineHost(this);
    this.random = new ParticleRandom(randomSeed);

    // Populated during initialize() / runtime lifecycle (declarations only, no runtime mutation).
    /** @type {NativeInputBindings} */
    this.inputBindings;
    /** @type {NativeWorld | undefined} */
    this.world;
    /** @type {string | undefined} */
    this.nativeProfile;
    /** @type {NativeModuleMetadata | null | undefined} */
    this.nativeModule;
    /** @type {NativeExecutableBytes | null | undefined} */
    this.nativeExecutable;
    /** @type {NarrowEncoding | undefined} */
    this.narrowEncoding;
    /** @type {SceneTextEncoding | undefined} */
    this.sceneTextEncoding;
    /** @type {MotionLibrary | undefined} */
    this.motionLibrary;
    /** @type {XMLNode | undefined} */
    this.startup;
    /** @type {XMLNode | undefined} */
    this.adv;
    /** @type {XMLNode | undefined} */
    this.vram;
    /** @type {EmoteProfiles | null | undefined} */
    this.profiles;
    /** @type {EmoteRuntime | null | undefined} */
    this.emote;
    /** @type {LanguageEntry[] | undefined} */
    this.languages;
    /** @type {string | undefined} */
    this.identity;
    /** @type {SaveStore | undefined} */
    this.saves;
    /** @type {number | undefined} */
    this.quickSaveStart;
    /** @type {number | undefined} */
    this.temporarySaveStart;
    /** @type {Map<string, number> | undefined} */
    this.names;
    /** @type {{ startup: unknown; gamedef: unknown } | undefined} */
    this.nativeDocuments;
    /** @type {NativeFileStorage | undefined} */
    this.nativeStorage;
    /** @type {Map<number, FESPlayer> | undefined} */
    this.nativeFES;
    /** @type {NativeWorld['runtime'] | undefined} */
    this.nativeRuntime;
    /** @type {NativeConfiguration | undefined} */
    this.nativeConfiguration;
    /** @type {NativeWorld['soundConfiguration'] | undefined} */
    this.nativeSoundConfiguration;
    /** @type {NativeWorld['stageRenderer'] | undefined} */
    this.stageRenderer;
    /** @type {FESPlayer | null | undefined} */
    this.extraFES;
    /** @type {Particles | null | undefined} */
    this.particles;
    /** @type {XMLNode | null | undefined} */
    this.theme;
    /** @type {boolean | undefined} */
    this.touchEnabled;
    /** @type {number | null | undefined} */
    this.lastTouchAvailable;
    /** @type {boolean | undefined} */
    this.pendingTouchEnter;
    /** @type {number | undefined} */
    this.lastAdvance;
    /** @type {number | undefined} */
    this.historyMessage;
    /** @type {Transition | null | undefined} */
    this.transitionState;
    /** @type {MovieSource | null | undefined} */
    this.legacyMovieSource;
    /** @type {string | undefined} */
    this.flowName;
    /** @type {((error: unknown) => void) | undefined} */
    this.onError;
    /** @type {((id: number, enabled: boolean) => void) | undefined} */
    this.onNativeMenuChanged;
    /** @type {((id: number, checked: boolean) => void) | undefined} */
    this.onNativeMenuChecked;
    /** @type {((message: unknown, world: NativeWorld) => void) | undefined} */
    this.onNativeWindowMessage;
    /** @type {((request: unknown) => void) | undefined} */
    this.onImageLoaded;
    /** @type {string[] | undefined} */
    this.nativeLog;
    /** @type {unknown[] | undefined} */
    this.nativeDiagnostics;
    /** @type {boolean | undefined} */
    this.systemButtons;
  }
  get storageNamespace() {
    return this.#storageNamespace;
  }
  get importedGameSaveRevision() {
    return this.#importedGameSaveRevision;
  }
  /**
   * @param {CatSystem2InitializeOptions} [options]
   * @returns {Promise<void>}
   */
  async initialize({ checkpoint, gameSave, signal } = {}) {
    signal?.throwIfAborted();
    if (checkpoint && gameSave !== undefined)
      throw new Error('An instant checkpoint and native game save cannot be loaded together');
    let selected, identity;
    if (checkpoint) {
      requireCheckpointRestoreOwner(checkpoint.world, this.transitionalExe);
      identity = await this.game.fingerprint();
      if (
        checkpoint.format !== 'catsystem2-web' ||
        checkpoint.sourceIdentity !== identity ||
        !checkpoint.world
      )
        throw new Error('Checkpoint does not match the current game or format');
      selected = await selectNativeCheckpointProfile(
        this.game,
        checkpoint.world,
        this.requestedNativeProfile,
      );
    } else selected = await selectNativeProfile(this.game, this.requestedNativeProfile);
    this.nativeProfile = selected.profile;
    this.nativeModule = selected.module;
    this.nativeExecutable = selected.executable;
    this.narrowEncoding = normalizeNarrowEncoding(
      this.requestedTextEncoding === 'auto'
        ? selected.narrowEncoding
        : this.requestedTextEncoding === 'utf8'
          ? 'cp932'
          : this.requestedTextEncoding,
    );
    const abi = nativeABI(selected.profile);
    if (this.requestedTextEncoding === 'utf8' && !abi.layouts.textCores.utf8)
      throw new Error('Selected native ABI does not support UTF-8 scene text');
    const loosePath = abi.startup.loosePath,
      startupBytes = await (loosePath
        ? ((await this.game.readLoose(loosePath)) ??
          (loosePath.endsWith('.ini') ? await this.game.read(loosePath) : null))
        : ((await this.game.read('startup.xml')) ?? (await this.game.read('startup.ini')))),
      startup = startupBytes ? parseStartupDocument(startupBytes, abi.xmlEncoding) : undefined;
    if (loosePath) {
      this.game = this.game.withStartup(startupBytes);
      this.images.game = this.game;
      const { width, height } = this.game;
      if (this.canvas.width !== width || this.canvas.height !== height)
        this.renderer.resize(width, height);
    }
    this.motionLibrary = new MotionLibrary(this.game, {
      profile: this.nativeProfile,
      random: this.random,
    });
    /** @param {string} name */
    const xml = async (name) => {
      const bytes = await this.game.read(name);
      return bytes ? parseXML(decodeText(bytes)) : new XMLNode('document');
    };
    this.startup = startupBytes
      ? isStartupIniBytes(startupBytes)
        ? /** @type {XMLNode} */ (startup)
        : parseXML(decodeText(startupBytes))
      : new XMLNode('document');
    [this.adv, this.vram] = await Promise.all([xml('adv.xml'), xml('vram.xml')]);
    this.profiles = null;
    this.emote = null;
    this.languages = (this.startup.node('language')?.children || [])
      .filter((n) => /^L\d+$/i.test(n.name))
      .map((n) => ({ code: n.value('prefix'), name: n.value('lang') }));
    if (!this.languages.length) this.languages = [{ code: 'jp', name: 'Japanese' }];
    /** @type {SceneTextEncoding | undefined} */
    let detectedSceneEncoding;
    if (
      this.requestedTextEncoding === 'auto' &&
      this.narrowEncoding === 'cp932' &&
      !this.game.textCharacterMap &&
      this.languages.length <= 1
    ) {
      const detected = await detectGameSceneTextEncoding(this.game);
      if (detected === 'utf8') {
        if (abi.layouts.textCores.utf8) detectedSceneEncoding = 'utf8';
      } else {
        this.narrowEncoding = detected;
      }
    }
    this.sceneTextEncoding =
      this.requestedTextEncoding === 'utf8'
        ? 'utf8'
        : (detectedSceneEncoding ?? this.narrowEncoding);
    if (this.narrowEncoding !== 'cp932') this.game.applyStartupTitleEncoding?.(this.narrowEncoding);
    this.identity = identity ?? (await this.game.fingerprint());
    const storageNamespace = this.#storageNamespace ?? this.identity;
    if (gameSave === undefined) {
      this.saves = new SaveStore(storageNamespace);
      await this.saves.open();
    }
    this.quickSaveStart = Number(this.adv.value('save', 'quicksave', 'start')) || 5000;
    this.temporarySaveStart = Number(this.adv.value('save', 'autoerase', 'start')) || 7000;
    this.names = await this.host.speakerTable();
    await this.renderer.loadFonts(this.game);
    const gamedefBytes = await (this.game.readNative
        ? this.game.readNative('config.int/gamedef.xml', 3)
        : this.game.read('config.int/gamedef.xml')),
      gamedef = gamedefBytes ? parseNativeXML(gamedefBytes, abi.xmlEncoding) : undefined;
    this.nativeDocuments = { startup, gamedef };
    this.nativeStorage = new NativeFileStorage(this.game, storageNamespace, undefined, {
      reclaimStorage: this.reclaimStorage,
    });
    await this.nativeStorage.open();
    if (gameSave !== undefined) await this.nativeStorage.prepareGameSave(gameSave, { signal });
    signal?.throwIfAborted();
    this.#importedGameSaveRevision =
      gameSave == null ? null : this.nativeStorage.gameSaveStatus().revision;
    this.nativeFES = new Map();
    this.world = this.createNativeWorld();
    if (checkpoint) {
      await this.restore(checkpoint, { preserveInput: false });
      if (this.onState !== noopState) this.onState(this.status());
      return;
    }
    this.bindNativeBanks();
    const main = this.startup.value('SCRIPT', 'start') || 'main.kcs';
    await this.world.initialize(main);
    this.bindNativeBanks();
    this.mode = 'running';
    if (this.onState !== noopState) this.onState(this.status());
  }
  /** @returns {string[]} */
  textGlyphPriorityFamilies() {
    if (!this.textHook?.fontPriority || this.game.overlayFontName) return [];
    const generic = new Set(['sans-serif', 'serif', 'monospace', 'system-ui']);
    return [...new Set([...CJK_TEXT_FALLBACKS.gbk, ...CJK_TEXT_FALLBACKS.big5])].filter(
      (family) =>
        family !== FIXED_TEXT_FAMILY &&
        family !== 'Droid Sans Fallback' &&
        !generic.has(family.toLowerCase()),
    );
  }
  /** @returns {string[]} */
  textGlyphFallbackFamilies() {
    if (this.sceneTextEncoding === 'utf8' || this.requestedTextEncoding === 'utf8')
      return [
        ...new Set([
          this.renderer?.defaultFont ?? FIXED_TEXT_FAMILY,
          ...CJK_TEXT_FALLBACKS.gbk,
          ...CJK_TEXT_FALLBACKS.big5,
        ]),
      ];
    const primary = this.game.overlayFontName && this.renderer?.defaultFont;
    const mappedFallback =
      this.game.textCharacterMap || this.textHook?.active
        ? [...new Set([...CJK_TEXT_FALLBACKS.gbk, ...CJK_TEXT_FALLBACKS.big5])]
        : null;
    if (primary)
      return [
        primary,
        ...(this.narrowEncoding && this.narrowEncoding !== 'cp932'
          ? (CJK_TEXT_FALLBACKS[this.narrowEncoding] ?? CJK_TEXT_FALLBACKS.gbk)
          : (mappedFallback ?? CJK_TEXT_FALLBACKS.cp932)),
      ];
    if (this.narrowEncoding && this.narrowEncoding !== 'cp932') {
      const bundled = this.renderer?.defaultFont ? [this.renderer.defaultFont] : [];
      return [...bundled, ...(CJK_TEXT_FALLBACKS[this.narrowEncoding] ?? [])];
    }
    if (mappedFallback) {
      const bundled = this.renderer?.defaultFont ? [this.renderer.defaultFont] : [];
      return [...bundled, ...mappedFallback];
    }
    if (this.languages?.some((lang) => /^(?:cn|zh|sc|tc|tw|chs|cht)$/i.test(lang.code || '')))
      return [FIXED_TEXT_FAMILY, ...CJK_TEXT_FALLBACKS.gbk];
    return [];
  }
  /** @returns {NativeGameSaveStatus} */
  gameSaveStatus() {
    return (
      this.nativeStorage?.gameSaveStatus() ?? { progress: false, revision: '0', slotRevision: '0' }
    );
  }
  /**
   * @param {CatSystem2ExportGameSaveOptions} [options]
   * @returns {Promise<NativeGameSaveExport | null>}
   */
  async exportGameSave({ signal } = {}) {
    signal?.throwIfAborted();
    return this.nativeStorage?.exportGameSave({ signal }) ?? null;
  }
  /**
   * @param {{ audio?: AudioMixer; nativeModule?: NativeModuleMetadata | null; executable?: NativeExecutableBytes | null }} [options]
   * @returns {NativeWorld}
   */
  createNativeWorld({
    audio = this.audio,
    nativeModule = this.nativeModule,
    executable = this.nativeExecutable,
  } = {}) {
    const { startup, gamedef } = /** @type {{ startup: unknown; gamedef: unknown }} */ (
        this.nativeDocuments
      ),
      game = Object.create(this.game),
      uiLanguage = this.requestedUILanguage ?? browserWindowsLanguageID(),
      random = new ParticleRandom(this.randomSeed),
      profile = /** @type {string} */ (this.nativeProfile),
      storage = this.nativeStorage;
    if (!storage) throw new Error('Native storage is not initialized');
    if (this.game.nativeResources) game.nativeResources = Object.create(this.game.nativeResources);
    audio.game = game;
    const world = new NativeWorld({
      transitionalExe: this.transitionalExe,
      prepareSceneWorkers: this.prepareSceneWorkers,
      sceneWorkers: this.sceneWorkers,
      game,
      images: this.images,
      host: this.host,
      frameSource: this.frameSource,
      profile,
      narrowEncoding: this.narrowEncoding,
      sceneTextEncoding: this.sceneTextEncoding,
      textCharacterMap: this.game.textCharacterMap,
      textHook: this.textHook,
      startupDocument: startup,
      nativeModule,
      bootstrapOwner: {
        executable,
        executableResources: true,
        embeddedJavaScript: nativeABI(profile).capabilities.embeddedJavaScript,
        seedFromClock: this.randomSeed === undefined,
        explicitSeed: this.randomSeed,
        glyphs: new CanvasTextGlyphs({
          /** @param {string} name */
          family: (name) => this.renderer.fonts.get(name.toLowerCase()),
          priorityFamilies: () => this.textGlyphPriorityFamilies(),
          fallbackFamilies: () => this.textGlyphFallbackFamilies(),
          /** @param {string} name */
          ensureFamily: (name) => this.renderer.ensureFontLoaded(name),
        }),
        fontFamilies: () => this.renderer.nativeFontFamilies(uiLanguage),
      },
      configuration: new NativeConfiguration({
        profile,
        startup,
        gamedef,
        /** @param {string} name */
        fontAvailability: (name) => this.renderer.fontAvailable(name),
        uiLanguage,
        narrowEncoding: this.narrowEncoding,
        textCharacterMap: this.game.textCharacterMap,
      }),
      storage,
      audio,
      random,
      motionLibrary: new MotionLibrary(game, { profile, random }),
      sceneLanguages: (this.languages ?? []).map((language) => language.code),
      steam: this.steam,
    });
    world.stageRenderer.attach(this.renderer, this.emote);
    world.inputBindings = new NativeInputBindings(world.input, world.configuration);
    return world;
  }
  bindNativeBanks() {
    const world = /** @type {NativeWorld} */ (this.world);
    this.nativeModule = world.nativeModule;
    world.refreshTitle();
    world.graphics.cursor.changed();
    world.movies.activate();
    this.nativeRuntime = world.runtime;
    this.nativeConfiguration = world.configuration;
    this.nativeSoundConfiguration = world.soundConfiguration;
    this.motionLibrary = world.motionLibrary;
    this.random = world.random;
    if (world.audio) this.audio = world.audio;
    this.stageRenderer = world.stageRenderer;
    if (world.inputBindings) this.inputBindings = world.inputBindings;
    if (nativeABI(world.profile).startup.applicationServices.includes('global-strings'))
      world.window.refreshLanguageMenu();
    const task = world.main;
    if (!task) return;
    const bank = this.nativeRuntime.variableBank(task, false);
    this.nativeRuntime.stringBank(task);
    this.globals = bank ? this.nativeRuntime.bankView(task.context.variableBank) : {};
    this.strings = this.nativeRuntime.bankView(task.context.stringBank, 'string-bank');
  }
  nativeWindowStateChanged() {
    if (!this.world) return;
    const screen = this.world.configuration.screen,
      fullscreen = Number(!this.host.nativeIsWindow());
    if (screen.fullscreen !== fullscreen) this.world.markConfigurationDirty();
    screen.fullscreen = fullscreen;
    screen.currentWidth = fullscreen ? screen.fullWidth : screen.width;
    screen.currentHeight = fullscreen ? screen.fullHeight : screen.height;
    this.world.graphics.view.configure({
      clientWidth: screen.currentWidth,
      clientHeight: screen.currentHeight,
    });
  }
  fes() {
    const p = new FESPlayer(this.game, this.images, this.host, this.globals, this.strings);
    p.language = this.language('lang_ui');
    p.languageMain = this.language('lang_text_main');
    p.motionLibrary = this.motionLibrary;
    return p;
  }
  /**
   * @param {string} setting
   * @returns {string}
   */
  language(setting) {
    const languages = /** @type {LanguageEntry[]} */ (this.languages);
    return languages[this.host.config(setting)]?.code || languages[0].code;
  }
  updateLanguage() {
    for (const p of [this.titleFES, this.windowFES, this.extraFES, this.modal?.player])
      if (p) {
        p.language = this.language('lang_ui');
        p.languageMain = this.language('lang_text_main');
      }
    if (this.story) {
      const story = this.story;
      story.language = this.language('lang_text_main');
      /** @param {StoryMessageState} entry */
      const translated = (entry) => {
        const script = story.scripts.get(entry.scene);
        if (!script) return null;
        const text = script.translation?.[story.language]?.[entry.index];
        const parsed = parseMessage(text?.text ?? entry.original);
        return {
          text: parsed.text.trim(),
          runs: parsed.runs,
          speaker: text?.speaker || entry.originalSpeaker || null,
        };
      };
      for (const entry of story.log) {
        const text = translated(entry);
        if (text) Object.assign(entry, text);
      }
      const message = story.currentMessage,
        text = message ? translated(message) : null;
      if (
        message &&
        text &&
        (message.text !== text.text ||
          message.speaker !== text.speaker ||
          JSON.stringify(message.runs) !== JSON.stringify(text.runs))
      ) {
        Object.assign(message, text);
        this.message(message);
        const lastLog = story.log.at(-1);
        if (lastLog) Object.assign(lastLog, message);
      }
    }
  }
  persistSettings() {
    const storageNamespace = this.#storageNamespace ?? this.identity;
    localStorage.setItem(`catsystem2:${storageNamespace}:settings`, JSON.stringify(this.settings));
  }
  /**
   * @param {string} name
   * @param {number} value
   */
  setFlag(name, value) {
    const n = Number(this.adv?.value('sysflag', name));
    if (Number.isInteger(n) && this.adv?.value('sysflag', name)) this.globals[n] = value;
  }
  /**
   * @param {string} name
   * @returns {number}
   */
  flag(name) {
    const n = Number(this.adv?.value('sysflag', name));
    return this.globals[n] || 0;
  }
  async startTitle() {
    await this.particles?.close();
    this.particles = null;
    this.audio.stopAll();
    this.story = null;
    this.modal = null;
    this.windowFES = null;
    this.extraFES = null;
    this.touchEnabled = false;
    this.themeName = null;
    this.sceneHidden = false;
    this.renderer.clearBase();
    await this.renderer.ensureAllFontsLoaded?.();
    this.titleFES = this.fes();
    await this.titleFES.start(this.flowName);
    this.mode = 'title';
    this.skip = false;
    this.auto = false;
  }
  async ensureLegacyEmote() {
    if (this.emote) return this.emote;
    await this.renderer.ensureAllFontsLoaded?.();
    this.profiles ??= await EmoteProfiles.load(this.game);
    this.emote = new EmoteRuntime(
      this.game,
      this.profiles,
      new EmoteGL(this.game.width, this.game.height),
    );
    return this.emote;
  }
  /** @param {string} name */
  async startStory(name) {
    await this.ensureLegacyEmote();
    await this.particles?.close();
    this.titleFES = null;
    this.modal = null;
    this.windowFES = null;
    this.extraFES = null;
    this.touchEnabled = false;
    this.lastWait = false;
    this.renderer.clearBase();
    this.themeName = null;
    this.story = new ScenePlayer(this.game, this.host, this.globals, this.strings);
    this.story.stage.configureVRAM(this.vram);
    this.story.stage.motionLibrary = this.motionLibrary;
    /** @param {unknown} request */
    this.story.stage.imageLoaded = (request) => this.host.imageLoaded(request);
    const replayBase = this.adv?.value('sysflag', 'kaisou') ?? '';
    if (replayBase !== '') this.story.replayFlagBase = Number(replayBase);
    this.story.language = this.language('lang_text_main');
    this.particles = new Particles(this.story.stage, {
      game: this.game,
      images: this.images,
      random: this.random,
      fps: 60,
    });
    await this.story.start(name);
    this.mode = 'story';
    this.history.clear();
    this.historyMessage = -1;
  }
  /**
   * @param {boolean} shown
   * @param {string} [name]
   */
  async setView(shown, name = 'default') {
    if (!shown) {
      this.host.showWindow(false);
      return;
    }
    if (this.themeName === name && this.windowFES) {
      this.host.showWindow(true);
      return;
    }
    const themeFile = this.adv?.value('etc', 'defwnd') || this.strings[800];
    if (!themeFile) throw new Error('No message window theme configured');
    const xml = parseXML(decodeText(await this.game.require(themeFile)));
    this.theme = xml.node(name) || xml.node('default') || null;
    if (!this.theme) throw new Error(`Missing message window theme ${name}`);
    for (let i = 0; i < 4; i++) {
      this.strings[900 + i] = this.theme.value('mes', `img0${i}`).replace(/\.hg3$/i, '');
      this.strings[910 + i] = this.theme.value('log', `img0${i}`).replace(/\.hg3$/i, '');
    }
    this.windowFES = this.fes();
    this.windowFES.transparent = true;
    await this.windowFES.start(this.theme.value('mes', 'script'));
    for (let i = 0; i < 6; i++) await this.windowFES.step();
    const windowRoot = this.windowFES.root;
    if (windowRoot) {
      windowRoot.invoke('MES_SETSTATE', Array(12).fill(1));
      windowRoot.invoke('MES_SHIFT', [0]);
      windowRoot.invoke('MES_SHOW', [1]);
    }
    this.extraFES = null;
    this.lastTouchAvailable = null;
    const extra = this.theme.value('ex0', 'script');
    if (extra && this.game.has(extra)) {
      this.extraFES = this.fes();
      this.extraFES.transparent = true;
      await this.extraFES.start(extra);
      for (let i = 0; i < 3; i++) await this.extraFES.step();
    }
    this.themeName = name;
  }
  /** @param {StoryMessageState} message */
  message(message) {
    const p = this.windowFES,
      root = p?.root;
    message.nameID = this.names?.get(message.originalSpeaker ?? '') ?? -1;
    const lastLog = this.story?.log.at(-1);
    if (lastLog) lastLog.nameID = message.nameID;
    if (!root) return;
    root.invoke('MES_CLEAR');
    this.strings[1000] = message.text;
    this.strings[1001] = message.speaker || '';
    const secondary = this.languages?.[this.host.config('lang_text_sub')]?.code;
    this.strings[1002] = secondary
      ? this.story?.scripts.get(message.scene)?.translation?.[secondary]?.[message.index]?.text ||
        ''
      : '';
    root.invoke('MES_SETNAME', [message.nameID]);
    root.invoke('MES_SETSTRING');
    root.invoke('MES_DRAW', [0]);
    root.invoke('MES_WAITINPUT', [Number(!message.continues)]);
    this.lastWait = !message.continues;
  }
  /**
   * @param {string} name
   * @param {readonly unknown[]} [parameters]
   */
  async openModal(name, parameters = []) {
    if (this.modal) return;
    const thumbnail = this.story ? this.host.captureThumbnail() : null;
    const player = this.fes();
    player.transparent = true;
    await player.start(name);
    parameters.forEach((v, i) => player.root?.setLocal(i, Number(v) || 0));
    this.modal = { name: name.toLowerCase().replace(/\.fes$/, ''), player, thumbnail };
  }
  /** @returns {FESPlayer | null} */
  activeFES() {
    if (this.world) return [...(this.nativeFES?.values() ?? [])].at(-1) ?? null;
    return (
      this.modal?.player ||
      (this.touchEnabled ? this.extraFES : null) ||
      this.windowFES ||
      this.titleFES ||
      null
    );
  }
  /** @returns {FESPlayer[]} */
  pointerPlayers() {
    if (this.world) return [...(this.nativeFES?.values() ?? [])].reverse();
    return this.modal
      ? [this.modal.player]
      : this.touchEnabled
        ? this.extraFES
          ? [this.extraFES]
          : []
        : /** @type {FESPlayer[]} */ (
            [this.titleFES, this.windowFES, this.extraFES].filter(Boolean)
          ).reverse();
  }
  /**
   * @param {number | null} x
   * @param {number | null} y
   */
  hover(x, y) {
    if (this.world) {
      this.world.input.pointer(x === null ? -2147483648 : x, y === null ? -2147483648 : y);
      return;
    }
    const players = this.pointerPlayers(),
      hit = x === null ? null : players.find((p) => p.hit(x, y));
    for (const p of players) p.hover(p === hit ? x : null, p === hit ? y : null);
  }
  /**
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  beginDrag(x, y) {
    if (this.world) {
      this.pointerButton(x, y, 0, true);
      return false;
    }
    for (const p of this.pointerPlayers()) if (p.beginDrag(x, y)) return true;
    return false;
  }
  endDrag() {
    if (this.world) {
      this.inputBindings.mouse(0, false);
      return;
    }
    for (const p of this.pointerPlayers()) p.endDrag();
  }
  /** @returns {boolean} */
  get dragging() {
    if (this.world) return this.world.input.dragging;
    return this.pointerPlayers().some((p) => p.dragging);
  }
  /** @returns {FrameWaitLease | null} */
  beginFrameWait() {
    if (this.#hostFrameWait?.world !== this.world) this.#hostFrameWait = null;
    if (this.#hostFrameWait) throw new Error('A browser frame wait is already active');
    const world = this.world,
      wait = world?.beginHostFrameWait();
    if (!world || !wait) return null;
    /** @type {FrameWaitLease} */
    const lease = Object.freeze({});
    this.#hostFrameWait = { world, wait, lease };
    return lease;
  }
  suspendFramePacing() {
    this.world?.suspendHostFrames();
    this.#hostFrameWait = null;
  }
  /**
   * @param {object} frameWait
   * @returns {number | null}
   */
  frameWaitTime(frameWait) {
    const pending = this.#hostFrameWait;
    if (!pending || pending.lease !== frameWait)
      throw new Error('Native timer sampling requires its actual browser wait');
    return pending.world === this.world ? pending.world.clock.tickCount() : null;
  }
  /**
   * @param {number} [count]
   * @param {object | null} [frameWait]
   * @param {number | null} [frameTimer]
   * @returns {Promise<void>}
   */
  async step(count = 1, frameWait = null, frameTimer = null) {
    if (this.#hostFrameWait && this.#hostFrameWait.world !== this.world) {
      this.#hostFrameWait = null;
      return;
    }
    if (this.world?.framePacer) {
      const pending = this.#hostFrameWait,
        world = this.world;
      if (!pending || pending.lease !== frameWait)
        throw new Error('Native browser update requires its actual frame wait');
      if (
        typeof frameTimer !== 'number' ||
        !Number.isInteger(frameTimer) ||
        frameTimer < 0 ||
        frameTimer > 0xffffffff
      )
        throw new Error('Native browser update requires its wait-return timer sample');
      this.#hostFrameWait = null;
      const updated = await world.resumeHostFrameWait(
        pending.wait,
        () => this.inputBindings.sample(),
        frameTimer,
      );
      if (!updated) return;
      this.nativeStorage?.pruneToolbarQuickSave();
      if (world.quitRequested) {
        this.mode = 'closed';
        await this.dispose();
        this.onClosed();
        return;
      }
      this.frame = world.frame;
      this.audio.setFrame(this.frame);
      return;
    }
    for (let i = 0; i < count && !this.disposed; i++) {
      if (this.world) {
        this.inputBindings.sample();
        await this.world.tick();
        this.nativeStorage?.pruneToolbarQuickSave();
        if (this.world.quitRequested) {
          this.mode = 'closed';
          await this.dispose();
          this.onClosed();
          return;
        }
        this.frame = this.world.frame;
        this.audio.setFrame(this.frame);
        continue;
      }
      this.frame++;
      this.audio.setFrame(this.frame);
      if (this.story) {
        if (!this.modal && !this.host.movieActive()) {
          this.story.stage.frame++;
          await this.story.stage.updateMotions();
          if (
            this.skip &&
            this.skipAllowed &&
            ['input', 'frames', 'motions', 'tag'].includes(this.story.waiting?.kind)
          ) {
            this.windowFES?.root?.invoke('MES_SKIP');
            this.story.advance();
          } else if (
            this.auto &&
            this.frame - (this.lastAdvance || 0) > 240 &&
            !this.audio.voiceInfo().playing &&
            this.story.waiting?.kind === 'input'
          )
            this.advance();
          if (!this.touchEnabled) await this.story.tick();
          if (this.story.waiting?.kind === 'input' && !this.lastWait) {
            this.windowFES?.root?.invoke('MES_WAITINPUT', [1]);
            this.lastWait = true;
          }
        }
        if (this.windowFES) {
          await this.windowFES.step();
        }
        if (this.extraFES) {
          await this.extraFES.step();
          const enabled = Number(
            this.story.windowVisible &&
              Object.values(this.story.stage.actors).some((c) => c.model && c.touch),
          );
          if (enabled !== this.lastTouchAvailable) {
            this.extraFES.root?.invoke('MES_TOUCH_ENABLE', [enabled]);
            this.lastTouchAvailable = enabled;
          }
        }
        if (this.pendingTouchEnter) {
          this.pendingTouchEnter = false;
          this.extraFES?.root?.invoke('MES_ENTER_EX_OSAWARI');
        }
      } else if (this.titleFES) {
        await this.titleFES.step();
      }
      if (this.modal) {
        const modal = this.modal;
        await modal.player.step();
        if (modal.player.root && modal.player.root.finished !== null) {
          const code = modal.player.root.finished;
          this.modal = null;
          this.sceneHidden = false;
          if (modal.name === 'saveload' && code >= 0) {
            const saved = this.saves?.get(code);
            if (!saved) throw new Error(`Save ${code} is missing`);
            this.pendingLoad = /** @type {CatSystem2Checkpoint} */ (saved.data);
          } else if (modal.name.startsWith('hist') && code === -2)
            this.rollback(this.flag('logret_pathindex'));
        }
      }
      if (this.pendingLoad) {
        const saved = this.pendingLoad;
        this.pendingLoad = null;
        await this.restore(saved);
      }
      if (this.particles && this.story && !this.modal && !this.host.movieActive())
        await this.particles.update(this.story.stage.frame);
      if (this.pendingTitle) {
        this.pendingTitle = false;
        this.setFlag('rettitle', 1);
        await this.startTitle();
      }
      if (this.story && this.story.currentMessage?.sequence !== this.historyMessage)
        this.recordHistory();
    }
  }
  async render() {
    if (this.disposed) return;
    if (this.world) {
      const device = this.stageRenderer?.graphicsDevice ?? this.world.graphics?.device;
      if (device && ['lost', 'not-reset', 'rebuilding'].includes(device.status)) {
        this.world.completeHostFrame();
        if (this.onState !== noopState) this.onState(this.status());
        return;
      }
      const directContext = this.renderer.directContext ?? null,
        targetContext = directContext ?? this.renderer.ctx;
      if (directContext) this.renderer.setDirect?.(true);
      try {
        if (this.world.movies.renderGate) this.renderer.begin(targetContext);
        else
          await this.stageRenderer?.render(
            this.world.graphics.stage,
            this.audio.voiceInfo(),
            this.world.particles.drawItems(),
            { targetContext },
          );
        this.renderer.present();
      } catch (error) {
        if (device && !device.ready && device.status !== 'closed') {
          this.host?.nativeDiagnostic?.({
            type: 'graphics-device-lost-mid-frame',
            status: device.status,
            message: error instanceof Error ? error.message : String(error),
          });
        } else throw error;
      } finally {
        if (directContext) this.renderer.setDirect?.(false);
      }
      this.world.completeHostFrame();
      if (this.onState !== noopState) this.onState(this.status());
      return;
    }
    for (const p of [this.titleFES, this.windowFES, this.extraFES, this.modal?.player])
      if (p) await p.flush();
    if (this.story && !this.sceneHidden) {
      await this.stageRenderer?.render(
        this.story.stage,
        this.audio.voiceInfo(),
        this.particles?.drawItems(),
      );
      if (this.windowFES && this.story.view) await this.renderer.fes(this.windowFES, true);
      if (this.extraFES && this.story.view) await this.renderer.fes(this.extraFES, true);
    } else if (this.titleFES) await this.renderer.fes(this.titleFES);
    if (this.modal) await this.renderer.fes(this.modal.player, true);
    if (this.transitionState) {
      if (await this.transitionState.composite(this.renderer.ctx, this.frame))
        this.transitionState = null;
    }
    this.renderer.present();
    if (this.onState !== noopState) this.onState(this.status());
  }
  /**
   * @param {number} frames
   * @param {string} kind
   * @param {string} [mask]
   */
  setTransition(frames, kind, mask) {
    const pixels = kind === 'rwipe' && mask ? this.images.frame(mask) : null;
    this.transitionState = new Transition(this.canvas, frames, this.frame, kind, pixels, {
      maskName: mask ?? null,
      onDiagnostic: (detail) => this.host?.nativeDiagnostic?.(detail),
    });
  }
  advance() {
    if (this.world) {
      this.inputBindings.tap(2);
      return;
    }
    if (!this.story || this.modal || this.touchEnabled) return;
    /** @param {{ type: string; key: string }} o */
    const isMainString = (o) => o.type === 'STRING8' && o.key === 'str';
    const windowRoot = this.windowFES?.root;
    const text = windowRoot?.objects.find(isMainString);
    if (
      text &&
      windowRoot &&
      this.windowFES &&
      text.reveal(this.windowFES.frameCount) < text.text.length
    )
      windowRoot.invoke('MES_SKIP');
    else {
      this.story.advance();
      this.lastAdvance = this.frame;
      this.lastWait = false;
      this.windowFES?.root?.invoke('MES_WAITINPUT', [0]);
    }
  }
  confirm() {
    if (this.world) {
      this.inputBindings.tap(0);
      return;
    }
    if (!this.activeFES()?.press()) this.advance();
  }
  cancel() {
    if (this.world) {
      this.inputBindings.tap(1);
      return;
    }
    if (this.video && !this.video.paused) {
      this.video.pause();
      this.video.hidden = true;
    } else if (this.touchEnabled || this.modal || !this.story) this.activeFES()?.rightClick();
    else this.host.systemAction(23).catch((e) => this.onError?.(e));
  }
  /**
   * @param {number} x
   * @param {number} y
   */
  click(x, y) {
    if (this.world) {
      this.pointerButton(x, y, 0, true);
      this.pointerButton(x, y, 0, false);
      return;
    }
    const player = this.pointerPlayers().find((p) => p.hit(x, y));
    if (player) player.click(x, y);
    else {
      this.activeFES()?.click(x, y);
      this.advance();
    }
  }
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} button
   * @param {boolean} down
   */
  pointerButton(x, y, button, down) {
    if (!Number.isInteger(button) || button < 0 || button > 4) return;
    /** @type {NativeWorld} */ (this.world).input.pointer(x, y);
    this.inputBindings.mouse(button, down);
  }
  /**
   * @param {number} id
   * @param {number} x
   * @param {number} y
   * @param {TouchContactPhase} phase
   */
  touchContact(id, x, y, phase) {
    /** @type {NativeWorld} */ (this.world).input.pointer(x, y);
    this.inputBindings.contact(id, x, y, phase);
  }
  /** @param {string} name */
  async playMovie(name) {
    if (!this.video) throw new Error('Movie playback needs a video element');
    this.audio.stop('voice');
    const video = this.video;
    const file =
        this.game.resolveCategory?.(name, 'movie') ?? this.game.resolve(name, ['mp4', 'webm']),
      source = file ? await this.game.movieSource(file, (type) => video.canPlayType(type)) : null;
    if (!source)
      throw new Error(
        `Movie ${name} needs browser-compatible media; run npm run prepare:media -- <game-directory>`,
      );
    this.legacyMovieSource?.release?.();
    this.legacyMovieSource = source;
    video.src = source.url;
    video.hidden = false;
    video.onended = () => {
      video.hidden = true;
      this.legacyMovieSource?.release?.();
      this.legacyMovieSource = null;
    };
    await video.play();
  }
  /** @returns {number} */
  get checkpointLimit() {
    return this.nativeProfile && this.transitionalExe?.checkpointLimit
      ? this.transitionalExe.checkpointLimit(this.nativeProfile)
      : CHECKPOINT_LIMIT;
  }
  /**
   * @param {unknown} state
   * @returns {number}
   */
  checkpointSize(state) {
    return this.transitionalExe?.checkpointBytes
      ? this.transitionalExe.checkpointBytes(state, this.nativeProfile)
      : checkpointBytes(state);
  }
  /**
   * @param {boolean} [includeUI]
   * @returns {Promise<CatSystem2Checkpoint>}
   */
  async snapshot(includeUI = true) {
    if (this.world) {
      await this.world.resourceCache.settle();
      await this.world.movies.settle();
      const audioTime = this.audio.context.currentTime;
      /** @type {CatSystem2Checkpoint} */
      const state = {
        format: 'catsystem2-web',
        sourceIdentity: /** @type {string} */ (this.identity),
        world: this.world.snapshot(audioTime),
        audio: this.audio.snapshot(audioTime),
        emote: this.emote ? this.emote.snapshot() : { states: {}, randomState: 0x12345678 },
      };
      this.checkpointSize(state);
      return state;
    }
    if (!this.story) throw new Error('A story must be running to create a checkpoint');
    if (this.host.movieActive()) throw new Error('Finish or skip the movie before saving');
    if (this.story.currentMessage?.sequence !== this.historyMessage) this.recordHistory();
    return {
      format: 'catsystem2-web',
      sourceIdentity: /** @type {string} */ (this.identity),
      globals: { ...this.globals },
      strings: { ...this.strings },
      settings: { ...this.settings },
      history: [...this.history],
      scene: this.story.snapshot(),
      emote: this.emote?.snapshot(),
      audio: this.audio.snapshot(),
      particles: this.particles?.snapshot(),
      random: this.random.snapshot(),
      themeName: this.themeName,
      ui: includeUI
        ? {
            window: this.windowFES?.snapshot(),
            extra: this.extraFES?.snapshot(),
            touchEnabled: !!this.touchEnabled,
            modal: this.modal
              ? {
                  name: this.modal.name,
                  state: this.modal.player.snapshot(),
                  thumbnail: this.modal.thumbnail,
                }
              : null,
          }
        : null,
    };
  }
  /**
   * @param {CatSystem2Checkpoint} saved
   * @param {CatSystem2RestoreOptions} [options]
   * @returns {Promise<void>}
   */
  async restore(saved, { preserveInput = true } = {}) {
    if (this.world) {
      if (
        saved?.format !== 'catsystem2-web' ||
        saved.sourceIdentity !== this.identity ||
        !saved.world
      )
        throw new Error('Checkpoint does not match the current game or format');
      requireCheckpointRestoreOwner(saved.world, this.transitionalExe);
      this.checkpointSize(saved);
      const selected = await selectNativeCheckpointProfile(
        this.game,
        saved.world,
        this.requestedNativeProfile,
      );
      if (selected.profile !== this.nativeProfile)
        throw new Error('Checkpoint does not match the current native profile');
      const previous = this.world,
        previousAudio = this.audio,
        audio = new AudioMixer(this.game, this.audio.context, { deferPlayback: true }),
        next = this.createNativeWorld({
          audio,
          nativeModule: selected.module,
          executable: selected.executable,
        });
      try {
        await next.restore(saved.world);
        await audio.restore(saved.audio);
        await previous.flush();
      } catch (error) {
        try {
          await next.close({ flushFiles: false });
        } catch (cleanup) {
          const message = cleanup instanceof Error ? cleanup.message : String(cleanup);
          this.host.nativeDiagnostic?.({ type: 'checkpoint-cleanup', message });
        } finally {
          audio.stopAll();
        }
        throw error;
      }
      try {
        await previous.close({ flushFiles: false });
      } catch (cleanup) {
        const message = cleanup instanceof Error ? cleanup.message : String(cleanup);
        this.host.nativeDiagnostic?.({ type: 'checkpoint-cleanup', message });
      }
      previousAudio.stopAll();
      this.world = next;
      this.nativeExecutable = selected.executable;
      if (preserveInput && next.inputBindings && previous.inputBindings)
        next.inputBindings.adopt(previous.inputBindings);
      this.nativeRuntime = next.runtime;
      this.nativeFES?.clear();
      for (const record of next.objects.objects.values())
        if (record.kind === 34 && record.implementation.player)
          this.host.nativeFESLoaded(record, record.implementation.player, next);
      this.bindNativeBanks();
      audio.activate();
      if (this.emote && saved.emote) this.emote.restore(saved.emote);
      this.frame = next.frame;
      this.mode = 'running';
      next.m2?.scenePreparation?.resume();
      return;
    }
    if (
      !saved ||
      saved.format !== 'catsystem2-web' ||
      saved.sourceIdentity !== this.identity ||
      saved.world ||
      !saved.scene?.stack?.length
    )
      throw new Error('Checkpoint does not match the current game or format');
    checkpointBytes(saved);
    this.globals = { ...saved.globals };
    this.strings = { ...saved.strings };
    this.settings = { ...saved.settings };
    await this.startStory(saved.scene.stack[0].name);
    const story = /** @type {ScenePlayer} */ (this.story);
    await story.restore(saved.scene);
    await this.particles?.restore(saved.particles);
    this.random.restore(saved.random);
    this.emote?.restore(saved.emote);
    await this.emote?.prepare(story.stage);
    this.updateLanguage();
    this.history = new Map(/** @type {never} */ (saved.history));
    this.historyMessage = story.currentMessage?.sequence;
    await this.setView(true, saved.themeName || 'default');
    if (saved.ui?.window && this.windowFES) await this.windowFES.restore(saved.ui.window);
    else if (story.currentMessage) this.message(story.currentMessage);
    if (saved.ui?.extra && this.extraFES) await this.extraFES.restore(saved.ui.extra);
    this.touchEnabled = !!saved.ui?.touchEnabled;
    if (saved.ui?.modal) {
      await this.openModal(saved.ui.modal.name);
      if (this.modal) {
        await this.modal.player.restore(saved.ui.modal.state);
        this.modal.thumbnail = saved.ui.modal.thumbnail;
      }
    }
    await this.audio.restore(saved.audio);
    if (story.voice) await this.emote?.levels(story.voice);
    this.renderer.clearBase();
    this.transitionState = null;
    this.sceneHidden = false;
    this.mode = 'story';
  }
  recordHistory() {
    const message = this.story?.currentMessage;
    if (!this.story || !message) return;
    const scene = this.story.snapshot();
    scene.log = [];
    const audio = this.audio.snapshot();
    this.history.set(message.sequence, {
      scene,
      globals: { ...this.globals },
      strings: { ...this.strings },
      themeName: this.themeName,
      audio: {
        ...audio,
        channels: audio.channels.filter(
          (c) => c.channel === 'voice' || c.channel === 'bgm' || /^se\d+$/.test(c.channel),
        ),
      },
    });
    this.historyMessage = message.sequence;
    while (this.history.size > 200) {
      const oldest = this.history.keys().next().value;
      if (oldest === undefined) break;
      this.history.delete(oldest);
    }
  }
  /** @param {number} index */
  rollback(index) {
    const entry = this.story?.log[index],
      saved = entry ? this.history.get(entry.sequence) : undefined;
    if (!this.story || !entry || !saved)
      throw new Error('This backlog entry is outside the retained rollback window (200 messages)');
    this.pendingLoad = {
      ...saved,
      scene: { ...saved.scene, log: this.story.log.slice(0, index + 1) },
      format: 'catsystem2-web',
      sourceIdentity: /** @type {string} */ (this.identity),
      settings: { ...this.settings },
      history: [...this.history].filter(([sequence]) => sequence <= entry.sequence),
      emote: { states: {}, randomState: this.emote?.randomState },
      particles: null,
      random: null,
      ui: null,
    };
  }
  /** @returns {CatSystem2Status} */
  status() {
    if (this.world)
      return {
        mode: this.mode,
        sourceIdentity: this.identity,
        profile: this.nativeProfile,
        frame: this.world.frame,
        stack: [...(this.nativeFES?.values() ?? [])].flatMap((player) => player.stack),
        tasks: [...this.world.objects.objects.values()].map(
          ({ id, kind, parent, name, exitCode }) => ({ id, kind, parent, name, exitCode }),
        ),
        scripts: [...this.world.runtime.scheduler.tasks.values()].map((task) => ({
          id: task.id,
          name: task.name,
          status: task.status,
          pc: task.machine.pc,
          steps: task.machine.steps,
          error: task.error,
        })),
        nativeCalls: Object.fromEntries(this.world.runtime.calls),
        unsupported: [
          ...new Set([
            ...this.unsupported,
            ...[...(this.nativeFES?.values() ?? [])].flatMap((player) => [
              ...player.unsupportedCommands,
            ]),
            ...(this.world.particles?.host?.unsupported ?? []),
          ]),
        ],
        audio: this.audio.context.state,
        resources: this.game.index.size,
      };
    return {
      mode: this.mode,
      sourceIdentity: this.identity,
      stack: this.activeFES()?.stack || [],
      story: this.story?.stack.at(-1),
      message: this.story?.currentMessage,
      waiting: this.story?.waiting?.kind,
      actors: this.story ? Object.keys(this.story.stage.actors).length : 0,
      unsupported: [
        ...new Set([
          ...this.unsupported,
          ...(this.titleFES?.unsupportedCommands || []),
          ...(this.windowFES?.unsupportedCommands || []),
          ...(this.extraFES?.unsupportedCommands || []),
          ...(this.modal?.player.unsupportedCommands || []),
          ...(this.story?.unsupported || []),
          ...(this.story?.stage.unsupported || []),
          ...(this.particles?.unsupported || []),
        ]),
      ],
      audio: this.audio.context.state,
    };
  }
  diagnostics() {
    const activePlayers = /** @type {FESPlayer[]} */ (
      [this.titleFES, this.windowFES, this.extraFES, this.modal?.player].filter(Boolean)
    );
    return {
      ...this.status(),
      warnings: [
        ...new Set(
          activePlayers.flatMap((p) => [...p.unresolvedTargets]).concat([...this.audio.warnings]),
        ),
      ],
      nativeCalls: this.vmEvidence,
      hostHints: [...new Set(activePlayers.flatMap((p) => [...p.hints]))],
      trace: this.story?.trace || [],
      bootHost:
        'Boot-only native services; story and system screen services execute in the browser host',
      renderer: 'WebGL2 E-mote / Canvas2D stage',
      resources: this.game.index.size,
    };
  }
  /**
   * @param {DiagnosticMessageSource} source
   * @param {unknown} detail
   * @param {unknown} [extra]
   */
  recordDiagnostic(source, detail, extra = undefined) {
    this.#diagnosticRing.push(source, detail, extra);
    if (source === 'native-diagnostic' && Array.isArray(this.nativeDiagnostics)) {
      this.#recordedDiagnosticCount = this.nativeDiagnostics.length;
    }
  }
  /** @returns {DiagnosticBundle} */
  exportDiagnosticBundle() {
    return buildDiagnosticBundle(this, {
      diagnosticRing: this.#diagnosticRing,
      recordedDiagnosticCount: this.#recordedDiagnosticCount,
    });
  }
  cancelHostModal() {
    this.host.cancelHostModal();
  }
  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.world) this.world.disposalRequested = true;
    /** @type {unknown[]} */
    const errors = [];
    /** @param {() => unknown} operation */
    const attempt = async (operation) => {
      try {
        await operation();
      } catch (error) {
        errors.push(error);
      }
    };
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
    }
    this.legacyMovieSource?.release?.();
    await attempt(() => this.host.nativeDispose?.());
    if (this.world?.frameSettled) await attempt(() => this.world?.frameSettled);
    await attempt(() => this.world?.close());
    await attempt(() => this.sceneWorkers?.close());
    await attempt(() => this.steam?.close());
    await attempt(() => this.particles?.close());
    await attempt(() => this.emote?.dispose());
    await attempt(() => this.stageRenderer?.dispose());
    await attempt(() => this.renderer.dispose());
    await attempt(() => this.nativeStorage?.close());
    await attempt(() => this.saves?.close());
    await attempt(() => this.audio.dispose());
    if (errors.length) throw new AggregateError(errors, 'CatSystem2 cleanup failed');
  }
}
