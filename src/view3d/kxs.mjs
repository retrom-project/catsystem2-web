// SPDX-License-Identifier: MPL-2.0
// .kxs container decompression and COLLADA 1.4.1 scene asset parser.
import { Binary, inflate } from '../binary.mjs';
import { degToRad } from './math.mjs';

export const KXS_FVF_XYZ_NORMAL_TEX1 = 0x112;

export class UnsupportedKXSFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UnsupportedKXSFormatError';
  }
}

const XML_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
});

function decodeXMLEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (full, body) => {
    const lower = body.toLowerCase();
    if (Object.hasOwn(XML_ENTITIES, lower)) return XML_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const cp = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
    }
    if (lower.startsWith('#')) {
      const cp = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
    }
    return full;
  });
}

class ColladaElement {
  constructor(name, attrs) {
    this.name = name;
    this.attrs = attrs;
    this.children = [];
    this.text = '';
  }
  child(name) {
    return this.children.find((item) => item.name === name);
  }
  childCI(name) {
    const target = name.toLowerCase();
    return this.children.find((item) => item.name.toLowerCase() === target);
  }
  childrenNamed(name) {
    return this.children.filter((item) => item.name === name);
  }
}

// Fast linear-scan attribute-aware XML parser tailored for COLLADA 1.4.1 documents.
export function parseColladaDOM(xmlText) {
  const text = xmlText.startsWith('\uFEFF') ? xmlText.slice(1) : xmlText;
  const len = text.length;
  const root = new ColladaElement('', Object.create(null));
  const stack = [root];
  let i = 0;

  while (i < len) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      if (i < len) stack[stack.length - 1].text += decodeXMLEntities(text.slice(i));
      break;
    }
    if (lt > i) {
      const chunk = text.slice(i, lt);
      if (stack.length > 1) stack[stack.length - 1].text += decodeXMLEntities(chunk);
    }

    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end < 0) throw new Error('Unterminated XML comment in COLLADA document');
      i = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9);
      if (end < 0) throw new Error('Unterminated CDATA section in COLLADA document');
      if (stack.length > 1) stack[stack.length - 1].text += text.slice(lt + 9, end);
      i = end + 3;
      continue;
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2);
      if (end < 0) throw new Error('Unterminated XML processing instruction');
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const end = text.indexOf('>', lt + 2);
      if (end < 0) throw new Error('Unterminated XML declaration');
      i = end + 1;
      continue;
    }

    // Closing tag </name>
    if (text.charCodeAt(lt + 1) === 0x2f) {
      const gt = text.indexOf('>', lt + 2);
      if (gt < 0) throw new Error('Unterminated XML closing tag');
      const closeName = text.slice(lt + 2, gt).trim();
      if (stack.length <= 1 || stack[stack.length - 1].name !== closeName) {
        throw new Error(`Mismatched COLLADA closing tag </${closeName}>`);
      }
      stack.pop();
      i = gt + 1;
      continue;
    }

    // Opening or self-closing tag <name attr="val" ...>
    let cursor = lt + 1;
    while (cursor < len && text.charCodeAt(cursor) <= 0x20) cursor++;
    const nameStart = cursor;
    while (
      cursor < len &&
      text.charCodeAt(cursor) > 0x20 &&
      text.charCodeAt(cursor) !== 0x3e &&
      text.charCodeAt(cursor) !== 0x2f
    ) {
      cursor++;
    }
    const name = text.slice(nameStart, cursor);
    if (!name) throw new Error('Invalid empty XML tag name in COLLADA document');

    const attrs = Object.create(null);
    let selfClosing = false;
    while (cursor < len) {
      while (cursor < len && text.charCodeAt(cursor) <= 0x20) cursor++;
      const ch = text.charCodeAt(cursor);
      if (ch === 0x3e) {
        cursor++;
        break;
      }
      if (ch === 0x2f && text.charCodeAt(cursor + 1) === 0x3e) {
        selfClosing = true;
        cursor += 2;
        break;
      }
      const attrStart = cursor;
      while (
        cursor < len &&
        text.charCodeAt(cursor) > 0x20 &&
        text.charCodeAt(cursor) !== 0x3d &&
        text.charCodeAt(cursor) !== 0x3e &&
        text.charCodeAt(cursor) !== 0x2f
      ) {
        cursor++;
      }
      const attrName = text.slice(attrStart, cursor);
      while (cursor < len && text.charCodeAt(cursor) <= 0x20) cursor++;
      let attrValue = '';
      if (text.charCodeAt(cursor) === 0x3d) {
        cursor++;
        while (cursor < len && text.charCodeAt(cursor) <= 0x20) cursor++;
        const quote = text.charCodeAt(cursor);
        if (quote === 0x22 || quote === 0x27) {
          cursor++;
          const valStart = cursor;
          const endQuote = text.indexOf(quote === 0x22 ? '"' : "'", cursor);
          if (endQuote < 0) throw new Error(`Unterminated attribute value for ${attrName}`);
          attrValue = decodeXMLEntities(text.slice(valStart, endQuote));
          cursor = endQuote + 1;
        } else {
          const valStart = cursor;
          while (
            cursor < len &&
            text.charCodeAt(cursor) > 0x20 &&
            text.charCodeAt(cursor) !== 0x3e
          ) {
            cursor++;
          }
          attrValue = decodeXMLEntities(text.slice(valStart, cursor));
        }
      }
      if (attrName) attrs[attrName] = attrValue;
    }

    const elem = new ColladaElement(name, attrs);
    stack[stack.length - 1].children.push(elem);
    if (!selfClosing) stack.push(elem);
    i = cursor;
  }

  if (stack.length !== 1 || root.children.length !== 1) {
    throw new Error('Invalid COLLADA XML document structure');
  }
  return root.children[0];
}

