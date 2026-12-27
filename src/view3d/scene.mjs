// SPDX-License-Identifier: MPL-2.0
// CPU-side 3D scene graph, camera/light coupling, animation clock, overrides, and checkpoints.
import {
  mat4Identity,
  mat4Copy,
  mat4Mul,
  mat4Translation,
  mat4RotationAxisAngle,
  mat4Scaling,
  mat4FromRowMajor,
  mat4FromTRS,
  quatIdentity,
  quatMul,
  quatNormalize,
  rotateVec3ByQuat,
  normalizeVec3,
  decomposeMat4,
  lookAtRH,
  perspectiveFovRH,
  perspectiveFovXYRH,
  orthoRH,
  degToRad,
  evalAnimCurve,
} from './math.mjs';
import { buildShaderTypeKey, selectShaderGroup, DEFAULT_COMMON_SHADER } from './shd.mjs';

export const VIEW3D_STATE_BLOCK_SIZE = 0x824;
const VIEW3D_STATE_MAX_OVERRIDES = 32;
const VIEW3D_STATE_NAME_LEN = 32;

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function unpackColorAABBGGRR(word) {
  const u = word >>> 0;
  return [
    (u & 0xff) / 255,
    ((u >>> 8) & 0xff) / 255,
    ((u >>> 16) & 0xff) / 255,
    ((u >>> 24) & 0xff) / 255,
  ];
}

