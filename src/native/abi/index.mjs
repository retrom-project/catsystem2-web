// SPDX-License-Identifier: MPL-2.0
import engine23 from './2.6.1.23.mjs';
import engine63 from './2.6.1.63.mjs';
import engine67 from './2.6.1.67.mjs';
import engine74 from './2.6.1.74.mjs';
import engine76 from './2.6.1.76.mjs';
import { validateNativeSignature, nativeSignatureDifferences } from './signature.mjs';
import { resolveNativeTables } from './tables.mjs';
import { validateFESCommonHeads, lookupFESCommonHead } from './fes-common-heads.mjs';

export function resolveABI(registration) {
  validatePlainData(registration);
  return validateABI({ ...registration, tables: resolveNativeTables(registration.tables) });
}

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

function sliceMainTable(main, count) {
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
  for (const [status, list] of Object.entries(main.slots)) {
    const ids = filterIds(list);
    if (ids.length) slots[status] = ids;
  }
  const result = { count, slots };
  for (const field of ['signatures', 'evidence', 'migrationReview', 'observedArgumentWords']) {
    const groups = filterGroups(main[field]);
    if (groups) result[field] = groups;
  }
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
  soundLastMessage,
  areaOffset,
  controlOffset,
  screenPrimaryOffset,
  screenMosaicOffset,
  scriptNotifications,
  textResourceMessages,
  includeM2Plane,
  includeRedirectHeads,
}) {
  const shiftedBaseIds = [13, 15, 16, 17, 23, 24, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38];
  const shiftedSoundBaseIds = [13, 15, 16, 17, 22, 23, 24, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38];
  const fesSoundRaw = [168, 170, 171, 173, 174, 175, 178, 189, 194, 198, 199, 205, 206].filter(
    (id) => id <= soundLastMessage,
  );
  const soundRaw = [
    ...fesSoundRaw,
    169,
    172,
    176,
    177,
    182,
    183,
    184,
    185,
    187,
    195,
    196,
    197,
    200,
    201,
    203,
  ].filter((id) => id <= soundLastMessage);
  const toSoundRaw = (raw) => ({ min: raw + 11, max: raw + 11, offset: -11 });
  const soundConfig = { ...engine63.sound };
  delete soundConfig.mainLoadPacketBytes;
  soundConfig.loadMessageFormat = 'filename';
  soundConfig.firstMessage = 168;
  soundConfig.lastMessage = soundLastMessage;
  soundConfig.delegateFrom = soundLastMessage + 1;

  const commonShared = includeRedirectHeads
    ? [...engine63.fes.commonHeads.shared]
    : engine63.fes.commonHeads.shared.filter((head) => !head.startsWith('_redirect'));

  return {
    ...engine63,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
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
      root: { start: 29, captionWide: false, soundReset: 183 },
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
          raw: [{ min: 164, max: 164, offset: 11, kinds: [12] }],
          canonical: [{ min: 175, max: 175, offset: -11, kinds: [12] }],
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
            { min: 377, max: 388, offset: screenPrimaryOffset },
            { min: 516, max: 523, offset: screenMosaicOffset },
          ],
          canonical: [
            {
              min: 377 + screenPrimaryOffset,
              max: 388 + screenPrimaryOffset,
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
          raw: [{ min: 211, max: 212, offset: -11 }],
        },
        sound: {
          unmapped: 'reject',
          canonical: [
            { min: 180, max: 181, offset: 11 },
            { min: 192, max: 193, offset: 11 },
            { min: 179, max: 179, offset: 11 },
            { min: 186, max: 186, offset: 11 },
            { min: 190, max: 190, offset: 11 },
            { min: 19, max: 19, offset: 0 },
            ...[1, 2, 3].map((id) => ({ min: id, max: id, offset: 0 })),
            ...shiftedSoundBaseIds.map((id) => ({ min: id - 1, max: id - 1, offset: 1 })),
            ...soundRaw.map((raw) => ({ min: raw, max: raw, offset: 11 })),
          ],
          raw: [
            { min: 191, max: 192, offset: -11 },
            { min: 203, max: 204, offset: -11 },
            { min: 190, max: 190, offset: -11 },
            { min: 197, max: 197, offset: -11 },
            { min: 201, max: 201, offset: -11 },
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
        vtableWord: (1 << 28) | (vtableMinor << 8) | 12,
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
        reviewedBindings: [...engine63.fes.commonHeads.reviewedBindings],
      },
    },
    startup: {
      ...engine63.startup,
      loosePath: 'config/startup.xml',
    },
    tables: {
      ...engine63.tables,
      main: sliceMainTable(engine63.tables.main, mainCount),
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
});

function deriveModernABI(
  base,
  { engineVersion, profile, executableSha256, mainCount, extraDeclared = [] },
) {
  const configuration = { ...base.configuration };
  delete configuration.memory;
  const layouts = { ...base.layouts };
  delete layouts.configurationQuery;
  let main;
  if (mainCount < base.tables.main.count) {
    main = sliceMainTable(base.tables.main, mainCount);
  } else if (mainCount > base.tables.main.count) {
    const declaredIds = extraDeclared.map((entry) => entry.id).sort((a, b) => a - b);
    const declaredSet = new Set(declaredIds);
    const extraSlots = Array.from(
      { length: mainCount - base.tables.main.count },
      (_, index) => base.tables.main.count + index,
    );
    const unknownExtra = extraSlots.filter((id) => !declaredSet.has(id));
    main = {
      ...base.tables.main,
      count: mainCount,
      slots: {
        ...base.tables.main.slots,
        declared: [...(base.tables.main.slots.declared ?? []), ...declaredIds],
        unknown: [...(base.tables.main.slots.unknown ?? []), ...unknownExtra],
      },
      observedArgumentWords: [
        ...base.tables.main.observedArgumentWords,
        ...(unknownExtra.length ? [{ ids: unknownExtra, value: [] }] : []),
        ...extraDeclared.map((entry) => ({
          ids: [entry.id],
          value: entry.observedArgumentWords ?? [],
        })),
      ],
      evidence: [
        ...base.tables.main.evidence,
        ...extraDeclared.map((entry) => ({
          ids: [entry.id],
          value: entry.evidence,
        })),
      ],
    };
  } else {
    main = base.tables.main;
  }
  return {
    ...base,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
    configuration,
    layouts,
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

const engine73 = deriveModernABI(engine74, {
  engineVersion: '2.6.1.73',
  profile: 'amakano-engine-2.6.1.73',
  executableSha256: 'd64ab86658427268e892baddc0a1bd14b25aefc209c7b0b0652e37d1f0f1f35d',
  mainCount: 1003,
});

const engine80 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.80',
  profile: 'island-engine-2.6.1.80',
  executableSha256: '4ccb48ad4bb6bfb5a15a45b8e1f2c2e62072cfad9f1487f869561a473770ed94',
  mainCount: 1065,
  extraDeclared: modernUtf8ExtraDeclared,
});

const engine90 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.90',
  profile: 'amakano2-engine-2.6.1.90',
  executableSha256: '8c64af7a27380e088cf6bbaa916eb4c15f5d32e360eb6668f1d5f4a0c61e8fa4',
  mainCount: 1080,
  extraDeclared: modernUtf8ExtraDeclared,
});

