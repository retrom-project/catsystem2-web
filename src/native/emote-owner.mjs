// SPDX-License-Identifier: MPL-2.0
import { EmoteProfiles, sections } from '../emote/profiles.mjs';
import { EmoteDocument } from '../emote/document.mjs';
import { diagnoseMountedEmoteDriver } from '../emote/driver-identity.mjs';
import { M2Model } from '../emote/m2-model.mjs';
import { NativeM2Configuration } from './fes-config.mjs';
import { parseNativeXML } from './xml.mjs';
import { parseNativeInteger } from './standard.mjs';
import { decodeText } from '../binary.mjs';
import { nativeABI } from './abi/index.mjs';
import { encodeCP932 } from '../kcs/strings.mjs';
import { compareNativeBytes } from './dictionary.mjs';
import { M2ScenePreparation } from './emote-scene-preparation.mjs';
import { nativeFormatFloat, floatBits } from '../kcs.mjs';
import { writeNativeClipboard } from './unicode-output.mjs';
import { encodeNativeCP932, decodeNativeCP932 } from './cp932.mjs';

const settingsFields = {
  motion: ['motion'],
  eff_dif: ['eff', 'dif'],
  eff_iner: ['eff', 'inertia'],
  eff_blink: ['eff', 'blink'],
  eff_lip: ['eff', 'lip'],
  fade: ['eff_to_fade'],
  level: ['inertia', 'lv'],
};
const escape = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const MAX_CACHED_EMOTE_DOCUMENTS = 3;
const MAX_CACHED_EMOTE_BYTES = 192 * 1024 * 1024;

function documentTextureBytes(document) {
  let total = 0;
  for (const texture of document.textures.values()) total += texture.rgba?.byteLength ?? 0;
  return total;
}

export class M2Owner {
  #documentCache = new Map();
  #documentCacheBytes = 0;