function parseFloatList(text) {
  const trimmed = text.trim();
  if (!trimmed) return new Float32Array(0);
  const parts = trimmed.split(/\s+/);
  const out = new Float32Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const n = Number(parts[i]);
    out[i] = Number.isFinite(n) ? n : 0;
  }
  return out;
}

function parseIntList(text) {
  const trimmed = text.trim();
  if (!trimmed) return new Int32Array(0);
  const parts = trimmed.split(/\s+/);
  const out = new Int32Array(parts.length);
  for (let i = 0; i < parts.length; i++) out[i] = Number.parseInt(parts[i], 10) || 0;
  return out;
}

function parseStringList(text) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/) : [];
}

function parseColor4(elem, fallback) {
  const colorNode = elem?.child('color');
  if (!colorNode) return fallback.slice();
  const vals = parseFloatList(colorNode.text);
  return [
    vals[0] ?? fallback[0],
    vals[1] ?? fallback[1],
    vals[2] ?? fallback[2],
    vals[3] ?? fallback[3],
  ];
}

function parseScalarFloat(elem, fallback) {
  const fNode = elem?.child('float');
  if (!fNode) return fallback;
  const v = Number.parseFloat(fNode.text.trim());
  return Number.isFinite(v) ? v : fallback;
}

function parseBoolAttr(text, fallback) {
  const trimmed = text.trim().toLowerCase();
  if (!trimmed) return fallback;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num !== 0 : fallback;
}

function stripHash(ref) {
  if (!ref) return '';
  return ref.startsWith('#') ? ref.slice(1) : ref;
}

function rewriteImagePathToHG3(uri) {
  const cleaned = uri.trim();
  if (!cleaned) return { textureFile: '', textureKey: '' };
  const sep = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  const base = sep >= 0 ? cleaned.slice(sep + 1) : cleaned;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return {
    textureFile: stem ? `${stem}.hg3` : '',
    textureKey: stem.toLowerCase(),
  };
}

// Find Maya <extra><technique><dynamic_attributes> blocks inside an element.
function findDynamicAttributes(elem) {
  const found = [];
  for (const extra of elem.childrenNamed('extra')) {
    for (const tech of extra.childrenNamed('technique')) {
      for (const dyn of tech.childrenNamed('dynamic_attributes')) {
        found.push(dyn);
      }
      // Some exports place attributes directly under <technique>.
      found.push(tech);
    }
  }
  return found;
}

function readDynamicAttribute(elem, attrName) {
  const target = attrName.toLowerCase();
  for (const container of findDynamicAttributes(elem)) {
    const child = container.children.find((item) => item.name.toLowerCase() === target);
    if (child) return child.text.trim();
  }
  return null;
}

function parseLibraryImages(root) {
  const images = new Map();
  for (const lib of root.childrenNamed('library_images')) {
    for (const img of lib.childrenNamed('image')) {
      const id = img.attrs.id ?? '';
      const name = img.attrs.name ?? id;
      const initFrom = img.child('init_from')?.text.trim() ?? '';
      const { textureFile, textureKey } = rewriteImagePathToHG3(initFrom);
      if (id) {
        images.set(id, { id, name, initFrom, textureFile, textureKey });
      }
    }
  }
  return images;
}

