// SPDX-License-Identifier: MPL-2.0
// @ts-check
// Sanitized, read-only diagnostic snapshot for troubleshooting without leaking
// game script text, dialogue, key material, or binary media payloads.
import { nativeABI, runtimeNativeABIObservation } from './native/abi/index.mjs';
import { canPrepareSceneWorker } from './native/scene-workers.mjs';

/** @typedef {import('../types/engine.d.ts').DiagnosticBundle} DiagnosticBundle */
/** @typedef {import('../types/engine.d.ts').DiagnosticMatchMode} DiagnosticMatchMode */
/** @typedef {import('../types/engine.d.ts').DiagnosticMessageEntry} DiagnosticMessageEntry */
/** @typedef {import('../types/engine.d.ts').DiagnosticMessageSource} DiagnosticMessageSource */
/** @typedef {import('../types/engine.d.ts').DiagnosticRecentGCALL} DiagnosticRecentGCALL */

export const DIAGNOSTIC_BUNDLE_SCHEMA = 'catsystem2-web.diagnostic-bundle.v1';
export const DIAGNOSTIC_GCALL_LIMIT = 16;
export const DIAGNOSTIC_MESSAGE_LIMIT = 64;

const MAX_TEXT_LENGTH = 160;
const MAX_IDENTIFIER_LENGTH = 64;
const SENSITIVE_KEY_ASSIGNMENT =
  /\b(?:V_CODE2|KEY_CODE|psbKey|blowfish[_-]?key|cipher[_-]?key|secret|token|password|passphrase)\b(?:\s*[:=]\s*[^\s,;)]+|\s+[A-Za-z0-9+/=_-]{6,})?/gi;
const LONG_HEX_PATTERN = /\b(?:0x)?[0-9a-f]{32,}\b/gi;
const LONG_DATA_TOKEN_PATTERN = /\b[A-Za-z0-9+/]{40,}={0,2}\b/g;

/**
 * Replace ASCII control characters (0x00..0x1f, 0x7f) with spaces.
 *
 * @param {string} value
 * @returns {string}
 */
function stripControlChars(value) {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    out += code < 0x20 || code === 0x7f ? ' ' : value[i];
  }
  return out;
}

/**
 * Strip paths, control characters, and key material from an identifier.
 *
 * @param {unknown} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function sanitizeDiagnosticIdentifier(value, fallback = 'unknown') {
  if (typeof value !== 'string') return fallback;
  const base = value.replaceAll('\\', '/').split('/').pop() ?? '';
  const cleaned = stripControlChars(base)
    .replace(SENSITIVE_KEY_ASSIGNMENT, '[redacted]')
    .replace(LONG_HEX_PATTERN, '[redacted-hex]')
    .replace(LONG_DATA_TOKEN_PATTERN, '[redacted-data]')
    .trim();
  if (!cleaned.length) return fallback;
  return cleaned.length > MAX_IDENTIFIER_LENGTH
    ? `${cleaned.slice(0, MAX_IDENTIFIER_LENGTH - 3)}...`
    : cleaned;
}

/**
 * Sanitize free-form diagnostic/warning text: remove control chars, redact key
 * material and long opaque binary encodings, and cap output length.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function sanitizeDiagnosticText(value) {
  if (typeof value !== 'string') return null;
  const cleaned = stripControlChars(value)
    .replace(SENSITIVE_KEY_ASSIGNMENT, '[redacted]')
    .replace(LONG_HEX_PATTERN, '[redacted-hex]')
    .replace(LONG_DATA_TOKEN_PATTERN, '[redacted-data]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned.length) return null;
  return cleaned.length > MAX_TEXT_LENGTH ? `${cleaned.slice(0, MAX_TEXT_LENGTH - 3)}...` : cleaned;
}

/**
 * Extract only safe scalar diagnostic fields from a structured detail record.
 * Never inspects or copies raw buffers, text/dialogue fields, or key fields.
 *
 * @param {DiagnosticMessageSource} source
 * @param {unknown} detail
 * @param {unknown} [extra]
 * @returns {DiagnosticMessageEntry}
 */
