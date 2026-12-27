// SPDX-License-Identifier: MPL-2.0
import engine23 from './2.6.1.23.mjs';
import engine63 from './2.6.1.63.mjs';
import engine67 from './2.6.1.67.mjs';
import engine74 from './2.6.1.74.mjs';
import engine76 from './2.6.1.76.mjs';
import { validateNativeSignature, nativeSignatureDifferences } from './signature.mjs';
import { NATIVE_SEMANTICS } from './semantics.mjs';
import { resolveNativeTables } from './tables.mjs';
import {
  validateFESCommonHeads,
  lookupFESCommonHead,
  LEGACY_251_COMMON_HEADS,
  LEGACY_252_COMMON_HEADS,
} from './fes-common-heads.mjs';
import { FES_OBJECT_DEFINITION_ORDER_92 } from '../../fes/types.mjs';

/** @typedef {import('../../../types/abi.d.ts').DeriveRuntimeNativeABIInput} DeriveRuntimeNativeABIInput */
/** @typedef {import('../../../types/abi.d.ts').FESCommonHeadLookupResult} FESCommonHeadLookupResult */
/** @typedef {import('../../../types/abi.d.ts').NativeABI} NativeABI */
/** @typedef {import('../../../types/abi.d.ts').NativeABIRegistration} NativeABIRegistration */
/** @typedef {import('../../../types/abi.d.ts').NativeABIRegistry} NativeABIRegistry */
/** @typedef {import('../../../types/abi.d.ts').NativeABIObservationOrigin} NativeABIObservationOrigin */

/**
 * @param {NativeABIRegistration} registration
 * @returns {NativeABI}
 */
export function resolveABI(registration) {
  validatePlainData(registration);
  return validateABI({ ...registration, tables: resolveNativeTables(registration.tables) });
}

/**
 * @param {NativeABI} abi
 * @returns {NativeABI}
 */
