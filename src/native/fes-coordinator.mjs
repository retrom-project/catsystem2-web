// SPDX-License-Identifier: MPL-2.0
// One FES collection owns semantic objects, motion and requested resources.
import { evaluate } from '../fes/expression.mjs';
import { evaluateNativeExpression } from './expression.mjs';
import { fesByteView, fesSourceBytes } from '../fes/tokens.mjs';
import {
  FESImageControlCommands,
  FES_IMAGE_CONTROL_COMMANDS,
} from './fes-image-control-commands.mjs';
import { NativeFESSoundTable } from './fes-sound-table.mjs';
import { NativeSoundPacket } from './sound.mjs';
import { nativeEngineWord } from './engine-message.mjs';
import { NativeFESData } from './fes-data.mjs';
import { installJSControlTasks } from './control-task-js.mjs';
import { installNativeAreaEffects } from './area-effect.mjs';
import { installNativeScreenEffects } from './screen-effect.mjs';
import { FESObjectCollection } from './fes-object-collection.mjs';
import {
  readFESButtonAttachment,
  fesButtonCursorPoint,
  setFESButtonAttachment,
  validateFESButtonInitialHandle,
} from './fes-button-navigation.mjs';
import { FESResourceEntries } from './fes-resource-entries.mjs';
import { createFESTypedObject } from './fes-object-factory.mjs';
import { FESDefinitionModel, parseFESObjectReference } from './fes-definitions.mjs';
import { FESMotionDriver, createFESMotionTarget } from './fes-motion-driver.mjs';
import { FESCommonCommands, FES_COMMON_COMMANDS } from './fes-common-commands.mjs';
import { FESResourceCommands, FES_RESOURCE_COMMANDS } from './fes-resource-commands.mjs';
import { initializeFESImage, setFESImageFile } from './fes-image-driver.mjs';
import { initializeFESImageFilename, setFESImageSourceFilename } from './fes-image-filename.mjs';
import { FESPanelImages } from './fes-panel-driver.mjs';
import { initializeFESPanelTail, setFESPanelFile } from './fes-panel-model.mjs';
import { initializeFESDifTail, setFESDifImageFile } from './fes-dif-image.mjs';
import {
  FESEffekseerDriver,
  setFESEffekseerFile,
  requestFESEffekseerPlay,
} from './fes-effekseer-driver.mjs';
import { FESPlaneDriver } from './fes-plane-driver.mjs';
import { FESControlDriver } from './fes-control-driver.mjs';
import { FESStringDriver, initializeFESString, FES_TEXT_VERBS } from './fes-string-driver.mjs';
import { fesConfigurationFontBytes } from './fes-text-layout.mjs';
import { FESLogDriver, initializeFESLogObject, FES_LOG_VERBS } from './fes-log-driver.mjs';
import {
  FESParticleDriver,
  configureFESParticle,
  setFESParticleRegisters,
} from './fes-particle-driver.mjs';
import { FESWorldEffects } from './fes-effect-driver.mjs';
import { motionDefinition } from '../motion/definitions.mjs';
import { FES_BUILTIN_VERBS } from '../fes/object.mjs';
import { FES_OBJECT_DEFINITION_ORDER, canonicalFESDefinitionType } from '../fes/types.mjs';
import { initializeFESM2, FES_M2_VERBS } from './emote-fes.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { fesNarrowText } from '../fes/tokens.mjs';
import { fesRawTail } from '../fes/source.mjs';
import { nativeABI, nativeFESCommonHead } from './abi/index.mjs';
import { lookupFESCommonHead } from './abi/fes-common-heads.mjs';
import { replaceFESToneTable, clearFESToneTable } from './fes-tone-table.mjs';
import { readNativeResource } from './resource-file.mjs';
import { detectFESProgramEncoding, nativeDataString } from './data-text.mjs';
import { FESPlatformFrontends } from './fes-platform-frontends.mjs';
import { fesSystemVoiceCommand } from './fes-system-voice.mjs';
import { nativeStartupCode } from './startup-author.mjs';

const effectTypes = new Set([7, 8, 26, 27, 30, 31, 32]);
const screenVerbs = new Set(['rdraw', 'rwipe', 'wbreak', 'rwmos', 'rfmos']);
const imageEntryTypes = new Set([1, 2, 6, 11, 12, 16, 17, 18, 19, 20, 22]);
const soundTypes = new Set([9, 10]);
const textTypes = new Set([21, 29, 37, 39]);
const textSelectionCommands = new Set([
  'clear',
  'apendmark',
  'skip',
  'reset',
  'isdraw',
  'isdrawmark',
  'insert',
  'linecnt',
  'endpos',
  'drawarea',
]);
const clone = (state) => structuredClone(state);
const decoder = new TextDecoder('shift_jis'),
  topObjectName = '_TOPOBJ_';

/**
 * @param {any} world
 * @param {string} type
 */
function effectiveDeclarationType(world, type) {
  if (
    world?.configuration?.fields?.application?.utfMode &&
    nativeABI(world.profile).capabilities.utf8Text
  ) {
    if (type === 'STRING') return 'STRING8';
    if (type === 'LOGSTRING') return 'LOGSTRING8';
  }
  return type;
}

function isTopObjectName(name) {
  if (typeof name === 'string') return name === topObjectName;
  if (
    name instanceof Uint8Array &&
    (name.length !== topObjectName.length || name[0] !== topObjectName.charCodeAt(0))
  )
    return false;
  return decoder.decode(name) === topObjectName;
}