function parseLibraryEffects(root, images) {
  const effects = new Map();
  for (const lib of root.childrenNamed('library_effects')) {
    for (const eff of lib.childrenNamed('effect')) {
      const id = eff.attrs.id ?? '';
      if (!id) continue;
      const name = eff.attrs.name ?? id;
      const profile = eff.child('profile_COMMON');

      const surfaces = new Map();
      const samplers = new Map();
      if (profile) {
        for (const param of profile.childrenNamed('newparam')) {
          const sid = param.attrs.sid ?? '';
          if (!sid) continue;
          const surface = param.child('surface');
          if (surface) {
            const initFrom = surface.child('init_from')?.text.trim() ?? '';
            if (initFrom) surfaces.set(sid, initFrom);
          }
          const sampler2d = param.child('sampler2D');
          if (sampler2d) {
            const source = sampler2d.child('source')?.text.trim() ?? '';
            if (source) samplers.set(sid, source);
          }
        }
      }

      const technique = profile?.child('technique');
      const shaderNode =
        technique?.child('phong') ??
        technique?.child('blinn') ??
        technique?.child('lambert') ??
        technique?.child('constant') ??
        null;

      const emission = parseColor4(shaderNode?.child('emission'), [0, 0, 0, 1]);
      const ambient = parseColor4(shaderNode?.child('ambient'), [0, 0, 0, 1]);
      const specular = parseColor4(shaderNode?.child('specular'), [0, 0, 0, 1]);
      const reflective = parseColor4(shaderNode?.child('reflective'), [0, 0, 0, 1]);
      const transparent = parseColor4(shaderNode?.child('transparent'), [0, 0, 0, 1]);
      const shininess = parseScalarFloat(shaderNode?.child('shininess'), 40.0);
      const reflectivity = parseScalarFloat(shaderNode?.child('reflectivity'), 0.0);
      const transparency = parseScalarFloat(shaderNode?.child('transparency'), 1.0);
      const indexOfRefraction = parseScalarFloat(shaderNode?.child('index_of_refraction'), 1.0);

      let diffuse = [0, 0, 0, 1];
      const textures = [];
      const diffuseElem = shaderNode?.child('diffuse');
      if (diffuseElem) {
        const texElem = diffuseElem.child('texture');
        if (texElem) {
          // Textured diffuse defaults diffuse multiplier to white (1, 1, 1, 1).
          diffuse = [1, 1, 1, 1];
          const texRef = texElem.attrs.texture ?? '';
          const surfaceSid = samplers.get(texRef) ?? texRef;
          const imageId = surfaces.get(surfaceSid) ?? surfaceSid;
          const image = images.get(imageId);
          if (image && image.textureKey) {
            textures.push({
              imageId,
              textureKey: image.textureKey,
              textureFile: image.textureFile,
            });
          } else if (imageId) {
            const rewritten = rewriteImagePathToHG3(imageId);
            if (rewritten.textureKey) {
              textures.push({
                imageId,
                textureKey: rewritten.textureKey,
                textureFile: rewritten.textureFile,
              });
            }
          }
        } else if (diffuseElem.child('color')) {
          diffuse = parseColor4(diffuseElem, [0, 0, 0, 1]);
        }
      }

      effects.set(id, {
        id,
        name,
        shaderName: 'Common',
        emission,
        ambient,
        diffuse,
        specular,
        shininess,
        reflective,
        reflectivity,
        transparent,
        transparency,
        indexOfRefraction,
        textures,
      });
    }
  }
  return effects;
}

function parseLibraryMaterials(root) {
  const materials = new Map();
  for (const lib of root.childrenNamed('library_materials')) {
    for (const mat of lib.childrenNamed('material')) {
      const id = mat.attrs.id ?? '';
      if (!id) continue;
      const name = mat.attrs.name ?? id;
      const instEff = mat.child('instance_effect');
      const effectId = stripHash(instEff?.attrs.url ?? '');
      const shaderAttr = readDynamicAttribute(mat, 'Shader');
      const alphaAttr = readDynamicAttribute(mat, 'Alpha');

      materials.set(id, {
        id,
        name,
        effectId,
        shaderName: shaderAttr || 'Common',
        isAlphaPass: alphaAttr !== null ? parseBoolAttr(alphaAttr, false) : false,
        emission: [0, 0, 0, 1],
        ambient: [0.25, 0.25, 0.25, 1],
        diffuse: [1, 1, 1, 1],
        specular: [0.95, 0.95, 0.95, 1],
        shininess: 40.0,
        reflectivity: 0.0,
        transparency: 1.0,
      });
    }
  }
  return materials;
}