export function validateABI(abi) {
  validatePlainData(abi);
  if (!abi || abi.id !== `cs2-${abi.engineVersion}` || typeof abi.profile !== 'string')
    throw new Error('Invalid CatSystem2 ABI identity');
  if (!['Shift_JIS', 'UTF-8'].includes(abi.xmlEncoding) || !Number.isInteger(abi.sound?.banks))
    throw new Error(`Invalid ABI services ${abi.id}`);
  validateBehavior(abi);
  if (abi.framePacing !== undefined && abi.framePacing !== 'observed-cooperative-wait')
    throw new Error(`Invalid native frame pacing policy ${abi.id}`);
  if (typeof abi.capabilities?.effekseerTask !== 'boolean')
    throw new Error(`Invalid Effekseer task capability ${abi.id}`);
  for (const table of ['main', 'generic', 'particle-v1', 'particle-v2']) {
    const definition = abi.tables?.[table];
    if (
      !Number.isInteger(definition?.count) ||
      definition.count <= 0 ||
      definition.entries?.length !== definition.count
    )
      throw new Error(`Incomplete ABI table ${abi.id}/${table}`);
    definition.entries.forEach((entry, id) => {
      if (
        entry.id !== id ||
        !['unknown', 'declared', 'recovered', 'reserved', 'constant-zero'].includes(entry.status) ||
        !Array.isArray(entry.controlCodes) ||
        entry.controlCodes.some((code) => !Number.isInteger(code) || code < 0 || code > 5) ||
        !entry.signature ||
        (entry.name !== null && typeof entry.name !== 'string')
      )
        throw new Error(`Invalid ABI entry ${abi.id}/${table}/${id}`);
      try {
        validateNativeSignature(entry.signature);
        if (
          nativeSignatureDifferences(entry.signature, {
            ...entry.signature,
            parameters: entry.parameters,
            result: entry.result,
            controlCodes: entry.controlCodes,
          }).length
        )
          throw new Error('Mirrored declaration fields disagree');
      } catch (error) {
        throw new Error(`Invalid ABI signature ${abi.id}/${table}/${id}: ${error.message}`);
      }
    });
  }
  return abi;
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function sliceTable(table, count) {
  const filterIds = (list) => list.filter((id) => id < count);
  const filterGroups = (groups) => {
    if (!groups) return undefined;
    const next = [];
    for (const group of groups) {
      const ids = filterIds(group.ids);
      if (ids.length) next.push({ ...group, ids });
    }
    return next.length ? next : undefined;
  };
  const slots = {};
  for (const [status, list] of Object.entries(table.slots)) {
    const ids = filterIds(list);
    if (ids.length) slots[status] = ids;
  }
  const result = { count, slots };
  for (const field of ['signatures', 'evidence', 'migrationReview', 'observedArgumentWords']) {
    const groups = filterGroups(table[field]);
    if (groups) result[field] = groups;
  }
  return result;
}

const sliceMainTable = sliceTable;

function resizeMainTable(main, count, extraDeclared = [], { status = 'declared' } = {}) {
  if (count < main.count) return sliceMainTable(main, count);
  if (count === main.count) return main;
  const declaredIds = extraDeclared
    .map((entry) => entry.id)
    .filter((id) => id >= main.count && id < count)
    .sort((a, b) => a - b);
  const declaredSet = new Set(declaredIds);
  const extraSlots = Array.from({ length: count - main.count }, (_, index) => main.count + index);
  const unknownExtra = extraSlots.filter((id) => !declaredSet.has(id));
  const result = {
    ...main,
    count,
    slots: {
      ...main.slots,
      ...(declaredIds.length
        ? { [status]: [...(main.slots[status] ?? []), ...declaredIds].sort((a, b) => a - b) }
        : {}),
      unknown: [...(main.slots.unknown ?? []), ...unknownExtra],
    },
  };
  if (main.observedArgumentWords)
    result.observedArgumentWords = [
      ...main.observedArgumentWords,
      ...(unknownExtra.length ? [{ ids: unknownExtra, value: [] }] : []),
      ...extraDeclared
        .filter((entry) => declaredSet.has(entry.id))
        .map((entry) => ({
          ids: [entry.id],
          value: entry.observedArgumentWords ?? [],
        })),
    ];
  if (main.evidence && declaredIds.length)
    result.evidence = [
      ...main.evidence,
      ...extraDeclared
        .filter((entry) => declaredSet.has(entry.id))
        .map((entry) => ({
          ids: [entry.id],
          value: entry.evidence,
        })),
    ];
  return result;
}

function deriveLegacy63ABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  vtableMinor,
  blockSizes,
  systemVoiceRows,
  systemVoiceQueryWordIndex,
  voiceRecords,
  particleTaskMessageStart,
  soundFirstMessage = 168,
  soundLastMessage,
  areaOffset,
  controlOffset,
  screenPrimaryOffset,
  screenMosaicOffset,
  scriptNotifications,
  textResourceMessages,
  includeM2Plane,
  includeRedirectHeads,
  activeFes = false,
  emoteDriver = null,
  requiredRenderer = null,
  emoteProgramHeaderTokens = null,
  emoteFes = null,
  emoteMainSlots = null,
  m2LevelArrayMessage = null,
  applicationServices = null,
}) {
  const shiftedBaseIds = [13, 15, 16, 17, 23, 24, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38];
  const shiftedSoundBaseIds = [13, 15, 16, 17, 22, 23, 24, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38];
  const soundDelta = soundFirstMessage - 168;
  const soundShift = 179 - soundFirstMessage;
  const fesSoundRaw = [168, 170, 171, 173, 174, 175, 178, 189, 194, 198, 199, 205, 206]
    .map((id) => id + soundDelta)
    .filter((id) => id <= soundLastMessage);
  const soundRaw = [
    ...fesSoundRaw,
    ...[169, 172, 176, 177, 182, 183, 184, 185, 187, 195, 196, 197, 200, 201, 203].map(
      (id) => id + soundDelta,
    ),
  ].filter((id) => id <= soundLastMessage);
  const toSoundRaw = (raw) => ({
    min: raw + soundShift,
    max: raw + soundShift,
    offset: -soundShift,
  });
  const soundConfig = { ...engine63.sound };
  delete soundConfig.mainLoadPacketBytes;
  soundConfig.loadMessageFormat = 'filename';
  soundConfig.firstMessage = soundFirstMessage;
  soundConfig.lastMessage = soundLastMessage;
  soundConfig.delegateFrom = soundLastMessage + 1;
  if (m2LevelArrayMessage !== null) soundConfig.m2LevelArrayMessage = m2LevelArrayMessage;

  const commonShared = includeRedirectHeads
    ? [...engine63.fes.commonHeads.shared]
    : engine63.fes.commonHeads.shared.filter((head) => !head.startsWith('_redirect'));

  const unreviewed = { ...engine63.unreviewed };
  if (emoteDriver !== null) delete unreviewed['plugins.emoteDriver'];
  if (requiredRenderer !== null) delete unreviewed['plugins.requiredRenderer'];
  if (emoteFes !== null) delete unreviewed['capabilities.emoteFes'];
  let mainTable = resizeMainTable(engine63.tables.main, mainCount);
  if (Array.isArray(emoteMainSlots) && emoteMainSlots.length) {
    const promoted = emoteMainSlots.filter((id) => id < mainCount);
    if (promoted.length)
      mainTable = promoteMainSlots(
        mainTable,
        promoted,
        `Engine ${engineVersion} native E-mote main table slots dispatch canonical M2 task messages.`,
      );
  }

  return {
    ...engine63,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    unreviewed,
    plugins: {
      ...engine63.plugins,
      ...(emoteDriver !== null ? { emoteDriver } : {}),
      ...(requiredRenderer !== null ? { requiredRenderer } : {}),
      ...(emoteProgramHeaderTokens === 2 || emoteProgramHeaderTokens === 3
        ? { emoteProgramHeaderTokens }
        : {}),
    },
    capabilities: {
      ...engine63.capabilities,
      ...(emoteFes !== null ? { emoteFes } : {}),
    },
    text: {
      ...engine63.text,
      configurationLayout: {
        fontBytes: 64,
        keyNameBytes: 32,
        keyRows: 80,
        keyStride: 28,
        bytes: 4952,
        encoding: 'CP932',
      },
      layoutModes: engine63.text.layoutModes.filter(
        (mode) => !['fontind', 'scrolltype', 'wipewidth'].includes(mode),
      ),
      resourceMessages: {
        ...engine63.text.resourceMessages,
        ...textResourceMessages,
      },
    },
    configuration: {
      ...engine63.configuration,
      blockSizes,
      systemVoiceRows,
      systemVoiceQueryWordIndex,
      defaults: {
        ...engine63.configuration.defaults,
        message: engine63.configuration.defaults.message.slice(0, 14),
        voiceRecords,
      },
    },
    particle: {
      ...engine63.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: soundConfig,
    messages: {
      ...engine63.messages,
      scriptNotifications,
      root: { start: 29, captionWide: false, soundReset: soundFirstMessage + 15 },
      movieInput: { query: 31, gate: 143 },
      cursorVisibility: 21,
      windowCloseConfirmation: { caption: '終了', template: '%s を終了してよろしいですか？' },
      tilePlaneCommand: 42,
      channels: {
        ...engine63.messages.channels,
        planeMesh: {
          unmapped: 'reject',
          raw: [{ min: 83, max: 83, offset: -5, kinds: [2] }],
          canonical: [{ min: 78, max: 78, offset: 5, kinds: [2] }],
        },
        planeMovie: {
          unmapped: 'reject',
          raw: [
            { min: 43, max: 43, offset: -3 },
            { min: 87, max: 87, offset: -5 },
          ],
          canonical: [
            { min: 40, max: 40, offset: 3 },
            { min: 82, max: 82, offset: 5 },
          ],
        },
        taskQueries: {
          unmapped: 'reject',
          raw: [{ min: 175 - soundShift, max: 175 - soundShift, offset: soundShift, kinds: [12] }],
          canonical: [{ min: 175, max: 175, offset: -soundShift, kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: [
            { min: 262, max: 262, offset: areaOffset, kinds: [1, 12] },
            ...[1, 2, 3].map((id) => ({ min: id, max: id, offset: 0 })),
            ...shiftedBaseIds.map((id) => ({ min: id, max: id, offset: -1 })),
          ],
          canonical: [
            { min: 262 + areaOffset, max: 262 + areaOffset, offset: -areaOffset, kinds: [1, 12] },
            ...[1, 2, 3].map((id) => ({ min: id, max: id, offset: 0 })),
            ...shiftedBaseIds.map((id) => ({ min: id - 1, max: id - 1, offset: 1 })),
          ],
        },
        control: {
          unmapped: 'reject',
          raw: [
            { min: 353, max: 358, offset: controlOffset, kinds: [40] },
            { min: 368, max: 376, offset: controlOffset, kinds: [41] },
            { min: 359, max: 367, offset: controlOffset, kinds: [42] },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 64, max: 65, offset: -5, kinds: [40, 41, 42] },
          ],
          canonical: [
            {
              min: 353 + controlOffset,
              max: 358 + controlOffset,
              offset: -controlOffset,
              kinds: [40],
            },
            {
              min: 368 + controlOffset,
              max: 376 + controlOffset,
              offset: -controlOffset,
              kinds: [41],
            },
            {
              min: 359 + controlOffset,
              max: 367 + controlOffset,
              offset: -controlOffset,
              kinds: [42],
            },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 59, max: 60, offset: 5, kinds: [40, 41, 42] },
          ],
        },
        area: {
          unmapped: 'reject',
          raw: [257, 258, 259, 260, 261, 262, 263, 264, 273, 274, 275, 276, 277, 278].map((id) => ({
            min: id,
            max: id,
            offset: areaOffset,
          })),
          canonical: [257, 258, 259, 260, 261, 262, 263, 264, 273, 274, 275, 276, 277, 278].map(
            (id) => ({
              min: id + areaOffset,
              max: id + areaOffset,
              offset: -areaOffset,
            }),
          ),
        },
        screen: {
          unmapped: 'reject',
          raw: [
            { min: 377, max: 389, offset: screenPrimaryOffset },
            { min: 516, max: 523, offset: screenMosaicOffset },
          ],
          canonical: [
            {
              min: 377 + screenPrimaryOffset,
              max: 389 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
            {
              min: 516 + screenMosaicOffset,
              max: 523 + screenMosaicOffset,
              offset: -screenMosaicOffset,
            },
          ],
        },
        draw: {
          unmapped: 'reject',
          raw: [{ min: 211, max: 212, offset: -soundShift }],
        },
        sound: {
          unmapped: 'reject',
          canonical: [
            { min: 180 + soundDelta, max: 181 + soundDelta, offset: soundShift },
            { min: 192 + soundDelta, max: 193 + soundDelta, offset: soundShift },
            { min: 179 + soundDelta, max: 179 + soundDelta, offset: soundShift },
            { min: 186 + soundDelta, max: 186 + soundDelta, offset: soundShift },
            { min: 190 + soundDelta, max: 190 + soundDelta, offset: soundShift },
            { min: 19, max: 19, offset: 0 },
            { min: 20, max: 20, offset: 1 },
            { min: 158, max: 158, offset: 0 },
            ...[1, 2, 3].map((id) => ({ min: id, max: id, offset: 0 })),
            ...shiftedSoundBaseIds.map((id) => ({ min: id - 1, max: id - 1, offset: 1 })),
            ...soundRaw.map((raw) => ({ min: raw, max: raw, offset: soundShift })),
          ],
          raw: [
            { min: 191, max: 192, offset: -soundShift },
            { min: 203, max: 204, offset: -soundShift },
            { min: 190, max: 190, offset: -soundShift },
            { min: 197, max: 197, offset: -soundShift },
            { min: 201, max: 201, offset: -soundShift },
            ...[1, 2, 3].map((id) => ({ min: id, max: id, offset: 0 })),
            ...shiftedSoundBaseIds.map((id) => ({ min: id, max: id, offset: -1 })),
            ...soundRaw.map(toSoundRaw),
          ],
        },
        fesSound: {
          unmapped: 'reject',
          raw: fesSoundRaw.map(toSoundRaw),
        },
      },
    },
    task: {
      ...engine63.task,
      kindQueryCallerView: {
        ...engine63.task.kindQueryCallerView,
        vtableWord: (1 << 28) | ((vtableMinor & 0xff) << 8) | 12,
      },
    },
    fes: {
      ...engine63.fes,
      definitionTypes: includeM2Plane
        ? [...engine63.fes.definitionTypes]
        : engine63.fes.definitionTypes.filter((type) => type !== 'M2PLANE'),
      commonHeads: {
        ...engine63.fes.commonHeads,
        shared: commonShared,
        count: commonShared.length,
        reviewedBindings: activeFes
          ? [
              'engine63-common-wait-owned-parameters',
              'engine63-common-resetactive-null',
              'engine63-common-lockactive-int32',
            ]
          : ['engine63-common-wait-owned-parameters'],
      },
    },
    startup: {
      ...engine63.startup,
      loosePath: 'config/startup.xml',
      ...(Array.isArray(applicationServices) ? { applicationServices } : {}),
    },
    tables: {
      ...engine63.tables,
      main: mainTable,
    },
  };
}

const engine37 = deriveLegacy63ABI({
  engineVersion: '2.6.1.37',
  profile: 'grisaia2-jp-engine-2.6.1.37',
  executableSha256: 'ac226c8455eff72114d6b1b9929fae01ac49ba90b8ba579f049f179c4c6dd8d5',
  mainCount: 882,
  vtableMinor: 37,
  blockSizes: [2856, 56, 28, 12],
  systemVoiceRows: 32,
  systemVoiceQueryWordIndex: -2797,
  voiceRecords: {
    count: 32,
    firstByte: 20,
    stride: 88,
    enabled: 1,
    masterPercent: 100,
    group: 100,
  },
  particleTaskMessageStart: 292,
  soundLastMessage: 201,
  areaOffset: -22,
  controlOffset: -24,
  screenPrimaryOffset: -24,
  screenMosaicOffset: -54,
  scriptNotifications: { 570: 411, 571: 414, 572: 413 },
  textResourceMessages: {
    first: { nv: 435, cp932: 418, utf8: null },
    maxOperation: 16,
  },
  includeM2Plane: false,
  includeRedirectHeads: false,
  activeFes: true,
});

const engine39 = deriveLegacy63ABI({
  engineVersion: '2.6.1.39',
  profile: 'futsuuno-engine-2.6.1.39',
  executableSha256: '21129f60de6bb6bd96f8ebcfef5c4b47ca6e4b6a18672fc976662c53ef23737e',
  mainCount: 884,
  vtableMinor: 39,
  blockSizes: [4264, 56, 28, 12],
  systemVoiceRows: 48,
  systemVoiceQueryWordIndex: -3277,
  voiceRecords: {
    count: 48,
    firstByte: 20,
    stride: 88,
    enabled: 1,
    masterPercent: 100,
    group: 100,
  },
  particleTaskMessageStart: 292,
  soundLastMessage: 201,
  areaOffset: -22,
  controlOffset: -22,
  screenPrimaryOffset: -22,
  screenMosaicOffset: -52,
  scriptNotifications: { 570: 413, 571: 416, 572: 415 },
  textResourceMessages: {
    first: { nv: 437, cp932: 420, utf8: null },
    maxOperation: 16,
  },
  includeM2Plane: false,
  includeRedirectHeads: false,
  activeFes: true,
});

const engine58 = deriveLegacy63ABI({
  engineVersion: '2.6.1.58',
  profile: 'grisaia3-jp-engine-2.6.1.58',
  executableSha256: 'c2af2ee9baf4b26a3c2cf8a1c867f15f92b54ad1ac5fac381858046a47818f6c',
  mainCount: 935,
  vtableMinor: 58,
  blockSizes: [5628, 56, 28, 12],
  systemVoiceRows: 48,
  systemVoiceQueryWordIndex: -4198,
  voiceRecords: { ...engine63.configuration.defaults.voiceRecords },
  particleTaskMessageStart: 297,
  soundLastMessage: 206,
  areaOffset: -17,
  controlOffset: -17,
  screenPrimaryOffset: -17,
  screenMosaicOffset: -46,
  scriptNotifications: { 570: 418, 571: 421, 572: 420 },
  textResourceMessages: {
    first: { nv: 443, cp932: 425, utf8: null },
    maxOperation: 17,
  },
  includeM2Plane: true,
  includeRedirectHeads: true,
  activeFes: true,
});

function shiftModernCP932Channel(name, channel, delta) {
  if (!delta) return channel;
  if (name === 'taskQueries') {
    return {
      ...channel,
      raw: channel.raw.map((rule) => ({
        ...rule,
        min: rule.min + delta,
        max: rule.max + delta,
        offset: rule.offset - delta,
      })),
      canonical: channel.canonical.map((rule) => ({
        ...rule,
        offset: rule.offset + delta,
      })),
    };
  }
  const shifted = { ...channel };
  if (Array.isArray(channel.canonical)) {
    shifted.canonical = channel.canonical.map((rule) =>
      rule.offset === 0
        ? rule
        : {
            ...rule,
            min: rule.min === null ? null : rule.min + delta,
            max: rule.max === null ? null : rule.max + delta,
            offset: rule.offset - delta,
          },
    );
  }
  if (Array.isArray(channel.raw)) {
    shifted.raw = channel.raw.map((rule) =>
      rule.offset === 0 ? rule : { ...rule, offset: rule.offset + delta },
    );
  }
  return shifted;
}

function deriveModernABI(
  base,
  {
    engineVersion,
    profile,
    executableSha256,
    mainCount,
    blockSizes = null,
    extraDeclared = [],
    cameraMessages = null,
    textToSpeech = false,
    windowDirectClose = null,
    messageShift = 0,
    soundDelta = 0,
    midDelta = 0,
    mosaicDelta = 0,
    systemVoiceQueryWordIndex = null,
    compositeWideBase = false,
    utf8MessageBox = false,
    utf8CrBreaksLine = null,
    emoteDriver = null,
    requiredRenderer = null,
    emoteProgramHeaderTokens = null,
    emoteFes = null,
    embeddedJavaScript = null,
    recordQueues = null,
    effekseerTask = null,
    emoteMainSlots = null,
    reservedMainSlots = null,
    promotedStatus = 'declared',
    recoveredMainSlots = null,
    drawEnablePendingPolicy = null,
    drawPendingCopiesWholeBitmap = null,
    imageCoordModeUsesLocalPosition = null,
    definitionTypes = null,
  },
) {
  const configuration = {
    ...base.configuration,
    ...(blockSizes ? { blockSizes: [...blockSizes] } : {}),
    ...(systemVoiceQueryWordIndex !== null ? { systemVoiceQueryWordIndex } : {}),
    ...(base.configuration.extendedPreferences && mainCount >= 1079 ? { sceneSkip: true } : {}),
  };
  delete configuration.memory;
  const layouts = { ...base.layouts };
  delete layouts.configurationQuery;
  const effectiveSoundDelta = soundDelta || messageShift;
  const effectiveMidDelta = midDelta || messageShift;
  const messages = { ...base.messages };
  if (windowDirectClose === null) delete messages.windowDirectClose;
  else messages.windowDirectClose = windowDirectClose;
  if (messageShift) {
    messages.root = {
      ...base.messages.root,
      start: base.messages.root.start + messageShift,
      soundReset: base.messages.root.soundReset + messageShift,
    };
    if (Array.isArray(base.messages.scriptBaseOnly))
      messages.scriptBaseOnly = base.messages.scriptBaseOnly.map((id) => id + messageShift);
    if (base.messages.movieInput)
      messages.movieInput = {
        query: base.messages.movieInput.query + messageShift,
        gate: base.messages.movieInput.gate + messageShift,
      };
    if (typeof base.messages.imageOwnerOffset === 'number')
      messages.imageOwnerOffset = base.messages.imageOwnerOffset - messageShift;
    if (typeof base.messages.taskDumpWrapper === 'number')
      messages.taskDumpWrapper = base.messages.taskDumpWrapper + messageShift;
    if (typeof base.messages.areaNonReceiver === 'number')
      messages.areaNonReceiver = base.messages.areaNonReceiver + messageShift;
    if (typeof base.messages.tilePlaneCommand === 'number')
      messages.tilePlaneCommand = base.messages.tilePlaneCommand + messageShift;
    if (base.messages.scriptNotifications)
      messages.scriptNotifications = Object.fromEntries(
        Object.entries(base.messages.scriptNotifications).map(([k, v]) => [k, v + messageShift]),
      );
    messages.channels = Object.fromEntries(
      Object.entries(base.messages.channels).map(([name, ch]) => [
        name,
        shiftModernCP932Channel(name, ch, messageShift),
      ]),
    );
  } else if (soundDelta || midDelta || mosaicDelta) {
    if (soundDelta) {
      messages.root = {
        ...base.messages.root,
        soundReset: base.messages.root.soundReset + soundDelta,
      };
    }
    if (midDelta) {
      messages.scriptNotifications = {
        570: 442 + midDelta,
        571: 445 + midDelta,
        572: 444 + midDelta,
      };
    }
    const channels = { ...base.messages.channels };
    if (soundDelta) {
      channels.sound = {
        raw: [{ min: 179, max: 223, offset: soundDelta }],
        canonical: [{ min: 179 + soundDelta, max: 223 + soundDelta, offset: -soundDelta }],
      };
      channels.fesSound = {
        raw: [{ min: 179, max: 223, offset: soundDelta }],
      };
      channels.draw = {
        raw: [{ min: 211, max: 212, offset: soundDelta }],
      };
    }
    if (midDelta) {
      channels.area = {
        raw: [{ min: 257, max: 278, offset: midDelta }],
        canonical: [{ min: 257 + midDelta, max: 278 + midDelta, offset: -midDelta }],
      };
      channels.control = {
        raw: [{ min: 353, max: 376, offset: midDelta, kinds: [40, 41, 42] }],
        canonical: [
          { min: 353 + midDelta, max: 376 + midDelta, offset: -midDelta, kinds: [40, 41, 42] },
        ],
      };
    }
    if (midDelta || mosaicDelta) {
      channels.screen = {
        raw: [
          ...(midDelta ? [{ min: 377, max: 395, offset: midDelta }] : []),
          ...(mosaicDelta ? [{ min: 516, max: 523, offset: mosaicDelta }] : []),
        ],
        canonical: [
          ...(midDelta ? [{ min: 377 + midDelta, max: 395 + midDelta, offset: -midDelta }] : []),
          ...(mosaicDelta
            ? [{ min: 516 + mosaicDelta, max: 523 + mosaicDelta, offset: -mosaicDelta }]
            : []),
        ],
      };
    }
    messages.channels = channels;
  }
  const hasUtf8CrBreaksLine =
    utf8CrBreaksLine ?? (base.configuration.extendedPreferences && mainCount >= 1065);
  const hasResourceMessageUpdate =
    Boolean(effectiveMidDelta) || (base.configuration.extendedPreferences && mainCount >= 1080);
  const text =
    hasResourceMessageUpdate || hasUtf8CrBreaksLine
      ? {
          ...base.text,
          ...(hasUtf8CrBreaksLine ? { utf8CrBreaksLine: true } : {}),
          ...(hasResourceMessageUpdate
            ? {
                resourceMessages: {
                  ...base.text.resourceMessages,
                  ...(effectiveMidDelta
                    ? {
                        first: {
                          nv:
                            base.text.resourceMessages.first.nv === null
                              ? null
                              : base.text.resourceMessages.first.nv + effectiveMidDelta,
                          cp932: base.text.resourceMessages.first.cp932 + effectiveMidDelta,
                          utf8:
                            base.text.resourceMessages.first.utf8 === null
                              ? null
                              : base.text.resourceMessages.first.utf8 + effectiveMidDelta,
                        },
                      }
                    : {}),
                  ...(base.configuration.extendedPreferences && mainCount >= 1080
                    ? { maxOperation: 20 }
                    : {}),
                },
              }
            : {}),
        }
      : base.text;
  const particle =
    effectiveMidDelta && typeof base.particle?.taskMessageStart === 'number'
      ? { ...base.particle, taskMessageStart: base.particle.taskMessageStart + effectiveMidDelta }
      : base.particle;
  let main = resizeMainTable(base.tables.main, mainCount, extraDeclared, {
    status: promotedStatus,
  });
  if (Array.isArray(emoteMainSlots) && emoteMainSlots.length) {
    const promoted = emoteMainSlots.filter((id) => id < mainCount);
    if (promoted.length)
      main = promoteMainSlots(
        main,
        promoted,
        `Engine ${engineVersion} native E-mote main table slots dispatch canonical M2 task messages.`,
        { status: promotedStatus, preserveObservedArgumentWords: true },
      );
  }
  if (Array.isArray(recoveredMainSlots) && recoveredMainSlots.length) {
    const recovered = recoveredMainSlots.filter((id) => id < mainCount);
    if (recovered.length) {
      main = promoteMainSlots(
        main,
        recovered,
        `Exact-SHA PE-verified ${engineVersion} native main table slots backed by pure-JS runtime handlers.`,
        { status: 'recovered', preserveObservedArgumentWords: true },
      );
      if (recovered.includes(442) || recovered.includes(443)) {
        main = {
          ...main,
          signatures: [
            ...(main.signatures ?? []),
            ...(recovered.includes(442)
              ? [
                  {
                    ids: [442],
                    fields: { controlCodes: [2], resultWritten: false, review: 'reviewed' },
                  },
                ]
              : []),
            ...(recovered.includes(443)
              ? [
                  {
                    ids: [443],
                    fields: { controlCodes: [1], resultWritten: true, review: 'reviewed' },
                  },
                ]
              : []),
          ],
        };
      }
    }
  }
  if (Array.isArray(reservedMainSlots) && reservedMainSlots.length) {
    const demoted = reservedMainSlots.filter((id) => id < mainCount);
    if (demoted.length)
      main = promoteMainSlots(main, demoted, null, {
        status: 'reserved',
        preserveObservedArgumentWords: true,
      });
  }
  return {
    ...base,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    configuration,
    text,
    particle,
    ...(emoteDriver !== null ||
    requiredRenderer !== null ||
    emoteProgramHeaderTokens === 2 ||
    emoteProgramHeaderTokens === 3
      ? {
          plugins: {
            ...base.plugins,
            ...(emoteDriver !== null ? { emoteDriver } : {}),
            ...(requiredRenderer !== null ? { requiredRenderer } : {}),
            ...(emoteProgramHeaderTokens === 2 || emoteProgramHeaderTokens === 3
              ? { emoteProgramHeaderTokens }
              : {}),
          },
        }
      : {}),
    ...(emoteFes !== null ||
    embeddedJavaScript !== null ||
    recordQueues !== null ||
    effekseerTask !== null
      ? {
          capabilities: {
            ...base.capabilities,
            ...(emoteFes !== null ? { emoteFes } : {}),
            ...(embeddedJavaScript !== null ? { embeddedJavaScript } : {}),
            ...(recordQueues !== null ? { recordQueues } : {}),
            ...(effekseerTask !== null ? { effekseerTask } : {}),
          },
        }
      : {}),
    sound: {
      ...base.sound,
      sameIdAllowsUnconfiguredSoundTree: true,
      ...(effectiveSoundDelta
        ? {
            firstMessage: base.sound.firstMessage + effectiveSoundDelta,
            lastMessage: base.sound.lastMessage + effectiveSoundDelta,
            delegateFrom:
              base.sound.delegateFrom === null
                ? null
                : base.sound.delegateFrom + effectiveSoundDelta,
          }
        : {}),
      ...(textToSpeech
        ? {
            textToSpeech: true,
            lastMessage: Math.max(227, base.sound.lastMessage + effectiveSoundDelta),
          }
        : {}),
    },
    graphics: {
      ...base.graphics,
      compositeWideBase,
      ...(drawEnablePendingPolicy !== null ? { drawEnablePendingPolicy } : {}),
      ...(drawPendingCopiesWholeBitmap !== null ? { drawPendingCopiesWholeBitmap } : {}),
      ...(cameraMessages ? { cameraMessages } : {}),
    },
    ...(mainCount >= 1083 ? { displayLog: { blockRecordWords: 8 } } : {}),
    ...(utf8MessageBox || imageCoordModeUsesLocalPosition !== null || definitionTypes !== null
      ? {
          fes: {
            ...base.fes,
            ...(utf8MessageBox ? { utf8MessageBox: true } : {}),
            ...(imageCoordModeUsesLocalPosition !== null
              ? { imageCoordModeUsesLocalPosition }
              : {}),
            ...(definitionTypes !== null ? { definitionTypes: [...definitionTypes] } : {}),
          },
        }
      : {}),
    layouts,
    messages,
    tables: {
      ...base.tables,
      main,
    },
  };
}

const modernUtf8ExtraDeclared = [
  {
    id: 1063,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.80-utf8-from-cp932',
  },
];

const modernSceneExtraTextDeclared = [
  {
    id: 1064,
    observedArgumentWords: [4],
    evidence: 'reviewed-pe-2.6.1.80-92-scene-localized-extra-text',
  },
];

const modernEmodefExtraDeclared = [
  { id: 1055, observedArgumentWords: [0], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1056, observedArgumentWords: [8], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1057, observedArgumentWords: [0], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1058, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1059, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1060, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
  { id: 1061, observedArgumentWords: [5], evidence: 'reviewed-pe-2.6.1.90-92-emodef' },
];

const modernCameraExtraDeclared = [
  {
    id: 1065,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.90-92-camera-reset',
  },
  {
    id: 1066,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.90-92-camera-attach',
  },
  {
    id: 1067,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.90-92-camera-detach',
  },
  {
    id: 1068,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.90-92-camera-attach',
  },
  {
    id: 1069,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.90-92-camera-detach',
  },
];

const modernLanguagePlaceholderExtraDeclared = [
  {
    id: 1062,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.80-92-language-expand-placeholder',
  },
];

const modernLanguageSelectionExtraDeclared = [
  {
    id: 1070,
    observedArgumentWords: [4],
    evidence: 'reviewed-pe-2.6.1.90-92-sound-load-stream',
  },
  {
    id: 1071,
    observedArgumentWords: [5],
    evidence: 'reviewed-pe-2.6.1.90-92-sound-load-stream',
  },
  {
    id: 1072,
    observedArgumentWords: [5],
    evidence: 'reviewed-pe-2.6.1.90-92-sound-load-stream',
  },
  {
    id: 1073,
    observedArgumentWords: [6],
    evidence: 'reviewed-pe-2.6.1.90-92-sound-load-stream',
  },
  {
    id: 1074,
    observedArgumentWords: [0],
    evidence: 'reviewed-pe-2.6.1.90-92-script-flag',
  },
  {
    id: 1079,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.90-92-language-selection',
  },
];

const modernUseSceneSkipExtraDeclared = [
  {
    id: 1077,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.90-92-use-scene-skip-set',
  },
  {
    id: 1078,
    observedArgumentWords: [0],
    evidence: 'reviewed-pe-2.6.1.90-92-use-scene-skip-get',
  },
];

const modernDisplayLogExtraDeclared = [
  {
    id: 1080,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.90-92-emote-timeline',
  },
  {
    id: 1081,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.90-92-display-log-extra',
  },
  {
    id: 1082,
    observedArgumentWords: [9],
    evidence: 'reviewed-pe-2.6.1.90-92-display-log-append-extra',
  },
];

const modernMovieControlExtraDeclared = [
  {
    id: 1083,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.92-movie-pause',
  },
  {
    id: 1084,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.92-movie-resume',
  },
  {
    id: 1085,
    observedArgumentWords: [2],
    evidence: 'reviewed-pe-2.6.1.92-movie-set-rate',
  },
];

const modernDatabaseReloadExtraDeclared = [
  {
    id: 1086,
    observedArgumentWords: [1],
    evidence: 'reviewed-pe-2.6.1.92-database-reload',
  },
];

const legacy25DatabaseAndMathExtraDeclared = [
  { id: 869, observedArgumentWords: [4], evidence: 'reviewed-pe-2.6.1.25-database-load' },
  { id: 870, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.25-database-release' },
  { id: 871, observedArgumentWords: [3], evidence: 'reviewed-pe-2.6.1.25-database-set-flag' },
  { id: 872, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.25-database-export-flags' },
  { id: 873, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.25-database-import-flags' },
  { id: 874, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.25-math-pack-words' },
  { id: 875, observedArgumentWords: [3], evidence: 'reviewed-pe-2.6.1.25-math-unpack-words' },
];

const engine90CameraMessages = {
  getHandle: 0x24d,
  reset: 0x24e,
  attach: 0x24f,
  detach: 0x250,
};

const engine92CameraMessages = {
  getHandle: 0x24e,
  reset: 0x24f,
  attach: 0x250,
  detach: 0x251,
};

const modernEmoteMainSlots = [...Array.from({ length: 28 }, (_, i) => 906 + i), 965, 966];

const modernRecordQueueExtraDeclared = [
  { id: 1010, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.74-record-queue' },
  { id: 1011, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.74-record-queue' },
  { id: 1012, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.74-record-queue' },
  { id: 1013, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.74-record-queue' },
];

const modernEffekseerExtraDeclared = [
  { id: 1014, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.74-effekseer' },
  { id: 1015, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.74-effekseer' },
  { id: 1016, observedArgumentWords: [2], evidence: 'reviewed-pe-2.6.1.74-effekseer' },
  { id: 1017, observedArgumentWords: [1], evidence: 'reviewed-pe-2.6.1.74-effekseer' },
];

const engine73 = deriveModernABI(engine74, {
  engineVersion: '2.6.1.73',
  profile: 'amakano-engine-2.6.1.73',
  executableSha256: 'd64ab86658427268e892baddc0a1bd14b25aefc209c7b0b0652e37d1f0f1f35d',
  mainCount: 1003,
  windowDirectClose: engine74.messages.windowDirectClose,
  systemVoiceQueryWordIndex: -4428,
  emoteDriver: 'native',
  requiredRenderer: true,
  emoteProgramHeaderTokens: 2,
  emoteFes: true,
  embeddedJavaScript: false,
  imageCoordModeUsesLocalPosition: false,
  emoteMainSlots: modernEmoteMainSlots,
  reservedMainSlots: [974, 975, 976],
  promotedStatus: 'recovered',
});

const engine74Amakano = deriveModernABI(engine74, {
  engineVersion: '2.6.1.74',
  profile: 'amakano-ss-plus-engine-2.6.1.74',
  executableSha256: '8d19d81e0516b85be17af6f11482d96da3da3cae297e9fe90d3614aac4d27fd4',
  mainCount: 1024,
  windowDirectClose: engine74.messages.windowDirectClose,
  emoteDriver: 'native',
  requiredRenderer: true,
  emoteProgramHeaderTokens: 2,
  emoteFes: true,
  embeddedJavaScript: false,
  recordQueues: true,
  effekseerTask: true,
  emoteMainSlots: modernEmoteMainSlots,
  reservedMainSlots: [974, 975, 976, 1006],
  extraDeclared: [...modernRecordQueueExtraDeclared, ...modernEffekseerExtraDeclared],
  promotedStatus: 'recovered',
});

const engine80 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.80',
  profile: 'island-engine-2.6.1.80',
  executableSha256: '4ccb48ad4bb6bfb5a15a45b8e1f2c2e62072cfad9f1487f869561a473770ed94',
  mainCount: 1065,
  windowDirectClose: engine76.messages.windowDirectClose,
  extraDeclared: [
    ...modernEmodefExtraDeclared,
    ...modernLanguagePlaceholderExtraDeclared,
    ...modernUtf8ExtraDeclared,
    ...modernSceneExtraTextDeclared,
  ],
  promotedStatus: 'recovered',
  recoveredMainSlots: [442, 443, 1014, 1015, 1016, 1017],
});

const engine90 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.90',
  profile: 'amakano2-engine-2.6.1.90',
  executableSha256: '8c64af7a27380e088cf6bbaa916eb4c15f5d32e360eb6668f1d5f4a0c61e8fa4',
  mainCount: 1080,
  windowDirectClose: engine76.messages.windowDirectClose,
  extraDeclared: [
    ...modernEmodefExtraDeclared,
    ...modernLanguagePlaceholderExtraDeclared,
    ...modernUtf8ExtraDeclared,
    ...modernSceneExtraTextDeclared,
    ...modernCameraExtraDeclared,
    ...modernLanguageSelectionExtraDeclared,
    ...modernUseSceneSkipExtraDeclared,
  ],
  cameraMessages: engine90CameraMessages,
  soundDelta: 1,
  midDelta: 6,
  mosaicDelta: 9,
  textToSpeech: true,
  utf8MessageBox: true,
  promotedStatus: 'recovered',
  recoveredMainSlots: [442, 443, 1014, 1015, 1016, 1017],
});

const engine92 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.92',
  profile: 'witchgarden-engine-2.6.1.92',
  executableSha256: '25e982fc8148c4d9d064b9a3948caad806fba8d4ecab9987211a2426b102efb1',
  mainCount: 1087,
  windowDirectClose: engine76.messages.windowDirectClose,
  extraDeclared: [
    ...modernEmodefExtraDeclared,
    ...modernLanguagePlaceholderExtraDeclared,
    ...modernUtf8ExtraDeclared,
    ...modernSceneExtraTextDeclared,
    ...modernCameraExtraDeclared,
    ...modernLanguageSelectionExtraDeclared,
    ...modernUseSceneSkipExtraDeclared,
    ...modernDisplayLogExtraDeclared,
    ...modernMovieControlExtraDeclared,
    ...modernDatabaseReloadExtraDeclared,
  ],
  cameraMessages: engine92CameraMessages,
  soundDelta: 1,
  midDelta: 6,
  mosaicDelta: 9,
  textToSpeech: true,
  utf8MessageBox: true,
  emoteProgramHeaderTokens: 3,
  definitionTypes: FES_OBJECT_DEFINITION_ORDER_92,
  promotedStatus: 'recovered',
  recoveredMainSlots: [442, 443, 1014, 1015, 1016, 1017],
});

const engine92Amakano2Plus = deriveModernABI(engine76, {
  engineVersion: '2.6.1.92',
  profile: 'amakano2-plus-engine-2.6.1.92',
  executableSha256: '69a06b969d65ae2a52e9ca86da2044d441cb9b7e3d394fcf58ca60f21b76e1f1',
  mainCount: 1087,
  windowDirectClose: engine76.messages.windowDirectClose,
  extraDeclared: [
    ...modernEmodefExtraDeclared,
    ...modernLanguagePlaceholderExtraDeclared,
    ...modernUtf8ExtraDeclared,
    ...modernSceneExtraTextDeclared,
    ...modernCameraExtraDeclared,
    ...modernLanguageSelectionExtraDeclared,
    ...modernUseSceneSkipExtraDeclared,
    ...modernDisplayLogExtraDeclared,
    ...modernMovieControlExtraDeclared,
    ...modernDatabaseReloadExtraDeclared,
  ],
  cameraMessages: engine92CameraMessages,
  soundDelta: 1,
  midDelta: 6,
  mosaicDelta: 9,
  textToSpeech: true,
  utf8MessageBox: true,
  emoteProgramHeaderTokens: 2,
  definitionTypes: FES_OBJECT_DEFINITION_ORDER_92,
  promotedStatus: 'recovered',
  recoveredMainSlots: [442, 443, 1014, 1015, 1016, 1017],
});

function deriveEngine63FamilyABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  systemVoiceQueryWordIndex = null,
  particleTaskMessageStart = null,
  soundFirstMessage = 173,
  areaOffset = -12,
  controlOffset = -12,
  screenPrimaryOffset = -12,
  screenMosaicOffset = -41,
  scriptNotifications = { 570: 423, 571: 426, 572: 425 },
  textCp932First = 430,
  activeFes = false,
}) {
  const shiftRule = (rule, { shiftBounds = false, delta = 0 }) => ({
    ...rule,
    min: shiftBounds && rule.min !== null ? rule.min + delta : rule.min,
    max: shiftBounds && rule.max !== null ? rule.max + delta : rule.max,
    offset: rule.offset - delta,
  });
  const baseChannels = engine63.messages.channels;
  const soundDelta = soundFirstMessage - 173;
  const soundShift = 179 - soundFirstMessage;
  const areaDelta = areaOffset + 12;
  const configuration = {
    ...engine63.configuration,
    ...(systemVoiceQueryWordIndex !== null ? { systemVoiceQueryWordIndex } : {}),
  };
  return {
    ...engine63,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    configuration,
    fes: {
      ...engine63.fes,
      commonHeads: {
        ...engine63.fes.commonHeads,
        reviewedBindings: activeFes
          ? [
              'engine63-common-wait-owned-parameters',
              'engine63-common-resetactive-null',
              'engine63-common-lockactive-int32',
            ]
          : ['engine63-common-wait-owned-parameters'],
      },
    },
    text: {
      ...engine63.text,
      resourceMessages: {
        ...engine63.text.resourceMessages,
        first: { nv: textCp932First + 18, cp932: textCp932First, utf8: null },
      },
    },
    particle:
      particleTaskMessageStart !== null
        ? { ...engine63.particle, taskMessageStart: particleTaskMessageStart }
        : engine63.particle,
    sound: {
      ...engine63.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundFirstMessage + 38,
      delegateFrom: soundFirstMessage + 39,
    },
    messages: {
      ...engine63.messages,
      root: { ...engine63.messages.root, soundReset: soundFirstMessage + 15 },
      scriptNotifications,
      channels: {
        ...baseChannels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ min: 175 - soundShift, max: 175 - soundShift, offset: soundShift, kinds: [12] }],
          canonical: [{ min: 175, max: 175, offset: -soundShift, kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: baseChannels.base.raw.map((rule) =>
            rule.min === 262 ? { ...rule, offset: areaOffset } : rule,
          ),
          canonical: baseChannels.base.canonical.map((rule) =>
            rule.min === 250
              ? {
                  ...rule,
                  min: 262 + areaOffset,
                  max: 262 + areaOffset,
                  offset: -areaOffset,
                }
              : rule,
          ),
        },
        control: {
          unmapped: 'reject',
          raw: [
            { min: 353, max: 358, offset: controlOffset, kinds: [40] },
            { min: 368, max: 376, offset: controlOffset, kinds: [41] },
            { min: 359, max: 367, offset: controlOffset, kinds: [42] },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 64, max: 65, offset: soundFirstMessage === 177 ? -2 : -3, kinds: [40, 41, 42] },
          ],
          canonical: [
            {
              min: 353 + controlOffset,
              max: 358 + controlOffset,
              offset: -controlOffset,
              kinds: [40],
            },
            {
              min: 368 + controlOffset,
              max: 376 + controlOffset,
              offset: -controlOffset,
              kinds: [41],
            },
            {
              min: 359 + controlOffset,
              max: 367 + controlOffset,
              offset: -controlOffset,
              kinds: [42],
            },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            {
              min: soundFirstMessage === 177 ? 62 : 61,
              max: soundFirstMessage === 177 ? 63 : 62,
              offset: soundFirstMessage === 177 ? 2 : 3,
              kinds: [40, 41, 42],
            },
          ],
        },
        screen: {
          unmapped: 'reject',
          raw: [
            { min: 377, max: 389, offset: screenPrimaryOffset },
            { min: 516, max: 523, offset: screenMosaicOffset },
          ],
          canonical: [
            {
              min: 377 + screenPrimaryOffset,
              max: 389 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
            {
              min: 516 + screenMosaicOffset,
              max: 523 + screenMosaicOffset,
              offset: -screenMosaicOffset,
            },
          ],
        },
        area: {
          unmapped: 'reject',
          raw: baseChannels.area.raw.map((rule) => ({ ...rule, offset: areaOffset })),
          canonical: baseChannels.area.canonical.map((rule) => ({
            ...rule,
            min: rule.min + areaDelta,
            max: rule.max + areaDelta,
            offset: -areaOffset,
          })),
        },
        draw: {
          unmapped: 'reject',
          raw: [{ min: 211, max: 212, offset: -soundShift }],
        },
        sound: {
          unmapped: 'reject',
          canonical: baseChannels.sound.canonical.map((rule) =>
            rule.offset === 6 ? shiftRule(rule, { shiftBounds: true, delta: soundDelta }) : rule,
          ),
          raw: baseChannels.sound.raw.map((rule) =>
            rule.offset === -6 ? { ...rule, offset: -soundShift } : rule,
          ),
        },
        fesSound: {
          unmapped: 'reject',
          raw: baseChannels.fesSound.raw.map((rule) =>
            rule.offset === -6 ? { ...rule, offset: -soundShift } : rule,
          ),
        },
      },
    },
    tables: {
      ...engine63.tables,
      main: resizeMainTable(engine63.tables.main, mainCount),
    },
  };
}

function promoteMainSlots(
  main,
  ids,
  evidence,
  { status = 'declared', canonicalAliases = null, preserveObservedArgumentWords = false } = {},
) {
  const promoted = new Set(ids);
  const filterGroups = (groups) =>
    groups
      ?.map((group) => ({ ...group, ids: group.ids.filter((id) => !promoted.has(id)) }))
      .filter((group) => group.ids.length);
  const slots = Object.fromEntries(
    Object.entries(main.slots)
      .map(([name, list]) => [name, list.filter((id) => !promoted.has(id))])
      .filter(([, list]) => list.length),
  );
  slots[status] = [...(slots[status] ?? []), ...ids].sort((a, b) => a - b);
  const nextAliases =
    canonicalAliases && Object.keys(canonicalAliases).length
      ? { ...(main.canonicalAliases ?? {}), ...canonicalAliases }
      : main.canonicalAliases;
  return {
    ...main,
    slots,
    ...(nextAliases ? { canonicalAliases: nextAliases } : {}),
    ...(main.signatures ? { signatures: filterGroups(main.signatures) } : {}),
    ...(main.observedArgumentWords
      ? {
          observedArgumentWords: preserveObservedArgumentWords
            ? main.observedArgumentWords
            : filterGroups(main.observedArgumentWords),
        }
      : {}),
    ...(main.evidence
      ? {
          evidence: evidence
            ? [...filterGroups(main.evidence), { ids: [...ids], value: evidence }]
            : filterGroups(main.evidence),
        }
      : {}),
    ...(main.migrationReview ? { migrationReview: filterGroups(main.migrationReview) } : {}),
  };
}

function deriveEngine67FamilyABI({
  engineVersion = '2.6.1.68',
  profile = 'harukaze-engine-2.6.1.68',
  executableSha256 = 'fa0f5c5908f483972f91a710b2de6d614064ddfffabb4d4ca9cd15fff101a208',
  mainCount = 972,
  systemVoiceQueryWordIndex = null,
  particleTaskMessageStart = 304,
  soundFirstMessage = 175,
  areaOffset = -10,
  controlOffset = -10,
  screenPrimaryOffset = -10,
  screenMosaicOffset = -38,
  scriptNotifications = { 570: 425, 571: 428, 572: 427 },
  textCp932First = 432,
  controlKinds = null,
  missingIdPathFields = ['volume', 'play', 'sysplay', 'voicevol'],
  emoteDriver = null,
  requiredRenderer = null,
  emoteProgramHeaderTokens = null,
  emoteFes = null,
  applicationServices = null,
  emoteMainSlots = null,
  m2LevelArrayMessage = null,
  aliasedMainSlots = null,
  reservedMainSlots = null,
  promotedStatus = 'declared',
  masterDiscardArgSlots = null,
  activeFes = false,
  includeSoundConfigEx = false,
  extraCommonHeads = null,
  sceneHistory = false,
  headerCGLists = false,
  modernHistoryRecords = false,
  sceneCheckpoints = false,
  sceneCheckpointsTwoArgs = false,
  soundFilenameIdentities = false,
  screenEffectExtra = false,
  planeEffect = false,
} = {}) {
  const shiftRule = (rule, { shiftBounds = false, delta = 0 }) => ({
    ...rule,
    min: shiftBounds && rule.min !== null ? rule.min + delta : rule.min,
    max: shiftBounds && rule.max !== null ? rule.max + delta : rule.max,
    offset: rule.offset - delta,
  });
  const baseChannels = engine67.messages.channels;
  const soundDelta = soundFirstMessage - 174;
  const soundShift = 179 - soundFirstMessage;
  const areaDelta = areaOffset + 11;
  const configuration = {
    ...engine67.configuration,
    ...(systemVoiceQueryWordIndex !== null ? { systemVoiceQueryWordIndex } : {}),
  };
  const unreviewed = { ...engine67.unreviewed };
  if (Array.isArray(missingIdPathFields)) delete unreviewed['sound.missingIdPathFields'];
  if (emoteDriver !== null) delete unreviewed['plugins.emoteDriver'];
  if (requiredRenderer !== null) delete unreviewed['plugins.requiredRenderer'];
  if (emoteFes !== null) delete unreviewed['capabilities.emoteFes'];
  if (soundFirstMessage === 177) delete unreviewed['messages.tilePlaneCommand'];
  let mainTable = resizeMainTable(engine67.tables.main, mainCount);
  if (Array.isArray(emoteMainSlots) && emoteMainSlots.length) {
    mainTable = promoteMainSlots(
      mainTable,
      emoteMainSlots,
      `Engine ${engineVersion} native E-mote main table slots dispatch canonical M2 task messages.`,
      { status: promotedStatus },
    );
  }
  if (aliasedMainSlots && Object.keys(aliasedMainSlots).length) {
    mainTable = promoteMainSlots(
      mainTable,
      Object.keys(aliasedMainSlots)
        .map(Number)
        .sort((a, b) => a - b),
      `Engine ${engineVersion} structurally proved main table aliases retain their canonical native contracts.`,
      { status: promotedStatus, canonicalAliases: aliasedMainSlots },
    );
  }
  if (Array.isArray(reservedMainSlots) && reservedMainSlots.length) {
    mainTable = promoteMainSlots(mainTable, reservedMainSlots, null, { status: 'reserved' });
  }
  if (sceneCheckpoints || soundFilenameIdentities) {
    mainTable = {
      ...mainTable,
      signatures: [
        ...(mainTable.signatures ?? []),
        ...(sceneCheckpoints ? [{ ids: [992], fields: { resultWritten: true } }] : []),
        ...(sceneCheckpoints && sceneCheckpointsTwoArgs
          ? [
              {
                ids: [994],
                fields: {
                  argumentWords: 2,
                  parameters: structuredClone(
                    NATIVE_SEMANTICS.main[994].signature.parameters.slice(0, 2),
                  ),
                },
              },
            ]
          : []),
        ...(soundFilenameIdentities
          ? [{ ids: [1000, 1001], fields: { resultWritten: true } }]
          : []),
      ],
    };
  }
  return {
    ...engine67,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    configuration,
    unreviewed,
    ...(headerCGLists ? { gallery: { ...engine67.gallery, listVariantWidth: [64, 256] } } : {}),
    ...(screenEffectExtra
      ? {
          graphics: {
            ...engine67.graphics,
            screenEffectFloatArguments: {
              ...engine67.graphics.screenEffectFloatArguments,
              967: [2, 3, 4, 5, 6],
              968: [],
              969: [],
              970: [],
              971: [4, 5, 6, 8, 9],
              972: [],
            },
          },
        }
      : {}),
    ...(sceneHistory || modernHistoryRecords || (sceneCheckpoints && sceneCheckpointsTwoArgs)
      ? {
          scene: {
            ...engine67.scene,
            ...(sceneHistory
              ? {
                  behavior: { ...engine67.scene.behavior, messageCountTypeSideEffects: true },
                }
              : {}),
            ...(modernHistoryRecords ? { legacyHistoryRecords: false } : {}),
            ...(sceneCheckpoints && sceneCheckpointsTwoArgs
              ? { pruneCheckpointsTwoArgs: true }
              : {}),
          },
        }
      : {}),
    plugins: {
      ...engine67.plugins,
      ...(emoteDriver !== null ? { emoteDriver } : {}),
      ...(requiredRenderer !== null ? { requiredRenderer } : {}),
      ...(emoteProgramHeaderTokens === 2 || emoteProgramHeaderTokens === 3
        ? { emoteProgramHeaderTokens }
        : {}),
    },
    capabilities: {
      ...engine67.capabilities,
      ...(emoteFes !== null ? { emoteFes } : {}),
    },
    text: {
      ...engine67.text,
      resourceMessages: {
        ...engine67.text.resourceMessages,
        first: { nv: textCp932First + 19, cp932: textCp932First, utf8: null },
      },
    },
    particle: {
      ...engine67.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine67.sound,
      ...(soundFilenameIdentities ? { sameIdAllowsUnconfiguredSoundTree: true } : {}),
      ...(m2LevelArrayMessage !== null ? { m2LevelArrayMessage } : {}),
      ...(Array.isArray(masterDiscardArgSlots)
        ? { masterDiscardArgSlots: [...masterDiscardArgSlots] }
        : {}),
      firstMessage: soundFirstMessage,
      lastMessage: soundFirstMessage === 177 ? 216 : soundFirstMessage + 38,
      delegateFrom: soundFirstMessage === 177 ? 217 : soundFirstMessage + 39,
      missingIdPathFields: Array.isArray(missingIdPathFields)
        ? [...missingIdPathFields]
        : engine67.sound.missingIdPathFields,
    },
    fes: {
      ...engine67.fes,
      commonHeads: {
        ...engine67.fes.commonHeads,
        ...(() => {
          const extra = new Set(Array.isArray(extraCommonHeads) ? extraCommonHeads : []);
          if (includeSoundConfigEx) {
            extra.add('getsndconfex');
            extra.add('setsndconfex');
          }
          const hasSoundEx = extra.has('getsndconfex') && extra.has('setsndconfex');
          const hasHarukaze = hasSoundEx && extra.has('psversion') && extra.has('sysvoiceex');
          const hasLate =
            hasHarukaze &&
            extra.has('cursormove') &&
            extra.has('inputdevice') &&
            extra.has('opensiteenc') &&
            extra.has('saveget_date');
          const shared = hasLate
            ? [
                ...engine67.fes.commonHeads.shared,
                'cursormove',
                'getsndconfex',
                'inputdevice',
                'opensiteenc',
                'psversion',
                'saveget_date',
                'setsndconfex',
                'sysvoiceex',
              ].sort()
            : hasHarukaze
              ? [
                  ...engine67.fes.commonHeads.shared,
                  'getsndconfex',
                  'psversion',
                  'setsndconfex',
                  'sysvoiceex',
                ].sort()
              : hasSoundEx
                ? [...engine67.fes.commonHeads.shared, 'getsndconfex', 'setsndconfex'].sort()
                : engine67.fes.commonHeads.shared;
          const m2Extras = ['m2_getconf', 'm2_resetview', 'm2_setconf', 'm2_waiteff'];
          const additions =
            hasHarukaze && m2Extras.every((head) => extra.has(head))
              ? m2Extras
              : engine67.fes.commonHeads.additions;
          return { shared, additions, count: shared.length + additions.length };
        })(),
        reviewedBindings: activeFes
          ? [
              'engine67-common-wait-owned-parameters',
              'mid-common-resetactive-null',
              'mid-common-lockactive-int32',
            ]
          : ['engine67-common-wait-owned-parameters'],
      },
      ...(controlKinds
        ? {
            controlResources: {
              ...engine67.fes.controlResources,
              kinds: [...controlKinds],
            },
          }
        : {}),
    },
    messages: {
      ...engine67.messages,
      ...(soundFirstMessage === 177
        ? {
            movieInput: { query: 32, gate: 141 },
            tilePlaneCommand: 44,
          }
        : {}),
      root: { ...engine67.messages.root, soundReset: soundFirstMessage + 15 },
      scriptNotifications,
      channels: {
        ...baseChannels,
        ...(soundFirstMessage === 177
          ? {
              planeMesh: {
                unmapped: 'reject',
                raw: [{ min: 83, max: 83, offset: -2, kinds: [2] }],
                canonical: [{ min: 81, max: 81, offset: 2, kinds: [2] }],
              },
            }
          : {}),
        taskQueries: {
          unmapped: 'reject',
          raw: [{ min: 175 - soundShift, max: 175 - soundShift, offset: soundShift, kinds: [12] }],
          canonical: [{ min: 175, max: 175, offset: -soundShift, kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: baseChannels.base.raw.map((rule) =>
            rule.min === 262 ? { ...rule, offset: areaOffset } : rule,
          ),
          canonical: baseChannels.base.canonical.map((rule) =>
            rule.min === 251
              ? {
                  ...rule,
                  min: 262 + areaOffset,
                  max: 262 + areaOffset,
                  offset: -areaOffset,
                }
              : rule,
          ),
        },
        control: {
          unmapped: 'reject',
          raw: [
            { min: 353, max: 358, offset: controlOffset, kinds: [40] },
            { min: 368, max: 376, offset: controlOffset, kinds: [41] },
            { min: 359, max: 367, offset: controlOffset, kinds: [42] },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 64, max: 65, offset: soundFirstMessage === 177 ? -2 : -3, kinds: [40, 41, 42] },
          ],
          canonical: [
            {
              min: 353 + controlOffset,
              max: 358 + controlOffset,
              offset: -controlOffset,
              kinds: [40],
            },
            {
              min: 368 + controlOffset,
              max: 376 + controlOffset,
              offset: -controlOffset,
              kinds: [41],
            },
            {
              min: 359 + controlOffset,
              max: 367 + controlOffset,
              offset: -controlOffset,
              kinds: [42],
            },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            {
              min: soundFirstMessage === 177 ? 62 : 61,
              max: soundFirstMessage === 177 ? 63 : 62,
              offset: soundFirstMessage === 177 ? 2 : 3,
              kinds: [40, 41, 42],
            },
          ],
        },
        screen: {
          unmapped: 'reject',
          raw: [
            { min: 377, max: 389, offset: screenPrimaryOffset },
            ...(screenEffectExtra ? [{ min: 390, max: 395, offset: screenPrimaryOffset }] : []),
            { min: 516, max: 523, offset: screenMosaicOffset },
          ],
          canonical: [
            {
              min: 377 + screenPrimaryOffset,
              max: 389 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
            ...(screenEffectExtra
              ? [
                  {
                    min: 390 + screenPrimaryOffset,
                    max: 395 + screenPrimaryOffset,
                    offset: -screenPrimaryOffset,
                  },
                ]
              : []),
            {
              min: 516 + screenMosaicOffset,
              max: 523 + screenMosaicOffset,
              offset: -screenMosaicOffset,
            },
          ],
        },
        ...(planeEffect
          ? {
              planeMovie: {
                unmapped: 'reject',
                raw: [
                  { min: 43, max: 44, offset: -2 },
                  { min: 87, max: 88, offset: -2 },
                ],
                canonical: [
                  { min: 41, max: 42, offset: 2 },
                  { min: 85, max: 86, offset: 2 },
                ],
              },
            }
          : {}),
        area: {
          unmapped: 'reject',
          raw: baseChannels.area.raw.map((rule) => ({ ...rule, offset: areaOffset })),
          canonical: baseChannels.area.canonical.map((rule) => ({
            ...rule,
            min: rule.min + areaDelta,
            max: rule.max + areaDelta,
            offset: -areaOffset,
          })),
        },
        sound: {
          unmapped: 'reject',
          canonical: [
            ...baseChannels.sound.canonical.map((rule) =>
              rule.offset === 5 ? shiftRule(rule, { shiftBounds: true, delta: soundDelta }) : rule,
            ),
            ...(soundFirstMessage === 177 ? [{ min: 216, max: 216, offset: 2 }] : []),
          ],
          raw: [
            ...baseChannels.sound.raw.map((rule) =>
              rule.offset === -5 ? { ...rule, offset: -soundShift } : rule,
            ),
            ...(soundFirstMessage === 177 ? [{ min: 218, max: 218, offset: -2 }] : []),
          ],
        },
        fesSound: {
          unmapped: 'reject',
          raw: baseChannels.fesSound.raw.map((rule) =>
            rule.offset === -5 ? { ...rule, offset: -soundShift } : rule,
          ),
        },
      },
    },
    startup: {
      ...engine67.startup,
      loosePath: 'config/startup.xml',
      ...(Array.isArray(applicationServices) ? { applicationServices } : {}),
    },
    tables: {
      ...engine67.tables,
      main: mainTable,
    },
  };
}

const engine68 = deriveEngine67FamilyABI({
  controlKinds: [40, 41, 42],
  includeSoundConfigEx: true,
  extraCommonHeads: [
    'getsndconfex',
    'm2_getconf',
    'm2_resetview',
    'm2_setconf',
    'm2_waiteff',
    'psversion',
    'setsndconfex',
    'sysvoiceex',
  ],
  m2LevelArrayMessage: 209,
  activeFes: true,
  emoteDriver: 'native',
  requiredRenderer: true,
  emoteProgramHeaderTokens: 2,
  emoteFes: true,
  applicationServices: ['startup-sound', 'textures', 'title', 'm2', 'root-script'],
  emoteMainSlots: [
    ...Array.from({ length: 28 }, (_, i) => 906 + i),
    ...Array.from({ length: 10 }, (_, i) => 938 + i),
  ],
  aliasedMainSlots: {
    948: 949,
    949: 950,
    950: 951,
    951: 952,
    952: 953,
    953: 954,
    954: 956,
    955: 957,
    956: 958,
    957: 959,
    958: 960,
    959: 961,
    960: 963,
    961: 965,
    962: 966,
    966: 977,
    967: 978,
    968: 979,
    969: 980,
    970: 981,
    971: 982,
  },
  reservedMainSlots: [963, 964, 965],
  promotedStatus: 'recovered',
  masterDiscardArgSlots: [941, 942],
});

function deriveEngine23FamilyABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  systemVoiceQueryWordIndex,
  particleTaskMessageStart,
  soundFirstMessage = 166,
  areaOffset,
  screenPrimaryOffset,
  screenMosaicOffset,
  scriptNotifications,
  textCp932First,
  legacy23DisplayLogLimitSlot = null,
  earlyTextTaskKind47 = false,
  cp932RemainingIsComplete = false,
}) {
  const baseChannels = engine23.messages.channels;
  const areaDelta = areaOffset + 26;
  const screenPrimaryDelta = screenPrimaryOffset + 35;
  const screenMosaicDelta = screenMosaicOffset + 69;
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 31;
  const soundMessages = Array.from({ length: 32 }, (_, i) => soundFirstMessage + i).filter(
    (id) => id !== soundFirstMessage + 20,
  );
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const toSound = (id) => toMessage(id + soundShift, -soundShift);
  const fesSoundOffsets = [0, 2, 3, 4, 5, 6, 7, 10, 21, 26, 30, 31];
  const cursorVisibility = engine23.messages.cursorVisibility;
  const baseSoundMessages = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21,
  ].map((id) => toMessage(id));
  const shiftRule = (rule, delta, newOffset) => ({
    ...rule,
    min: rule.min + delta,
    max: rule.max + delta,
    offset: newOffset,
  });
  const unreviewed = { ...engine23.unreviewed };
  delete unreviewed['capabilities.windowBaseAccelerators'];
  const hasDatabaseTail = mainCount >= 876;
  if (hasDatabaseTail) delete unreviewed['database.nullExportPolicy'];
  let mainTable = resizeMainTable(
    engine23.tables.main,
    mainCount,
    hasDatabaseTail ? legacy25DatabaseAndMathExtraDeclared : [],
  );
  if (
    legacy23DisplayLogLimitSlot !== null &&
    legacy23DisplayLogLimitSlot >= 0x2ec &&
    legacy23DisplayLogLimitSlot < 0x311
  ) {
    const start = legacy23DisplayLogLimitSlot - 6;
    const pairs = [];
    for (let k = 0; k < 10 && start + k < mainCount; k++) pairs.push([start + k, 0x30b + k]);
    const rawSet = new Set(pairs.map(([raw]) => raw));
    const canonicalToRaw = new Map(pairs.map(([raw, canonical]) => [canonical, raw]));
    const nextSlots = {};
    for (const [status, list] of Object.entries(mainTable.slots)) {
      const ids = list.filter((id) => !rawSet.has(id));
      if (ids.length) nextSlots[status] = ids;
    }
    nextSlots.recovered = [...(nextSlots.recovered ?? []), ...pairs.map(([raw]) => raw)].sort(
      (a, b) => a - b,
    );
    const remapGroups = (baseGroups, currentGroups) => {
      if (!currentGroups && !baseGroups) return undefined;
      const next = [];
      for (const group of currentGroups ?? []) {
        const ids = group.ids.filter((id) => !rawSet.has(id));
        if (ids.length) next.push({ ...group, ids });
      }
      for (const group of baseGroups ?? []) {
        const mapped = [];
        for (const id of group.ids) {
          const raw = canonicalToRaw.get(id);
          if (raw !== undefined) mapped.push(raw);
        }
        if (mapped.length) next.push({ ...group, ids: mapped });
      }
      return next.length ? next : undefined;
    };
    const remapped = {
      ...mainTable,
      slots: nextSlots,
      canonicalAliases: Object.fromEntries(pairs),
    };
    for (const field of ['signatures', 'evidence', 'migrationReview', 'observedArgumentWords']) {
      const groups = remapGroups(engine23.tables.main[field], mainTable[field]);
      if (groups) remapped[field] = groups;
    }
    mainTable = remapped;
  }
  if (cp932RemainingIsComplete) {
    mainTable = {
      ...mainTable,
      evidence: [
        ...(mainTable.evidence ?? []).flatMap((group) => {
          const ids = group.ids.filter((id) => id !== 616);
          return ids.length ? [{ ...group, ids }] : [];
        }),
        {
          ids: [616],
          value: `Own ${engineVersion} Main616 forwards kind${earlyTextTaskKind47 ? 47 : 48} raw${textCp932First + 5}: the receiver negates its parsed pending-glyph count to a completion boolean, without parsing pending source. Empty/finished/cleared records return 1; undrawn records return 0.`,
        },
      ],
    };
  }
  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    capabilities: {
      ...engine23.capabilities,
      windowBaseAccelerators: true,
    },
    ...(hasDatabaseTail
      ? {
          database: {
            ...engine23.database,
            nullExportPolicy: 'reject-unwritten',
            nullImportPolicy: 'reject-unwritten',
          },
        }
      : {}),
    unreviewed,
    configuration: {
      ...engine23.configuration,
      ...(systemVoiceQueryWordIndex !== null ? { systemVoiceQueryWordIndex } : {}),
    },
    text: {
      ...engine23.text,
      ...(earlyTextTaskKind47 ? { cp932TaskKind: 47, remainingTaskKinds: [47] } : {}),
      resourceMessages: {
        ...engine23.text.resourceMessages,
        first: {
          ...engine23.text.resourceMessages.first,
          cp932: textCp932First,
          ...(earlyTextTaskKind47 ? { nv: null } : {}),
        },
        ...(cp932RemainingIsComplete ? { cp932RemainingIsComplete: true } : {}),
      },
    },
    particle: {
      ...engine23.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine23.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundLastMessage,
      delegateFrom: soundLastMessage + 1,
    },
    ...(!engineVersionAtLeast(engineVersion, '2.6.1.18')
      ? {
          fes: {
            ...engine23.fes,
            restoreEventContext: false,
          },
        }
      : {}),
    messages: {
      ...engine23.messages,
      root: {
        ...engine23.messages.root,
        soundReset: soundFirstMessage + 15,
      },
      scriptNotifications,
      channels: {
        ...baseChannels,
        ...(soundFirstMessage !== 166
          ? {
              sound: {
                unmapped: 'reject',
                canonical: [
                  toMessage(19),
                  toMessage(20, 1),
                  ...baseSoundMessages,
                  toMessage(cursorVisibility, 22 - cursorVisibility),
                  ...soundMessages.map((id) => toMessage(id, soundShift)),
                ],
                raw: [
                  ...baseSoundMessages,
                  toMessage(22, cursorVisibility - 22),
                  ...soundMessages.map(toSound),
                ],
              },
              fesSound: {
                unmapped: 'reject',
                raw: fesSoundOffsets.map((offset) => toSound(soundFirstMessage + offset)),
              },
            }
          : {}),
        base: {
          ...baseChannels.base,
          raw: baseChannels.base.raw.map((rule) =>
            rule.min === 262 ? { ...rule, offset: areaOffset } : rule,
          ),
          canonical: baseChannels.base.canonical.map((rule) =>
            rule.min === 236 ? shiftRule(rule, areaDelta, -areaOffset) : rule,
          ),
        },
        control: {
          ...baseChannels.control,
          raw: baseChannels.control.raw.map((rule) =>
            rule.offset === -31 || rule.offset === -33
              ? { ...rule, offset: rule.offset + screenPrimaryDelta }
              : rule.offset === 31
                ? shiftRule(rule, screenPrimaryDelta, 31 - screenPrimaryDelta)
                : rule,
          ),
          canonical: baseChannels.control.canonical.map((rule) =>
            rule.offset === 31 || rule.offset === 33
              ? shiftRule(rule, screenPrimaryDelta, rule.offset - screenPrimaryDelta)
              : rule.offset === -31
                ? { ...rule, offset: -31 + screenPrimaryDelta }
                : rule,
          ),
        },
        area: {
          ...baseChannels.area,
          raw: baseChannels.area.raw.map((rule) => ({ ...rule, offset: areaOffset })),
          canonical: baseChannels.area.canonical.map((rule) =>
            shiftRule(rule, areaDelta, -areaOffset),
          ),
        },
        screen: {
          ...baseChannels.screen,
          raw: baseChannels.screen.raw.map((rule) =>
            rule.offset === -35
              ? { ...rule, offset: screenPrimaryOffset }
              : rule.offset === -69
                ? { ...rule, offset: screenMosaicOffset }
                : rule,
          ),
          canonical: baseChannels.screen.canonical.map((rule) =>
            rule.offset === 35
              ? shiftRule(rule, screenPrimaryDelta, -screenPrimaryOffset)
              : rule.offset === 69
                ? shiftRule(rule, screenMosaicDelta, -screenMosaicOffset)
                : rule,
          ),
        },
      },
    },
    tables: {
      ...engine23.tables,
      main: mainTable,
    },
  };
}

function deriveEngine19ABI({
  engineVersion = '2.5.3.19',
  profile = 'utatemeguri-engine-2.5.3.19',
  executableSha256 = 'a9f8b08713aac278671853b2293a13b2623a122ede9341cb921901b09601cb52',
  mainCount = 704,
  blockSizes = [2856, 52, 28, 12],
  systemVoiceRows = 32,
  systemVoiceQueryWordIndex = -2959,
  particleTaskMessageStart = 277,
  soundFirstMessage = 163,
  areaOffset = -29,
  screenPrimaryOffset = -52,
  screenMosaicOffset = -104,
  scriptNotifications = { 570: 383, 571: 386, 572: 385 },
  textCp932First = 390,
  cp932RemainingIsComplete = false,
  dead3DViewReservedSlots = [],
} = {}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const controlOffset = screenPrimaryOffset + 12;
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 31;
  const soundMessages = Array.from({ length: 32 }, (_, i) => soundFirstMessage + i).filter(
    (id) => id !== soundFirstMessage + 20,
  );
  const toSound = (id) => toMessage(id + soundShift, -soundShift);
  const fesSoundOffsets = [0, 2, 3, 4, 5, 6, 7, 10, 21, 26, 30, 31];
  const controlInput = [
    [5, 6],
    [8, 9],
    [9, 10],
    [59, 64],
  ];
  const missingHeads = new Set([
    'baseimg_pri',
    'decode',
    'fontcom',
    'force_redraw',
    'fw_actcode',
    'fw_activate',
    'fw_auth',
    'fw_destroy',
    'fw_hash',
    'fw_init',
    'fw_limitpos',
    'fw_status',
    'fw_uniquecode',
    'getweek',
    'lockactive',
    'rdraw',
    'rwipe',
    'savecopy',
    'sendbtn',
    'wbreak',
    'xchgcursor',
  ]);
  const commonShared = engine23.fes.commonHeads.shared.filter((head) => !missingHeads.has(head));
  const missingDefs = new Set([
    'SCROLL2',
    'DIFIMAGE',
    'RDRAW',
    'RWIPE',
    'NUMIMG',
    'NVSTRING',
    'WBREAK',
  ]);
  const legacy19NetworkSlots = Array.from({ length: 23 }, (_, i) => 169 + i);
  const legacy193DViewSlots = [
    543, 544, 545, 546, 547, 548, 550, 551, 552, 553, 554, 555, 556, 559, 560, 561, 562, 563, 573,
    574, 578, 579, 580, 581, 642, 643, 644, 652, 656, 660, 661, 670, 671, 672, 673, 686, 687,
  ];
  const legacy19Dead3DViewSlots = dead3DViewReservedSlots.filter((id) => id < mainCount);
  const dead3DViewSet = new Set(legacy19Dead3DViewSlots);
  const legacy19UnknownRealSlots = [...legacy19NetworkSlots, ...legacy193DViewSlots].filter(
    (id) => id < mainCount && !dead3DViewSet.has(id),
  );
  const legacy19AffineDrawSlots = [626, 627].filter((id) => id < mainCount);
  let mainTable = resizeMainTable(engine23.tables.main, mainCount);
  if (legacy19UnknownRealSlots.length) {
    mainTable = promoteMainSlots(mainTable, legacy19UnknownRealSlots, null, {
      status: 'unknown',
      preserveObservedArgumentWords: true,
    });
  }
  if (legacy19Dead3DViewSlots.length) {
    mainTable = promoteMainSlots(
      mainTable,
      legacy19Dead3DViewSlots,
      `Exact-SHA PE-verified ${engineVersion} dead kcTask3DView void wrappers returning control 2 whose sole message jumps to a pure no-op stub.`,
      {
        status: 'reserved',
        preserveObservedArgumentWords: true,
      },
    );
  }
  mainTable = {
    ...mainTable,
    evidence: [
      ...(mainTable.evidence ?? []).flatMap((group) => {
        const ids = group.ids.filter((id) => id !== 208 && id !== 588 && id !== 688);
        return ids.length ? [{ ...group, ids }] : [];
      }),
      {
        ids: [208],
        value: `Binary-verified ${engineVersion} Main208 formats the CP932 filename, packs header version words, sends raw Root message 33 (operation 4), and writes 0 (control 1).`,
      },
      {
        ids: [588],
        value: `Binary-verified ${engineVersion} Main588 routes sound loop-start query via raw sound message ${soundFirstMessage + 23} (canonical 202) and pushes the uninitialized local result word (control 1).`,
      },
      {
        ids: [688],
        value: `Binary-verified ${engineVersion} Main688 queries optional task tree for globalFile persistence, returning 0 without mutating globalFile for Top/Script and failing closed on unreviewed task kinds (control 1).`,
      },
    ],
  };
  if (legacy19AffineDrawSlots.length) {
    const affineAliases = Object.fromEntries(
      legacy19AffineDrawSlots.map((id) => [id, id === 626 ? 257 : 259]),
    );
    mainTable = promoteMainSlots(
      mainTable,
      legacy19AffineDrawSlots,
      `Own ${engineVersion} Main626/627 pack 12-word affine bitmap transform packets (40 bytes: handle, pos, base, rotation, scale, alpha, visible) and dispatch raw Draw 273/274 (mode=1 affine upsert).`,
      {
        status: 'recovered',
        canonicalAliases: affineAliases,
        preserveObservedArgumentWords: true,
      },
    );
  }
  const remappedTail = new Set([696, 697, 698, 699, 700, 701, 702, 703]);
  const filteredSignatures = [];
  for (const group of mainTable.signatures ?? []) {
    const ids = group.ids.filter((id) => !remappedTail.has(id));
    if (ids.length) filteredSignatures.push({ ...group, ids });
  }
  if (legacy19AffineDrawSlots.length) {
    filteredSignatures.push({
      ids: legacy19AffineDrawSlots,
      fields: {
        argumentWords: 12,
        parameters: structuredClone(NATIVE_SEMANTICS.main[257].signature.parameters.slice(0, 12)),
        result: { kind: 'void', description: 'void' },
        controlCodes: [2],
        resultWritten: false,
      },
    });
  }
  const tailOverrideSlots = [696, 697, 698, 699, 700, 701, 702, 703].filter((id) => id < mainCount);
  const wordParam = (name, description) => ({
    name,
    description,
    type: { kind: 'integer', bits: 32, signed: false },
  });
  const outWordParam = (name, description) => ({
    name,
    description,
    type: {
      kind: 'pointer',
      addressSpace: 'vm',
      direction: 'out',
      target: { kind: 'integer', bits: 32, signed: true },
    },
  });
  const tailSigDefs = {
    696: { argumentWords: 0, parameters: [] },
    697: { argumentWords: 0, parameters: [] },
    698: { argumentWords: 0, parameters: [] },
    699: {
      argumentWords: 2,
      parameters: [wordParam('task', 'Plane task ID'), wordParam('value', 'Plane command word')],
    },
    700: {
      argumentWords: 4,
      parameters: [
        outWordParam('left', 'Drawing rectangle left'),
        outWordParam('top', 'Drawing rectangle top'),
        outWordParam('width', 'Drawing rectangle width'),
        outWordParam('height', 'Drawing rectangle height'),
      ],
    },
    701: {
      argumentWords: 4,
      parameters: [
        wordParam('x', 'Movie X'),
        wordParam('y', 'Movie Y'),
        wordParam('width', 'Movie width'),
        wordParam('height', 'Movie height'),
      ],
    },
    702: {
      argumentWords: 2,
      parameters: [wordParam('task', 'Plane task ID'), wordParam('value', 'Plane command word')],
    },
    703: {
      argumentWords: 4,
      parameters: [
        wordParam('x', 'Target X'),
        wordParam('y', 'Target Y'),
        wordParam('frames', 'Warp frame count'),
        wordParam('force', 'Nonzero bypasses auto-cursor preference'),
      ],
    },
  };
  for (const id of tailOverrideSlots)
    filteredSignatures.push({
      ids: [id],
      fields: {
        ...tailSigDefs[id],
        result: { kind: 'void', description: 'void' },
        controlCodes: [2],
        resultWritten: false,
      },
    });

  const unreviewed = { ...engine23.unreviewed };
  delete unreviewed['capabilities.windowBaseAccelerators'];
  const hasDatabaseTail = mainCount >= 876;
  if (hasDatabaseTail) delete unreviewed['database.nullExportPolicy'];
  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    capabilities: {
      ...engine23.capabilities,
      windowBaseAccelerators: true,
    },
    ...(hasDatabaseTail
      ? {
          database: {
            ...engine23.database,
            nullExportPolicy: 'reject-unwritten',
            nullImportPolicy: 'reject-unwritten',
          },
        }
      : {}),
    unreviewed,
    text: {
      ...engine23.text,
      cp932TaskKind: 47,
      remainingTaskKinds: [47],
      layoutModes: engine23.text.layoutModes.filter(
        (mode) => !['vpcolor', 'weight'].includes(mode),
      ),
      resourceMessages: {
        ...engine23.text.resourceMessages,
        first: { cp932: textCp932First, nv: null, utf8: null },
        ...(cp932RemainingIsComplete ? { cp932RemainingIsComplete: true } : {}),
      },
    },
    configuration: {
      ...engine23.configuration,
      blockSizes,
      systemVoiceRows,
      systemVoiceQueryWordIndex,
      defaults: {
        ...engine23.configuration.defaults,
        message: [
          ...engine23.configuration.defaults.message.slice(0, 9),
          ...engine23.configuration.defaults.message.slice(10, 14),
        ],
      },
    },
    graphics: {
      ...engine23.graphics,
      drawCompactPacket: true,
      drawDefaultOffsetZero: true,
    },
    motion: {
      ...engine23.motion,
      compactStateBytes: 0x8c,
    },
    movie: {
      ...engine23.movie,
      singleton: true,
    },
    particle: {
      ...engine23.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine23.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundLastMessage,
      delegateFrom: soundLastMessage + 1,
    },
    fes: {
      ...engine23.fes,
      restoreEventContext: false,
      controlResources: {
        ...engine23.fes.controlResources,
        kinds: [40, 42],
      },
      definitionTypes: engine23.fes.definitionTypes.filter((type) => !missingDefs.has(type)),
      commonHeads: {
        ...engine23.fes.commonHeads,
        shared: commonShared,
        count: commonShared.length,
        reviewedBindings: [
          'engine23-common-wait-frame-reference',
          'engine23-common-resetactive-null',
        ],
      },
    },
    messages: {
      ...engine23.messages,
      taskDumpWrapper: 33,
      legacyTailSlots: true,
      scriptNotifications,
      root: {
        ...engine23.messages.root,
        soundReset: soundFirstMessage + 15,
      },
      channels: {
        ...engine23.messages.channels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ ...toMessage(175 - soundShift, soundShift), kinds: [12] }],
          canonical: [{ ...toMessage(175, -soundShift), kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[13, 23, 24, 29].map((id) => toMessage(id, -1)),
            { ...toMessage(262, areaOffset), kinds: [0] },
          ],
          canonical: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[12, 22, 23, 28].map((id) => toMessage(id, 1)),
            { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0] },
          ],
        },
        control: {
          unmapped: 'reject',
          raw: [
            { min: 353, max: 358, offset: controlOffset, kinds: [40] },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(canonical, raw - canonical),
              kinds: [40],
            })),
            {
              min: 359 + controlOffset,
              max: 365 + controlOffset,
              offset: -controlOffset,
              kinds: [42],
            },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(raw, canonical - raw),
              kinds: [42],
            })),
          ],
          canonical: [
            {
              min: 353 + controlOffset,
              max: 358 + controlOffset,
              offset: -controlOffset,
              kinds: [40],
            },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(raw, canonical - raw),
              kinds: [40],
            })),
            { min: 359, max: 365, offset: controlOffset, kinds: [42] },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(canonical, raw - canonical),
              kinds: [42],
            })),
          ],
        },
        screen: {
          unmapped: 'reject',
          raw: [
            { ...toMessage(389, screenPrimaryOffset), kinds: [0, 39] },
            { min: 377, max: 388, offset: screenPrimaryOffset },
            ...[516, 517, 518, 519, 520, 521, 522].map((id) => toMessage(id, screenMosaicOffset)),
          ],
          canonical: [
            { ...toMessage(389 + screenPrimaryOffset, -screenPrimaryOffset), kinds: [0, 39] },
            {
              min: 377 + screenPrimaryOffset,
              max: 388 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
            ...[516, 517, 518, 519, 520, 521, 522].map((id) =>
              toMessage(id + screenMosaicOffset, -screenMosaicOffset),
            ),
          ],
        },
        planeMesh: {
          unmapped: 'reject',
          raw: [{ ...toMessage(83, -6), kinds: [2] }],
          canonical: [{ ...toMessage(77, 6), kinds: [2] }],
        },
        area: {
          unmapped: 'reject',
          raw: [
            ...[257, 258, 259, 261, 263, 264, 273, 274].map((id) => toMessage(id, areaOffset)),
            { ...toMessage(260, areaOffset), kinds: [26, 27] },
            { ...toMessage(262, areaOffset), kinds: [0, 26, 27] },
            { ...toMessage(275, areaOffset), kinds: [27] },
          ],
          canonical: [
            ...[257, 258, 259, 261, 263, 264, 273, 274].map((id) =>
              toMessage(id + areaOffset, -areaOffset),
            ),
            { ...toMessage(260 + areaOffset, -areaOffset), kinds: [26, 27] },
            { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0, 26, 27] },
            { ...toMessage(275 + areaOffset, -areaOffset), kinds: [27] },
          ],
        },
        sound: {
          unmapped: 'reject',
          canonical: [
            toMessage(19),
            toMessage(20, 1),
            ...[1, 2, 3, 15, 16].map((id) => toMessage(id)),
            toMessage(21, 1),
            ...soundMessages.map((id) => toMessage(id, soundShift)),
          ],
          raw: [
            ...[1, 2, 3, 15, 16].map((id) => toMessage(id)),
            toMessage(22, -1),
            ...soundMessages.map(toSound),
          ],
        },
        fesSound: {
          unmapped: 'reject',
          raw: fesSoundOffsets.map((delta) => toSound(soundFirstMessage + delta)),
        },
      },
    },
    tables: {
      ...engine23.tables,
      main: {
        ...mainTable,
        signatures: filteredSignatures,
        ...(cp932RemainingIsComplete
          ? {
              evidence: [
                ...(mainTable.evidence ?? []).flatMap((group) => {
                  const ids = group.ids.filter((id) => id !== 616);
                  return ids.length ? [{ ...group, ids }] : [];
                }),
                {
                  ids: [616],
                  value: `Own ${engineVersion} Main616 forwards kind47 raw${textCp932First + 5}: the receiver negates its parsed pending-glyph count to a completion boolean, without parsing pending source. Empty/finished/cleared records return 1; undrawn records return 0.`,
                },
              ],
            }
          : {}),
      },
    },
  };
}

