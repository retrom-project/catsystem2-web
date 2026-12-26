// SPDX-License-Identifier: MPL-2.0
// Typed FES text orchestration. D5 owns writers, parsing, glyphs and rendering.
import { nativeABI } from './abi/index.mjs';
import { fesSourceBytes, fesNarrowText } from '../fes/tokens.mjs';
import {
  NativeFESTextLayout,
  fesConfigurationFontBytes,
  fesNativeFontFace,
} from './fes-text-layout.mjs';
import { nvTextConfig, packTextConfiguration, textConfig } from './text-config.mjs';
import { initializeFESPlane } from './fes-object-factory.mjs';
import { markFESObjectDirty } from './fes-common-model.mjs';
import { fesDefinitionResourceReference } from './fes-definitions.mjs';
import { fesPlaneRenderingState } from './fes-plane-driver.mjs';
import { nativeImageMetadata } from './image-buffer-info.mjs';
import { NativeGraphicsPacket } from './graphics-task.mjs';
import { floatBits } from '../kcs.mjs';
import { truncateFloat32 } from '../ppi/numeric.mjs';
import { copyDisplayTextSpans, sliceDisplayTextSpans } from './data-text.mjs';
import {
  copyTextSourceSpans,
  restoreTextSourceSpans,
  singleSpanTextSource,
  sliceTextSourceSpans,
  snapshotTextSourceSpans,
} from './text-provenance.mjs';
import { decodeNativeCP932 } from './cp932.mjs';
const f = Math.fround;
export const FES_TEXT_VERBS = new Set(
  'str strsj apend apendmark clear draw isdraw isdrawmark skip reset layout linecnt endpos drawarea userfontobj userfont insert getdiv name'.split(
    ' ',
  ),
);
const join = (a, b) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};
const payload = (bytes) => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    load: (at) => v.getUint32(at, true),
    store: (at, n) => v.setUint32(at, n >>> 0, true),
    bytes: (at, n) => bytes.subarray(at, at + n),
    write: (at, b) => bytes.set(b, at),
  };
};
const isNVType = (type) => type === 29 || type === 39;
const nvCoreSize = (profile, type) =>
  nativeABI(profile).layouts.textCores[type === 39 ? 'utf8' : 'cp932'].configSize;
const nvCoreTail = (profile, type) =>
  128 + (type === 39 ? 128 : nativeABI(profile).text.settingsCharacterBytes === 2 ? 64 : 32);
