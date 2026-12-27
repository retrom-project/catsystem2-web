// SPDX-License-Identifier: MPL-2.0
// Binary .shd shader container parser, TYPE bitmask selector, and WebGL2 descriptor mapper.
import { Binary } from '../binary.mjs';

export const SHD_TYPE_XYZ = 0x01;
export const SHD_TYPE_NORMAL = 0x02;

export function buildShaderTypeKey({
  fvf = 0x112,
  texCount = 0,
  dirCount = 0,
  spotCount = 0,
  pointCount = 0,
} = {}) {
  const hasXYZ = fvf & 0x002 ? SHD_TYPE_XYZ : 0;
  const hasNormal = fvf & 0x010 ? SHD_TYPE_NORMAL : 0;
  const meshTex = (fvf >>> 8) & 0x0f;
  const activeTex = Math.min(meshTex, texCount & 0x0f);
  return (
    (hasXYZ |
      hasNormal |
      ((activeTex & 0x0f) << 4) |
      ((dirCount & 0x0f) << 16) |
      ((spotCount & 0x0f) << 20) |
      ((pointCount & 0x0f) << 24)) >>>
    0
  );
}

function parseKeyValueLine(line) {
  const eq = line.indexOf('=');
  if (eq < 0) return null;
  const key = line.slice(0, eq).trim();
  const value = line.slice(eq + 1).trim();
  return key ? [key, value] : null;
}

function parseIntValue(str, fallback = 0) {
  const cleaned = str.replace(/;.*$/, '').trim();
  if (!cleaned) return fallback;
  const parsed = /^0x/i.test(cleaned)
    ? Number.parseInt(cleaned.slice(2), 16)
    : Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseInputSection(lines) {
  const constants = new Map();
  const textures = new Set();
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith(';')) continue;
    const kv = parseKeyValueLine(line);
    if (!kv) continue;
    const [key, value] = kv;
    if (key.toUpperCase() === 'V_TEX') {
      textures.add(value.toLowerCase());
    } else {
      constants.set(key.toLowerCase(), value.toUpperCase());
    }
  }
  return { constants, textures };
}

function parseEffectSection(lines) {
  const state = {
    cullMode: 'CW',
    cullModeExplicit: false,
    alphaBlendEnable: true,
    srcBlend: 'SrcAlpha',
    destBlend: 'InvSrcAlpha',
    alphaTestEnable: false,
    alphaRef: 0,
    fogEnable: false,
    hasTex0: false,
    hasTexLight: false,
    texLightStage: -1,
    texLightClamp: false,
    texLightModulatesAlpha: false,
    useSpecularStage: false,
    specularAlphaTex: false,
  };

  let stage0AlphaOp = '';
  let stage1ColorOp = '';
  let stage1ColorArg2 = '';
  let stage1AlphaOp = '';
  let stage1AlphaArg1 = '';

  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    const match = /^([A-Za-z0-9_]+)(?:\[(\d+)\])?\s*=\s*([^;]+)/.exec(line);
    if (!match) continue;
    const prop = match[1].toLowerCase();
    const stage = match[2] !== undefined ? Number.parseInt(match[2], 10) : -1;
    const val = match[3].trim();
    const valLower = val.toLowerCase();

    if (prop === 'cullmode') {
      state.cullModeExplicit = true;
      if (valLower === 'none') state.cullMode = 'None';
      else if (valLower === 'ccw') state.cullMode = 'CCW';
      else state.cullMode = 'CW';
    } else if (prop === 'alphablendenable') {
      state.alphaBlendEnable = valLower === 'true' || valLower === '1';
    } else if (prop === 'srcblend') {
      state.srcBlend = val;
    } else if (prop === 'destblend') {
      state.destBlend = val;
    } else if (prop === 'alphatestenable') {
      state.alphaTestEnable = valLower === 'true' || valLower === '1';
    } else if (prop === 'alpharef') {
      state.alphaRef = parseIntValue(val, 0) & 0xff;
    } else if (prop === 'fogenable') {
      state.fogEnable = valLower === 'true' || valLower === '1';
    } else if (prop === 'texture') {
      if (valLower.includes('tex0')) state.hasTex0 = true;
      if (valLower.includes('tlts')) {
        state.hasTexLight = true;
        state.texLightStage = stage >= 0 ? stage : 1;
      }
    } else if (prop === 'addressu' || prop === 'addressv') {
      if (valLower === 'clamp' && (stage === 1 || state.texLightStage === stage)) {
        state.texLightClamp = true;
      }
    } else if (prop === 'colorop' && stage === 1) {
      stage1ColorOp = valLower;
    } else if (prop === 'colorarg2' && stage === 1) {
      stage1ColorArg2 = valLower;
    } else if (prop === 'alphaop' && stage === 0) {
      stage0AlphaOp = valLower;
    } else if (prop === 'alphaop' && stage === 1) {
      stage1AlphaOp = valLower;
    } else if (prop === 'alphaarg1' && stage === 1) {
      stage1AlphaArg1 = valLower;
    }
  }

  if (stage1ColorOp === 'add' && stage1ColorArg2 === 'specular') {
    state.useSpecularStage = true;
    state.specularAlphaTex = stage1AlphaOp === 'selectarg1' && stage1AlphaArg1 === 'texture';
  }
  if (state.hasTexLight && state.texLightStage === 0) {
    // When tlts occupies Stage 0 (no tex0), check whether Stage 0 alpha modulates by texture.
    state.texLightModulatesAlpha = stage0AlphaOp === 'modulate';
  }
  return state;
}