const LEGACY_251_DEF_TYPES = [
  'BASE',
  'CIMAGE',
  'IMAGE',
  'CPLANE',
  'PLANE',
  'VIEW',
  'BUTTON',
  'DRAW',
  'WIPE',
  'SOUND',
  'SNDTABLE',
  'PANEL',
  'SAVEPANEL',
  'SCROLL',
  'SLIDER',
  'BGTABLE',
  'CHTABLE',
];

const LEGACY_252_DEF_TYPES = [
  'BASE',
  'CIMAGE',
  'IMAGE',
  'CPLANE',
  'PLANE',
  'VIEW',
  'BUTTON',
  'DRAW',
  'WIPE',
  'SOUND',
  'SNDTABLE',
  'PANEL',
  'SAVEPANEL',
  'SCROLL',
  'SLIDER',
  'BGTABLE',
  'BGTABLE2',
  'CHTABLE',
  'CHTABLE2',
];

const LEGACY_VIEW3D_MAIN_SLOTS = [
  543, 544, 545, 546, 547, 548, 549, 550, 551, 552, 553, 554, 555, 556, 559, 560, 561, 562, 563,
  573, 574, 575, 576, 578, 579, 580, 581,
];

const LEGACY_NETWORK_MAIN_SLOTS = Array.from({ length: 23 }, (_, i) => 169 + i);

