// SPDX-License-Identifier: MPL-2.0
// @ts-check
import { MID_EMOTE_CODE as code } from './mid-emote-code.mjs';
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
      const address = /^@([cd])\((\w+)\)$/.exec(token);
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
  /** @param {string} name @param {number} method */
  virtualMethod(name, method) {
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
          if (vtable + 32 > this.bytes.length) continue;
          if (
            !Array.from({ length: 8 }, (_, i) => word(vtable + i * 4)).every(
              this.inspection.isCodeVA,
            )
          )
            continue;
          return this.inspection.rawFromVA(word(vtable + method * 4));
        }
      }
    }
    return -1;
  }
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
function platformImport(reader, library, symbol) {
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
  for (const [name, pattern] of [
    ['lockactive', code.lockActive],
    ['resetactive', code.resetActive],
  ]) {
    let found = false;
    for (
      let at = reader.bytes.indexOf(name.charCodeAt(0));
      at >= 0;
      at = reader.bytes.indexOf(name.charCodeAt(0), at + 1)
    ) {
      if (
        at + 36 <= reader.bytes.length &&
        reader.string(name, at) &&
        reader.match(reader.inspection.rawFromVA(reader.view.getUint32(at + 32, true)), pattern)
      ) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  if (
    !reader.callee('appendActiveRecord', code.appendActiveRecord) ||
    !reader.callee('growActiveQueue', code.growActiveQueue)
  )
    return false;
  const tick = reader.virtualMethod('.?AVkcTaskFEScript@@', 2);
  if (
    tick < 0 ||
    reader.find(code.activeRecordDispatch, tick, tick + 5120) < 0 ||
    !reader.callee('popActiveRecord', code.popActiveRecord)
  )
    return false;
  const cases = reader.inspection.rawFromVA(reader.roles.get('activeCases') ?? 0);
  if (cases < 0 || cases + 23 * 4 > reader.bytes.length) return false;
  return (
    reader.match(
      reader.inspection.rawFromVA(reader.view.getUint32(cases + 11 * 4, true)),
      code.activeRecordReset,
    ) &&
    reader.match(
      reader.inspection.rawFromVA(reader.view.getUint32(cases + 22 * 4, true)),
      code.activeRecordLock,
    )
  );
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
    const soundSlots = [938, 939, 942, 943, 944, 946, 949, 953, 954],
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
              'soundCP932Pair',
            ].every((name) => query.callee(name, code[name]))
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
    return {
      driver,
      soundLevels: hasSoundLevels,
      mainSlots,
      voiceSelector: driver && voiceSelector(m2),
      pathIndex,
      soundQueries,
      soundKeyQueries,
      history,
      activeFes: activeFes(make()),
    };
  } catch {
    return null;
  }
}