export function initializeFESString(object, { profile, configuration }) {
  if (![21, 29, 37, 39].includes(object.nativeType))
    throw new TypeError('Expected STRING, NVSTRING, STRING8 or NVSTRING8');
  if (
    (object.nativeType === 37 || object.nativeType === 39) &&
    !nativeABI(profile).capabilities.utf8Text
  )
    throw new Error(
      `The registered ABI has no ${object.nativeType === 39 ? 'NVSTRING8' : 'STRING8'} task implementation`,
    );
  initializeFESPlane(object);
  Object.assign(object, { vramX: 0, vramY: 0, vramZ: 0, vramW: 1 });
  object.nativeTextState = createTextState(object, profile, configuration);
  object.sizeDirty = true;
  object.dirty = true;
  return object;
}
function nvConfiguration(profile, configuration, current = null, { utf8 = false } = {}) {
  const abi = nativeABI(profile),
    size = abi.layouts.textCores[utf8 ? 'utf8' : 'cp932'].configSize,
    bytes = nvTextConfig(profile, configuration, { fes: true, utf8 });
  if (current && abi.text.nvResetKeepsView) {
    const subView = 24 + size;
    if (abi.text.nvResetKeepsView === 'rects') {
      bytes.set(current.subarray(0, 24), 0);
      bytes.set(current.subarray(28, 36), 28);
      bytes.set(current.subarray(subView, subView + 16), subView);
      bytes.set(current.subarray(subView + 20, subView + 28), subView + 20);
    } else {
      bytes.set(current.subarray(0, 36));
      bytes.set(current.subarray(subView, subView + 28), subView);
    }
  }
  if (current && abi.text.nvResetKeepsColors) {
    const colors = current.subarray(36, 48);
    bytes.set(colors, 36);
    bytes.set(colors, 52 + size);
  }
  return bytes;
}
function createTextState(object, profile, configuration) {
  const nv = isNVType(object.nativeType),
    utf8 = object.nativeType === 37 || object.nativeType === 39,
    mode = utf8 ? 'utf8' : 'cp932',
    layout = nv ? null : new NativeFESTextLayout({ profile: profile, type: object.nativeType });
  if (layout) {
    layout.bytes.set(textConfig(profile, mode, configuration, { fes: true }), 764);
    layout.word(layout.abi.colors, -1);
    layout.word(layout.abi.colors + 1, 0xff000000);
    layout.word(layout.abi.colors + 2, -1);
    layout.word(layout.abi.flags - 1, 1);
    layout.word(layout.abi.flags, 1);
    layout.word(layout.abi.flags + 1, 1);
    layout.word(layout.abi.flags + 2, 1);
  }
  return {
    layout: layout?.snapshot(),
    nv: nv ? nvConfiguration(profile, configuration, null, { utf8 }) : null,
    source: new Uint8Array(),
    sourceDisplaySpans: [],
    secondary: new Uint8Array(),
    secondaryDisplaySpans: [],
    secondaryPending: false,
    oldLength: 0,
    oldSecondaryLength: 0,
    first: true,
    dirty: true,
    pendingClear: false,
    fullSource: false,
    pagePending: false,
    page: -1,
    finish: false,
    remaining: 0,
    remainingPage: 0,
    line: 0,
    end: [0, 0],
    endKnown: false,
    drawArea: [0, 0],
    fontDirty: false,
    fontSource: null,
    fontMap: [],
    ...(nv
      ? { nvFixedDefault: true, nvFontDefault: true, nvWeightDefault: true, nvShadowDefault: true }
      : {}),
    section: false,
    redraw: false,
    division: 0,
    speed: 10,
    revision: -1,
  };
}
export class FESStringDriver {
  constructor(world, { cacheFor, lookup, imageDataFor } = {}) {
    this.displayInputs = new WeakMap();
    this.textSourceInputs = new WeakMap();
    this.objectTextSources = new WeakMap();
    if (
      typeof cacheFor !== 'function' ||
      typeof lookup !== 'function' ||
      typeof imageDataFor !== 'function'
    )
      throw new TypeError('FES text requires canonical cache, lookup and held IMAGE data services');
    Object.assign(this, { world, cacheFor, lookup, imageDataFor });
    this.scratch = new WeakMap();
  }
  supports(object) {
    return [21, 29, 37, 39].includes(object.nativeType);
  }
  state(object) {
    if (!this.supports(object) || !object.nativeTextState)
      throw new Error('FES text requires its pure typed initializer');
    return object.nativeTextState;
  }
  workspace(object) {
    let s = this.scratch.get(object);
    if (!s) {
      s = {
        packet: new NativeGraphicsPacket(),
        metadata: new Uint8Array(36),
        rectangle: new Int32Array(4),
        cursor: new Int32Array(2),
        cursorWritten: 0,
        layout: null,
        layoutState: null,
      };
      s.view = new DataView(s.metadata.buffer);
      s.cursorMemory = {
        store: (address, value) => {
          if (address !== 0 && address !== 4)
            throw new RangeError('FES cursor output exceeds its two initialized words');
          const index = address / 4;
          s.cursor[index] = value | 0;
          s.cursorWritten |= 1 << index;
        },
      };
      this.scratch.set(object, s);
    }
    return s;
  }
  layout(object) {
    const state = this.state(object),
      s = this.workspace(object);
    if (!state.layout) return null;
    if (s.layoutState !== state.layout) {
      s.layout = new NativeFESTextLayout(state.layout);
      s.layoutState = state.layout;
    }
    return s.layout;
  }
  saveLayout(object, layout) {
    const state = this.state(object),
      scratch = this.workspace(object);
    state.layout = layout.snapshot();
    scratch.layout = layout;
    scratch.layoutState = state.layout;
  }
  setFont(object, value, index) {
    const state = this.state(object),
      layout = this.layout(object);
    if (layout) {
      layout.setFont(value, index);
      layout.word(layout.abi.dirty, 1);
      this.saveLayout(object, layout);
    } else {
      const abi = nativeABI(this.world.profile),
        size = nvCoreSize(this.world.profile, object.nativeType),
        tail = nvCoreTail(this.world.profile, object.nativeType),
        offsets = [24, 24 + size + 16],
        view = new DataView(state.nv.buffer);
      if (abi.text.fesNVFontWritesName) {
        const face = fesNativeFontFace(this.world.profile, value);
        const capacity = abi.text.fesLayouts[object.nativeType === 39 ? 37 : 21].fontBytes;
        if (face.length > capacity)
          throw new RangeError('FES font name exceeds the native font record');
        for (const offset of offsets) state.nv.set(face, offset + 128);
      } else if (fesSourceBytes(value).length >= 1024)
        throw new RangeError('FES font name exceeds the original temporary');
      for (const offset of offsets) view.setInt32(offset + tail + 20, index | 0, true);
      state.nvFontDefault = false;
    }
    state.dirty = true;
  }
  validate(instance, object) {
    this.state(object);
    if (
      (object.nativeType === 37 || object.nativeType === 39) &&
      !nativeABI(this.world.profile).capabilities.utf8Text
    )
      throw new Error(
        `The registered ABI has no ${object.nativeType === 39 ? 'NVSTRING8' : 'STRING8'} task implementation`,
      );
    const child = this.world.objects.objects.get(object.nativeTaskID),
      cp932Kind = nativeABI(this.world.profile).text.cp932TaskKind ?? 48,
      kind =
        object.nativeType === 29
          ? 49
          : object.nativeType === 39
            ? 64
            : object.nativeType === 37
              ? 63
              : cp932Kind;
    if (!child || child.kind !== kind || child.parent !== instance.runtimeID)
      throw new Error('FES STRING has no live owned World text task');
    return child.implementation;
  }
  async initialize(instance, object, { restoring = false } = {}) {
    if (restoring) {
      this.state(object);
      return object.nativeTaskID == null ? undefined : this.validate(instance, object);
    }
    this.state(object);
    if (object.deleted) return this.close(object);
    if (
      (object.nativeType === 37 || object.nativeType === 39) &&
      !nativeABI(this.world.profile).capabilities.utf8Text
    )
      throw new Error(
        `The registered ABI has no ${object.nativeType === 39 ? 'NVSTRING8' : 'STRING8'} task implementation`,
      );
    const cp932Kind = nativeABI(this.world.profile).text.cp932TaskKind ?? 48;
    if (object.nativeTaskID == null)
      object.nativeTaskID = await this.world.objects.create({
        kind:
          object.nativeType === 29
            ? 49
            : object.nativeType === 39
              ? 64
              : object.nativeType === 37
                ? 63
                : cp932Kind,
        parent: instance.runtimeID,
        creator: instance.runtimeID,
        name: object.nativeType === 37 ? 'FE string UTF8' : 'FE string',
      });
    return this.validate(instance, object);
  }
  async update(instance, object, options = {}) {
    if (options.restoring) {
      this.state(object);
      return object.nativeTaskID == null ? undefined : this.validate(instance, object);
    }
    if (object.deleted) return this.close(object);
    await this.initialize(instance, object);
    await this.drive(instance, object, options);
  }
  textSourceState(object) {
    let state = this.objectTextSources.get(object);
    if (!state) {
      state = { sourceSpans: [], secondarySpans: [] };
      this.objectTextSources.set(object, state);
    }
    return state;
  }
  clearTextSources(object) {
    this.objectTextSources.delete(object);
  }
  snapshotObjectTextSources(instance) {
    const entries = [];
    for (const object of instance?.objects ?? []) {
      if (!this.supports(object) || !object.nativeTextState) continue;
      const ts = this.objectTextSources.get(object);
      if (!ts) continue;
      const s = object.nativeTextState;
      const sourceSpans = snapshotTextSourceSpans(ts.sourceSpans, s.source?.length ?? 0);
      const secondarySpans = snapshotTextSourceSpans(ts.secondarySpans, s.secondary?.length ?? 0);
      if (sourceSpans.length || secondarySpans.length) {
        entries.push([
          object.handle,
          {
            ...(sourceSpans.length ? { sourceSpans } : {}),
            ...(secondarySpans.length ? { secondarySpans } : {}),
          },
        ]);
      }
    }
    return entries;
  }
  restoreObjectTextSources(instance, entries) {
    if (!instance?.collection?.graph || !Array.isArray(entries)) return;
    for (const pair of entries) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [handle, saved] = pair;
      if (!Number.isSafeInteger(handle)) continue;
      const object = instance.collection.graph.get(handle);
      if (!object || object.deleted || !this.supports(object) || !object.nativeTextState) continue;
      const s = object.nativeTextState;
      const sourceSpans = restoreTextSourceSpans(saved?.sourceSpans, s.source?.length ?? 0);
      const secondarySpans = restoreTextSourceSpans(
        saved?.secondarySpans,
        s.secondary?.length ?? 0,
      );
      if (sourceSpans.length || secondarySpans.length) {
        this.objectTextSources.set(object, { sourceSpans, secondarySpans });
      }
    }
  }
  input(instance, _object, args, context) {
    if (context.inputBytes instanceof Uint8Array) {
      const bytes = context.inputBytes.slice();
      this.displayInputs.set(
        bytes,
        copyDisplayTextSpans(this.displayInputs.get(context.inputBytes) ?? [], bytes.length),
      );
      const textSpans = this.textSourceInputs.get(context.inputBytes);
      if (textSpans?.length)
        this.textSourceInputs.set(bytes, copyTextSourceSpans(textSpans, bytes.length));
      return bytes;
    }
    const source = fesSourceBytes(context.rawTail ?? args.map(fesNarrowText).join(' '));
    if (!source.length) return new Uint8Array();
    if (typeof instance.argumentDisplayBytes === 'function') {
      const display = instance.argumentDisplayBytes(
          source,
          context.rawTailDisplaySpans ?? [],
          context.rawTailTextSourceSpans ?? [],
        ),
        bytes = display.bytes.slice();
      this.displayInputs.set(bytes, copyDisplayTextSpans(display.spans, bytes.length));
      if (display.textSourceSpans?.length)
        this.textSourceInputs.set(
          bytes,
          copyTextSourceSpans(display.textSourceSpans, bytes.length),
        );
      return bytes;
    }
    if (typeof instance.argumentBytes === 'function') return instance.argumentBytes(source).slice();
    let bytes = source.slice();
    const expand = instance.player.host?.nativeFESStringBytes;
    if (expand) bytes = expand(bytes);
    return this.world.configuration?.scriptReplacements?.apply(bytes) ?? bytes;
  }
  async stringID(instance, object, id) {
    if (object.nativeType !== 21 && object.nativeType !== 37)
      throw new TypeError('FES strid requires STRING or STRING8');
    if (object.nativeTaskID == null) return 0;
    const writer = await this.validate(instance, object).writer(),
      entry = writer?.parser.scanner?.ids.find(([key]) => (key | 0) === (id | 0));
    return entry?.[1] ?? 0;
  }
  async command(instance, object, verb, args = [], context = {}) {
    const target = object,
      evaluated = new Map();
    const value = (i, fallback = 0) => {
        if (args[i] === undefined) return fallback;
        if (!evaluated.has(i))
          evaluated.set(
            i,
            typeof args[i] === 'number'
              ? args[i]
              : context.argument
                ? context.argument(i)
                : instance.value(args[i]),
          );
        return evaluated.get(i);
      },
      evaluate = (token) =>
        typeof token === 'number'
          ? token
          : context.evaluate
            ? context.evaluate(token)
            : instance.value(token);
    const s = this.state(target),
      layout = this.layout(target);
    switch (verb) {
      case 'str':
        s.source = this.input(instance, target, args, context);
        s.sourceDisplaySpans = copyDisplayTextSpans(
          this.displayInputs.get(s.source) ?? [],
          s.source.length,
        );
        this.textSourceState(target).sourceSpans = copyTextSourceSpans(
          this.textSourceInputs.get(s.source) ?? [],
          s.source.length,
        );
        delete s.sourceUtf8;
        delete s.sourceTranslated;
        s.pendingClear = s.fullSource = true;
        s.oldLength = 0;
        s.remaining = -1;
        break;
      case 'strsj': {
        const rawInput = this.input(instance, target, args, context);
        const rawSource = singleSpanTextSource(
          this.textSourceInputs.get(rawInput) ?? [],
          rawInput.length,
        );
        s.source = new TextEncoder().encode(decodeNativeCP932(rawInput));
        s.sourceDisplaySpans = [];
        this.textSourceState(target).sourceSpans =
          rawSource && s.source.length
            ? [{ offset: 0, length: s.source.length, source: rawSource }]
            : [];
        delete s.sourceUtf8;
        delete s.sourceTranslated;
        s.pendingClear = s.fullSource = true;
        s.oldLength = 0;
        s.remaining = -1;
        break;
      }
      case 'name':
        if (isNVType(target.nativeType)) {
          s.secondary = this.input(instance, target, args, context);
          s.secondaryDisplaySpans = copyDisplayTextSpans(
            this.displayInputs.get(s.secondary) ?? [],
            s.secondary.length,
          );
          this.textSourceState(target).secondarySpans = copyTextSourceSpans(
            this.textSourceInputs.get(s.secondary) ?? [],
            s.secondary.length,
          );
          s.secondaryPending = true;
        }
        break;
      case 'apend':
        if (args.length || context.rawTail?.length) {
          const input = this.input(instance, target, args, context);
          const prevLength = s.source.length;
          const nextLength = prevLength + input.length;
          s.sourceDisplaySpans = copyDisplayTextSpans(
            [
              ...s.sourceDisplaySpans,
              ...(this.displayInputs.get(input) ?? []).map((span) => ({
                ...span,
                offset: prevLength + span.offset,
              })),
            ],
            nextLength,
          );
          const inputTextSpans = this.textSourceInputs.get(input) ?? [];
          const existingTextState = this.objectTextSources.get(target);
          if (inputTextSpans.length || existingTextState?.sourceSpans.length) {
            const ts = this.textSourceState(target);
            ts.sourceSpans = copyTextSourceSpans(
              [
                ...ts.sourceSpans,
                ...inputTextSpans.map((span) => ({
                  ...span,
                  offset: prevLength + span.offset,
                })),
              ],
              nextLength,
            );
          }
          s.source = join(s.source, input);
          s.remaining = -1;
        }
        break;
      case 'clear':
        s.source = new Uint8Array();
        s.sourceDisplaySpans = [];
        if (this.objectTextSources.has(target)) this.objectTextSources.get(target).sourceSpans = [];
        delete s.sourceUtf8;
        delete s.sourceTranslated;
        s.pendingClear = s.fullSource = true;
        s.oldLength = 0;
        s.remaining = -1;
        break;
      case 'apendmark':
        s.source = join(
          s.source,
          target.nativeType === 37 || target.nativeType === 39
            ? new TextEncoder().encode('\uffff')
            : Uint8Array.of(255),
        );
        if (target.nativeType === 37 || target.nativeType === 39) s.remaining = -1;
        break;
      case 'draw':
        s.page = value(0, -1) | 0;
        s.pagePending = true;
        s.remaining = 1;
        break;
      case 'skip':
        s.finish = true;
        break;
      case 'isdraw':
        instance.setLocal(0, s.remaining);
        break;
      case 'isdrawmark':
        instance.setLocal(0, s.remainingPage);
        break;
      case 'linecnt':
        if (args.length && !isNVType(target.nativeType)) instance.setGlobal(value(0), s.line);
        break;
      case 'endpos':
        for (let i = 0; i < 2; i++)
          if (args[i] !== undefined && value(i) !== -1) instance.setGlobal(value(i), s.end[i]);
        break;
      case 'drawarea':
        if (!isNVType(target.nativeType))
          for (let i = 0; i < 2; i++)
            if (args[i] !== undefined && value(i) !== -1)
              instance.setGlobal(value(i), s.drawArea[i]);
        break;
      case 'getdiv':
        instance.setLocal(0, isNVType(target.nativeType) ? s.division : 0);
        break;
      case 'insert':
        if (isNVType(target.nativeType)) s.section = true;
        break;
      case 'userfont':
        if (args.length >= 2) this.setFontMapping(target, value(0), value(1));
        break;
      case 'userfontobj':
        if (args.length) {
          const ref = context.reference;
          if (!ref || typeof ref !== 'object')
            throw new Error('FES userfontobj requires its once-parsed canonical reference');
          this.setFontSource(target, this.lookup(instance, ref));
        }
        break;
      case 'reset':
        if (layout) {
          layout.reset(this.world.configuration);
          this.saveLayout(target, layout);
        } else {
          s.nv = nvConfiguration(this.world.profile, this.world.configuration, s.nv, {
            utf8: target.nativeType === 39,
          });
          s.nvFontDefault = true;
          s.nvFixedDefault = s.nvWeightDefault = s.nvShadowDefault = true;
        }
        s.dirty = true;
        break;
      case 'layout':
        if (!args.length) break;
        args = [
          context.layoutMode ?? (context.text ? context.text(0) : fesNarrowText(args[0])),
          ...args.slice(1),
        ];
        if (layout) {
          const out = layout.apply(args[0], args.slice(1), evaluate, {
            fontBytes: () =>
              fesConfigurationFontBytes(this.world.profile, this.world.configuration),
            weight: this.world.configuration?.fields?.font?.weight ? 700 : 400,
            frame: this.world.configuration?.blocks?.[1]
              ? new DataView(this.world.configuration.blocks[1].buffer).getUint32(0, true)
              : 0,
          });
          if (out.applied && args[0] === 'view') {
            target.width = layout.word(44) | 0;
            target.height = layout.word(45) | 0;
          }
          this.saveLayout(target, layout);
        } else this.nvLayout(instance, target, args, context);
        break;
      default:
        throw new Error(`Unknown text command ${verb}`);
    }
    return 0;
  }
  nvLayout(instance, object, args, context = {}) {
    const s = this.state(object),
      abi = nativeABI(this.world.profile),
      v = new DataView(s.nv.buffer),
      size = nvCoreSize(this.world.profile, object.nativeType),
      tail = nvCoreTail(this.world.profile, object.nativeType),
      sub = 24 + size + 16,
      evaluated = new Map(),
      p = (i, f = 0) => {
        if (args[i] === undefined) return f;
        if (!evaluated.has(i))
          evaluated.set(
            i,
            typeof args[i] === 'number'
              ? args[i]
              : context.argument
                ? context.argument(i)
                : instance.value(args[i]),
          );
        return evaluated.get(i);
      },
      set = (at, n) => v.setInt32(at, n | 0, true),
      both = (at, n) => {
        set(24 + at, n);
        set(sub + at, n);
      };
    switch (args[0]) {
      case 'view': {
        const w = p(1, 800),
          h = p(2, 600);
        object.width = w;
        object.height = h;
        set(0, w);
        set(4, h);
        for (const [at, x, width] of [
          [8, s.division, w - s.division],
          [24 + size, 0, s.division],
        ]) {
          set(at, x);
          set(at + 4, 0);
          set(at + 8, width);
          set(at + 12, h);
        }
        set(28, w - s.division);
        set(32, h);
        set(sub + 4, s.division);
        set(sub + 8, h);
        break;
      }
      case 'size':
      case 'rsize':
        for (let i = 0; i < 5; i++)
          both(
            (args[0] === 'size' ? 24 : 44) + i * 4,
            p(i + 1, p(1, args[0] === 'size' ? 20 : 10)),
          );
        break;
      case 'margin':
        for (let i = 0; i < 4; i++) both(64 + i * 4, p(i + 1));
        break;
      case 'move':
        both(80, p(1));
        both(84, p(2));
        break;
      case 'ruby':
        both(88, p(1));
        break;
      case 'frame':
        set(24 + 112, p(1, 0));
        set(24 + 116, p(1, 0));
        set(sub + 112, 0);
        set(sub + 116, 0);
        break;
      case 'indent':
        both(108, p(1));
        break;
      case 'color':
        for (let i = 0; i < 3; i++)
          both(
            12 + i * 4,
            0xff000000 |
              ((p(i * 3 + 3) & 255) << 16) |
              ((p(i * 3 + 2) & 255) << 8) |
              (p(i * 3 + 1) & 255),
          );
        break;
      case 'shadow':
        both(tail + 4, p(1));
        both(tail + 8, p(2));
        s.nvShadowDefault = false;
        break;
      case 'weight': {
        const value = p(1, -1);
        both(
          tail,
          value === -1 ? (this.world.configuration.fields.font.weight ? 700 : 400) : value,
        );
        s.nvWeightDefault = value === -1;
        return;
      }
      case 'scrolltype':
        if (!abi.text.layoutModes.includes('scrolltype'))
          return { recognized: false, applied: false };
        both(0, p(1) ? 1 : 0);
        break;
      case 'wipewidth':
        if (!abi.text.layoutModes.includes('wipewidth'))
          return { recognized: false, applied: false };
        both(tail + 16, p(1, 100));
        break;
      case 'fontfix':
        if (!abi.text.layoutModes.includes('fontfix')) return { recognized: false, applied: false };
        both(tail + 12, p(1));
        break;
      case 'profmode':
        if (!abi.text.layoutModes.includes('profmode'))
          return { recognized: false, applied: false };
        if (object.nativeType !== 39) return { recognized: true, applied: false };
        both(tail + 24, p(1));
        break;
      case 'prof_enable':
        if (!abi.text.layoutModes.includes('prof_enable'))
          return { recognized: false, applied: false };
        both(104, p(1));
        break;
      case 'font':
      case 'fontind': {
        const index = args[0] === 'fontind' ? p(1) : 0;
        let face = args[args[0] === 'fontind' ? 2 : 1];
        if (face === undefined)
          face = fesConfigurationFontBytes(this.world.profile, this.world.configuration);
        this.setFont(object, face, index);
        break;
      }
      default:
        return { recognized: false, applied: false };
    }
    s.dirty = true;
    return { recognized: true, applied: true };
  }
  setFontMapping(object, char, selector) {
    const s = this.state(object);
    char &= 65535;
    selector &= 65535;
    const previous = s.fontMap.find((entry) => entry[0] === char);
    if (previous) previous[1] = selector;
    else s.fontMap.push([char, selector]);
    s.fontDirty = true;
  }
  setProfile(object, mode, index, bytes) {
    const layout = this.layout(object);
    if (!layout) return { recognized: true, applied: false };
    const result = layout.apply(mode, bytes === undefined ? [index] : [index, bytes], Number);
    this.saveLayout(object, layout);
    return result;
  }
  setFontSource(object, source) {
    if (source && source.nativeType !== 2)
      throw new Error('FES userfontobj requires an IMAGE source');
    const s = this.state(object);
    s.fontSource = source?.handle ?? null;
    s.fontDirty = true;
  }
  async reference(instance, reference, owner = reference) {
    const cache = this.cacheFor(instance);
    if (!cache?.data) throw new Error('FES text requires its owning encoded-byte cache');
    const scratch = this.workspace(owner),
      name = instance.player.expand ? instance.player.expand(reference.name) : reference.name,
      pointer = await cache.data(name);
    if (!pointer) return null;
    try {
      scratch.metadata.fill(0);
      if (
        !nativeImageMetadata(
          this.world.runtime.imageDataBuffers.data(pointer),
          reference.index,
          false,
          scratch.metadata,
        ).success
      )
        return null;
      for (let index = 0; index < 4; index++)
        scratch.rectangle[index] = scratch.view.getInt32(index * 4, true);
      return scratch.rectangle;
    } finally {
      this.world.runtime.imageDataBuffers.releasePointer(pointer);
    }
  }
  setView(object, width, height) {
    object.width = width | 0;
    object.height = height | 0;
    const s = this.state(object),
      layout = this.layout(object);
    if (layout) {
      layout.word(44, width);
      layout.word(45, height);
      layout.word(192, width);
      layout.word(193, height);
      this.saveLayout(object, layout);
    } else this.nvLayout({ value: Number }, object, ['view', width, height]);
    s.dirty = true;
  }
  setDivision(object, division) {
    const s = this.state(object),
      v = new DataView(s.nv.buffer, s.nv.byteOffset, s.nv.byteLength),
      size = nvCoreSize(this.world.profile, object.nativeType),
      sub = 24 + size;
    s.division = division | 0;
    [division, 0, (v.getInt32(0, true) - division) | 0, v.getInt32(4, true)].forEach((value, i) =>
      v.setInt32(8 + i * 4, value, true),
    );
    [0, 0, division, v.getInt32(4, true)].forEach((value, i) =>
      v.setInt32(sub + i * 4, value, true),
    );
    s.dirty = true;
  }
  applyDefinition(instance, object, record) {
    if (!this.supports(object)) return false;
    this.state(object);
    const fields = record.fields,
      has = (name) => fields.has(name),
      get = (name) => fields.get(name);
    if (has('VRAM')) {
      const value = get('VRAM');
      object.vramX = f(value[0] ?? 0);
      object.vramY = f(value[1] ?? 0);
      object.vramZ = 0;
      markFESObjectDirty(instance, object);
    }
    if (has('POS') && get('POS').some((value) => value !== undefined)) {
      const value = get('POS');
      object.x = f(value[0] ?? 0);
      object.y = f(value[1] ?? 0);
      object.z = f(value[2] ?? 0);
      markFESObjectDirty(instance, object);
    }
    if (has('SIZE')) {
      const value = get('SIZE');
      this.setView(object, value[0], value[1] ?? 0);
    }
    if (has('POS2')) {
      object.positionReference = fesDefinitionResourceReference(get('POS2'));
      object.positionPending = true;
    }
    if (has('SIZE2')) {
      object.sizeReference = fesDefinitionResourceReference(get('SIZE2'));
      object.sizePending = true;
    }
    if (has('PRI')) {
      object.pri = get('PRI') | 0;
      markFESObjectDirty(instance, object);
    }
    if (has('BASE')) {
      const value = get('BASE');
      object.baseX = f(value[0] ?? 0);
      object.baseY = f(value[1] ?? 0);
      object.baseZ = f(value[2] ?? 0);
      object.baseW = 0;
      markFESObjectDirty(instance, object);
    }
    if (has('DISP')) {
      object.displayValue = get('DISP') | 0;
      object.disp = object.displayValue !== 0;
      markFESObjectDirty(instance, object);
    }
    if (has('COLOR')) {
      object.color = get('COLOR') >>> 0;
      object.alpha = object.color >>> 24;
      markFESObjectDirty(instance, object);
    }
    if (has('BLEND')) {
      object.color = ((object.color & 0xffffff) | (get('BLEND') << 24)) >>> 0;
      object.alpha = object.color >>> 24;
      markFESObjectDirty(instance, object);
    }
    if (isNVType(object.nativeType) && has('DIV')) this.setDivision(object, get('DIV'));
    if (has('VIEWPORT')) {
      object.viewportReference = structuredClone(get('VIEWPORT'));
      markFESObjectDirty(instance, object);
    }
    return true;
  }
  configurationChanged(object) {
    const state = this.state(object),
      layout = this.layout(object),
      abi = nativeABI(this.world.profile),
      font = this.world.configuration.fields.font,
      face = () => {
        const width = abi.text.settingsCharacterBytes,
          bytes = this.world.configuration.fields.data.subarray(
            0,
            abi.text.configurationLayout.fontBytes,
          ),
          view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        for (let end = 0; end < bytes.length; end += width) {
          if ((width === 1 ? bytes[end] : view.getUint16(end, true)) !== 0) continue;
          const count = end + width,
            capacity = (layout?.abi ?? abi.text.fesLayouts[object.nativeType === 39 ? 37 : 21])
              .fontBytes;
          if (count > capacity)
            throw new RangeError('FES current font exceeds the configuration callback face record');
          return new Uint8Array(bytes.subarray(0, count));
        }
        throw new RangeError('FES current font has no bounded terminator');
      },
      fixed = font.prop ? font.fix : 1,
      weight = font.weight ? 700 : 400;
    if (layout) {
      layout.word(layout.abi.dirty, 1);
      if (layout.word(layout.abi.flags - 1)) layout.word(layout.abi.fix, fixed);
      if (layout.word(layout.abi.flags)) layout.bytes.set(face(), 892);
      if (layout.word(layout.abi.flags + 1)) layout.word(layout.abi.weight, weight);
      if (layout.word(layout.abi.flags + 2)) {
        layout.word(layout.abi.shadow, font.rightdown);
        layout.word(layout.abi.shadow + 1, font.around);
      }
      this.saveLayout(object, layout);
    } else {
      const size = nvCoreSize(this.world.profile, object.nativeType),
        tail = nvCoreTail(this.world.profile, object.nativeType),
        view = new DataView(state.nv.buffer, state.nv.byteOffset, state.nv.byteLength),
        value = state.nvFontDefault ? face() : null;
      for (const offset of [24, 24 + size + 16]) {
        if (state.nvFixedDefault) view.setUint32(offset + tail + 12, fixed, true);
        if (value) state.nv.set(value, offset + 128);
        if (state.nvWeightDefault) view.setUint32(offset + tail, weight, true);
        if (state.nvShadowDefault) {
          view.setUint32(offset + tail + 4, font.rightdown, true);
          view.setUint32(offset + tail + 8, font.around, true);
        }
      }
    }
    state.dirty = true;
  }
  async drive(instance, object) {
    const s = this.state(object),
      task = this.validate(instance, object);
    const runtime = await this.world.text.runtime(),
      nv = isNVType(object.nativeType),
      mode =
        object.nativeType === 29
          ? 'nv'
          : object.nativeType === 39
            ? 'nv8'
            : object.nativeType === 37
              ? 'utf8'
              : 'cp932',
      textABI = nativeABI(this.world.profile).text,
      messages = textABI.resourceMessages,
      first = nv ? 489 : task.firstMessage,
      scratch = this.workspace(object);
    let cursorMask = 0;
    if (s.first && object.sizePending) {
      const rect = await this.reference(instance, object.sizeReference, object);
      this.setView(object, rect?.[2] ?? 0, rect?.[3] ?? 0);
      scratch.cursor[0] = rect?.[nv ? 2 : 3] ?? 0;
      scratch.cursor[1] = rect?.[nv ? 3 : 2] ?? 0;
      cursorMask = 3;
    }
    const extentChanged = Boolean(object.sizeDirty);
    if (object.sizeDirty) {
      this.setView(object, object.width, object.height);
      object.sizeDirty = false;
    }
    let layout = this.layout(object);
    if (layout && layout.revision !== s.revision) {
      s.dirty = true;
      s.revision = layout.revision;
    }
    const packetOutput = s.deferVRAMOutput
      ? 0
      : layout
        ? (layout.abi.packetOutput ?? layout.word(layout.abi.flags - 1))
        : 1;
    const publication =
      !s.first &&
      !s.fontDirty &&
      !object.positionPending &&
      // SIZE2 is a retained mode; its resource read belongs to first above.
      // A newly prepared extent still keeps this drive's ordinary footprint.
      !extentChanged &&
      s.pendingClear &&
      s.fullSource &&
      s.source.length === 0 &&
      !nv &&
      packetOutput
        ? this.world.text.beginPublication(
            task,
            layout.config(),
            [Math.trunc(object.vramX), Math.trunc(object.vramY)],
            packetOutput,
          )
        : null;
    const send = async (op, w = 0, l = 0, bytes = null, context = null) => {
        if (publication) {
          const pending = publication.before();
          if (pending) await pending;
        }
        return task.message([instance.runtimeID, first + op, w, l], {
          ...context,
          ...(publication ? { textPublication: publication } : {}),
          ...(bytes ? { payload: payload(bytes), nativeSenderWorldID: instance.runtimeID } : {}),
        });
      },
      packet = () =>
        packTextConfiguration(
          runtime.bindings(mode),
          layout ? layout.config() : s.nv,
          Math.trunc(object.vramX),
          Math.trunc(object.vramY),
          packetOutput,
        );
    let failure,
      failed = false;
    try {
      if (s.first) {
        await send(1, 0, 0, packet());
        s.first = false;
        s.dirty = false;
      }
      if (s.pendingClear) {
        await send(nv ? 5 : 4);
        s.line = 0;
        s.pendingClear = false;
      }
      if (s.fontDirty) {
        if (publication) await this.world.text.flushPublications();
        let bytes = null;
        if (s.fontSource !== null) {
          const source = instance.collection.graph.get(s.fontSource);
          if (!source || source.deleted || source.nativeType !== 2)
            throw new Error('FES image-font source is no longer a live IMAGE');
          bytes = this.imageDataFor(instance, source);
          if (bytes !== null && !(bytes instanceof Uint8Array))
            throw new TypeError('FES image-font service must return held bytes or null');
        }
        await send(nv ? 10 : 9, 0, 0, null, { resourceBytes: bytes });
        for (const [char, selector] of s.fontMap) {
          if (nv) {
            scratch.cursor[0] = char;
            scratch.cursor[1] = selector;
            cursorMask = 3;
          } else {
            scratch.cursor[0] = selector;
            cursorMask |= 1;
          }
          await send(nv ? 11 : 10, char, selector);
        }
        s.fontDirty = false;
      }
      if (s.dirty) {
        await send(2, 0, 0, packet());
        s.dirty = false;
      }
      if (layout) {
        let layoutChanged = false;
        const abi = layout.abi;
        if (abi.shift !== null && layout.word(abi.shift + 1)) {
          await send(15, 0, layout.word(abi.shift));
          layout.word(abi.shift + 1, 0);
          layoutChanged = true;
        }
        if (messages.clearCategory)
          for (let i = 0; i < 4; i++)
            if (layout.word(abi.category + i)) {
              await send(19, i);
              layout.word(abi.category + i, 0);
              layoutChanged = true;
            }
        for (const kind of ['d_prof', 'prof'])
          if (layout.profiles[kind]) {
            const entry = layout.profiles[kind];
            await send(
              kind === 'prof' ? 16 : 13,
              entry.index,
              0,
              join(entry.bytes, Uint8Array.of(0)),
            );
            delete layout.profiles[kind];
            layoutChanged = true;
          }
        if (layoutChanged) this.saveLayout(object, layout);
      }
      if (nv && s.redraw) {
        await send(17);
        s.redraw = false;
      }
      if (nv && s.section) {
        await send(14);
        s.section = false;
      }
      if (object.positionPending) {
        if (publication) await this.world.text.flushPublications();
        object.positionPending = false;
        const rectangle = await this.reference(instance, object.positionReference, object);
        object.x = f(rectangle?.[0] ?? 0);
        object.y = f(rectangle?.[1] ?? 0);
        object.z = 0;
        scratch.cursor[0] = rectangle?.[1] ?? 0;
        scratch.cursor[1] = rectangle?.[0] ?? 0;
        cursorMask = 3;
        markFESObjectDirty(instance, object);
      }
      if (nv && s.secondaryPending) {
        s.secondaryPending = false;
        if (s.secondary.length) {
          const secSpans = copyTextSourceSpans(
            this.objectTextSources.get(object)?.secondarySpans ?? [],
            s.secondary.length,
          );
          const secSource = singleSpanTextSource(secSpans, s.secondary.length);
          await send(4, 0, 0, join(s.secondary, Uint8Array.of(0)), {
            displaySpans: s.secondaryDisplaySpans,
            ...(secSource
              ? { textSource: secSource }
              : secSpans.length
                ? { textSourceSpans: secSpans }
                : {}),
          });
        }
        s.oldSecondaryLength = s.secondary.length;
      }
      if (s.fullSource) {
        await send(nv ? 5 : 4);
        if (s.source.length) {
          const srcSpans = copyTextSourceSpans(
            this.objectTextSources.get(object)?.sourceSpans ?? [],
            s.source.length,
          );
          const srcSource = singleSpanTextSource(srcSpans, s.source.length);
          await send(3, 0, 0, join(s.source, Uint8Array.of(0)), {
            displaySpans: s.sourceDisplaySpans,
            ...(s.sourceUtf8 ? { utf8Bytes: true } : {}),
            ...(s.sourceTranslated ? { translated: true } : {}),
            ...(srcSource
              ? { textSource: srcSource }
              : srcSpans.length
                ? { textSourceSpans: srcSpans }
                : {}),
          });
        }
        s.oldLength = s.source.length;
        s.fullSource = false;
        if (!nv && messages.maxOperation >= 14) s.line = await send(14);
      } else if (s.oldLength !== s.source.length) {
        const chunkLength = s.source.length - s.oldLength;
        const srcSpans = sliceTextSourceSpans(
          this.objectTextSources.get(object)?.sourceSpans ?? [],
          s.oldLength,
          s.source.length,
        );
        const srcSource = singleSpanTextSource(srcSpans, chunkLength);
        await send(3, 0, 0, join(s.source.subarray(s.oldLength), Uint8Array.of(0)), {
          displaySpans: sliceDisplayTextSpans(s.sourceDisplaySpans, s.oldLength, s.source.length),
          ...(s.sourceUtf8 ? { utf8Bytes: true } : {}),
          ...(s.sourceTranslated ? { translated: true } : {}),
          ...(srcSource
            ? { textSource: srcSource }
            : srcSpans.length
              ? { textSourceSpans: srcSpans }
              : {}),
        });
        s.oldLength = s.source.length;
        if (!nv && messages.maxOperation >= 14) s.line = await send(14);
      }

      if (publication) await this.world.text.flushPublications();
      if (object.dirty) {
        await this.graphics(instance, object);
        await send(nv ? 13 : 12, 0, s.speed);
        object.dirty = false;
      } else {
        const sleeping = !!instance.player.nativeInput?.state.sleeping;
        if (object.textSleepMask !== sleeping)
          await task.message([instance.runtimeID, 47, 0, Number(object.disp && !sleeping)]);
        object.textSleepMask = sleeping;
      }
      if (s.pagePending) {
        await send(nv ? 9 : 8, 0, s.page);
        s.pagePending = false;
      }
      if (s.remaining !== 0) {
        const reply = await send(nv ? 6 : 5);
        s.remaining =
          mode === 'cp932' &&
          messages.cp932UsesNativeMessages &&
          this.world.text?.remainingIsComplete
            ? Number(!reply)
            : reply;
        if (!nv && messages.maxOperation >= 17) s.remainingPage = await send(17);
      }
      scratch.cursorWritten = 0;
      await send(nv ? 12 : 11, 0, 4, null, { payload: scratch.cursorMemory });
      if (scratch.cursorWritten === 3 || (scratch.cursorWritten === 0 && cursorMask === 3)) {
        for (let i = 0; i < 2; i++) {
          if (scratch.cursor[i] !== s.end[i]) s.endChanged = true;
          s.end[i] = scratch.cursor[i];
        }
        s.endKnown = scratch.cursorWritten === 3;
      } else if (
        scratch.cursorWritten !== 0 ||
        cursorMask !== 0 ||
        (!s.endKnown && !(nv && textABI.nvEndPositionRequiresSection))
      )
        throw new Error(
          'FES text cursor query left outputs unwritten without a complete known end',
        );
      if (!nv && messages.maxOperation >= 20) {
        scratch.cursorWritten = 0;
        await send(20, 0, 4, null, { payload: scratch.cursorMemory });
        if (scratch.cursorWritten === 3) {
          s.drawArea[0] = scratch.cursor[0];
          s.drawArea[1] = scratch.cursor[1];
        }
      }
      if (s.finish) {
        await send(nv ? 7 : 6);
        s.finish = false;
      }
    } catch (error) {
      failure = error;
      failed = true;
    }
    if (publication)
      try {
        await this.world.text.flushPublications();
      } catch (error) {
        failure = failed
          ? new AggregateError([failure, error], 'FES text execution and publication failed')
          : error;
        failed = true;
      }
    if (failed) throw failure;
  }
  async graphics(instance, object) {
    const state = fesPlaneRenderingState(instance, object),
      packet = this.workspace(object).packet,
      send = (message, values, w = 0, l = 0) => {
        if (values) {
          packet.data.fill(0);
          values.forEach((value, index) => packet.store(index * 4, value));
        }
        return this.world.graphics.send(
          object.nativeTaskID,
          instance.runtimeID,
          message,
          w,
          l,
          values ? packet : null,
          1,
        );
      };
    await send(51, [...state.position].map(floatBits));
    await send(49, [floatBits(state.base[0]), floatBits(state.base[1]), floatBits(f(object.pri))]);
    await send(
      51,
      [
        floatBits(f(truncateFloat32(object.vramX))),
        floatBits(f(truncateFloat32(object.vramY))),
        floatBits(f(object.vramZ)),
      ],
      1,
    );
    await send(66, [...state.scale].map(floatBits));
    await send(57, [...state.matrix].map(floatBits));
    await send(59, null, 1, object.color);
    const sleeping = !!instance.player.nativeInput?.state.sleeping;
    await send(47, null, 0, Number(object.disp && !sleeping));
    object.textSleepMask = sleeping;
    if (object.viewportReference && this.world.planesFES?.resolveViewportRect) {
      const viewportRect = await this.world.planesFES.resolveViewportRect(instance, object);
      this.world.graphics.setPlaneViewport?.(object.nativeTaskID, viewportRect);
    }
    if (object.resourcePending) {
      object.resourcePending = false;
      await send(86);
    }
  }
  async close(object) {
    this.objectTextSources.delete(object);
    if (object.nativeTaskID != null) {
      if (this.world.objects.objects.has(object.nativeTaskID))
        await this.world.objects.destroy(object.nativeTaskID);
      object.nativeTaskID = null;
    }
  }
}
