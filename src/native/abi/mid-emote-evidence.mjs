// SPDX-License-Identifier: MPL-2.0
// @ts-check
import {
  MID_EMOTE_CODE as code,
  EXPANDED_SOUND_CODE as soundCode,
  HEADER_CGL_CODE as cglCode,
  MODERN_SCENE_HISTORY_CODE as historyCode,
  SCRIPT_REPLACEMENT_CODE as replacementCode,
  SCENE_CHECKPOINT_CODE as checkpointCode,
  SCENE_PATH_CODE as pathCode,
  SOUND_FILENAME_IDENTITY_CODE as identityCode,
  SOUND_EFFECTIVE_VOLUME_CODE as effectiveSoundCode,
  SCREEN_EFFECT_EXTRA_CODE as screenExtraCode,
  PLANE_EFFECT_CODE as planeEffectCode,
  GLOBAL_FILE_REMOVE_CODE as removeFileCode,
  EARLY_TASK_FACTORY_CODE as earlyFactoryCode,
} from './mid-emote-code.mjs';
import { readPEHandlerInstructions } from '../pe-instructions.mjs';
/** @typedef {import('../../../types/engine.d.ts').NativePEInspection} NativePEInspection */

/**
 * A bounded native contract reader. Named address operands must retain their
 * identity across callers and callees. No native code is executed, and no
 * normalized hash, version, table length or marker alone grants an ability.
 */
export class ContractReader {
  /** @param {Uint8Array} bytes @param {NativePEInspection} inspection */
  constructor(bytes, inspection) {
    this.bytes = bytes;
    this.inspection = inspection;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    /** @type {Map<string, number>} */
    this.roles = new Map();
  }
  /** @param {number} at @param {string} pattern */
  match(at, pattern) {
    if (at < 0) return false;
    const roles = new Map(this.roles);
    for (const token of pattern.split(' ')) {
      const address = /^@([cdu])\((\w+)\)$/.exec(token);
      if (address) {
        if (at + 4 > this.bytes.length) return false;
        const target =
          address[1] === 'c'
            ? this.inspection.vaFromRaw(at + 4) + this.view.getInt32(at, true)
            : this.view.getUint32(at, true);
        if (address[1] === 'c' && !this.inspection.isCodeVA(target)) return false;
        if (address[1] === 'd' && !this.inspection.isImageVA(target)) return false;
        const name = address[2];
        if (name !== '_') {
          if (roles.has(name) && roles.get(name) !== target) return false;
          roles.set(name, target);
        }
        at += 4;
      } else {
        for (let i = 0; i < token.length; i += 2)
          if (this.bytes[at++] !== parseInt(token.slice(i, i + 2), 16)) return false;
      }
    }
    this.roles = roles;
    return true;
  }
  /** @param {string} role @param {string} pattern */
  callee(role, pattern) {
    const va = this.roles.get(role);
    return va !== undefined && this.match(this.inspection.rawFromVA(va), pattern);
  }
  /** @param {string} pattern @param {number} [start] @param {number} [end] */
  find(pattern, start = 0, end = this.bytes.length) {
    const first = parseInt(pattern.slice(0, 2), 16);
    for (
      let at = this.bytes.indexOf(first, start);
      at >= 0 && at < end;
      at = this.bytes.indexOf(first, at + 1)
    ) {
      if (this.inspection.isCodeVA(this.inspection.vaFromRaw(at)) && this.match(at, pattern))
        return at;
    }
    return -1;
  }
  /** @param {string} text @param {number} at */
  string(text, at) {
    return (
      at >= 0 &&
      [...text].every((c, i) => this.bytes[at + i] === c.charCodeAt(0)) &&
      this.bytes[at + text.length] === 0
    );
  }
  /** @param {string} name @param {number} [slotCount] */
  vtableRaw(name, slotCount = 8) {
    const word = (/** @type {number} */ at) => this.view.getUint32(at, true),
      references = (/** @type {number} */ value) => {
        const result = [];
        for (let at = 0; at + 4 <= this.bytes.length; at += 4)
          if (word(at) === value) result.push(at);
        return result;
      };
    for (let text = this.bytes.indexOf(46); text >= 0; text = this.bytes.indexOf(46, text + 1)) {
      if (!this.string(name, text)) continue;
      const typeVA = this.inspection.vaFromRaw(text - 8);
      for (const reference of references(typeVA)) {
        const locator = reference - 12;
        if (locator < 0 || word(locator) || word(locator + 4) || word(locator + 8)) continue;
        for (const pointer of references(this.inspection.vaFromRaw(locator))) {
          const vtable = pointer + 4;
          if (vtable + slotCount * 4 > this.bytes.length) continue;
          if (
            !Array.from({ length: slotCount }, (_, i) => word(vtable + i * 4)).every(
              this.inspection.isCodeVA,
            )
          )
            continue;
          return vtable;
        }
      }
    }
    return -1;
  }
  /** @param {string} name @param {number} method @param {number} [slotCount] */
  virtualMethod(name, method, slotCount = 8) {
    const vtable = this.vtableRaw(name, slotCount);
    return vtable >= 0
      ? this.inspection.rawFromVA(this.view.getUint32(vtable + method * 4, true))
      : -1;
  }
}

/**
 * A separately owned sound-record layout: seven current fields and 196-byte
 * recursive nodes. Its query slots use canonical IDs, unlike the older M2
 * layout's aliases. Root offsets are captured and related, never fingerprinted.
 * @param {ContractReader} reader
 */
function expandedSoundQueries(reader) {
  /** @type {Array<[string, string, number]>} */
  const rootGetters = [
    ['expandedLoaded', 'expandedLoadedField', 938],
    ['expandedVolume', 'expandedVolumeField', 939],
    ['expandedPlay', 'expandedPlayField', 940],
    ['expandedSysplay', 'expandedSysplayField', 941],
    ['expandedMute', 'expandedMuteField', 942],
  ];
  for (const [role, member, slot] of rootGetters) {
    const getter =
      role === 'expandedMute' ? `8b81 @u(${member}) 33c983f8ff0f44c1c3` : `8b81 @u(${member}) c3`;
    if (
      !reader.match(
        reader.inspection.slotOffset(Number(slot)),
        code.main939.replace('masterVolume', String(role)),
      ) ||
      !reader.callee(String(role), getter)
    )
      return [];
  }
  const variants = [
    {
      fields: [0xa0, 0xa4, 0xa8, 0x80, 0xac, 0xb0, 0xb4],
      deltas: [
        ['expandedPartsBegin', 0x24],
        ['expandedPartsEnd', 0x28],
        ['expandedVolumeField', 0xd0],
        ['expandedPlayField', 0xd4],
        ['expandedSysplayField', 0xd8],
        ['expandedMuteField', 0xe4],
      ],
      lookup: soundCode.lookup,
      filenameMatch: soundCode.filenameMatch,
      typeMatch: soundCode.typeMatch,
      keyMatch: soundCode.keyMatch,
    },
    {
      // Pre-2.6.1.74 expanded sound tree (192-byte nodes, without sameid at 0x9c -> -4 shift from 0x9c onward).
      fields: [0x9c, 0xa0, 0xa4, 0x80, 0xa8, 0xac, 0xb0],
      deltas: [
        ['expandedPartsBegin', 0x24],
        ['expandedPartsEnd', 0x28],
        ['expandedVolumeField', 0xcc],
        ['expandedPlayField', 0xd0],
        ['expandedSysplayField', 0xd4],
        ['expandedMuteField', 0xe0],
      ],
      lookup: soundCode.lookup
        .replaceAll('b89d829753', 'b8abaaaa2a')
        .replaceAll('c1fa06', 'c1fa05')
        .replaceAll('81c7c4000000', '81c7c0000000'),
      filenameMatch: soundCode.filenameMatch
        .replaceAll('b89d829753', 'b8abaaaa2a')
        .replaceAll('c1fa06', 'c1fa05')
        .replaceAll('81c7c4000000', '81c7c0000000')
        .replaceAll('8eb8000000', '8eb4000000')
        .replaceAll('8ebc000000', '8eb8000000')
        .replaceAll('86b8000000', '86b4000000'),
      typeMatch: soundCode.typeMatch
        .replaceAll('b89d829753', 'b8abaaaa2a')
        .replaceAll('c1fa06', 'c1fa05')
        .replaceAll('81c7c4000000', '81c7c0000000')
        .replaceAll('8eb8000000', '8eb4000000')
        .replaceAll('8ebc000000', '8eb8000000')
        .replaceAll('86b8000000', '86b4000000'),
      keyMatch: soundCode.keyMatch
        .replaceAll('b89d829753', 'b8abaaaa2a')
        .replaceAll('c1fa06', 'c1fa05')
        .replaceAll('81c7c4000000', '81c7c0000000')
        .replaceAll('8eb8000000', '8eb4000000')
        .replaceAll('8ebc000000', '8eb8000000')
        .replaceAll('86b8000000', '86b4000000'),
    },
  ];
  const baseRoles = new Map(reader.roles);
  for (const variant of variants) {
    reader.roles = new Map(baseRoles);
    /** @type {Array<[string, number, string]>} */
    const namespaces = [
      ['Filename', 943, variant.filenameMatch],
      ['Type', 950, variant.typeMatch],
      ['Key', 957, variant.keyMatch],
    ];
    let ok = true;
    for (const [namespace, first, match] of namespaces) {
      const lookup = `expanded${namespace}Lookup`,
        matcher = `expanded${namespace}Match`;
      for (const [index, member] of variant.fields.entries()) {
        const role = `expanded${namespace}${index}`,
          word = new DataView(new ArrayBuffer(4));
        word.setUint32(0, member, true);
        const memberHex = [...new Uint8Array(word.buffer)]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('');
        const value =
          index === 6
            ? `85c075058d7064eb0e8bb0${memberHex}33c083feff0f44f0`
            : index === 5
              ? `85c0750583ceffeb068bb0${memberHex}`
              : `be${index === 1 || index === 2 ? '01000000' : '64000000'}85c074068bb0${memberHex}`;
        const getter = code.filenameVolume
          .replace('filenameLookup', lookup)
          .replace('be6400000085c074068bb098000000', value);
        if (
          !reader.match(
            reader.inspection.slotOffset(Number(first) + index),
            code.main943.replace('filenameVolume', role),
          ) ||
          !reader.callee(role, getter)
        ) {
          ok = false;
          break;
        }
      }
      if (
        !ok ||
        !reader.callee(lookup, variant.lookup.replaceAll('expandedRecordMatch', matcher)) ||
        !reader.callee(matcher, String(match))
      ) {
        ok = false;
        break;
      }
    }
    if (
      !ok ||
      !['format', 'lowerSoundKey', 'lowerSoundByte', 'keyStringCompare', 'keyBytesCompare'].every(
        (role) => reader.callee(role, code[role]),
      ) ||
      !(
        reader.callee('soundCP932Pair', code.soundCP932Pair) ||
        reader.callee('soundCP932Pair', code.soundGBKPair)
      )
    )
      continue;
    const loaded = reader.roles.get('expandedLoadedField');
    if (loaded === undefined || loaded < 4 || loaded > 0x100000 || loaded % 4) continue;
    if (
      variant.deltas.every(
        ([role, delta]) => reader.roles.get(String(role)) === loaded + Number(delta),
      )
    )
      return Array.from({ length: 26 }, (_, index) => 938 + index);
  }
  return [];
}