export function sanitizeDiagnosticEntry(source, detail, extra = undefined) {
  if (typeof detail === 'string') {
    if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
      const record = /** @type {Record<string, unknown>} */ (extra);
      return sanitizeDiagnosticEntry(source, { type: detail, ...record });
    }
    return {
      source,
      type: source === 'audio-warning' ? 'audio-warning' : 'message',
      message: sanitizeDiagnosticText(detail),
      code: null,
    };
  }
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    const record = /** @type {Record<string, unknown>} */ (detail);
    const rawType =
      typeof record.type === 'string'
        ? record.type
        : typeof record.kind === 'string'
          ? record.kind
          : typeof record.phase === 'string'
            ? record.phase
            : 'diagnostic';
    const type = sanitizeDiagnosticIdentifier(rawType, 'diagnostic');
    const rawMessage =
      typeof record.message === 'string'
        ? record.message
        : typeof record.error === 'string'
          ? record.error
          : typeof record.reason === 'string'
            ? record.reason
            : typeof record.status === 'string'
              ? `status=${record.status}`
              : null;
    /** @type {string | number | null} */
    let code = null;
    if (typeof record.code === 'number' && Number.isFinite(record.code)) {
      code = record.code;
    } else if (typeof record.id === 'number' && Number.isFinite(record.id)) {
      code = record.id;
    } else if (typeof record.code === 'string' && record.code.length <= 32) {
      const safeCode = sanitizeDiagnosticIdentifier(record.code, '');
      code = safeCode || null;
    }
    return {
      source,
      type,
      message: sanitizeDiagnosticText(rawMessage),
      code,
    };
  }
  return {
    source,
    type: 'diagnostic',
    message: null,
    code: typeof detail === 'number' && Number.isFinite(detail) ? detail : null,
  };
}

export class DiagnosticMessageRing {
  /** @type {DiagnosticMessageEntry[]} */
  #buffer;
  #head = 0;
  #count = 0;
  #dropped = 0;

  /** @param {number} [capacity] */
  constructor(capacity = DIAGNOSTIC_MESSAGE_LIMIT) {
    this.capacity = Math.max(1, capacity | 0);
    this.#buffer = new Array(this.capacity);
  }

  /**
   * @param {DiagnosticMessageSource} source
   * @param {unknown} detail
   * @param {unknown} [extra]
   */
  push(source, detail, extra = undefined) {
    const entry = sanitizeDiagnosticEntry(source, detail, extra);
    if (this.#count < this.capacity) {
      this.#buffer[(this.#head + this.#count) % this.capacity] = entry;
      this.#count++;
    } else {
      this.#buffer[this.#head] = entry;
      this.#head = (this.#head + 1) % this.capacity;
      this.#dropped++;
    }
  }