function parseGeometryMesh(geomElem) {
  const id = geomElem.attrs.id ?? '';
  const name = geomElem.attrs.name ?? id;
  const meshElem = geomElem.child('mesh');
  if (!meshElem) return { id, name, primitives: [] };

  const sources = new Map();
  for (const src of meshElem.childrenNamed('source')) {
    const srcId = src.attrs.id ?? '';
    if (!srcId) continue;
    const floatArray = src.child('float_array');
    const accessor = src.child('technique_common')?.child('accessor');
    const stride = Number.parseInt(accessor?.attrs.stride ?? '3', 10) || 3;
    const data = floatArray ? parseFloatList(floatArray.text) : new Float32Array(0);
    sources.set(srcId, { id: srcId, data, stride });
  }

  // Resolve <vertices> indirection map (usually POSITION, sometimes NORMAL/TEXCOORD too).
  const verticesIdMap = new Map();
  for (const vertsElem of meshElem.childrenNamed('vertices')) {
    const vId = vertsElem.attrs.id ?? '';
    const semantics = new Map();
    for (const inp of vertsElem.childrenNamed('input')) {
      const sem = (inp.attrs.semantic ?? '').toUpperCase();
      const ref = stripHash(inp.attrs.source ?? '');
      if (sem && ref) semantics.set(sem, ref);
    }
    if (vId) verticesIdMap.set(vId, semantics);
  }

  // Fallback source discovery by cs2.exe substring rules ("position", "normal", "map1").
  const findSourceBySubstring = (sub) => {
    const needle = sub.toLowerCase();
    for (const src of sources.values()) {
      if (src.id.toLowerCase().includes(needle)) return src;
    }
    return null;
  };
  const fallbackPos = findSourceBySubstring('position');
  const fallbackNorm = findSourceBySubstring('normal');
  const fallbackUV = findSourceBySubstring('map1');

  const primitives = [];

  for (const child of meshElem.children) {
    if (child.name !== 'polylist' && child.name !== 'triangles') continue;
    const materialSymbol = child.attrs.material ?? '';
    const inputs = child.childrenNamed('input');
    let maxOffset = -1;
    let posOffset = -1,
      normOffset = -1,
      uvOffset = -1;
    let posSource = null,
      normSource = null,
      uvSource = null;

    for (const inp of inputs) {
      const semantic = (inp.attrs.semantic ?? '').toUpperCase();
      const offset = Number.parseInt(inp.attrs.offset ?? '0', 10) || 0;
      const ref = stripHash(inp.attrs.source ?? '');
      if (offset > maxOffset) maxOffset = offset;

      if (semantic === 'VERTEX') {
        const vSem = verticesIdMap.get(ref);
        if (vSem) {
          if (vSem.has('POSITION')) {
            posOffset = offset;
            posSource = sources.get(vSem.get('POSITION')) ?? null;
          }
          if (vSem.has('NORMAL') && normOffset < 0) {
            normOffset = offset;
            normSource = sources.get(vSem.get('NORMAL')) ?? null;
          }
          if (vSem.has('TEXCOORD') && uvOffset < 0) {
            uvOffset = offset;
            uvSource = sources.get(vSem.get('TEXCOORD')) ?? null;
          }
        } else if (sources.has(ref)) {
          posOffset = offset;
          posSource = sources.get(ref);
        }
      } else if (semantic === 'POSITION') {
        posOffset = offset;
        posSource = sources.get(ref) ?? null;
      } else if (semantic === 'NORMAL') {
        normOffset = offset;
        normSource = sources.get(ref) ?? null;
      } else if (semantic === 'TEXCOORD') {
        const src = sources.get(ref) ?? null;
        // Prefer "map1" when multiple TEXCOORD inputs exist; otherwise first TEXCOORD.
        if (uvOffset < 0 || (src && src.id.toLowerCase().includes('map1'))) {
          uvOffset = offset;
          uvSource = src;
        }
      }
    }

    posSource ??= fallbackPos;
    if (normOffset >= 0) normSource ??= fallbackNorm;
    if (uvOffset >= 0) uvSource ??= fallbackUV;
    if (!posSource || maxOffset < 0) continue;

    const indexStride = maxOffset + 1;
    const pElem = child.child('p');
    if (!pElem) continue;
    const pIndices = parseIntList(pElem.text);
    if (!pIndices.length) continue;

    // Build triangle corner index list (each entry is a byte/slot start in pIndices).
    const triCorners = [];
    if (child.name === 'polylist') {
      const vcountElem = child.child('vcount');
      if (!vcountElem) continue;
      const vcounts = parseIntList(vcountElem.text);
      let cursor = 0;
      for (let poly = 0; poly < vcounts.length; poly++) {
        const n = vcounts[poly];
        if (cursor + n * indexStride > pIndices.length) break;
        if (n >= 3) {
          const v0 = cursor;
          for (let k = 2; k < n; k++) {
            triCorners.push(v0, cursor + (k - 1) * indexStride, cursor + k * indexStride);
          }
        }
        cursor += n * indexStride;
      }
    } else {
      const totalVerts = Math.floor(pIndices.length / indexStride);
      const triVerts = totalVerts - (totalVerts % 3);
      for (let v = 0; v < triVerts; v++) triCorners.push(v * indexStride);
    }

    if (!triCorners.length) continue;

    // Deduplicate (posIdx, normIdx, uvIdx) into interleaved [px,py,pz, nx,ny,nz, u,v].
    const posData = posSource.data,
      posStride = posSource.stride;
    const normData = normSource?.data ?? null,
      normStride = normSource?.stride ?? 3;
    const uvData = uvSource?.data ?? null,
      uvStride = uvSource?.stride ?? 2;

    const dedupMap = new Map();
    const verts = [];
    const indices = new Uint32Array(triCorners.length);

    for (let i = 0; i < triCorners.length; i++) {
      const base = triCorners[i];
      const pi = posOffset >= 0 ? pIndices[base + posOffset] : -1;
      const ni = normOffset >= 0 ? pIndices[base + normOffset] : -1;
      const ti = uvOffset >= 0 ? pIndices[base + uvOffset] : -1;
      const key = `${pi}/${ni}/${ti}`;
      let vIdx = dedupMap.get(key);
      if (vIdx === undefined) {
        vIdx = verts.length / 8;
        dedupMap.set(key, vIdx);
        const pb = pi >= 0 ? pi * posStride : -1;
        const px = pb >= 0 ? (posData[pb] ?? 0) : 0;
        const py = pb >= 0 ? (posData[pb + 1] ?? 0) : 0;
        const pz = pb >= 0 ? (posData[pb + 2] ?? 0) : 0;

        let nx = 0,
          ny = 0,
          nz = 0;
        if (normData && ni >= 0) {
          const nb = ni * normStride;
          nx = normData[nb] ?? 0;
          ny = normData[nb + 1] ?? 0;
          nz = normData[nb + 2] ?? 0;
        }

        // Preserve COLLADA UVs verbatim (no 1 - v flip).
        let u = 0,
          v = 0;
        if (uvData && ti >= 0) {
          const tb = ti * uvStride;
          u = uvData[tb] ?? 0;
          v = uvData[tb + 1] ?? 0;
        }
        verts.push(px, py, pz, nx, ny, nz, u, v);
      }
      indices[i] = vIdx;
    }

    primitives.push({
      materialSymbol,
      fvf: KXS_FVF_XYZ_NORMAL_TEX1,
      hasNormal: Boolean(normData && normOffset >= 0),
      hasTexcoord: Boolean(uvData && uvOffset >= 0),
      vertices: Float32Array.from(verts),
      indices,
      vertexCount: verts.length / 8,
      triangleCount: indices.length / 3,
    });
  }

  return { id, name, primitives };
}