const engine92 = deriveModernABI(engine76, {
  engineVersion: '2.6.1.92',
  profile: 'witchgarden-engine-2.6.1.92',
  executableSha256: '25e982fc8148c4d9d064b9a3948caad806fba8d4ecab9987211a2426b102efb1',
  mainCount: 1087,
  extraDeclared: modernUtf8ExtraDeclared,
});

function deriveEngine68ABI() {
  const shiftRule = (rule, { shiftBounds = false, delta = 0 }) => ({
    ...rule,
    min: shiftBounds && rule.min !== null ? rule.min + delta : rule.min,
    max: shiftBounds && rule.max !== null ? rule.max + delta : rule.max,
    offset: rule.offset - delta,
  });
  const baseChannels = engine67.messages.channels;
  const extraSlots = Array.from({ length: 972 - engine67.tables.main.count }, (_, i) => 938 + i);
  return {
    ...engine67,
    id: 'cs2-2.6.1.68',
    profile: 'harukaze-engine-2.6.1.68',
    engineVersion: '2.6.1.68',
    executableSha256: 'fa0f5c5908f483972f91a710b2de6d614064ddfffabb4d4ca9cd15fff101a208',
    text: {
      ...engine67.text,
      resourceMessages: {
        ...engine67.text.resourceMessages,
        first: { nv: null, cp932: 432, utf8: null },
      },
    },
    particle: {
      ...engine67.particle,
      taskMessageStart: 304,
    },
    sound: {
      ...engine67.sound,
      firstMessage: 175,
      lastMessage: 213,
      delegateFrom: 214,
    },
    messages: {
      ...engine67.messages,
      root: { ...engine67.messages.root, soundReset: 190 },
      scriptNotifications: { 570: 425, 571: 428, 572: 427 },
      channels: {
        ...baseChannels,
        taskQueries: {
          unmapped: 'reject',
          raw: [{ min: 171, max: 171, offset: 4, kinds: [12] }],
          canonical: [{ min: 175, max: 175, offset: -4, kinds: [12] }],
        },
        base: {
          unmapped: 'reject',
          raw: baseChannels.base.raw.map((rule) =>
            rule.min === 262 ? { ...rule, offset: -10 } : rule,
          ),
          canonical: baseChannels.base.canonical.map((rule) =>
            rule.min === 251 ? { ...rule, min: 252, max: 252, offset: 10 } : rule,
          ),
        },
        control: {
          unmapped: 'reject',
          raw: [
            { min: 353, max: 358, offset: -10, kinds: [40] },
            { min: 368, max: 376, offset: -10, kinds: [41] },
            { min: 359, max: 367, offset: -10, kinds: [42] },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 64, max: 65, offset: -3, kinds: [40, 41, 42] },
          ],
          canonical: [
            { min: 343, max: 348, offset: 10, kinds: [40] },
            { min: 358, max: 366, offset: 10, kinds: [41] },
            { min: 349, max: 357, offset: 10, kinds: [42] },
            ...[6, 9, 10].map((id) => ({ min: id, max: id, offset: 0, kinds: [40, 41, 42] })),
            { min: 61, max: 62, offset: 3, kinds: [40, 41, 42] },
          ],
        },
        screen: {
          unmapped: 'reject',
          raw: [
            { min: 377, max: 388, offset: -10 },
            { min: 516, max: 523, offset: -38 },
          ],
          canonical: [
            { min: 367, max: 378, offset: 10 },
            { min: 478, max: 485, offset: 38 },
          ],
        },
        area: {
          unmapped: 'reject',
          raw: baseChannels.area.raw.map((rule) => ({ ...rule, offset: -10 })),
          canonical: baseChannels.area.canonical.map((rule) => ({
            ...rule,
            min: rule.min + 1,
            max: rule.max + 1,
            offset: 10,
          })),
        },
        sound: {
          unmapped: 'reject',
          canonical: baseChannels.sound.canonical.map((rule) =>
            rule.offset === 5 ? shiftRule(rule, { shiftBounds: true, delta: 1 }) : rule,
          ),
          raw: baseChannels.sound.raw.map((rule) =>
            rule.offset === -5 ? { ...rule, offset: -4 } : rule,
          ),
        },
        fesSound: {
          unmapped: 'reject',
          raw: baseChannels.fesSound.raw.map((rule) =>
            rule.offset === -5 ? { ...rule, offset: -4 } : rule,
          ),
        },
      },
    },
    startup: {
      ...engine67.startup,
      loosePath: 'config/startup.xml',
    },
    tables: {
      ...engine67.tables,
      main: {
        ...engine67.tables.main,
        count: 972,
        slots: {
          ...engine67.tables.main.slots,
          unknown: [...engine67.tables.main.slots.unknown, ...extraSlots],
        },
        ...(engine67.tables.main.observedArgumentWords
          ? {
              observedArgumentWords: [
                ...engine67.tables.main.observedArgumentWords,
                { ids: extraSlots, value: [] },
              ],
            }
          : {}),
      },
    },
  };
}