  /** @returns {{ capacity: number; dropped: number; entries: DiagnosticMessageEntry[] }} */
  snapshot() {
    /** @type {DiagnosticMessageEntry[]} */
    const entries = [];
    for (let i = 0; i < this.#count; i++) {
      const item = this.#buffer[(this.#head + i) % this.capacity];
      entries.push({ ...item });
    }
    return { capacity: this.capacity, dropped: this.#dropped, entries };
  }
}

/**
 * @param {string | null} profile
 * @returns {import('../types/abi.d.ts').NativeABI | null}
 */
function safeNativeABI(profile) {
  if (typeof profile !== 'string' || !profile) return null;
  try {
    return nativeABI(profile);
  } catch {
    return null;
  }
}

/**
 * @param {Record<string, unknown>} engine
 * @returns {DiagnosticMatchMode}
 */
function resolveMatchMode(engine) {
  if (!engine.world) return 'legacy';
  const executable = /** @type {{ abiObservation?: { route?: string } } | null | undefined} */ (
    engine.nativeExecutable
  );
  const profile = typeof engine.nativeProfile === 'string' ? engine.nativeProfile : null;
  const observation =
    executable?.abiObservation ?? (profile ? runtimeNativeABIObservation(profile) : null);
  const route = observation?.route;
  if (route === 'dynamic') return 'dynamic';
  if (route === 'structural') return 'structural';
  return 'reviewed';
}

/**
 * Build a plain, JSON-serializable, privacy-safe diagnostic snapshot from a
 * live or idle `CatSystem2` instance without mutating any state.
 *
 * @param {any} engine
 * @param {{ diagnosticRing?: DiagnosticMessageRing | null; recordedDiagnosticCount?: number }} [options]
 * @returns {DiagnosticBundle}
 */
export function buildDiagnosticBundle(
  engine,
  { diagnosticRing = null, recordedDiagnosticCount = 0 } = {},
) {
  const world = engine.world ?? null;
  const profile = typeof engine.nativeProfile === 'string' ? engine.nativeProfile : null;
  const abi = safeNativeABI(profile);
  const matchMode = resolveMatchMode(engine);

  // 1. Scene structural summary (numeric coordinates & handle metadata only — no script names/text).
  /** @type {DiagnosticBundle['scene']['sceneHandles']} */
  const sceneHandles = [];
  let displayLogCount = 0;
  if (world?.runtime?.handles?.records instanceof Map) {
    for (const [handle, record] of world.runtime.handles.records) {
      if (record.type === 'display-log') {
        displayLogCount++;
        continue;
      }
      if (record.type !== 'scene-data') continue;
      const reader = record.value?.reader;
      const history = record.value?.history;
      if (!reader) continue;
      sceneHandles.push({
        handle: handle >>> 0,
        blockCount: Number.isSafeInteger(reader.blockCount) ? reader.blockCount : 0,
        currentBlock: Number.isSafeInteger(reader.block) ? reader.block : 0,
        currentLine: Number.isSafeInteger(reader.line) ? reader.line : 0,
        historyPathLength: Array.isArray(history?.path) ? history.path.length : 0,
        historySeenCount: Array.isArray(history?.seen) ? history.seen.length : 0,
        hasTranslations: Boolean(reader.translations && Object.keys(reader.translations).length),
      });
    }
  }
  const legacyStackDepth = Array.isArray(engine.story?.stack) ? engine.story.stack.length : 0;

  // 2. Task tree structural summary.
  /** @type {Record<string, number>} */
  const countsByKind = {};
  let totalCount = 0;
  let fesTaskCount = 0;
  if (world?.objects?.objects instanceof Map) {
    for (const record of world.objects.objects.values()) {
      totalCount++;
      const kindKey = String(record.kind);
      countsByKind[kindKey] = (countsByKind[kindKey] ?? 0) + 1;
      if (record.kind === 34) fesTaskCount++;
    }
  }
  /** @type {DiagnosticBundle['tasks']['activeScripts']} */
  const activeScripts = [];
  if (world?.runtime?.scheduler?.tasks instanceof Map) {
    for (const task of world.runtime.scheduler.tasks.values()) {
      activeScripts.push({
        id: Number(task.id) | 0,
        name: sanitizeDiagnosticIdentifier(task.name, 'script'),
        status: sanitizeDiagnosticIdentifier(task.status, 'unknown'),
        pc: Number(task.machine?.pc ?? 0) >>> 0,
        steps: Number(task.machine?.steps ?? 0) >>> 0,
        hasError: Boolean(task.error),
      });
    }
  }

  // 3. Recent 16 GCALL invocations (strictly slot metadata, zero args/memory).
  /** @type {DiagnosticRecentGCALL[]} */
  const recentGcalls =
    typeof world?.runtime?.recentGcallRecords === 'function'
      ? world.runtime.recentGcallRecords().slice(-DIAGNOSTIC_GCALL_LIMIT)
      : [];

  // 4. Bounded sanitized diagnostic & warning messages.
  const ringSnap = diagnosticRing
    ? diagnosticRing.snapshot()
    : { capacity: DIAGNOSTIC_MESSAGE_LIMIT, dropped: 0, entries: [] };
  const merged = new DiagnosticMessageRing(DIAGNOSTIC_MESSAGE_LIMIT);
  let dropped = ringSnap.dropped;
  for (const entry of ringSnap.entries) {
    merged.push(entry.source, {
      type: entry.type,
      message: entry.message ?? undefined,
      code: entry.code ?? undefined,
    });
  }
  // Include any entries appended directly onto engine.nativeDiagnostics outside host.nativeDiagnostic.
  const rawDiagnostics = Array.isArray(engine.nativeDiagnostics) ? engine.nativeDiagnostics : [];
  if (rawDiagnostics.length > recordedDiagnosticCount) {
    for (let i = recordedDiagnosticCount; i < rawDiagnostics.length; i++) {
      merged.push('native-diagnostic', rawDiagnostics[i]);
    }
  }
  if (engine.audio?.warnings instanceof Set) {
    for (const warning of engine.audio.warnings) {
      merged.push('audio-warning', warning);
    }
  }
  if (engine.unsupported instanceof Set) {
    for (const item of engine.unsupported) {
      merged.push('unsupported', { type: 'unsupported', message: String(item) });
    }
  }
  const mergedSnap = merged.snapshot();
  dropped += mergedSnap.dropped;

  // 5. Graphics device & surface/texture validity summary.
  const stageRenderer = engine.stageRenderer ?? world?.stageRenderer ?? null;
  const device = stageRenderer?.graphicsDevice ?? world?.graphics?.device ?? null;
  const gpu = stageRenderer?.gpu ?? null;
  let validTargets = 0;
  let invalidTargets = 0;
  let totalTargets = 0;
  if (stageRenderer?.surfaceTargets instanceof Map) {
    for (const target of stageRenderer.surfaceTargets.values()) {
      totalTargets++;
      if (target?.contentValid === true) validTargets++;
      else invalidTargets++;
    }
  }

  // 6. Worker & M2 document cache counters.
  const modelWorkerEnabled = world
    ? canPrepareSceneWorker(world, 'model')
    : Boolean(engine.sceneWorkers?.enabled?.('model'));
  const imageWorkerEnabled = world
    ? canPrepareSceneWorker(world, 'image')
    : Boolean(engine.sceneWorkers?.enabled?.('image'));
  const modelOffloads = Number(world?.m2?.scenePreparation?.offloadCount ?? 0) >>> 0;
  const imageOffloads = Number(world?.graphics?.images?.scenePreparation?.offloadCount ?? 0) >>> 0;
  const m2Cache =
    typeof world?.m2?.documentCacheStats === 'function'
      ? world.m2.documentCacheStats()
      : { count: 0, bytes: 0 };

  // 7. Audio counters.
  const audio = engine.audio ?? null;
  let totalChannels = 0;
  let activeChannels = 0;
  let hardwareLoopChannels = 0;
  let streamChannels = 0;
  if (audio?.channels instanceof Map) {
    for (const channel of audio.channels.values()) {
      totalChannels++;
      if (channel?.playing) activeChannels++;
      if (channel?.sourceMode === 'stream') streamChannels++;
      if (typeof audio.isStaticHardwareLoop === 'function' && audio.isStaticHardwareLoop(channel)) {
        hardwareLoopChannels++;
      }
    }
  }

  return {
    schema: DIAGNOSTIC_BUNDLE_SCHEMA,
    exportedAt: new Date().toISOString(),
    engine: {
      version: abi?.engineVersion ?? null,
      profile,
      matchMode,
      mode: engine.mode ?? 'loading',
      frame: Number(world?.frame ?? engine.frame ?? 0) >>> 0,
      narrowEncoding: engine.narrowEncoding ?? null,
      sceneTextEncoding: engine.sceneTextEncoding ?? null,
      textHookActive: Boolean(engine.textHook?.active),
      textHookFontPriority: Boolean(engine.textHook?.fontPriority),
    },
    scene: {
      activeSceneCount: world ? sceneHandles.length : legacyStackDepth,
      sceneHandles,
      legacyStackDepth,
    },
    tasks: {
      totalCount,
      countsByKind,
      activeScripts,
      fesTaskCount,
      displayLogCount,
    },
    recentGcalls,
    diagnostics: {
      capacity: mergedSnap.capacity,
      dropped,
      entries: mergedSnap.entries,
    },
    graphics: {
      status: typeof device?.status === 'string' ? device.status : 'unavailable',
      deviceGeneration: Number(device?.generation ?? 0) >>> 0,
      attachment: typeof device?.attachment === 'string' ? device.attachment : null,
      hasRebuildError: Boolean(gpu?.lastRebuildError || device?.error),
      surfaceTargets: {
        total: totalTargets,
        valid: validTargets,
        invalid: invalidTargets,
      },
      textures: {
        cachedCount: gpu?.textureSizes instanceof Map ? gpu.textureSizes.size : 0,
        usedBytes: Number(gpu?.textureBytes ?? 0) >>> 0,
        budgetBytes: Number(gpu?.textureBudget ?? 0) >>> 0,
      },
    },
    workers: {
      modelWorkerEnabled: Boolean(modelWorkerEnabled),
      imageWorkerEnabled: Boolean(imageWorkerEnabled),
      modelOffloads,
      imageOffloads,
      m2DocumentCacheCount: Number(m2Cache.count ?? 0) >>> 0,
      m2DocumentCacheBytes: Number(m2Cache.bytes ?? 0) >>> 0,
    },
    audio: {
      contextState: typeof audio?.context?.state === 'string' ? audio.context.state : 'unavailable',
      totalChannels,
      activeChannels,
      hardwareLoopChannels,
      streamChannels,
      warningCount: audio?.warnings instanceof Set ? audio.warnings.size : 0,
    },
  };
}