export class FESCoordinator {
  constructor(world, instance, cache) {
    Object.assign(this, {
      world,
      instance,
      cache,
      definitionTypes: nativeABI(world.profile).fes.definitionTypes,
      top: null,
      pendingRecords: [],
      fwInitialized: false,
      fwStatus: 0,
      _scriptNarrowFallback: world.narrowEncoding,
      scriptNarrowEncoding: detectFESProgramEncoding(instance.program, world.narrowEncoding),
    });
    this.platform = new FESPlatformFrontends(this);
    this.targets = new Map();
    this.ownedTaskIDs = new Set();
    this.collection = new FESObjectCollection({
      create: (identity) => this.construct(identity),
      close: (object) => this.closeObject(object),
      serialize: (object) => this.serializeObject(object),
    });
    const ordinaryLookup = this.collection.lookup.bind(this.collection);
    this.collection.lookup = (name, index = 0) => {
      if (isTopObjectName(name) && index === 0) return this.topObject();
      return ordinaryLookup(name, index);
    };
    Object.assign(instance, {
      collection: this.collection,
      objects: this.collection.objects,
      byKey: this.collection.byKey,
      runtimeID: instance.player.nativeOwner,
    });
    const cacheFor = () => cache;
    this.images = world.imagesFES;
    this.planes = world.planesFES;
    this.effekseer = world.effekseerFES;
    this.controls = world.controlsFES;
    this.particles = world.particlesFES;
    this.strings = world.text.fes;
    this.logs = world.text.log;
    this.effects = new FESWorldEffects(world, instance, {
      cacheFor,
      createObject: ({ type, name, parent }) =>
        this.collection.create(type, name, 1, {
          parent: this.collection.graph.get(parent),
        })[0],
      addDummyMotion: (object, spec) =>
        this.motions.add(object, spec.name, { registers: spec.registers }),
      queueWipeRecord: (_object, words) =>
        this.pendingRecords.push({ operation: 'draw-upload', value: words[1] | 0 }),
      clearMotion: (object) => this.targetFor(object, false)?.clear(),
      motionBusy: (object) => this.motions.busy(object),
      deleteObject: (object) => this.collection.remove(object),
      notify: (name) => instance.player.notify(name),
      maskOutputs: (value) => this.maskOutputs(value),
    });
    this.bindMotionGraph();
    this.definitions = new FESDefinitionModel(instance, {
      collection: this.collection,
      expandToken: (value) => instance.argumentBytes(value),
      expandName: (value) => instance.player.host.nativeFESStringBytes?.(value) ?? value,
      report: (message) => instance.diagnostic(message),
      reportMissingTarget: nativeABI(world.profile).fes.definitionMissIsDiagnostic
        ? (message) =>
            world.host.nativeDiagnostic?.({
              type: 'fes-definition-target-missing',
              task: instance.player.nativeOwner,
              message,
            })
        : undefined,
      setImageFile: (object, name, bytes) => this.setImageFile(object, name, bytes),
      loadImageTable: (s, o, file) => this.images.loadTable(s, o, file),
      applySpecial: (object, record, index) => this.applySpecial(object, record, index),
    });
    this.common = new FESCommonCommands(instance, {
      collection: this.collection,
      motions: this.motions,
      writeGlobal: (index, value) => instance.setGlobal(index, value),
      reference: (token) => this.reference(token),
      logModel: (object) => this.logs.model(instance, object),
      bitmap: (object) => {
        const handle = this.images.currentBitmap(object);
        return handle ? world.graphics.images.get(handle) : null;
      },
      table: (object) => this.images.table(object),
      soundAlpha: (object, value) => world.fesSound.state(instance, object).setVolume(value),
      stopExtra: (object) => this.stopExtra(object),
    });
    this.imageCommands = new FESImageControlCommands(instance, {
      collection: this.collection,
      reference: (token) => this.reference(token),
      writeGlobal: (index, value) => instance.setGlobal(index, value),
      writeString: (index, bytes) => this.writeString(index, bytes),
      motions: this.motions,
      images: this.images,
      loadToneTable: (object, filename) =>
        replaceFESToneTable(object, filename, (bytes, mode) =>
          readNativeResource(world, decoder.decode(bytes), mode),
        ),
      strings: this.strings,
      logModel: (object) => this.logs.model(instance, object),
      soundSetID: (object, id) =>
        new NativeFESSoundTable(world.fesSound.state(instance, object)).selectPosition(id),
      soundGetID: (object) =>
        new NativeFESSoundTable(world.fesSound.state(instance, object)).getID(),
      m2Tone: (object, rgb) => {
        const state = world.m2FES.state(instance, object);
        state.tone = rgb.slice();
      },
      expandString: (text) =>
        decoder.decode(
          instance.player.host.nativeFESStringBytes?.(encodeCP932(text)) ?? encodeCP932(text),
        ),
    });
    this.resourceCommands = new FESResourceCommands(instance, {
      collection: this.collection,
      images: this.images,
      setImageFile: (object, name, bytes) => this.setImageFile(object, name, bytes),
      imageFileBytes: nativeABI(world.profile).fes.configurationMessage.liveObjects,
      loadSound: (object, file, crossfade, frames) =>
        world.fesSound.state(instance, object).load(file, crossfade, frames),
      soundLoadParameters: nativeABI(world.profile).sound.fesLoadParameters,
      loadM2: (object, file) => world.m2FES.setFile(object, file),
      loadEFK: (object, file, bytes) => setFESEffekseerFile(world.profile, object, file, bytes),
      bitmap: (object) => {
        const handle =
          object.nativeType === 25
            ? object.imageResource?.source &&
              world.renderSources.get(object.imageResource.source).bitmap
            : this.images.currentBitmap(object);
        return handle ? world.graphics.images.get(handle) : null;
      },
      stringID: (object, id) => this.strings.stringID(instance, object, id),
      logStringID: (object, row, id) => this.logs.stringID(instance, object, row, id),
      redraw: (object) => {
        this.strings.state(object).redraw = true;
      },
    });
    this.resources = new FESResourceEntries({
      resolve: (name, index) => this.collection.lookup(name, index),
      allocate: (entry, object) => this.allocateEntry(entry, object),
      visit: (entry, object, context) => this.visitEntry(entry, object, context),
      cleanup: (entry) => this.cleanupEntry(entry),
      validate: (entry, object) => this.validateEntry(entry, object),
    });
  }
  bindMotionGraph() {
    this.motions = new FESMotionDriver(this.collection.graph, (object, create) =>
      this.targetFor(object, create),
    );
    if (this.common) this.common.motions = this.motions;
    if (this.imageCommands) this.imageCommands.motions = this.motions;
  }
  construct(identity) {
    const object = createFESTypedObject(identity, {
      profile: this.world.profile,
      initializeImage: (object) => {
        initializeFESImage(object);
        initializeFESImageFilename(object, this.world.profile);
      },
      initializeSpecial: (object) => {
        const type = object.nativeType;
        if (type === 11 || type === 12) initializeFESPanelTail(object);
        else if (type === 25) initializeFESDifTail(object);
        else if (textTypes.has(type)) initializeFESString(object, this.world);
        else if (soundTypes.has(type)) this.world.fesSound.state(this.instance, object);
        else if (type === 33) {
          initializeFESM2(object);
        } else return false;
        return true;
      },
    });
    if (object.nativeType === 24 || object.nativeType === 38)
      initializeFESLogObject(object, this.world);
    return object;
  }
  async initialize() {
    const { program } = this.instance,
      host = this.instance.player.host,
      bankBytes = (source) => {
        const bytes = host.nativeFESStringBytes?.(source);
        if (!(bytes instanceof Uint8Array))
          throw new TypeError('FES declarations require their current string-bank byte service');
        return fesSourceBytes(bytes);
      },
      expandName = (source) => {
        const bytes = bankBytes(source);
        if (!/^[A-Za-z0-9_;-]+$/.test(fesByteView(bytes)))
          throw new Error('FES definition name bytes are outside the implemented ASCII domain');
        return bytes;
      };
    // The section's first row is its header. Every later row is expanded at
    // its actual visit, including repeated headers and prepared empty rows.
    for (let index = 1; index < program.definitions.length; index++) {
      const row = bankBytes(program.definitions[index]);
      if (row[0] === 35) continue;
      const [rawType, rawOperand] = this.instance.tokens(row);
      if (rawType === undefined) {
        this.instance.diagnostic('FES DEFINE row has no type');
        continue;
      }
      const type = canonicalFESDefinitionType(decoder.decode(this.instance.argumentBytes(rawType)));
      if (type === undefined || (this.definitionTypes && !this.definitionTypes.includes(type))) {
        this.instance.diagnostic(`Unknown FES declaration type ${decoder.decode(rawType)}`);
        continue;
      }
      if (rawOperand === undefined) {
        this.instance.diagnostic(`FES definition ${type} has no name/count operand`);
        continue;
      }
      const operand = fesSourceBytes(this.instance.argumentBytes(rawOperand));
      let end = 0;
      while (end < operand.length && operand[end] !== 32 && operand[end] !== 91) end++;
      if (!end) {
        this.instance.diagnostic(`FES definition ${type} has an empty name`);
        continue;
      }
      const scalar = operand[end] !== 91,
        reference = parseFESObjectReference(operand, {
          evaluate: (source) => evaluate(source, this.instance) | 0,
          count: (name) => this.collection.count(name),
          expandName,
          allowEmptyName: true,
        }),
        name = reference.name;
      let count = reference.index;
      if (count < 0) {
        this.instance.diagnostic(
          count === -1
            ? `FES definition ${name} requires an explicit array count`
            : `FES definition ${name} has unsupported negative count ${count}`,
        );
        continue;
      }
      // This normal declaration caller changes zero to one before creation;
      // dynamic create retains the collection's independent count0 behavior.
      if (!count) count = 1;
      const created = this.collection.create(
        effectiveDeclarationType(this.world, type),
        reference.nameBytes,
        count,
        { scalar },
      );
      this.registerObjectNames(reference.nameBytes, created);
      if (type === 'BUTTON')
        this.instance.keyNames.add(fesByteView(this.collection.reference(created[0]).nameBytes));
    }
    for (const table of program.tables) {
      const compiled = this.definitions.compile(table.columns);
      for (const row of table.rows)
        await this.definitions.rowCompiled(compiled, row.target, row.values);
    }
  }
  registerObjectNames(name, created) {
    if (!nativeABI(this.world?.profile).fes?.registerObjectHandlesInBank) return;
    const record = this.world.objects.objects.get(this.instance.player.nativeOwner),
      bank = record && this.world.runtime.variableBank(record, false),
      key = this.instance.nativeVariableContextKey ?? this.instance.player.nativeVariableContextKey;
    if (!bank || !key || !bank.selectContext(key)) return;
    for (let index = 0; index < created.length; index++) {
      const object = created[index];
      if (object) bank.setName(name, index, object.handle);
    }
  }
  effectiveDeclarationType(type) {
    return effectiveDeclarationType(this.world, type);
  }
  scriptEncoding() {
    if (this._scriptNarrowFallback !== this.world.narrowEncoding) {
      this._scriptNarrowFallback = this.world.narrowEncoding;
      this.scriptNarrowEncoding = detectFESProgramEncoding(
        this.instance.program,
        this.world.narrowEncoding,
      );
    }
    return this.scriptNarrowEncoding;
  }
  targetsUTF8TextObject(bytes) {
    if (
      this.world?.configuration?.fields?.application?.utfMode &&
      nativeABI(this.world.profile).capabilities.utf8Text
    )
      return true;
    const line = fesByteView(bytes);
    let at = 0;
    while (at < line.length && (line[at] === ' ' || line[at] === '\t')) at++;
    if (line.startsWith('if', at) && (line[at + 2] === ' ' || line[at + 2] === '(')) {
      const open = line.indexOf('(', at + 2);
      if (open >= 0) {
        let depth = 0,
          i = open;
        for (; i < line.length; i++) {
          if (line[i] === '(') depth++;
          else if (line[i] === ')' && --depth === 0) {
            i++;
            break;
          }
        }
        while (i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
        at = i;
      }
    }
    let end = at;
    while (end < line.length && line[end] !== ' ' && line[end] !== '\t' && line[end] !== '[') end++;
    if (end <= at) return false;
    let head = line.slice(at, end);
    if (this.instance.macros?.has(head)) {
      const expanded = fesByteView(this.instance.macros.get(head));
      const cut = expanded.search(/[ \t[]/);
      head = cut < 0 ? expanded : expanded.slice(0, cut);
    }
    if (!head) return false;
    const object = this.collection.lookup(head, 0);
    return Boolean(object && (object.nativeType === 37 || object.nativeType === 39));
  }
  createObjects(typeIndex, name, count) {
    const type = (this.definitionTypes ?? FES_OBJECT_DEFINITION_ORDER)[typeIndex];
    if (!type) throw new Error('Unknown FES object factory index ' + typeIndex);
    const created = this.collection.create(effectiveDeclarationType(this.world, type), name, count);
    this.registerObjectNames?.(name, created);
    return created;
  }
  topObject() {
    if (!this.top) {
      const graph = this.collection.graph;
      this.top = this.construct({
        type: 'BASE',
        nativeType: 0,
        baseName: '_TOPOBJ_',
        index: 0,
        key: '_TOPOBJ_',
      });
      this.top.handle = graph.allocateHandle();
      graph.register(this.top);
    }
    return this.top;
  }
  reference(token, options) {
    if (
      (token === '@' || (token instanceof Uint8Array && token.length === 1 && token[0] === 64)) &&
      this.instance.eventObject
    ) {
      const object = this.instance.eventObject;
      return {
        name: object.baseName,
        ...(object === this.top
          ? { nameBytes: new TextEncoder().encode('_TOPOBJ_'), index: 0 }
          : this.collection.reference(object)),
      };
    }
    return this.definitions.reference(this.instance.argumentBytes(token), options);
  }
  commandHead(token) {
    const { instance, collection } = this,
      bytes = nativeDataString(instance.argumentBytes(token)),
      current = instance.nativeContext,
      indexText = (value) => new TextEncoder().encode(String(value | 0));
    let nameBytes, indexBytes;
    if (bytes.length === 1 && bytes[0] === 0x40) {
      nameBytes = current.nameBytes.slice();
      indexBytes = indexText(current.index);
    } else {
      let end = 0;
      while (end < bytes.length && bytes[end] !== 0x20 && bytes[end] !== 0x5b) end++;
      nameBytes = bytes.slice(0, end);
      indexBytes = Uint8Array.of(0x2d, 0x31);
      if (bytes[end] === 0x5b) {
        const first = ++end;
        while (end < bytes.length && bytes[end] !== 0x20 && bytes[end] !== 0x5d) end++;
        if (bytes[end] !== 0x5d) throw new Error('FES command-head index is unclosed');
        if (end === first)
          throw new Error('FES command-head empty index scratch is not implemented');
        indexBytes = bytes.slice(first, end);
        if (indexBytes.length === 1 && indexBytes[0] === 0x40)
          indexBytes = indexText(current.index);
      }
    }
    if (indexBytes.length > 31)
      throw new Error('FES command-head index exceeds its proven native byte boundary');
    // The head binds the interpreter current word independently of property current/% values.
    const context = Object.assign(Object.create(instance), { currentValue: current.current }),
      index = context.operandValue(indexBytes) | 0,
      selection = { nameBytes, index },
      // Declared names cannot exceed31 bytes. An impossible name still evaluates its index first.
      object =
        nameBytes.length > 31 ? null : collection.lookup(nameBytes, index === -1 ? 0 : index);
    if (object && collection.count(nameBytes) === 1) selection.index = 0;
    return { selection, object };
  }
  evaluateBankExpression(source, { systemNames = false } = {}) {
    const instance = this.instance,
      record = this.world.objects.objects.get(instance.player.nativeOwner),
      bank = record && this.world.runtime.variableBank(record, false),
      privateContext = instance.player.nativeVariableContext(instance);
    if (!bank || !privateContext)
      throw new Error('FES native expression requires its owning variable context');
    return evaluateNativeExpression(source, bank, {
      privateWords: privateContext.words,
      contextValue: instance.nativeContext.current,
      lookup: (name, index) => {
        const bytes = encodeCP932(name);
        if (systemNames) {
          const lookup = instance.player.nativeNamedVariable,
            stored = lookup?.(instance, bytes, index);
          return (
            stored ??
            (!lookup || index === 0 ? instance.system(name) : undefined) ??
            instance.valueLookup(bytes, index)
          );
        }
        return instance.valueLookup(bytes, index);
      },
    });
  }
  commonHead(token, args, row) {
    const bytes = nativeDataString(this.instance.argumentBytes(token)),
      member = this.world.fesCommonHeads
        ? lookupFESCommonHead(this.world.fesCommonHeads, bytes)
        : nativeFESCommonHead(this.world.profile, bytes),
      name = fesByteView(bytes);
    if (member.kind === 'unreviewed') throw new Error('Unreviewed FES common command: ' + name);
    if (member.kind === 'absent') {
      // The original common-table miss evaluates the working row, not either
      // expanded head. Its numeric result does not become the row's control word.
      this.evaluateBankExpression(row);
      return { binding: null, word: 0 };
    }
    if (name === 'execjs') {
      if (args[0] === undefined) return { binding: null, word: 0 };
      const raw = nativeDataString(this.instance.argumentBytes(args[0]));
      if (raw.length >= 260)
        throw new RangeError('FES execjs filename exceeds its 260-byte native buffer');
      this.instance.exitCode = -1;
      this.instance.player.requestJS(decoder.decode(raw), this.instance);
      return { binding: 'child-flush', word: -3 };
    }
    if (name === 'endjs') {
      this.instance.exitCode = -1;
      this.instance.player.endJS(this.instance);
      return { binding: 'end-child', word: 1 };
    }
    if (name === 'calljs') {
      if (args[0] === undefined) return { binding: null, word: 0 };
      const funcBytes = nativeDataString(this.instance.argumentBytes(args[0]));
      if (funcBytes.length >= 128)
        throw new RangeError('FES calljs function name exceeds its 128-byte native buffer');
      const values = [];
      let totalBytes = 0;
      for (let i = 1; i < args.length; i++) {
        const argBytes = nativeDataString(this.instance.argumentBytes(args[i]));
        totalBytes += argBytes.length + 1;
        if (totalBytes >= 2048)
          throw new RangeError('FES calljs arguments exceed their 2048-byte native buffer');
        values.push(decoder.decode(argBytes));
      }
      this.instance.player.callJS(decoder.decode(funcBytes), values, this.instance);
      return { binding: 'child-flush', word: -3 };
    }
    if (name === 'baseimg_pri') return { binding: null, word: this.baseImagePriority(args) };
    if (name === 'm2_waiteff') return { binding: 'native-wait', word: this.m2WaitEff(args) };
    if (name === 'm2_resetview') {
      this.world.m2?.resetView?.();
      return { binding: null, word: 0 };
    }
    if (name === 'bitcount') return { binding: null, word: this.bitCount(args) };
    if (name === 'cursormove') return { binding: null, word: this.cursorMove(args) };
    if (name === 'vram_get') return { binding: null, word: this.vramGet(args) };
    if (name === 'fps_enable') return { binding: null, word: this.fpsEnable(args) };
    if (name === 'fps_get') return { binding: null, word: this.fpsGet(args) };
    if (name === 'psversion') return { binding: null, word: this.pixelShaderVersion(args) };
    if (name === 'checktitle') return { binding: null, word: this.checkTitle(args, row) };
    if (name === 'opensiteenc') return { binding: null, word: this.platform.openSiteEncoded(args) };
    if (name.startsWith('fw_')) {
      const handled = this.frontwingCommand(name, args);
      if (handled !== undefined) return { binding: null, word: handled };
    }
    if (name.startsWith('dic_')) {
      const handled = this.dictionaryCommand(name, args);
      if (handled !== undefined) return { binding: null, word: handled };
    }
    const binding = member.entry.dispatchBinding;
    if (binding === 'active-reference-null') return { binding, word: this.resetActive() };
    if (binding === 'active-lock-int32') return { binding, word: this.lockActive(args) };
    if (binding === 'native-wait')
      return { binding, word: this.wait(args, member.entry.waitPolicy) };
    if (binding !== null) throw new Error('Unsupported FES common binding ' + binding);
    throw new Error('FES native common handler is pending: ' + name);
  }
  waitReference(bytes) {
    let end = 0;
    while (end < bytes.length && bytes[end] !== 32 && bytes[end] !== 91) end++;
    if (!end) return null;
    const nameBytes = bytes.slice(0, end);
    if (nameBytes.length > 31)
      throw new RangeError('FES wait name exceeds its32-byte native destination');
    let indexBytes = Uint8Array.of(45, 49);
    if (bytes[end] === 91) {
      const first = ++end;
      while (end < bytes.length && bytes[end] !== 32 && bytes[end] !== 93) end++;
      if (bytes[end] !== 93) return null;
      if (end === first) throw new Error('FES wait empty index scratch is not implemented');
      indexBytes = bytes.slice(first, end);
      if (indexBytes.length > 31)
        throw new RangeError('FES wait index exceeds its32-byte native destination');
    }
    return { nameBytes, index: this.instance.operandValue(indexBytes) | 0 };
  }
  wait(args, policy) {
    const instance = this.instance,
      parameters = instance.waitParameters,
      operandBytes = policy.operandBytes ?? 2560,
      argument = (index) => {
        if (args[index] === undefined) return null;
        const bytes = nativeDataString(instance.argumentBytes(args[index]));
        if (bytes.length >= operandBytes)
          throw new RangeError(`FES wait operand exceeds its ${operandBytes}-byte temporary`);
        return bytes;
      };
    let bytes = argument(0);
    if (bytes === null) return -1;
    const selector = fesByteView(bytes);
    if (policy.selectors.includes(selector)) {
      if (selector === 'frame') {
        parameters.frameThreshold = 0;
        const value = argument(1);
        if (value !== null) parameters.frameThreshold = instance.operandValue(value) >>> 0;
        return -2;
      }
      if (selector === 'tag') {
        parameters.frameThreshold = 0;
        parameters.tagBytes.fill(0);
        const value = argument(1);
        if (value !== null) {
          if (value.length > 31)
            throw new RangeError('FES wait tag exceeds its32-byte native destination');
          parameters.tagBytes.set(value);
        }
        this.pendingRecords.push({ operation: 'wait-tag', tagBytes: parameters.tagBytes.slice() });
        return -3;
      }
      if (selector === 'privateflag') {
        parameters.privateIndex = -1;
        const value = argument(1);
        if (value !== null) {
          parameters.privateIndex = instance.operandValue(value) | 0;
          return -7;
        }
      } else if (selector === 'string') {
        const value = argument(1);
        if (value !== null) {
          bytes = value;
          const reference = this.waitReference(bytes);
          if (
            reference &&
            this.collection.lookup(
              reference.nameBytes,
              reference.index === -1 ? 0 : reference.index,
            )
          ) {
            parameters.reference = reference;
            return -6;
          }
        }
      }
    } else {
      const reference = this.waitReference(bytes);
      if (
        reference &&
        this.collection.lookup(reference.nameBytes, reference.index === -1 ? 0 : reference.index)
      ) {
        parameters.reference = reference;
        return -4;
      }
    }
    const value = instance.operandValue(bytes) | 0;
    return value <= 0 ? 1 : value;
  }
  async pollWait() {
    if (this.closed) return false;
    const instance = this.instance,
      control = instance.commandDelayUntil,
      parameters = instance.waitParameters;
    if (control === null) return true;
    const force = () => {
        for (const root of this.collection.graph.children()) this.motions.requestSkip(root);
      },
      frameSkip = () => instance.keySkipEnabled && (instance.skipControl || instance.skipPressed),
      objectSkip = () =>
        instance.skipPressed &&
        (!instance.skipControl || instance.keySkipControlOnly || instance.keySkipEnabled),
      complete = () => {
        instance.commandDelayUntil = null;
        return true;
      };
    if (control === -1) {
      if (![...this.collection.graph.children()].some((root) => this.motions.busy(root)))
        instance.commandDelayUntil = null;
      else if (frameSkip()) force();
      return false; // The native noarg path always reaches this input's frame tail.
    }
    if (control === -2) {
      if ((instance.nativeFrameWord - instance.frameOrigin) >>> 0 >= parameters.frameThreshold)
        return complete();
      if (frameSkip()) {
        force();
        return complete();
      }
      return false;
    }
    if (control === -7) {
      const index = parameters.privateIndex;
      return index < 0 || index >= 512 || instance.local(index) !== 0 ? complete() : false;
    }
    if (control === -5) {
      if (objectSkip()) return complete();
      const reference = parameters.reference;
      if (!reference) throw new Error('Native FES m2_waiteff has no owned object reference');
      for (const object of this.collection.selection(reference.nameBytes, reference.index))
        if (object?.nativeType === 33 && object.nativeM2Playing) return false;
      return complete();
    }
    if (control === -4 || control === -6) {
      if (control === -4 && objectSkip()) return complete();
      const reference = parameters.reference;
      if (!reference) throw new Error('Native FES wait has no owned object reference');
      for (const object of this.collection.selection(reference.nameBytes, reference.index)) {
        if (!object) continue;
        if (control === -6) {
          if (![21, 37].includes(object.nativeType)) continue;
          const state = this.strings.state(object);
          if (state.remaining) {
            if (objectSkip()) state.finish = true;
            return false;
          }
        } else {
          const busy = soundTypes.has(object.nativeType)
            ? await this.world.fesSound.busy(instance, object)
            : object.nativeType === 23
              ? object.running && (await this.particles.send(instance, object, 318))
              : this.motions.busy(object);
          if (this.closed || busy) return false;
        }
      }
      return complete();
    }
    if (instance.nativeFrameWord >>> 0 >= control >>> 0) return complete();
    // Unlike frame/noarg, the original positive-deadline branch does not test the held latch.
    if (instance.keySkipEnabled && instance.skipPressed) {
      force();
      return complete();
    }
    return false;
  }
  async consumeWaitTag(tagBytes) {
    const packet = new NativeSoundPacket([], 32);
    packet.data.set(tagBytes);
    const instance = this.instance,
      sound = this.world.fesSound,
      bank = nativeEngineWord(await sound.send(instance, 215, 0, 0, packet), 'FES wait tag bank');
    if (bank === 0xffffffff || this.closed) return;
    const offset = nativeEngineWord(
      await sound.send(instance, 214, bank, 0, packet),
      'FES wait tag value',
    );
    if (this.closed) return;
    for (const entry of this.resources.entries) {
      const object = this.collection.lookup(entry.nameBytes, entry.index);
      if (!object || !soundTypes.has(object.nativeType)) continue;
      const state = sound.state(instance, object);
      if (state.get('bank') >>> 0 !== bank) continue;
      const sum = ((state.get('startClock') >>> 0) + offset) >>> 0,
        now = this.world.sound.now(),
        delta = sum <= now ? 0 : (sum - now) >>> 0;
      instance.waitParameters.frameThreshold =
        Math.floor((Math.imul(delta, 60) >>> 0) / 1000) >>> 0;
      instance.commandDelayUntil = -2;
      break; // Native resource order and the first matching Sound object own the stamp.
    }
  }
  elements(token) {
    const ref = this.reference(token),
      result = [];
    for (const object of this.collection.selection(ref.nameBytes, ref.index))
      if (object) result.push(object);
    return result;
  }
  targetFor(object, create) {
    let target = this.targets.get(object.handle);
    if (!target && create) {
      target = soundTypes.has(object.nativeType)
        ? this.world.fesSound.target(this.instance, object)
        : createFESMotionTarget(this.world.motionLibrary, this.instance, object);
      this.targets.set(object.handle, target);
      Object.defineProperty(object, 'motionTarget', { value: target, configurable: true });
    }
    return target;
  }
  setImageFile(object, name, bytes) {
    if (Object.hasOwn(object, 'fileSourceBytes')) {
      setFESImageSourceFilename(this.world, object, bytes);
      if (object.nativeType === 11 || object.nativeType === 12) object.sizeDirty = true;
      return;
    }
    if (object.nativeType === 11 || object.nativeType === 12) setFESPanelFile(object, name);
    else if (object.nativeType === 25) setFESDifImageFile(object, name);
    else setFESImageFile(object, name, bytes);
  }
  async applySpecial(object, record, index) {
    const type = object.nativeType,
      fields = record.fields;
    if (this.strings.supports(object))
      return this.strings.applyDefinition(this.instance, object, record);
    if (this.logs.supports(object)) return this.logs.applyDefinition(this.instance, object, record);
    if (soundTypes.has(type)) {
      const state = this.world.fesSound.state(this.instance, object);
      if (fields.has('FILE')) state.load(fields.get('FILE'));
      if (fields.has('STYPE')) state.set('systemVoice', fields.get('STYPE'), true);
      if (fields.has('CHANNEL')) state.setBank(fields.get('CHANNEL'));
      if (fields.has('BLEND')) state.set('bypassVolume', fields.get('BLEND'));
      if (fields.has('GROUP')) state.setGroup(fields.get('GROUP'));
      if (type === 10 && fields.has('SIZE')) {
        object.soundCapacity = fields.get('SIZE')[0];
        this.world.fesSound.initialize(this.instance, object, ['SIZE']);
      }
      return true;
    }
    if (type === 36) {
      if (fields.has('FILE'))
        setFESEffekseerFile(this.world.profile, object, fields.get('FILE'), record.fileBytes);
      return true;
    }
    if (type === 34) {
      if (fields.has('FILE'))
        await this.world.dataFES.loadStringTable(this.instance, object, fields.get('FILE'));
      return true;
    }
    if (type === 41) {
      if (fields.has('FILE'))
        await this.world.dataFES.loadTipsTable(this.instance, object, fields.get('FILE'));
      return true;
    }
    if (type === 33) {
      if (!this.world.m2FES) {
        try {
          this.world.runtime?.observeExistingFESFailure({
            script: this.instance.name ?? '',
            entry: 'definition.applySpecial',
            stack: [...(this.instance.player.stack ?? [])],
            type,
            object: object.key ?? object.name ?? '',
            index,
          });
        } catch {
          // Keep the original missing-driver failure at this exact FES entry.
        }
      }
      return this.world.m2FES.applyDefinition(this.instance, object, record, index);
    }
    return false;
  }
  get closed() {
    return this.platform.closed;
  }
  systemVoiceCommand(name, args) {
    return fesSystemVoiceCommand(this, name, args);
  }
  stringBank() {
    const record = this.world.objects.objects.get(this.instance.runtimeID),
      handle = record?.context.stringBank;
    return handle ? this.world.runtime.handles.get(handle, 'string-bank') : null;
  }
  writeString(index, bytes) {
    const bank = this.stringBank();
    if (!bank) throw new Error('FES string output requires its owning string bank');
    bank.setBytes(index, bytes);
  }
  clearStringRange(start, end) {
    const bank = this.stringBank();
    if (!bank) return;
    const first = start | 0,
      last = end | 0;
    if (first > last) return;
    if (last - first > bank.entries.size * 2) {
      for (const key of [...bank.entries.keys()]) {
        const signed = key | 0;
        if (signed >= first && signed <= last) {
          bank.entries.delete(key);
          bank.displaySpans.delete(key);
          bank.textSources.delete(key);
          bank.dirty = true;
        }
      }
      return;
    }
    for (let index = first; index <= last; index++) {
      const key = index >>> 0;
      if (bank.entries.delete(key)) bank.dirty = true;
      bank.displaySpans.delete(key);
      bank.textSources.delete(key);
    }
  }
  beforeStep() {
    if (this.closed) return;
    for (const entry of this.resources.entries) {
      const object = this.collection.lookup(entry.nameBytes, entry.index);
      if (object?.nativeType === 4) object.beforeCount = object.currentCount;
    }
    if (!nativeABI(this.world.profile).fes.motionUpdateAfterDecode) this.updateMotions();
  }
  afterStep() {
    if (nativeABI(this.world.profile).fes.motionUpdateAfterDecode) this.updateMotions();
  }
  updateMotions() {
    if (this.closed) return;
    const record = this.world.objects.objects.get(this.instance.runtimeID),
      frame = ((record.effectiveFrame ?? 0) - (record.pausedFrames ?? 0)) >>> 0;
    for (const root of this.collection.graph.children()) this.motions.update(root, frame);
  }
  queueBaseImage(object) {
    if (object?.nativeType === 4)
      this.pendingRecords.push({ operation: 'base-plane', handle: object.handle });
    else if (!object || [1, 2, 6, 11, 12, 22].includes(object.nativeType))
      this.pendingRecords.push({
        operation: 'base-image',
        bitmap: object ? this.images.currentBitmap(object) : 0,
      });
  }
  baseImagePriority(args) {
    let value = 1000;
    if (args[0] !== undefined) {
      const source = nativeDataString(args[0]);
      if (source.length >= 260)
        throw new RangeError('FES baseimg_pri token exceeds its 260-byte temporary');
      const bytes = nativeDataString(this.instance.argumentBytes(source));
      if (bytes.length >= 260)
        throw new RangeError('FES baseimg_pri operand exceeds its 260-byte temporary');
      if (bytes.length) value = this.instance.operandValue(bytes) | 0;
    }
    this.pendingRecords.push({ operation: 'base-priority', value });
    return -3;
  }
  resetActive() {
    this.pendingRecords.push({ operation: 'active-reference', reference: null });
    return 0;
  }
  react() {
    this.pendingRecords.push({ operation: 'react' });
    return -3;
  }
  lockActive(args) {
    let value = 0;
    if (args[0] !== undefined) {
      const source = nativeDataString(args[0]);
      if (source.length >= 1024)
        throw new RangeError('FES lockactive token exceeds its 1024-byte temporary');
      const bytes = nativeDataString(this.instance.argumentBytes(source));
      if (bytes.length >= 1024)
        throw new RangeError('FES lockactive operand exceeds its 1024-byte temporary');
      if (bytes.length) value = this.instance.operandValue(bytes) | 0;
    }
    this.pendingRecords.push({ operation: 'active-lock', value });
    return -3;
  }
  commonBytes(arg) {
    return nativeDataString(this.instance.argumentBytes(arg));
  }
  commonInt(arg) {
    const bytes = this.commonBytes(arg);
    return bytes.length ? this.instance.operandValue(bytes) | 0 : 0;
  }
  m2WaitEff(args) {
    if (args[0] === undefined) return 0;
    const reference = this.waitReference(this.commonBytes(args[0]));
    if (
      reference &&
      this.collection.lookup(reference.nameBytes, reference.index === -1 ? 0 : reference.index)
    ) {
      this.instance.waitParameters.reference = reference;
      return -5;
    }
    return 0;
  }
  bitCount(args) {
    if (args.length < 2) return 0;
    const target = this.commonInt(args[0]);
    let value = this.commonInt(args[1]) >>> 0,
      count = 0;
    while (value) {
      value = (value & (value - 1)) >>> 0;
      count++;
    }
    if (target >= 0) this.instance.setGlobal(target, count);
    return 0;
  }
  cursorMove(args) {
    if (args.length < 2) return 0;
    const x = this.commonInt(args[0]),
      y = this.commonInt(args[1]);
    this.pendingRecords.push({ operation: 'auto-move', x, y });
    return 0;
  }
  vramGet(args) {
    const total = args[0] !== undefined ? this.commonInt(args[0]) : -1,
      free = args[1] !== undefined ? this.commonInt(args[1]) : -1;
    if (total >= 0) this.instance.setGlobal(total, 256);
    if (free >= 0) this.instance.setGlobal(free, 256);
    return 0;
  }
  fpsEnable(args) {
    this.world.fpsDisplayEnabled = args[0] !== undefined ? Boolean(this.commonInt(args[0])) : true;
    return 0;
  }
  fpsGet(args) {
    const fps = (this.world.configuration?.screen?.fps ?? 60) | 0,
      current = args[0] !== undefined ? this.commonInt(args[0]) : -1,
      average = args[1] !== undefined ? this.commonInt(args[1]) : -1;
    if (current >= 0) this.instance.setGlobal(current, fps);
    if (average >= 0) this.instance.setGlobal(average, fps);
    return 0;
  }
  pixelShaderVersion(args) {
    if (args[0] === undefined) return 0;
    const bytes = this.commonBytes(args[0]);
    if (bytes.length >= 512)
      throw new RangeError('FES psversion operand exceeds its 512-byte temporary');
    const target = bytes.length ? this.instance.operandValue(bytes) | 0 : 0;
    // D3D9 PixelShaderVersion low 16 bits: (major << 8) | minor (0x0300 = PS 3.0).
    const version = (this.world.host?.nativePixelShaderVersion ?? 0x0300) & 0xffff;
    if (target >= 0) this.instance.setGlobal(target, version);
    return 0;
  }
  checkTitle(args, row) {
    const exitCode = args[0] !== undefined ? this.commonInt(args[0]) : 0;
    const tail = fesRawTail(row, 2);
    const expected = tail ? nativeDataString(tail) : new Uint8Array();
    const abi = nativeABI(this.world.profile);
    const actual = this.world.startupDocument
      ? nativeStartupCode(this.world.startupDocument, abi.startup.verification)
      : new Uint8Array();
    const matched =
      expected.length === actual.length && expected.every((byte, i) => byte === actual[i]);
    if (matched) return 0;
    this.pendingRecords.push({ operation: 'checktitle-exit', value: exitCode });
    return -3;
  }
  frontwingCommand(name, args) {
    switch (name) {
      case 'fw_init':
        this.pendingRecords.push({ operation: 'fw-init' });
        return -3;
      case 'fw_destroy':
        this.pendingRecords.push({ operation: 'fw-destroy' });
        return -3;
      case 'fw_auth':
      case 'fw_hash': {
        if (args[0] === undefined || args[1] === undefined) return 0;
        const first = this.commonBytes(args[0]),
          second = this.commonBytes(args[1]);
        if (first.length >= 2048 || second.length >= 2048)
          throw new RangeError(`FES ${name} operand exceeds its 2048-byte temporary`);
        this.pendingRecords.push({ operation: name === 'fw_auth' ? 'fw-auth' : 'fw-hash' });
        return -3;
      }
      case 'fw_limitpos': {
        if (args[0] === undefined) return 0;
        const bytes = this.commonBytes(args[0]);
        if (bytes.length >= 1024)
          throw new RangeError('FES fw_limitpos operand exceeds its 1024-byte temporary');
        const value = bytes.length ? this.instance.operandValue(bytes) | 0 : 0;
        this.pendingRecords.push({ operation: 'fw-limitpos', value });
        return -3;
      }
      case 'fw_activate':
        this.pendingRecords.push({ operation: 'fw-activate' });
        return -3;
      case 'fw_status': {
        if (args[0] === undefined) return 0;
        const bytes = this.commonBytes(args[0]);
        if (bytes.length >= 1024)
          throw new RangeError('FES fw_status operand exceeds its 1024-byte temporary');
        const target = bytes.length ? this.instance.operandValue(bytes) | 0 : 0;
        if (target >= 0) this.instance.setGlobal(target, this.fwStatus | 0);
        return 0;
      }
      case 'fw_actcode': {
        if (args[0] === undefined) return 0;
        const bytes = this.commonBytes(args[0]);
        if (bytes.length >= 1024)
          throw new RangeError('FES fw_actcode operand exceeds its 1024-byte temporary');
        const index = bytes.length ? this.instance.operandValue(bytes) | 0 : 0;
        this.pendingRecords.push({ operation: 'fw-actcode', index });
        return -3;
      }
      case 'fw_uniquecode':
        this.pendingRecords.push({ operation: 'fw-uniquecode' });
        return -3;
      default:
        return undefined;
    }
  }
  resolveDatabase(arg) {
    const handle = this.commonInt(arg) >>> 0;
    if (!handle) return null;
    const entry = this.world.runtime.handles.records.get(handle);
    return entry?.type === 'database' ? entry.value : null;
  }
  dictionaryCommand(name, args) {
    switch (name) {
      case 'dic_find': {
        if (args.length < 4) return 0;
        const db = this.resolveDatabase(args[0]),
          outFound = this.commonInt(args[1]),
          outKey = this.commonInt(args[2]),
          index = this.commonInt(args[3]),
          startBytes = args[4] !== undefined ? this.commonBytes(args[4]) : null,
          endBytes = args[5] !== undefined ? this.commonBytes(args[5]) : null,
          result = db ? db.find(index, startBytes, endBytes) : { found: 0, key: new Uint8Array() };
        if (outKey >= 0) this.writeString(outKey, result.key);
        if (outFound >= 0) this.instance.setGlobal(outFound, result.found);
        return 0;
      }
      case 'dic_appear':
      case 'dic_max_appear':
      case 'dic_id': {
        if (args.length < 3) return 0;
        const db = this.resolveDatabase(args[0]),
          outVar = this.commonInt(args[1]),
          keyBytes = this.commonBytes(args[2]),
          value = !db
            ? 0
            : name === 'dic_appear'
              ? db.appear(keyBytes)
              : name === 'dic_max_appear'
                ? db.maxAppear(keyBytes)
                : db.id(keyBytes);
        if (outVar >= 0) this.instance.setGlobal(outVar, value);
        return 0;
      }
      case 'dic_title': {
        if (args.length < 4) return 0;
        const db = this.resolveDatabase(args[0]),
          outTitle = this.commonInt(args[1]),
          outShort = this.commonInt(args[2]),
          keyBytes = this.commonBytes(args[3]),
          titles = db?.title(keyBytes);
        if (titles) {
          if (outTitle >= 0) this.writeString(outTitle, titles.title);
          if (outShort >= 0) this.writeString(outShort, titles.titleS);
        }
        return 0;
      }
      case 'dic_ind': {
        if (args.length < 3) return 0;
        const db = this.resolveDatabase(args[0]),
          outText = this.commonInt(args[1]),
          keyBytes = this.commonBytes(args[2]),
          text = db?.ind(keyBytes);
        if (outText >= 0) this.writeString(outText, text ?? new Uint8Array());
        return 0;
      }
      case 'dic_update': {
        if (args.length < 4) return 0;
        const db = this.resolveDatabase(args[0]),
          outNew = this.commonInt(args[1]),
          outBits = this.commonInt(args[2]),
          keyBytes = this.commonBytes(args[3]),
          info = db ? db.update(keyBytes) : { isNew: 0, bits: 0 };
        if (outNew >= 0) this.instance.setGlobal(outNew, info.isNew);
        if (outBits >= 0) this.instance.setGlobal(outBits, info.bits);
        return 0;
      }
      case 'dic_update_clear': {
        if (args.length < 1) return 0;
        const db = this.resolveDatabase(args[0]);
        if (db) db.clearUpdate(args[1] !== undefined ? this.commonBytes(args[1]) : null);
        return 0;
      }
      default:
        return undefined;
    }
  }
  autoMove(args) {
    if (args[0] === undefined) return 0;
    const operand = nativeDataString(this.instance.argumentBytes(args[0]));
    let end = 0;
    while (end < operand.length && operand[end] !== 32 && operand[end] !== 91) end++;
    // The original reference reader rejects an empty pre-expansion name.
    if (!end) return 0;
    if (operand[end] === 91) {
      let close = end + 1;
      while (close < operand.length && operand[close] !== 32 && operand[close] !== 93) close++;
      if (close - end > 511)
        throw new RangeError('FES object index exceeds its512-byte destination');
      if (operand[close] !== 93) {
        this.instance.diagnostic('FES automove object reference has no closing bracket');
        return 0;
      }
    }
    // The token getter has already run bank/SCRIPT. Only the distinct original
    // reference-name bank and numeric-index stages belong here, not another getter.
    const reference = this.definitions.reference(operand, { allowEmptyName: true }),
      object = this.collection.lookup(reference.nameBytes, reference.index);
    if (object && [1, 2, 6, 11, 12, 22].includes(object.nativeType)) {
      const [x, y] = fesButtonCursorPoint(this.instance, object);
      this.pendingRecords.push({ operation: 'auto-move', x, y });
    }
    return 0;
  }
  autoMoveEx(args) {
    const values = [];
    for (let at = 0; at < 3; at++) {
      if (args[at] === undefined) {
        if (at < 2) return 0;
        values.push(8);
        break;
      }
      const bytes = nativeDataString(this.instance.argumentBytes(args[at]));
      if (bytes.length >= 2560)
        throw new RangeError('FES automoveex operand exceeds its 2560-byte temporary');
      values.push(evaluate(fesNarrowText(bytes), this.instance) | 0);
    }
    // Each original coordinate load sign-extends its low word before the OR.
    // A negative X therefore also sets bits in the packed Y half.
    const x = (values[0] << 16) >> 16,
      y = (values[1] << 16) >> 16;
    this.pendingRecords.push({
      operation: 'auto-move-ex',
      packed: ((y << 16) | x) >>> 0,
      frames: values[2],
    });
    return 0;
  }
  restoreMove() {
    this.pendingRecords.push({ operation: 'restore-move' });
    return 0;
  }
  buttonSimulate(args) {
    const values = [];
    for (let at = 0; at < 2; at++) {
      if (args[at] === undefined) return 0;
      const bytes = nativeDataString(this.instance.argumentBytes(args[at]));
      if (bytes.length >= 2560)
        throw new RangeError('FES btnsimulate operand exceeds its 2560-byte temporary');
      values.push(bytes.length ? this.instance.value(fesNarrowText(bytes)) | 0 : 0);
    }
    this.pendingRecords.push({ operation: 'button-simulate', index: values[0], value: values[1] });
    return -3;
  }
  queueDecode() {
    if (!nativeABI(this.world.profile).fes.frameDecodeResources) return 0;
    this.pendingRecords.push({ operation: 'decode' });
    return -3;
  }
  async flushRecords(executorEntry) {
    while (!this.closed && this.pendingRecords.length) {
      const record = this.pendingRecords.shift();
      if (this.platform.supports(record)) await this.platform.consume(record);
      else if (record.operation === 'default-reference')
        this.instance.defaultButton = record.reference.nameBytes.length ? record.reference : null;
      else if (record.operation === 'active-reference')
        await this.instance.player.nativeInput.consumeActiveReference(record.reference);
      else if (record.operation === 'react') await this.instance.player.nativeInput.consumeReact();
      else if (record.operation === 'auto-move')
        await this.instance.player.nativeInput.consumeAutoMove(record);
      else if (record.operation === 'auto-move-ex')
        await this.instance.player.nativeInput.consumeAutoMoveEx(record);
      else if (record.operation === 'restore-move')
        await this.instance.player.nativeInput.consumeRestoreMove();
      else if (record.operation === 'button-simulate')
        await this.instance.player.nativeInput.consumeButtonSimulation(record);
      else if (record.operation === 'wait-tag') {
        try {
          await this.consumeWaitTag(record.tagBytes);
        } finally {
          record.tagBytes = null;
        }
      } else if (record.operation === 'decode') await this.syncResources(executorEntry);
      else if (record.operation === 'active-lock')
        this.instance.player.nativeInput.state.activeLock = record.value;
      else if (record.operation === 'draw-upload')
        await this.world.sendEngine(
          this.instance.player.surface,
          this.instance.runtimeID,
          286,
          0,
          record.value,
        );
      else if (record.operation === 'base-plane') {
        const object = this.collection.graph.get(record.handle);
        if (!object || object.nativeType !== 4)
          throw new Error('FES baseimg pending PLANE has no live semantic object');
        await this.world.graphics.baseImage(this.instance, object);
      } else if (record.operation === 'base-image') {
        const draw = this.world.graphics.drawTasks.get(this.instance.player.surface);
        if (!draw?.state.renderer)
          throw new Error('FES baseimg requires its initialized Draw surface');
        await draw.setBaseImage(record.bitmap);
      } else if (record.operation === 'base-priority') {
        const draw = this.world.graphics.drawTasks.get(this.instance.player.surface);
        if (draw) await draw.setBasePriority(record.value);
      } else if (record.operation === 'fw-init') {
        this.fwInitialized = true;
      } else if (record.operation === 'fw-destroy') {
        this.fwInitialized = false;
      } else if (
        record.operation === 'fw-auth' ||
        record.operation === 'fw-hash' ||
        record.operation === 'fw-limitpos'
      ) {
        // Browser-hosted packages have no Windows optical-disc activation backend.
      } else if (record.operation === 'fw-activate' || record.operation === 'fw-uniquecode') {
        if (this.fwInitialized) this.fwStatus = 0;
      } else if (record.operation === 'fw-actcode') {
        if (this.fwInitialized && record.index >= 0 && this.stringBank())
          this.writeString(record.index, new Uint8Array());
      } else if (record.operation === 'checktitle-exit') {
        this.instance.finished = record.value | 0;
      } else throw new Error('Unknown FES scheduling operation');
    }
  }
  async initializeResources() {
    await this.resources.appendPending(this.collection);
  }
  transferResourcesTo(next) {
    if (next.resources.entries.length || next.resources.nextEntryID !== 1)
      throw new Error('FES task resources require a fresh receiving Core');
    next.resources.entries = this.resources.entries;
    next.resources.nextEntryID = this.resources.nextEntryID;
    this.resources.entries = [];
    this.resources.nextEntryID = 1;
    next.ownedTaskIDs = this.ownedTaskIDs;
    this.ownedTaskIDs = new Set();
  }
  async sync({ restoring = false, resourcesOnly = false, executorEntry } = {}) {
    if (restoring) {
      for (const entry of this.resources.entries)
        this.validateEntry(entry, this.collection.lookup(entry.nameBytes, entry.index));
      for (const object of this.instance.objects) {
        if (this.controls.supports(object))
          await this.controls.update(this.instance, object, { restoring: true });
        if (this.strings.supports(object))
          await this.strings.update(this.instance, object, { restoring: true });
        if (this.logs.supports(object))
          await this.logs.update(this.instance, object, { restoring: true });
        if (this.particles.supports(object))
          await this.particles.update(this.instance, object, { restoring: true });
      }
      return;
    }
    if (resourcesOnly) return this.resources.traverse({ executorEntry });
    await this.flushRecords(executorEntry);
    await this.syncResources(executorEntry);
  }
  async syncResources(executorEntry) {
    for (const entry of this.resources.entries) {
      const object = this.collection.lookup(entry.nameBytes, entry.index);
      if (!object || !this.images.supports(object) || !(object.displayDelta | 0)) continue;
      const plane = this.images.find(this.instance, object.planeReference);
      if (!plane) continue;
      if (plane.nativeType !== 4) throw new Error('FES display counter target has no PLANE fields');
      plane.currentCount = (plane.currentCount + (object.displayDelta > 0 ? 1 : -1)) | 0;
      object.displayDelta = 0;
    }
    await this.resources.appendPending(this.collection);
    await this.resources.traverse({ executorEntry });
  }
  async allocateEntry(entry, object) {
    const type = object.nativeType;
    if (type === 6) {
      entry.initialHandle = object.handle;
      entry.initialCore = this.instance.player.nativeCoreGeneration ?? null;
    }
    if (imageEntryTypes.has(type)) {
      await this.images.allocateEntry(this.instance, object, entry);
      if (type === 6) {
        object.nativeInputTaskID = entry.buttonTaskID = await this.world.objects.create({
          kind: 6,
          parent: this.instance.runtimeID,
          creator: this.instance.runtimeID,
          name: 'FE Button',
        });
        this.instance.player.nativeInput.registerObject(
          this.collection.reference(object),
          entry.buttonTaskID,
        );
      }
    } else if (this.controls.supports(object) || this.strings.supports(object)) {
      object.nativeTaskID = null;
      await (this.controls.supports(object) ? this.controls : this.strings).initialize(
        this.instance,
        object,
      );
      entry.cleanupTaskID = object.nativeTaskID;
    } else if (type === 23) {
      await this.particles.allocateEntry(this.instance, object, entry);
    } else if (effectTypes.has(type)) {
      const effect = this.effects.initialize(object);
      Object.assign(effect, {
        phase: 'unallocated',
        taskId: 0,
        taskKind: 0,
        ownedBitmaps: [],
        borrowedBitmap: 0,
        drawTaskId: 0,
      });
      await this.effects.model.allocate(effect);
      entry.effectTaskID = effect.taskId;
      entry.effectOwnedBitmaps = effect.ownedBitmaps.slice();
    } else if (![3, 4, 9, 10, 24, 25, 29, 33, 36, 37, 38, 39, 40].includes(type))
      throw new Error('Unimplemented FES resource allocator raw' + type);
    for (const id of [
      entry.cleanupTaskID,
      entry.buttonTaskID,
      entry.particle?.taskID,
      entry.effectTaskID,
    ])
      if (id != null) this.ownedTaskIDs.add(id);
  }
  async visitEntry(entry, object, context = {}) {
    const { instance, world } = this,
      type = object.nativeType,
      options = { configurationDirty: world.configurationDirty };
    if (imageEntryTypes.has(type)) await this.images.visitEntry(instance, object, entry, options);
    else if (type === 25) {
      await this.images.update(instance, object, options);
      entry.lastOwnerSource = object.imageResource?.source ?? 0;
    } else if (type === 3 || type === 4) {
      await this.planes.update(instance, object, {
        ...options,
        previousTaskID: entry.previousTaskID ?? null,
      });
      entry.previousTaskID = object.nativeTaskID;
      if (object.nativeTaskID != null) this.ownedTaskIDs.add(object.nativeTaskID);
    } else if (type === 36) {
      await this.effekseer.update(instance, object, {
        ...options,
        executorEntry: context.executorEntry,
        previousTaskID: entry.previousTaskID ?? null,
        bindTask: (id) => {
          if (this.closed) return false;
          entry.previousTaskID = id;
          this.ownedTaskIDs.add(id);
          return true;
        },
      });
    } else if (type === 33) {
      await world.m2FES.update(instance, object, {
        ...options,
        previousTaskID: entry.previousTaskID ?? null,
      });
      entry.previousTaskID = object.nativeTaskID;
      if (object.nativeTaskID != null) this.ownedTaskIDs.add(object.nativeTaskID);
    } else if (soundTypes.has(type)) {
      const state = await world.fesSound.update(instance, object, {
        ...options,
        advanceMotion: false,
      });
      entry.soundOwned = state.get('playOption');
      entry.soundIndex = state.get('bank');
    } else if (this.controls.supports(object))
      await this.controls.update(instance, object, options);
    else if (this.strings.supports(object)) await this.strings.update(instance, object, options);
    else if (this.logs.supports(object)) await this.logs.update(instance, object, options);
    else if (this.particles.supports(object))
      await this.particles.update(instance, object, options);
    else if (type === 40) await this.planes.updateViewport(instance, object);
    else if (effectTypes.has(type)) await this.effects.update(object, options);
    else if (![0, 34, 35, 41].includes(type))
      throw new Error('Unimplemented FES resource driver raw' + type);
  }
  configurationWillChange() {
    for (const object of this.collection.ordered())
      if (object.nativeType !== 1 && imageEntryTypes.has(object.nativeType))
        this.images.configurationChanged(object);
  }
  async configurationChanged() {
    const player = this.instance.player,
      owner = this.world.objects.objects.get(this.instance.runtimeID),
      live = () =>
        !this.closed &&
        owner?.state !== 'releasing' &&
        owner?.implementation?.player === player &&
        this.world.objects.objects.get(this.instance.runtimeID) === owner;
    for (const entry of this.resources.entries) {
      if (!live()) return;
      const type = entry.savedType;
      if (
        !soundTypes.has(type) &&
        type !== 21 &&
        type !== 29 &&
        !((type === 37 || type === 39) && nativeABI(this.world.profile).capabilities.utf8Text)
      )
        continue;
      const object = this.collection.lookup(entry.nameBytes, entry.index);
      if (!object) continue;
      if (soundTypes.has(type)) {
        if (!soundTypes.has(object.nativeType))
          throw new Error(
            `Unrecovered FES configuration callback raw${type} on raw${object.nativeType}`,
          );
        await this.world.fesSound.configurationChanged(this.instance, object, live);
        if (!live()) return;
      } else {
        if (object.nativeType !== type)
          throw new Error(
            `Unrecovered FES configuration callback raw${type} on raw${object.nativeType}`,
          );
        this.strings.configurationChanged(object);
      }
    }
  }
  async requestDestroy(id) {
    if (id != null && this.world.objects.objects.has(id))
      await this.world.objects.destroy(id, this.instance.runtimeID);
  }
  async cleanupEntry(entry) {
    const type = entry.savedType;
    if (imageEntryTypes.has(type)) await this.images.cleanupEntry(this.instance, entry);
    else if ([3, 4, 33, 36].includes(type)) await this.requestDestroy(entry.previousTaskID);
    else if ([13, 14, 15, 21, 29, 37, 39].includes(type))
      await this.requestDestroy(entry.cleanupTaskID);
    else if ([7, 8, 26, 27, 30].includes(type)) {
      await this.requestDestroy(entry.effectTaskID);
      for (const bitmap of entry.effectOwnedBitmaps ?? [])
        await this.world.graphics.images.release(bitmap);
    } else if (soundTypes.has(type) && entry.soundOwned && entry.soundIndex !== -1)
      await this.world.fesSound.send(this.instance, 181, entry.soundIndex);
    else if (type === 23) this.particles.cleanupEntry(entry);
    else if (type === 25 && entry.lastOwnerSource)
      await this.removeDifOutput(entry.lastOwnerSource);
    await this.instance.player.nativeReleaseInitial?.(entry);
    // Explicit zeroed raw23 guard and missing mosaic/LOG cleanup branches.
  }
  validateEntry(entry, object) {
    if (entry.savedType === 6) validateFESButtonInitialHandle(entry);
    if (
      entry.savedType === 6 &&
      this.instance.player.nativeCoreGeneration !== undefined &&
      (!Number.isSafeInteger(entry.initialCore) ||
        entry.initialCore < 1 ||
        entry.initialCore > this.instance.player.nativeCoreGeneration)
    )
      throw new Error('FES BUTTON resource has no valid initial Core identity');
    if (entry.savedType === 36) this.effekseer.validateEntry(this.instance, object, entry);
    if (entry.savedType === 23) this.particles.validateEntry(this.instance, object, entry);
    if (imageEntryTypes.has(entry.savedType))
      this.images.validateEntry(this.instance, object, entry);
    for (const id of [
      entry.previousTaskID,
      entry.cleanupTaskID,
      entry.effectTaskID,
      entry.particleTaskID,
      entry.buttonTaskID,
    ])
      if (id != null) {
        const record = this.world.objects.objects.get(id);
        if (!record || record.parent !== this.instance.runtimeID)
          throw new Error('FES resource checkpoint child has no owning World task');
      }
    for (const bitmap of entry.effectOwnedBitmaps ?? []) this.world.graphics.images.get(bitmap);
  }
  async removeDifOutput(source) {
    const draw = this.world.graphics.drawTasks.get(this.instance.player.surface);
    if (!draw?.state.renderer) return;
    for (const item of [...draw.state.renderer.items].sort((a, b) => a.key - b.key))
      if (this.world.retainedDraw.record(draw, item.key)?.source === source) {
        await draw.remove(item.key);
        break;
      }
  }
  async stopExtra(object) {
    if (soundTypes.has(object.nativeType)) this.world.fesSound.state(this.instance, object).play(0);
    else if (object.nativeType === 23) this.particles.stop(object);
    else if (object.nativeType === 36) requestFESEffekseerPlay(object);
    else throw new Error('FES stop has no JS task service for raw' + object.nativeType);
  }
  context(args, context) {
    const { instance } = this;
    return {
      ...context,
      argument: (i) => instance.value(instance.soundArgument(args[i])) | 0,
      text: (i) => instance.soundArgument(args[i]),
      bytes: (i) => instance.argumentBytes(args[i]),
      evaluate: (token) => instance.value(instance.soundArgument(token)),
      evaluateExpanded: (token) => instance.value(token),
    };
  }
  async screenCommand(verb, args) {
    if (!screenVerbs.has(verb)) throw new Error('Unknown FES screen command ' + verb);
    const ctx = this.context(args, {});
    await this.effects.screenCommand(verb, args, {
      top: this.topObject().handle,
      evaluate: ctx.evaluate,
      text: (token) => this.instance.soundArgument(token),
    });
    return 0;
  }
  async command(verb, selection, args, source = {}) {
    const { instance, collection, world } = this,
      context = this.context(args, {
        ...source,
        index: selection.index,
        referenceAddress: source.objectNameAddress,
      });
    if (verb === 'noact' || verb === 'setact') {
      if (selection.index === -1) return 0;
      if (args[0] !== undefined) {
        const bytes = nativeDataString(context.bytes(0));
        // The original numeric helper returns0 before parsing an empty C-string.
        if (bytes.length) context.evaluateExpanded(fesNarrowText(bytes));
      }
      const object = collection.lookup(selection.nameBytes, selection.index);
      if (object?.nativeType === 6)
        this.pendingRecords.push({
          operation: verb === 'noact' ? 'default-reference' : 'active-reference',
          reference: {
            nameBytes: new Uint8Array(nativeDataString(selection.nameBytes)),
            index: selection.index | 0,
          },
        });
      return 0;
    }
    if (FES_COMMON_COMMANDS.has(verb))
      return this.common.command(verb, selection, args, {
        ...context,
        argument: (index) => instance.operandValue(context.bytes(index)),
      });
    if (FES_IMAGE_CONTROL_COMMANDS.has(verb))
      return this.imageCommands.command(verb, selection, args, context);
    if (FES_RESOURCE_COMMANDS.has(verb))
      return this.resourceCommands.command(verb, selection, args, context);
    const count =
        selection.index === -1 ? collection.count(selection.nameBytes) : selection.index + 1,
      first = selection.index === -1 ? 0 : selection.index,
      lookup = (index) => collection.lookup(selection.nameBytes, index);
    if (verb === 'init') {
      if (
        args[0] === undefined ||
        args[1] === undefined ||
        args[2] === undefined ||
        args[3] === undefined ||
        args[4] === undefined
      )
        throw new Error('FES PARTICLE init requires all authored parameters');
      const family = evaluate(fesNarrowText(context.bytes(0)), instance) | 0,
        program = context.text(1),
        texture = context.text(2),
        particleCount = evaluate(fesNarrowText(context.bytes(3)), instance) | 0,
        priority = evaluate(fesNarrowText(context.bytes(4)), instance) | 0;
      if (encodeCP932(program).length >= 64 || encodeCP932(texture).length >= 64)
        throw new RangeError('FES PARTICLE names exceed their defined slots');
      const configuration = { family, program, texture, count: particleCount, priority };
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object || object.nativeType !== 23) continue;
        configureFESParticle(object, configuration);
      }
      return 0;
    }
    if (verb === 'start') {
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object || object.nativeType !== 23) continue;
        this.particles.start(object);
      }
      return 0;
    }
    if (verb === 'param') {
      const values = [];
      for (let index = 0; index < 32 && args[index] !== undefined; index++)
        values.push(evaluate(fesNarrowText(context.bytes(index)), instance) | 0);
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object || object.nativeType !== 23) continue;
        setFESParticleRegisters(object, values);
      }
      return 0;
    }
    if (verb === 'attach') {
      const operand = args[0] === undefined ? null : nativeDataString(context.bytes(0)),
        reference =
          operand === null
            ? null
            : readFESButtonAttachment(
                operand,
                () =>
                  operand.length === 1 && operand[0] === 64 && instance.eventObject
                    ? this.reference(operand, { allowEmptyName: true })
                    : this.definitions.reference(operand, { allowEmptyName: true }),
                (message) => instance.diagnostic(message),
              );
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object) break;
        if (object.nativeType === 6) setFESButtonAttachment(object, reference);
        else if (object.nativeType === 23) {
          if (!reference)
            throw new Error('FES PARTICLE attach has no proved missing/invalid-reference state');
          const target = collection.lookup(reference.nameBytes, reference.index);
          if (!target) throw new Error('FES PARTICLE attach has no proved missing-target state');
          if ([3, 4, 33].includes(target.nativeType))
            this.particles.attach(instance, object, target);
        }
      }
      return 0;
    }
    if (verb === 'layout' && args.length) {
      const mode = context.text(0);
      context.layoutMode = mode;
      if (['font', 'fontind', 'fontind_sub'].includes(mode)) {
        if (!nativeABI(world.profile).text.layoutModes.includes(mode)) return 0;
        if (!(source.commandBytes instanceof Uint8Array))
          throw new TypeError('FES layout font requires its exact executing command bytes');
        const indexed = mode !== 'font',
          tail = fesRawTail(source.commandBytes, indexed ? 4 : 3),
          index = indexed && args[1] !== undefined ? context.argument(1) : 0,
          bytes = tail.length
            ? new Uint8Array(tail)
            : fesConfigurationFontBytes(world.profile, world.configuration),
          parameters = indexed ? [index, bytes] : [bytes];
        for (let at = first; at < count; at++) {
          const object = lookup(at);
          if (!object) continue;
          if (mode !== 'fontind_sub' && this.strings.supports(object))
            this.strings.setFont(object, bytes, index);
          else if (this.logs.supports(object))
            await this.logs.model(instance, object).layout(mode, parameters, Number);
        }
        return 0;
      }
      if (mode === 'prof' || mode === 'd_prof') {
        if (!(source.commandBytes instanceof Uint8Array))
          throw new TypeError('FES layout profile requires its exact executing command bytes');
        const tail = fesRawTail(source.commandBytes, 4);
        const index = args[1] === undefined ? 0 : context.argument(1),
          bytes = tail.length ? new Uint8Array(tail) : undefined;
        for (let at = first; at < count; at++) {
          const object = lookup(at);
          if (!object) continue;
          if (object.nativeType === 21 || object.nativeType === 37)
            this.strings.setProfile(object, mode, index, bytes);
          else if (mode === 'prof' && this.logs.supports(object))
            await this.logs
              .model(instance, object)
              .layout(mode, bytes === undefined ? [index] : [index, bytes], Number);
        }
        return 0;
      }
    }
    if (verb === 'getdiv') {
      let division = 0;
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (object?.nativeType === 29 || object?.nativeType === 39)
          division = this.strings.state(object).division;
      }
      instance.setLocal(0, division);
      return 0;
    }
    if (textSelectionCommands.has(verb)) {
      let parameters = args;
      if (verb === 'linecnt') {
        if (!args.length) return 0;
        parameters = [context.argument(0)];
      } else if (verb === 'endpos' || verb === 'drawarea')
        parameters = [0, 1].map((at) =>
          args[at] === undefined ? undefined : context.argument(at),
        );
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object) {
          if (verb === 'insert' || verb === 'linecnt') break;
          continue;
        }
        const type = object.nativeType;
        if (
          verb === 'insert'
            ? type === 29 || type === 39
            : verb === 'linecnt' || verb === 'drawarea'
              ? type === 21 || type === 37
              : textTypes.has(type)
        )
          await this.strings.command(instance, object, verb, parameters, context);
        else if (verb === 'reset' && this.logs.supports(object))
          await this.logs.command(instance, object, verb, parameters, context);
      }
      return 0;
    }
    if (verb === 'str' || verb === 'strsj' || verb === 'apend' || verb === 'name') {
      const hasTail = source.rawTail === undefined ? args.length > 0 : source.rawTail.length > 0;
      if (verb === 'apend' && !hasTail) return 0;
      const inputBytes = hasTail
        ? this.strings.input(instance, null, args, context)
        : new Uint8Array();
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (
          !object ||
          !this.strings.supports(object) ||
          (verb === 'name' && object.nativeType !== 29 && object.nativeType !== 39)
        )
          continue;
        await this.strings.command(instance, object, verb, args, { ...context, inputBytes });
      }
      return 0;
    }
    if (verb === 'wipe' || (verb === 'draw' && lookup(first)?.nativeType === 4)) {
      await this.effects.areaCommand(verb, lookup(first), args, {
        referenceIndex: selection.index,
        evaluate: context.evaluate,
        text: (token) => instance.soundArgument(token),
      });
      return 0;
    }
    if (
      verb === 'draw' &&
      lookup(first)?.nativeType === 6 &&
      nativeABI(world.profile).fes.buttonDrawNoop
    )
      return 0;
    if (!FES_BUILTIN_VERBS.has(verb)) {
      const raw = instance.program.subcommands[verb];
      if (!raw) {
        if (!lookup(first)) throw new Error('Unimplemented FES object command ' + verb);
        instance.diagnostic('Unimplemented FES object command ' + verb);
        return 0;
      }
      const definition = motionDefinition(verb, { ...raw, words: raw.words.map(fesNarrowText) });
      for (let at = first; at < count; at++) {
        const object = lookup(at);
        if (!object) break;
        await this.motions.subcommand(
          object,
          definition,
          args.map(fesNarrowText),
          (token, current) => instance.value(instance.soundArgument(token), current),
        );
      }
      return 0;
    }
    if (verb === 'userfontobj' && args.length) context.reference = this.reference(args[0]);
    for (let at = first; at < count; at++) {
      const object = lookup(at);
      if (!object) break;
      const type = object.nativeType;
      if (this.logs.supports(object) && FES_LOG_VERBS.has(verb)) {
        await this.logs.command(instance, object, verb, args, context);
      } else if (this.logs.supports(object) && verb === 'draw')
        await this.logs.model(instance, object).display(1);
      else if (this.strings.supports(object) && FES_TEXT_VERBS.has(verb)) {
        await this.strings.command(instance, object, verb, args, context);
      } else if (soundTypes.has(type)) {
        const result = await world.fesSound.command(instance, object, verb, args, context);
        if (typeof result === 'number' && result !== 0) return result;
      } else if (type === 36 && verb === 'play') requestFESEffekseerPlay(object);
      else if (type === 33 && FES_M2_VERBS.has(verb))
        await world.m2FES.command(instance, object, verb, args, context);
      else if (type === 34 || type === 35 || type === 41) {
        await world.dataFES.command(instance, object, verb, args, context);
      } else throw new Error('Unimplemented FES raw' + type + ' command ' + verb);
    }
    return 0;
  }
  async maskOutputs(sleeping, { resourcesOnly = false } = {}) {
    const { instance, world } = this,
      entries = resourcesOnly ? this.resources.entries : instance.objects;
    instance.player.nativeInput.state.sleeping = !!sleeping;
    for (const entry of entries) {
      const object = resourcesOnly ? this.collection.lookup(entry.nameBytes, entry.index) : entry;
      if (!object) continue;
      if (this.images.supports(object) && object.imageResource?.binding) {
        const binding = object.imageResource.binding;
        await world.sendEngine(
          binding.surface,
          instance.runtimeID,
          287,
          object.renderID,
          Number(object.disp && !sleeping),
        );
      } else if (this.controls.supports(object)) {
        if (resourcesOnly) await this.controls.setSleepVisibility(instance, object, sleeping);
        else await this.controls.update(instance, object);
      } else if (
        [3, 4, 21, 29, 33, 36, 37, 39].includes(object.nativeType) &&
        object.nativeTaskID != null
      )
        await world.sendEngine(
          object.nativeTaskID,
          instance.runtimeID,
          47,
          0,
          Number(object.disp && !sleeping),
        );
      if (object.nativeType === 6 && object.nativeInputTaskID != null)
        await world.sendEngine(
          object.nativeInputTaskID,
          instance.runtimeID,
          92,
          0,
          Number(object.enable && !sleeping),
        );
      if (resourcesOnly && sleeping && [7, 8].includes(object.nativeType)) {
        const effect = this.effects.state(object);
        if (effect?.taskId) await this.effects.send(effect.taskId, 258);
      }
    }
    await instance.player.nativeInput.sync();
  }
  async setSleeping(value, context = {}) {
    const sleeping = Boolean(value),
      { instance } = this;
    if (nativeABI(this.world.profile).fes.legacySleepMask) {
      await this.maskOutputs(sleeping, { resourcesOnly: true });
    } else {
      if (instance.player.nativeInput.state.sleeping === sleeping) return;
      await instance.player.notify(sleeping ? '_FES_SLEEP_' : '_FES_WAKE_');
      await this.resources.traverse({ executorEntry: context.executorEntry });
      if (sleeping)
        for (const effect of this.effects.model.entries.values())
          if ([7, 8].includes(effect.type) && effect.taskId)
            await this.effects.send(effect.taskId, 258);
      await this.maskOutputs(sleeping);
    }
    if (!sleeping && this.world.graphics.drawTasks.get(instance.player.surface)?.state.renderer)
      await this.world.sendEngine(instance.player.surface, instance.runtimeID, 292);
  }
  async closeObject(object) {
    if (object.nativeType === 16 || object.nativeType === 17) clearFESToneTable(object);
    this.targetFor(object, false)?.clear();
    this.targets.delete(object.handle);
    if (this.images.supports(object)) await this.images.closeObject(object);
    if (this.logs.supports(object)) this.logs.close(object);
    if (effectTypes.has(object.nativeType)) {
      this.effects.model.entries.delete(object.handle);
      this.effects.model.packets.delete(object.handle);
    }
    // Every native FES base owns a manager, including an empty object for
    // which the JS motion target has not yet been needed.
    if (!this.reclaimingMetadata) this.world.motionLibrary.managerDestroyed();
  }
  serializeObject(object) {
    const result = clone({ ...object });
    if (imageEntryTypes.has(object.nativeType)) delete result.imageResource;
    if (object.nativeType === 23) delete result.particleResource;
    if (soundTypes.has(object.nativeType))
      result.nativeSoundState.motion = this.targetFor(object, false)?.snapshot() ?? null;
    return result;
  }
  snapshot() {
    return {
      platform: this.platform.snapshot(),
      collection: this.collection.snapshot(),
      resources: this.resources.snapshot(),
      top: this.top ? this.serializeObject(this.top) : null,
      effects: this.effects.snapshot(),
      motions: [...this.targets]
        .filter(([handle]) => !soundTypes.has(this.collection.graph.get(handle)?.nativeType))
        .map(([handle, target]) => [handle, target.snapshot()]),
      pendingRecords: clone(this.pendingRecords),
      fwInitialized: this.fwInitialized,
      fwStatus: this.fwStatus,
      ownedTaskIDs: [...this.ownedTaskIDs],
    };
  }
  async restore(state) {
    this.top = state.top
      ? Object.assign(
          this.construct({
            type: 'BASE',
            nativeType: 0,
            baseName: '_TOPOBJ_',
            index: 0,
            key: '_TOPOBJ_',
          }),
          clone(state.top),
        )
      : null;
    this.collection.restore(state.collection, { extraObjects: this.top ? [this.top] : [] });
    Object.assign(this.instance, {
      objects: this.collection.objects,
      byKey: this.collection.byKey,
      collection: this.collection,
    });
    this.bindMotionGraph();
    this.effects.restore(state.effects);
    this.pendingRecords = clone(state.pendingRecords);
    this.fwInitialized = Boolean(state.fwInitialized);
    this.fwStatus = (state.fwStatus ?? 0) | 0;
    this.platform.restore(state.platform);
    this.ownedTaskIDs = new Set(state.ownedTaskIDs);
    await this.resources.restore(state.resources);
    for (const object of this.instance.objects)
      if (soundTypes.has(object.nativeType)) {
        await this.world.fesSound.restore(this.instance, object);
        const target = this.world.fesSound.targets.get(object);
        if (target) {
          this.targets.set(object.handle, target);
          Object.defineProperty(object, 'motionTarget', { value: target, configurable: true });
        }
      }
    for (const [handle, saved] of state.motions)
      await this.motions.restore(this.collection.graph.get(handle), saved);
  }
  async close({ metadataOnly = false } = {}) {
    this.reclaimingMetadata = metadataOnly;
    await this.platform.close();
    this.pendingRecords.length = 0;
    this.fwInitialized = false;
    this.fwStatus = 0;
    await this.collection.close();
    await this.resources.close();
    this.effects.model.entries.clear();
    this.effects.model.packets.clear();
    if (this.top) {
      this.targetFor(this.top, false)?.clear();
      this.collection.graph.release(this.top);
      this.top = null;
      if (!metadataOnly) this.world.motionLibrary.managerDestroyed();
    }
    this.targets.clear();
    for (const id of this.ownedTaskIDs)
      if (this.world.objects.objects.get(id)?.parent === this.instance.runtimeID)
        await this.world.objects.release(id);
    this.ownedTaskIDs.clear();
  }
}