function analyzeVertexSource(lines, inputInfo, effectState) {
  const allSymbols = new Set(inputInfo.constants.values());
  const sourceLines = lines.map((raw) =>
    raw
      .replace(/\/\/.*$/, '')
      .replace(/;.*$/, '')
      .trim()
      .toLowerCase(),
  );
  const sourceLower = sourceLines.join('\n');

  // Collect actually referenced cN registers so unused INPUT declarations (e.g. V_AMBIENT in
  // diffuse-only shaders) do not skew lightingMode detection.
  const referencedRegs = new Set();
  for (const line of sourceLines) {
    for (const m of line.matchAll(/\bc(\d+)\b/g)) {
      referencedRegs.add(Number.parseInt(m[1], 10));
    }
  }

  const usedSymbols = new Set();
  const symByReg = new Map();
  for (const [key, sym] of inputInfo.constants) {
    const regNum = Number.parseInt(key.replace(/^c/i, ''), 10);
    if (!Number.isFinite(regNum)) continue;
    symByReg.set(regNum, sym);
    if (referencedRegs.size === 0) {
      usedSymbols.add(sym);
    } else if (sym.startsWith('M_')) {
      if (
        referencedRegs.has(regNum) ||
        referencedRegs.has(regNum + 1) ||
        referencedRegs.has(regNum + 2) ||
        referencedRegs.has(regNum + 3)
      ) {
        usedSymbols.add(sym);
      }
    } else if (referencedRegs.has(regNum)) {
      usedSymbols.add(sym);
    }
  }

  let billboardMode = 'none';
  if (allSymbols.has('M_WVP_BILL_XYZ') || allSymbols.has('M_WVP_BILL')) billboardMode = 'XYZ';
  else if (allSymbols.has('M_WVP_BILL_Y')) billboardMode = 'Y';

  const useTexLight =
    effectState.hasTexLight || usedSymbols.has('M_LT_SPOT_0') || inputInfo.textures.has('tlts');
  const hasDirLight = usedSymbols.has('V_DIRECTIONAL0');
  const hasFogCoef = usedSymbols.has('V_FOG_COEF');
  const hasSpecular = effectState.useSpecularStage || /\blit\b/.test(sourceLower);

  let fogMode = 0;
  if (effectState.fogEnable) {
    fogMode = 2; // Hardware colored linear fog (TexLightFog)
  } else if (hasFogCoef) {
    fogMode = 1; // Black vertex fog (FogB / TexLightFogB)
  }

  let lightingMode = 0;
  let diffuseReg = null;
  for (const [regNum, sym] of symByReg) {
    if (sym === 'V_DIFFUSE') {
      diffuseReg = regNum;
      break;
    }
  }
  // Detect shaders whose final oD0 color write uses V_DIFFUSE directly (even if dead
  // directional-light arithmetic precedes it, e.g. TexLightFogB group 2).
  let directDiffuseOnly = false;
  if (diffuseReg !== null) {
    const diffToken = `c${diffuseReg}`;
    for (const clean of sourceLines) {
      const movMatch = /^mov\s+od0(?:\.(?:xyz|rgb))?\s*,\s*(c\d+)(?:\.[xyzw]{1,4})?$/.exec(clean);
      if (movMatch && movMatch[1] === diffToken) {
        directDiffuseOnly = true;
        break;
      }
      if (hasFogCoef) {
        const mulMatch = /^mul\s+od0(?:\.(?:xyz|rgb))?\s*,\s*([^,\s]+)\s*,\s*([^,\s]+)$/.exec(
          clean,
        );
        if (mulMatch) {
          const [, a, b] = mulMatch;
          const aIsDiff = a === diffToken || a.startsWith(`${diffToken}.`);
          const bIsDiff = b === diffToken || b.startsWith(`${diffToken}.`);
          const aIsFogScalar = /^r\d+\.[xyzw]$/.test(a);
          const bIsFogScalar = /^r\d+\.[xyzw]$/.test(b);
          if ((aIsDiff && bIsFogScalar) || (bIsDiff && aIsFogScalar)) {
            directDiffuseOnly = true;
            break;
          }
        }
      }
    }
  }

  if (hasSpecular) {
    lightingMode = usedSymbols.has('V_AMBDIF') ? 5 : 4;
  } else if (directDiffuseOnly) {
    lightingMode = 1;
  } else if (hasDirLight) {
    lightingMode = usedSymbols.has('V_AMBDIF') || usedSymbols.has('V_AMBIENT') ? 2 : 3;
  } else if (
    usedSymbols.has('V_DIFFUSE') &&
    !usedSymbols.has('V_AMBIENT') &&
    !usedSymbols.has('V_AMBDIF')
  ) {
    lightingMode = 1;
  }

  // Detect explicit vertex shader alpha overrides (mov oD0.w, cN[.comp]).
  let diffuseAlphaMode = 0;
  for (const clean of sourceLines) {
    const m = /^mov\s+od0\.w\s*,\s*c(\d+)(?:\.([xyzw]))?/.exec(clean);
    if (!m) continue;
    const regNum = Number.parseInt(m[1], 10);
    const comp = m[2] ?? 'x';
    const sym = symByReg.get(regNum);
    if (sym === 'V_ALL1' || (sym === 'V_SLIDE_X05Y05Z10' && comp === 'z')) {
      diffuseAlphaMode = 1;
    } else if (
      sym === 'V_ALL0' ||
      (sym === 'V_SLIDE_X05Y05Z10' && comp === 'w') ||
      (sym === 'V_SLIDE_X05Y05Z00' && (comp === 'z' || comp === 'w'))
    ) {
      diffuseAlphaMode = 2;
    }
  }

  return {
    billboardMode,
    lightingMode,
    fogMode,
    diffuseAlphaMode,
    useTexLight,
    useSpecular: hasSpecular,
    specularAlphaTex: effectState.specularAlphaTex,
    hasTex0: effectState.hasTex0 || inputInfo.textures.has('tex0'),
    texLightClamp: effectState.texLightClamp || useTexLight,
    texLightModulatesAlpha: effectState.texLightModulatesAlpha,
    cullMode: effectState.cullMode,
    additiveBlend: effectState.destBlend.toLowerCase() === 'one',
    alphaBlendEnable: effectState.alphaBlendEnable,
    alphaTestEnable: effectState.alphaTestEnable,
    alphaRef: effectState.alphaRef / 255,
    alphaRefByte: effectState.alphaRef,
    constants: Object.fromEntries(inputInfo.constants),
    textures: [...inputInfo.textures],
  };
}

