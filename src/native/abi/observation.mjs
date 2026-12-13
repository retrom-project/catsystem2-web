// SPDX-License-Identifier: MPL-2.0
import { mapABIMessage } from './messages.mjs';

// Observation is deliberately separate from admission. A family resemblance or
// an immediate in a wrapper is not proof of the complete slot's semantics.
export const NATIVE_ABI_OBSERVATION_LIMIT = 1024;

function anchorChecks(abi, anchors) {
  const mapped = (channel, message, kind) => {
    try {
      return mapABIMessage(abi.profile, channel, 'raw', message, kind);
    } catch {
      return null;
    }
  };
  const notification = (id) =>
    anchors?.observedScriptNotifications?.[id] ?? anchors?.scriptNotifications?.[id] ?? null;
  const drawProof = anchors?.wrapperEvidence?.drawRasterGate,
    recognizedDraw = drawProof && abi.graphics.drawEnablePendingPolicy === 'value';
  return [
    ['blockSizes', anchors?.blockSizes ?? null, abi.configuration.blockSizes, 360],
    ['systemVoiceRows', anchors?.systemVoiceRows ?? null, abi.configuration.systemVoiceRows, 583],
    [
      'systemVoiceQueryWordIndex',
      anchors?.systemVoiceQueryWordIndex ?? null,
      abi.configuration.systemVoiceQueryWordIndex,
      589,
    ],
    ['soundFirst', anchors?.soundFirst ?? null, abi.sound.firstMessage + 2, 156],
    [
      'drawEnable',
      anchors?.drawEnable ?? null,
      recognizedDraw ? drawProof.rawMessage : shifted(mapped('area', 257, 26), 29),
      262,
    ],
    [
      'particleTaskMessageStart',
      anchors?.particleTaskMessageStart ?? null,
      abi.particle.taskMessageStart,
      272,
    ],
    ['controlFirst', anchors?.controlFirst ?? null, shifted(mapped('control', 353, 40), 24), 520],
    ...[570, 571, 572].map((id) => [
      `scriptNotifications.${id}`,
      notification(id),
      abi.messages.scriptNotifications?.[id] ?? null,
      id,
    ]),
    ['textCp932First', anchors?.textCp932First ?? null, abi.text.resourceMessages.first.cp932, 611],
    [
      'screenMosaicFirst',
      anchors?.screenMosaicFirst ?? null,
      shifted(mapped('screen', 516), -9),
      690,
    ],
  ].map(([name, observed, expected, slot]) => ({
    name,
    slot,
    observed,
    expected: expected ?? null,
    status:
      observed === null || expected === null || expected === undefined
        ? 'missing'
        : JSON.stringify(observed) === JSON.stringify(expected)
          ? 'match'
          : 'conflict',
    scope:
      name === 'drawEnable' && recognizedDraw
        ? 'recognized-wrapper-and-receiver-subcontract'
        : 'wrapper-anchor-only',
  }));
}

const shifted = (value, delta) => (value === null ? null : value + delta);