export function installFESCoordinator(world) {
  installJSControlTasks(world);
  installNativeAreaEffects(world);
  installNativeScreenEffects(world);
  const cacheFor = (instance) => {
      const cache = world.objects.objects.get(instance.runtimeID)?.implementation?.imageCacheModel;
      if (!cache) throw new Error('FES resource requires its owning task encoded image cache');
      return cache;
    },
    lookup = (instance, ref) => instance.collection.lookup(ref.nameBytes, ref.index);
  world.imagesFES = new FESPanelImages(world, {
    cacheFor,
    lookup,
    snapshotMotion: (instance, object) => instance.runtime.motions.prepare(object),
  });
  world.planesFES = new FESPlaneDriver(world, { cacheFor });
  world.effekseerFES = new FESEffekseerDriver(world, {
    metadata: (...args) => world.planesFES.metadata(...args),
  });
  world.controlsFES = new FESControlDriver(world, { cacheFor, lookup });
  world.particlesFES = new FESParticleDriver(world);
  world.text.fes = new FESStringDriver(world, {
    cacheFor,
    lookup,
    imageDataFor: (instance, object) => world.imagesFES.dataFor(instance, object),
  });
  world.text.log = new FESLogDriver(world, {
    strings: world.text.fes,
    createChild: async (instance, spec) => {
      const child = instance.collection.create(spec.nativeType, spec.name, 1)[0];
      child.nativeControlledByLog = spec.logObjectHandle;
      return child;
    },
    resolveChild: (instance, handle) => instance.collection.graph.get(handle),
    findChild: (instance, name, index) => instance.collection.lookup(name, index),
    writeString: (instance, index, bytes) => instance.runtime.writeString(index, bytes),
  });
  world.dataFES = new NativeFESData(world);
}
