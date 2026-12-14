// SPDX-License-Identifier: MPL-2.0
// Adapted from CatSystemKit EmoteProfiles (OWCramer).
import { decodeText } from '../binary.mjs';
import { readM2Splines } from './m2-splines.mjs';
export function sections(text) {
  const result = {};
  let current = '';
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
  for (const line of clean
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [head, ...rest] = line.split(/\s+/);
    if (head.startsWith('#')) current = head.slice(1).toLowerCase();
    else (result[current] ||= []).push([head, rest]);
  }
  return result;
}
function parseWaitingRange(token) {
  const match = /^([+-]?\d+(?:\.\d+)?)(?:-([+-]?\d+(?:\.\d+)?))?/.exec(String(token ?? '').trim());
  if (!match) return [0, 0];
  const min = Math.fround(Number(match[1]));
  const max = match[2] !== undefined ? Math.fround(Number(match[2])) : min;
  return [min, max];
}
export function readM2Waiting(text) {
  const motions = {};
  if (!text) return motions;
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\r\n]*/g, '');
  let motion = null;
  let section = null;
  const pushSet = (tokens) => {
    if (!motion || tokens.length < 4) return;
    const startDir = tokens[4] !== undefined && (Number.parseInt(tokens[4], 10) || 0) !== 0 ? 1 : 0;
    const rawRatio = tokens[5] !== undefined ? Number.parseFloat(tokens[5]) : 50;
    motion.entries.push({
      variable: tokens[0],
      algorithm: Number.parseInt(tokens[1], 10) || 0,
      minusRange: parseWaitingRange(tokens[2]),
      plusRange: parseWaitingRange(tokens[3]),
      startDir,
      startRatio: Math.fround((Number.isFinite(rawRatio) ? rawRatio : 50) / 100),
      durationRange: tokens[6] !== undefined ? parseWaitingRange(tokens[6]) : null,
    });
  };
  for (const line of clean
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [head, ...rest] = line.split(/\s+/);
    if (head.startsWith('#')) {
      const name = head.slice(1);
      if (name) {
        motion = motions[name] = { name, time: [0, 0], entries: [] };
        section = null;
      }
    } else if (head.startsWith('%')) {
      section = head.slice(1).toLowerCase();
      if (section === 'time' && rest.length && motion) motion.time = parseWaitingRange(rest[0]);
      else if (section === 'set' && rest.length >= 4) pushSet(rest);
    } else if (section === 'time' && motion) {
      motion.time = parseWaitingRange(head);
    } else if (section === 'set' && motion) {
      pushSet([head, ...rest]);
    }
  }
  return motions;
}
function emptyExpressions() {
  return {
    scaleX: 1,
    scaleY: 1,
    positionX: 0,
    positionY: 0,
    scaleOffsetX: 0,
    scaleOffsetY: 0,
    defaults: {},
    patterns: {},
    patternShifts: {},
    blinks: [],
    lips: [],
    legacyLips: [],
    clipper: [0, 1, 0.4, 0.2, 0.8, 0.6, 0, 1],
    chains: {},
    same: {},
    start: {},
    smooth: [],
    materials: {},
    materialMin: {},
    materialMax: {},
    inertiaLevels: {},
    inertiaEnabled: {},
    inertiaLR: [],
    inertiaUD: [],
    inertiaFromChange: [],
    groups: {},
    groupInertia: [],
    waitingFiles: [],
    waitingMotions: {},
    attributes: {},
    hitVariables: [],
    touchMappings: {},
    touchTables: {},
  };
}
const loadedProfilesCache = new WeakMap();