function buildGroupDescriptor({
  groupIndex,
  typeMask,
  isLegacy,
  inputLines,
  effectLines,
  vsLines,
}) {
  const inputInfo = parseInputSection(inputLines);
  const effectState = parseEffectSection(effectLines);
  const descriptor = analyzeVertexSource(vsLines, inputInfo, effectState);
  return {
    groupIndex,
    typeMask: typeMask >>> 0,
    isLegacy: Boolean(isLegacy),
    ...descriptor,
  };
}

export function parseSHD(bytes, name = '') {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length < 8) throw new Error('SHD data is truncated');
  if (data[0] !== 0x53 || data[1] !== 0x48 || data[2] !== 0x44 || data[3] !== 0x00) {
    throw new Error('Invalid SHD magic header');
  }

  const bin = new Binary(data, name || 'SHD');
  const sectionCount = bin.u32(4);
  if (sectionCount > 1024 || 8 + sectionCount * 24 > data.length) {
    throw new Error(`Invalid SHD section count: ${sectionCount}`);
  }

  const decoder = new TextDecoder('ascii');
  const sections = new Map();

  for (let i = 0; i < sectionCount; i++) {
    const off = 8 + i * 24;
    const secName = bin.str(off, 16, 'ascii').trim();
    const lineCount = bin.u32(off + 16);
    const dataOffset = bin.u32(off + 20);
    if (dataOffset > data.length) throw new Error(`SHD section ${secName} offset out of range`);

    const lines = [];
    let cursor = dataOffset;
    for (let l = 0; l < lineCount; l++) {
      if (cursor >= data.length) throw new Error(`SHD section ${secName} truncated at line ${l}`);
      const nul = data.indexOf(0, cursor);
      const end = nul < 0 ? data.length : nul;
      lines.push(decoder.decode(data.subarray(cursor, end)));
      cursor = nul < 0 ? data.length : nul + 1;
    }
    sections.set(secName, lines);
  }

  const shaderLines = sections.get('SHADER') ?? [];
  const groups = [];

  // Detect multi-group vs legacy single-group schema.
  let hasGroups = false;
  for (const line of shaderLines) {
    if (/^\s*GROUP\s*=/i.test(line)) {
      hasGroups = true;
      break;
    }
  }

  if (hasGroups) {
    let current = null;
    const flush = () => {
      if (!current) return;
      const inputLines = sections.get(current.input) ?? [];
      const effectLines = sections.get(current.effect) ?? [];
      const vsLines = sections.get(current.vs) ?? [];
      groups.push(
        buildGroupDescriptor({
          groupIndex: current.groupIndex,
          typeMask: current.typeMask,
          isLegacy: false,
          inputLines,
          effectLines,
          vsLines,
        }),
      );
      current = null;
    };

    for (const raw of shaderLines) {
      const kv = parseKeyValueLine(raw.trim());
      if (!kv) continue;
      const [key, value] = kv;
      const keyUpper = key.toUpperCase();
      if (keyUpper === 'GROUP') {
        flush();
        current = {
          groupIndex: parseIntValue(value, groups.length),
          typeMask: 0,
          input: '',
          vs: '',
          effect: '',
        };
      } else if (current) {
        if (keyUpper === 'TYPE') current.typeMask = parseIntValue(value, 0);
        else if (keyUpper === 'INPUT') current.input = value;
        else if (keyUpper === 'VS') current.vs = value;
        else if (keyUpper === 'EFFECT') current.effect = value;
      }
    }
    flush();
  } else {
    // Legacy single-group format (e.g. Common00/01/02, Direct00, Billboard00, TexLight00).
    const inputLines = sections.get('INPUT') ?? [];
    const effectLines = sections.get('EFFECT') ?? [];
    const vsLines = sections.get('SOURCE_V') ?? sections.get('SOURCE') ?? [];
    if (effectLines.length || vsLines.length) {
      const inputInfo = parseInputSection(inputLines);
      const effectState = parseEffectSection(effectLines);
      const hasTex = effectState.hasTex0 || inputInfo.textures.has('tex0');
      const legacyMask = buildShaderTypeKey({
        fvf: 0x112,
        texCount: hasTex ? 1 : 0,
        dirCount:
          inputInfo.constants.size > 0 &&
          [...inputInfo.constants.values()].includes('V_DIRECTIONAL0')
            ? 1
            : 0,
        spotCount: effectState.hasTexLight || inputInfo.textures.has('tlts') ? 1 : 0,
      });
      groups.push(
        buildGroupDescriptor({
          groupIndex: 0,
          typeMask: legacyMask,
          isLegacy: true,
          inputLines,
          effectLines,
          vsLines,
        }),
      );
    }
  }

  return {
    name: name || '',
    isLegacy: !hasGroups,
    sectionNames: [...sections.keys()],
    groups,
  };
}