export function packColorAABBGGRR(rgba) {
  const r = clampByte((rgba[0] ?? 1) * 255);
  const g = clampByte((rgba[1] ?? 1) * 255);
  const b = clampByte((rgba[2] ?? 1) * 255);
  const a = clampByte((rgba[3] ?? 1) * 255);
  return (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;
}

export function unpackFogColorD3D(word) {
  const u = word >>> 0;
  return [((u >>> 16) & 0xff) / 255, ((u >>> 8) & 0xff) / 255, (u & 0xff) / 255];
}

function writeFixedASCII(target, offset, maxLen, text) {
  target.fill(0, offset, offset + maxLen);
  if (!text) return;
  const limit = Math.min(maxLen - 1, text.length);
  for (let i = 0; i < limit; i++) {
    target[offset + i] = text.charCodeAt(i) & 0xff;
  }
}

function readFixedASCII(bytes, offset, maxLen) {
  let end = offset;
  const limit = Math.min(bytes.length, offset + maxLen);
  while (end < limit && bytes[end] !== 0) end++;
  let out = '';
  for (let i = offset; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

function normalizeTextureStem(name) {
  if (!name) return '';
  const sep = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  const base = sep >= 0 ? name.slice(sep + 1) : name;
  const dot = base.lastIndexOf('.');
  return (dot > 0 ? base.slice(0, dot) : base).toLowerCase();
}

function createAnimTrackState() {
  return {
    playing: false,
    startClock: 0,
    endClock: 0,
    seekOffset: 0,
    finished: false,
  };
}

function cloneTransformEntry(entry) {
  if (entry.type === 'translate' || entry.type === 'scale') {
    return { type: entry.type, sid: entry.sid, values: entry.values.slice() };
  }
  if (entry.type === 'rotate') {
    return {
      type: 'rotate',
      sid: entry.sid,
      axis: entry.axis.slice(),
      angleDeg: entry.angleDeg,
    };
  }
  if (entry.type === 'matrix') {
    return { type: 'matrix', sid: entry.sid, values: entry.values.slice() };
  }
  if (entry.type === 'lookat') {
    return {
      type: 'lookat',
      sid: entry.sid,
      eye: entry.eye.slice(),
      at: entry.at.slice(),
      up: entry.up.slice(),
    };
  }
  return { ...entry };
}

function buildLookatLocalMatrix(out, eye, at, up) {
  let zx = eye[0] - at[0],
    zy = eye[1] - at[1],
    zz = eye[2] - at[2];
  const zlen = Math.hypot(zx, zy, zz) || 1;
  zx /= zlen;
  zy /= zlen;
  zz /= zlen;
  let xx = up[1] * zz - up[2] * zy,
    xy = up[2] * zx - up[0] * zz,
    xz = up[0] * zy - up[1] * zx;
  const xlen = Math.hypot(xx, xy, xz) || 1;
  xx /= xlen;
  xy /= xlen;
  xz /= xlen;
  const yx = zy * xz - zz * xy,
    yy = zz * xx - zx * xz,
    yz = zx * xy - zy * xx;
  out[0] = xx;
  out[1] = xy;
  out[2] = xz;
  out[3] = 0;
  out[4] = yx;
  out[5] = yy;
  out[6] = yz;
  out[7] = 0;
  out[8] = zx;
  out[9] = zy;
  out[10] = zz;
  out[11] = 0;
  out[12] = eye[0];
  out[13] = eye[1];
  out[14] = eye[2];
  out[15] = 1;
  return out;
}

export class View3DMaterial {
  constructor(modelName, materialAsset, effectAsset) {
    this.modelName = modelName;
    this.id = materialAsset.id;
    this.name = materialAsset.name;
    this.shaderName = materialAsset.shaderName || 'Common';
    this.shaderOverride = '';
    this.isAlphaPass = Boolean(materialAsset.isAlphaPass);
    this.hasEffect = Boolean(effectAsset);

    const src = effectAsset ?? materialAsset;
    this.emission = src.emission.slice();
    this.ambient = src.ambient.slice();
    this.diffuse = src.diffuse.slice();
    this.specular = src.specular.slice();
    this.shininess = src.shininess ?? 40.0;
    this.reflectivity = src.reflectivity ?? 0.0;
    this.transparency = src.transparency ?? 1.0;
    this.textures = effectAsset ? effectAsset.textures.map((t) => ({ ...t })) : [];
  }
}

export class View3DNode {
  constructor(modelName, nodeAsset, parent = null) {
    this.modelName = modelName;
    this.id = nodeAsset.id;
    this.name = nodeAsset.name;
    this.sid = nodeAsset.sid || '';
    this.parent = parent;
    this.children = [];

    this.baseTransforms = nodeAsset.transforms.map(cloneTransformEntry);
    this.currentTransforms = nodeAsset.transforms.map(cloneTransformEntry);
    this.shaderName = nodeAsset.shaderName || '';
    this.shaderOverride = '';
    this.visible = nodeAsset.visible !== false;
    this.baseVisible = this.visible;
    this.isAlphaPass = Boolean(nodeAsset.isAlphaPass);

    // Instances attached to this node
    this.geometries = [];
    this.cameras = [];
    this.lights = [];

    // Animation state for transform channels on this node
    this.animChannels = [];
    this.animState = createAnimTrackState();

    // Node offset transform (Slot 560)
    this.offset = null; // { pos: Float32Array(4), scale: Float32Array(4), quat: Float32Array(4) }

    // Computed matrices & decomposed world transform
    this.localMatrix = mat4Identity();
    this.worldMatrix = mat4Identity();
    this.worldPos = new Float32Array(3);
    this.worldScale = new Float32Array([1, 1, 1]);
    this.worldQuat = quatIdentity();
    this.dirty = true;
  }

  get key() {
    return `${this.modelName.toLowerCase()}:${this.name.toLowerCase()}`;
  }

  hasAnimations() {
    return this.animChannels.length > 0;
  }

  setOffset(pos, scale, quat) {
    this.offset = {
      pos: Float32Array.from([pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0, pos[3] ?? 0]),
      scale: Float32Array.from([scale[0] ?? 1, scale[1] ?? 1, scale[2] ?? 1, scale[3] ?? 1]),
      quat: quatNormalize(new Float32Array(4), [
        quat[0] ?? 0,
        quat[1] ?? 0,
        quat[2] ?? 0,
        quat[3] ?? 1,
      ]),
    };
    this.dirty = true;
  }

  playAnimation(clockTicks, durationTicks) {
    const start = clockTicks >>> 0;
    const dur = durationTicks | 0;
    if (dur !== 0) {
      this.animState.playing = true;
      this.animState.startClock = start;
      this.animState.endClock = (start + dur) >>> 0;
      this.animState.seekOffset = 0;
      this.animState.finished = false;
      for (const cam of this.cameras) {
        if (cam.animChannels.length) {
          cam.animState.playing = true;
          cam.animState.startClock = start;
          cam.animState.endClock = (start + dur) >>> 0;
          cam.animState.seekOffset = 0;
          cam.animState.finished = false;
        }
      }
    } else {
      this.animState.playing = false;
      for (const cam of this.cameras) cam.animState.playing = false;
    }
    this.dirty = true;
    for (const child of this.children) child.playAnimation(clockTicks, durationTicks);
  }

  seekAnimation(clockTicks, offsetTicks) {
    const now = clockTicks >>> 0;
    const seek = offsetTicks | 0;
    const applySeek = (state) => {
      const span = (state.endClock - state.startClock) | 0;
      state.startClock = now;
      state.endClock = (now + span) >>> 0;
      state.seekOffset = seek;
      state.finished = false;
    };
    applySeek(this.animState);
    for (const cam of this.cameras) {
      if (cam.animChannels.length) applySeek(cam.animState);
    }
    this.dirty = true;
    for (const child of this.children) child.seekAnimation(clockTicks, offsetTicks);
  }

  isAnimationPlaying() {
    if (this.animState.playing && this.animChannels.length && !this.animState.finished) return true;
    for (const cam of this.cameras) {
      if (cam.animState.playing && cam.animChannels.length && !cam.animState.finished) return true;
    }
    for (const child of this.children) {
      if (child.isAnimationPlaying()) return true;
    }
    return false;
  }

  getAnimationElapsed(clockTicks) {
    return (this.animState.seekOffset - this.animState.startClock + (clockTicks >>> 0)) >>> 0;
  }

  needsRedraw() {
    if (this.dirty || this.animState.playing) return true;
    for (const cam of this.cameras) {
      if (cam.animState.playing) return true;
    }
    for (const child of this.children) {
      if (child.needsRedraw()) return true;
    }
    return false;
  }
}

function evalNormalizedProgress(state, clockTicks) {
  const now = clockTicks >>> 0;
  const start = state.startClock >>> 0;
  let elapsed = 0;
  if (now >= start) {
    elapsed = now - start + state.seekOffset;
    if (elapsed < 0) elapsed = 0;
  }
  const span = (state.endClock - state.startClock) | 0;
  if (span <= 0) return 0;
  return elapsed / span;
}

function applyNodeChannelValue(node, channel, values) {
  const prop = channel.propertyPath;
  if (!prop) return;
  const dot = prop.indexOf('.');
  const targetSid = dot >= 0 ? prop.slice(0, dot) : prop;
  const member = dot >= 0 ? prop.slice(dot + 1).toUpperCase() : '';

  if (targetSid.toLowerCase() === 'visibility') {
    node.visible = (values[0] ?? 0) >= 0.5;
    return;
  }

  let entry = node.currentTransforms.find((t) => t.sid === targetSid);
  if (!entry) {
    const lowerSid = targetSid.toLowerCase();
    entry = node.currentTransforms.find(
      (t) => t.sid.toLowerCase() === lowerSid || t.type === lowerSid,
    );
  }
  if (!entry) return;

  if (entry.type === 'translate' || entry.type === 'scale') {
    if (member === 'X') entry.values[0] = values[0] ?? entry.values[0];
    else if (member === 'Y') entry.values[1] = values[0] ?? entry.values[1];
    else if (member === 'Z') entry.values[2] = values[0] ?? entry.values[2];
    else if (values.length >= 3) {
      entry.values[0] = values[0];
      entry.values[1] = values[1];
      entry.values[2] = values[2];
    }
  } else if (entry.type === 'rotate') {
    if (member === 'ANGLE' || !member) {
      entry.angleDeg = values[0] ?? entry.angleDeg;
    }
  } else if (entry.type === 'matrix' && values.length >= 16) {
    for (let i = 0; i < 16; i++) entry.values[i] = values[i];
  }
}

function applyCameraChannelValue(camInstance, channel, values) {
  const prop = channel.propertyPath.toLowerCase();
  const v = values[0];
  if (!Number.isFinite(v)) return;
  if (prop === 'yfov' || prop.endsWith('.yfov')) camInstance.yfov = degToRad(v);
  else if (prop === 'xfov' || prop.endsWith('.xfov')) camInstance.xfov = degToRad(v);
  else if (prop === 'znear') camInstance.znear = Math.max(v, 1.0);
  else if (prop === 'zfar') camInstance.zfar = v;
}

function evaluateNodeLocalMatrix(node) {
  const local = mat4Identity(node.localMatrix);
  const step = new Float32Array(16);
  const temp = new Float32Array(16);

  for (const t of node.currentTransforms) {
    if (t.type === 'translate') {
      mat4Translation(step, t.values[0], t.values[1], t.values[2]);
    } else if (t.type === 'rotate') {
      mat4RotationAxisAngle(step, t.axis[0], t.axis[1], t.axis[2], degToRad(t.angleDeg));
    } else if (t.type === 'scale') {
      mat4Scaling(step, t.values[0], t.values[1], t.values[2]);
    } else if (t.type === 'matrix') {
      mat4FromRowMajor(step, t.values);
    } else if (t.type === 'lookat') {
      buildLookatLocalMatrix(step, t.eye, t.at, t.up);
    } else {
      continue;
    }
    mat4Mul(temp, local, step);
    mat4Copy(local, temp);
  }

  if (node.offset) {
    const lPos = new Float32Array(3);
    const lScale = new Float32Array(3);
    const lQuat = new Float32Array(4);
    decomposeMat4(local, lPos, lScale, lQuat);

    // Rotate offset position by the node's local orientation quaternion so camera/node
    // offsets (e.g. camera quake) move in local axes rather than unrotated parent axes.
    const rotatedOffsetPos = rotateVec3ByQuat(new Float32Array(3), node.offset.pos, lQuat);
    lPos[0] += rotatedOffsetPos[0];
    lPos[1] += rotatedOffsetPos[1];
    lPos[2] += rotatedOffsetPos[2];
    lScale[0] *= node.offset.scale[0];
    lScale[1] *= node.offset.scale[1];
    lScale[2] *= node.offset.scale[2];
    const combinedQuat = quatMul(new Float32Array(4), lQuat, node.offset.quat);
    quatNormalize(combinedQuat, combinedQuat);
    mat4FromTRS(local, lPos, combinedQuat, lScale);
  }

  return local;
}

export class View3DScene {
  constructor() {
    this.rootNode = null;
    this.rootModelName = '';
    this.baseModelPath = null;
    this.flag = 0;
    this.sceneDirty = true;

    // Asset & live registries
    this.models = new Map(); // lowerModelName -> { modelName, path, asset, topNode }
    this.materials = new Map(); // "lowerModel:lowerMat" -> View3DMaterial
    this.materialsById = new Map(); // "lowerModel:lowerId" -> View3DMaterial
    this.cameras = new Map(); // lowerCamNodeName -> View3DNode
    this.activeCameraName = '';
    this.activeCameraNode = null;

    // Shader & texture caches (CPU-authoritative)
    this.shaders = new Map(); // lowerShaderName -> parsed SHD descriptor
    this.textures = new Map(); // lowerStem -> { key, width, height, rgba, version }
    this.textureVersionCounter = 1;

    // Dynamic state & overrides
    this.tltsTexName = null; // raw name for Slot 575 save
    this.tltsTexKey = null; // normalized key into this.textures
    this.shaderOverrideMap = new Map(); // lower "model:name" -> shaderName (ordered for Slot 575)
    this.fogColorWord = 0;
    this.fogColorFloat4 = [0, 0, 0, 0];
    this.fogStart = 0;
    this.fogEnd = 1000;

    // Operation log for deterministic checkpoint restoration
    this.attachedModels = [];
    this.deletedNodes = [];
    this.reparentOps = [];
  }

  registerShader(name, parsedShader) {
    if (!name || !parsedShader) return;
    this.shaders.set(name.toLowerCase(), parsedShader);
    this.sceneDirty = true;
  }

  getShader(name) {
    if (!name) return DEFAULT_COMMON_SHADER;
    return this.shaders.get(name.toLowerCase()) ?? DEFAULT_COMMON_SHADER;
  }

  registerTexture(nameOrKey, bitmap) {
    const key = normalizeTextureStem(nameOrKey);
    if (!key || !bitmap) return null;
    const entry = {
      key,
      width: bitmap.width,
      height: bitmap.height,
      rgba: bitmap.rgba,
      version: this.textureVersionCounter++,
    };
    this.textures.set(key, entry);
    this.sceneDirty = true;
    return entry;
  }

  getTexture(key) {
    if (!key) return null;
    return this.textures.get(key.toLowerCase()) ?? null;
  }

  // Split "model:target" spec; default missing model prefix to scene root model name.
  splitTargetSpec(spec) {
    if (typeof spec !== 'string') return null;
    const trimmed = spec.trim();
    if (!trimmed) return null;
    const colon = trimmed.indexOf(':');
    if (colon >= 0) {
      return {
        modelName: trimmed.slice(0, colon),
        targetName: trimmed.slice(colon + 1),
      };
    }
    return {
      modelName: this.rootModelName,
      targetName: trimmed,
    };
  }

  loadBaseScene(asset, modelPath = '') {
    this.rootNode = null;
    this.models.clear();
    this.materials.clear();
    this.materialsById.clear();
    this.cameras.clear();
    this.activeCameraName = '';
    this.activeCameraNode = null;
    this.shaderOverrideMap.clear();
    this.tltsTexName = null;
    this.tltsTexKey = null;
    this.attachedModels = [];
    this.deletedNodes = [];
    this.reparentOps = [];

    const modelName = asset.modelName || asset.activeVisualScene?.name || 'scene';
    this.rootModelName = modelName;
    this.baseModelPath = modelPath || modelName;

    const topNode = this.#instantiateAsset(asset, modelName, null);
    this.rootNode = topNode;
    this.models.set(modelName.toLowerCase(), {
      modelName,
      path: this.baseModelPath,
      asset,
      topNode,
    });
    this.sceneDirty = true;
    this.update(0, true);
    return topNode;
  }

  attachModel(asset, targetNodeSpec, attachFlags = 0, modelPath = '') {
    if (!this.rootNode) {
      return this.loadBaseScene(asset, modelPath);
    }
    const modelName = asset.modelName || asset.activeVisualScene?.name || `sub_${this.models.size}`;
    let parent = this.rootNode;
    if (targetNodeSpec) {
      const parsed = this.splitTargetSpec(targetNodeSpec);
      if (parsed) {
        const found = this.findNode(parsed.modelName, parsed.targetName);
        if (found) parent = found;
      }
    }
    const topNode = this.#instantiateAsset(asset, modelName, parent);
    parent.children.push(topNode);
    this.models.set(modelName.toLowerCase(), {
      modelName,
      path: modelPath || modelName,
      asset,
      topNode,
    });
    this.attachedModels.push({
      targetNode: targetNodeSpec || '',
      path: modelPath || modelName,
      flags: attachFlags >>> 0,
    });
    this.sceneDirty = true;
    this.update(0, true);
    return topNode;
  }

  #instantiateAsset(asset, modelName, parent) {
    const lowerModel = modelName.toLowerCase();

    // Instantiate materials for this model.
    for (const matAsset of asset.materials.values()) {
      const effAsset = matAsset.effectId ? (asset.effects.get(matAsset.effectId) ?? null) : null;
      const mat = new View3DMaterial(modelName, matAsset, effAsset);
      this.materials.set(`${lowerModel}:${mat.name.toLowerCase()}`, mat);
      this.materialsById.set(`${lowerModel}:${mat.id.toLowerCase()}`, mat);
    }

    const topName = asset.activeVisualScene?.topNodeName || `@-TOPNODE-${modelName}`;
    const topNode = new View3DNode(
      modelName,
      {
        id: topName,
        name: topName,
        sid: '',
        transforms: [],
        geometryInstances: [],
        cameraInstances: [],
        lightInstances: [],
        shaderName: '',
        modelRef: '',
        visible: true,
        isAlphaPass: false,
        children: [],
      },
      parent,
    );

    const nodesById = new Map();
    const nodesByName = new Map();
    const camerasById = new Map();
    const camerasByName = new Map();

    const buildNode = (nodeAsset, parentNode) => {
      const node = new View3DNode(modelName, nodeAsset, parentNode);
      if (node.id) nodesById.set(node.id.toLowerCase(), node);
      if (node.name) nodesByName.set(node.name.toLowerCase(), node);

      for (const gInst of nodeAsset.geometryInstances) {
        const geom = asset.geometries.get(gInst.geometryId);
        if (!geom) continue;
        const resolvedMaterials = new Map();
        for (const [symbol, matId] of gInst.materialBindings) {
          const mat =
            this.materialsById.get(`${lowerModel}:${matId.toLowerCase()}`) ??
            this.materials.get(`${lowerModel}:${matId.toLowerCase()}`) ??
            null;
          if (mat) resolvedMaterials.set(symbol, mat);
        }
        node.geometries.push({ geometry: geom, materials: resolvedMaterials });
      }

      for (const cInst of nodeAsset.cameraInstances) {
        const camAsset = asset.cameras.get(cInst.cameraId);
        if (!camAsset) continue;
        const camObj = {
          id: camAsset.id,
          name: camAsset.name,
          projection: camAsset.projection,
          xfov: camAsset.xfov ?? 0,
          yfov: camAsset.yfov ?? degToRad(36),
          xmag: camAsset.xmag ?? 1,
          ymag: camAsset.ymag ?? 1,
          znear: Math.max(camAsset.znear ?? 1.0, 1.0),
          zfar: camAsset.zfar ?? 1000.0,
          animChannels: [],
          animState: createAnimTrackState(),
        };
        node.cameras.push(camObj);
        if (camObj.id) camerasById.set(camObj.id.toLowerCase(), camObj);
        if (camObj.name) camerasByName.set(camObj.name.toLowerCase(), camObj);
        const isFirstCamera = this.activeCameraNode === null;
        this.cameras.set(node.name.toLowerCase(), node);
        if (node.id && !this.cameras.has(node.id.toLowerCase())) {
          this.cameras.set(node.id.toLowerCase(), node);
        }
        // Native RegisterCamera activates the first registered camera and hides every subsequent
        // camera node so unselected cameras' child spotlights stay off before SelectCamera.
        if (isFirstCamera) {
          this.activeCameraNode = node;
          this.activeCameraName = node.name;
          node.visible = true;
          node.baseVisible = true;
        } else {
          node.visible = false;
          node.baseVisible = false;
        }
      }

      for (const lInst of nodeAsset.lightInstances) {
        const lightAsset = asset.lights.get(lInst.lightId);
        if (lightAsset) node.lights.push({ ...lightAsset, color: lightAsset.color.slice() });
      }

      for (const childAsset of nodeAsset.children) {
        node.children.push(buildNode(childAsset, node));
      }
      return node;
    };

    if (asset.activeVisualScene) {
      for (const childAsset of asset.activeVisualScene.nodes) {
        topNode.children.push(buildNode(childAsset, topNode));
      }
    }

    // Bind COLLADA animations using BOTH targetId (before '/') against node/camera id
    // AND samplerTargetName (before '.') against node/camera name.
    for (const ch of asset.animations) {
      const targetIdLower = ch.targetId.toLowerCase();
      const samplerNameLower = ch.samplerTargetName.toLowerCase();

      const camTarget =
        camerasById.get(targetIdLower) ??
        camerasByName.get(targetIdLower) ??
        (samplerNameLower
          ? (camerasByName.get(samplerNameLower) ?? camerasById.get(samplerNameLower))
          : null);
      if (camTarget) {
        camTarget.animChannels.push(ch);
        continue;
      }

      const nodeTarget =
        nodesById.get(targetIdLower) ??
        nodesByName.get(targetIdLower) ??
        (samplerNameLower
          ? (nodesByName.get(samplerNameLower) ?? nodesById.get(samplerNameLower))
          : null);
      if (nodeTarget) {
        nodeTarget.animChannels.push(ch);
      }
    }

    return topNode;
  }

  #collectRequiredAssets(asset) {
    const shaders = new Set(['Common']);
    const textures = new Map();
    for (const img of asset.images.values()) {
      if (img.textureKey && img.textureFile) textures.set(img.textureKey, img.textureFile);
    }
    for (const eff of asset.effects.values()) {
      for (const tex of eff.textures) {
        if (tex.textureKey && tex.textureFile) textures.set(tex.textureKey, tex.textureFile);
      }
    }
    for (const mat of asset.materials.values()) {
      if (mat.shaderName) shaders.add(mat.shaderName);
    }
    const visitNode = (nodeAsset) => {
      if (nodeAsset.shaderName) shaders.add(nodeAsset.shaderName);
      for (const child of nodeAsset.children) visitNode(child);
    };
    if (asset.activeVisualScene) {
      for (const nodeAsset of asset.activeVisualScene.nodes) visitNode(nodeAsset);
    }
    return { shaders: [...shaders], textures: [...textures.entries()] };
  }

  requiredAssetsForModel(asset) {
    return this.#collectRequiredAssets(asset);
  }

  findNode(modelName, nodeName) {
    if (!this.rootNode || !nodeName) return null;
    const targetName = nodeName.toLowerCase();
    const targetModel = (modelName || '').toLowerCase();

    const search = (node, requireModel) => {
      const modelMatches =
        !requireModel ||
        !targetModel ||
        node.modelName.toLowerCase() === targetModel ||
        node.name.toLowerCase() === targetModel;
      if (modelMatches && node.name.toLowerCase() === targetName) return node;
      for (const child of node.children) {
        const hit = search(child, requireModel);
        if (hit) return hit;
      }
      return null;
    };

    const byName = search(this.rootNode, true);
    if (byName) return byName;

    // Fallback: match by node.id if node.name differs.
    const searchId = (node) => {
      const modelMatches = !targetModel || node.modelName.toLowerCase() === targetModel;
      if (modelMatches && node.id.toLowerCase() === targetName) return node;
      for (const child of node.children) {
        const hit = searchId(child);
        if (hit) return hit;
      }
      return null;
    };
    return searchId(this.rootNode);
  }

  findNodeBySpec(spec) {
    const parsed = this.splitTargetSpec(spec);
    if (!parsed) return null;
    return this.findNode(parsed.modelName, parsed.targetName);
  }

  findMaterial(modelName, matName) {
    if (!matName) return null;
    const m = (modelName || this.rootModelName).toLowerCase();
    const n = matName.toLowerCase();
    return (
      this.materials.get(`${m}:${n}`) ??
      this.materialsById.get(`${m}:${n}`) ??
      [...this.materials.values()].find((mat) => mat.name.toLowerCase() === n) ??
      null
    );
  }

  deleteNode(nodeSpec) {
    const node = this.findNodeBySpec(nodeSpec);
    if (!node || !node.parent) return false;
    const idx = node.parent.children.indexOf(node);
    if (idx >= 0) node.parent.children.splice(idx, 1);
    node.parent = null;

    // Clean any cameras belonging to the deleted subtree.
    const prune = (cur) => {
      if (this.activeCameraNode === cur) this.activeCameraNode = null;
      for (const [k, v] of this.cameras) {
        if (v === cur) this.cameras.delete(k);
      }
      for (const child of cur.children) prune(child);
    };
    prune(node);
    this.deletedNodes.push(nodeSpec);
    this.sceneDirty = true;
    return true;
  }

  setNodeVisible(nodeSpec, visible) {
    const node = this.findNodeBySpec(nodeSpec);
    if (!node) return false;
    node.visible = Boolean(visible);
    node.dirty = true;
    this.sceneDirty = true;
    return true;
  }

  getNodeVisible(nodeSpec) {
    const node = this.findNodeBySpec(nodeSpec);
    return node ? (node.visible ? 1 : 0) : 0;
  }

  reparentNode(childSpec, parentSpec) {
    if (!this.rootNode) return false;
    const child = this.findNodeBySpec(childSpec);
    if (!child || child === this.rootNode) return false;
    const parent = parentSpec ? this.findNodeBySpec(parentSpec) : this.rootNode;
    if (!parent || child === parent) return false;

    // Cycle check: reject if target parent is a descendant of child.
    for (let cursor = parent; cursor; cursor = cursor.parent) {
      if (cursor === child) return false;
    }

    if (child.parent) {
      const idx = child.parent.children.indexOf(child);
      if (idx >= 0) child.parent.children.splice(idx, 1);
    }
    child.parent = parent;
    parent.children.push(child);
    child.dirty = true;
    this.reparentOps.push({ childSpec, parentSpec: parentSpec || '' });
    this.sceneDirty = true;
    return true;
  }

  setNodeOffset(nodeSpec, pos, scale, quat) {
    const node = this.findNodeBySpec(nodeSpec);
    if (!node) return false;
    node.setOffset(pos, scale, quat);
    this.sceneDirty = true;
    return true;
  }

  selectCamera(cameraName) {
    const key = (cameraName || '').trim().toLowerCase();
    const selected = this.cameras.get(key) ?? null;
    if (!selected) return false;

    this.activeCameraName = (cameraName || '').trim();
    this.activeCameraNode = selected;

    // Hide all other camera nodes and show only the selected camera node,
    // which automatically toggles each camera's child spotlight!
    const uniqueCameraNodes = new Set(this.cameras.values());
    for (const camNode of uniqueCameraNodes) {
      camNode.visible = camNode === selected;
      camNode.dirty = true;
    }
    this.sceneDirty = true;
    return true;
  }

  #resolveAnimTarget(nodeSpec) {
    if (!this.rootNode) return null;
    if (!nodeSpec || !nodeSpec.trim()) return this.rootNode;
    return this.findNodeBySpec(nodeSpec);
  }

  playAnimation(nodeSpec, clockTicks, durationTicks) {
    const target = this.#resolveAnimTarget(nodeSpec);
    if (!target) return false;
    target.playAnimation(clockTicks, durationTicks);
    this.sceneDirty = true;
    return true;
  }

  stopAnimation(nodeSpec) {
    return this.playAnimation(nodeSpec, 0, 0);
  }

  isAnimationPlaying(nodeSpec) {
    const target = this.#resolveAnimTarget(nodeSpec);
    if (!target) return 0;
    return target.isAnimationPlaying() ? 1 : 0;
  }

  getAnimationElapsed(nodeSpec, clockTicks) {
    const target = this.#resolveAnimTarget(nodeSpec);
    if (!target) return 0;
    return target.getAnimationElapsed(clockTicks);
  }

  seekAnimation(nodeSpec, clockTicks, offsetTicks) {
    const target = this.#resolveAnimTarget(nodeSpec);
    if (!target) return false;
    target.seekAnimation(clockTicks, offsetTicks);
    this.sceneDirty = true;
    return true;
  }

  setGlobalTexture(slotIdx, texName, decodedBitmap = null) {
    if ((slotIdx | 0) !== 0) return false;
    if (!texName) {
      this.tltsTexName = null;
      this.tltsTexKey = null;
      this.sceneDirty = true;
      return true;
    }
    const key = normalizeTextureStem(texName);
    this.tltsTexName = texName;
    this.tltsTexKey = key;
    if (decodedBitmap) this.registerTexture(key, decodedBitmap);
    this.sceneDirty = true;
    return true;
  }

  clearGlobalTexture(slotIdx) {
    return this.setGlobalTexture(slotIdx, null, null);
  }

  setShaderOverride(targetSpec, shaderName) {
    const parsed = this.splitTargetSpec(targetSpec);
    if (!parsed) return false;
    const override = (shaderName || '').trim();
    const mapKey = `${parsed.modelName.toLowerCase()}:${parsed.targetName.toLowerCase()}`;

    if (override) this.shaderOverrideMap.set(mapKey, override);
    else this.shaderOverrideMap.delete(mapKey);

    // Search node first, then material (matches native precedence).
    const node = this.findNode(parsed.modelName, parsed.targetName);
    if (node) {
      node.shaderOverride = override;
      this.sceneDirty = true;
      return true;
    }
    const mat = this.findMaterial(parsed.modelName, parsed.targetName);
    if (mat) {
      mat.shaderOverride = override;
      this.sceneDirty = true;
      return true;
    }
    this.sceneDirty = true;
    return false;
  }

  setFog(colorWord, start, end) {
    this.fogColorWord = colorWord >>> 0;
    this.fogColorFloat4 = unpackColorAABBGGRR(this.fogColorWord);
    this.fogStart = start & 0xffff;
    this.fogEnd = end & 0xffff;
    this.sceneDirty = true;
  }

  setMaterialDiffuse(matName, colorWord) {
    const parsed = this.splitTargetSpec(matName);
    if (!parsed) return false;
    const mat = this.findMaterial(parsed.modelName, parsed.targetName);
    if (!mat) return false;
    mat.diffuse = unpackColorAABBGGRR(colorWord);
    this.sceneDirty = true;
    return true;
  }

  getMaterialDiffuse(matName) {
    const parsed = this.splitTargetSpec(matName);
    if (!parsed) return packColorAABBGGRR([1, 1, 1, 1]);
    const mat = this.findMaterial(parsed.modelName, parsed.targetName);
    if (!mat) return packColorAABBGGRR([1, 1, 1, 1]);
    return packColorAABBGGRR(mat.diffuse);
  }

  saveOverridesBlock() {
    const buf = new Uint8Array(VIEW3D_STATE_BLOCK_SIZE);
    const view = new DataView(buf.buffer);
    view.setUint32(0, VIEW3D_STATE_BLOCK_SIZE, true);
    if (this.tltsTexName) {
      writeFixedASCII(buf, 4, VIEW3D_STATE_NAME_LEN, this.tltsTexName);
    }
    let idx = 0;
    for (const [target, shader] of this.shaderOverrideMap) {
      if (idx >= VIEW3D_STATE_MAX_OVERRIDES) break;
      const base = 0x24 + idx * (VIEW3D_STATE_NAME_LEN * 2);
      writeFixedASCII(buf, base, VIEW3D_STATE_NAME_LEN, target);
      writeFixedASCII(buf, base + VIEW3D_STATE_NAME_LEN, VIEW3D_STATE_NAME_LEN, shader);
      idx++;
    }
    return buf;
  }

  parseOverridesBlock(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (data.length < VIEW3D_STATE_BLOCK_SIZE) return null;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (view.getUint32(0, true) !== VIEW3D_STATE_BLOCK_SIZE) return null;

    const tltsTexName = readFixedASCII(data, 4, VIEW3D_STATE_NAME_LEN) || null;
    const overrides = [];
    for (let i = 0; i < VIEW3D_STATE_MAX_OVERRIDES; i++) {
      const base = 0x24 + i * (VIEW3D_STATE_NAME_LEN * 2);
      const target = readFixedASCII(data, base, VIEW3D_STATE_NAME_LEN);
      const shader = readFixedASCII(data, base + VIEW3D_STATE_NAME_LEN, VIEW3D_STATE_NAME_LEN);
      if (target && shader) overrides.push([target, shader]);
    }
    return { tltsTexName, overrides };
  }

  clearAllOverrides() {
    this.clearGlobalTexture(0);
    this.shaderOverrideMap.clear();
    const clearNode = (node) => {
      node.shaderOverride = '';
      for (const child of node.children) clearNode(child);
    };
    if (this.rootNode) clearNode(this.rootNode);
    for (const mat of this.materials.values()) mat.shaderOverride = '';
    this.sceneDirty = true;
  }

  needsRedraw(clockTicks = 0) {
    if (!this.rootNode) return false;
    void clockTicks;
    return this.sceneDirty || this.rootNode.needsRedraw();
  }

  update(clockTicks, force = false) {
    if (!this.rootNode) return;
    const scratch = new Float32Array(16);

    const updateNode = (node, parentWorld, parentDirty) => {
      let localDirty = force || parentDirty || node.dirty;

      if (node.animState.playing && node.animChannels.length) {
        const tNorm = evalNormalizedProgress(node.animState, clockTicks);
        let allFinished = true;
        for (const ch of node.animChannels) {
          const res = evalAnimCurve(ch.sampler, tNorm, scratch);
          applyNodeChannelValue(node, ch, scratch.subarray(0, ch.sampler.stride || 1));
          if (!res.finished) allFinished = false;
        }
        if (tNorm >= 1.0 || allFinished) {
          node.animState.finished = true;
          node.animState.playing = false;
        }
        localDirty = true;
      }

      for (const cam of node.cameras) {
        if (cam.animState.playing && cam.animChannels.length) {
          const tNorm = evalNormalizedProgress(cam.animState, clockTicks);
          let allFinished = true;
          for (const ch of cam.animChannels) {
            const res = evalAnimCurve(ch.sampler, tNorm, scratch);
            applyCameraChannelValue(cam, ch, scratch.subarray(0, ch.sampler.stride || 1));
            if (!res.finished) allFinished = false;
          }
          if (tNorm >= 1.0 || allFinished) {
            cam.animState.finished = true;
            cam.animState.playing = false;
          }
          localDirty = true;
        }
      }

      if (localDirty) {
        evaluateNodeLocalMatrix(node);
        if (parentWorld) mat4Mul(node.worldMatrix, parentWorld, node.localMatrix);
        else mat4Copy(node.worldMatrix, node.localMatrix);
        decomposeMat4(node.worldMatrix, node.worldPos, node.worldScale, node.worldQuat);
        node.dirty = false;
      }

      for (const child of node.children) {
        updateNode(child, node.worldMatrix, localDirty);
      }
    };

    updateNode(this.rootNode, null, force);
  }

  #resolveCamera(viewportWidth, viewportHeight) {
    let camNode = this.activeCameraNode;
    if (!camNode) {
      for (const candidate of this.cameras.values()) {
        if (candidate.visible) {
          camNode = candidate;
          break;
        }
      }
      camNode ??= this.cameras.values().next().value ?? null;
    }

    const eye = new Float32Array([0, 0, 10]);
    const at = new Float32Array([0, 0, 0]);
    const up = new Float32Array([0, 1, 0]);
    const view = new Float32Array(16);
    const proj = new Float32Array(16);
    const aspect = viewportHeight > 0 ? viewportWidth / viewportHeight : 4 / 3;

    if (camNode && camNode.cameras.length) {
      const cam = camNode.cameras[0];
      eye.set(camNode.worldPos);
      const fwd = rotateVec3ByQuat(new Float32Array(3), [0, 0, -1], camNode.worldQuat);
      at[0] = eye[0] + fwd[0];
      at[1] = eye[1] + fwd[1];
      at[2] = eye[2] + fwd[2];
      rotateVec3ByQuat(up, [0, 1, 0], camNode.worldQuat);
      lookAtRH(view, eye, at, up);

      const znear = Math.max(cam.znear ?? 1.0, 1.0);
      const zfar = cam.zfar ?? 1000.0;
      if (cam.projection === 'orthographic') {
        const w = cam.xmag ? cam.xmag * 2 : (cam.ymag || 1) * 2 * aspect;
        const h = cam.ymag ? cam.ymag * 2 : w / aspect;
        orthoRH(proj, w, h, znear, zfar);
      } else {
        // Always use viewport aspect ratio (ignoring COLLADA <aspect_ratio>).
        let fovy = cam.yfov;
        if (!(fovy > 0) && cam.xfov > 0) {
          fovy = 2 * Math.atan(Math.tan(cam.xfov * 0.5) / aspect);
        }
        if (!(fovy > 0)) fovy = degToRad(36);
        perspectiveFovRH(proj, fovy, aspect, znear, zfar);
      }
    } else {
      lookAtRH(view, eye, at, up);
      perspectiveFovRH(proj, degToRad(36), aspect, 1.0, 1000.0);
    }

    return { camNode, eye, at, up, view, proj };
  }

  #collectLights() {
    const ambient = [1, 1, 1, 1];
    const directional = [];
    const point = [];
    const spot = [];

    const visit = (node) => {
      if (!node.visible) return;
      for (const light of node.lights) {
        if (light.type === 1) {
          ambient[0] = light.color[0];
          ambient[1] = light.color[1];
          ambient[2] = light.color[2];
          ambient[3] = 1;
        } else if (light.type === 2) {
          const dir = normalizeVec3(
            new Float32Array(3),
            rotateVec3ByQuat(new Float32Array(3), [0, 0, -1], node.worldQuat),
          );
          directional.push({ light, node, direction: dir });
        } else if (light.type === 3) {
          point.push({ light, node, position: node.worldPos.slice() });
        } else if (light.type === 4) {
          const range = Math.min(light.range ?? 10000, 10000);
          const spotPos = node.worldPos.slice();
          const spotDir = rotateVec3ByQuat(new Float32Array(3), [0, 0, -range], node.worldQuat);
          const spotAt = new Float32Array([
            spotPos[0] + spotDir[0],
            spotPos[1] + spotDir[1],
            spotPos[2] + spotDir[2],
          ]);
          const spotUp = rotateVec3ByQuat(new Float32Array(3), [0, 1, 0], node.worldQuat);
          const spotView = lookAtRH(new Float32Array(16), spotPos, spotAt, spotUp);
          const phi = light.phi || degToRad(45);
          const spotProj = perspectiveFovXYRH(new Float32Array(16), phi, phi, 1.0, range);
          const spotVP = mat4Mul(new Float32Array(16), spotProj, spotView);
          spot.push({ light, node, position: spotPos, spotVP });
        }
      }
      for (const child of node.children) visit(child);
    };

    if (this.rootNode) visit(this.rootNode);
    return { ambient, directional, point, spot };
  }

  #resolveShaderName(node, material) {
    return (
      node.shaderOverride ||
      node.shaderName ||
      material?.shaderOverride ||
      material?.shaderName ||
      'Common'
    );
  }

  buildRenderFrame(clockTicks, viewportWidth, viewportHeight) {
    if (!this.rootNode) return null;
    this.update(clockTicks, false);

    const camera = this.#resolveCamera(viewportWidth, viewportHeight);
    const tltsTexture = this.tltsTexKey ? this.getTexture(this.tltsTexKey) : null;
    const denom = this.fogEnd - this.fogStart;
    const fogCoef = denom !== 0 ? [1 / denom, this.fogEnd / denom] : [0, 1];
    const fogColorRGB = unpackFogColorD3D(this.fogColorWord);

    const buildPass = (alphaPass) => {
      const lights = this.#collectLights();
      const draws = [];

      const visit = (node) => {
        if (!node.visible) return;
        for (const gInst of node.geometries) {
          for (const primitive of gInst.geometry.primitives) {
            const material = gInst.materials.get(primitive.materialSymbol) ?? null;
            const isAlpha = Boolean(node.isAlphaPass || material?.isAlphaPass);
            if (isAlpha !== alphaPass) continue;

            const tex0Key = material?.textures?.[0]?.textureKey ?? '';
            const tex0 = tex0Key ? this.getTexture(tex0Key) : null;
            const shaderName = this.#resolveShaderName(node, material);
            const shader = this.getShader(shaderName);
            const typeKey = buildShaderTypeKey({
              fvf: primitive.fvf,
              texCount: material?.textures?.length ?? 0,
              dirCount: lights.directional.length,
              spotCount: lights.spot.length,
              pointCount: lights.point.length,
            });
            const group = selectShaderGroup(shader, typeKey) ?? DEFAULT_COMMON_SHADER.groups[0];

            draws.push({
              node,
              primitive,
              material,
              shaderName,
              group,
              tex0,
              tltsTexture,
              lights,
            });
          }
        }
        for (const child of node.children) visit(child);
      };

      visit(this.rootNode);
      return { lights, draws };
    };

    const pass0 = buildPass(false);
    const pass1 = buildPass(true);
    this.sceneDirty = false;

    return {
      viewportWidth,
      viewportHeight,
      camera,
      fogCoef,
      fogColorRGB,
      passes: [pass0, pass1],
    };
  }

  snapshot() {
    const nodeStates = {};
    const walk = (node) => {
      const hasAnim =
        node.animState.playing ||
        node.animState.finished ||
        node.animState.seekOffset !== 0 ||
        node.animState.endClock !== 0;
      const hasCamState = node.cameras.some(
        (cam) =>
          cam.animState.playing ||
          cam.animState.finished ||
          cam.animState.seekOffset !== 0 ||
          cam.animState.endClock !== 0 ||
          cam.animChannels.length > 0,
      );
      const isModified =
        node.visible !== node.baseVisible ||
        node.shaderOverride !== '' ||
        node.offset !== null ||
        hasAnim ||
        hasCamState;
      if (isModified) {
        nodeStates[node.key] = {
          visible: node.visible,
          shaderOverride: node.shaderOverride,
          offset: node.offset
            ? {
                pos: Array.from(node.offset.pos),
                scale: Array.from(node.offset.scale),
                quat: Array.from(node.offset.quat),
              }
            : null,
          anim: hasAnim ? { ...node.animState } : null,
          currentTransforms: hasAnim ? node.currentTransforms.map(cloneTransformEntry) : null,
          cameras: hasCamState
            ? node.cameras.map((cam) => ({
                xfov: cam.xfov,
                yfov: cam.yfov,
                znear: cam.znear,
                zfar: cam.zfar,
                anim: { ...cam.animState },
              }))
            : null,
        };
      }
      for (const child of node.children) walk(child);
    };
    if (this.rootNode) walk(this.rootNode);

    const materialStates = {};
    for (const [key, mat] of this.materials) {
      materialStates[key] = {
        shaderOverride: mat.shaderOverride,
        diffuse: mat.diffuse.slice(),
      };
    }

    return {
      flag: this.flag,
      baseModelPath: this.baseModelPath,
      rootModelName: this.rootModelName,
      attachedModels: this.attachedModels.map((entry) => ({ ...entry })),
      deletedNodes: this.deletedNodes.slice(),
      reparentOps: this.reparentOps.map((entry) => ({ ...entry })),
      activeCamera: this.activeCameraName,
      nodeStates,
      materialStates,
      shaderOverrideOrder: [...this.shaderOverrideMap.entries()],
      tltsTexName: this.tltsTexName,
      fog: {
        colorWord: this.fogColorWord,
        colorFloat4: this.fogColorFloat4.slice(),
        start: this.fogStart,
        end: this.fogEnd,
      },
    };
  }

  // Restore mutable scene state after base/attached models have been loaded.
  restoreState(saved) {
    if (!saved) return;
    this.flag = (saved.flag ?? 0) >>> 0;

    for (const del of saved.deletedNodes ?? []) this.deleteNode(del);
    for (const rep of saved.reparentOps ?? []) this.reparentNode(rep.childSpec, rep.parentSpec);

    if (saved.activeCamera) this.selectCamera(saved.activeCamera);

    const applyNodeState = (node) => {
      const state = saved.nodeStates?.[node.key];
      if (state) {
        node.visible = Boolean(state.visible);
        node.shaderOverride = state.shaderOverride || '';
        if (state.offset) {
          node.setOffset(state.offset.pos, state.offset.scale, state.offset.quat);
        } else {
          node.offset = null;
        }
        if (state.anim) {
          Object.assign(node.animState, state.anim);
        }
        if (Array.isArray(state.currentTransforms)) {
          node.currentTransforms = state.currentTransforms.map(cloneTransformEntry);
        }
        if (Array.isArray(state.cameras)) {
          state.cameras.forEach((savedCam, idx) => {
            const cam = node.cameras[idx];
            if (!cam || !savedCam) return;
            if (Number.isFinite(savedCam.xfov)) cam.xfov = savedCam.xfov;
            if (Number.isFinite(savedCam.yfov)) cam.yfov = savedCam.yfov;
            if (Number.isFinite(savedCam.znear)) cam.znear = Math.max(savedCam.znear, 1.0);
            if (Number.isFinite(savedCam.zfar)) cam.zfar = savedCam.zfar;
            if (savedCam.anim) Object.assign(cam.animState, savedCam.anim);
          });
        }
        node.dirty = true;
      }
      for (const child of node.children) applyNodeState(child);
    };
    if (this.rootNode) applyNodeState(this.rootNode);

    for (const [key, state] of Object.entries(saved.materialStates ?? {})) {
      const mat = this.materials.get(key);
      if (!mat) continue;
      mat.shaderOverride = state.shaderOverride || '';
      if (Array.isArray(state.diffuse) && state.diffuse.length === 4) {
        mat.diffuse = state.diffuse.slice();
      }
    }

    this.shaderOverrideMap.clear();
    for (const [k, v] of saved.shaderOverrideOrder ?? []) {
      this.shaderOverrideMap.set(k, v);
    }

    if (saved.tltsTexName) this.setGlobalTexture(0, saved.tltsTexName);
    else this.clearGlobalTexture(0);

    if (saved.fog) {
      this.setFog(saved.fog.colorWord ?? 0, saved.fog.start ?? 0, saved.fog.end ?? 1000);
    }
    this.sceneDirty = true;
  }
}