/**
 * The filename identity getters share the proved recursive sound lookup. The
 * owner load call, complete loader and recursive XML producer bind their two
 * scalar fields to id/sameid, including distinct missing-record defaults.
 * @param {ContractReader} reader
 */
function soundFilenameIdentities(reader) {
  if (!expandedSoundQueries(reader).length) return false;
  for (const [slot, role, value] of [
    [1000, 'identitySameId', '85c0750433f6eb068bb09c000000'],
    [1001, 'identityId', '85c0750583ceffeb038b7030'],
  ]) {
    if (
      !reader.match(
        reader.inspection.slotOffset(Number(slot)),
        code.main943.replace('filenameVolume', String(role)),
      ) ||
      !reader.callee(
        String(role),
        code.filenameVolume
          .replace('filenameLookup', 'expandedFilenameLookup')
          .replace('be6400000085c074068bb098000000', String(value)),
      )
    )
      return false;
  }
  const loadGate = reader.find(identityCode.loadGate);
  if (loadGate < 0) return false;
  reader.roles.set('identityLoadGate', reader.inspection.vaFromRaw(loadGate));
  if (
    reader.find(identityCode.ownerLoadCall) < 0 ||
    !reader.callee('identityXmlLoader', identityCode.xmlLoader) ||
    !reader.callee('identityRecordProducer', identityCode.recordProducer) ||
    !reader.callee('identityIntegerFromPath', identityCode.integerFromPath) ||
    !reader.callee(
      'identityXMLLookup',
      code.readSettingsPath.replaceAll('readSettingsPath', 'identityXMLLookup'),
    ) ||
    !reader.callee('identityAssignString', code.assignVariableString) ||
    !reader.callee('identityParseInteger', code.parseSettingsInteger)
  )
    return false;
  return [
    ['identityConfigTag', 'config'],
    ['identityMasterPath', 'MASTER'],
    ['identityMasterKey', 'MASTER'],
    ['identityPartPath', 'PART'],
    ['identityPartKey', 'PART'],
    ['identityPartPath2', 'PART'],
    ['identityNameTag', 'name'],
    ['identityIdTag', 'id'],
    ['identityHeadTag', 'head'],
    ['identitySameIdTag', 'sameid'],
    ['identityNestedPartTag', 'part'],
  ].every(([role, value]) =>
    reader.string(value, reader.inspection.rawFromVA(reader.roles.get(role) ?? 0)),
  );
}

/** @param {ContractReader} reader */
function emoteCreateImport(reader) {
  const { view, inspection } = reader,
    optional = view.getUint32(60, true) + 24,
    imports = inspection.rawFromVA(
      view.getUint32(optional + 104, true) + view.getUint32(optional + 28, true),
    );
  if (imports < 0) return null;
  const imageBase = view.getUint32(optional + 28, true);
  for (let at = imports; at < Math.min(imports + 4096, reader.bytes.length - 20); at += 20) {
    const names = view.getUint32(at, true),
      name = view.getUint32(at + 12, true),
      iat = view.getUint32(at + 16, true);
    if (!name) break;
    if (!reader.string('emotedriver.dll', inspection.rawFromVA(imageBase + name))) continue;
    const table = inspection.rawFromVA(imageBase + (names || iat));
    if (table < 0) return null;
    for (let i = 0; i < 256 && table + i * 4 + 4 <= reader.bytes.length; i++) {
      const value = view.getUint32(table + i * 4, true);
      if (!value) break;
      if (value & 0x80000000) continue;
      if (
        reader.string(
          '?EmoteCreate@@YAPAVIEmoteDevice@@ABUInitParam@1@@Z',
          inspection.rawFromVA(imageBase + value) + 2,
        )
      )
        return imageBase + iat + i * 4;
    }
  }
  return null;
}

/** @param {ContractReader} reader */
function m2Driver(reader) {
  const { bytes, inspection, view } = reader,
    create = emoteCreateImport(reader);
  if (create === null) return false;
  reader.roles.set('emoteCreateIAT', create);
  // The actual factory switch binds kind54 to the 0x3b4-byte constructor.
  if (reader.find(code.factory) < 0) return false;
  const cases = inspection.rawFromVA(reader.roles.get('factoryCases') ?? 0);
  if (
    cases < 0 ||
    cases + 55 * 4 > bytes.length ||
    !reader.match(inspection.rawFromVA(view.getUint32(cases + 54 * 4, true)), code.kind54)
  )
    return false;
  const ctor = inspection.rawFromVA(reader.roles.get('m2Constructor') ?? 0);
  if (
    ctor < 0 ||
    reader.find(code.m2Constructor, ctor, ctor + 128) < 0 ||
    reader.find(code.m2Defaults, ctor, ctor + 768) < 0
  )
    return false;
  const vtable = inspection.rawFromVA(reader.roles.get('m2Vtable') ?? 0);
  if (
    vtable < 0 ||
    vtable + 32 > bytes.length ||
    !Array.from({ length: 8 }, (_, i) => view.getUint32(vtable + i * 4, true)).every(
      inspection.isCodeVA,
    )
  )
    return false;
  const receiver = inspection.rawFromVA(view.getUint32(vtable + 28, true));
  if (!reader.match(receiver, code.m2Receiver)) return false;
  reader.roles.set('m2Receiver', inspection.vaFromRaw(receiver));
  // Owner pointer, loaded state, packed color, depth and three tone words;
  // load/release/busy/body-variable packets and deletion all use this object.
  for (const pattern of [
    code.m2Destroy,
    code.m2Load,
    code.m2ReleaseBusy,
    code.m2Tone,
    code.m2Variables,
  ])
    if (reader.find(pattern, receiver, receiver + 4096) < 0) return false;
  if (
    !reader.callee('loadModel', code.loadModel) ||
    !reader.callee('releaseModel', code.releaseModel) ||
    !reader.callee('destroyModel', code.destroyModel) ||
    !reader.callee('getModel', code.getModel) ||
    !reader.callee('modelBusy', code.modelBusy)
  )
    return false;
  // FES creates kind54 and shares the manager initialized by the view/device.
  if (
    reader.find(code.fesM2) < 0 ||
    reader.find(code.viewStartup) < 0 ||
    !reader.callee('managerInit', code.managerInit) ||
    !reader.callee('managerConstructor', code.managerConstructor)
  )
    return false;
  return true;
}

/**
 * Follow the finite owned-string helper graph to a fixed point. A callee can
 * bind another helper on its first match, so filtering the initial role map
 * would skip long-string reserve/copy/erase paths discovered later.
 * @param {ContractReader} reader
 */
function ownedStringClosure(reader) {
  const contracts = [
    'ownedPoseString',
    'releasePoseString',
    'assignVariableString',
    'copyPoseString',
    'erasePoseString',
    'reservePoseString',
    'appendBodyToken',
    'appendPoseString',
    'destroyPoseStrings',
    'clearPoseStrings',
    'variableLookup',
    'compareVariableString',
    'compareVariableBytes',
  ];
  const checked = new Set();
  for (;;) {
    const role = contracts.find((role) => reader.roles.has(role) && !checked.has(role));
    if (!role) return true;
    if (!reader.callee(role, code[role])) return false;
    checked.add(role);
  }
}

/** @param {ContractReader} base */
function soundLevels(base) {
  const reader = new ContractReader(base.bytes, base.inspection);
  reader.roles = new Map(base.roles);
  const { inspection, view, bytes } = reader,
    factory = inspection.rawFromVA(reader.roles.get('factoryCases') ?? 0),
    m2Vtable = inspection.rawFromVA(reader.roles.get('m2Vtable') ?? 0);
  if (
    factory < 0 ||
    m2Vtable < 0 ||
    !reader.match(
      inspection.rawFromVA(view.getUint32(factory + 13 * 4, true)),
      code.soundCaptureFactory,
    ) ||
    !reader.callee('soundCaptureConstructor', code.soundCaptureConstructor) ||
    !reader.match(inspection.rawFromVA(view.getUint32(m2Vtable + 8, true)), code.m2SoundFrame)
  )
    return false;
  const table = inspection.rawFromVA(reader.roles.get('soundCaptureVtable') ?? 0);
  if (
    table < 0 ||
    table + 32 > bytes.length ||
    !reader.match(inspection.rawFromVA(view.getUint32(table + 28, true)), code.soundCaptureReceiver)
  )
    return false;
  const indices = inspection.rawFromVA(reader.roles.get('soundMessageIndices') ?? 0),
    cases = inspection.rawFromVA(reader.roles.get('soundMessageCases') ?? 0);
  if (indices < 0 || cases < 0 || indices + 195 > bytes.length) return false;
  /** @type {Array<[number, string]>} */
  const packets = [
    [207, code.soundCapturePropertyCase],
    [209, code.soundCaptureLevelsCase],
  ];
  for (const [message, pattern] of packets) {
    const entry = cases + bytes[indices + message - 19] * 4;
    if (
      entry + 4 > bytes.length ||
      !reader.match(inspection.rawFromVA(view.getUint32(entry, true)), pattern)
    )
      return false;
  }
  if (
    ![
      'soundCaptureProperty',
      'soundCaptureLevels',
      'soundBankProperty',
      'soundBankLevels',
      'soundCaptureEmpty',
      'soundCaptureZero',
      'soundCaptureReturn',
      'soundPCMProperty',
      'soundPCMLevels',
      'soundPLVLevels',
      'm2FeedLevels',
      'feedLipLevels',
      'm2StopLevels',
      'poseController',
      'poseControllerLookup',
      'clearAutomaticVariable',
      'assignVariableString',
      'variableLookup',
      'compareVariableString',
      'compareVariableBytes',
    ].every((role) => reader.callee(role, code[role]))
  )
    return false;
  if (!ownedStringClosure(reader)) return false;
  if (
    ![...reader.roles.keys()]
      .filter((role) => role.startsWith('levelLiteral'))
      .every((role) => reader.callee(role, code[role]))
  )
    return false;
  return (
    reader.roles.get('timeGetTimeIAT') === platformImport(reader, 'WINMM.dll', 'timeGetTime') &&
    ['EnterCriticalSection', 'LeaveCriticalSection'].every(
      (symbol) =>
        reader.roles.get(symbol + 'IAT') === platformImport(reader, 'KERNEL32.dll', symbol),
    )
  );
}

/** @param {ContractReader} reader */
function voiceSelector(reader) {
  if (
    !reader.match(reader.inspection.slotOffset(961), code.main961) ||
    !reader.callee('m2ExtendedDispatch', code.m2ExtendedDispatch)
  )
    return false;
  const cases = reader.inspection.rawFromVA(reader.roles.get('m2ExtendedCases') ?? 0),
    selector = cases + (509 - 487) * 4;
  if (
    cases < 0 ||
    selector + 4 > reader.bytes.length ||
    !reader.match(
      reader.inspection.rawFromVA(reader.view.getUint32(selector, true)),
      code.m2VoiceSelector,
    )
  )
    return false;
  // Controller zero lives in a 12-byte entry, then the selector owner at +0xec.
  // Empty names disable it; nonempty names own/release the temporary string and
  // select the program before enabling the same +0x20 word.
  return [
    'getController',
    'controllerLookup',
    'setVoiceSelector',
    'enableVoiceSelector',
    'selectVoice',
    'ownedSelectorString',
    'releaseSelectorString',
  ].every((role) => reader.callee(role, code[role]));
}