function parseLibraryGeometries(root) {
  const geometries = new Map();
  for (const lib of root.childrenNamed('library_geometries')) {
    for (const geom of lib.childrenNamed('geometry')) {
      const parsed = parseGeometryMesh(geom);
      if (parsed.id) geometries.set(parsed.id, parsed);
    }
  }
  return geometries;
}

function parseLibraryCameras(root) {
  const cameras = new Map();
  for (const lib of root.childrenNamed('library_cameras')) {
    for (const cam of lib.childrenNamed('camera')) {
      const id = cam.attrs.id ?? '';
      if (!id) continue;
      const name = cam.attrs.name ?? id;
      const common = cam.child('optics')?.child('technique_common');
      const persp = common?.child('perspective');
      const ortho = common?.child('orthographic');

      const readNum = (parent, tag, fallback) => {
        const el = parent?.child(tag);
        if (!el) return fallback;
        const v = Number.parseFloat(el.text.trim());
        return Number.isFinite(v) ? v : fallback;
      };

      if (persp) {
        const xfovDeg = readNum(persp, 'xfov', 0);
        const yfovDeg = readNum(persp, 'yfov', xfovDeg > 0 ? 0 : 36);
        const rawNear = readNum(persp, 'znear', 1.0);
        const zfar = readNum(persp, 'zfar', 1000.0);
        const aspectRatio = readNum(persp, 'aspect_ratio', 0);
        cameras.set(id, {
          id,
          name,
          projection: 'perspective',
          xfov: degToRad(xfovDeg),
          yfov: degToRad(yfovDeg),
          aspectRatio,
          // Clamp znear to >= 1.0 to match native D3D projection behavior.
          znear: Math.max(rawNear, 1.0),
          zfar,
        });
      } else if (ortho) {
        const rawNear = readNum(ortho, 'znear', 1.0);
        cameras.set(id, {
          id,
          name,
          projection: 'orthographic',
          xmag: readNum(ortho, 'xmag', 1),
          ymag: readNum(ortho, 'ymag', 1),
          aspectRatio: readNum(ortho, 'aspect_ratio', 0),
          znear: Math.max(rawNear, 1.0),
          zfar: readNum(ortho, 'zfar', 1000.0),
        });
      } else {
        cameras.set(id, {
          id,
          name,
          projection: 'perspective',
          xfov: 0,
          yfov: degToRad(36),
          aspectRatio: 0,
          znear: 1.0,
          zfar: 1000.0,
        });
      }
    }
  }
  return cameras;
}