function buildLegacySoundChannels({
  soundFirstMessage,
  soundLastMessage,
  fesSoundOffsets,
  cursorVisibility = 21,
  includeBaseConfig = true,
}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const soundShift = 179 - soundFirstMessage;
  const toSound = (id) => toMessage(id + soundShift, -soundShift);
  const count = soundLastMessage - soundFirstMessage + 1;
  const soundMessages = Array.from({ length: count }, (_, i) => soundFirstMessage + i).filter(
    (id) => id !== soundFirstMessage + 20,
  );
  const baseIds = includeBaseConfig ? [1, 2, 3, 15, 16, 18] : [1, 2, 3, 15, 16];
  return {
    sound: {
      unmapped: 'reject',
      canonical: [
        toMessage(19),
        toMessage(20, 1),
        ...baseIds.map((id) => toMessage(id)),
        toMessage(cursorVisibility, 22 - cursorVisibility),
        ...soundMessages.map((id) => toMessage(id, soundShift)),
      ],
      raw: [
        ...baseIds.map((id) => toMessage(id)),
        toMessage(22, cursorVisibility - 22),
        ...soundMessages.map(toSound),
      ],
    },
    fesSound: {
      unmapped: 'reject',
      raw: fesSoundOffsets.map((delta) => toSound(soundFirstMessage + delta)),
    },
  };
}