const midContracts = new Map([
  [906, ['driver', 'emote.message524']],
  [907, ['driver', 'emote.message526']],
  [908, ['driver', 'emote.message527']],
  [909, ['driver', 'emote.message528']],
  [921, ['driver', 'emote.message538Dictionary']],
  [925, ['driver', 'emote.constantOne']],
  [910, ['mainSlots', 'emote.message529']],
  [911, ['mainSlots', 'emote.message530Default']],
  [912, ['mainSlots', 'emote.message530Named']],
  [913, ['mainSlots', 'emote.message530Dictionary']],
  [914, ['mainSlots', 'emote.message532Default']],
  [915, ['mainSlots', 'emote.message532Named']],
  [916, ['mainSlots', 'emote.message532Dictionary']],
  [917, ['mainSlots', 'emote.message533']],
  [918, ['mainSlots', 'emote.message535']],
  [919, ['mainSlots', 'emote.message536']],
  [920, ['mainSlots', 'emote.message538']],
  [922, ['mainSlots', 'emote.globalCommand39A']],
  [923, ['mainSlots', 'emote.globalCommand39B']],
  [924, ['mainSlots', 'emote.message540']],
  [926, ['mainSlots', 'emote.message534']],
  [927, ['mainSlots', 'emote.message541']],
  [928, ['mainSlots', 'emote.message542']],
  [929, ['mainSlots', 'emote.message543']],
  [930, ['mainSlots', 'emote.message544']],
  [931, ['mainSlots', 'emote.message545']],
  [932, ['mainSlots', 'emote.globalCommand3A4']],
  [933, ['mainSlots', 'emote.globalCommand3A5']],
  [962, ['mainSlots', 'emote.message531Dictionary']],
  [938, ['soundQueries', 'sound.configurationLoaded']],
  [939, ['soundQueries', 'sound.master.volume']],
  [942, ['soundQueries', 'sound.master.mute']],
  [943, ['soundQueries', 'sound.filename.volume']],
  [944, ['soundQueries', 'sound.filename.play']],
  [946, ['soundQueries', 'sound.filename.mastervol']],
  [949, ['soundQueries', 'sound.type.volume']],
  [953, ['soundQueries', 'sound.type.voicevol']],
  [954, ['soundQueries', 'sound.type.mute']],
  [955, ['soundKeyQueries', 'sound.key.volume']],
  [958, ['soundKeyQueries', 'sound.key.mastervol']],
  [960, ['soundKeyQueries', 'sound.key.mute']],
  [961, ['voiceSelector', 'emote.message547']],
  [964, ['soundEffectiveVolumeSlots', 'sound.effectiveVolume']],
  [966, ['history', 'displayLog.appendPath']],
  [967, ['history', 'scene.setPathExtra']],
  [969, ['history', 'scene.messageCount']],
  [971, ['pathIndex', 'scene.lastPathIndex']],
  [977, ['canonicalHistory', 'displayLog.appendPath']],
  [978, ['canonicalHistory', 'scene.setPathExtra']],
  [979, ['canonicalScenePaths', 'scene.pathExtra']],
  [980, ['canonicalHistory', 'scene.messageCount']],
  [981, ['canonicalScenePaths', 'scene.copyExtra']],
  [982, ['canonicalScenePaths', 'scene.lastPathIndex']],
  [988, ['planeEffect', 'movie.planeEffectLoad']],
  [989, ['planeEffect', 'movie.planeEffectBorrow']],
  [990, ['globalFileRemoveFile', 'globalFile.removeFile']],
  [991, ['sceneCheckpoints', 'scene.appendCheckpoint']],
  [992, ['sceneCheckpoints', 'scene.restoreCheckpoint']],
  [993, ['canonicalScenePaths', 'scene.copyPath']],
  [994, ['sceneCheckpoints', 'scene.pruneCheckpoints']],
  [995, ['soundEffectiveVolumeSlots', 'sound.effectiveVoiceVolume']],
  [1002, ['scriptReplacements', 'script.replaceConfigured']],
  [1000, ['soundFilenameIdentities', 'sound.sameIdForFilename']],
  [1001, ['soundFilenameIdentities', 'sound.idForFilename']],
]);