/**
 * Each extra entry owns its producer, switch destination and semantic callees.
 * Fork roles so a missing subfeature cannot grant or erase its neighbours.
 * @param {ContractReader} base
 */
function modelCommands(base) {
  /** @type {[number[], number, string[]][]} */
  const groups = [
    [[910], 491, ['resolveEmoteVM', 'poseAttributes', 'findPoseAttribute']],
    [
      [911, 912, 913],
      492,
      [
        'poseVariables',
        'setVariableSpeed',
        'setAllVariableSpeeds',
        'variableLookup',
        'assignVariableString',
        'compareVariableString',
        'compareVariableBytes',
      ],
    ],
    [
      [914, 915, 916],
      494,
      [
        'poseVariables',
        'setVariableScale',
        'setAllVariableScales',
        'variableLookup',
        'assignVariableString',
        'compareVariableString',
        'compareVariableBytes',
      ],
    ],
    [[918], 497, ['setPoseMode']],
    [[919], 498, ['applyPoseTone']],
    [
      [920],
      500,
      [
        'pausePoseInertia',
        'pauseInertiaEntry',
        'variableLookup',
        'compareVariableString',
        'compareVariableBytes',
        'ownedPoseString',
        'releasePoseString',
        'assignVariableString',
      ],
    ],
    [
      [929],
      505,
      [
        'startPoseSpline',
        'ownedPoseString',
        'releasePoseString',
        'assignVariableString',
        'copyPoseString',
        'erasePoseString',
        'reservePoseString',
      ],
    ],
    [[930], 506, ['stopPoseSpline']],
    [[931], 507, ['setPoseFade']],
    [[962], 493, ['poseVariables', 'resetVariableScales']],
    [
      [917],
      495,
      [
        'syncPoseManagers',
        'setModelBody',
        'parseBodySelector',
        'splitBodySelector',
        'nextBodyToken',
        'appendBodyToken',
        'applyBodySelector',
        'queryBodySelector',
        'copyBodyToken',
        'findBodyDefinition',
        'resolveBodyCurve',
        'clearBodyVariables',
        'applyBodyValues',
        'copyBodyVector',
        'appendPoseString',
        'destroyPoseStrings',
        'refreshBodyBounds',
        'queryModelBounds',
        'queryPoseBounds',
        'variableLookup',
        'assignVariableString',
        'compareVariableString',
        'compareVariableBytes',
        'copyPoseString',
        'erasePoseString',
        'reservePoseString',
      ],
    ],
    [
      [926],
      496,
      [
        'resolveEmoteVM',
        'getModelBody',
        'modelTreeLookup',
        'queryBodySelector',
        'appendPoseString',
        'destroyPoseStrings',
        'clearPoseStrings',
        'copyPoseString',
        'assignVariableString',
        'erasePoseString',
        'reservePoseString',
      ],
    ],
    [
      [927],
      503,
      [
        'setModelBlink',
        'setPoseBlink',
        'configureBlink',
        'resetBlink',
        'clearAutomaticVariable',
        'variableLookup',
        'assignVariableString',
        'compareVariableString',
        'compareVariableBytes',
      ],
    ],
    [
      [928],
      504,
      [
        'setModelLip',
        'setPoseLip',
        'configureLip',
        'resetLip',
        'clearAutomaticVariable',
        'variableLookup',
        'assignVariableString',
        'compareVariableString',
        'compareVariableBytes',
      ],
    ],
    [[924], 502, ['resetLipBank']],
  ];
  const result = [];
  for (const [slots, message, callees] of groups) {
    for (const slot of slots) {
      const reader = new ContractReader(base.bytes, base.inspection);
      reader.roles = new Map(base.roles);
      if (!reader.match(reader.inspection.slotOffset(slot), code[`emoteMain${slot}`])) continue;
      const receiver = reader.inspection.rawFromVA(reader.roles.get('m2Receiver') ?? 0);
      // These relative instruction positions belong to the receiver shape already
      // matched by m2Driver; they are not executable addresses or build identities.
      if (
        !reader.match(receiver + 2607, '33c0eb19') ||
        !reader.match(receiver + 2636, code.emoteReceiverReturn)
      )
        continue;
      // The receiver's actual range branch owns this dispatch. A matching
      // block elsewhere in the scan window cannot replace a broken live switch.
      if (!reader.callee('m2ExtendedDispatch', code.m2ExtendedDispatch)) continue;
      const table = reader.inspection.rawFromVA(reader.roles.get('m2ExtendedCases') ?? 0),
        at = table + (message - 487) * 4;
      if (
        table < 0 ||
        at + 4 > reader.bytes.length ||
        !reader.match(
          reader.inspection.rawFromVA(reader.view.getUint32(at, true)),
          code[`emoteCase${message}`],
        )
      )
        continue;
      if (!callees.every((role) => reader.callee(role, code[role])) || !ownedStringClosure(reader))
        continue;
      // Controller selection may be in the receiver or the manager. Both use
      // owned twelve-byte entries, rather than inferring a valid model pointer.
      if (
        message !== 498 &&
        ((reader.roles.has('poseController') &&
          !reader.callee('poseController', code.poseController)) ||
          !reader.callee('poseControllerLookup', code.poseControllerLookup))
      )
        continue;
      if (
        ![...reader.roles.keys()]
          .filter((role) => role.startsWith('bodyLiteral'))
          .every((role) => reader.callee(role, code[role]))
      )
        continue;
      if (message === 493) {
        const one = reader.inspection.rawFromVA(reader.roles.get('poseFloatOne') ?? 0);
        if (one < 0 || reader.view.getUint32(one, true) !== 0x3f800000) continue;
      }
      result.push(slot);
    }
  }
  return result;
}

/** @param {ContractReader} base */
function globalCommands(base) {
  /** @type {[number, string[]][]} */
  const groups = [
    [
      922,
      [
        'readM2Settings',
        'makeSettingsPath',
        'readSettingsFile',
        'settingsInteger',
        'readSettingsPath',
        'parseSettingsInteger',
        'destroySettingsXML',
        'nextSettingsEntry',
      ],
    ],
    [
      923,
      [
        'writeM2Settings',
        'makeSettingsPath',
        'newSettingsXML',
        'writeSettingsInteger',
        'writeSettingsPath',
        'writeSettingsFile',
        'destroySettingsXML',
      ],
    ],
    [
      932,
      [
        'configureAllModels',
        'configureModelControllers',
        'applyModelSettings',
        'configurePoseInertia',
        'configureInertiaLevel',
        'configureInertiaEnabled',
        'nextSettingsEntry',
        'configureBlink',
        'configureLip',
        'resetBlink',
        'resetLip',
        'clearAutomaticVariable',
      ],
    ],
  ];
  const slots = [];
  for (const [slot, methods] of groups) {
    const reader = new ContractReader(base.bytes, base.inspection);
    reader.roles = new Map(base.roles);
    if (
      !reader.match(reader.inspection.slotOffset(slot), code[`emoteMain${slot}`]) ||
      !reader.callee('managerConstructor', code.settingsManagerBridge) ||
      !['m2SettingsConstructor', 'emptyModelSettings', 'emptyPartSettings', ...methods].every(
        (role) => reader.callee(role, code[role]),
      )
    )
      continue;
    if (!ownedStringClosure(reader)) continue;
    if (
      ![...reader.roles.keys()]
        .filter((role) => role.startsWith('configLiteral'))
        .every((role) => reader.callee(role, code[role]))
    )
      continue;
    slots.push(slot);
  }
  return slots;
}

/** @param {ContractReader} reader @param {string} library @param {string} symbol */
export function platformImport(reader, library, symbol) {
  try {
    const { view, inspection, bytes } = reader,
      optional = view.getUint32(60, true) + 24,
      imageBase = view.getUint32(optional + 28, true),
      imports = inspection.rawFromVA(imageBase + view.getUint32(optional + 104, true));
    if (imports < 0) return null;
    for (let at = imports; at + 20 <= Math.min(imports + 4096, bytes.length); at += 20) {
      const name = view.getUint32(at + 12, true);
      if (!name) break;
      if (!reader.string(library, inspection.rawFromVA(imageBase + name))) continue;
      const names = view.getUint32(at, true),
        iat = view.getUint32(at + 16, true),
        table = inspection.rawFromVA(imageBase + (names || iat));
      if (table < 0) return null;
      for (let i = 0; i < 1024 && table + i * 4 + 4 <= bytes.length; i++) {
        const value = view.getUint32(table + i * 4, true);
        if (!value) break;
        if (
          !(value & 0x80000000) &&
          reader.string(symbol, inspection.rawFromVA(imageBase + value) + 2)
        )
          return imageBase + iat + i * 4;
      }
    }
  } catch {
    /* A missing platform contract cannot erase other model evidence. */
  }
  return null;
}

/**
 * Main458 owns both the signature-stripped 256-byte and default 64-byte lists.
 * Main459 consumes the same owner layout through its current stride field.
 * @param {ContractReader} reader
 */
function headerCGLists(reader) {
  if (
    !reader.match(reader.inspection.slotOffset(458), cglCode.main458) ||
    !reader.match(reader.inspection.slotOffset(459), cglCode.main459) ||
    !reader.callee('format', code.format)
  )
    return false;
  for (const [role, pattern] of [
    ['cglLoadList', cglCode.loadList],
    ['cglRegisterGroup', cglCode.registerGroup],
    ['cglFindGroup', cglCode.findGroup],
    ['cglAllocate', cglCode.allocate],
    ['cglRelease', cglCode.release],
    ['cglCopyBytes', cglCode.copyBytes],
  ])
    if (!reader.callee(role, pattern)) return false;
  if (
    !reader.string(
      'config',
      reader.inspection.rawFromVA(reader.roles.get('cglConfigLiteral') ?? 0),
    ) ||
    !reader.match(
      reader.inspection.rawFromVA(reader.roles.get('cglDiagnosticLiteral') ?? 0),
      '4347',
    )
  )
    return false;
  return ['HeapAlloc', 'HeapFree'].every((symbol) =>
    ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'].some((library) => {
      const imported = platformImport(reader, library, symbol);
      return imported !== null && imported === reader.roles.get('cgl' + symbol);
    }),
  );
}

/**
 * Both task/direct persistence wrappers own the same byte-sized transfer.
 * The producer always emits a zero DWORD plus 48-byte records; the consumer
 * also admits original 40-byte records. String helpers use 72-byte records.
 * @param {ContractReader} reader
 */
function modernHistoryRecords(reader) {
  const wrappers = /** @type {const} */ ([
    [234, 'main234'],
    [239, 'main239'],
    [249, 'main249'],
    [385, 'main385'],
    [386, 'main386'],
  ]);
  if (
    !wrappers.every(([slot, key]) =>
      reader.match(reader.inspection.slotOffset(slot), historyCode[key]),
    )
  )
    return false;
  for (const [role, pattern] of [
    ['historyEncode', historyCode.encode],
    ['historyDecode', historyCode.decode],
    ['historyStringsEncode', historyCode.stringsEncode],
    ['historyStringsDecode', historyCode.stringsDecode],
    ['historyGlobalWrite', historyCode.globalWrite],
    ['historyGlobalRead', historyCode.globalRead],
    ['historyAllocate', cglCode.allocate.replaceAll('cgl', 'history')],
    ['historyRelease', cglCode.release.replaceAll('cgl', 'history')],
    ['historyCopyBytes', cglCode.copyBytes.replaceAll('cgl', 'history')],
  ])
    if (!reader.callee(role, pattern)) return false;
  return ['HeapAlloc', 'HeapFree'].every((symbol) =>
    ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'].some((library) => {
      const imported = platformImport(reader, library, symbol);
      return imported !== null && imported === reader.roles.get('history' + symbol);
    }),
  );
}