function buildLegacyControlChannel(scrollOffset, sliderOffset) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const controlInput = [
    [5, 6],
    [8, 9],
    [9, 10],
    [57, 64],
  ];
  return {
    unmapped: 'reject',
    raw: [
      { min: 353, max: 358, offset: scrollOffset, kinds: [40] },
      ...controlInput.map(([raw, canonical]) => ({
        ...toMessage(canonical, raw - canonical),
        kinds: [40],
      })),
      {
        min: 359 + sliderOffset,
        max: 365 + sliderOffset,
        offset: -sliderOffset,
        kinds: [41],
      },
      ...controlInput.map(([raw, canonical]) => ({
        ...toMessage(raw, canonical - raw),
        kinds: [41],
      })),
    ],
    canonical: [
      {
        min: 353 + scrollOffset,
        max: 358 + scrollOffset,
        offset: -scrollOffset,
        kinds: [40],
      },
      ...controlInput.map(([raw, canonical]) => ({
        ...toMessage(raw, canonical - raw),
        kinds: [40],
      })),
      { min: 359, max: 365, offset: sliderOffset, kinds: [41] },
      ...controlInput.map(([raw, canonical]) => ({
        ...toMessage(canonical, raw - canonical),
        kinds: [41],
      })),
    ],
  };
}

function buildLegacyAreaChannel(areaOffset) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  return {
    unmapped: 'reject',
    raw: [
      ...[257, 258, 259, 261, 263, 264, 273, 274].map((id) => toMessage(id, areaOffset)),
      { ...toMessage(260, areaOffset), kinds: [26, 27] },
      { ...toMessage(262, areaOffset), kinds: [0, 26, 27] },
      { ...toMessage(275, areaOffset), kinds: [27] },
    ],
    canonical: [
      ...[257, 258, 259, 261, 263, 264, 273, 274].map((id) =>
        toMessage(id + areaOffset, -areaOffset),
      ),
      { ...toMessage(260 + areaOffset, -areaOffset), kinds: [26, 27] },
      { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0, 26, 27] },
      { ...toMessage(275 + areaOffset, -areaOffset), kinds: [27] },
    ],
  };
}

function promoteLegacyView3DSlots(mainTable, engineVersion, mainCount) {
  const v3dSlots = LEGACY_VIEW3D_MAIN_SLOTS.filter((id) => id < mainCount);
  let next = promoteMainSlots(
    mainTable,
    v3dSlots,
    `Legacy ${engineVersion} kcTask3DView (kind 42) native handlers.`,
    { status: 'recovered', preserveObservedArgumentWords: true },
  );
  if (v3dSlots.includes(549)) {
    next = {
      ...next,
      signatures: [
        ...(next.signatures ?? []),
        {
          ids: [549],
          fields: {
            argumentWords: 1,
            controlCodes: [1],
            parameters: [
              {
                name: 'task',
                description: 'handle task',
                type: { handleKind: 'unknown', kind: 'handle', ownership: 'unknown' },
              },
            ],
            result: { bits: 32, description: 'u32', kind: 'integer', signed: false },
            resultWritten: true,
            review: 'reviewed',
          },
        },
      ],
    };
  }
  return next;
}

function deriveLegacy252ABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  genericCount = 43,
  blockSizes,
  systemVoiceRows = 32,
  systemVoiceQueryWordIndex = -1892,
  particleTaskMessageStart,
  soundFirstMessage,
  areaOffset,
  screenPrimaryOffset,
  scriptNotifications,
  textCp932First,
  cp932RemainingIsComplete = false,
  rootStart = 27,
  tilePlaneCommand = 39,
  movieInputQuery = 29,
  hasView3d = false,
  view3dBase = null,
  hasChangeWP = false,
}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 31;
  const scrollOffset = screenPrimaryOffset + 13;
  const sliderOffset = scrollOffset - 1;
  const fesSoundOffsets = [0, 2, 3, 5, 6, 7, 10, 26, 30, 31];
  const soundChannels = buildLegacySoundChannels({
    soundFirstMessage,
    soundLastMessage,
    fesSoundOffsets,
  });

  let mainTable = sliceMainTable(engine23.tables.main, mainCount);
  const netSlots = LEGACY_NETWORK_MAIN_SLOTS.filter((id) => id < mainCount);
  if (netSlots.length) {
    mainTable = promoteMainSlots(mainTable, netSlots, null, {
      status: 'unknown',
      preserveObservedArgumentWords: true,
    });
  }
  if (hasView3d) {
    mainTable = promoteLegacyView3DSlots(mainTable, engineVersion, mainCount);
  }
  mainTable = promoteMainSlots(
    mainTable,
    [457].filter((id) => id < mainCount),
    `Legacy ${engineVersion} Main457 opens the native configuration dialog (WM_USER+0x65).`,
    { status: 'recovered', preserveObservedArgumentWords: true },
  );
  if (hasChangeWP) {
    const wpSlots = [600, 601].filter((id) => id < mainCount);
    if (wpSlots.length) {
      mainTable = promoteMainSlots(
        mainTable,
        wpSlots,
        `Legacy ${engineVersion} Main600/601 dispatch kcTaskChangeWP (kind 43) wallpaper commands.`,
        { status: 'recovered', preserveObservedArgumentWords: true },
      );
    }
  }
  const affineSlots = [626, 627].filter((id) => id < mainCount);
  if (affineSlots.length) {
    const affineAliases = Object.fromEntries(affineSlots.map((id) => [id, id === 626 ? 257 : 259]));
    mainTable = promoteMainSlots(
      mainTable,
      affineSlots,
      `Legacy ${engineVersion} Main626/627 pack 12-word affine bitmap transform packets (mode=1).`,
      { status: 'recovered', canonicalAliases: affineAliases, preserveObservedArgumentWords: true },
    );
    mainTable = {
      ...mainTable,
      signatures: [
        ...(mainTable.signatures ?? []),
        {
          ids: affineSlots,
          fields: {
            argumentWords: 12,
            parameters: structuredClone(
              NATIVE_SEMANTICS.main[257].signature.parameters.slice(0, 12),
            ),
            result: { kind: 'void', description: 'void' },
            controlCodes: [2],
            resultWritten: false,
          },
        },
      ],
    };
  }
  if (cp932RemainingIsComplete && mainCount > 616) {
    mainTable = {
      ...mainTable,
      evidence: [
        ...(mainTable.evidence ?? []).flatMap((group) => {
          const ids = group.ids.filter((id) => id !== 616);
          return ids.length ? [{ ...group, ids }] : [];
        }),
        {
          ids: [616],
          value: `Legacy ${engineVersion} Main616 forwards kind45 raw${textCp932First + 5}: returns 1 when pending glyph count is zero, 0 otherwise.`,
        },
      ],
    };
  }

  const unreviewed = { ...engine23.unreviewed };
  delete unreviewed['capabilities.windowBaseAccelerators'];
  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    capabilities: {
      ...engine23.capabilities,
      windowBaseAccelerators: true,
      view3dTask: hasView3d,
    },
    unreviewed,
    globalFile: { ...engine23.globalFile, growthBytes: 0x80000 },
    text: {
      ...engine23.text,
      cp932TaskKind: 45,
      remainingTaskKinds: [45],
      configurationLayout: {
        fontBytes: 64,
        fontCount: 2,
        styleBytes: 20,
        keyNameBytes: 32,
        keyRows: 64,
        keyStride: 16,
        bytes: 3220,
        encoding: 'CP932',
      },
      layoutModes: engine23.text.layoutModes.filter(
        (mode) => !['vpcolor', 'weight'].includes(mode),
      ),
      resourceMessages: {
        ...engine23.text.resourceMessages,
        first: { cp932: textCp932First, nv: null, utf8: null },
        cp932RetainsImageFontBuffer: true,
        ...(cp932RemainingIsComplete ? { cp932RemainingIsComplete: true } : {}),
      },
    },
    configuration: {
      ...engine23.configuration,
      blockSizes,
      systemVoiceRows,
      systemVoiceQueryWordIndex: systemVoiceQueryWordIndex ?? -1892,
      defaults: {
        ...engine23.configuration.defaults,
        message: [2, 2, 0, 15, 5, 1, 1, 1],
        effect: [0, 1, 1, 1, 5, 0],
        window: [0xffffffff, 1, 1],
        rawVolumePercent: 100,
      },
    },
    graphics: {
      ...engine23.graphics,
      drawCompactPacket: true,
      drawCompactVisibleLast: true,
      drawDefaultOffsetZero: true,
      bitmapBlurPreservesBase: true,
      drawEnablePendingPolicy: 'rising-edge',
    },
    motion: {
      ...engine23.motion,
      compactStateBytes: 0x8c,
    },
    movie: {
      ...engine23.movie,
      singleton: true,
    },
    particle: {
      ...engine23.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine23.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundLastMessage,
      delegateFrom: soundLastMessage + 1,
      msADPCMUsesNativePCM: true,
      msADPCMFullDataChunk: true,
    },
    startup: Object.fromEntries(
      Object.entries(engine23.startup).filter(([key]) => key !== 'loosePath'),
    ),
    fes: {
      ...engine23.fes,
      restoreEventContext: false,
      imageOriginFromOffset: true,
      buttonLockFreezesRegion: true,
      controlResources: {
        ...engine23.fes.controlResources,
        kinds: [40, 41],
        sliderTaskKind: 41,
      },
      definitionTypes: [...LEGACY_252_DEF_TYPES],
      commonHeads: {
        shared: [...LEGACY_252_COMMON_HEADS],
        additions: [],
        count: LEGACY_252_COMMON_HEADS.length,
        complete: true,
        comparison: 'byte-exact-cstring',
        reviewedBindings: [
          'engine23-common-wait-frame-reference',
          'engine23-common-resetactive-null',
        ],
      },
    },
    messages: {
      ...engine23.messages,
      scriptNotifications,
      mesListTaskKind: 44,
      changeWPTaskKind: hasChangeWP ? 43 : null,
      ...(hasView3d ? { view3dBase: view3dBase ?? 315 } : {}),
      root: {
        start: rootStart,
        captionWide: false,
        soundReset: soundFirstMessage + 15,
      },
      movieInput: {
        query: movieInputQuery,
        gate: 143,
      },
      tilePlaneCommand,
      channels: {
        ...engine23.messages.channels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ ...toMessage(175 - soundShift, soundShift), kinds: [12] }],
          canonical: [{ ...toMessage(175, -soundShift), kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[13, 23, 24, 29].map((id) => toMessage(id, -1)),
            { ...toMessage(262, areaOffset), kinds: [0] },
          ],
          canonical: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[12, 22, 23, 28].map((id) => toMessage(id, 1)),
            { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0] },
          ],
        },
        control: buildLegacyControlChannel(scrollOffset, sliderOffset),
        screen: {
          unmapped: 'reject',
          raw: [
            { ...toMessage(389, screenPrimaryOffset), kinds: [0, 39] },
            { min: 377, max: 388, offset: screenPrimaryOffset },
          ],
          canonical: [
            { ...toMessage(389 + screenPrimaryOffset, -screenPrimaryOffset), kinds: [0, 39] },
            {
              min: 377 + screenPrimaryOffset,
              max: 388 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
          ],
        },
        planeMesh: {
          unmapped: 'reject',
          raw: [{ ...toMessage(83, -8), kinds: [2] }],
          canonical: [{ ...toMessage(75, 8), kinds: [2] }],
        },
        area: buildLegacyAreaChannel(areaOffset),
        ...soundChannels,
      },
    },
    tables: {
      ...engine23.tables,
      main: mainTable,
      generic: sliceTable(engine23.tables.generic, genericCount),
    },
  };
}

function deriveLegacy251ABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  genericCount = 43,
  blockSizes,
  systemVoiceRows = 32,
  particleTaskMessageStart,
  soundFirstMessage,
  areaOffset,
  screenPrimaryOffset,
  scriptNotifications,
  rootStart = 27,
  tilePlaneCommand = 39,
  movieInputQuery = 29,
  hasLegacyAnm = true,
  hasView3d = false,
  view3dBase = null,
}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 23;
  const scrollOffset = screenPrimaryOffset + 14;
  const sliderOffset = scrollOffset - 1;
  const fesSoundOffsets = [0, 2, 3, 5, 6, 7, 10];
  const soundChannels = buildLegacySoundChannels({
    soundFirstMessage,
    soundLastMessage,
    fesSoundOffsets,
  });

  let mainTable = sliceMainTable(engine23.tables.main, mainCount);
  const netSlots = LEGACY_NETWORK_MAIN_SLOTS.filter((id) => id < mainCount);
  if (netSlots.length) {
    mainTable = promoteMainSlots(mainTable, netSlots, null, {
      status: 'unknown',
      preserveObservedArgumentWords: true,
    });
  }
  if (hasLegacyAnm) {
    const anmSlots = [429, 432, 439, 464].filter((id) => id < mainCount);
    if (anmSlots.length) {
      mainTable = promoteMainSlots(
        mainTable,
        anmSlots,
        `Legacy ${engineVersion} kcTaskImageList legacy .anm animation slots.`,
        { status: 'recovered', preserveObservedArgumentWords: true },
      );
    }
  }
  mainTable = promoteMainSlots(
    mainTable,
    [457].filter((id) => id < mainCount),
    `Legacy ${engineVersion} Main457 opens the native configuration dialog (WM_USER+0x65).`,
    { status: 'recovered', preserveObservedArgumentWords: true },
  );
  if (hasView3d) {
    mainTable = promoteLegacyView3DSlots(mainTable, engineVersion, mainCount);
  }

  const unreviewed = { ...engine23.unreviewed };
  delete unreviewed['capabilities.windowBaseAccelerators'];
  const config = { ...engine23.configuration };
  delete config.systemVoiceQueryWordIndex;
  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    capabilities: {
      ...engine23.capabilities,
      windowBaseAccelerators: true,
      view3dTask: hasView3d,
    },
    unreviewed,
    globalFile: { ...engine23.globalFile, growthBytes: 0x80000 },
    text: {
      ...engine23.text,
      cp932TaskKind: null,
      remainingTaskKinds: [],
      legacyGlyphPixelOrigin: true,
      configurationLayout: {
        fontBytes: 64,
        fontCount: 1,
        styleBytes: 16,
        keyNameBytes: 32,
        keyRows: 64,
        keyStride: 16,
        bytes: 3152,
        encoding: 'CP932',
      },
      layoutModes: engine23.text.layoutModes.filter(
        (mode) => !['vpcolor', 'weight'].includes(mode),
      ),
      resourceMessages: {
        ...engine23.text.resourceMessages,
        first: { cp932: null, nv: null, utf8: null },
      },
    },
    configuration: {
      ...config,
      blockSizes,
      systemVoiceRows,
      defaults: {
        ...engine23.configuration.defaults,
        message: [2, 2, 0, 15, 5, 1, 1, 1],
        effect: [0, 1, 1, 1, 5, 0],
        window: [0xffffffff, 1, 1],
        rawVolumePercent: 100,
        rawVolumes: [100, 80, 90, 100, 40],
        voiceRecords: {
          flat: true,
          count: 32,
          firstByte: 16,
          stride: 4,
          enabled: 1,
          masterPercent: 100,
          group: 100,
          playWhenNamed: true,
        },
      },
    },
    graphics: {
      ...engine23.graphics,
      drawCompactPacket: true,
      drawCompactVisibleLast: true,
      drawDefaultOffsetZero: true,
      bitmapBlurPreservesBase: true,
      drawEnablePendingPolicy: 'rising-edge',
    },
    motion: {
      ...engine23.motion,
      compactStateBytes: 0x8c,
    },
    movie: {
      ...engine23.movie,
      singleton: true,
    },
    particle: {
      ...engine23.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine23.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundLastMessage,
      delegateFrom: soundLastMessage + 1,
      loadCategoryRange: [19, 48],
      msADPCMUsesNativePCM: true,
      msADPCMFullDataChunk: true,
    },
    fes: {
      ...engine23.fes,
      restoreEventContext: false,
      imageOriginFromOffset: true,
      buttonLockFreezesRegion: true,
      controlResources: {
        ...engine23.fes.controlResources,
        kinds: [40, 41],
        sliderTaskKind: 41,
      },
      definitionTypes: [...LEGACY_251_DEF_TYPES],
      commonHeads: {
        shared: [...LEGACY_251_COMMON_HEADS],
        additions: [],
        count: LEGACY_251_COMMON_HEADS.length,
        complete: true,
        comparison: 'byte-exact-cstring',
        reviewedBindings: ['engine23-common-wait-frame-reference'],
      },
    },
    startup: {
      ...engine23.startup,
      loosePath: 'startup.ini',
      format: 'ini',
    },
    messages: {
      ...engine23.messages,
      scriptNotifications,
      mesListTaskKind: 43,
      changeWPTaskKind: null,
      ...(hasView3d ? { view3dBase: view3dBase ?? 300 } : {}),
      root: {
        start: rootStart,
        captionWide: false,
        soundReset: soundFirstMessage + 15,
      },
      movieInput: {
        query: movieInputQuery,
        gate: 143,
      },
      tilePlaneCommand,
      channels: {
        ...engine23.messages.channels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ ...toMessage(175 - soundShift, soundShift), kinds: [12] }],
          canonical: [{ ...toMessage(175, -soundShift), kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[13, 23, 24, 29].map((id) => toMessage(id, -1)),
            { ...toMessage(262, areaOffset), kinds: [0] },
          ],
          canonical: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[12, 22, 23, 28].map((id) => toMessage(id, 1)),
            { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0] },
          ],
        },
        control: buildLegacyControlChannel(scrollOffset, sliderOffset),
        screen: {
          unmapped: 'reject',
          raw: [
            { ...toMessage(389, screenPrimaryOffset), kinds: [0, 39] },
            { min: 377, max: 388, offset: screenPrimaryOffset },
          ],
          canonical: [
            { ...toMessage(389 + screenPrimaryOffset, -screenPrimaryOffset), kinds: [0, 39] },
            {
              min: 377 + screenPrimaryOffset,
              max: 388 + screenPrimaryOffset,
              offset: -screenPrimaryOffset,
            },
          ],
        },
        planeMesh: {
          unmapped: 'reject',
          raw: [{ ...toMessage(83, -8), kinds: [2] }],
          canonical: [{ ...toMessage(75, 8), kinds: [2] }],
        },
        area: buildLegacyAreaChannel(areaOffset),
        ...soundChannels,
      },
    },
    tables: {
      ...engine23.tables,
      main: mainTable,
      generic: sliceTable(engine23.tables.generic, genericCount),
    },
  };
}