const engine68 = deriveEngine68ABI();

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
} = {}) {
  const toMessage = (min, offset = 0) => ({ min, max: min, offset });
  const soundShift = 179 - soundFirstMessage;
  const soundLastMessage = soundFirstMessage + 31;
  const soundMessages = Array.from({ length: 32 }, (_, i) => soundFirstMessage + i).filter(
    (id) => id !== soundFirstMessage + 20 && id !== soundFirstMessage + 23,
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
  const sliced = sliceMainTable(engine23.tables.main, mainCount);
  const remappedTail = new Set([696, 697, 698, 699, 700, 701, 702, 703]);
  const filteredSignatures = [];
  for (const group of sliced.signatures ?? []) {
    const ids = group.ids.filter((id) => !remappedTail.has(id));
    if (ids.length) filteredSignatures.push({ ...group, ids });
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

  return {
    ...engine23,
    id: `cs2-${engineVersion}`,
    profile,
    engineVersion,
    executableSha256,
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
      controlResources: {
        ...engine23.fes.controlResources,
        kinds: [40, 42],
      },
      definitionTypes: engine23.fes.definitionTypes.filter((type) => !missingDefs.has(type)),
      commonHeads: {
        ...engine23.fes.commonHeads,
        shared: commonShared,
        count: commonShared.length,
      },
    },
    messages: {
      ...engine23.messages,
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
            { min: 353, max: 358, offset: -40, kinds: [40] },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(canonical, raw - canonical),
              kinds: [40],
            })),
            { min: 319, max: 325, offset: 40, kinds: [42] },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(raw, canonical - raw),
              kinds: [42],
            })),
          ],
          canonical: [
            { min: 313, max: 318, offset: 40, kinds: [40] },
            ...controlInput.map(([raw, canonical]) => ({
              ...toMessage(raw, canonical - raw),
              kinds: [40],
            })),
            { min: 359, max: 365, offset: -40, kinds: [42] },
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
            ...[1, 2, 3].map((id) => toMessage(id)),
            toMessage(21, 1),
            ...soundMessages.map((id) => toMessage(id, soundShift)),
          ],
          raw: [
            ...[1, 2, 3].map((id) => toMessage(id)),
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
        ...sliced,
        signatures: filteredSignatures,
      },
    },
  };
}