function slotAssessment(abi, origin, table, entry) {
  const canonicalID = entry.canonicalID ?? entry.id,
    checks = anchorChecks(abi, origin.anchors),
    localChecks = table === 'main' ? checks.filter((check) => check.slot === entry.id) : [],
    modernTail =
      origin.route === 'dynamic' &&
      origin.anchors?.features.string8 &&
      table === 'main' &&
      entry.id >= 1055,
    recognized =
      table === 'main' && entry.id === 1063 && origin.anchors?.hasUtf8FromCP932At1063 === true;
  const camera = origin.anchors?.wrapperEvidence?.camera,
    cameraMessages = abi.graphics.cameraMessages,
    cameraMatches =
      camera &&
      cameraMessages &&
      ['reset', 'attach', 'detach'].every((field) => camera[field] === cameraMessages[field]),
    cameraSlot = table === 'main' && entry.id >= 1065 && entry.id <= 1069;
  const contract = table === 'main' ? midContracts.get(entry.id) : null,
    screenEffectExtraMatch =
      table === 'main' &&
      entry.id >= 967 &&
      entry.id <= 972 &&
      typeof origin.anchors?.midEmote?.screenEffectExtraBase === 'number' &&
      entry.name === `screenEffect.command${entry.id.toString(16).toUpperCase()}` &&
      ['declared', 'recovered'].includes(entry.status),
    recognizedMid =
      screenEffectExtraMatch ||
      (contract &&
        (contract[0] === 'mainSlots'
          ? origin.anchors?.midEmote?.mainSlots?.includes(entry.id) &&
            abi.plugins.emoteDriver === 'native'
          : contract[0] === 'soundKeyQueries'
            ? origin.anchors?.midEmote?.soundKeyQueries?.includes(entry.id)
            : contract[0] === 'soundEffectiveVolumeSlots'
              ? origin.anchors?.midEmote?.soundEffectiveVolumeSlots?.includes(entry.id)
              : contract[0] === 'canonicalScenePaths'
                ? origin.anchors?.midEmote?.canonicalScenePaths === true ||
                  origin.anchors?.midEmote?.canonicalScenePathSlots?.includes(entry.id)
                : origin.anchors?.midEmote?.[contract[0]] === true) &&
        entry.name === contract[1] &&
        ['declared', 'recovered'].includes(entry.status) &&
        (contract[0] !== 'driver' || abi.plugins.emoteDriver === 'native'));
  const reasons = [],
    lowConfidence = recognizedMid
      ? []
      : [origin.route === 'structural' ? 'unverified-structural-slot' : 'unverified-family-slot'];
  if (modernTail && !recognized && !(cameraSlot && cameraMatches))
    reasons.push('table-length-semantic');
  if (cameraSlot && camera && cameraMessages && !cameraMatches)
    reasons.push('conflicting-camera-wrapper-messages');
  if (entry.status === 'reserved' || entry.status === 'constant-zero')
    lowConfidence.push('unverified-stub-semantics');
  if (localChecks.some((check) => check.status === 'missing')) reasons.push('missing-anchor');
  if (localChecks.some((check) => check.status === 'conflict')) reasons.push('conflicting-anchor');
  if (origin.route === 'structural' && table === 'main' && entry.id >= origin.structure?.mainCount)
    reasons.push('outside-executable-table');
  if (entry.status === 'unknown') reasons.length = 0; // Already protected by the current dispatcher.
  return {
    canonicalID,
    semantic: entry.name,
    status: entry.status,
    reasons,
    lowConfidence,
    wouldBlock: reasons.length !== 0,
    existingProtection: entry.status === 'unknown' ? 'unknown-slot' : null,
    evidence: {
      // This evidence belongs to the selected declaration, not the new EXE.
      inheritedDeclaration: {
        profile: origin.templateProfile ?? abi.profile,
        evidence: entry.evidence ?? null,
        signatureReview: abi.tables[table].entries[entry.id].signature.review ?? null,
        provesCurrentBuild: false,
        reuse: 'registered-family-contract',
      },
      mainCount: origin.anchors?.mainCount ?? origin.structure?.mainCount ?? null,
      structuralChecks: origin.structure ?? null,
      features: origin.anchors?.features ?? null,
      wrapperSubcontracts: origin.anchors?.wrapperEvidence ?? null,
      midEmoteContract: recognizedMid
        ? {
            group: screenEffectExtraMatch ? 'screenEffectExtraBase' : contract[0],
            semantic: screenEffectExtraMatch ? entry.name : contract[1],
            basis: 'native-caller-receiver-layout-and-lifecycle',
          }
        : null,
      anchors: checks,
      recognizedMapping: recognized
        ? {
            kind: 'utf8-from-cp932-wrapper-shape',
            id: 1063,
            canonicalID,
            provesCompleteSemantics: false,
          }
        : null,
      canonicalAlias: canonicalID !== entry.id ? { id: entry.id, canonicalID } : null,
      cameraMessages:
        modernTail && cameraSlot
          ? {
              value: cameraMessages ?? null,
              basis: cameraMatches ? 'recognized-wrapper-group' : 'table-length',
            }
          : null,
    },
    missingEvidence: recognizedMid ? [] : ['current-build-slot-semantics'],
  };
}

const location = (task, machine, site) => ({
  task: task.id,
  script: task.name,
  pc: site.pc,
  source: {
    file: typeof machine.debug?.file === 'string' ? machine.debug.file : '',
    line: Number.isInteger(machine.debug?.line) ? machine.debug.line : 0,
    initialized: machine.debug?.sourceInitialized === true,
  },
});