function parseLibraryLights(root) {
  const lights = new Map();
  for (const lib of root.childrenNamed('library_lights')) {
    for (const light of lib.childrenNamed('light')) {
      const id = light.attrs.id ?? '';
      if (!id) continue;
      const name = light.attrs.name ?? id;
      const common = light.child('technique_common');
      if (!common) continue;

      const readNum = (parent, tag, fallback) => {
        const el = parent?.child(tag);
        if (!el) return fallback;
        const v = Number.parseFloat(el.text.trim());
        return Number.isFinite(v) ? v : fallback;
      };
      const readRGB = (parent) => {
        const el = parent?.child('color');
        if (!el) return [1, 1, 1, 1];
        const vals = parseFloatList(el.text);
        return [vals[0] ?? 1, vals[1] ?? 1, vals[2] ?? 1, 1];
      };

      const ambient = common.child('ambient');
      const directional = common.child('directional');
      const point = common.child('point');
      const spot = common.child('spot');

      if (ambient) {
        lights.set(id, { id, name, type: 1, kind: 'ambient', color: readRGB(ambient) });
      } else if (directional) {
        lights.set(id, { id, name, type: 2, kind: 'directional', color: readRGB(directional) });
      } else if (point) {
        lights.set(id, {
          id,
          name,
          type: 3,
          kind: 'point',
          color: readRGB(point),
          constantAttenuation: readNum(point, 'constant_attenuation', 1.0),
          linearAttenuation: readNum(point, 'linear_attenuation', 0.0),
          quadraticAttenuation: readNum(point, 'quadratic_attenuation', 0.0),
          range: 10000.0,
        });
      } else if (spot) {
        const falloffAngleDeg = readNum(spot, 'falloff_angle', 45.0);
        const phi = degToRad(falloffAngleDeg);
        lights.set(id, {
          id,
          name,
          type: 4,
          kind: 'spot',
          color: readRGB(spot),
          constantAttenuation: readNum(spot, 'constant_attenuation', 1.0),
          linearAttenuation: readNum(spot, 'linear_attenuation', 0.0),
          quadraticAttenuation: readNum(spot, 'quadratic_attenuation', 0.0),
          falloffAngleDeg,
          phi,
          theta: phi,
          falloffExponent: readNum(spot, 'falloff_exponent', 0.0),
          range: 10000.0,
        });
      }
    }
  }
  return lights;
}