function deriveLegacy23ABI({
  engineVersion,
  profile,
  executableSha256,
  mainCount,
  genericCount = 43,
  blockSizes,
  particleTaskMessageStart,
  soundFirstMessage,
  areaOffset,
  rootStart = 22,
  tilePlaneCommand = 33,
  movieInputQuery = 24,
  hasLegacyMain2 = true,
  hasLegacyAnm = true,
  main98ControlCode = 2,
}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 19;
  const soundChannels = buildLegacySoundChannels({
    soundFirstMessage,
    soundLastMessage,
    fesSoundOffsets: [],
    includeBaseConfig: false,
  });

  let mainTable = sliceMainTable(engine23.tables.main, mainCount);
  const netSlots = LEGACY_NETWORK_MAIN_SLOTS.filter((id) => id < mainCount);
  if (netSlots.length) {
    mainTable = promoteMainSlots(mainTable, netSlots, null, {
      status: 'unknown',
      preserveObservedArgumentWords: true,
    });
  }
  if (hasLegacyMain2) {
    mainTable = promoteMainSlots(
      mainTable,
      [2],
      `Legacy ${engineVersion} Main2 registers category archive/extension table entries.`,
      { status: 'recovered', preserveObservedArgumentWords: true },
    );
  }
  if (hasLegacyAnm) {
    const anmSlots = [429, 432, 439].filter((id) => id < mainCount);
    if (anmSlots.length) {
      mainTable = promoteMainSlots(
        mainTable,
        anmSlots,
        `Legacy ${engineVersion} kcTaskImageList legacy .anm animation slots.`,
        { status: 'recovered', preserveObservedArgumentWords: true },
      );
    }
  }
  const extraSignatures = [];
  if (main98ControlCode === 2 && mainCount > 98) {
    extraSignatures.push({
      ids: [98],
      fields: { controlCodes: [2], resultWritten: false },
    });
  }
  if (mainCount > 277) {
    extraSignatures.push({
      ids: [277],
      fields: { controlCodes: [1, 2], resultWritten: null },
    });
  }
  if (extraSignatures.length) {
    const overridden = new Set(extraSignatures.flatMap((group) => group.ids));
    mainTable = {
      ...mainTable,
      signatures: [
        ...(mainTable.signatures ?? []).flatMap((group) => {
          const ids = group.ids.filter((id) => !overridden.has(id));
          return ids.length ? [{ ...group, ids }] : [];
        }),
        ...extraSignatures,
      ],
    };
  }

  const unreviewed = { ...engine23.unreviewed };
  delete unreviewed['capabilities.windowBaseAccelerators'];
  const config = { ...engine23.configuration };
  delete config.systemVoiceQueryWordIndex;
  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    capabilities: {
      ...engine23.capabilities,
      windowBaseAccelerators: true,
      view3dTask: false,
    },
    unreviewed,
    globalFile: { ...engine23.globalFile, growthBytes: 0x80000 },
    stringBank: {
      ...engine23.stringBank,
      hitReturnsControl2: true,
    },
    task: {
      ...engine23.task,
      createForwardsContext: false,
    },
    text: {
      ...engine23.text,
      cp932TaskKind: null,
      remainingTaskKinds: [],
      legacyGlyphPixelOrigin: true,
      configurationLayout: {
        fontBytes: 64,
        fontCount: 1,
        styleBytes: 12,
        keyNameBytes: 32,
        keyRows: 32,
        keyStride: 16,
        bytes: 1612,
        encoding: 'CP932',
      },
      layoutModes: engine23.text.layoutModes.filter(
        (mode) => !['vpcolor', 'weight'].includes(mode),
      ),
      resourceMessages: {
        ...engine23.text.resourceMessages,
        first: { cp932: null, nv: null, utf8: null },
      },
    },
    configuration: {
      ...config,
      blockSizes,
      systemVoiceRows: 0,
      defaults: {
        ...engine23.configuration.defaults,
        message: [2, 2, 0, 15, 5, 1, 1, 1],
        effect: [0, 1, 1, 1, 5, 0],
        window: [0xffffffff, 0, 1],
        rawVolumePercent: 100,
        rawVolumes: [100, 80, 90, 100, 40],
        voiceRecords: {
          flat: true,
          count: 32,
          firstByte: 16,
          stride: 4,
          enabled: 1,
          masterPercent: 100,
          group: 100,
          playWhenNamed: true,
        },
      },
    },
    graphics: {
      ...engine23.graphics,
      drawCompactPacket: true,
      drawCompactVisibleLast: true,
      drawDefaultOffsetZero: true,
      drawEnablePendingPolicy: 'rising-edge',
      planeButtonStateControlCode: main98ControlCode,
    },
    motion: {
      ...engine23.motion,
      compactStateBytes: 0x8c,
      persistenceArgumentsReadFrame: true,
      zeroWidthRotationReadsStack: true,
    },
    movie: {
      ...engine23.movie,
      singleton: true,
    },
    particle: {
      ...engine23.particle,
      taskMessageStart: particleTaskMessageStart,
    },
    sound: {
      ...engine23.sound,
      firstMessage: soundFirstMessage,
      lastMessage: soundLastMessage,
      delegateFrom: soundLastMessage + 1,
      loadCategoryRange: [8, 32],
      msADPCMUsesNativePCM: true,
      msADPCMFullDataChunk: true,
    },
    fes: {
      ...engine23.fes,
      restoreEventContext: false,
      controlResources: {
        ...engine23.fes.controlResources,
        kinds: [],
      },
      definitionTypes: [],
      commonHeads: {
        shared: [],
        additions: [],
        count: 0,
        complete: true,
        comparison: 'byte-exact-cstring',
        reviewedBindings: [],
      },
    },
    startup: {
      ...engine23.startup,
      loosePath: 'startup.ini',
      format: 'ini',
    },
    layouts: {
      ...engine23.layouts,
      motionCheckpoint: {
        size: 1072,
        group: 36,
        registers: 40,
        nameBytes: 32,
        wide: false,
        hasDelay: false,
      },
    },
    messages: {
      ...engine23.messages,
      scriptNotifications: null,
      mesListTaskKind: null,
      changeWPTaskKind: null,
      root: {
        start: rootStart,
        captionWide: false,
        soundReset: soundFirstMessage + 15,
      },
      movieInput: {
        query: movieInputQuery,
        gate: 143,
      },
      tilePlaneCommand,
      channels: {
        ...engine23.messages.channels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ ...toMessage(175 - soundShift, soundShift), kinds: [12] }],
          canonical: [{ ...toMessage(175, -soundShift), kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[13, 23, 24, 29].map((id) => toMessage(id, -1)),
            { ...toMessage(262, areaOffset), kinds: [0] },
          ],
          canonical: [
            ...[1, 2, 3].map((id) => toMessage(id)),
            ...[12, 22, 23, 28].map((id) => toMessage(id, 1)),
            { ...toMessage(262 + areaOffset, -areaOffset), kinds: [0] },
          ],
        },
        control: { unmapped: 'reject', raw: [], canonical: [] },
        screen: { unmapped: 'reject', raw: [], canonical: [] },
        area: buildLegacyAreaChannel(areaOffset),
        ...soundChannels,
      },
    },
    tables: {
      ...engine23.tables,
      main: mainTable,
      generic: sliceTable(engine23.tables.generic, genericCount),
    },
  };
}

const rawABISpecs = [
  [engine73.profile, engine73.engineVersion, () => engine73],
  [engine74.profile, engine74.engineVersion, () => engine74],
  [engine74Amakano.profile, engine74Amakano.engineVersion, () => engine74Amakano],
  [engine76.profile, engine76.engineVersion, () => engine76],
  [engine80.profile, engine80.engineVersion, () => engine80],
  [engine90.profile, engine90.engineVersion, () => engine90],
  [engine92.profile, engine92.engineVersion, () => engine92],
  [engine92Amakano2Plus.profile, engine92Amakano2Plus.engineVersion, () => engine92Amakano2Plus],
  [engine63.profile, engine63.engineVersion, () => engine63],
  [engine67.profile, engine67.engineVersion, () => engine67],
  [engine68.profile, engine68.engineVersion, () => engine68],
  [engine58.profile, engine58.engineVersion, () => engine58],
  [engine39.profile, engine39.engineVersion, () => engine39],
  [engine37.profile, engine37.engineVersion, () => engine37],
  [engine23.profile, engine23.engineVersion, () => engine23],
  [
    'utatemeguri-engine-2.5.3.19',
    '2.5.3.19',
    () =>
      deriveEngine19ABI({
        cp932RemainingIsComplete: true,
        dead3DViewReservedSlots: [544, 545, 546, 553, 559, 562, 563, 573, 574],
      }),
  ],
];

const resolvedABICache = new Map(),
  abiGettersByVersion = new Map(),
  abisContainer = {};
for (const [profile, engineVersion, factory] of rawABISpecs) {
  const get = () => {
    let resolved = resolvedABICache.get(profile);
    if (!resolved) {
      resolved = freeze(resolveABI(factory()));
      resolvedABICache.set(profile, resolved);
    }
    return resolved;
  };
  if (!abiGettersByVersion.has(engineVersion)) abiGettersByVersion.set(engineVersion, get);
  Object.defineProperty(abisContainer, profile, {
    enumerable: true,
    configurable: false,
    get,
  });
}

/** @type {NativeABIRegistry} */
export const NATIVE_ABIS = Object.freeze(abisContainer);

/**
 * @param {string} version
 * @returns {NativeABI | null}
 */
export function nativeABIByVersion(version) {
  return abiGettersByVersion.get(version)?.() ?? null;
}

const dynamicABIs = new Map();
/** @type {Map<string, NativeABIObservationOrigin>} */
const dynamicABIObservations = new Map();

/** @param {string} profile */
export function runtimeNativeABIObservation(profile) {
  return dynamicABIObservations.get(profile) ?? null;
}

/**
 * @returns {void}
 */
export function clearDynamicABIs() {
  dynamicABIs.clear();
  dynamicABIObservations.clear();
}