  constructor(world) {
    this.world = world;
    this.tasks = new Map();
    this.documents = new Map();
    this.scenePreparation = new M2ScenePreparation(this);
    this.hits = [];
    this.configuration = new NativeM2Configuration({
      changed: () => {
        for (const task of this.tasks.values()) task.configure();
        return true;
      },
    });
    world.fesConfiguration.m2 = this.configuration;
  }
  documentCacheStats() {
    return { count: this.#documentCache.size, bytes: this.#documentCacheBytes };
  }
  async initialize() {
    if (this.initialized) return;
    if (nativeABI(this.world.profile).plugins.emoteDriver === 'placeholder') {
      this.initialized = true;
      return;
    }
    const diagnosis = await (this.driverDiagnosis ??= diagnoseMountedEmoteDriver(this.world.game));
    this.psbKey = diagnosis?.psbKey ?? null;
    const game = this.world.game,
      bytes = game.readCategory
        ? await game.readCategory('m2view.cnf', 'm2config')
        : await game.read('m2view.cnf');
    this.initialized = true;
    if (!bytes) return;
    this.profiles = await EmoteProfiles.load(game, {
      programHeaderTokens: nativeABI(this.world.profile).plugins.emoteProgramHeaderTokens ?? 2,
    });
    const config = sections(decodeText(bytes));
    this.definition = config;
    this.configuration.models = new NativeM2Configuration({
      models: (config.chheader ?? []).map(([name]) => name),
    }).models;
    this.configuration.levels = new Map(
      (config.inertia_lv_label ?? []).map(([name]) => [name, 100]),
    );
    this.configuration.enabled = new Map(
      (config.inertia_enable_label ?? []).map(([name]) => [name, 1]),
    );
    await this.loadSettings();
  }
  modelConfiguration(program) {
    const name = program.split(',')[0].toLowerCase(),
      key = [...this.configuration.models.keys()]
        .filter((key) => name.startsWith(key.toLowerCase()))
        .sort((a, b) => b.length - a.length)[0];
    return this.configuration.models.get(key) ?? null;
  }
  #sourceTag(model) {
    const { game } = this.world;
    if (typeof game.resolveCategory !== 'function' || typeof game.nativeCandidates !== 'function')
      return null;
    const path = game.resolveCategory(model, 'm2psb');
    if (path === null) return null;
    const hit = game.nativeCandidates(path, 3).find((entry) => entry.hit)?.hit;
    return hit ? { file: hit.file, offset: hit.offset, size: hit.size } : null;
  }
  #clearDocumentCache() {
    this.#documentCache.clear();
    this.#documentCacheBytes = 0;
  }
  async document(model) {
    if (!this.documents.has(model)) {
      const cached = this.#documentCache.get(model);
      if (cached) {
        this.#documentCache.delete(model);
        this.#documentCacheBytes -= cached.bytes;
        const tag = this.#sourceTag(model);
        if (
          tag &&
          tag.file === cached.tag.file &&
          tag.offset === cached.tag.offset &&
          tag.size === cached.tag.size
        ) {
          const record = { document: cached.document, promise: Promise.resolve(cached.document) };
          this.documents.set(model, record);
          return cached.document;
        }
      }
      const record = { document: null };
      record.promise = (async () => {
        const prepared = this.scenePreparation.take(model);
        if (prepared) {
          const preparedAtlas = prepared.atlases ?? prepared.atlas;
          const document = await EmoteDocument.open(prepared.packed, {
            name: model,
            expandedPSB: prepared.expanded,
            preparedAtlas,
            psbKey: this.psbKey ?? null,
          });
          if (preparedAtlas) this.scenePreparation.keepAtlas(document, prepared.scene);
          return (record.document = document);
        }
        const game = this.world.game,
          bytes = game.requireCategory
            ? await game.requireCategory(model, 'm2psb')
            : await game.require(model);
        return (record.document = await EmoteDocument.open(bytes, {
          name: model,
          psbKey: this.psbKey ?? null,
        }));
      })();
      this.documents.set(model, record);
    }
    const record = this.documents.get(model);
    try {
      return await record.promise;
    } catch (error) {
      if (this.documents.get(model) === record) this.documents.delete(model);
      throw error;
    }
  }
  async model(program) {
    await this.initialize();
    if (!this.profiles) throw new Error('M2 requires m2view.cnf and its model profiles');
    const pose = this.profiles.pose(program);
    return new M2Model(await this.document(pose.model), {
      profiles: this.profiles,
      program,
      randomInteger: () => this.world.random.rand(),
    });
  }
  release(model) {
    if (
      !model ||
      [...this.tasks.values()].some(
        (task) =>
          task.model?.document === model.document || task.oldModel?.document === model.document,
      )
    )
      return;
    const modelName = model.pose?.model;
    if (this.documents.get(modelName)?.document === model.document)
      this.documents.delete(modelName);
    this.scenePreparation.releaseAtlas(model.document);
    // Always release GPU texture handles immediately on unload; keep a bounded
    // CPU LRU of the parsed document & decoded textures for rapid reload reuse.
    for (const texture of model.document.textures.values())
      this.world.stageRenderer.gpu?.releaseTextureFrame(texture);
    if (modelName && !this.world.closed && !this.world.disposalRequested) {
      const tag = this.#sourceTag(modelName),
        bytes = documentTextureBytes(model.document);
      if (tag && bytes <= MAX_CACHED_EMOTE_BYTES) {
        const existing = this.#documentCache.get(modelName);
        if (existing) {
          this.#documentCache.delete(modelName);
          this.#documentCacheBytes -= existing.bytes;
        }
        this.#documentCache.set(modelName, { document: model.document, bytes, tag });
        this.#documentCacheBytes += bytes;
        while (
          this.#documentCache.size > MAX_CACHED_EMOTE_DOCUMENTS ||
          this.#documentCacheBytes > MAX_CACHED_EMOTE_BYTES
        ) {
          const [oldestKey, oldest] = this.#documentCache.entries().next().value;
          this.#documentCache.delete(oldestKey);
          this.#documentCacheBytes -= oldest.bytes;
        }
      }
    }
  }
  async loadSettings() {
    const bytes = await this.world.storage.read('m2setting.xml');
    if (!bytes) return false;
    let root;
    try {
      root = parseNativeXML(bytes, 'utf-8');
    } catch (error) {
      this.world.host.nativeDiagnostic?.({ type: 'm2-settings', message: error.message });
      return false;
    }
    const value = (fallback, ...path) => {
      const text = root.node(...path)?.text;
      return text === undefined ? fallback : parseNativeInteger(text) >>> 0;
    };
    this.configuration.interleave = value(1, 'interleaving');
    for (const [name, model] of this.configuration.models)
      for (const [field, path] of Object.entries(settingsFields))
        model[field] = value(field === 'fade' ? 0 : field === 'level' ? 100 : 1, name, ...path);
    for (const [name, level] of this.configuration.levels)
      this.configuration.levels.set(name, value(level, 'inertia', name, 'lv'));
    for (const [name, enabled] of this.configuration.enabled)
      this.configuration.enabled.set(name, value(enabled, 'inertia', name, 'enable'));
    return true;
  }
  async saveSettings() {
    if (!this.definition) return;
    // XML's insertion vector is reversed in the original serializer.
    const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<document>'];
    for (const [name, model] of [...this.configuration.models].sort(([a], [b]) =>
      compareNativeBytes(encodeCP932(b), encodeCP932(a)),
    )) {
      lines.push(
        `  <${escape(name)}>`,
        `    <eff_to_fade>${model.fade | 0}</eff_to_fade>`,
        '    <eff>',
      );
      for (const [key, field] of [
        ['lip', 'eff_lip'],
        ['blink', 'eff_blink'],
        ['inertia', 'eff_iner'],
        ['dif', 'eff_dif'],
      ])
        lines.push(`      <${key}>${model[field] | 0}</${key}>`);
      lines.push('    </eff>', `    <motion>${model.motion | 0}</motion>`, `  </${escape(name)}>`);
    }
    if (this.configuration.levels.size || this.configuration.enabled.size) {
      lines.push('  <inertia>');
      const names = new Set([
        ...this.configuration.levels.keys(),
        ...this.configuration.enabled.keys(),
      ]);
      for (const name of [...names].sort((a, b) =>
        compareNativeBytes(encodeCP932(b), encodeCP932(a)),
      )) {
        lines.push(`    <${escape(name)}>`);
        if (this.configuration.enabled.has(name))
          lines.push(`      <enable>${this.configuration.enabled.get(name) | 0}</enable>`);
        if (this.configuration.levels.has(name))
          lines.push(`      <lv>${this.configuration.levels.get(name) | 0}</lv>`);
        lines.push(`    </${escape(name)}>`);
      }
      lines.push('  </inertia>');
    }
    lines.push(
      `  <interleaving>${this.configuration.interleave | 0}</interleaving>`,
      '</document>',
      '',
    );
    await this.world.storage.write('m2setting.xml', new TextEncoder().encode(lines.join('\r\n')));
  }
  report() {
    const utf8 = new TextEncoder(),
      narrow = (text) =>
        utf8.encode(text).length > 4000 ? '' : decodeNativeCP932(encodeNativeCP932(text)),
      entries = [...this.tasks.entries()].sort(
        ([a], [b]) => (this.world.nativeTaskID(a) | 0) - (this.world.nativeTaskID(b) | 0),
      );
    let text = '';
    for (const [id, task] of entries) {
      const model = task.model,
        pose = model?.pose;
      if (!pose?.model || !pose.character || !pose.motion) continue;
      text +=
        `[BANK ID : ${this.world.nativeTaskID(id) | 0}]\r\n` +
        `ファイル,${pose.model}\r\nキャラクタ,${narrow(pose.character)}\r\nモーション,${narrow(pose.motion)}\r\n`;
      for (const name of model.animation
        .variables()
        .sort((a, b) => compareNativeBytes(utf8.encode(a), utf8.encode(b)))) {
        const word = floatBits(model.animation.variable(name));
        text += `${narrow(name)},${word >>> 31 ? '-' : ''}${nativeFormatFloat(word, 6, false)}\r\n`;
      }
      text += '\r\n';
    }
    return text;
  }
  async command(id, task = { id: this.world.root }) {
    await this.initialize();
    if (id === 922) await this.loadSettings();
    else if (id === 923) await this.saveSettings();
    else if (id === 932)
      for (const task of this.tasks.values()) task.configure({ resetBlink: true, resetLip: true });
    else if (id === 933) {
      const text = this.report(),
        services = this.world.runtime.services;
      if (
        !text ||
        !['open', 'empty', 'write', 'close'].every(
          (method) => typeof services.nativeClipboard?.[method] === 'function',
        )
      )
        return;
      await writeNativeClipboard(services, task, () => text);
    }
  }
  snapshot() {
    return {
      initialized: this.initialized ?? false,
      configuration: this.configuration.snapshot(),
      hits: structuredClone(this.hits),
    };
  }
  async restore(state) {
    this.#clearDocumentCache();
    if (state.initialized) await this.initialize();
    this.configuration.restore(state.configuration);
    this.hits = structuredClone(state.hits);
  }
  resetView() {
    for (const task of this.tasks.values()) task.configure();
  }
  async close({ flushFiles = true } = {}) {
    this.scenePreparation.discard();
    this.#clearDocumentCache();
    if (flushFiles && this.initialized) await this.saveSettings();
    this.documents.clear();
    this.tasks.clear();
  }
}