/**
 * A live Main1002 owns the formatter, destination pointer, singleton and ordered
 * replacement map. Its constructor calls the configuration producer on that
 * same owner; the byte search/replacement and duplicate-preserving insert are
 * complete subcontracts, not permission inferred from an SDK label.
 * @param {ContractReader} reader
 */
function scriptReplacements(reader) {
  const formatter = code.format.replace('@c(_)', '@c(replacementVMBytes)');
  if (
    !reader.match(reader.inspection.slotOffset(1002), replacementCode.main1002) ||
    !reader.callee('format', formatter) ||
    !reader.callee('replacementDriver', replacementCode.driver) ||
    !reader.callee('replacementApply', replacementCode.apply) ||
    !reader.callee('replacementSearch', replacementCode.search) ||
    reader.find(replacementCode.actorConstructor) < 0 ||
    !reader.callee('replacementLoadConfig', replacementCode.configLoader) ||
    !reader.callee('replacementConfigBuilder', replacementCode.configBuilder) ||
    !reader.callee('replacementInsertRule', replacementCode.insertRule)
  )
    return false;
  const field = reader.roles.get('replacementMap');
  if (field === undefined || field < 4 || field > 0x100000 || field % 4) return false;
  return [
    ['replacementRuleFormat', 'r%02d'],
    ['replacementTag1', 'replace'],
    ['replacementTag2', 'replace'],
    ['replacementScript1', 'SCRIPT'],
    ['replacementScript2', 'SCRIPT'],
    ['replacementFind', 'find'],
    ['replacementRep', 'rep'],
  ].every(([role, value]) =>
    reader.string(value, reader.inspection.rawFromVA(reader.roles.get(role) ?? 0)),
  );
}

/**
 * Append, restore and prune share a 20-byte chained header, byte-counted path
 * extras and the same selected variable/string bank codecs. The configuration
 * factory binds their local-range consumer to the actual XML producer.
 * @param {ContractReader} reader
 */
function sceneCheckpoints(reader) {
  if (
    !reader.match(reader.inspection.slotOffset(991), checkpointCode.main991) ||
    !reader.match(reader.inspection.slotOffset(992), checkpointCode.main992)
  )
    return null;
  let twoArgPrune = false;
  if (!reader.match(reader.inspection.slotOffset(994), checkpointCode.main994)) {
    if (!reader.match(reader.inspection.slotOffset(994), checkpointCode.main994TwoArgs))
      return null;
    twoArgPrune = true;
  }
  if (!reader.callee('format', code.format.replace('@c(_)', '@c(checkpointVMBytes)'))) return null;
  let preSameIdLayout = false;
  if (!reader.callee('checkpointSelector', checkpointCode.selector)) {
    const preSelector = checkpointCode.selector
      .replace('b4bf0000', 'acbe0000')
      .replace('b8bf0000', 'b0be0000');
    if (!reader.callee('checkpointSelector', preSelector)) return null;
    preSameIdLayout = true;
  }
  const variantChecks = twoArgPrune
    ? /** @type {const} */ ([
        ['checkpointAppend', checkpointCode.appendTwoArg],
        ['checkpointRestore', checkpointCode.restoreTwoArg],
        ['checkpointRemovePaths', checkpointCode.removePathsAfter],
      ])
    : /** @type {const} */ ([
        ['checkpointAppend', checkpointCode.append],
        ['checkpointRestore', checkpointCode.restore],
        ['checkpointPrune', checkpointCode.prune],
        ['checkpointSetValue', checkpointCode.setValue],
        ['checkpointRemovePaths', checkpointCode.removePaths],
      ]);
  for (const [role, pattern] of variantChecks) if (!reader.callee(role, pattern)) return null;
  const subcontracts = /** @type {const} */ ([
    'selectorRelease',
    'lastPath',
    'getExtra',
    'setExtra',
    'variableGet',
    'variableSet',
    'stringsEncode',
    'stringsDecode',
    'stringGet',
    'stringSet',
    'stringOpen',
    'stringClose',
    'appendStringID',
    'deflate',
    'inflate',
  ]);
  for (const name of subcontracts)
    if (!reader.callee('checkpoint' + name[0].toUpperCase() + name.slice(1), checkpointCode[name]))
      return null;
  const resolvePattern = preSameIdLayout
    ? checkpointCode.resolveConfig.replace('880a0000', '84090000').replace('680a0000', '64090000')
    : checkpointCode.resolveConfig;
  if (!reader.callee('checkpointResolveConfig', resolvePattern)) return null;
  if (!preSameIdLayout) {
    if (
      reader.find(checkpointCode.actorFactory) < 0 ||
      !reader.callee('checkpointActorConstructor', replacementCode.actorConstructor) ||
      !reader.callee('replacementLoadConfig', replacementCode.configLoader) ||
      !reader.callee('replacementConfigBuilder', replacementCode.configBuilder)
    )
      return null;
    const builder = reader.inspection.rawFromVA(reader.roles.get('replacementConfigBuilder') ?? 0),
      length = replacementCode.configBuilder
        .split(' ')
        .reduce((size, token) => size + (token.startsWith('@') ? 4 : token.length / 2), 0);
    if (
      builder < 0 ||
      reader.find(checkpointCode.localRanges, builder, builder + length) < 0 ||
      reader.roles.get('checkpointXMLText') !== reader.roles.get('replacementXMLText')
    )
      return null;
  } else {
    const preActorFactory = checkpointCode.actorFactory
      .replace('6854110200', '68 @u(checkpointActorSize) ')
      .replace('8d8128090100', '8d81 @u(checkpointActorTail) ');
    if (reader.find(preActorFactory) < 0) return null;
    const actorSize = reader.roles.get('checkpointActorSize') ?? 0;
    if (actorSize < 0x20000 || actorSize > 0x22000) return null;
    const preLocalRangesNoJmp = checkpointCode.localRanges.replace(
      '8dbec8c1000033f6eb068d9b00000000',
      '8dbec0c0000033f68d9b00000000',
    );
    const preLocalRangesJmp = checkpointCode.localRanges.replace('8dbec8c10000', '8dbec0c00000');
    if (reader.find(preLocalRangesNoJmp) < 0 && reader.find(preLocalRangesJmp) < 0) return null;
  }
  if (
    ![
      ['checkpointConfigTag', 'config'],
      ['checkpointStringsTag', 'localstr'],
      ['checkpointListSeparator', ','],
      ['checkpointEmptyDefault', ''],
      ['checkpointPathFormat', '%s/%s'],
      ['checkpointExtraDiagnostic', 'SetExDataToPath %d'],
      ['checkpointDeflateVersion', '1.2.3'],
      ['checkpointInflateVersion', '1.2.3'],
      ['checkpointLocalFormat', 'local%d'],
      ['checkpointLocalStart', 'start'],
      ['checkpointLocalFlag1', 'flag'],
      ['checkpointLocalGame1', 'GAME'],
      ['checkpointLocalCount', 'count'],
      ['checkpointLocalFlag2', 'flag'],
      ['checkpointLocalGame2', 'GAME'],
      ['checkpointGlobalFormat', 'global%d'],
      ['checkpointGlobalStart', 'start'],
      ['checkpointGlobalFlag1', 'flag'],
      ['checkpointGlobalGame1', 'GAME'],
      ['checkpointGlobalCount', 'count'],
      ['checkpointGlobalFlag2', 'flag'],
      ['checkpointGlobalGame2', 'GAME'],
    ].every(([role, value]) =>
      reader.string(value, reader.inspection.rawFromVA(reader.roles.get(role) ?? 0)),
    )
  )
    return null;
  return checkpointMemory(reader) ? { twoArgPrune } : null;
}

/** @param {ContractReader} reader */
function checkpointMemory(reader) {
  for (const [role, pattern] of [
    ['checkpointAllocate', cglCode.allocate.replaceAll('cgl', 'checkpoint')],
    ['checkpointRelease', cglCode.release.replaceAll('cgl', 'checkpoint')],
    ['checkpointCopyBytes', cglCode.copyBytes.replaceAll('cgl', 'checkpoint')],
  ])
    if (!reader.callee(role, pattern)) return false;
  return ['HeapAlloc', 'HeapFree'].every((symbol) =>
    ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'].some((library) => {
      const imported = platformImport(reader, library, symbol);
      return imported !== null && imported === reader.roles.get('checkpoint' + symbol);
    }),
  );
}

/**
 * The later slots retain the complete 28-byte display-log producer, while the
 * scene path's extra payload has its independently proved modern owner layout.
 * @param {ContractReader} reader
 */
function canonicalHistory(reader) {
  if (
    !reader.match(reader.inspection.slotOffset(977), code.main966) ||
    !reader.match(reader.inspection.slotOffset(978), pathCode.main978) ||
    !reader.match(reader.inspection.slotOffset(980), code.main969) ||
    !['format', 'appendPath', 'appendHistoryRecord', 'growHistoryQueue', 'messageCount'].every(
      (role) => reader.callee(role, code[role]),
    ) ||
    !reader.callee('checkpointGlobalRaw', pathCode.globalRaw) ||
    !reader.callee('checkpointSetExtra', checkpointCode.setExtra)
  )
    return false;
  return checkpointMemory(reader);
}

/**
 * Effective volume getters (slots 964 and optional 995) share the proved
 * expanded sound tree owner, parts vector, master fields and lowercasing.
 * @param {ContractReader} reader
 */
function soundEffectiveVolumeSlots(reader) {
  if (!expandedSoundQueries(reader).length) return [];
  const baseRoles = new Map(reader.roles);
  const callee192Mute = effectiveSoundCode.calleeMute
    .replaceAll('b89d829753', 'b8abaaaa2a')
    .replaceAll('c1fa06', 'c1fa05')
    .replaceAll('81c7c4000000', '81c7c0000000');
  const variants = [
    {
      callee: callee192Mute,
      fn: effectiveSoundCode.filenameMatch192Mute,
      cat: effectiveSoundCode.categoryMatch192Mute,
      volHex: '9c000000',
      voiceHex: 'a8000000',
    },
    {
      callee: effectiveSoundCode.calleeNoMute192,
      fn: effectiveSoundCode.filenameMatch192NoMute,
      cat: effectiveSoundCode.categoryMatch192NoMute,
      volHex: '9c000000',
      voiceHex: null,
    },
    {
      callee: effectiveSoundCode.calleeMute,
      fn: effectiveSoundCode.filenameMatch196Mute,
      cat: effectiveSoundCode.categoryMatch196Mute,
      volHex: 'a0000000',
      voiceHex: 'ac000000',
    },
  ];
  for (const variant of variants) {
    reader.roles = new Map(baseRoles);
    if (
      !reader.match(reader.inspection.slotOffset(964), effectiveSoundCode.wrapper) ||
      !reader.callee('effectiveCallee', variant.callee) ||
      !reader.callee('effFilenameMatch', variant.fn)
    )
      continue;
    const baseFnMatch = reader.roles.get('effFilenameMatch');
    if (baseFnMatch === undefined) continue;
    reader.roles.set('effBaseFilenameMatch', baseFnMatch);
    if (!reader.callee('effCategoryMatch', variant.cat)) continue;
    const slots = [964];
    if (variant.voiceHex && 995 < reader.inspection.main.count) {
      const voice = new ContractReader(reader.bytes, reader.inspection);
      voice.roles = new Map(baseRoles);
      voice.roles.set('effBaseFilenameMatch', baseFnMatch);
      if (
        voice.match(reader.inspection.slotOffset(995), effectiveSoundCode.wrapper) &&
        voice.callee('effectiveCallee', variant.callee) &&
        voice.callee('effFilenameMatch', variant.fn.replaceAll(variant.volHex, variant.voiceHex)) &&
        voice.callee('effCategoryMatch', variant.cat.replaceAll(variant.volHex, variant.voiceHex))
      )
        slots.push(995);
    }
    return slots;
  }
  return [];
}