// Match shader group using exact TYPE equality first, then fallback ignoring light bits (16..31).
export function selectShaderGroup(shader, typeKey) {
  if (!shader?.groups?.length) return null;
  if (shader.isLegacy && shader.groups.length === 1) return shader.groups[0];

  const key = typeKey >>> 0;
  for (const group of shader.groups) {
    if (group.typeMask >>> 0 === key) return group;
  }

  const keyVert = key & 0x0f;
  const keyTex = key & 0xf0;
  for (const group of shader.groups) {
    const grpVert = group.typeMask & 0x0f;
    const grpTex = group.typeMask & 0xf0;
    if ((grpVert & keyVert) === grpVert && grpTex === keyTex) {
      return group;
    }
  }
  return shader.groups[0];
}

function makeDefaultCommonGroup(groupIndex, typeMask, { hasTex0, lightingMode }) {
  return Object.freeze({
    groupIndex,
    typeMask,
    isLegacy: false,
    billboardMode: 'none',
    lightingMode,
    fogMode: 0,
    diffuseAlphaMode: 0,
    useTexLight: false,
    useSpecular: false,
    specularAlphaTex: false,
    hasTex0,
    texLightClamp: false,
    texLightModulatesAlpha: false,
    cullMode: 'CW',
    additiveBlend: false,
    alphaBlendEnable: true,
    alphaTestEnable: true,
    alphaRef: 1 / 255,
    alphaRefByte: 1,
    constants: Object.freeze({}),
    textures: Object.freeze(hasTex0 ? ['tex0'] : []),
  });
}

// Built-in fallback equivalent to standard Common shader when .shd assets are absent.
export const DEFAULT_COMMON_SHADER = Object.freeze({
  name: 'Common',
  isLegacy: false,
  sectionNames: Object.freeze([]),
  groups: Object.freeze([
    makeDefaultCommonGroup(0, 0x00000013, { hasTex0: true, lightingMode: 0 }),
    makeDefaultCommonGroup(1, 0x00000003, { hasTex0: false, lightingMode: 0 }),
    makeDefaultCommonGroup(2, 0x00010013, { hasTex0: true, lightingMode: 2 }),
    makeDefaultCommonGroup(3, 0x00010003, { hasTex0: false, lightingMode: 2 }),
  ]),
});