function parseNodeElement(nodeElem) {
  const id = nodeElem.attrs.id ?? '';
  const name = nodeElem.attrs.name ?? id;
  const sid = nodeElem.attrs.sid ?? '';

  const transforms = [];
  const geometryInstances = [];
  const cameraInstances = [];
  const lightInstances = [];
  const children = [];

  for (const child of nodeElem.children) {
    if (child.name === 'translate') {
      const vals = parseFloatList(child.text);
      transforms.push({
        type: 'translate',
        sid: child.attrs.sid ?? 'translate',
        values: [vals[0] ?? 0, vals[1] ?? 0, vals[2] ?? 0],
      });
    } else if (child.name === 'rotate') {
      const vals = parseFloatList(child.text);
      transforms.push({
        type: 'rotate',
        sid: child.attrs.sid ?? 'rotate',
        axis: [vals[0] ?? 0, vals[1] ?? 0, vals[2] ?? 1],
        angleDeg: vals[3] ?? 0,
      });
    } else if (child.name === 'scale') {
      const vals = parseFloatList(child.text);
      transforms.push({
        type: 'scale',
        sid: child.attrs.sid ?? 'scale',
        values: [vals[0] ?? 1, vals[1] ?? 1, vals[2] ?? 1],
      });
    } else if (child.name === 'matrix') {
      const vals = parseFloatList(child.text);
      if (vals.length >= 16) {
        transforms.push({
          type: 'matrix',
          sid: child.attrs.sid ?? 'matrix',
          values: Array.from(vals.subarray(0, 16)),
        });
      }
    } else if (child.name === 'lookat') {
      const vals = parseFloatList(child.text);
      if (vals.length >= 9) {
        transforms.push({
          type: 'lookat',
          sid: child.attrs.sid ?? 'lookat',
          eye: [vals[0], vals[1], vals[2]],
          at: [vals[3], vals[4], vals[5]],
          up: [vals[6], vals[7], vals[8]],
        });
      }
    } else if (child.name === 'instance_geometry') {
      const geometryId = stripHash(child.attrs.url ?? '');
      const materialBindings = new Map();
      const tech = child.child('bind_material')?.child('technique_common');
      if (tech) {
        for (const instMat of tech.childrenNamed('instance_material')) {
          const symbol = instMat.attrs.symbol ?? '';
          const target = stripHash(instMat.attrs.target ?? '');
          if (symbol && target) materialBindings.set(symbol, target);
        }
      }
      if (geometryId) geometryInstances.push({ geometryId, materialBindings });
    } else if (child.name === 'instance_camera') {
      const cameraId = stripHash(child.attrs.url ?? '');
      if (cameraId) cameraInstances.push({ cameraId });
    } else if (child.name === 'instance_light') {
      const lightId = stripHash(child.attrs.url ?? '');
      if (lightId) lightInstances.push({ lightId });
    } else if (child.name === 'node') {
      children.push(parseNodeElement(child));
    }
  }

  const shaderName = readDynamicAttribute(nodeElem, 'Shader') ?? '';
  const modelAttr = readDynamicAttribute(nodeElem, 'Model') ?? '';
  const visibleAttr = readDynamicAttribute(nodeElem, 'Visible');
  const alphaAttr = readDynamicAttribute(nodeElem, 'Alpha');

  return {
    id,
    name,
    sid,
    transforms,
    geometryInstances,
    cameraInstances,
    lightInstances,
    shaderName,
    modelRef: modelAttr,
    visible: visibleAttr !== null ? parseBoolAttr(visibleAttr, true) : true,
    isAlphaPass: alphaAttr !== null ? parseBoolAttr(alphaAttr, false) : false,
    children,
  };
}

function parseLibraryVisualScenes(root) {
  const visualScenes = new Map();
  let defaultSceneId = '';
  const sceneElem = root.child('scene')?.child('instance_visual_scene');
  if (sceneElem) defaultSceneId = stripHash(sceneElem.attrs.url ?? '');

  for (const lib of root.childrenNamed('library_visual_scenes')) {
    for (const vs of lib.childrenNamed('visual_scene')) {
      const id = vs.attrs.id ?? '';
      const name = vs.attrs.name ?? id;
      const nodes = vs.childrenNamed('node').map(parseNodeElement);
      const scene = {
        id,
        name,
        topNodeName: `@-TOPNODE-${name || id || 'scene'}`,
        nodes,
      };
      if (id) visualScenes.set(id, scene);
      if (!defaultSceneId && id) defaultSceneId = id;
    }
  }
  return { visualScenes, defaultSceneId };
}