/**
 * Extended screen-effect wrappers (slots 967..972) emit six consecutive raw
 * screen messages. Returns the base raw message ID (slot 967) for drift checks.
 * @param {ContractReader} reader
 */
function screenEffectExtraBase(reader) {
  const slots = /** @type {const} */ ([967, 968, 969, 970, 971, 972]);
  if (
    !slots.every((slot) =>
      reader.match(reader.inspection.slotOffset(slot), screenExtraCode[`main${slot}`]),
    )
  )
    return null;
  const base = reader.roles.get('screenMsg967');
  if (base === undefined || base < 300 || base > 500) return null;
  if (!slots.every((slot, index) => reader.roles.get(`screenMsg${slot}`) === base + index))
    return null;
  return base;
}

/**
 * Plane movie and plane effect wrappers share the same formatter, category
 * resolver and -2 planeMovie raw channel (41/42 load, 85/86 borrow).
 * @param {ContractReader} reader
 */
function planeEffect(reader) {
  const slots = /** @type {const} */ ([701, 702, 988, 989]);
  if (
    !slots.every((slot) =>
      reader.match(reader.inspection.slotOffset(slot), planeEffectCode[`main${slot}`]),
    ) ||
    !reader.callee('format', code.format)
  )
    return false;
  return (
    reader.string('movie', reader.inspection.rawFromVA(reader.roles.get('planeMovieTag') ?? 0)) &&
    reader.string('veff', reader.inspection.rawFromVA(reader.roles.get('planeEffectTag') ?? 0))
  );
}

/**
 * Slot 990 (globalFile.removeFile) constructs a temporary kcGlobalFile, formats
 * the filename beneath task+0xc0 and invokes KERNEL32!DeleteFileA.
 * @param {ContractReader} reader
 */
function globalFileRemoveFile(reader) {
  if (
    !reader.match(reader.inspection.slotOffset(990), removeFileCode.main990) ||
    !reader.callee('format', code.format) ||
    (!reader.callee('checkpointGlobalCreate', pathCode.globalCreate) &&
      !reader.callee(
        'checkpointGlobalCreate',
        pathCode.globalCreate.replaceAll('00000800', '00000100'),
      )) ||
    !reader.callee('removeFileRun', removeFileCode.removeFileRun) ||
    !reader.callee('removeFileDelete', removeFileCode.removeFileDelete) ||
    !reader.callee('removeFileDtor', removeFileCode.removeFileDtor) ||
    !reader.callee('checkpointAllocate', cglCode.allocate.replaceAll('cgl', 'checkpoint')) ||
    !reader.callee('checkpointRelease', cglCode.release.replaceAll('cgl', 'checkpoint'))
  )
    return false;
  const sep = reader.inspection.rawFromVA(reader.roles.get('removeFileSep') ?? 0);
  if (sep < 0 || sep + 2 > reader.bytes.length) return false;
  if (reader.bytes[sep] !== 0x5c || reader.bytes[sep + 1] !== 0) return false;
  const hasImport = (/** @type {string} */ role, /** @type {string} */ symbol) =>
    ['KERNEL32.dll', 'KERNEL32.DLL', 'kernel32.dll'].some((library) => {
      const imported = platformImport(reader, library, symbol);
      return imported !== null && imported === reader.roles.get(role);
    });
  return (
    hasImport('checkpointHeapAlloc', 'HeapAlloc') &&
    hasImport('checkpointHeapFree', 'HeapFree') &&
    hasImport('removeFileDeleteFileA', 'DeleteFileA')
  );
}

/**
 * Optional plugin main slots (965, 966, 974, 975, 976) that share slot 0's exact
 * no-op body (mov eax, 2; ret 0x10) when E-mote or JavaScript are not linked.
 * @param {ContractReader} reader
 */
function reservedNoopMainSlots(reader) {
  const noop = 'b802000000c21000';
  if (!reader.match(reader.inspection.slotOffset(0), noop)) return [];
  const slot0VA = reader.view.getUint32(reader.inspection.main.rawOffset, true);
  const result = [];
  for (const slot of [965, 966, 974, 975, 976, 1006]) {
    if (slot >= reader.inspection.main.count) continue;
    const va = reader.view.getUint32(reader.inspection.main.rawOffset + slot * 4, true);
    if (va === slot0VA && reader.match(reader.inspection.slotOffset(slot), noop)) result.push(slot);
  }
  return result;
}

/**
 * Raw GlobalFile transfers, metadata copying and last-path reads agree on the
 * same 48-byte payload and 8-byte links. Copying a path clears its destination
 * first and copies names/positions without borrowing strings or extra buffers.
 * Base slots [979, 981, 982] are proved independently when slot 993 is absent.
 * @param {ContractReader} reader
 */
function canonicalScenePathSlots(reader) {
  const baseSlots = /** @type {const} */ ([979, 981, 982]),
    baseHelpers = /** @type {const} */ (['copyExtra', 'globalFromRaw', 'globalCreate']);
  if (
    !baseSlots.every((slot) =>
      reader.match(reader.inspection.slotOffset(slot), pathCode[`main${slot}`]),
    ) ||
    !baseHelpers.every((name) =>
      reader.callee('checkpoint' + name[0].toUpperCase() + name.slice(1), pathCode[name]),
    ) ||
    !reader.callee('checkpointGetExtra', checkpointCode.getExtra) ||
    !reader.callee('checkpointLastPath', checkpointCode.lastPath) ||
    !checkpointMemory(reader)
  )
    return [];
  const slots = [979, 981, 982];
  if (
    993 < reader.inspection.main.count &&
    reader.match(reader.inspection.slotOffset(993), pathCode.main993) &&
    /** @type {const} */ (['copyPath', 'insertNode', 'allocateNode']).every((name) =>
      reader.callee('checkpoint' + name[0].toUpperCase() + name.slice(1), pathCode[name]),
    )
  )
    slots.push(993);
  return slots;
}

/** @param {ContractReader} base */
function reportCommand(base) {
  const reader = new ContractReader(base.bytes, base.inspection);
  reader.roles = new Map(base.roles);
  if (
    !reader.match(reader.inspection.slotOffset(933), code.emoteMain933) ||
    !reader.callee('loadModel', code.reportLoadModel) ||
    ![
      'modelReport',
      'poseControllerLookup',
      'queryReportVariables',
      'appendReportVariable',
      'destroyReportVariables',
      'normaliseReportString',
      'reportUTF8ToACP',
      'copyModelReport',
      'reportFormat',
      'reportZero',
      'setModelReportFile',
      'setReportFile',
      'setModelReportCharacter',
      'setReportCharacter',
      'setModelReportMotion',
      'setReportMotion',
      'setReportName',
      'convertReportName',
      'clearReportName',
      'copyPoseString',
      'ownedPoseString',
      'releasePoseString',
      'assignVariableString',
      'erasePoseString',
      'reservePoseString',
    ].every((role) => reader.callee(role, code[role]))
  )
    return false;
  if (
    ![...reader.roles.keys()]
      .filter((role) => role.startsWith('reportLiteral'))
      .every((role) => reader.callee(role, code[role]))
  )
    return false;
  /** @type {[string, string[]][]} */
  const imports = [
    ['USER32.dll', ['OpenClipboard', 'EmptyClipboard', 'SetClipboardData', 'CloseClipboard']],
    [
      'KERNEL32.dll',
      [
        'lstrlenA',
        'lstrcpyA',
        'GlobalAlloc',
        'GlobalLock',
        'GlobalUnlock',
        'MultiByteToWideChar',
        'WideCharToMultiByte',
      ],
    ],
  ];
  return imports.every(([library, symbols]) =>
    symbols.every(
      (symbol) => reader.roles.get(symbol + 'IAT') === platformImport(reader, library, symbol),
    ),
  );
}