const engine19 = deriveEngine19ABI();

export const NATIVE_ABIS = freeze(
  Object.fromEntries(
    [
      engine73,
      engine74,
      engine76,
      engine80,
      engine90,
      engine92,
      engine63,
      engine67,
      engine68,
      engine58,
      engine39,
      engine37,
      engine23,
      engine19,
    ].map((abi) => [abi.profile, resolveABI(abi)]),
  ),
);

export function nativeABI(profile) {
  const abi = Object.hasOwn(NATIVE_ABIS, profile) ? NATIVE_ABIS[profile] : undefined;
  if (!abi)
    throw new Error(
      `Unregistered CatSystem2 ABI ${profile}; provide reviewed per-version ABI data`,
    );
  return abi;
}

export function nativeFESCommonHead(profile, bytes) {
  return lookupFESCommonHead(nativeABI(profile).fes.commonHeads, bytes);
}

export function abiForEngineVersion(version) {
  const abi = Object.values(NATIVE_ABIS).find((candidate) => candidate.engineVersion === version);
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
    voice = configuration?.defaults?.voiceRecords,
    compactVoice = voice?.stride === 88 && [32, 48].includes(voice.count),
    blockSizes = configuration?.blockSizes,
    compactMessageBytes = blockSizes?.[1] === 52 || blockSizes?.[1] === 56 ? blockSizes[1] : null,
    compactMessage = compactMessageBytes !== null,
    word = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff,
    minimumBlocks = [
      compactVoice ? (voice.count === 32 ? 2856 : 4264) : 5628,
      compactMessageBytes ?? 60,
      28,
      12,
    ];
  if (
    ![1, 2].includes(unit) ||
    ![64, 80].includes(keyRows) ||
    !layout ||
    !['fontBytes', 'keyNameBytes', 'keyStride', 'bytes'].every(
      (name) => word(layout[name]) && layout[name] > 0,
    ) ||
    layout.encoding !== (unit === 1 ? 'CP932' : 'UTF-16LE') ||
    layout.fontBytes % unit !== 0 ||
    layout.keyNameBytes % unit !== 0 ||
    layout.keyStride % 4 !== 0 ||
    (keyRows === 64
      ? unit !== 1 || configuration?.keyHide !== false || layout.keyStride !== 28
      : layout.keyStride < (configuration?.keyHide ? 40 : unit === 1 ? 28 : 36) ||
        (unit === 1 &&
          !configuration?.keyHide &&
          layout.keyStride !== 28 &&
          layout.keyStride < 36)) ||
    layout.bytes !==
      layout.fontBytes * 2 + 24 + keyRows * (layout.keyNameBytes + layout.keyStride) ||
    voice?.firstByte !== 20 ||
    (!compactVoice && (voice.count !== 48 || voice.stride !== 116)) ||
    (Object.hasOwn(voice, 'playWhenNamed') && typeof voice.playWhenNamed !== 'boolean') ||
    (Object.hasOwn(configuration, 'systemVoiceRows') &&
      ![32, 48].includes(configuration.systemVoiceRows)) ||
    (compactVoice && !compactMessage) ||
    !Array.isArray(blockSizes) ||
    blockSizes.length !== 4 ||
    blockSizes.some(
      (size, index) =>
        !word(size) ||
        size % 4 !== 0 ||
        (compactMessage ? size !== minimumBlocks[index] : size < minimumBlocks[index]),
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
  if (
    !defaults ||
    typeof defaults.font !== 'string' ||
    typeof defaults.title !== 'string' ||
    ![
      ['message', messageWords],
      ['effect', 7],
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
      ['text.resourceMessages.first.cp932', integer],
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
      !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.xml$/.test(abi.startup.loosePath))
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