function parseAnimationElement(animElem, outChannels) {
  const sources = new Map();
  const samplers = new Map();

  for (const src of animElem.childrenNamed('source')) {
    const id = src.attrs.id ?? '';
    if (!id) continue;
    const floatArray = src.child('float_array');
    const nameArray = src.child('Name_array') ?? src.child('IDREF_array');
    const accessor = src.child('technique_common')?.child('accessor');
    const stride = Number.parseInt(accessor?.attrs.stride ?? '1', 10) || 1;
    if (floatArray) {
      sources.set(id, { kind: 'float', data: parseFloatList(floatArray.text), stride });
    } else if (nameArray) {
      sources.set(id, { kind: 'name', data: parseStringList(nameArray.text), stride });
    }
  }

  for (const samp of animElem.childrenNamed('sampler')) {
    const id = samp.attrs.id ?? '';
    if (!id) continue;
    let inputSrc = null,
      outputSrc = null,
      interpSrc = null,
      inTanSrc = null,
      outTanSrc = null;
    for (const inp of samp.childrenNamed('input')) {
      const sem = (inp.attrs.semantic ?? '').toUpperCase();
      const ref = stripHash(inp.attrs.source ?? '');
      const src = sources.get(ref) ?? null;
      if (sem === 'INPUT') inputSrc = src;
      else if (sem === 'OUTPUT') outputSrc = src;
      else if (sem === 'INTERPOLATION') interpSrc = src;
      else if (sem === 'IN_TANGENT') inTanSrc = src;
      else if (sem === 'OUT_TANGENT') outTanSrc = src;
    }
    if (inputSrc && outputSrc) {
      samplers.set(id, {
        id,
        input: inputSrc.data,
        output: outputSrc.data,
        stride: outputSrc.stride || 1,
        interpolation: interpSrc?.data ?? null,
        inTangent: inTanSrc?.data ?? null,
        outTangent: outTanSrc?.data ?? null,
      });
    }
  }

  for (const ch of animElem.childrenNamed('channel')) {
    const samplerId = stripHash(ch.attrs.source ?? '');
    const target = ch.attrs.target ?? '';
    const sampler = samplers.get(samplerId);
    if (!sampler || !target) continue;

    const slash = target.indexOf('/');
    const targetId = slash >= 0 ? target.slice(0, slash) : target;
    const propertyPath = slash >= 0 ? target.slice(slash + 1) : '';
    const dot = samplerId.indexOf('.');
    const samplerTargetName = dot > 0 ? samplerId.slice(0, dot) : '';

    outChannels.push({
      samplerId,
      target,
      targetId,
      samplerTargetName,
      propertyPath,
      sampler,
    });
  }

  for (const nested of animElem.childrenNamed('animation')) {
    parseAnimationElement(nested, outChannels);
  }
}

function parseLibraryAnimations(root) {
  const channels = [];
  for (const lib of root.childrenNamed('library_animations')) {
    for (const anim of lib.childrenNamed('animation')) {
      parseAnimationElement(anim, channels);
    }
  }
  return channels;
}

export function parseColladaXML(xmlText, { modelName = '' } = {}) {
  const root = parseColladaDOM(xmlText);
  if (root.name !== 'COLLADA') {
    throw new Error(`Expected <COLLADA> root element, got <${root.name}>`);
  }

  const upAxis = root.child('asset')?.child('up_axis')?.text.trim() || 'Y_UP';
  const images = parseLibraryImages(root);
  const effects = parseLibraryEffects(root, images);
  const materials = parseLibraryMaterials(root);
  const geometries = parseLibraryGeometries(root);
  const cameras = parseLibraryCameras(root);
  const lights = parseLibraryLights(root);
  const { visualScenes, defaultSceneId } = parseLibraryVisualScenes(root);
  const animations = parseLibraryAnimations(root);
  const activeVisualScene =
    visualScenes.get(defaultSceneId) ?? [...visualScenes.values()][0] ?? null;

  return {
    modelName: modelName || activeVisualScene?.name || 'scene',
    upAxis,
    images,
    effects,
    materials,
    geometries,
    cameras,
    lights,
    visualScenes,
    defaultSceneId,
    activeVisualScene,
    animations,
  };
}

// Inspect KXS container bytes and return raw UTF-8 COLLADA XML text.
export async function decompressKXS(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length < 4) throw new Error('KXS data is truncated');

  // Lowercase "kxs\0": zlib-compressed COLLADA 1.4.1 XML.
  if (data[0] === 0x6b && data[1] === 0x78 && data[2] === 0x73 && data[3] === 0x00) {
    if (data.length < 12) throw new Error('KXS header is truncated');
    const bin = new Binary(data, 'KXS');
    const uncompressedSize = bin.u32(4);
    const compressedSize = bin.u32(8);
    if (compressedSize === 0 || 12 + compressedSize > data.length) {
      throw new Error(`KXS compressed payload out of bounds (${compressedSize} bytes)`);
    }
    const inflated = await inflate(bin.range(12, compressedSize), uncompressedSize);
    return new TextDecoder('utf-8').decode(inflated);
  }

  // Uppercase "KXS\0": binary prototype container unsupported by this runtime.
  if (data[0] === 0x4b && data[1] === 0x58 && data[2] === 0x53 && data[3] === 0x00) {
    throw new UnsupportedKXSFormatError('Binary KXS container format is not supported');
  }

  // Plain XML (.dae) input.
  const text = new TextDecoder('utf-8').decode(data);
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<COLLADA')) {
    return text;
  }
  throw new Error('Unrecognized KXS/COLLADA header');
}

export async function parseKXS(bytes, options = {}) {
  const xmlText = await decompressKXS(bytes);
  return parseColladaXML(xmlText, options);
}