/** @param {ContractReader} reader */
function activeFes(reader) {
  /** @param {string} name @param {string} pattern */
  const findHeadHandler = (name, pattern) => {
    for (
      let at = reader.bytes.indexOf(name.charCodeAt(0));
      at >= 0;
      at = reader.bytes.indexOf(name.charCodeAt(0), at + 1)
    ) {
      if (
        at + 36 <= reader.bytes.length &&
        reader.string(name, at) &&
        reader.match(reader.inspection.rawFromVA(reader.view.getUint32(at + 32, true)), pattern)
      )
        return true;
    }
    return false;
  };
  const tick = reader.virtualMethod('.?AVkcTaskFEScript@@', 2);
  if (tick < 0) return false;
  const initialRoles = new Map(reader.roles);

  // Path 1: Mid-era MSVC (2.6.1.67..71) frame-pointer handlers + deque active queue.
  if (
    findHeadHandler('lockactive', code.lockActive) &&
    findHeadHandler('resetactive', code.resetActive) &&
    reader.callee('appendActiveRecord', code.appendActiveRecord) &&
    reader.callee('growActiveQueue', code.growActiveQueue)
  ) {
    const baseRoles = new Map(reader.roles);
    const midVariants = [
      { rec: 'c008', lock: 'c408', reset: 'd008' },
      { rec: 'c408', lock: 'c808', reset: 'd408' },
    ];
    for (const { rec, lock, reset } of midVariants) {
      reader.roles = new Map(baseRoles);
      const dispatch = code.activeRecordDispatch.replaceAll('c008', rec);
      if (
        reader.find(dispatch, tick, tick + 5120) < 0 ||
        !reader.callee('popActiveRecord', code.popActiveRecord)
      )
        continue;
      const cases = reader.inspection.rawFromVA(reader.roles.get('activeCases') ?? 0);
      if (cases < 0 || cases + 23 * 4 > reader.bytes.length) continue;
      const resetAt = reader.inspection.rawFromVA(reader.view.getUint32(cases + 11 * 4, true)),
        lockAt = reader.inspection.rawFromVA(reader.view.getUint32(cases + 22 * 4, true));
      const lockOk = reader.match(lockAt, code.activeRecordLock.replace('c408', lock));
      const resetOk = [
        ['6a59', '688d000000'],
        ['6a5b', '688f000000'],
      ].some(([planeMsg, clearMsg]) =>
        reader.match(
          resetAt,
          code.activeRecordReset
            .replace('d008', reset)
            .replaceAll('6a59', planeMsg)
            .replace('688d000000', clearMsg),
        ),
      );
      if (lockOk && resetOk) return true;
    }
  }

  // Path 2: Legacy engine63 family (2.6.1.37..62) FPO handlers + tick switch (11=resetactive, 22=lockactive).
  const legacyLockActiveBase =
    '81ec18040000a1 @d(_) 33c489842414040000538b9c242c040000568bb42424040000578d44240c6a145033ffe8 @c(_) 83c4088d4c2420518b0e6a0153e8 @c(_) 85c0740f8b4e248d54242052e8 @c(_) 8bf88b8ebc0500008d44240c50c744241016000000897c2414c744241800000000c744241c00000000c744242000000000e8 @c(appendActiveRecordLegacy) 8b8c24200400005f5e5b33ccb8fdffffffe8 @c(_) 81c418040000c21400';
  const legacyResetActiveBase =
    '83ec148b4c24188b89bc05000033c08944240489442408894424108d042450c74424040b000000c744241024000000e8 @c(appendActiveRecordLegacy) 33c083c414c21400';
  const legacyAppend =
    '568bf18b461c4039461477076a01e8 @c(_) 8b4614578b7e18037e1c3bc777022bf88b4e10833cb90075106a14e8 @c(_) 8b561083c4048904ba8b46108b04b85f85c074208b4c24088b1189108b51048950048b51088950088b510c89500c8b4910894810ff461c5ec20400';
  const legacyVariants = [
    {
      queue: 'bc05',
      rec: 'dc08',
      maxCase: '28',
      lock: 'e008',
      resetHead:
        '8b9c24ec0800008bcee8 @c(_) 80bee0010000008dbee0010000743b8b96a00100008b068d4c2420518b4e046a016a006a006a57528b5010518bceffd2',
    },
    {
      queue: 'bc05',
      rec: 'e408',
      maxCase: '2a',
      lock: 'e808',
      resetHead:
        '8b9c24f40800008bcee8 @c(_) 80bee0010000008dbee0010000743b8b96a00100008b068d4c241c518b4e046a016a006a006a59528b5010518bceffd2',
    },
    {
      queue: '9c05',
      rec: 'bc08',
      maxCase: '26',
      lock: 'c008',
      resetHead:
        '8b9c24cc0800008bcee8 @c(_) 80bee0010000008dbee001000074398b96a00100008b068d4c2424518b4e046a0155556a57528b5010518bceffd2',
    },
  ];
  for (const { queue, rec, maxCase, lock, resetHead } of legacyVariants) {
    reader.roles = new Map(initialRoles);
    const legacyLockActive = legacyLockActiveBase.replace('bc05', queue);
    const legacyResetActive = legacyResetActiveBase.replace('bc05', queue);
    const legacyDispatch = `8b8424${rec}000083f8${maxCase}0f87 @c(_) ff2485 @d(activeCases)`;
    if (
      !findHeadHandler('lockactive', legacyLockActive) ||
      !findHeadHandler('resetactive', legacyResetActive) ||
      !reader.callee('appendActiveRecordLegacy', legacyAppend) ||
      reader.find(legacyDispatch, tick, tick + 5120) < 0
    )
      continue;
    const cases = reader.inspection.rawFromVA(reader.roles.get('activeCases') ?? 0);
    if (cases < 0 || cases + 23 * 4 > reader.bytes.length) continue;
    const resetAt = reader.inspection.rawFromVA(reader.view.getUint32(cases + 11 * 4, true)),
      lockAt = reader.inspection.rawFromVA(reader.view.getUint32(cases + 22 * 4, true)),
      legacyLock = `8b8c24${lock}0000898e9c030000e9 @c(_)`;
    if (reader.match(resetAt, resetHead) && reader.match(lockAt, legacyLock)) return true;
  }
  return false;
}

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection */
export function nativeMidActiveFESEvidence(bytes, inspection) {
  try {
    return activeFes(new ContractReader(bytes, inspection));
  } catch {
    return false;
  }
}

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection */
export function nativeMidSoundLevelsEvidence(bytes, inspection) {
  try {
    const reader = new ContractReader(bytes, inspection);
    return m2Driver(reader) && soundLevels(reader);
  } catch {
    return false;
  }
}

/**
 * Prove pre-2.6.1.23 task factory layout where kind 46 constructs kcTaskMesList
 * and kind 47 constructs kcTaskStringPlane2 (without kcTaskStringPlaneNv).
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 */
export function nativeEarlyTextTaskKind47Evidence(bytes, inspection) {
  try {
    const reader = new ContractReader(bytes, inspection);
    const mesListVtableRaw = reader.vtableRaw('.?AVkcTaskMesList@@'),
      stringPlane2VtableRaw = reader.vtableRaw('.?AVkcTaskStringPlane2@@');
    if (mesListVtableRaw < 0 || stringPlane2VtableRaw < 0) return false;
    if (reader.find(earlyFactoryCode.factory47) < 0) return false;
    const cases = inspection.rawFromVA(reader.roles.get('earlyFactoryCases') ?? 0);
    if (cases < 0 || cases + 48 * 4 > bytes.length) return false;
    const case46 = inspection.rawFromVA(reader.view.getUint32(cases + 46 * 4, true)),
      case47 = inspection.rawFromVA(reader.view.getUint32(cases + 47 * 4, true));
    if (
      !reader.match(case46, earlyFactoryCode.case46MesList) ||
      !reader.match(case47, earlyFactoryCode.case47StringPlane2)
    )
      return false;
    const mesListCtor = inspection.rawFromVA(reader.roles.get('earlyMesListCtor') ?? 0),
      stringPlane2Ctor = inspection.rawFromVA(reader.roles.get('earlyStringPlane2Ctor') ?? 0);
    if (mesListCtor < 0 || stringPlane2Ctor < 0) return false;
    const checkVtable = (
      /** @type {number} */ ctorRaw,
      /** @type {number} */ expectedVtableRaw,
    ) => {
      const check = new ContractReader(bytes, inspection);
      check.roles.set('expectedVtable', inspection.vaFromRaw(expectedVtableRaw));
      return check.find(earlyFactoryCode.vtableStore, ctorRaw, ctorRaw + 128) >= 0;
    };
    return (
      checkVtable(mesListCtor, mesListVtableRaw) &&
      checkVtable(stringPlane2Ctor, stringPlane2VtableRaw)
    );
  } catch {
    return false;
  }
}

/**
 * @param {Uint8Array} bytes
 * @param {string} text
 */