// One bounded record per actual table slot/semantic in this runtime. Repeated
// GCALLs retain first and last locations, counts and outcomes without retaining
// every script call, argument buffer, guest object or executable byte.
export class NativeABIObservations {
  #records = new Map();
  #dropped = 0;
  #calls = 0;
  #wouldBlockCalls = 0;
  #wouldBlockDropped = 0;
  #failures = new Map();
  constructor(abi, origin, diagnostic, limit = NATIVE_ABI_OBSERVATION_LIMIT) {
    if (!Number.isInteger(limit) || limit < 1 || limit > NATIVE_ABI_OBSERVATION_LIMIT)
      throw new Error('Invalid native ABI observation limit');
    this.abi = abi;
    this.origin = origin ? structuredClone(origin) : null;
    this.diagnostic = diagnostic;
    this.limit = limit;
  }
  begin(table, entry, machine, task, scheduler, site, dispatch) {
    if (
      !this.origin ||
      !site ||
      site.pc !== machine.pc ||
      site.id !== entry?.id ||
      task.machine !== machine ||
      scheduler.tasks.get(task.id) !== task
    )
      return null;
    const key = `${table}:${entry.id}:${entry.canonicalID ?? entry.id}`,
      at = location(task, machine, site);
    this.#calls++;
    let record = this.#records.get(key);
    if (!record) {
      const assessment = slotAssessment(this.abi, this.origin, table, entry);
      if (this.#records.size + this.#failures.size >= this.limit) {
        this.#dropped++;
        if (assessment.wouldBlock) {
          this.#wouldBlockCalls++;
          this.#wouldBlockDropped++;
        }
        return null;
      }
      record = {
        type: assessment.wouldBlock ? 'native-abi-would-block' : 'native-abi-observed',
        mode: 'observe',
        blockingEnabled: false,
        route: this.origin.route,
        build: {
          engineVersion: this.abi.engineVersion,
          executableSha256: this.origin.executableSha256,
          executable: this.origin.name ?? null,
          profile: this.abi.profile,
        },
        table,
        id: entry.id,
        ...assessment,
        dispatch,
        confirmation: 'missing-evidence-only',
        misdispatchConfirmed: false,
        first: at,
        last: at,
        calls: 0,
        firstArgumentWords: site.argumentWords,
        lastArgumentWords: site.argumentWords,
        declaredArgumentWords: entry.argumentWords,
        outcomes: { returned: 0, threw: 0 },
        lastControl: null,
      };
      this.#records.set(key, record);
      // The existing host receives only the first record for a slot. The owned
      // snapshot below remains available even without a diagnostic subscriber.
    }
    record.calls++;
    if (record.wouldBlock) this.#wouldBlockCalls++;
    record.last = at;
    record.lastArgumentWords = site.argumentWords;
    if (record.calls === 1 && record.wouldBlock) {
      try {
        const pending = this.diagnostic?.(structuredClone(record));
        if (pending && typeof pending.then === 'function') Promise.resolve(pending).catch(() => {});
      } catch {
        // A diagnostic subscriber cannot change VM behavior.
      }
    }
    return record;
  }
  finish(record, reply, error = false) {
    if (!record) return;
    record.outcomes[error ? 'threw' : 'returned']++;
    if (!error) record.lastControl = reply.control;
  }
  existingFESFailure(detail) {
    const key = `${detail.script}:${detail.entry}:${detail.index}`;
    let failure = this.#failures.get(key);
    if (!failure) {
      if (this.#records.size + this.#failures.size >= this.limit) return;
      failure = {
        type: 'native-abi-existing-fes-failure',
        mode: 'observe',
        blockingEnabled: false,
        route: this.origin?.route ?? 'reviewed-profile',
        build: {
          profile: this.abi.profile,
          engineVersion: this.abi.engineVersion,
          executableSha256: this.origin?.executableSha256 ?? null,
          executable: this.origin?.name ?? null,
        },
        missing: 'native-m2-fes-driver',
        behavior: 'plugins.emoteDriver',
        configuredDriver: this.abi.plugins.emoteDriver,
        unreviewedReason: this.abi.unreviewed?.['plugins.emoteDriver'] ?? null,
        fes: structuredClone(detail),
        calls: 0,
        originalFailurePreserved: true,
      };
      this.#failures.set(key, failure);
    }
    failure.calls++;
    if (failure.calls === 1) {
      try {
        const pending = this.diagnostic?.(structuredClone(failure));
        if (pending && typeof pending.then === 'function') Promise.resolve(pending).catch(() => {});
      } catch {
        // Preserve the original FES failure even if its observer fails.
      }
    }
  }
  snapshot({ details = true } = {}) {
    const records = [...this.#records.values()],
      wouldBlock = records.filter((record) => record.wouldBlock);
    return structuredClone({
      mode: 'observe',
      blockingEnabled: false,
      origin: this.origin,
      limit: this.limit,
      dropped: this.#dropped,
      observed: { calls: this.#calls, retainedSlots: records.length },
      wouldBlock: {
        calls: this.#wouldBlockCalls,
        retainedSlots: wouldBlock.length,
        dropped: this.#wouldBlockDropped,
        records: wouldBlock,
      },
      records: details ? records : [],
      existingFESFailures: [...this.#failures.values()],
    });
  }
}