function engineVersionAtLeast(version, minimum) {
  const actual = version.split('.').map(Number);
  const target = minimum.split('.').map(Number);
  for (let i = 0; i < Math.max(actual.length, target.length); i++) {
    const diff = (actual[i] ?? 0) - (target[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return true;
}

function dynamicProfileName(engineVersion, executableSha256) {
  const tag =
    typeof executableSha256 === 'string' && executableSha256.length >= 8
      ? executableSha256.slice(0, 8)
      : 'derived';
  return `dynamic-engine-${engineVersion}-${tag}`;
}

/**
 * Refine only a proved scalar after the caller has verified the complete version
 * structure. All existing resolved tables, messages and capabilities stay owned
 * by that version contract; this is not an executable admission path.
 * @param {NativeABI} base
 * @param {{ executableSha256: string; anchors: import('../../../types/abi.d.ts').RuntimeNativeAnchors | null; structure: { mainCount: number; blockSizes: readonly number[] } }} facts
 * @returns {NativeABI}
 */
export function refineVerifiedNativeABI(base, { executableSha256, anchors, structure }) {
  const growth = anchors?.wrapperEvidence?.globalFileGrowthBytes,
    needGrowth = growth === 0x80000 && base.globalFile?.growthBytes !== growth,
    observedCompositeWideBase = anchors?.wrapperEvidence?.compositeWideBase,
    needCompositeWideBase =
      typeof observedCompositeWideBase === 'boolean' &&
      Boolean(base.graphics?.compositeWideBase) !== observedCompositeWideBase,
    observedBitmapBlurPreservesBase = anchors?.wrapperEvidence?.bitmapBlurPreservesBase,
    needBitmapBlurPreservesBase =
      typeof observedBitmapBlurPreservesBase === 'boolean' &&
      Boolean(base.graphics?.bitmapBlurPreservesBase) !== observedBitmapBlurPreservesBase,
    observedHeaderTokens = anchors?.midEmote?.emoteProgramHeaderTokens,
    needHeaderTokens =
      (observedHeaderTokens === 2 || observedHeaderTokens === 3) &&
      base.plugins?.emoteDriver === 'native' &&
      (base.plugins?.emoteProgramHeaderTokens ?? 2) !== observedHeaderTokens;
  if (
    (!needGrowth && !needCompositeWideBase && !needBitmapBlurPreservesBase && !needHeaderTokens) ||
    !/^[a-f0-9]{64}$/.test(executableSha256) ||
    !structure ||
    structure.mainCount > base.tables.main.count ||
    structure.blockSizes.length !== base.configuration.blockSizes.length ||
    structure.blockSizes.some((size, index) => size !== base.configuration.blockSizes[index])
  )
    return base;
  const profile = dynamicProfileName(base.engineVersion, executableSha256) + '-verified',
    existing = dynamicABIs.get(profile);
  if (existing) return existing;
  const resolved = freeze(
    validateABI({
      ...base,
      profile,
      executableSha256,
      ...(needGrowth ? { globalFile: { ...base.globalFile, growthBytes: growth } } : {}),
      ...(needCompositeWideBase || needBitmapBlurPreservesBase
        ? {
            graphics: {
              ...base.graphics,
              ...(needCompositeWideBase ? { compositeWideBase: observedCompositeWideBase } : {}),
              ...(needBitmapBlurPreservesBase
                ? { bitmapBlurPreservesBase: observedBitmapBlurPreservesBase }
                : {}),
            },
          }
        : {}),
      ...(needHeaderTokens
        ? { plugins: { ...base.plugins, emoteProgramHeaderTokens: observedHeaderTokens } }
        : {}),
    }),
  );
  dynamicABIs.set(profile, resolved);
  dynamicABIObservations.set(profile, {
    route: 'structural',
    executableSha256,
    templateProfile: base.profile,
    structure: structuredClone(structure),
    anchors: structuredClone(anchors),
  });
  return resolved;
}

function deriveModernBandDeltas(anchors) {
  const zero = { soundDelta: 0, midDelta: 0, mosaicDelta: 0 };
  if (!anchors) return zero;
  const {
    soundFirst,
    drawEnable,
    particleTaskMessageStart,
    controlFirst,
    scriptNotifications,
    textCp932First,
    screenMosaicFirst,
  } = anchors;
  const midDeltas = [];
  if (drawEnable != null) midDeltas.push(drawEnable - 286);
  if (particleTaskMessageStart != null) midDeltas.push(particleTaskMessageStart - 314);
  if (controlFirst != null) midDeltas.push(controlFirst - 377);
  if (textCp932First != null) midDeltas.push(textCp932First - 449);
  if (scriptNotifications != null) {
    if (
      scriptNotifications[571] !== scriptNotifications[570] + 3 ||
      scriptNotifications[572] !== scriptNotifications[570] + 2
    )
      return zero;
    midDeltas.push(scriptNotifications[570] - 442);
  }
  // Require at least 3 corroborated mid-band anchors agreeing on one exact delta,
  // so an uncorroborated or conflicting single anchor remains flagged as a conflict.
  if (midDeltas.length < 3) return zero;
  const midDelta = midDeltas[0];
  if (midDelta < 0 || midDelta > 20 || midDeltas.some((d) => d !== midDelta)) return zero;

  let soundDelta = 0;
  if (soundFirst != null) {
    const candidate = soundFirst - 181;
    if (candidate < 0 || candidate > midDelta) return zero;
    soundDelta = candidate;
  }

  let mosaicDelta = 0;
  if (screenMosaicFirst != null) {
    const candidate = screenMosaicFirst - 507;
    if (candidate >= midDelta && candidate <= midDelta + 16) mosaicDelta = candidate;
  }

  return { soundDelta, midDelta, mosaicDelta };
}

/**
 * @param {DeriveRuntimeNativeABIInput} input
 * @returns {NativeABI | null}
 */
export function deriveRuntimeNativeABI({ engineVersion, executableSha256, anchors }) {
  if (
    typeof engineVersion !== 'string' ||
    !/^2\.(?:3|4|5|6)\.\d+\.\d+$/.test(engineVersion) ||
    typeof executableSha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(executableSha256) ||
    !anchors ||
    !Array.isArray(anchors.blockSizes) ||
    anchors.blockSizes.length !== 4
  )
    return null;

  const profile = dynamicProfileName(engineVersion, executableSha256);
  const existing = dynamicABIs.get(profile);
  if (existing) return existing;

  const {
    mainCount,
    genericCount = 45,
    blockSizes,
    systemVoiceRows,
    systemVoiceQueryWordIndex,
    features,
    soundFirst,
    drawEnable,
    particleTaskMessageStart,
    controlFirst,
    scriptNotifications,
    textCp932First,
    screenMosaicFirst,
    hasUtf8FromCP932At1063,
  } = anchors;

  if (!Number.isInteger(mainCount) || mainCount < 400 || mainCount > 2048 || blockSizes[3] !== 12)
    return null;

  const soundFirstMessage = soundFirst !== null ? soundFirst - 2 : null;
  const areaOffset = drawEnable !== null ? drawEnable - 286 : null;
  const controlOffset = controlFirst !== null ? controlFirst - 377 : null;
  const screenPrimaryOffset = controlOffset;
  const screenMosaicOffset = screenMosaicFirst !== null ? screenMosaicFirst - 507 : null;
  const hasMessageOffsets =
    soundFirstMessage !== null &&
    areaOffset !== null &&
    particleTaskMessageStart !== null &&
    controlOffset !== null &&
    screenMosaicOffset !== null &&
    textCp932First !== null &&
    scriptNotifications !== null;

  let candidate = null,
    templateProfile = null;

  // Family 1: Modern UTF-8 (2.6.1.76+)
  if (
    features.string8 &&
    blockSizes[0] >= 5628 &&
    blockSizes[1] >= 72 &&
    blockSizes[2] >= 32 &&
    mainCount >= 1000 &&
    mainCount <= 1600 &&
    (systemVoiceRows === null || systemVoiceRows === 48) &&
    (soundFirst === null || (soundFirst >= 180 && soundFirst <= 190)) &&
    (drawEnable === null || (drawEnable >= 284 && drawEnable <= 310)) &&
    (controlFirst === null || (controlFirst >= 375 && controlFirst <= 405)) &&
    (textCp932First === null || (textCp932First >= 447 && textCp932First <= 480))
  ) {
    templateProfile = engine76.profile;
    const { soundDelta, midDelta, mosaicDelta } = deriveModernBandDeltas(anchors);
    candidate = deriveModernABI(engine76, {
      soundDelta,
      midDelta,
      mosaicDelta,
      textToSpeech: anchors.textToSpeech === true,
      compositeWideBase: anchors.wrapperEvidence?.compositeWideBase === true,
      utf8MessageBox: engineVersionAtLeast(engineVersion, '2.6.1.90'),
      utf8CrBreaksLine: mainCount >= 1065 || engineVersionAtLeast(engineVersion, '2.6.1.80'),
      emoteProgramHeaderTokens: anchors.midEmote?.emoteProgramHeaderTokens ?? null,
      ...(mainCount >= 1083 || features.tips
        ? { definitionTypes: FES_OBJECT_DEFINITION_ORDER_92 }
        : {}),
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      blockSizes,
      extraDeclared: [
        ...(mainCount >= 1062 ? modernEmodefExtraDeclared : []),
        ...(mainCount >= 1063 ? modernLanguagePlaceholderExtraDeclared : []),
        ...(hasUtf8FromCP932At1063 ? modernUtf8ExtraDeclared : []),
        ...(mainCount >= 1065 ? modernSceneExtraTextDeclared : []),
        ...(mainCount >= 1070 ? modernCameraExtraDeclared : []),
        ...(mainCount >= 1079 ? modernUseSceneSkipExtraDeclared : []),
        ...(mainCount >= 1080 ? modernLanguageSelectionExtraDeclared : []),
        ...(mainCount >= 1083 ? modernDisplayLogExtraDeclared : []),
        ...(mainCount >= 1086 ? modernMovieControlExtraDeclared : []),
        ...(mainCount >= 1087 ? modernDatabaseReloadExtraDeclared : []),
      ],
      cameraMessages:
        mainCount >= 1070
          ? mainCount >= 1085
            ? engine92CameraMessages
            : engine90CameraMessages
          : null,
    });
  }
  // Family 2: Modern CP932 / SDK-4.01 (2.6.1.72..76 CP932, including uniform message shifts)
  else if (
    !features.string8 &&
    blockSizes[0] >= 5628 &&
    blockSizes[1] === 60 &&
    blockSizes[2] >= 28 &&
    (systemVoiceRows === null || systemVoiceRows === 48) &&
    drawEnable !== null &&
    drawEnable >= 281 &&
    drawEnable <= 283 &&
    (soundFirst === null || soundFirst === 179 + (drawEnable - 281)) &&
    (particleTaskMessageStart === null || particleTaskMessageStart === 309 + (drawEnable - 281)) &&
    controlFirst === 372 + (drawEnable - 281) &&
    (scriptNotifications === null || scriptNotifications[570] === 437 + (drawEnable - 281)) &&
    (textCp932First === null || textCp932First === 444 + (drawEnable - 281)) &&
    (screenMosaicFirst === null || screenMosaicFirst === 481 + (drawEnable - 281)) &&
    mainCount >= 980 &&
    mainCount <= 1150
  ) {
    templateProfile = engine74.profile;
    const nativeEmote = anchors.midEmote?.nativeEmote ?? null;
    const hasNativeEmote =
      nativeEmote !== null &&
      (nativeEmote.linkage === 'dll' || nativeEmote.linkage === 'static') &&
      Array.isArray(nativeEmote.mainSlots) &&
      nativeEmote.mainSlots.length >= 28;
    const jsSlots = [974, 975, 976, 1006].filter((id) => id < mainCount);
    const reservedJs =
      jsSlots.length > 0 &&
      jsSlots.every((id) => anchors.midEmote?.reservedMainSlots?.includes(id));
    const hasEffekseer = features.effekseer === true && mainCount >= 1018;
    candidate = deriveModernABI(engine74, {
      windowDirectClose: engine74.messages.windowDirectClose,
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      blockSizes,
      messageShift: drawEnable - 281,
      systemVoiceQueryWordIndex,
      ...(!engineVersionAtLeast(engineVersion, '2.6.1.71')
        ? { drawEnablePendingPolicy: 'rising-edge', drawPendingCopiesWholeBitmap: true }
        : {}),
      ...(!engineVersionAtLeast(engineVersion, '2.6.1.74')
        ? { imageCoordModeUsesLocalPosition: false }
        : {}),
      ...(hasNativeEmote
        ? {
            emoteDriver: 'native',
            requiredRenderer: true,
            emoteProgramHeaderTokens: anchors.midEmote?.emoteProgramHeaderTokens ?? null,
            emoteFes: nativeEmote.fesM2 === true,
            emoteMainSlots: nativeEmote.mainSlots,
          }
        : {}),
      ...(reservedJs
        ? {
            embeddedJavaScript: false,
            reservedMainSlots: jsSlots,
          }
        : {}),
      ...(hasEffekseer
        ? {
            recordQueues: true,
            effekseerTask: true,
            extraDeclared: [...modernRecordQueueExtraDeclared, ...modernEffekseerExtraDeclared],
          }
        : {}),
    });
  }
  // Family 3: Mid-era FreeType 60-byte (2.6.1.63..71)
  else if (
    !features.string8 &&
    blockSizes[0] === 5628 &&
    blockSizes[1] === 60 &&
    blockSizes[2] === 28 &&
    features.freeType &&
    (systemVoiceRows === null || systemVoiceRows === 48) &&
    hasMessageOffsets &&
    mainCount >= 900 &&
    mainCount <= 1050 &&
    soundFirstMessage >= 170 &&
    soundFirstMessage <= 178
  ) {
    templateProfile = soundFirstMessage <= 173 ? engine63.profile : engine67.profile;
    candidate =
      soundFirstMessage <= 173
        ? deriveEngine63FamilyABI({
            engineVersion,
            profile,
            executableSha256,
            mainCount,
            systemVoiceQueryWordIndex,
            particleTaskMessageStart,
            soundFirstMessage,
            areaOffset,
            controlOffset,
            screenPrimaryOffset,
            screenMosaicOffset,
            scriptNotifications,
            textCp932First,
            activeFes: anchors.midEmote?.activeFes ?? false,
          })
        : (() => {
            const screenEffectExtra =
              anchors.midEmote?.screenEffectExtraBase === 390 + screenPrimaryOffset;
            const scenePathSlots = (
              anchors.midEmote?.canonicalScenePathSlots ??
              (anchors.midEmote?.canonicalScenePaths ? [979, 981, 982, 993] : [])
            ).filter((id) => id < mainCount);
            const emoteMainSlots = [
              ...new Set([
                ...(anchors.midEmote?.driver ? [906, 907, 908, 909, 921, 925] : []),
                ...(anchors.midEmote?.driver
                  ? (anchors.midEmote.mainSlots ?? []).filter((id) => id >= 910 && id <= 933)
                  : []),
                ...(anchors.midEmote?.soundQueries ? [938, 939, 942, 943, 944, 946] : []),
              ]),
            ].sort((a, b) => a - b);
            const aliasedMainSlots = {
              ...(anchors.midEmote?.soundQueries ? { 949: 950, 953: 954, 954: 956 } : {}),
              ...Object.fromEntries(
                (anchors.midEmote?.soundQuerySlots ?? []).map((id) => [id, id]),
              ),
              ...Object.fromEntries(
                (anchors.midEmote?.soundEffectiveVolumeSlots ?? [])
                  .filter((id) => id < mainCount)
                  .map((id) => [id, id]),
              ),
              ...(screenEffectExtra
                ? { 967: 967, 968: 968, 969: 969, 970: 970, 971: 971, 972: 972 }
                : {}),
              ...(anchors.midEmote?.scriptReplacements ? { 1002: 1002 } : {}),
              ...(anchors.midEmote?.soundFilenameIdentities ? { 1000: 1000, 1001: 1001 } : {}),
              ...(anchors.midEmote?.sceneCheckpoints ? { 991: 991, 992: 992, 994: 994 } : {}),
              ...(anchors.midEmote?.canonicalHistory ? { 977: 977, 978: 978, 980: 980 } : {}),
              ...Object.fromEntries(scenePathSlots.map((id) => [id, id])),
              ...(anchors.midEmote?.planeEffect ? { 988: 988, 989: 989 } : {}),
              ...(anchors.midEmote?.globalFileRemoveFile ? { 990: 990 } : {}),
              ...(anchors.midEmote?.soundQueries && anchors.midEmote.soundKeyQueries?.includes(955)
                ? { 955: 957 }
                : {}),
              ...(anchors.midEmote?.soundQueries && anchors.midEmote.soundKeyQueries?.includes(958)
                ? { 958: 960 }
                : {}),
              ...(anchors.midEmote?.soundQueries && anchors.midEmote.soundKeyQueries?.includes(960)
                ? { 960: 963 }
                : {}),
              ...(anchors.midEmote?.driver && anchors.midEmote?.voiceSelector ? { 961: 965 } : {}),
              ...(anchors.midEmote?.driver && anchors.midEmote.mainSlots?.includes(962)
                ? { 962: 966 }
                : {}),
              ...(anchors.midEmote?.pathIndex ? { 971: 982 } : {}),
              ...(anchors.midEmote?.history ? { 966: 977, 967: 978, 969: 980 } : {}),
            };
            const claimed = new Set([
              ...emoteMainSlots,
              ...Object.keys(aliasedMainSlots).map(Number),
            ]);
            const reservedMainSlots = (anchors.midEmote?.reservedMainSlots ?? [])
              .filter((id) => id < mainCount && !claimed.has(id))
              .sort((a, b) => a - b);
            return deriveEngine67FamilyABI({
              engineVersion,
              profile,
              executableSha256,
              mainCount,
              systemVoiceQueryWordIndex,
              particleTaskMessageStart,
              soundFirstMessage,
              areaOffset,
              controlOffset,
              screenPrimaryOffset,
              screenMosaicOffset,
              scriptNotifications,
              textCp932First,
              controlKinds: [40, 41, 42],
              ...(anchors.midEmote?.driver
                ? {
                    emoteDriver: 'native',
                    requiredRenderer: true,
                    emoteProgramHeaderTokens: anchors.midEmote?.emoteProgramHeaderTokens ?? null,
                    emoteFes: true,
                    applicationServices: [
                      'startup-sound',
                      'textures',
                      'title',
                      'm2',
                      'root-script',
                    ],
                  }
                : {}),
              emoteMainSlots,
              ...(anchors.midEmote?.driver && anchors.midEmote.soundLevels
                ? { m2LevelArrayMessage: 209 }
                : {}),
              aliasedMainSlots,
              ...(reservedMainSlots.length ? { reservedMainSlots } : {}),
              activeFes: anchors.midEmote?.activeFes ?? false,
              includeSoundConfigEx: Boolean(features.soundConfigEx),
              extraCommonHeads: anchors.midEmote?.extraCommonHeads ?? null,
              sceneHistory: Boolean(
                anchors.midEmote?.history || anchors.midEmote?.canonicalHistory,
              ),
              headerCGLists: anchors.midEmote?.headerCGLists ?? false,
              modernHistoryRecords: anchors.midEmote?.modernHistoryRecords ?? false,
              sceneCheckpoints: anchors.midEmote?.sceneCheckpoints ?? false,
              sceneCheckpointsTwoArgs: anchors.midEmote?.sceneCheckpointsTwoArgs ?? false,
              soundFilenameIdentities: anchors.midEmote?.soundFilenameIdentities ?? false,
              screenEffectExtra,
              planeEffect: anchors.midEmote?.planeEffect ?? false,
            });
          })();
  }
  // Family 4: Legacy 56-byte (2.6.1.23..62)
  else if (
    !features.string8 &&
    [2856, 4264, 5628].includes(blockSizes[0]) &&
    blockSizes[1] === 56 &&
    blockSizes[2] === 28 &&
    hasMessageOffsets
  ) {
    const voiceRecords =
      blockSizes[0] === 5628
        ? { ...engine63.configuration.defaults.voiceRecords }
        : {
            count: blockSizes[0] === 4264 ? 48 : 32,
            firstByte: 20,
            stride: 88,
            enabled: 1,
            masterPercent: 100,
            group: 100,
          };
    if (systemVoiceRows !== null && systemVoiceRows !== voiceRecords.count) return null;
    if (
      soundFirstMessage >= 160 &&
      soundFirstMessage <= 166 &&
      blockSizes[0] === 2856 &&
      mainCount >= 760 &&
      mainCount <= 890
    ) {
      templateProfile = engine23.profile;
      candidate = deriveEngine23FamilyABI({
        engineVersion,
        profile,
        executableSha256,
        mainCount,
        systemVoiceQueryWordIndex,
        particleTaskMessageStart,
        soundFirstMessage,
        areaOffset,
        screenPrimaryOffset,
        screenMosaicOffset,
        scriptNotifications,
        textCp932First,
        legacy23DisplayLogLimitSlot: anchors.legacy23DisplayLogLimitSlot ?? null,
        earlyTextTaskKind47: anchors.earlyTextTaskKind47 === true,
        cp932RemainingIsComplete: anchors.wrapperEvidence?.cp932RemainingIsComplete === true,
      });
    } else if (
      soundFirstMessage >= 167 &&
      soundFirstMessage <= 172 &&
      mainCount >= 860 &&
      mainCount <= 980
    ) {
      templateProfile = engine63.profile;
      const includeM2Plane = Boolean(features.m2Plane);
      const includeRedirectHeads = Boolean(features.redirectHeads);
      const soundLastMessage = soundFirstMessage + (includeM2Plane ? 38 : 33);
      const vtableMinor = Number(engineVersion.split('.')[3]) || 0;
      const nativeEmote = anchors.midEmote?.nativeEmote ?? null;
      const hasNativeEmote =
        nativeEmote !== null &&
        (nativeEmote.linkage === 'dll' || nativeEmote.linkage === 'static') &&
        Array.isArray(nativeEmote.mainSlots) &&
        nativeEmote.mainSlots.length >= 28;
      candidate = deriveLegacy63ABI({
        engineVersion,
        profile,
        executableSha256,
        mainCount,
        vtableMinor,
        blockSizes,
        systemVoiceRows: voiceRecords.count,
        systemVoiceQueryWordIndex:
          systemVoiceQueryWordIndex ?? engine39.configuration.systemVoiceQueryWordIndex,
        voiceRecords,
        particleTaskMessageStart,
        soundFirstMessage,
        soundLastMessage,
        areaOffset,
        controlOffset,
        screenPrimaryOffset,
        screenMosaicOffset,
        scriptNotifications,
        textResourceMessages: {
          first: {
            nv: textCp932First + (includeM2Plane ? 18 : 17),
            cp932: textCp932First,
            utf8: null,
          },
          maxOperation: includeM2Plane ? 17 : 16,
        },
        includeM2Plane,
        includeRedirectHeads,
        activeFes: anchors.midEmote?.activeFes ?? false,
        ...(hasNativeEmote
          ? {
              emoteDriver: 'native',
              requiredRenderer: true,
              emoteProgramHeaderTokens: anchors.midEmote?.emoteProgramHeaderTokens ?? null,
              emoteFes: nativeEmote.fesM2 === true,
              emoteMainSlots: nativeEmote.mainSlots,
              m2LevelArrayMessage:
                typeof nativeEmote.levelArrayMessage === 'number' &&
                nativeEmote.levelArrayMessage <= soundLastMessage
                  ? nativeEmote.levelArrayMessage
                  : null,
              applicationServices: ['startup-sound', 'textures', 'title', 'm2', 'root-script'],
            }
          : {}),
      });
    }
  }
  // Family 5: Legacy 52-byte (2.5.x)
  else if (
    !features.string8 &&
    engineVersion.startsWith('2.5.') &&
    blockSizes[0] === 2856 &&
    blockSizes[1] === 52 &&
    blockSizes[2] === 28 &&
    hasMessageOffsets &&
    mainCount >= 650 &&
    mainCount <= 760 &&
    soundFirstMessage >= 158 &&
    soundFirstMessage <= 166
  ) {
    templateProfile = 'utatemeguri-engine-2.5.3.19';
    if (systemVoiceRows !== null && systemVoiceRows !== 32) return null;
    candidate = deriveEngine19ABI({
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      blockSizes,
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex:
        systemVoiceQueryWordIndex ??
        NATIVE_ABIS['utatemeguri-engine-2.5.3.19'].configuration.systemVoiceQueryWordIndex,
      particleTaskMessageStart,
      soundFirstMessage,
      areaOffset,
      screenPrimaryOffset,
      screenMosaicOffset,
      scriptNotifications,
      textCp932First,
      cp932RemainingIsComplete: anchors.wrapperEvidence?.cp932RemainingIsComplete === true,
    });
  }
  // Family 6: Legacy 2.5.2.x (2856/32/24/12, 43-slot Generic, startup.xml)
  else if (
    !features.string8 &&
    genericCount === 43 &&
    blockSizes[0] === 2856 &&
    blockSizes[1] === 32 &&
    blockSizes[2] === 24 &&
    soundFirstMessage !== null &&
    areaOffset !== null &&
    particleTaskMessageStart !== null &&
    screenPrimaryOffset !== null &&
    scriptNotifications !== null &&
    textCp932First !== null &&
    mainCount >= 610 &&
    mainCount <= 660
  ) {
    templateProfile = engine23.profile;
    if (systemVoiceRows !== null && systemVoiceRows !== 32) return null;
    candidate = deriveLegacy252ABI({
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      genericCount,
      blockSizes,
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: systemVoiceQueryWordIndex ?? -1892,
      particleTaskMessageStart,
      soundFirstMessage,
      areaOffset,
      screenPrimaryOffset,
      scriptNotifications,
      textCp932First,
      cp932RemainingIsComplete: anchors.wrapperEvidence?.cp932RemainingIsComplete === true,
      rootStart: anchors.rootStart ?? 27,
      tilePlaneCommand: anchors.tilePlaneCommand ?? 39,
      movieInputQuery: anchors.movieInputQuery ?? 29,
      hasView3d: Boolean(anchors.hasView3d),
      view3dBase: anchors.view3dBase ?? null,
      hasChangeWP: Boolean(anchors.hasChangeWP),
    });
  }
  // Family 7: Legacy 2.5.1.x (1320/32/24/12, 43-slot Generic, startup.ini)
  else if (
    !features.string8 &&
    genericCount === 43 &&
    blockSizes[0] === 1320 &&
    blockSizes[1] === 32 &&
    blockSizes[2] === 24 &&
    soundFirstMessage !== null &&
    areaOffset !== null &&
    particleTaskMessageStart !== null &&
    screenPrimaryOffset !== null &&
    scriptNotifications !== null &&
    mainCount >= 550 &&
    mainCount <= 610
  ) {
    templateProfile = engine23.profile;
    if (systemVoiceRows !== null && systemVoiceRows !== 32) return null;
    candidate = deriveLegacy251ABI({
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      genericCount,
      blockSizes,
      systemVoiceRows: 32,
      particleTaskMessageStart,
      soundFirstMessage,
      areaOffset,
      screenPrimaryOffset,
      scriptNotifications,
      rootStart: anchors.rootStart ?? 27,
      tilePlaneCommand: anchors.tilePlaneCommand ?? 39,
      movieInputQuery: anchors.movieInputQuery ?? 29,
      hasLegacyAnm: anchors.hasLegacyAnm !== false,
      hasView3d: Boolean(anchors.hasView3d),
      view3dBase: anchors.view3dBase ?? null,
    });
  }
  // Family 8: Legacy 2.3.x (1172/32/24/12, 43-slot Generic, startup.ini, no FES)
  else if (
    !features.string8 &&
    genericCount === 43 &&
    blockSizes[0] === 1172 &&
    blockSizes[1] === 32 &&
    blockSizes[2] === 24 &&
    soundFirstMessage !== null &&
    areaOffset !== null &&
    particleTaskMessageStart !== null &&
    mainCount >= 400 &&
    mainCount <= 520
  ) {
    templateProfile = engine23.profile;
    candidate = deriveLegacy23ABI({
      engineVersion,
      profile,
      executableSha256,
      mainCount,
      genericCount,
      blockSizes,
      particleTaskMessageStart,
      soundFirstMessage,
      areaOffset,
      rootStart: anchors.rootStart ?? 22,
      tilePlaneCommand: anchors.tilePlaneCommand ?? 33,
      movieInputQuery: anchors.movieInputQuery ?? 24,
      hasLegacyMain2: anchors.hasLegacyMain2 !== false,
      hasLegacyAnm: anchors.hasLegacyAnm !== false,
      main98ControlCode: anchors.main98ControlCode ?? 2,
    });
  }

  if (!candidate) return null;
  if (anchors.wrapperEvidence?.globalFileGrowthBytes === 0x80000)
    candidate = { ...candidate, globalFile: { ...candidate.globalFile, growthBytes: 0x80000 } };
  if (typeof anchors.wrapperEvidence?.bitmapBlurPreservesBase === 'boolean')
    candidate = {
      ...candidate,
      graphics: {
        ...candidate.graphics,
        bitmapBlurPreservesBase: anchors.wrapperEvidence.bitmapBlurPreservesBase,
      },
    };
  let resolved;
  try {
    resolved = freeze(resolveABI(candidate));
  } catch {
    return null;
  }
  dynamicABIs.set(profile, resolved);
  dynamicABIObservations.set(profile, {
    route: 'dynamic',
    executableSha256,
    templateProfile,
    anchors: structuredClone(anchors),
  });
  return resolved;
}

/**
 * @param {string} profile
 * @returns {NativeABI}
 */
export function nativeABI(profile) {
  const abi = Object.hasOwn(NATIVE_ABIS, profile) ? NATIVE_ABIS[profile] : dynamicABIs.get(profile);
  if (!abi)
    throw new Error(
      `Unregistered CatSystem2 ABI ${profile}; provide reviewed per-version ABI data`,
    );
  return abi;
}

/**
 * @param {string} profile
 * @param {Uint8Array} bytes
 * @returns {FESCommonHeadLookupResult}
 */
export function nativeFESCommonHead(profile, bytes) {
  return lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytes);
}

/**
 * @param {string} version
 * @returns {NativeABI}
 */
export function abiForEngineVersion(version) {
  const abi =
    nativeABIByVersion(version) ??
    [...dynamicABIs.values()].find((candidate) => candidate.engineVersion === version);
  if (!abi)
    throw new Error(
      `Unregistered CatSystem2 engine ${version}; provide reviewed per-version ABI data`,
    );
  return abi;
}

function validateConfiguration(abi) {
  const { text, configuration } = abi,
    unit = text?.settingsCharacterBytes,
    layout = text?.configurationLayout,
    keyRows = layout?.keyRows === undefined ? 80 : layout.keyRows,
    fontCount = layout?.fontCount === undefined ? 2 : layout.fontCount,
    styleBytes = layout?.styleBytes === undefined ? 24 : layout.styleBytes,
    voice = configuration?.defaults?.voiceRecords,
    flatVoice =
      voice?.flat === true && voice?.firstByte === 16 && voice?.stride === 4 && voice?.count === 32,
    compactVoice =
      !flatVoice &&
      voice?.firstByte === 20 &&
      voice?.stride === 88 &&
      [32, 48].includes(voice.count),
    blockSizes = configuration?.blockSizes,
    compactMessageBytes = [32, 52, 56].includes(blockSizes?.[1]) ? blockSizes[1] : null,
    compactMessage = compactMessageBytes !== null,
    legacyEffect = compactMessageBytes === 32,
    word = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff,
    minimumBlocks = [
      flatVoice ? 1172 : compactVoice ? (voice.count === 32 ? 2856 : 4264) : 5628,
      compactMessageBytes ?? 60,
      legacyEffect ? 24 : 28,
      12,
    ];
  const validBlock0 = flatVoice
    ? blockSizes?.[0] === 1172 || blockSizes?.[0] === 1320
    : compactMessage
      ? blockSizes?.[0] === minimumBlocks[0]
      : blockSizes?.[0] >= minimumBlocks[0];
  if (
    ![1, 2].includes(unit) ||
    ![1, 2].includes(fontCount) ||
    ![12, 16, 20, 24].includes(styleBytes) ||
    ![32, 64, 80].includes(keyRows) ||
    !layout ||
    !['fontBytes', 'keyNameBytes', 'keyStride', 'bytes'].every(
      (name) => word(layout[name]) && layout[name] > 0,
    ) ||
    layout.encoding !== (unit === 1 ? 'CP932' : 'UTF-16LE') ||
    layout.fontBytes % unit !== 0 ||
    layout.keyNameBytes % unit !== 0 ||
    layout.keyStride % 4 !== 0 ||
    (keyRows === 32
      ? unit !== 1 || configuration?.keyHide !== false || layout.keyStride !== 16
      : keyRows === 64
        ? unit !== 1 || configuration?.keyHide !== false || ![16, 28].includes(layout.keyStride)
        : layout.keyStride < (configuration?.keyHide ? 40 : unit === 1 ? 28 : 36) ||
          (unit === 1 &&
            !configuration?.keyHide &&
            layout.keyStride !== 28 &&
            layout.keyStride < 36)) ||
    layout.bytes !==
      layout.fontBytes * fontCount +
        styleBytes +
        keyRows * (layout.keyNameBytes + layout.keyStride) ||
    (!flatVoice && voice?.firstByte !== 20) ||
    (!flatVoice && !compactVoice && (voice.count !== 48 || voice.stride !== 116)) ||
    (Object.hasOwn(voice, 'playWhenNamed') && typeof voice.playWhenNamed !== 'boolean') ||
    (Object.hasOwn(configuration, 'systemVoiceRows') &&
      ![0, 32, 48].includes(configuration.systemVoiceRows)) ||
    ((flatVoice || compactVoice) && !compactMessage) ||
    !Array.isArray(blockSizes) ||
    blockSizes.length !== 4 ||
    !validBlock0 ||
    blockSizes.some(
      (size, index) =>
        !word(size) ||
        size % 4 !== 0 ||
        (index > 0 &&
          (compactMessage ? size !== minimumBlocks[index] : size < minimumBlocks[index])),
    )
  )
    throw new Error(`Invalid ABI behavior data ${abi.id}: canonical configuration layout`);
  return compactMessageBytes ? compactMessageBytes / 4 : 15;
}

function behaviorAt(abi, path) {
  return path.split('.').reduce((value, name) => value?.[name], abi);
}

function validateUnreviewed(abi) {
  if (abi.unreviewed === undefined) return;
  if (!abi.unreviewed || Object.getPrototypeOf(abi.unreviewed) !== Object.prototype)
    throw new Error(`Invalid ABI behavior data ${abi.id}: unreviewed map`);
  for (const [path, reason] of Object.entries(abi.unreviewed))
    if (
      !/^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*$/.test(path) ||
      typeof reason !== 'string' ||
      !reason.length ||
      behaviorAt(abi, path) !== null
    )
      throw new Error(`Invalid ABI behavior data ${abi.id}: unreviewed ${path}`);
}

// An explicit unknown is data, not a false capability or a modern default.
// Consumers use this accessor at the real operation; metadata remains plain data.
/**
 * @param {string} profile
 * @param {string} path
 * @returns {unknown}
 */
export function nativeABIBehavior(profile, path) {
  const abi = nativeABI(profile),
    value = behaviorAt(abi, path);
  if (value === undefined || Object.hasOwn(abi.unreviewed ?? {}, path))
    throw new Error(`Unreviewed ABI behavior ${profile}/${path}`);
  return value;
}

function validateBehavior(abi) {
  const messageWords = validateConfiguration(abi);
  validateUnreviewed(abi);
  const defaults = abi.configuration.defaults,
    word = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
  const effectWords = abi.configuration.blockSizes[2] === 24 ? 6 : 7;
  if (
    !defaults ||
    typeof defaults.font !== 'string' ||
    typeof defaults.title !== 'string' ||
    ![
      ['message', messageWords],
      ['effect', effectWords],
      ['window', 3],
    ].every(
      ([name, count]) =>
        Array.isArray(defaults[name]) &&
        defaults[name].length === count &&
        defaults[name].every(word),
    ) ||
    !word(defaults.contVoice) ||
    !word(defaults.rawVolumePercent) ||
    !['enabled', 'masterPercent', 'group'].every((name) => word(defaults.voiceRecords[name])) ||
    !Array.isArray(abi.sound.legacyTypes) ||
    !abi.sound.legacyTypes.length ||
    abi.sound.legacyTypes.length !== new Set(abi.sound.legacyTypes).size ||
    abi.sound.legacyTypes.some((name) => typeof name !== 'string' || !/^[a-z]+$/.test(name)) ||
    !abi.sound.legacyVolumeAliases ||
    Object.values(abi.sound.legacyVolumeAliases).some(
      (value) => !Number.isInteger(value) || value < 0 || value > 2,
    ) ||
    !['ascii-byte-directory', 'cp932-pair-directory'].includes(
      abi.sound.filenamePolicy?.classification,
    ) ||
    !['wide', 'standard'].includes(abi.sound.filenamePolicy?.pairs)
  )
    throw new Error(`Invalid ABI normal configuration defaults ${abi.id}`);
  const filename = abi.sound.filenamePolicy;
  if (
    filename.classification === 'cp932-pair-directory' &&
    (filename.maximumBytes !== 255 ||
      !['wide', 'standard'].includes(filename.pairs) ||
      filename.caseFold !== 'c-locale-ascii' ||
      filename.lastSeparatorZero !== 'retain-name' ||
      filename.extensionScan !== 'raw-backwards' ||
      filename.headComparison !== 'raw-byte-prefix' ||
      filename.directoryComparison !== 'c-locale-bytewise')
  )
    throw new Error(`Invalid ABI normal filename policy ${abi.id}`);
  if (
    Object.hasOwn(abi.sound, 'sameIdAllowsUnconfiguredSoundTree') &&
    typeof abi.sound.sameIdAllowsUnconfiguredSoundTree !== 'boolean'
  )
    throw new Error(`Invalid ABI Sound same-ID policy ${abi.id}`);
  if (
    Object.hasOwn(abi.sound, 'loopPointEndPolicy') &&
    !['strict-order', 'allow-unordered'].includes(abi.sound.loopPointEndPolicy)
  )
    throw new Error(`Invalid ABI Sound loop-point end policy ${abi.id}`);
  if (Object.hasOwn(abi.sound, 'loadMessageFormat') && abi.sound.loadMessageFormat !== 'filename')
    throw new Error(`Invalid ABI Sound load message format ${abi.id}`);
  if (
    Object.hasOwn(abi.configuration, 'sceneSkip') &&
    typeof abi.configuration.sceneSkip !== 'boolean'
  )
    throw new Error(`Invalid ABI scene-skip policy ${abi.id}`);
  if (
    Object.hasOwn(abi.configuration, 'saveIncludesSoundPreferences') &&
    typeof abi.configuration.saveIncludesSoundPreferences !== 'boolean'
  )
    throw new Error(`Invalid ABI preference sound-save policy ${abi.id}`);
  if (
    Object.hasOwn(abi.scene ?? {}, 'pruneCheckpointsTwoArgs') &&
    typeof abi.scene.pruneCheckpointsTwoArgs !== 'boolean'
  )
    throw new Error(`Invalid ABI scene checkpoint prune policy ${abi.id}`);
  if (
    Object.hasOwn(abi.configuration, 'systemVoiceIncludesPreferenceBlocks') &&
    typeof abi.configuration.systemVoiceIncludesPreferenceBlocks !== 'boolean'
  )
    throw new Error(`Invalid ABI system-voice preference bank policy ${abi.id}`);
  const omittedPreferences = abi.configuration.preferenceOmittedFields;
  if (
    omittedPreferences !== undefined &&
    (!Array.isArray(omittedPreferences) ||
      new Set(omittedPreferences).size !== omittedPreferences.length ||
      omittedPreferences.some(
        (path) => typeof path !== 'string' || !/^[A-Za-z_][\w]*(\/[A-Za-z_][\w]*)+$/.test(path),
      ))
  )
    throw new Error(`Invalid ABI omitted preference fields ${abi.id}`);
  if (
    Object.hasOwn(abi.configuration, 'systemVoiceQueryWordIndex') &&
    (!Number.isInteger(abi.configuration.systemVoiceQueryWordIndex) ||
      abi.configuration.systemVoiceQueryWordIndex < -0x80000000 ||
      abi.configuration.systemVoiceQueryWordIndex > 0x7fffffff)
  )
    throw new Error(`Invalid ABI system-voice query-word index ${abi.id}`);
  if (
    Object.hasOwn(abi.sound, 'fesPlaybackUpdates') &&
    typeof abi.sound.fesPlaybackUpdates !== 'boolean'
  )
    throw new Error(`Invalid ABI FES Sound playback update policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'definitionMissIsDiagnostic') &&
    typeof abi.fes.definitionMissIsDiagnostic !== 'boolean'
  )
    throw new Error(`Invalid ABI FES definition diagnostic policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'frameDecodeResources') &&
    typeof abi.fes.frameDecodeResources !== 'boolean'
  )
    throw new Error(`Invalid ABI FES frame decode policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'imageCoordModeUsesLocalPosition') &&
    typeof abi.fes.imageCoordModeUsesLocalPosition !== 'boolean'
  )
    throw new Error(`Invalid ABI FES image coordinate-mode positioning policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'imageOriginFromOffset') &&
    typeof abi.fes.imageOriginFromOffset !== 'boolean'
  )
    throw new Error(`Invalid ABI FES image origin normalization policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'buttonLockFreezesRegion') &&
    typeof abi.fes.buttonLockFreezesRegion !== 'boolean'
  )
    throw new Error(`Invalid ABI FES button lock region policy ${abi.id}`);
  if (Object.hasOwn(abi.fes ?? {}, 'utf8MessageBox') && typeof abi.fes.utf8MessageBox !== 'boolean')
    throw new Error(`Invalid ABI FES UTF-8 message box policy ${abi.id}`);
  if (
    Object.hasOwn(abi.fes ?? {}, 'restoreEventContext') &&
    typeof abi.fes.restoreEventContext !== 'boolean'
  )
    throw new Error(`Invalid ABI FES event context restore policy ${abi.id}`);
  if (
    Object.hasOwn(abi.text ?? {}, 'utf8CrBreaksLine') &&
    typeof abi.text.utf8CrBreaksLine !== 'boolean'
  )
    throw new Error(`Invalid ABI text UTF-8 CR line-break policy ${abi.id}`);
  if (
    Object.hasOwn(abi.text?.resourceMessages ?? {}, 'cp932RetainsImageFontBuffer') &&
    typeof abi.text.resourceMessages.cp932RetainsImageFontBuffer !== 'boolean'
  )
    throw new Error(`Invalid ABI text CP932 image-font buffer retention policy ${abi.id}`);
  if (
    Object.hasOwn(abi.text ?? {}, 'legacyGlyphPixelOrigin') &&
    typeof abi.text.legacyGlyphPixelOrigin !== 'boolean'
  )
    throw new Error(`Invalid ABI text legacy glyph pixel-origin policy ${abi.id}`);
  if (
    Object.hasOwn(abi.plugins ?? {}, 'emoteProgramHeaderTokens') &&
    abi.plugins.emoteProgramHeaderTokens !== 2 &&
    abi.plugins.emoteProgramHeaderTokens !== 3
  )
    throw new Error(`Invalid ABI E-mote program header token policy ${abi.id}`);
  if (
    Object.hasOwn(abi.database ?? {}, 'nullImportPolicy') &&
    abi.database.nullImportPolicy !== 'reject-unwritten'
  )
    throw new Error(`Invalid ABI database NULL import policy ${abi.id}`);
  const valid = (path, predicate) =>
      Object.hasOwn(abi.unreviewed ?? {}, path) || predicate(behaviorAt(abi, path)),
    bool = (value) => typeof value === 'boolean',
    integer = Number.isSafeInteger,
    oneOf =
      (...values) =>
      (value) =>
        values.includes(value),
    capabilities = [
      'effekseerTask',
      'embeddedJavaScript',
      'cubeFlipGridHeightProduct',
      'steam',
      'windowReturnTitle',
      'windowBaseAccelerators',
      'windowLanguageAccelerators',
      'broadcast',
      'recordQueues',
      'unicodeOutput',
      'utf8Primitives',
      'utf8Text',
      'emoteFes',
      'engineWorkers',
      'hapMovieAnsiDriverPath',
      'windowsMediaReader',
      'systemEntropy',
      'inputNullText',
      'taskDumpTopWriter',
    ],
    checks = [
      ['text.settingsCharacterBytes', oneOf(1, 2)],
      ['text.pathBytes', integer],
      ['text.fesLayouts', (v) => v && typeof v === 'object'],
      ['text.layoutModes', Array.isArray],
      ['text.resourceMessages.first.cp932', (v) => v === null || integer(v)],
      ['sound.missingIdPathFields', Array.isArray],
      ['sound.controlBytes', integer],
      ['globalFile.growthBytes', oneOf(0x10000, 0x80000)],
      ['stringBank.emptyGetResult', oneOf(0, 1)],
      ['database.nullExportPolicy', oneOf('sentinel', 'reject-unwritten')],
      ['language.storage', oneOf('bytes', 'text')],
      ['plugins.emoteDriver', oneOf('native', 'placeholder')],
      ['messages.screenEvent', integer],
      ['messages.tilePlaneCommand', integer],
      ['layouts', (v) => v && typeof v === 'object'],
      ['fes.variableBankOffset', integer],
      ['fes.configurationMessage.liveObjects', bool],
      ['fes.configurationMessage.notification', oneOf(null, 'MES_CHANGECONFIG')],
      ['fes.configurationMessage.filenameComparison', oneOf(null, 'c-locale-ascii')],
      [
        'fes.fileList.patternEncoding',
        Array.isArray(abi.fes.definitionTypes) && !abi.fes.definitionTypes.includes('FILELIST')
          ? oneOf(null)
          : oneOf('cp932', 'cp932-as-utf16le'),
      ],
      [
        'fes.fileList.keyEncoding',
        Array.isArray(abi.fes.definitionTypes) && !abi.fes.definitionTypes.includes('FILELIST')
          ? oneOf(null)
          : oneOf('cp932', 'utf16le'),
      ],
      ['fes.macroLiterals.string', oneOf('raw', 'unescape-quote')],
      ['fes.macroLiterals.character', oneOf('raw', 'wrap-raw')],
      ['graphics.drawEnablePendingPolicy', oneOf(null, 'value', 'rising-edge')],
      ['graphics.textureCapsPolicy', oneOf(null, 'virtual-d3d9')],
      ['graphics.texturedBoundsQuery', oneOf(null, 'model-and-pages')],
      ['floatingPoint.x87ControlWord', oneOf(0x7f)],
      ['floatingPoint.mxcsr', oneOf(0x1f80)],
      ...capabilities.map((name) => ['capabilities.' + name, bool]),
      ...[
        'extendedPreferences',
        'language',
        'keyHide',
        'windowActive',
        'sceneAnimation',
        'extendedQueries',
      ].map((name) => ['configuration.' + name, bool]),
      ...[
        'singleTable',
        'resetOnReload',
        'archiveFallback',
        'switchWindowProtocol',
        'dynamicMenus',
      ].map((name) => ['language.' + name, bool]),
    ];
  if (
    checks.some(([path, predicate]) => !valid(path, predicate)) ||
    !['before-defaults', 'after-preferences'].includes(abi.startup?.resourceCheck) ||
    abi.startup.verification?.cipher !== 'blowfish-le32' ||
    !['cp932', 'utf8'].includes(abi.startup.verification?.codeEncoding) ||
    !['decrypted-c-string', 'open-cs2-literal'].includes(abi.startup.verification?.comparison) ||
    abi.floatingPoint?.precisionBits !== 24 ||
    abi.floatingPoint?.rounding !== 'nearest'
  )
    throw new Error(`Invalid ABI behavior data ${abi.id}`);
  if (
    Object.hasOwn(abi.fes, 'configurationOperandOrder') &&
    abi.fes.configurationOperandOrder !== 'value-extras-key'
  )
    throw new Error(`Invalid ABI FES configuration operand order ${abi.id}`);
  if (
    Object.hasOwn(abi.startup, 'loosePath') &&
    (typeof abi.startup.loosePath !== 'string' ||
      !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:xml|ini)$/.test(abi.startup.loosePath))
  )
    throw new Error(`Invalid ABI loose startup path ${abi.id}`);
  const services = abi.startup.applicationServices;
  if (
    !Array.isArray(services) ||
    services.length !== new Set(services).size ||
    !services.length ||
    services.at(-1) !== 'root-script' ||
    services.some(
      (name) =>
        ![
          'steam-if-capable',
          'startup-sound',
          'textures',
          'global-strings',
          'title',
          'm2',
          'root-script',
        ].includes(name),
    ) ||
    !['startup-sound', 'textures', 'title', 'root-script'].every((name) =>
      services.includes(name),
    ) ||
    !['raw', 'global-string'].includes(abi.startup.titleMode)
  )
    throw new Error(`Invalid ABI startup services ${abi.id}`);
  for (const definition of Object.values(abi.messages?.channels ?? {})) {
    if (definition.unmapped !== undefined && !['identity', 'reject'].includes(definition.unmapped))
      throw new Error(`Invalid ABI unmapped-message policy ${abi.id}`);
    for (const [direction, rules] of Object.entries(definition)) {
      if (direction === 'unmapped') continue;
      if (!['raw', 'canonical'].includes(direction) || !Array.isArray(rules))
        throw new Error(`Invalid ABI message rules ${abi.id}`);
      for (const rule of rules) {
        if (
          ![rule.min, rule.max].every((value) => value === null || integer(value)) ||
          !integer(rule.offset) ||
          (rule.min !== null && rule.max !== null && rule.min > rule.max) ||
          [rule.kinds, rule.exceptKinds].some(
            (kinds) =>
              kinds !== undefined &&
              (!Array.isArray(kinds) || kinds.some((kind) => !integer(kind))),
          )
        )
          throw new Error(`Invalid ABI message rule ${abi.id}`);
      }
    }
  }
  if (!abi.messages?.channels?.base || !abi.messages?.channels?.control || !abi.messages?.root)
    throw new Error(`Incomplete ABI message data ${abi.id}`);
  if (Object.hasOwn(abi.messages, 'cursorVisibility') && !word(abi.messages.cursorVisibility))
    throw new Error(`Invalid ABI cursor visibility message ${abi.id}`);
  for (const field of ['soundBaseOnly', 'scriptForward']) {
    const ids = abi.messages[field];
    if (
      ids !== undefined &&
      (!Array.isArray(ids) || ids.some((id) => !word(id)) || new Set(ids).size !== ids.length)
    )
      throw new Error(`Invalid ABI message policy ${abi.id}/${field}`);
  }
  const root = abi.messages.root;
  if (
    !Number.isInteger(root.start) ||
    root.start < 0 ||
    root.start > 0xfffffff7 ||
    typeof root.captionWide !== 'boolean' ||
    !Number.isInteger(root.soundReset) ||
    root.soundReset < 0 ||
    root.soundReset > 0xffffffff
  )
    throw new Error(`Invalid ABI Root protocol ${abi.id}`);
  if (
    Object.hasOwn(abi.startup.verification, 'defaultCodeBytes') &&
    !Object.hasOwn(abi.unreviewed ?? {}, 'startup.verification.defaultCodeBytes') &&
    (!Array.isArray(abi.startup.verification.defaultCodeBytes) ||
      abi.startup.verification.defaultCodeBytes.some(
        (byte) => !Number.isInteger(byte) || byte < 0 || byte > 255,
      ))
  )
    throw new Error(`Invalid ABI startup code default bytes ${abi.id}`);
  validateFESCommonHeads(abi.fes.commonHeads);
}

function validatePlainData(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (
    !value ||
    typeof value !== 'object' ||
    (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)
  )
    throw new Error('ABI must contain JSON-serializable plain data');
  for (const item of Object.values(value)) validatePlainData(item);
}