export class EmoteProfiles {
  constructor(texts, { programHeaderTokens = 2 } = {}) {
    if (programHeaderTokens !== 2 && programHeaderTokens !== 3)
      throw new RangeError(`Invalid E-mote program header token count: ${programHeaderTokens}`);
    this.programHeaderTokens = programHeaderTokens;
    this.texts = texts;
    this.profiles = new Map();
    this.expressionsCache = new Map();
    const m2view = sections(this.text('m2view.cnf'));
    this.fadeFrames = Math.max(0, Number(m2view.fade?.[0]?.[0] ?? 20));
    const rawScreenMag = m2view.screenmag?.at(-1)?.[0];
    const parsedScreenMag = rawScreenMag !== undefined ? Math.fround(Number(rawScreenMag)) : 1;
    this.screenMag = Number.isFinite(parsedScreenMag) ? parsedScreenMag : 1;
    const rawLinkedWithWindow = m2view.linked_with_window?.at(-1)?.[0];
    this.linkedWithWindow =
      rawLinkedWithWindow !== undefined && (Number.parseInt(rawLinkedWithWindow, 10) || 0) !== 0;
    this.profileFiles = Object.fromEntries(
      (m2view.profile || []).map(([name, rest]) => [name.toLowerCase(), rest[0]]),
    );
    this.actions = {};
    this.splines = Object.assign(
      {},
      ...(m2view.spline ?? []).map(([file]) => readM2Splines(this.text(file))),
    );
    for (const [file] of m2view.action || []) {
      let action, step;
      for (const [head, rest] of sections(this.text(file)).action || []) {
        if (head.startsWith('$')) {
          action = this.actions[head.slice(1)] = [];
          step = null;
        } else if (head === 'frame' && action) {
          step = { frames: Number(rest[0]), variables: {}, easing: 0 };
          action.push(step);
        } else if (head === 'wait' && action) {
          action.push({ frames: Number(rest[0]), variables: {}, easing: 0, wait: true });
          step = null;
        } else if (step && head === 'easing') step.easing = Number(rest[0]);
        else if (step && head === 'var') step.variables[rest[0]] = Number(rest[1]);
        else if (step && head === 'restore') step.restore = true;
      }
    }
  }
  static async load(game, { programHeaderTokens = 2 } = {}) {
    if (programHeaderTokens !== 2 && programHeaderTokens !== 3)
      throw new RangeError(`Invalid E-mote program header token count: ${programHeaderTokens}`);
    const index = game?.index;
    if (index instanceof Map) {
      let byTokens = loadedProfilesCache.get(index);
      if (!byTokens) {
        byTokens = new Map();
        loadedProfilesCache.set(index, byTokens);
      }
      const cached = byTokens.get(programHeaderTokens);
      if (cached && cached.size === index.size) return cached.promise;
      const promise = EmoteProfiles.#loadFresh(game, { programHeaderTokens }).catch((error) => {
        if (byTokens.get(programHeaderTokens)?.promise === promise)
          byTokens.delete(programHeaderTokens);
        throw error;
      });
      byTokens.set(programHeaderTokens, { size: index.size, promise });
      return promise;
    }
    return EmoteProfiles.#loadFresh(game, { programHeaderTokens });
  }
  static async #loadFresh(game, { programHeaderTokens = 2 } = {}) {
    const names = [...game.index.keys()].filter((n) => /\.(cnf|pfl|dif|inc|def|inf|wt)$/i.test(n));
    if (!names.length) return new EmoteProfiles(new Map(), { programHeaderTokens });
    const texts = new Map();
    if (typeof game.readMany === 'function') {
      const chunks = await game.readMany(names);
      for (const [name, bytes] of chunks) texts.set(name, decodeText(bytes));
      return new EmoteProfiles(texts, { programHeaderTokens });
    }
    const entries = await Promise.all(
      names.map(async (n) => [n, decodeText(await game.require(n))]),
    );
    for (const [name, text] of entries) texts.set(name, text);
    return new EmoteProfiles(texts, { programHeaderTokens });
  }
  text(name = '') {
    return this.texts.get(name.toLowerCase()) || '';
  }
  profile(name) {
    name = name.toLowerCase();
    if (this.profiles.has(name)) return this.profiles.get(name);
    if (!Object.hasOwn(this.profileFiles, name)) throw new Error(`Missing E-mote profile: ${name}`);
    const s = sections(this.text(this.profileFiles[name])),
      p = {
        bodies: {},
        characters: {},
        expressions: {},
        expressionDescriptors: {},
        bodyFiles: {},
        motionExpressions: {},
        bodyFile: null,
        idles: {},
      };
    for (const [key, rest] of s.charaname || []) {
      if (Object.hasOwn(p.bodies, key)) continue;
      if (rest.length) p.bodies[key] = rest.length >= 2 ? rest[1] : rest[0];
      p.characters[key] = rest.length >= 2 ? rest[0] : '';
    }
    for (const [key, rest] of s.motname || []) {
      if (rest.length >= 2 && (rest.length >= 3 || !/\.dif$/i.test(rest[1]))) {
        const idles = Object.hasOwn(p.idles, key) ? p.idles[key] : (p.idles[key] = {});
        if (!Object.hasOwn(idles, rest[0])) idles[rest[0]] = rest[1];
      }
      const difs = rest.filter((v) => /\.dif$/i.test(v));
      if (difs.length) {
        if (rest.length >= 3) {
          const motionExprs = Object.hasOwn(p.motionExpressions, key)
            ? p.motionExpressions[key]
            : (p.motionExpressions[key] = {});
          if (!Object.hasOwn(motionExprs, rest[0])) {
            motionExprs[rest[0]] = {
              face: difs[0],
              body: difs[1] ?? null,
              hasDescriptor: true,
            };
          }
        }
        if (!Object.hasOwn(p.expressions, key)) {
          p.expressions[key] = difs[0];
          p.expressionDescriptors[key] = rest.length >= 3;
          if (difs[1]) {
            p.bodyFiles[key] = difs[1];
            p.bodyFile ??= difs[1];
          }
        }
      }
    }
    this.profiles.set(name, p);
    return p;
  }
  expressions(file) {
    if (!file) return emptyExpressions();
    if (!this.expressionsCache.has(file)) {
      const e = emptyExpressions();
      this.read(file, e);
      this.expressionsCache.set(file, e);
    }
    return this.expressionsCache.get(file);
  }
  read(file, e, depth = 0) {
    if (depth > 16) throw new Error('E-mote profile include cycle');
    const s = sections(this.text(file));
    for (const [include] of s.include || []) this.read(include, e, depth + 1);
    for (const [section, keys] of Object.entries({
      scale: ['scaleX', 'scaleY'],
      position: ['positionX', 'positionY'],
      scaleoffset: ['scaleOffsetX', 'scaleOffsetY'],
    })) {
      if (s[section]?.[0]) {
        const [first, rest] = s[section][0];
        e[keys[0]] = Number(first);
        e[keys[1]] = rest.length ? Number(rest[0]) : section === 'scale' ? Number(first) : 0;
      }
    }
    for (const [name, rest] of s.defval || []) if (rest.length) e.defaults[name] = Number(rest[0]);
    for (const [digit] of s.dif || [])
      if (Number.isInteger(Number(digit)) && Number(digit) > 0) e.patterns[Number(digit)] ??= {};
    let pattern;
    for (const [head, rest] of s.pattern || []) {
      if (head.startsWith('%')) {
        pattern = { assignments: {}, isDefault: rest.includes('default') };
        (e.patterns[Number(head.slice(1))] ||= {})[rest[0].toLowerCase()] = pattern;
      } else if (pattern) pattern.assignments[head] = Number(rest[0]);
    }
    let shiftList = null;
    for (const [head, rest] of s.pattern_shift || []) {
      if (head.startsWith('%')) {
        const digit = Number(head.slice(1));
        const code = rest[0]?.toLowerCase();
        shiftList =
          Number.isInteger(digit) && digit > 0 && code
            ? ((e.patternShifts[digit] ||= {})[code] ||= [])
            : null;
      } else if (shiftList && rest.length >= 1) {
        const value = Math.fround(Number(rest[0]));
        if (!Number.isFinite(value)) continue;
        const curve = rest[1] ? rest[1].toLowerCase() : 'fix';
        const frames = rest[2] !== undefined ? Number.parseInt(rest[2], 10) || 0 : 0;
        shiftList.push({ variable: head, value, curve, frames });
      }
    }
    for (const [digit, rest] of s.blink || [])
      if (rest.length >= 6)
        e.blinks.push({
          digit: +digit,
          code: rest[0].toLowerCase(),
          from: +rest[1],
          to: +rest[2],
          frames: +rest[3],
          minWait: +rest[4],
          maxWait: +rest[5],
        });
    // Legacy `#lip` section is retained as non-runtime metadata; native engines
    // drive lip-sync exclusively from `#lip_table`, `#lip_flow`, and `#lip_variable`.
    for (const [digit, rest] of s.lip || [])
      if (rest.length >= 10)
        e.legacyLips.push({
          digit: +digit,
          code: rest[0].toLowerCase(),
          from: +rest[1],
          to: +rest[2],
          speedMin: +rest[3],
          speedMax: +rest[4],
          levelMin: +rest[5],
          levelMax: +rest[6],
          minArea: +rest[7],
          maxArea: +rest[8],
          curve: rest[9].toLowerCase(),
        });
    const lipVariables = Object.fromEntries(
      (s.lip_variable || []).map(([digit, rest]) => [`${digit}:${rest[0].toLowerCase()}`, rest[1]]),
    );
    for (const [digit, rest] of s.lip_table || [])
      if (rest.length >= 5)
        e.lips.push({
          digit: +digit,
          code: rest[0].toLowerCase(),
          curve: rest[1],
          low: +rest[2],
          high: +rest[3],
          levels: rest.slice(4).map(Number),
          variable: lipVariables[`${digit}:${rest[0].toLowerCase()}`],
          flow: [],
        });
    if (s.clipper_default?.[0]) {
      const [first, rest] = s.clipper_default[0];
      e.clipper = [first, ...rest].map(Number);
    }
    for (const [digit, rest] of s.lip_flow || []) {
      const lip = e.lips.find((l) => l.digit === +digit && l.code === rest[0]?.toLowerCase());
      if (lip)
        lip.flow = rest.slice(1).map((step) => {
          const n = step.split(',').map(Number);
          return { value: n[0], frames: Math.max(1, n[1]), mayStop: !!n[2] };
        });
    }
    for (const [n, rest] of s.attribute || [])
      e.attributes[+n] = { x: +rest[0], y: +rest[1], extra: rest.length > 2 ? +rest[2] : 3 };
    const tables = {},
      links = {};
    let table;
    for (const [head, rest] of s.chain || []) {
      if (head.startsWith('$') && !rest.length)
        table = tables[head] = { curve: 'fix', frames: 1, pairs: {} };
      else if (table) {
        if (head === 'default') table.curve = rest[0];
        else if (head === 'frame') table.frames = Number(rest[0]);
        else if (rest.length >= 3)
          table.pairs[`${head.toLowerCase()}>${rest[0].toLowerCase()}`] = {
            curve: rest[1],
            frames: Number(rest[2]),
          };
      } else if (rest[0]?.startsWith('$')) links[+head] = rest[0];
      else e.chains[+head] = { curve: rest[0], frames: Number(rest[1] || 1), pairs: {} };
    }
    for (const [digit, name] of Object.entries(links))
      if (tables[name]) e.chains[digit] = tables[name];
    for (const [name, rest] of s.same || []) {
      if (!rest.length) continue;
      const list = (e.same[name] ||= []);
      for (const token of rest) {
        const value = Math.fround(Number(token));
        if (Number.isFinite(value)) list.push(value);
      }
    }
    for (const [name, rest] of s.start || []) {
      if (rest.length < 2) continue;
      const from = Math.fround(Number(rest[0]));
      const to = Math.fround(Number(rest[1]));
      if (Number.isFinite(from) && Number.isFinite(to)) (e.start[name] ||= []).push({ from, to });
    }
    for (const [name] of s.smooth || []) if (!e.smooth.includes(name)) e.smooth.push(name);
    for (const [section, key] of [
      ['material', 'materials'],
      ['material_min', 'materialMin'],
      ['material_max', 'materialMax'],
    ])
      for (const [name, rest] of s[section] ?? []) {
        const n = rest.map(Math.fround);
        if (n.length >= 5)
          e[key][name] = {
            mass: n[0],
            spring: n[1],
            resistance: n[2],
            step: n[3],
            limit: n[4],
            inverted: Boolean(n[5]),
            scale: n[6] ?? 30,
            shift: n[7] ?? 0,
          };
      }
    for (const [section, key] of [
      ['inertia_lv', 'inertiaLevels'],
      ['inertia_enable', 'inertiaEnabled'],
    ]) {
      let group = '';
      for (const [name] of s[section] ?? []) {
        if (name.startsWith('%')) group = name.slice(1);
        else e[key][name] = group;
      }
    }
    e.inertiaLR.push(...(s.inertia_lr || []).map(([name]) => name));
    e.inertiaUD.push(...(s.inertia_ud || []).map(([name]) => name));
    for (const [source, rest] of s.inertia_dif || [])
      if (rest.length >= 3)
        e.inertiaFromChange.push({ source, target: rest[0], power: +rest[1], limit: +rest[2] });
    let nextGroupId = Object.values(e.groups).reduce((max, id) => Math.max(max, id), -1) + 1;
    for (const [head, rest] of s.group || []) {
      const groupId = nextGroupId++;
      for (const token of [head, ...rest]) e.groups[token.toLowerCase()] = groupId;
    }
    for (const [name] of s.group_inertia || [])
      if (!e.groupInertia.includes(name)) e.groupInertia.push(name);
    for (const [waitingFile] of s.waiting || []) {
      if (!e.waitingFiles.includes(waitingFile)) e.waitingFiles.push(waitingFile);
      const wtText = this.text(waitingFile);
      if (wtText) Object.assign(e.waitingMotions, readM2Waiting(wtText));
    }
    e.hitVariables.push(...(s.hittest || []).map(([name]) => name));
    let touchTable;
    for (const [head, rest] of s.touch || []) {
      if (head.startsWith('$')) touchTable = e.touchTables[head] = [];
      else if (/^0x[\da-f]+$/i.test(head)) e.touchMappings[Number(head) >>> 0] = rest;
      else if (touchTable) touchTable.push({ action: head, voice: rest[0] });
    }
  }
  pose(spec, body = [], { headerTokens = this.programHeaderTokens } = {}) {
    if (headerTokens !== 2 && headerTokens !== 3)
      throw new RangeError(`Invalid E-mote program header token count: ${headerTokens}`);
    const colonParts = spec.split(':'),
      baseSpec = colonParts[0],
      hasColon = colonParts.length > 1,
      colonIdle = hasColon ? colonParts[1].trim() || '0' : null;
    const fields = baseSpec.split(',').map((s) => s.trim()),
      profile = this.profile(fields[0]),
      rawKey = fields[1] ?? '',
      key =
        rawKey ||
        (Object.hasOwn(profile.bodies, '1') ? '1' : (Object.keys(profile.bodies)[0] ?? ''));
    const model = Object.hasOwn(profile.bodies, key)
      ? profile.bodies[key]
      : Object.values(profile.bodies)[0];
    if (!model) throw new Error(`No model for E-mote profile ${fields[0]}`);
    const headerMotKey = headerTokens === 3 ? fields[2] || '0' : '0',
      idleKey = hasColon ? colonIdle : headerMotKey,
      motionDifKey = headerTokens === 3 ? headerMotKey : idleKey;
    const digits = fields.slice(headerTokens);
    const idles = Object.hasOwn(profile.idles, key) ? profile.idles[key] : null,
      idle = idles && Object.hasOwn(idles, idleKey) ? idles[idleKey] : undefined;
    const motionExprs = Object.hasOwn(profile.motionExpressions, key)
        ? profile.motionExpressions[key]
        : null,
      motionEntry =
        motionExprs && Object.hasOwn(motionExprs, motionDifKey) ? motionExprs[motionDifKey] : null;
    const faceIndex = Object.hasOwn(profile.expressions, key)
        ? key
        : Object.keys(profile.expressions)[0],
      faceFile =
        motionEntry?.face ?? (faceIndex !== undefined ? profile.expressions[faceIndex] : undefined),
      hasFaceDescriptor = motionEntry
        ? motionEntry.hasDescriptor
        : faceIndex !== undefined && profile.expressionDescriptors[faceIndex] === true,
      bodyFile = motionEntry
        ? motionEntry.body
        : Object.hasOwn(profile.bodyFiles, key)
          ? profile.bodyFiles[key]
          : profile.bodyFile,
      face = this.expressions(faceFile),
      bodyProfile = this.expressions(bodyFile);
    const variables = { ...face.defaults, ...bodyProfile.defaults },
      codes = {},
      bodyCodes = {};
    const apply = (profile, digits, codes) => {
      for (const [digit, options] of Object.entries(profile.patterns))
        for (const [code, pattern] of Object.entries(options))
          if (pattern.isDefault) {
            codes[digit] = code;
            Object.assign(variables, pattern.assignments);
          }
      digits.forEach((code, i) => {
        if (code === undefined || code === null || code === '@' || code === '') return;
        const p = profile.patterns[i + 1]?.[code.toLowerCase()];
        if (p) {
          codes[i + 1] = code.toLowerCase();
          Object.assign(variables, p.assignments);
        }
      });
    };
    apply(face, digits, codes);
    if ('face_talk' in variables) variables.face_talk = 0;
    apply(bodyProfile, body, bodyCodes);
    const defaults = { ...face.defaults, ...bodyProfile.defaults };
    const activeShifts = new Map();
    for (const [profileDef, activeCodes] of [
      [face, codes],
      [bodyProfile, bodyCodes],
    ]) {
      const shifts = profileDef.patternShifts || {};
      for (const [digit, code] of Object.entries(activeCodes)) {
        for (const entry of shifts[digit]?.[code] || []) {
          activeShifts.set(entry.variable, entry.value);
        }
      }
    }
    for (const [name, shiftValue] of activeShifts) {
      if (Object.hasOwn(defaults, name)) continue;
      if (shiftValue === 0 && !Object.hasOwn(variables, name)) continue;
      variables[name] = Math.fround((variables[name] ?? 0) + shiftValue);
    }
    return {
      model,
      character: Object.hasOwn(profile.characters, key) ? profile.characters[key] : '',
      motion: idle ?? '',
      variables,
      codes,
      bodyCodes,
      requestedCodes: Object.fromEntries(digits.map((code, i) => [i + 1, code])),
      requestedBodyCodes: Object.fromEntries(body.map((code, i) => [i + 1, code])),
      face,
      hasFaceDescriptor,
      body: bodyProfile,
      idle,
      scaleX: face.scaleX,
      scaleY: face.scaleY,
      positionX: face.positionX,
      positionY: face.positionY,
      scaleOffsetX: face.scaleOffsetX,
      scaleOffsetY: face.scaleOffsetY,
    };
  }
}