function hasAsciiCString(bytes, text) {
  const len = text.length;
  if (!len || bytes.length <= len) return false;
  const first = text.charCodeAt(0),
    limit = bytes.length - len - 1;
  for (
    let at = bytes.indexOf(first, 0);
    at >= 0 && at <= limit;
    at = bytes.indexOf(first, at + 1)
  ) {
    if (bytes[at + len] !== 0) continue;
    let match = true;
    for (let i = 1; i < len; i++) {
      if (bytes[at + i] !== text.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/**
 * Decode bounded instructions across early returns inside one function by
 * following forward local branch targets, stopping on int3 padding or once
 * execution passes every observed local forward target.
 * @param {Uint8Array} bytes
 * @param {DataView} view
 * @param {number} start
 * @param {number} budget
 */
function readFunctionInstructions(bytes, view, start, budget) {
  if (start < 0 || start >= bytes.length) return null;
  /** @type {import('../pe-instructions.mjs').PEInstruction[]} */
  const all = [];
  const end = Math.min(bytes.length, start + budget);
  let at = start,
    maxTarget = start;
  while (at < end) {
    const chunk = readPEHandlerInstructions(bytes, at, end - at);
    if (!chunk || !chunk.length) break;
    let hitPadding = false;
    for (const ins of chunk) {
      if (ins.opcode === 0xcc) {
        hitPadding = true;
        break;
      }
      all.push(ins);
      let rel = null;
      if (
        ((ins.opcode >= 0x70 && ins.opcode <= 0x7f) || ins.opcode === 0xeb) &&
        ins.immediateSize === 1
      )
        rel = view.getInt8(ins.immediateOffset);
      else if (
        ((ins.opcode === 0x0f &&
          ins.opcode2 !== undefined &&
          ins.opcode2 >= 0x80 &&
          ins.opcode2 <= 0x8f) ||
          ins.opcode === 0xe9) &&
        ins.immediateSize === 4
      )
        rel = view.getInt32(ins.immediateOffset, true);
      if (rel !== null) {
        const target = ins.offset + ins.length + rel;
        if (target > ins.offset && target < end && target > maxTarget) maxTarget = target;
      }
    }
    if (hitPadding) break;
    const last = chunk[chunk.length - 1];
    at = last.offset + last.length;
    if (at > maxTarget || (at < end && bytes[at] === 0xcc)) break;
  }
  return all.length ? all : null;
}

/**
 * @param {Uint8Array} bytes
 * @param {DataView} view
 * @param {number} offset
 * @param {number} [budget]
 * @returns {number[]}
 */
function pushImm32Values(bytes, view, offset, budget = 256) {
  const instructions = readFunctionInstructions(bytes, view, offset, budget);
  if (!instructions) return [];
  /** @type {number[]} */
  const values = [];
  for (const ins of instructions) {
    if (ins.opcode === 0x68 && ins.immediateSize === 4)
      values.push(view.getUint32(ins.immediateOffset, true));
  }
  return values;
}

/**
 * Verify native E-mote dispatch directly from PE structure without depending on
 * a single build's exact bytecode layout: proves linkage (`emotedriver.dll` IAT
 * or statically-linked PSB/E-mote runtime), non-stub slot 925 (`return 1`),
 * live `kcTaskM2Plane::Message` switch covering all M2 slot message IDs, global
 * manager bridges (`922/923/932/933`), FES `M2PLANE` kind-54 load dispatch, and
 * `kcTaskM2Plane::Tick` sound-level packet pairing.
 * @param {ContractReader} reader
 */
function nativeEmoteDispatchEvidence(reader) {
  const { bytes, inspection, view } = reader;
  if (inspection.main.count < 934) return null;
  const dllImport = emoteCreateImport(reader);
  const staticLinked =
    dllImport === null &&
    hasAsciiCString(bytes, '.?AVPSBObject@@') &&
    hasAsciiCString(bytes, 'm2view.cnf') &&
    hasAsciiCString(bytes, 'm2setting.xml');
  if (dllImport === null && !staticLinked) return null;
  const linkage = dllImport !== null ? 'dll' : 'static';

  if (!reader.match(inspection.slotOffset(925), code.main925)) return null;

  /** @param {number} slot */
  const slotPushes = (slot) => {
    const off = inspection.slotOffset(slot);
    return off >= 0 ? pushImm32Values(bytes, view, off, 256) : [];
  };

  const p906 = slotPushes(906),
    p907 = slotPushes(907),
    p908 = slotPushes(908),
    p909 = slotPushes(909);
  const loadMessage = p906.find(
    (msg) =>
      msg >= 0x1c0 &&
      msg <= 0x280 &&
      p907.includes(msg + 2) &&
      p908.includes(msg + 3) &&
      p909.includes(msg + 4),
  );
  if (loadMessage === undefined) return null;

  const m2Vtable = reader.vtableRaw('.?AVkcTaskM2Plane@@');
  if (m2Vtable < 0) return null;
  const receiver = inspection.rawFromVA(view.getUint32(m2Vtable + 28, true));
  const recvIns = readFunctionInstructions(bytes, view, receiver, 220);
  if (!recvIns) return null;

  let extRaw = -1;
  for (let i = 0; i < recvIns.length; i++) {
    const ins = recvIns[i];
    const isLoadCmp =
      ins.immediateSize === 4 &&
      view.getUint32(ins.immediateOffset, true) === loadMessage &&
      (ins.opcode === 0x3d ||
        (ins.opcode === 0x81 && (bytes[ins.opcodeOffset + 1] & 0xf8) === 0xf8));
    if (!isLoadCmp) continue;
    for (let j = i + 1; j < Math.min(recvIns.length, i + 7); j++) {
      const br = recvIns[j];
      let rel = null;
      if (br.opcode === 0x7f && br.immediateSize === 1) rel = view.getInt8(br.immediateOffset);
      else if (br.opcode === 0x0f && br.opcode2 === 0x8f && br.immediateSize === 4)
        rel = view.getInt32(br.immediateOffset, true);
      if (rel !== null) {
        const candidate = br.offset + br.length + rel;
        if (
          candidate >= 0 &&
          candidate < bytes.length &&
          inspection.isCodeVA(inspection.vaFromRaw(candidate))
        ) {
          extRaw = candidate;
          break;
        }
      }
    }
    if (extRaw >= 0) break;
  }
  if (extRaw < 0) return null;

  const extIns = readPEHandlerInstructions(bytes, extRaw, 96);
  if (!extIns) return null;
  const negBase = -(loadMessage + 1) >>> 0;
  let subFound = false,
    maxCase = -1,
    tableVerified = false;
  for (const ins of extIns) {
    if (!subFound) {
      if (
        ins.opcode === 0x8d &&
        ins.length >= 6 &&
        (bytes[ins.opcodeOffset + 1] & 0xc0) === 0x80 &&
        view.getUint32(ins.offset + ins.length - 4, true) === negBase
      )
        subFound = true;
      else if (
        ins.immediateSize === 4 &&
        ((ins.opcode === 0x2d && view.getUint32(ins.immediateOffset, true) === loadMessage + 1) ||
          (ins.opcode === 0x81 &&
            ((bytes[ins.opcodeOffset + 1] >>> 3) & 7) === 5 &&
            view.getUint32(ins.immediateOffset, true) === loadMessage + 1) ||
          (ins.opcode === 0x05 && view.getUint32(ins.immediateOffset, true) === negBase) ||
          (ins.opcode === 0x81 &&
            ((bytes[ins.opcodeOffset + 1] >>> 3) & 7) === 0 &&
            view.getUint32(ins.immediateOffset, true) === negBase))
      )
        subFound = true;
      continue;
    }
    if (maxCase < 0) {
      if (
        ins.opcode === 0x83 &&
        (bytes[ins.opcodeOffset + 1] & 0xf8) === 0xf8 &&
        ins.immediateSize === 1
      )
        maxCase = bytes[ins.immediateOffset];
      else if (ins.opcode === 0x3c && ins.immediateSize === 1) maxCase = bytes[ins.immediateOffset];
      else if (
        ins.opcode === 0x81 &&
        (bytes[ins.opcodeOffset + 1] & 0xf8) === 0xf8 &&
        ins.immediateSize === 4
      )
        maxCase = view.getUint32(ins.immediateOffset, true);
      if (maxCase >= 0 && (maxCase < 19 || maxCase > 64)) return null;
      continue;
    }
    if (
      ins.opcode === 0xff &&
      ins.length >= 7 &&
      bytes[ins.opcodeOffset + 1] === 0x24 &&
      (bytes[ins.opcodeOffset + 2] & 0xc7) === 0x85
    ) {
      const tableVA = view.getUint32(ins.opcodeOffset + 3, true);
      const tableRaw = inspection.rawFromVA(tableVA);
      if (tableRaw < 0 || tableRaw + (maxCase + 1) * 4 > bytes.length) return null;
      for (let c = 0; c <= maxCase; c++)
        if (!inspection.isCodeVA(view.getUint32(tableRaw + c * 4, true))) return null;
      tableVerified = true;
      break;
    }
  }
  if (!tableVerified) return null;
  const maxMessage = loadMessage + 1 + maxCase;

  const globalBridge = '8b0d @d(_) 85c97405e8 @c(_) b802000000c21000';
  if (
    !reader.match(inspection.slotOffset(922), globalBridge) ||
    !reader.match(inspection.slotOffset(923), globalBridge) ||
    !reader.match(
      inspection.slotOffset(932),
      '8b0d @d(nativeM2Manager) 85c97405e8 @c(_) b802000000c21000',
    ) ||
    !reader.match(inspection.slotOffset(933), '8b0d @d(nativeM2Manager) 85c9')
  )
    return null;

  const p920 = slotPushes(920);
  const pauseMessage = p920.find((msg) => msg === loadMessage + 13 || msg === loadMessage + 14);
  if (pauseMessage === undefined || pauseMessage + 7 > maxMessage) return null;

  /** @type {Array<[number, number[]]>} */
  const requiredSlotMessages = [
    [910, [loadMessage + 5]],
    [911, [loadMessage + 6]],
    [912, [loadMessage + 6]],
    [913, [loadMessage + 6]],
    [914, [loadMessage + 8]],
    [915, [loadMessage + 8]],
    [916, [loadMessage + 8]],
    [917, [loadMessage + 9]],
    [926, [loadMessage + 10]],
    [918, [loadMessage + 11]],
    [919, [loadMessage + 12]],
    [921, [pauseMessage, pauseMessage + 1]],
    [924, [pauseMessage + 2]],
    [927, [pauseMessage + 3]],
    [928, [pauseMessage + 4]],
    [929, [pauseMessage + 5]],
    [930, [pauseMessage + 6]],
    [931, [pauseMessage + 7]],
  ];
  for (const [slot, expected] of requiredSlotMessages) {
    const pushes = slotPushes(slot);
    if (!expected.every((msg) => pushes.includes(msg))) return null;
  }

  const mainSlots = Array.from({ length: 28 }, (_, i) => 906 + i);
  if (inspection.main.count > 965 && pauseMessage + 9 <= maxMessage) {
    if (slotPushes(965).includes(pauseMessage + 9)) mainSlots.push(965);
  }
  if (inspection.main.count > 966 && loadMessage + 7 <= maxMessage) {
    if (slotPushes(966).includes(loadMessage + 7)) mainSlots.push(966);
  }

  const loadBytes = new Uint8Array(5);
  loadBytes[0] = 0x68;
  new DataView(loadBytes.buffer).setUint32(1, loadMessage, true);
  let fesM2 = false;
  for (let at = reader.find('6a366a01', 0); at >= 0; at = reader.find('6a366a01', at + 1)) {
    const windowEnd = Math.min(bytes.length, at + 320);
    for (let pos = at + 4; pos + 5 <= windowEnd; pos++) {
      if (
        bytes[pos] === loadBytes[0] &&
        bytes[pos + 1] === loadBytes[1] &&
        bytes[pos + 2] === loadBytes[2] &&
        bytes[pos + 3] === loadBytes[3] &&
        bytes[pos + 4] === loadBytes[4] &&
        inspection.isCodeVA(inspection.vaFromRaw(pos))
      ) {
        fesM2 = true;
        break;
      }
    }
    if (fesM2) break;
  }

  let levelArrayMessage = null;
  const tickRaw = inspection.rawFromVA(view.getUint32(m2Vtable + 8, true));
  if (tickRaw >= 0 && reader.virtualMethod('.?AVkcTaskSound@@', 7) >= 0) {
    const tickPushes = pushImm32Values(bytes, view, tickRaw, 512);
    const soundStopPushes = slotPushes(156).filter((v) => v >= 150 && v <= 230);
    const expectedIsPlaying = soundStopPushes.length ? soundStopPushes[0] + 4 : null;
    for (const msg of tickPushes) {
      if (msg < 160 || msg > 230) continue;
      if (expectedIsPlaying !== null && msg !== expectedIsPlaying) continue;
      if (tickPushes.includes(msg + 28)) {
        levelArrayMessage = msg + 28;
        break;
      }
    }
  }

  return {
    linkage,
    loadMessage,
    maxMessage,
    mainSlots,
    fesM2,
    levelArrayMessage,
  };
}

/**
 * Locate all VAs of a NUL-terminated ASCII C string in non-code PE data.
 * @param {Uint8Array} bytes
 * @param {NativePEInspection} inspection
 * @param {string} text
 * @returns {number[]}
 */
function findDataCStringVAs(bytes, inspection, text) {
  const len = text.length;
  if (!len || bytes.length <= len) return [];
  const first = text.charCodeAt(0),
    limit = bytes.length - len - 1;
  /** @type {number[]} */
  const vas = [];
  for (
    let at = bytes.indexOf(first, 0);
    at >= 0 && at <= limit;
    at = bytes.indexOf(first, at + 1)
  ) {
    if (bytes[at + len] !== 0) continue;
    let match = true;
    for (let i = 1; i < len; i++) {
      if (bytes[at + i] !== text.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    const va = inspection.vaFromRaw(at);
    if (va >= 0 && !inspection.isCodeVA(va)) vas.push(va >>> 0);
  }
  return vas;
}

/**
 * Prove structurally whether the PE's M2 program comma-splitter partitions
 * tokens into a 2-token header (`[profile, chara]`, digits at index 2+) or a
 * 3-token header (`[profile, chara, motion]`, digits at index 3+).
 * @param {ContractReader} reader
 * @returns {2 | 3 | null}
 */
function detectEmoteProgramHeaderTokens(reader) {
  const { bytes, inspection, view } = reader;
  const m2psbVAs = findDataCStringVAs(bytes, inspection, 'm2psb');
  if (!m2psbVAs.length) return null;

  /** @type {number[]} */
  const anchors = [];
  for (const va of m2psbVAs) {
    const b0 = va & 0xff,
      b1 = (va >>> 8) & 0xff,
      b2 = (va >>> 16) & 0xff,
      b3 = (va >>> 24) & 0xff;
    for (
      let at = bytes.indexOf(0x68, 0);
      at >= 0 && at + 5 <= bytes.length;
      at = bytes.indexOf(0x68, at + 1)
    ) {
      if (
        bytes[at + 1] === b0 &&
        bytes[at + 2] === b1 &&
        bytes[at + 3] === b2 &&
        bytes[at + 4] === b3 &&
        inspection.isCodeVA(inspection.vaFromRaw(at))
      ) {
        anchors.push(at);
      }
    }
  }
  if (!anchors.length) return null;

  /** @type {Set<number>} */
  const visitedComma = new Set();
  /** @type {Set<2 | 3>} */
  const foundCounts = new Set();

  for (const anchor of anchors) {
    const start = Math.max(0, anchor - 0x2000),
      end = Math.min(bytes.length - 5, anchor + 0x3000);
    for (
      let pos = bytes.indexOf(0x68, start);
      pos >= 0 && pos <= end;
      pos = bytes.indexOf(0x68, pos + 1)
    ) {
      if (visitedComma.has(pos)) continue;
      if (!inspection.isCodeVA(inspection.vaFromRaw(pos))) continue;
      const targetVA = view.getUint32(pos + 1, true);
      if (inspection.isCodeVA(targetVA)) continue;
      const targetRaw = inspection.rawFromVA(targetVA);
      if (targetRaw < 0 || targetRaw + 2 > bytes.length) continue;
      if (bytes[targetRaw] !== 0x2c || bytes[targetRaw + 1] !== 0x00) continue;
      visitedComma.add(pos);

      const insns = readPEHandlerInstructions(bytes, pos, 160);
      if (!insns || insns.length < 8) continue;

      let splitIdx = -1;
      for (let i = 1; i < Math.min(insns.length, 9); i++) {
        if (insns[i].opcode === 0xe8 && insns[i].immediateSize === 4) {
          splitIdx = i;
          break;
        }
      }
      if (splitIdx < 0) continue;

      /** @type {Set<number>} */
      const zeroedRegs = new Set();
      let tokenIdx = -1;
      for (let i = splitIdx + 1; i < Math.min(insns.length, splitIdx + 10); i++) {
        const ins = insns[i];
        if ((ins.opcode === 0x31 || ins.opcode === 0x33) && ins.length === 2) {
          const modrm = bytes[ins.opcodeOffset + 1];
          if ((modrm & 0xc0) === 0xc0 && ((modrm >>> 3) & 7) === (modrm & 7))
            zeroedRegs.add(modrm & 7);
        }
        if (ins.opcode === 0xe8 && ins.immediateSize === 4) {
          tokenIdx = i;
          break;
        }
      }
      if (tokenIdx < 0 || !zeroedRegs.size) continue;

      let jzIdx = -1;
      for (let i = tokenIdx + 1; i < Math.min(insns.length, tokenIdx + 8); i++) {
        const ins = insns[i];
        if (ins.opcode === 0x74 || (ins.opcode === 0x0f && ins.opcode2 === 0x84)) {
          jzIdx = i;
          break;
        }
      }
      if (jzIdx < 0) continue;

      for (let i = jzIdx + 1; i < Math.min(insns.length, jzIdx + 14); i++) {
        const ins = insns[i];
        if (
          ins.opcode === 0x83 &&
          ins.immediateSize === 1 &&
          (bytes[ins.opcodeOffset + 1] & 0xf8) === 0xf8
        ) {
          const reg = bytes[ins.opcodeOffset + 1] & 7,
            imm = bytes[ins.immediateOffset];
          if (!zeroedRegs.has(reg) || (imm !== 2 && imm !== 3)) continue;
          let hasJge = false;
          for (let j = i + 1; j < Math.min(insns.length, i + 9); j++) {
            const br = insns[j];
            if (br.opcode === 0x7d || (br.opcode === 0x0f && br.opcode2 === 0x8d)) {
              hasJge = true;
              break;
            }
          }
          if (hasJge) {
            foundCounts.add(imm);
            break;
          }
        }
      }
    }
  }

  return foundCounts.size === 1 ? [...foundCounts][0] : null;
}

/**
 * @param {unknown} anchors
 * @returns {boolean}
 */
export function hasProvedNativeEmote(anchors) {
  if (!anchors || typeof anchors !== 'object') return false;
  const midEmote = /** @type {Record<string, unknown> | null | undefined} */ (
    /** @type {Record<string, unknown>} */ (anchors).midEmote
  );
  if (!midEmote || typeof midEmote !== 'object') return false;
  if (midEmote.driver === true) return true;
  const nativeEmote = /** @type {Record<string, unknown> | null | undefined} */ (
    midEmote.nativeEmote
  );
  return (
    !!nativeEmote &&
    typeof nativeEmote === 'object' &&
    (nativeEmote.linkage === 'dll' || nativeEmote.linkage === 'static') &&
    Array.isArray(nativeEmote.mainSlots) &&
    nativeEmote.mainSlots.length >= 28
  );
}

const MID_ERA_EXTRA_COMMON_HEADS = new Set([
  'cursormove',
  'getsndconfex',
  'inputdevice',
  'm2_getconf',
  'm2_resetview',
  'm2_setconf',
  'm2_waiteff',
  'opensiteenc',
  'psversion',
  'replacespace',
  'saveget_date',
  'setsndconfex',
  'sysvoiceex',
]);

/**
 * Extract verified extra FES common-head keywords directly from the PE's
 * contiguous 36-byte inline dispatch table (`char keyword[32]` NUL-padded +
 * live code pointer). Requires >= 40 valid entries alongside core anchors
 * (`automove`, `baseimg`, `if`, `wait`) so stray strings can never qualify.
 * @param {ContractReader} reader
 * @returns {string[]}
 */
function extractInlineCommonHeadExtras(reader) {
  const { bytes, view, inspection } = reader;
  /** @param {number} off */
  const readEntry = (off) => {
    if (off < 0 || off + 36 > bytes.length) return null;
    if (!inspection.isCodeVA(view.getUint32(off + 32, true))) return null;
    let name = '',
      terminated = false;
    for (let i = 0; i < 32; i++) {
      const b = bytes[off + i];
      if (!terminated) {
        if (b === 0) terminated = true;
        else if (
          (b >= 0x30 && b <= 0x39) ||
          (b >= 0x41 && b <= 0x5a) ||
          (b >= 0x61 && b <= 0x7a) ||
          b === 0x5f
        )
          name += String.fromCharCode(b);
        else return null;
      } else if (b !== 0) return null;
    }
    return terminated && name.length ? name : null;
  };
  for (let at = bytes.indexOf(0x61); at >= 0; at = bytes.indexOf(0x61, at + 1)) {
    if (at + 36 > bytes.length || !reader.string('automove', at)) continue;
    if (readEntry(at) !== 'automove') continue;
    let start = at;
    while (readEntry(start - 36) !== null) start -= 36;
    /** @type {Set<string>} */
    const names = new Set();
    for (let cur = start; ; cur += 36) {
      const name = readEntry(cur);
      if (name === null) break;
      names.add(name);
    }
    if (names.size < 40 || !names.has('baseimg') || !names.has('if') || !names.has('wait'))
      continue;
    return [...names].filter((name) => MID_ERA_EXTRA_COMMON_HEADS.has(name)).sort();
  }
  return [];
}

/** @param {Uint8Array} bytes @param {NativePEInspection} inspection */
export function nativeMidEmoteEvidence(bytes, inspection) {
  const make = () => new ContractReader(bytes, inspection),
    m2 = make(),
    sound = make(),
    scene = make();
  try {
    const driver =
        m2Driver(m2) &&
        [906, 907, 908, 909, 921, 925].every((slot) =>
          m2.match(inspection.slotOffset(slot), code[`main${slot}`]),
        ) &&
        m2.callee('format', code.format) &&
        m2.callee('finishModel', code.finishModel) &&
        m2.callee('finishTimelines', code.finishTimelines),
      hasSoundLevels = driver && soundLevels(m2),
      mainSlots = driver
        ? [
            906,
            907,
            908,
            909,
            921,
            925,
            ...modelCommands(m2).filter((slot) => slot !== 924 || hasSoundLevels),
            ...globalCommands(m2),
            ...(reportCommand(m2) ? [933] : []),
          ].sort((a, b) => a - b)
        : [];
    const soundQuerySlots = expandedSoundQueries(make()),
      soundSlots = [938, 939, 942, 943, 944, 946, 949, 953, 954],
      soundQueries =
        soundSlots.every((slot) => sound.match(inspection.slotOffset(slot), code[`main${slot}`])) &&
        [
          'configurationLoaded',
          'masterVolume',
          'masterMute',
          'filenameVolume',
          'filenamePlay',
          'filenameMasterVolume',
          'typeVolume',
          'typeMute',
          'typeVoiceVolume',
          'filenameLookup',
          'typeLookup',
          'filenameMatch',
          'typeMatch',
        ].every((role) => sound.callee(role, code[role]));
    const keyGetters = /** @type {const} */ ([
      [955, 'keyVolume'],
      [958, 'keyMasterVolume'],
      [960, 'keyMute'],
    ]);
    const soundKeyQueries = soundQueries
      ? keyGetters.flatMap(([slot, role]) => {
          const query = make();
          query.roles = new Map(sound.roles);
          return query.match(inspection.slotOffset(slot), code[`main${slot}`]) &&
            [
              role,
              'assignSoundKey',
              'keyLookup',
              'keyMatch',
              'keyStringCompare',
              'keyBytesCompare',
              'lowerSoundKey',
              'lowerSoundByte',
            ].every((name) => query.callee(name, code[name])) &&
            (query.callee('soundCP932Pair', code.soundCP932Pair) ||
              query.callee('soundCP932Pair', code.soundGBKPair))
            ? [slot]
            : [];
        })
      : [];
    const history =
      [966, 967, 969].every((slot) =>
        scene.match(inspection.slotOffset(slot), code[`main${slot}`]),
      ) &&
      [
        'appendPath',
        'appendHistoryRecord',
        'growHistoryQueue',
        'setPathExtra',
        'messageCount',
      ].every((role) => scene.callee(role, code[role]));
    const path = make(),
      pathIndex =
        [329, 971].every((slot) => path.match(inspection.slotOffset(slot), code[`main${slot}`])) &&
        ['appendScenePath', 'appendScenePathNode', 'allocateScenePathNode', 'scenePathIndex'].every(
          (role) => path.callee(role, code[role]),
        );
    const effectiveVolumeSlots = soundEffectiveVolumeSlots(make()),
      scenePathSlots = canonicalScenePathSlots(make()),
      screenExtraBase = screenEffectExtraBase(make()),
      hasPlaneEffect = planeEffect(make()),
      hasRemoveFile = globalFileRemoveFile(make()),
      reservedSlots = reservedNoopMainSlots(make()),
      sceneCheckpointProof = sceneCheckpoints(make()),
      nativeEmote = driver ? null : nativeEmoteDispatchEvidence(make()),
      emoteProgramHeaderTokens = detectEmoteProgramHeaderTokens(make()),
      extraCommonHeads = extractInlineCommonHeadExtras(make());
    return {
      driver,
      soundLevels: hasSoundLevels,
      mainSlots,
      voiceSelector: driver && voiceSelector(m2),
      pathIndex,
      soundQueries,
      ...(nativeEmote ? { nativeEmote } : {}),
      ...(emoteProgramHeaderTokens !== null ? { emoteProgramHeaderTokens } : {}),
      ...(extraCommonHeads.length ? { extraCommonHeads } : {}),
      ...(soundQuerySlots.length ? { soundQuerySlots } : {}),
      ...(effectiveVolumeSlots.length ? { soundEffectiveVolumeSlots: effectiveVolumeSlots } : {}),
      ...(soundFilenameIdentities(make()) ? { soundFilenameIdentities: true } : {}),
      ...(headerCGLists(make()) ? { headerCGLists: true } : {}),
      ...(modernHistoryRecords(make()) ? { modernHistoryRecords: true } : {}),
      ...(scriptReplacements(make()) ? { scriptReplacements: true } : {}),
      ...(sceneCheckpointProof ? { sceneCheckpoints: true } : {}),
      ...(sceneCheckpointProof?.twoArgPrune ? { sceneCheckpointsTwoArgs: true } : {}),
      ...(canonicalHistory(make()) ? { canonicalHistory: true } : {}),
      ...(scenePathSlots.length === 4 ? { canonicalScenePaths: true } : {}),
      ...(scenePathSlots.length ? { canonicalScenePathSlots: scenePathSlots } : {}),
      ...(screenExtraBase !== null ? { screenEffectExtraBase: screenExtraBase } : {}),
      ...(hasPlaneEffect ? { planeEffect: true } : {}),
      ...(hasRemoveFile ? { globalFileRemoveFile: true } : {}),
      ...(reservedSlots.length ? { reservedMainSlots: reservedSlots } : {}),
      soundKeyQueries,
      history,
      activeFes: activeFes(make()),
    };
  } catch {
    return null;
  }
}
