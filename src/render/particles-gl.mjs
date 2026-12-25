// SPDX-License-Identifier: MPL-2.0
import { NativeGraphicsDevice, nativeGraphicsDeviceReadOwned } from '../native/graphics-device.mjs';
import {
  describeGLUniforms,
  createGLBindingCapture,
  captureGLBindings,
  restoreGLBindings,
} from './gl-bindings.mjs';
// Effekseer normal shader adaptation: copyright (c) 2011 Effekseer Project,
// MIT grant in ../../licenses/effekseer-MIT.txt; fixed official1.23 source.
import { PARTICLE_BLEND_FACTORS } from '../ppi/abi.mjs';
import { bitsFloat } from '../kcs/vm.mjs';
import { advanceD3DContext } from '../ppi/render-state.mjs';
import { appendNativeLinePixels } from './native-lines.mjs';
const nativeTextureReaders = new WeakSet(),
  nativeTexturePorts = new WeakMap(),
  nativeTextureCaches = new WeakMap(),
  nativeTextureCacheStorage = new WeakMap(),
  nativeTextureCacheLoans = new WeakSet(),
  nativeTextureDevices = new WeakMap(),
  nativeTextureReadOwners = new WeakMap(),
  nativeTextureForEach = Map.prototype.forEach,
  nativeTextureMapGet = Map.prototype.get,
  nativeTextureMapDelete = Map.prototype.delete,
  nativeTextureMapSet = Map.prototype.set,
  nativeTextureRevisionGet = WeakMap.prototype.get,
  nativeTextureMapHas = Map.prototype.has,
  nativeTextureWeakMapHas = WeakMap.prototype.has,
  nativeTextureSetHas = Set.prototype.has,
  nativeTextureArrayLength = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(Float32Array.prototype),
    'length',
  ).get,
  nativeTextureArraySet = Object.getPrototypeOf(Float32Array.prototype).set,
  nativeTextureRecords = new WeakMap(),
  nativeD3DContexts = new WeakSet(),
  WebGLPort = globalThis.WebGL2RenderingContext,
  nativeBlitFramebuffer = WebGLPort?.prototype?.blitFramebuffer ?? null,
  NATIVE_WEBGL_KEYS = new Set([
    'activeTexture',
    'attachShader',
    'bindBuffer',
    'bindFramebuffer',
    'bindRenderbuffer',
    'bindTexture',
    'bindVertexArray',
    'blendColor',
    'blendEquation',
    'blendEquationSeparate',
    'blendFunc',
    'blendFuncSeparate',
    'blitFramebuffer',
    'bufferData',
    'checkFramebufferStatus',
    'clear',
    'clearColor',
    'clearDepth',
    'clearStencil',
    'colorMask',
    'compileShader',
    'copyTexImage2D',
    'createBuffer',
    'createFramebuffer',
    'createProgram',
    'createRenderbuffer',
    'createShader',
    'createTexture',
    'createVertexArray',
    'cullFace',
    'deleteBuffer',
    'deleteFramebuffer',
    'deleteProgram',
    'deleteRenderbuffer',
    'deleteShader',
    'deleteTexture',
    'deleteVertexArray',
    'depthFunc',
    'depthMask',
    'depthRange',
    'disable',
    'drawArrays',
    'drawElements',
    'enable',
    'enableVertexAttribArray',
    'framebufferRenderbuffer',
    'framebufferTexture2D',
    'frontFace',
    'getError',
    'getExtension',
    'getParameter',
    'getProgramInfoLog',
    'getProgramParameter',
    'getShaderInfoLog',
    'getShaderParameter',
    'getUniform',
    'getUniformLocation',
    'isBuffer',
    'isContextLost',
    'isEnabled',
    'isFramebuffer',
    'isProgram',
    'isRenderbuffer',
    'isTexture',
    'isVertexArray',
    'linkProgram',
    'pixelStorei',
    'polygonOffset',
    'readBuffer',
    'readPixels',
    'renderbufferStorage',
    'scissor',
    'shaderSource',
    'stencilFunc',
    'stencilFuncSeparate',
    'stencilMask',
    'stencilOp',
    'stencilOpSeparate',
    'texImage2D',
    'texParameterf',
    'texParameteri',
    'texSubImage2D',
    'uniform1f',
    'uniform1i',
    'uniform1ui',
    'uniform2f',
    'uniform2fv',
    'uniform2i',
    'uniform3fv',
    'uniform3i',
    'uniform4f',
    'uniform4fv',
    'uniform4i',
    'uniformMatrix4fv',
    'useProgram',
    'vertexAttribPointer',
    'viewport',
  ]),
  nativeWebGLShape = [];
if (typeof WebGLPort === 'function')
  for (let prototype = WebGLPort.prototype; prototype && prototype !== Object.prototype; ) {
    const descriptors = Object.getOwnPropertyDescriptors(prototype);
    for (const key of NATIVE_WEBGL_KEYS) {
      if (Object.hasOwn(descriptors, key)) {
        const d = descriptors[key];
        nativeWebGLShape.push([prototype, key, d.value, d.get, d.set]);
      }
    }
    prototype = Object.getPrototypeOf(prototype);
  }
let registeredReadOwnersVersion = 0;
let activeConsumerScope = null;
export function withNativeTextureConsumerScope(gpu, fn) {
  if (activeConsumerScope) return fn();
  const scope = { gpu, consumer: undefined, metadataCache: undefined };
  activeConsumerScope = scope;
  try {
    return fn();
  } finally {
    activeConsumerScope = null;
  }
}
function invalidateConsumerScope(gpu) {
  if (activeConsumerScope && (!gpu || activeConsumerScope.gpu === gpu)) {
    activeConsumerScope.consumer = undefined;
    activeConsumerScope.metadataCache = undefined;
  }
}
function sameDescriptor(current, original) {
  return (
    current?.value === original.value &&
    current?.get === original.get &&
    current?.set === original.set
  );
}
function nativeTextureRecord(value) {
  nativeTextureRecords.set(value, Reflect.ownKeys(value));
  return value;
}
function dataTextureRecord(value) {
  const expected = nativeTextureRecords.get(value);
  if (!expected || Object.getPrototypeOf(value) !== Object.prototype) return false;
  for (let i = 0; i < expected.length; i++) if (!Object.hasOwn(value, expected[i])) return false;
  const keys = Reflect.ownKeys(value);
  for (let i = 0; i < keys.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(value, keys[i]);
    if (!desc || !Object.hasOwn(desc, 'value')) return false;
  }
  return true;
}
function nativeCollection(value, index) {
  const [prototype, methods] = collectionMethods[index];
  try {
    Reflect.apply(collectionBrands[index], value, [undefined]);
  } catch {
    return false;
  }
  if (Object.getPrototypeOf(value) !== prototype) return false;
  for (let i = 0; i < methods.length; i++) {
    const [key, descriptor] = methods[i];
    if (
      Object.hasOwn(value, key) ||
      !sameDescriptor(Object.getOwnPropertyDescriptor(prototype, key), descriptor)
    )
      return false;
  }
  return true;
}
function nativeTextureDrawData(gpu, cache) {
  for (let i = 0; i < textureArrayMethods.length; i++) {
    const [key, descriptor] = textureArrayMethods[i];
    if (!sameDescriptor(Object.getOwnPropertyDescriptor(Array.prototype, key), descriptor))
      return false;
  }
  const gpuKeys = Reflect.ownKeys(gpu);
  for (let i = 0; i < gpuKeys.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(gpu, gpuKeys[i]);
    if (!desc || !Object.hasOwn(desc, 'value')) return false;
  }
  if (
    Object.getOwnPropertyDescriptor(gpu, 'uniform')?.value !== cache.uniform ||
    !dataTextureRecord(cache.uniform)
  )
    return false;
  if (
    typeof Object.getOwnPropertyDescriptor(gpu, 'maxAnisotropy')?.value !== 'number' ||
    typeof Object.getOwnPropertyDescriptor(gpu, 'textureBudget')?.value !== 'number' ||
    typeof Object.getOwnPropertyDescriptor(gpu, 'textureBytes')?.value !== 'number'
  )
    return false;
  if (Object.getOwnPropertyDescriptor(gpu, 'anisotropy')?.value !== cache.anisotropy) return false;
  for (let i = 0; i < cache.extensionKeys.length; i++) {
    const [object, keys, prototype] = cache.extensionKeys[i];
    if (
      Reflect.ownKeys(object).length !== keys.length ||
      Object.getPrototypeOf(object) !== prototype
    )
      return false;
  }
  for (let i = 0; i < cache.extensionFields.length; i++) {
    const [object, key, descriptor] = cache.extensionFields[i];
    if (!sameDescriptor(Object.getOwnPropertyDescriptor(object, key), descriptor)) return false;
  }
  const vertices = Object.getOwnPropertyDescriptor(gpu, 'vertexData')?.value;
  if (vertices) {
    try {
      Reflect.apply(nativeTextureArrayLength, vertices, []);
    } catch {
      return false;
    }
    if (
      Object.getPrototypeOf(vertices) !== Float32Array.prototype ||
      Object.hasOwn(vertices, 'length') ||
      Object.hasOwn(vertices, 'set') ||
      Object.hasOwn(Float32Array.prototype, 'length') ||
      Object.hasOwn(Float32Array.prototype, 'set') ||
      Object.getPrototypeOf(Float32Array.prototype).set !== nativeTextureArraySet ||
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Float32Array.prototype), 'length')
        ?.get !== nativeTextureArrayLength
    )
      return false;
  }
  for (let i = 0; i < cache.collections.length; i++) {
    const [key, value, kind] = cache.collections[i];
    if (
      Object.getOwnPropertyDescriptor(gpu, key)?.value !== value ||
      !nativeCollection(value, kind)
    )
      return false;
  }
  const target =
    Object.getOwnPropertyDescriptor(gpu, 'activeTarget')?.value ??
    Object.getOwnPropertyDescriptor(gpu, 'primaryTarget')?.value;
  if (target) {
    if (!dataTextureRecord(target)) return false;
    const depth = Object.getOwnPropertyDescriptor(target, 'depthStencil')?.value;
    if (depth && !dataTextureRecord(depth)) return false;
    for (const record of [target, depth])
      if (record)
        for (const key of ['width', 'height', 'format', 'validMask']) {
          const field = Object.getOwnPropertyDescriptor(record, key);
          if (field && typeof field.value !== 'number') return false;
        }
  }
  return true;
}
function nativeStateMap(value, nested = false) {
  // The native brand check rejects Proxy/foreign objects without invoking them.
  try {
    Reflect.apply(nativeTextureMapHas, value, [undefined]);
  } catch {
    return false;
  }
  const [prototype, methods] = mapMethods[0];
  if (Object.getPrototypeOf(value) !== prototype) return false;
  for (let i = 0; i < methods.length; i++) {
    const [key, descriptor] = methods[i];
    if (
      Object.hasOwn(value, key) ||
      !sameDescriptor(Object.getOwnPropertyDescriptor(prototype, key), descriptor)
    )
      return false;
  }
  let valid = true;
  Reflect.apply(nativeTextureForEach, value, [
    (item, key) => {
      if (typeof key !== 'number' || (nested ? !nativeStateMap(item) : typeof item !== 'number'))
        valid = false;
    },
  ]);
  return valid;
}
export function nativeD3DContextReadOwned(context) {
  if (!nativeD3DContexts.has(context)) return false;
  const keys = Reflect.ownKeys(context);
  for (let i = 0; i < keys.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(context, keys[i]);
    if (!desc || !Object.hasOwn(desc, 'value')) return false;
  }
  if (Object.getOwnPropertyDescriptor(context, 'scissor')?.value !== undefined) return false;
  const states = Object.getOwnPropertyDescriptor(context, 'states')?.value,
    samplers = Object.getOwnPropertyDescriptor(context, 'samplers')?.value,
    samplerStages = Object.getOwnPropertyDescriptor(context, 'samplerStages')?.value,
    stages = Object.getOwnPropertyDescriptor(context, 'stages')?.value;
  if (
    !nativeStateMap(states) ||
    !nativeStateMap(samplers) ||
    !nativeStateMap(samplerStages, true) ||
    !nativeStateMap(stages, true)
  )
    return false;
  for (const key of [
    'lastDrawType',
    'lastBlend',
    'depthStencilEnabled',
    'magFilter',
    'minFilter',
    'multisampleAntialias',
  ]) {
    const t = typeof Object.getOwnPropertyDescriptor(context, key)?.value;
    if (t !== 'number' && t !== 'boolean') return false;
  }
  return Reflect.apply(nativeTextureMapGet, samplerStages, [0]) === samplers;
}
// Internal page ownership, not a second texture cache or pixel allocation.
export function registerNativeTextureRead(frame, settle, borrow, plainFrame = false) {
  if (!nativeTextureReadOwners.has(frame)) {
    registeredReadOwnersVersion++;
    nativeTextureReadOwners.set(frame, {
      settle,
      borrow,
      plainFrame,
      borrowed: false,
      readers: new Set(),
    });
  }
}
function plainTextureHeader(frame, owner) {
  return (
    owner.plainFrame &&
    ['rgba', 'revision'].every((key) =>
      Object.hasOwn(Object.getOwnPropertyDescriptor(frame, key) ?? {}, 'value'),
    )
  );
}
export function borrowNativeTextureRead(frame) {
  const owner = nativeTextureReadOwners.get(frame);
  if (owner) {
    owner.borrowed = true;
    owner.borrow();
  }
}
export function nativeTextureReadOwned(frame, checked = new Map()) {
  const owner = nativeTextureReadOwners.get(frame);
  if (!owner || owner.borrowed || !owner.plainFrame) return false;
  if (!plainTextureHeader(frame, owner)) {
    owner.borrowed = true;
    return false;
  }
  for (const reader of owner.readers) {
    if (!checked.has(reader)) checked.set(reader, nativeTextureConsumer(reader));
    if (!checked.get(reader)) {
      owner.borrowed = true;
      owner.borrow();
      return false;
    }
  }
  return true;
}
function ordinaryTextureCachePorts(gpu) {
  for (const key of ['textures', 'textureRevisions']) {
    const original = Reflect.apply(nativeTextureMapGet, textureCachePorts, [key]),
      current = Object.getOwnPropertyDescriptor(ParticlesGL.prototype, key);
    if (Object.hasOwn(gpu, key) || current?.get !== original.get || current?.set !== original.set)
      return false;
  }
  return true;
}
function borrowNativeTextureCache(gpu) {
  invalidateConsumerScope(gpu);
  try {
    settleNativeTextureCache(gpu);
  } finally {
    if (!nativeTextureCacheLoans.has(gpu)) {
      nativeTextureCacheLoans.add(gpu);
      const textures = nativeTextureCacheStorage.get(gpu)?.textures;
      if (textures)
        Reflect.apply(nativeTextureForEach, textures, [
          (_texture, frame) => borrowNativeTextureRead(frame),
        ]);
    }
  }
}
function textureCacheField(gpu, key) {
  const store = nativeTextureCacheStorage.get(gpu);
  if (store && ordinaryTextureCachePorts(gpu))
    return store[key === 'textures' ? 'textures' : 'revisions'];
  borrowNativeTextureCache(gpu);
  return gpu[key];
}
function markTextureCacheSettleDirty(gpu) {
  const store = nativeTextureCacheStorage.get(gpu);
  if (store) store.settleDirty = true;
}
function setTextureCacheField(gpu, key, value) {
  borrowNativeTextureCache(gpu);
  const store = nativeTextureCacheStorage.get(gpu) ?? {};
  store[key] = value;
  store.settleDirty = true;
  nativeTextureCacheStorage.set(gpu, store);
  if (key === 'textures') {
    try {
      Reflect.apply(nativeTextureMapHas, value, [undefined]);
    } catch {
      return;
    } // Preserve an assigned foreign port without invoking it.
    Reflect.apply(nativeTextureForEach, value, [
      (_texture, frame) => {
        nativeTextureReadOwners.get(frame)?.settle();
        borrowNativeTextureRead(frame);
      },
    ]);
  }
}
// Copy-only diagnostic/capture metadata; no frame/key or byte alias escapes.
export function nativeTextureCacheSummary(gpu, frames = []) {
  settleNativeTextureCache(gpu);
  const textures = textureCacheField(gpu, 'textures'),
    revisions = textureCacheField(gpu, 'textureRevisions');
  return {
    textureBytes: gpu.textureBytes,
    cachedRevisions: frames.map((frame) => revisions.get(frame)),
    cacheOrder: [...textures.keys()].map((frame) => frames.indexOf(frame)),
  };
}
function nativeTextureReaderState(gpu) {
  if (
    !nativeTextureReaders.has(gpu) ||
    nativeTextureCacheLoans.has(gpu) ||
    Object.getOwnPropertyDescriptor(gpu, 'closed')?.value ||
    Object.getPrototypeOf(gpu) !== ParticlesGL.prototype
  )
    return null;
  for (let i = 0; i < particleMethods.length; i++) {
    const [key, descriptor] = particleMethods[i];
    if (
      Object.hasOwn(gpu, key) ||
      !sameDescriptor(Object.getOwnPropertyDescriptor(ParticlesGL.prototype, key), descriptor)
    )
      return null;
  }
  const gl = Object.getOwnPropertyDescriptor(gpu, 'gl')?.value;
  const cache = nativeTextureCaches.get(gpu);
  if (
    !gl ||
    gl !== nativeTexturePorts.get(gpu) ||
    !cache ||
    !ordinaryTextureCachePorts(gpu) ||
    nativeTextureCacheStorage.get(gpu)?.textures !== cache.textures ||
    nativeTextureCacheStorage.get(gpu)?.revisions !== cache.revisions ||
    Object.getPrototypeOf(cache.textures) !== Map.prototype ||
    Object.getPrototypeOf(cache.revisions) !== WeakMap.prototype
  )
    return null;
  for (let m = 0; m < mapMethods.length; m++) {
    const [prototype, methods] = mapMethods[m];
    const target = prototype === Map.prototype ? cache.textures : cache.revisions;
    for (let i = 0; i < methods.length; i++) {
      const [key, descriptor] = methods[i];
      if (
        Object.hasOwn(target, key) ||
        !sameDescriptor(Object.getOwnPropertyDescriptor(prototype, key), descriptor)
      )
        return null;
    }
  }
  return cache;
}
function checkNativeWebGLPort(gl) {
  if (!nativeWebGLShape.length || Object.getPrototypeOf(gl) !== WebGLPort.prototype) return false;
  const ownKeys = Reflect.ownKeys(gl);
  for (let i = 0; i < ownKeys.length; i++) if (NATIVE_WEBGL_KEYS.has(ownKeys[i])) return false;
  for (let i = 0; i < nativeWebGLShape.length; i++) {
    const entry = nativeWebGLShape[i],
      current = Object.getOwnPropertyDescriptor(entry[0], entry[1]);
    if (current?.value !== entry[2] || current?.get !== entry[3] || current?.set !== entry[4])
      return false;
  }
  return true;
}
export function nativeTextureConsumer(gpu) {
  if (activeConsumerScope?.gpu === gpu && activeConsumerScope.consumer !== undefined)
    return activeConsumerScope.consumer;
  const cache = nativeTextureReaderState(gpu);
  const device = nativeTextureDevices.get(gpu);
  const result = Boolean(
    cache &&
      nativeTextureDrawData(gpu, cache) &&
      device &&
      Object.getOwnPropertyDescriptor(gpu, 'graphicsDevice')?.value === device.device &&
      nativeGraphicsDeviceReadOwned(device.device, device.source) &&
      checkNativeWebGLPort(nativeTexturePorts.get(gpu)),
  );
  if (activeConsumerScope?.gpu === gpu) activeConsumerScope.consumer = result;
  return result;
}
function settleNativeTextureRead(gpu, frame, alreadySettled = false) {
  const owner = nativeTextureReadOwners.get(frame);
  if (!owner) {
    invalidateConsumerScope(gpu);
    return;
  }
  if (!alreadySettled) owner.settle();
  if (owner.plainFrame && !plainTextureHeader(frame, owner)) {
    owner.borrowed = true;
    invalidateConsumerScope(gpu);
  }
  // This frame can never grant owned publication again. No qualification or
  // repeated borrowing can revoke that loan, and its read barrier still runs.
  if (owner.borrowed) return;
  if (!nativeTextureConsumer(gpu)) {
    owner.borrowed = true;
    owner.borrow();
  } else owner.readers.add(gpu);
}
function nativeCachedTexture(gpu, frame, owner) {
  if (
    !owner ||
    owner.borrowed ||
    !owner.plainFrame ||
    !Reflect.apply(nativeTextureSetHas, owner.readers, [gpu])
  )
    return null;
  const cache = nativeTextureMetadataCache(gpu);
  if (!cache) return null;
  const rgba = Object.getOwnPropertyDescriptor(frame, 'rgba'),
    revision = Object.getOwnPropertyDescriptor(frame, 'revision');
  if (!rgba || !Object.hasOwn(rgba, 'value') || !revision || !Object.hasOwn(revision, 'value')) {
    owner.borrowed = true;
    return null;
  }
  const texture = Reflect.apply(nativeTextureMapGet, cache.textures, [frame]);
  if (
    !texture ||
    !rgba.value ||
    Reflect.apply(nativeTextureRevisionGet, cache.revisions, [frame]) !== revision.value
  )
    return null;
  // A hit touches only captured original cache metadata and data descriptors.
  // It neither reads pixels nor calls GL/context/device/provider code, and
  // does not add a reader or retain a qualification for any later operation.
  Reflect.apply(nativeTextureMapDelete, cache.textures, [frame]);
  Reflect.apply(nativeTextureMapSet, cache.textures, [frame, texture]);
  return texture;
}
function nativeTextureMetadataCache(gpu) {
  if (activeConsumerScope?.gpu === gpu && activeConsumerScope.metadataCache !== undefined)
    return activeConsumerScope.metadataCache;
  const cache = nativeTextureCaches.get(gpu);
  if (
    !cache ||
    nativeTextureCacheLoans.has(gpu) ||
    !ordinaryTextureCachePorts(gpu) ||
    nativeTextureCacheStorage.get(gpu)?.textures !== cache.textures ||
    nativeTextureCacheStorage.get(gpu)?.revisions !== cache.revisions
  ) {
    if (activeConsumerScope?.gpu === gpu) activeConsumerScope.metadataCache = null;
    return null;
  }
  for (let i = 0; i < textureMetadataPorts.length; i++) {
    const [name, brand, prototype, ports] = textureMetadataPorts[i],
      map = cache[name];
    try {
      Reflect.apply(brand, map, [undefined]);
    } catch {
      if (activeConsumerScope?.gpu === gpu) activeConsumerScope.metadataCache = null;
      return null;
    }
    if (Object.getPrototypeOf(map) !== prototype) {
      if (activeConsumerScope?.gpu === gpu) activeConsumerScope.metadataCache = null;
      return null;
    }
    for (let j = 0; j < ports.length; j++) {
      const [key, value] = ports[j];
      if (
        Object.hasOwn(map, key) ||
        Object.getOwnPropertyDescriptor(prototype, key)?.value !== value
      ) {
        if (activeConsumerScope?.gpu === gpu) activeConsumerScope.metadataCache = null;
        return null;
      }
    }
  }
  if (activeConsumerScope?.gpu === gpu) activeConsumerScope.metadataCache = cache;
  return cache;
}
function settleNativeTextureCache(gpu) {
  const cache = nativeTextureCacheStorage.get(gpu);
  if (!cache?.textures) return;
  try {
    Reflect.apply(nativeTextureMapHas, cache.textures, [undefined]);
  } catch {
    return;
  } // An assigned foreign cache has already lost ownership.
  if (!nativeTextureCacheLoans.has(gpu)) {
    if (cache.settleDirty || cache.settleVersion !== registeredReadOwnersVersion) {
      const unique = [];
      let seenSet = null;
      Reflect.apply(nativeTextureForEach, cache.textures, [
        (_texture, frame) => {
          const settle = nativeTextureReadOwners.get(frame)?.settle;
          if (!settle) return;
          if (unique.length === 0) unique.push(settle);
          else if (unique.length === 1) {
            if (unique[0] !== settle) {
              seenSet = new Set([unique[0], settle]);
              unique.push(settle);
            }
          } else if (!seenSet.has(settle)) {
            seenSet.add(settle);
            unique.push(settle);
          }
        },
      ]);
      cache.settleFns = unique;
      cache.settleDirty = false;
      cache.settleVersion = registeredReadOwnersVersion;
    }
    const fns = cache.settleFns;
    for (let i = 0; i < fns.length; i++) fns[i]();
    return;
  }
  // The public cache/iteration port may have been replaced. Settle the actual
  // retained owners before invoking that port or any later backend callback.
  let firstSettle = null,
    seenSettles = null;
  Reflect.apply(nativeTextureForEach, cache.textures, [
    (_texture, frame) => {
      const settle = nativeTextureReadOwners.get(frame)?.settle;
      if (!settle) return;
      if (firstSettle === null) {
        firstSettle = settle;
        settle();
      } else if (seenSettles === null) {
        if (settle !== firstSettle) {
          seenSettles = new Set([firstSettle, settle]);
          settle();
        }
      } else if (!seenSettles.has(settle)) {
        seenSettles.add(settle);
        settle();
      }
    },
  ]);
}
function forgetNativeTextureReader(gpu, frame) {
  nativeTextureReadOwners.get(frame)?.readers.delete(gpu);
}
const fast2dVertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec4 position;
layout(location=1) in vec4 diffuse;
layout(location=2) in vec2 texcoord;
uniform vec2 resolution;
uniform bool backgroundPass;
out vec4 vertexColor;
out vec2 uv;
void main(){
  float clipW=backgroundPass?1.0:1.0/position.w;
  vec2 xy=position.xy+(backgroundPass?vec2(0.0):vec2(0.5));
  gl_Position=vec4((xy/resolution*vec2(2.0,2.0)-vec2(1.0))*clipW,(position.z*2.0-1.0)*clipW,clipW);
  vertexColor=diffuse;uv=texcoord;gl_PointSize=1.0;
}`;
const fast2dFragmentSource = `#version 300 es
precision highp float;
precision highp int;
in vec4 vertexColor;
in vec2 uv;
uniform sampler2D image;
uniform bool backgroundPass;
uniform int directModulation;
uniform bool alphaTest;
uniform int alphaFunction;
uniform float alphaReference;
out vec4 color;
void main(){
  if(backgroundPass){color=texture(image,uv);return;}
  color=texture(image,uv)*vertexColor;
  if(directModulation==1)color.a=vertexColor.a;
  else if(directModulation==5)color.rgb*=2.0;
  color=clamp(color,0.0,1.0);
  if(alphaTest){
    float a=floor(color.a*255.0+0.5);
    bool pass=alphaFunction==8||(alphaFunction==2&&a<alphaReference)||(alphaFunction==3&&a==alphaReference)||(alphaFunction==4&&a<=alphaReference)||(alphaFunction==5&&a>alphaReference)||(alphaFunction==6&&a!=alphaReference)||(alphaFunction==7&&a>=alphaReference);
    if(!pass)discard;
  }
}`;
const vertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec4 position;
layout(location=1) in vec4 diffuse;
layout(location=2) in vec2 texcoord;
uniform vec2 resolution;
uniform bool backgroundPass;
uniform bool effekseerPass;
uniform mat4 effekseerCamera;
uniform mat4 effekseerProjection;
uniform vec2 effekseerViewportSize;
out vec4 vertexColor;
out vec2 uv;
void main(){
  if(effekseerPass&&!backgroundPass){
    vec4 cameraPos=effekseerCamera*vec4(position.xyz,1.0);
    cameraPos/=cameraPos.w;
    vec4 projected=effekseerProjection*cameraPos;
    // Current draw FBO retains native top-down Y. D3D integer centers map to
    // GL half-integer centers; clip Z changes from [0,w] to [-w,w].
    gl_Position=vec4(projected.x+projected.w/effekseerViewportSize.x,-projected.y+projected.w/effekseerViewportSize.y,2.0*projected.z-projected.w,projected.w);
    vertexColor=diffuse;uv=texcoord;gl_PointSize=1.0;return;
  }
  float clipW=backgroundPass?1.0:1.0/position.w;
  vec2 xy=position.xy+(backgroundPass?vec2(0.0):vec2(0.5));
  gl_Position=vec4((xy/resolution*vec2(2.0,2.0)-vec2(1.0))*clipW,(position.z*2.0-1.0)*clipW,clipW);
  vertexColor=diffuse;uv=texcoord;gl_PointSize=1.0;
}`;
const fragmentSource = `#version 300 es
precision highp float;
precision highp int;
in vec4 vertexColor;
in vec2 uv;
uniform sampler2D image;
uniform bool backgroundPass;
uniform bool effekseerPass;
uniform bool effekseerTextured;
uniform ivec2 addressMode;
uniform ivec2 filters;
uniform vec4 borderColor;
uniform bool srgbTexture;
uniform ivec2 textureOperations;
uniform int directModulation;
uniform int followingColorOperation;
uniform ivec3 textureColorArgs;
uniform ivec3 textureAlphaArgs;
uniform vec4 textureFactor;
uniform vec4 textureConstant;
uniform bool nativeAnisotropy;
uniform float maxAnisotropy;
uniform bool hardwareSample;
uniform bool srgbWrite;
uniform sampler2D destination;
uniform bool blending;
uniform ivec4 blendFactors;
uniform ivec2 blendOperations;
uniform vec4 blendConstant;
uniform bool fogEnabled;
uniform int fogMode;
uniform vec4 fogParameters;
uniform vec3 fogColor;
uniform bool lineAntialias;
uniform vec4 lineSegment;
uniform bool alphaTest;
uniform int alphaFunction;
uniform float alphaReference;
out vec4 color;
vec3 linearColor(vec3 c){return mix(c/12.92,pow((c+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),c));}
vec3 encodedColor(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}
vec4 factor(int mode,vec4 src,vec4 dst){
  if(mode==1)return vec4(0.0);if(mode==2)return vec4(1.0);
  if(mode==3)return src;if(mode==4)return 1.0-src;
  if(mode==5)return vec4(src.a);if(mode==6)return vec4(1.0-src.a);
  if(mode==7)return vec4(dst.a);if(mode==8)return vec4(1.0-dst.a);
  if(mode==9)return dst;if(mode==10)return 1.0-dst;
  if(mode==11)return vec4(vec3(min(src.a,1.0-dst.a)),1.0);
  if(mode==14)return blendConstant;return 1.0-blendConstant;
}
vec4 blendResult(vec4 src,vec4 dst){
  vec4 a=src*factor(blendFactors.x,src,dst),b=dst*factor(blendFactors.y,src,dst);
  float c=src.a*factor(blendFactors.z,src,dst).a,d=dst.a*factor(blendFactors.w,src,dst).a;
  vec3 rgb=blendOperations.x==2?a.rgb-b.rgb:blendOperations.x==3?b.rgb-a.rgb:blendOperations.x==4?min(src.rgb,dst.rgb):blendOperations.x==5?max(src.rgb,dst.rgb):a.rgb+b.rgb;
  float alpha=blendOperations.y==2?c-d:blendOperations.y==3?d-c:blendOperations.y==4?min(src.a,dst.a):blendOperations.y==5?max(src.a,dst.a):c+d;
  return clamp(vec4(rgb,alpha),0.0,1.0);
}
int address(int coordinate,int size,int mode){
  if(mode==1)return (coordinate%size+size)%size;
  if(mode==2){int n=(coordinate%(size*2)+size*2)%(size*2);return n<size?n:size*2-1-n;}
  if(mode==5)coordinate=coordinate<0?-coordinate-1:coordinate;
  return clamp(coordinate,0,size-1);
}
vec4 texel(ivec2 coordinate,ivec2 size){
  if((addressMode.x==4&&(coordinate.x<0||coordinate.x>=size.x))||(addressMode.y==4&&(coordinate.y<0||coordinate.y>=size.y)))return borderColor;
  vec4 value=texelFetch(image,ivec2(address(coordinate.x,size.x,addressMode.x),address(coordinate.y,size.y,addressMode.y)),0);
  if(srgbTexture)value.rgb=linearColor(value.rgb);return value;
}
vec4 mixImageTexels(ivec2 lo,ivec2 hi,vec2 weight){
  vec4 top=mix(texelFetch(image,lo,0),texelFetch(image,ivec2(hi.x,lo.y),0),weight.x);
  vec4 bottom=mix(texelFetch(image,ivec2(lo.x,hi.y),0),texelFetch(image,hi,0),weight.x);
  return mix(top,bottom,weight.y);
}
vec4 sampleImage(){
  if(hardwareSample)return texture(image,uv);
  ivec2 size=textureSize(image,0);vec2 at=uv*vec2(size);
  if(all(equal(filters,ivec2(2)))&&!srgbTexture){
    // Equal linear filters use the same four texels at every scale.
    vec2 p=at-0.5,weight=fract(p);
    ivec2 lo=ivec2(floor(p)),hi=lo+1;
    if(all(equal(addressMode,ivec2(3)))){
      return mixImageTexels(clamp(lo,ivec2(0),size-1),clamp(hi,ivec2(0),size-1),weight);
    }
    if(all(equal(addressMode,ivec2(2)))&&all(equal(size&(size-1),ivec2(0)))){
      // The doubled power-of-two size is the mirrored repeat period.
      ivec2 mask=size*2-1;
      ivec2 a=lo&mask,b=hi&mask;
      return mixImageTexels(min(a,mask-a),min(b,mask-b),weight);
    }
  }
  vec2 dx=dFdx(at),dy=dFdy(at);int filterType=max(dot(dx,dx),dot(dy,dy))>1.0?filters.x:filters.y;
  if(filterType==1)return texel(ivec2(floor(at)),size);
  if(filterType==3&&nativeAnisotropy){vec2 p=uv;if(addressMode.x==5)p.x=abs(p.x);if(addressMode.y==5)p.y=abs(p.y);vec4 value=textureGrad(image,p,dFdx(p),dFdy(p));if(srgbTexture)value.rgb=linearColor(value.rgb);return value;}
  vec2 p=at-0.5,weight=fract(p);ivec2 lo=ivec2(floor(p));
  if(filterType==3){
    vec2 major=dot(dx,dx)>dot(dy,dy)?dx:dy,minor=dot(dx,dx)>dot(dy,dy)?dy:dx;
    int count=int(clamp(ceil(length(major)/max(1.0,length(minor))),1.0,maxAnisotropy));vec4 sum=vec4(0.0);
    for(int i=0;i<16;i++){if(i>=count)break;vec2 point=at+major*((float(i)+0.5)/float(count)-0.5)-0.5;ivec2 a=ivec2(floor(point));vec2 w=fract(point);sum+=mix(mix(texel(a,size),texel(a+ivec2(1,0),size),w.x),mix(texel(a+ivec2(0,1),size),texel(a+ivec2(1,1),size),w.x),w.y);}
    return sum/float(count);
  }
  return mix(mix(texel(lo,size),texel(lo+ivec2(1,0),size),weight.x),mix(texel(lo+ivec2(0,1),size),texel(lo+ivec2(1,1),size),weight.x),weight.y);
}
vec4 textureArgument(int mode,vec4 tex){
  int base=mode&15;
  vec4 v=base==0||base==1?vertexColor:base==2?tex:base==3?textureFactor:base==6?textureConstant:vec4(0.0);
  if((mode&16)!=0)v=1.0-v;if((mode&32)!=0)v=vec4(v.a);return v;
}
vec4 textureOperation(int mode,vec4 a,vec4 b,vec4 c,vec4 tex){
  if(mode==1)return vertexColor;if(mode==2)return a;if(mode==3)return b;
  if(mode==4)return a*b;if(mode==5)return a*b*2.0;if(mode==6)return a*b*4.0;
  if(mode==7)return a+b;if(mode==8)return a+b-0.5;if(mode==9)return (a+b-0.5)*2.0;
  if(mode==10)return a-b;if(mode==11)return a+b*(1.0-a);
  if(mode==12)return mix(b,a,vertexColor.a);if(mode==13)return mix(b,a,tex.a);
  if(mode==14)return mix(b,a,textureFactor.a);if(mode==15)return a+b*(1.0-tex.a);
  if(mode==16)return mix(b,a,vertexColor.a);
  if(mode==18)return vec4(a.rgb+b.rgb*a.a,a.a*b.a);
  if(mode==19)return vec4(a.rgb*b.rgb+a.a,a.a*b.a);
  if(mode==20)return vec4(a.rgb+b.rgb*(1.0-a.a),a.a*b.a);
  if(mode==21)return vec4((1.0-a.rgb)*b.rgb+a.a,a.a*b.a);
  if(mode==24)return vec4(dot(a.rgb*2.0-1.0,b.rgb*2.0-1.0));
  if(mode==25)return a*b+c;if(mode==26)return mix(b,a,c);
  return vec4(0.0);
}
void main(){
  if(backgroundPass){color=texture(image,uv);return;}
  if(effekseerPass){
    color=vertexColor;if(effekseerTextured)color*=sampleImage();
  }else{
    vec4 tex=sampleImage();
    if(directModulation!=0){
      color=tex*vertexColor;
      if(directModulation==1)color.a=vertexColor.a;
      else if(directModulation==5)color.rgb*=2.0;
      color=clamp(color,0.0,1.0);
      if(alphaTest){
        float a=floor(color.a*255.0+0.5);
        if(!(alphaFunction==5?a>alphaReference:a>=alphaReference))discard;
      }
      return;
    }
    color=textureOperation(textureOperations.x,textureArgument(textureColorArgs.x,tex),textureArgument(textureColorArgs.y,tex),textureArgument(textureColorArgs.z,tex),tex);
    if(textureOperations.x!=1)color.a=textureOperation(textureOperations.y,textureArgument(textureAlphaArgs.x,tex),textureArgument(textureAlphaArgs.y,tex),textureArgument(textureAlphaArgs.z,tex),tex).a;
    if(followingColorOperation==1)color.rgb*=color.a;
    else if(followingColorOperation==2)color.rgb=1.0-color.rgb;
  }
  color=clamp(color,0.0,1.0);
  if(alphaTest){float a=effekseerPass?color.a:floor(color.a*255.0+0.5);bool pass=alphaFunction==8||(alphaFunction==2&&a<alphaReference)||(alphaFunction==3&&a==alphaReference)||(alphaFunction==4&&a<=alphaReference)||(alphaFunction==5&&a>alphaReference)||(alphaFunction==6&&a!=alphaReference)||(alphaFunction==7&&a>=alphaReference);if(!pass)discard;}
  if(lineAntialias){vec2 delta=lineSegment.zw-lineSegment.xy;float len=length(delta);vec2 axis=delta/len,p=gl_FragCoord.xy-0.5-lineSegment.xy;float along=dot(p,axis),distance=abs(p.x*axis.y-p.y*axis.x);color.a*=clamp(1.0-distance,0.0,1.0)*clamp(along+0.5,0.0,1.0)*clamp(len-along+0.5,0.0,1.0);}
  if(fogEnabled){
    float depth=abs(gl_FragCoord.z),f=0.0;
    if(fogMode==1)f=exp(-fogParameters.z*depth);
    if(fogMode==2)f=exp(-pow(fogParameters.z*depth,2.0));
    if(fogMode==3)f=(fogParameters.y-depth)/(fogParameters.y-fogParameters.x);
    color.rgb=mix(fogColor,color.rgb,clamp(f,0.0,1.0));
  }
  if(srgbWrite){
    if(blending){vec4 dst=texelFetch(destination,ivec2(gl_FragCoord.xy),0);dst.rgb=linearColor(dst.rgb);color=blendResult(color,dst);}
    color.rgb=encodedColor(color.rgb);
  }
}`;
const stateDefaults = new Map([
  [7, 0],
  [8, 3],
  [9, 2],
  [14, 1],
  [15, 1],
  [16, 0],
  [19, 5],
  [20, 6],
  [22, 1],
  [23, 4],
  [24, 1],
  [25, 7],
  [26, 0],
  [27, 1],
  [28, 0],
  [29, 0],
  [34, 0],
  [35, 0],
  [36, 0],
  [37, 0x3f800000],
  [38, 0x3f800000],
  [48, 0],
  [52, 0],
  [53, 1],
  [54, 1],
  [55, 1],
  [56, 8],
  [57, 0],
  [58, 0xffffffff],
  [59, 0xffffffff],
  [60, 0xffffffff],
  ...Array.from({ length: 8 }, (_, i) => [128 + i, 0]),
  [136, 1],
  [137, 0],
  [139, 0],
  [140, 0],
  [141, 1],
  [142, 1],
  [143, 0],
  [145, 1],
  [146, 2],
  [147, 2],
  [148, 0],
  [151, 0],
  [152, 0],
  [154, 0x3f800000],
  [155, 0x3f800000],
  [156, 0],
  [157, 0],
  [158, 0x3f800000],
  [159, 0],
  [160, 0],
  [161, 0],
  [162, 0xffffffff],
  [163, 0],
  [165, 0],
  [166, 0x42800000],
  [167, 0],
  [168, 15],
  [170, 0],
  [171, 1],
  [172, 3],
  [173, 1],
  [174, 0],
  [175, 0],
  [176, 0],
  [178, 0x3f800000],
  [179, 0x3f800000],
  [180, 0],
  [181, 0],
  [182, 0x3f800000],
  [183, 0],
  [184, 0],
  [185, 0],
  [186, 1],
  [187, 1],
  [188, 1],
  [189, 8],
  [190, 15],
  [191, 15],
  [192, 15],
  [193, 0xffffffff],
  [194, 0],
  [195, 0],
  ...Array.from({ length: 8 }, (_, i) => [198 + i, 0]),
  [206, 0],
  [207, 2],
  [208, 1],
  [209, 1],
]);
function colorVector(word) {
  return [
    ((word >>> 16) & 255) / 255,
    ((word >>> 8) & 255) / 255,
    (word & 255) / 255,
    (word >>> 24) / 255,
  ];
}
function values(input) {
  return input instanceof Map ? input : new Map(input || []);
}

// Preserve the existing adapter's lazy defaults for stages not yet written.
// Stage zero retains particleRenderState's established initialized values.
const samplerDefaults = new Map([
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 0],
  [5, 1],
  [6, 1],
  [7, 0],
  [8, 0],
  [9, 0],
  [10, 1],
  [11, 0],
  [12, 0],
  [13, 0],
]);
export function d3dSamplerStages(context) {
  if (
    !(context?.samplers instanceof Map) ||
    !(context?.samplerStages instanceof Map) ||
    context.samplerStages.get(0) !== context.samplers
  )
    throw new TypeError('D3D sampler stages require their stage-zero alias');
  return context.samplerStages;
}
export function getD3DSamplerState(context, stage, id) {
  return d3dSamplerStages(context).get(stage)?.get(id) ?? samplerDefaults.get(id);
}
export function setD3DSamplerState(context, stage, id, value) {
  const stages = d3dSamplerStages(context);
  if (!stages.has(stage)) stages.set(stage, new Map(samplerDefaults));
  stages.get(stage).set(id, value);
}
function copyMap(target, source) {
  target.clear();
  for (const [key, value] of source) target.set(key, value);
}
function copyStageMaps(target, source) {
  const previous = new Map(target);
  target.clear();
  for (const [stage, states] of source) {
    const current = previous.get(stage) ?? new Map();
    copyMap(current, states);
    target.set(stage, current);
  }
}
function assignD3DContext(target, source) {
  d3dSamplerStages(target);
  const { states, samplers, samplerStages, stages, ...values } = source;
  Object.assign(target, values);
  copyMap(target.states, states);
  copyMap(target.samplers, samplers);
  copyStageMaps(target.stages, stages);
  const nonzero = new Map(samplerStages);
  nonzero.delete(0);
  copyStageMaps(target.samplerStages, nonzero);
  target.samplerStages.set(0, target.samplers);
  return target;
}
export function createD3DContext({
  depthStencilEnabled = false,
  magFilter = 2,
  minFilter = 2,
  multisampleAntialias = 0,
} = {}) {
  const { states, samplers } = particleRenderState();
  const context = {
    states,
    samplers,
    samplerStages: new Map([[0, samplers]]),
    stages: new Map(),
    lastDrawType: 7,
    lastBlend: 7,
    depthStencilEnabled,
    magFilter,
    minFilter,
    multisampleAntialias,
  };
  nativeD3DContexts.add(context);
  return context;
}
// Reinitialization preserves the existing context and Map aliases held by borrowers.
export function resetD3DContext(context, options) {
  return assignD3DContext(context, createD3DContext(options));
}
export function snapshotD3DContext(context) {
  const samplerStages = d3dSamplerStages(context);
  return {
    ...context,
    states: [...context.states],
    samplers: [...context.samplers],
    // Stage zero is saved only in samplers, never a second time here.
    samplerStages: [...samplerStages]
      .filter(([stage]) => stage !== 0)
      .map(([stage, states]) => [stage, [...states]]),
    stages: [...context.stages].map(([stage, states]) => [stage, [...states]]),
  };
}
export function restoreD3DContext(state, context = null) {
  const samplers = new Map(state.samplers),
    samplerStages = new Map([[0, samplers]]);
  for (const [stage, states] of state.samplerStages) {
    if (!Number.isInteger(stage) || stage <= 0 || stage > 0xffffffff || samplerStages.has(stage))
      throw new Error('Invalid current D3D sampler stage checkpoint');
    samplerStages.set(stage, new Map(states));
  }
  const restored = {
    ...state,
    states: new Map(state.states),
    samplers,
    samplerStages,
    stages: new Map(state.stages.map(([stage, states]) => [stage, new Map(states)])),
  };
  nativeD3DContexts.add(restored);
  return context ? assignD3DContext(context, restored) : restored;
}

function usesTextureAndDiffuse([a, b]) {
  return (a === 0 && b === 2) || (a === 2 && b === 0);
}

export function particleRenderState(blendMode = 0, renderStates = [], samplerStates = []) {
  const blend = PARTICLE_BLEND_FACTORS[blendMode] || PARTICLE_BLEND_FACTORS[0],
    states = new Map(stateDefaults),
    samplers = new Map([
      [1, 2],
      [2, 2],
      [3, 1],
      [4, 0],
      [5, 2],
      [6, 2],
      [7, 0],
      [8, 0],
      [9, 0],
      [10, 1],
      [11, 0],
      [12, 0],
      [13, 0],
    ]);
  states.set(19, blend.d3dSource);
  states.set(20, blend.d3dDestination);
  for (const [id, value] of values(renderStates)) {
    if (!states.has(id))
      throw new Error(
        `PPI D3D render state ${id} requires a graphics capability outside transformed particle draws`,
      );
    states.set(id, value >>> 0);
  }
  for (const [id, value] of values(samplerStates)) {
    if (!samplers.has(id)) throw new Error(`Unknown PPI D3D sampler state ${id}`);
    if ([1, 2, 3].includes(id) && (value < 1 || value > 5))
      throw new Error(`Invalid PPI address mode ${value}`);
    if ([5, 6].includes(id) && ![1, 2, 3].includes(value))
      throw new Error(`PPI filter ${value} is not a D3D9 2D texture min/magnification filter`);
    if (id === 7 && value > 2) throw new Error(`Invalid PPI mip filter ${value}`);
    if (id === 12 && value)
      throw new Error('PPI multielement textures require an image source with multiple elements');
    samplers.set(id, value >>> 0);
  }
  if (states.get(7) > 2) throw new Error('Invalid PPI depth-buffer mode');
  if (states.get(9) > 2)
    throw new Error('PPI Phong shading is not a transformed diffuse-vertex capability');
  for (const key of [23, 25, 56, 189])
    if (states.get(key) < 1 || states.get(key) > 8)
      throw new Error(`Invalid PPI comparison state ${key}`);
  for (const key of [35, 140])
    if (states.get(key) > 3) throw new Error(`Invalid PPI fog mode ${states.get(key)}`);
  if (states.get(8) < 1 || states.get(8) > 3 || states.get(22) < 1 || states.get(22) > 3)
    throw new Error('Invalid PPI fill/cull mode');
  return { states, samplers };
}

const rgbaAlphaMask = new Uint32Array(Uint8Array.of(0, 0, 0, 255).buffer)[0];
function inspectAlignedTexturePixels(pixels) {
  const rgba = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length / 4),
    end = rgba.length - (rgba.length % 8);
  let i = 0,
    bits = 0;
  // Combine RGB and alpha in one pass, stopping as soon as any alpha byte is nonzero.
  for (; i < end && !(bits & rgbaAlphaMask); i += 8)
    bits |=
      rgba[i] |
      rgba[i + 1] |
      rgba[i + 2] |
      rgba[i + 3] |
      rgba[i + 4] |
      rgba[i + 5] |
      rgba[i + 6] |
      rgba[i + 7];
  for (; i < rgba.length && !(bits & rgbaAlphaMask); i++) bits |= rgba[i];
  return bits;
}

const nativeGLShadowStates = new WeakMap();
function glShadowState(gpu) {
  let state = nativeGLShadowStates.get(gpu);
  if (!state) {
    state = {
      blitFramebufferProbed: false,
      drawFbo: null,
      readFbo: null,
      scissorEnabled: false,
      shadowStateValid: false,
      textureSamplerMode: new WeakMap(),
      uberProgram: null,
      effekseerActive: false,
    };
    nativeGLShadowStates.set(gpu, state);
  }
  return state;
}
function bindShadowFramebuffer(gpu, target, fbo) {
  const gl = gpu.gl,
    shadow = glShadowState(gpu);
  gl.bindFramebuffer(target, fbo);
  if (target === gl.FRAMEBUFFER) {
    shadow.drawFbo = fbo;
    shadow.readFbo = fbo;
  } else if (target === gl.DRAW_FRAMEBUFFER) shadow.drawFbo = fbo;
  else if (target === gl.READ_FRAMEBUFFER) shadow.readFbo = fbo;
}
function setShadowScissor(gpu, enabled) {
  const gl = gpu.gl;
  if (enabled) gl.enable(gl.SCISSOR_TEST);
  else gl.disable(gl.SCISSOR_TEST);
  glShadowState(gpu).scissorEnabled = Boolean(enabled);
}

export class ParticlesGL {
  get textures() {
    borrowNativeTextureCache(this);
    return nativeTextureCacheStorage.get(this)?.textures;
  }
  set textures(value) {
    setTextureCacheField(this, 'textures', value);
  }
  get textureRevisions() {
    borrowNativeTextureCache(this);
    return nativeTextureCacheStorage.get(this)?.revisions;
  }
  set textureRevisions(value) {
    setTextureCacheField(this, 'revisions', value);
  }

  constructor(width, height, device) {
    this.canvas = new OffscreenCanvas(width, height);
    this.gl = this.canvas.getContext('webgl2', {
      alpha: false,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      depth: true,
      stencil: true,
    });
    const gl = this.gl;
    if (!gl) throw new Error('Particle rendering requires WebGL2');
    nativeTextureReaders.add(this);
    nativeTexturePorts.set(this, gl);
    this.initializeResources(width, height);
    this.attachGraphicsDevice(device ?? new NativeGraphicsDevice());
    this.lastRebuildError = null;
    this.contextLost = (event) => {
      event.preventDefault();
      this.noticeLoss();
    };
    this.contextRestored = () => {
      if (this.closed) return;
      this.devicePort.restored();
      // The restored event alone does not make resources ready. The shared
      // owner records reconstruction failure and remains not-reset.
      this.devicePort.rebuild().then(
        () => {
          this.lastRebuildError = null;
        },
        (error) => {
          this.lastRebuildError = error;
          this.onDiagnostic?.({
            type: 'graphics-device-rebuild-failed',
            message: error instanceof Error ? error.message : String(error),
          });
        },
      );
    };
    this.canvas.addEventListener('webglcontextlost', this.contextLost);
    this.canvas.addEventListener('webglcontextrestored', this.contextRestored);
  }
  initializeResources(width, height) {
    const gl = this.gl;
    this.anisotropy =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    this.maxAnisotropy = this.anisotropy
      ? gl.getParameter(this.anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)
      : 16;
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(message);
      }
      return s;
    };
    const compileProgram = (vSource, fSource) => {
      const program = gl.createProgram();
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vSource],
        [gl.FRAGMENT_SHADER, fSource],
      ]) {
        const compiled = shader(type, source);
        gl.attachShader(program, compiled);
        gl.deleteShader(compiled);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(program));
      return program;
    };
    this.program = compileProgram(fast2dVertexSource, fast2dFragmentSource);
    gl.useProgram(this.program);
    this.uniform = nativeTextureRecord(
      Object.fromEntries(
        [
          'resolution',
          'backgroundPass',
          'image',
          'directModulation',
          'alphaTest',
          'alphaFunction',
          'alphaReference',
        ].map((n) => [n, gl.getUniformLocation(this.program, n)]),
      ),
    );
    try {
      this.bindingUniforms = describeGLUniforms(gl, this.program);
      this.vertexArray = gl.createVertexArray();
      if (!this.vertexArray) throw new Error('Shared graphics vertex layout allocation failed');
    } catch (error) {
      gl.deleteProgram(this.program);
      this.program = null;
      throw error;
    }
    gl.bindVertexArray(this.vertexArray);
    this.buffer = gl.createBuffer();
    this.effekseerIndexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.effekseerIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 0, gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, 0, gl.STREAM_DRAW);
    for (const [index, size, offset] of [
      [0, 4, 0],
      [1, 4, 16],
      [2, 2, 32],
    ]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 40, offset);
    }
    this.background = gl.createTexture();
    this.destination = gl.createTexture();
    nativeTextureCacheStorage.set(this, {
      textures: new Map(),
      revisions: new WeakMap(),
      settleFns: [],
      settleDirty: true,
      settleVersion: -1,
    });
    nativeGLShadowStates.set(this, {
      blitFramebufferProbed: false,
      drawFbo: null,
      readFbo: null,
      scissorEnabled: false,
      shadowStateValid: false,
      textureSamplerMode: new WeakMap(),
      uberProgram: null,
      effekseerActive: false,
    });
    this.textureTransparency = new WeakMap();
    this.pendingTextureTransparency = new Map();
    this.textureBytes = 0;
    this.textureSizes = new Map();
    this.textureBudget = 256 * 1024 * 1024;
    this.ownedTextures = new Set([this.background, this.destination]);
    gl.uniform1i(this.uniform.image, 0);
    gl.uniform2f(this.uniform.resolution, width, height);
    this.targetTexture = gl.createTexture();
    this.ownedTextures.add(this.targetTexture);
    gl.bindTexture(gl.TEXTURE_2D, this.targetTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.textureParameters();
    this.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.targetTexture,
      0,
    );
    this.depthStencil = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthStencil);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_STENCIL_ATTACHMENT,
      gl.RENDERBUFFER,
      this.depthStencil,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Particle RGBA/depth/stencil framebuffer is incomplete');
    this.primaryTarget = nativeTextureRecord({
      owner: this,
      width,
      height,
      texture: this.targetTexture,
      framebuffer: this.framebuffer,
      contentValid: false,
    });
    this.primaryDepthStencil = nativeTextureRecord({
      owner: this,
      width,
      height,
      format: 75,
      renderbuffer: this.depthStencil,
      validMask: 0,
    });
    this.primaryTarget.depthStencil = this.primaryDepthStencil;
    this.primaryTarget.attachmentsChecked = true;
    this.primaryAttachmentChecks = new WeakMap();
    this.nativeTargets = new Set();
    this.nativeDepth = new Set();
    rememberNativeTextureCache(this);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  attachGraphicsDevice(device) {
    if (this.graphicsDevice === device) return device;
    if (this.graphicsDevice) throw new Error('GPU already has a shared graphics owner');
    this.graphicsDevice = device;
    const source = {
      kind: 'webgl',
      validate: () => {
        settleNativeTextureCache(this);
        return this.resourcesReady();
      },
      rebuild: () => {
        settleNativeTextureCache(this);
        return this.rebuildResources();
      },
    };
    nativeTextureDevices.set(this, { device, source });
    this.devicePort = device.attach(source);
    return device;
  }
  noticeLoss() {
    if (this.closed) return;
    this.invalidateContents();
    this.drawing = false;
    this.activeTarget = null;
    this.nativeBatch = null;
    if (this.graphicsDevice.status !== 'lost') this.devicePort.lost();
  }
  requireDevice() {
    settleNativeTextureCache(this);
    if (this.gl.isContextLost?.()) this.noticeLoss();
    this.graphicsDevice?.requireReady();
    if (this.closed) throw new Error('Graphics backend is closed');
  }
  createBindingCapture() {
    settleNativeTextureCache(this);
    return createGLBindingCapture(this);
  }
  captureBindings(capture) {
    settleNativeTextureCache(this);
    return captureGLBindings(this, capture);
  }
  restoreBindings(capture) {
    settleNativeTextureCache(this);
    glShadowState(this).shadowStateValid = false;
    return restoreGLBindings(this, capture);
  }
  bindVertexLayout() {
    if (!this.vertexArray) throw new Error('Graphics vertex layout is unavailable');
    this.gl.bindVertexArray(this.vertexArray);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
  }
  resourcesReady() {
    settleNativeTextureCache(this);
    const gl = this.gl;
    return (
      !this.closed &&
      !gl.isContextLost() &&
      gl.isProgram(this.program) &&
      gl.getProgramParameter(this.program, gl.LINK_STATUS) &&
      gl.isVertexArray(this.vertexArray) &&
      gl.isBuffer(this.buffer) &&
      gl.isBuffer(this.effekseerIndexBuffer) &&
      gl.isTexture(this.targetTexture) &&
      gl.isFramebuffer(this.framebuffer) &&
      gl.isRenderbuffer(this.depthStencil) &&
      [...textureCacheField(this, 'textures').values()].every((t) => gl.isTexture(t)) &&
      [...this.nativeTargets].every(
        (t) => gl.isTexture(t.texture) && gl.isFramebuffer(t.framebuffer),
      ) &&
      [...this.nativeDepth].every((d) => gl.isTexture(d.texture)) &&
      (!this.depthProgram || gl.isProgram(this.depthProgram.program)) &&
      (!this.blendProgram || gl.isProgram(this.blendProgram.program)) &&
      (!glShadowState(this).uberProgram || gl.isProgram(glShadowState(this).uberProgram.program))
    );
  }
  invalidateContents() {
    for (const target of [this.primaryTarget, ...this.nativeTargets]) target.contentValid = false;
    for (const depth of [this.primaryDepthStencil, ...this.nativeDepth]) depth.validMask = 0;
  }
  rebuildResources() {
    settleNativeTextureCache(this);
    if (this.closed) throw new Error('Graphics backend is closed');
    const primary = this.primaryTarget,
      previousVertexArray = this.vertexArray,
      primaryDepth = this.primaryDepthStencil,
      targets = [...this.nativeTargets],
      depths = [...this.nativeDepth],
      next = Object.create(ParticlesGL.prototype);
    // Build handles in a temporary transaction, not a second device/cache.
    // Current objects are changed only after every required resource validates.
    Object.assign(next, { gl: this.gl, canvas: this.canvas, graphicsDevice: this.graphicsDevice });
    nativeTextureReaders.add(next);
    nativeTexturePorts.set(next, nativeTexturePorts.get(this));
    nativeTextureDevices.set(next, nativeTextureDevices.get(this));
    try {
      next.initializeResources(primary.width, primary.height);
      next.textureBudget = this.textureBudget;
      const rebuiltDepth = new Map(
        depths.map((d) => [d, next.allocateDepthStencil(d.width, d.height, d.format)]),
      );
      const rebuiltTargets = new Map(
        targets.map((t) => {
          const fresh = next.allocateRenderTarget(t.width, t.height);
          this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, fresh.framebuffer);
          next.attachDepthStencil(
            fresh,
            t.depthStencil === primaryDepth
              ? next.primaryDepthStencil
              : (rebuiltDepth.get(t.depthStencil) ?? null),
          );
          return [t, fresh];
        }),
      );
      for (const [frame, texture] of textureCacheField(this, 'textures')) {
        settleNativeTextureRead(this, frame);
        next.managedTexture(
          frame,
          this.textureTransparency.has(texture) || this.pendingTextureTransparency.has(texture),
        );
      }
      next.depthProgram = this.depthProgram ? next.depthStateProgram() : null;
      next.blendProgram = this.blendProgram ? next.surfaceBlendProgram() : null;
      if (!next.resourcesReady()) throw new Error('Graphics resources are not reconstructed');
      Object.assign(primaryDepth, next.primaryDepthStencil, { owner: this, validMask: 0 });
      Object.assign(primary, next.primaryTarget, {
        owner: this,
        contentValid: false,
        depthStencil: primaryDepth,
      });
      for (const [depth, fresh] of rebuiltDepth)
        Object.assign(depth, fresh, { owner: this, validMask: 0 });
      for (const [target, fresh] of rebuiltTargets) {
        const depthStencil = target.depthStencil;
        Object.assign(target, fresh, { owner: this, contentValid: false, depthStencil });
      }
      for (const frame of textureCacheField(this, 'textures').keys())
        forgetNativeTextureReader(this, frame);
      for (const frame of textureCacheField(next, 'textures').keys()) {
        forgetNativeTextureReader(next, frame);
        nativeTextureReadOwners.get(frame)?.readers.add(this);
      }
      Object.assign(this, next, {
        primaryTarget: primary,
        primaryDepthStencil: primaryDepth,
        nativeTargets: new Set(targets),
        nativeDepth: new Set(depths),
      });
      nativeTextureCacheStorage.set(this, nativeTextureCacheStorage.get(next));
      nativeGLShadowStates.set(this, nativeGLShadowStates.get(next));
      rememberNativeTextureCache(this);
      if (this.gl.isVertexArray(previousVertexArray))
        this.gl.deleteVertexArray(previousVertexArray);
      this.drawing = false;
      this.activeTarget = null;
      this.nativeBatch = null;
    } catch (error) {
      next.releaseResources();
      throw error;
    } finally {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    }
  }
  snapshotRenderTarget(target = this.primaryTarget) {
    this.requireDevice();
    if (target.owner !== this || target.destroyed)
      throw new Error('Native target belongs to a different or closed graphics device');
    const contentValid = target.contentValid === true;
    return {
      width: target.width,
      height: target.height,
      contentValid,
      rgba: contentValid ? this.pixels(target) : null,
    };
  }
  restoreRenderTarget(target, frame) {
    this.requireDevice();
    if (target.owner !== this || target.destroyed)
      throw new Error('Native target belongs to a different or closed graphics device');
    if (frame.width !== target.width || frame.height !== target.height)
      throw new Error('Native render-target checkpoint dimensions differ');
    if (
      typeof frame.contentValid !== 'boolean' ||
      (frame.contentValid
        ? !(frame.rgba instanceof Uint8Array) ||
          frame.rgba.byteLength !== target.width * target.height * 4
        : frame.rgba !== null)
    )
      throw new TypeError('Invalid native render-target content checkpoint');
    if (frame.contentValid) this.uploadRenderTarget(target, frame);
    else target.contentValid = false;
  }
  requireTargetContent(target) {
    this.requireDevice();
    if (target.owner !== this || target.destroyed)
      throw new Error('Native target belongs to a different or closed graphics device');
    if (target.contentValid !== true) throw new Error('Native target content is undefined');
  }
  requireDepthContent(depth, mask) {
    this.requireDevice();
    // An absent attachment or no requested read has no contents to validate.
    if (depth == null || mask === 0) return;
    const components = depth.format === 75 ? 6 : depth.format === 77 || depth.format === 80 ? 2 : 0;
    if (!components) throw new Error('Native depth/stencil content is undefined for its format');
    const read = mask & components;
    if (!read) return;
    const valid = depth.validMask;
    if (!Number.isInteger(valid) || valid < 0 || valid > 6 || valid & 1 || (valid & read) !== read)
      throw new Error('Native depth/stencil content is undefined');
  }

  get target() {
    return this.activeTarget ?? this.primaryTarget;
  }
  createRenderTarget(width, height, rgba) {
    this.requireDevice();
    return this.allocateRenderTarget(width, height, rgba);
  }
  allocateRenderTarget(width, height, rgba) {
    const gl = this.gl,
      target = nativeTextureRecord({
        owner: this,
        width,
        height,
        texture: gl.createTexture(),
        framebuffer: gl.createFramebuffer(),
        contentValid: rgba != null,
      });
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba ?? null,
    );
    this.textureParameters();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Native render target is incomplete');
    target.depthStencil = null;
    target.attachmentsChecked = true;
    this.nativeTargets.add(target);
    return target;
  }
  createDepthStencil(width, height, format = 75) {
    this.requireDevice();
    return this.allocateDepthStencil(width, height, format);
  }
  allocateDepthStencil(width, height, format) {
    if (![75, 77, 80].includes(format))
      throw new Error(`Native depth/stencil format ${format} needs its precision backend`);
    const gl = this.gl,
      depth = nativeTextureRecord({
        owner: this,
        width,
        height,
        format,
        texture: gl.createTexture(),
        validMask: 0,
      });
    gl.bindTexture(gl.TEXTURE_2D, depth.texture);
    if (format === 75)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH24_STENCIL8,
        width,
        height,
        0,
        gl.DEPTH_STENCIL,
        gl.UNSIGNED_INT_24_8,
        null,
      );
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        format === 80 ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24,
        width,
        height,
        0,
        gl.DEPTH_COMPONENT,
        format === 80 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
        null,
      );
    this.textureParameters();
    this.nativeDepth.add(depth);
    return depth;
  }
  attachDepthStencil(target, depthStencil) {
    if (target.attachmentsChecked && target.depthStencil === depthStencil) return;
    const gl = this.gl;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, null, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, null, 0);
    if (depthStencil) {
      const attachment =
        depthStencil.format === 75 ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT;
      if (depthStencil.renderbuffer)
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          attachment,
          gl.RENDERBUFFER,
          depthStencil.renderbuffer,
        );
      else
        gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, depthStencil.texture, 0);
    }
    target.depthStencil = depthStencil;
    target.attachmentsChecked = false;
    // A frame can switch between two owned depth surfaces on the primary target.
    // Their storage is fixed, and reconstruction starts with a fresh cache.
    const checks =
      target === this.primaryTarget &&
      depthStencil &&
      (depthStencil === this.primaryDepthStencil || this.nativeDepth?.has(depthStencil))
        ? this.primaryAttachmentChecks
        : null;
    const verified = checks?.get(depthStencil);
    const depthHandle = depthStencil?.renderbuffer ?? depthStencil?.texture;
    const canReuse =
      verified &&
      verified.framebuffer === target.framebuffer &&
      verified.color === target.texture &&
      verified.width === target.width &&
      verified.height === target.height &&
      verified.depthHandle === depthHandle &&
      verified.depthWidth === depthStencil.width &&
      verified.depthHeight === depthStencil.height &&
      verified.format === depthStencil.format &&
      !gl.isContextLost();
    if (!canReuse) {
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Native render target/depth combination is incomplete');
      checks?.set(depthStencil, {
        framebuffer: target.framebuffer,
        color: target.texture,
        width: target.width,
        height: target.height,
        depthHandle,
        depthWidth: depthStencil.width,
        depthHeight: depthStencil.height,
        format: depthStencil.format,
      });
    }
    target.attachmentsChecked = true;
  }
  withRenderTarget(target, callback, { depthStencil = null, preserveState = false } = {}) {
    const restore = this.enterRenderTarget(target, depthStencil, preserveState);
    try {
      return callback();
    } finally {
      restore();
    }
  }
  async withRenderTargetAsync(
    target,
    callback,
    { depthStencil = null, preserveState = false } = {},
  ) {
    const restore = this.enterRenderTarget(target, depthStencil, preserveState);
    try {
      return await callback();
    } finally {
      restore();
    }
  }
  enterRenderTarget(target, depthStencil, preserveState = false) {
    this.requireDevice();
    if (
      target.owner !== this ||
      target.destroyed ||
      (depthStencil && (depthStencil.owner !== this || depthStencil.destroyed))
    )
      throw new Error(
        'Native render target/depth belongs to a different or closed graphics device',
      );
    const gl = this.gl,
      previous = this.activeTarget,
      previousTarget = this.target,
      previousDepth = previousTarget.depthStencil,
      drawing = this.drawing,
      generation = this.graphicsDevice?.generation;
    let bindings;
    const restore = () => {
      if (
        this.closed ||
        this.graphicsDevice?.generation !== generation ||
        this.graphicsDevice?.ready === false
      )
        return;
      this.activeTarget = previous;
      this.drawing = drawing;
      const restoreGL = () => {
        bindShadowFramebuffer(this, gl.FRAMEBUFFER, previousTarget.framebuffer);
        this.attachDepthStencil(previousTarget, previousDepth);
        if (bindings?.active) this.restoreBindings(bindings);
        else {
          gl.useProgram(this.program);
          gl.uniform2f(this.uniform.resolution, previousTarget.width, previousTarget.height);
          gl.viewport(0, 0, previousTarget.width, previousTarget.height);
        }
      };
      if (!preserveState && this.nativeBatch && !previous) this.nativeBatch.restore ??= restoreGL;
      else restoreGL();
    };
    try {
      if (preserveState) {
        this.drawing = true;
        bindings = this.captureBindings(this.createBindingCapture());
      }
      bindShadowFramebuffer(this, gl.FRAMEBUFFER, target.framebuffer);
      // A native DrawUP often repeats the same pair hundreds of times. Avoid
      // detaching its depth surface and synchronously revalidating the FBO
      // until that attachment actually changes.
      this.attachDepthStencil(target, depthStencil);
      this.activeTarget = target;
      this.drawing = true;
      gl.viewport(0, 0, target.width, target.height);
      gl.useProgram(this.program);
      gl.uniform2f(this.uniform.resolution, target.width, target.height);
      return restore;
    } catch (error) {
      restore();
      throw error;
    }
  }
  beginNativeBatch() {
    this.requireDevice();
    if (this.nativeBatch) throw new Error('Native GPU render batches cannot overlap');
    const batch = { restore: null, generation: this.graphicsDevice?.generation };
    this.nativeBatch = batch;
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      if (this.nativeBatch !== batch) {
        if (
          this.closed ||
          this.graphicsDevice?.generation !== batch.generation ||
          this.graphicsDevice?.ready === false
        )
          return;
        throw new Error('Native GPU render batch ownership changed');
      }
      this.nativeBatch = null;
      batch.restore?.();
    };
  }
  uploadRenderTarget(target, frame, rectangle = [0, 0, target.width, target.height]) {
    this.requireDevice();
    if (target.owner !== this || frame.width !== target.width || frame.height !== target.height)
      throw new Error('Native render-target upload dimensions differ');
    const [x, y, width, height] = rectangle;
    if (
      target.destroyed ||
      !frame.rgba ||
      frame.rgba.byteLength !== target.width * target.height * 4 ||
      !rectangle.every(Number.isInteger) ||
      x < 0 ||
      y < 0 ||
      width < 0 ||
      height < 0 ||
      x + width > target.width ||
      y + height > target.height
    )
      throw new RangeError('Native render-target upload area or source is invalid');
    if (!width || !height) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, frame.width);
    try {
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        x,
        y,
        width,
        height,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        frame.rgba,
        (y * frame.width + x) * 4,
      );
    } finally {
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    }
    if (x === 0 && y === 0 && width === target.width && height === target.height)
      target.contentValid = true;
  }
  destroyRenderTarget(target) {
    if (this.nativeTargets.delete(target)) {
      target.destroyed = true;
      this.gl.deleteFramebuffer(target.framebuffer);
      this.gl.deleteTexture(target.texture);
    }
  }
  destroyDepthStencil(depth) {
    if (this.nativeDepth.delete(depth)) {
      depth.destroyed = true;
      this.gl.deleteTexture(depth.texture);
    }
  }
  surfaceBlendProgram() {
    const gl = this.gl;
    if (!this.blendProgram) {
      const program = gl.createProgram();
      for (const [type, source] of [
        [
          gl.VERTEX_SHADER,
          `#version 300 es
          const vec2 p[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));
          void main(){gl_Position=vec4(p[gl_VertexID],0,1);}`,
        ],
        [
          gl.FRAGMENT_SHADER,
          `#version 300 es
          precision highp float;precision highp int;
          uniform sampler2D nextImage;uniform sampler2D previousImage;
          uniform uint alpha;uniform bool initial;out vec4 color;
          void main(){ivec2 p=ivec2(gl_FragCoord.xy);
            uvec4 b=uvec4(round(texelFetch(nextImage,p,0)*255.0));
            if(initial)b.a=(b.a*alpha)>>8u;
            else{uvec4 a=uvec4(round(texelFetch(previousImage,p,0)*255.0));
              if(a.a==0u)a.rgb=b.rgb;
              b=(a*(256u-alpha)+b*alpha)>>8u;}
            color=vec4(b)/255.0;}`,
        ],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(program));
      this.blendProgram = {
        program,
        uniforms: Object.fromEntries(
          ['nextImage', 'previousImage', 'alpha', 'initial'].map((name) => [
            name,
            gl.getUniformLocation(program, name),
          ]),
        ),
      };
    }
    return this.blendProgram;
  }
  blendTargets(target, next, previous, alpha) {
    this.requireTargetContent(next);
    if (previous) this.requireTargetContent(previous);
    const gl = this.gl;
    this.surfaceBlendProgram();
    if (target === next || target === previous)
      throw new Error('Surface blend inputs must be distinct from its output');
    this.withRenderTarget(target, () => {
      const { program, uniforms } = this.blendProgram;
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, next.texture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, (previous ?? next).texture);
      gl.uniform1i(uniforms.nextImage, 0);
      gl.uniform1i(uniforms.previousImage, 1);
      gl.uniform1ui(uniforms.alpha, Math.max(0, Math.min(256, alpha)));
      gl.uniform1i(uniforms.initial, Number(!previous));
      for (const capability of [
        gl.BLEND,
        gl.DEPTH_TEST,
        gl.STENCIL_TEST,
        gl.SCISSOR_TEST,
        gl.CULL_FACE,
        gl.POLYGON_OFFSET_FILL,
        gl.DITHER,
      ])
        gl.disable(capability);
      glShadowState(this).scissorEnabled = false;
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.stencilMask(0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const error = this.#checkedError();
      if (error) throw new Error(`Surface blend failed: 0x${error.toString(16)}`);
      target.contentValid = true;
      // The fixed-function shader also has a sampler at unit 1. Leaving a
      // model target there would form a feedback loop on its next redraw,
      // even when that shader's destination-copy branch is disabled.
      gl.bindTexture(gl.TEXTURE_2D, this.destination);
      gl.activeTexture(gl.TEXTURE0);
    });
  }
  depthStateProgram() {
    if (this.depthProgram) return this.depthProgram;
    const gl = this.gl,
      program = gl.createProgram(),
      sources = [
        [
          gl.VERTEX_SHADER,
          `#version 300 es
        const vec2 p[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));
        void main(){gl_Position=vec4(p[gl_VertexID],0,1);}`,
        ],
        [
          gl.FRAGMENT_SHADER,
          `#version 300 es
        precision highp float;precision highp int;uniform sampler2D image;uniform int mode;uniform int selector;out vec4 color;
        void main(){
          if(mode==0){uint d=uint(round(texelFetch(image,ivec2(gl_FragCoord.xy),0).r*16777215.0));color=vec4(float(d>>16u),float((d>>8u)&255u),float(d&255u),0)/255.0;}
          else if(mode==1)color=vec4(1,0,0,1);
          else{vec4 d=round(texelFetch(image,ivec2(gl_FragCoord.xy),0)*255.0);if(selector>=0&&int(d.a)!=selector)discard;gl_FragDepth=(d.r*65536.0+d.g*256.0+d.b)/16777215.0;color=vec4(0);}
        }`,
        ],
      ];
    for (const [type, source] of sources) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program));
    this.depthProgram = {
      program,
      mode: gl.getUniformLocation(program, 'mode'),
      selector: gl.getUniformLocation(program, 'selector'),
      image: gl.getUniformLocation(program, 'image'),
    };
    return this.depthProgram;
  }
  snapshotDepthStencil(depth) {
    this.requireDepthContent(depth, depth.format === 75 ? 6 : 2);
    if (depth.owner !== this) throw new Error('Native depth surface belongs to another device');
    if (depth.renderbuffer) return this.snapshotRenderbufferDepth(depth);
    const gl = this.gl,
      program = this.depthStateProgram(),
      target = this.createRenderTarget(depth.width, depth.height),
      bytes = new Uint8Array(depth.width * depth.height * 4),
      bits = new Uint8Array(bytes.length);
    try {
      this.withRenderTarget(target, () => {
        gl.useProgram(program.program);
        gl.uniform1i(program.image, 0);
        gl.uniform1i(program.mode, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, depth.texture);
        for (const capability of [
          gl.BLEND,
          gl.DEPTH_TEST,
          gl.STENCIL_TEST,
          gl.SCISSOR_TEST,
          gl.CULL_FACE,
          gl.POLYGON_OFFSET_FILL,
          gl.DITHER,
        ])
          gl.disable(capability);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.stencilMask(0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, depth.width, depth.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        if (depth.format === 75) {
          gl.bindTexture(gl.TEXTURE_2D, this.targetTexture);
          gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.DEPTH_STENCIL_ATTACHMENT,
            gl.TEXTURE_2D,
            depth.texture,
            0,
          );
          gl.enable(gl.STENCIL_TEST);
          gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
          gl.uniform1i(program.mode, 1);
          gl.clearColor(0, 0, 0, 0);
          for (let bit = 0; bit < 8; bit++) {
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.stencilFunc(gl.EQUAL, 1 << bit, 1 << bit);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.readPixels(0, 0, depth.width, depth.height, gl.RGBA, gl.UNSIGNED_BYTE, bits);
            for (let i = 0; i < bytes.length; i += 4) if (bits[i]) bytes[i + 3] |= 1 << bit;
          }
        }
      });
      return { width: depth.width, height: depth.height, format: depth.format, bytes };
    } finally {
      this.destroyRenderTarget(target);
    }
  }
  snapshotRenderbufferDepth(depth) {
    const gl = this.gl,
      read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
      draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),
      scissor = gl.isEnabled(gl.SCISSOR_TEST),
      source = gl.createFramebuffer(),
      target = this.createRenderTarget(depth.width, depth.height),
      texture = this.createDepthStencil(depth.width, depth.height, depth.format);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      this.attachDepthStencil(target, texture);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.framebufferRenderbuffer(
        gl.READ_FRAMEBUFFER,
        depth.format === 75 ? gl.DEPTH_STENCIL_ATTACHMENT : gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        depth.renderbuffer,
      );
      gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Native depth renderbuffer read framebuffer is incomplete');
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.framebuffer);
      gl.disable(gl.SCISSOR_TEST);
      gl.blitFramebuffer(
        0,
        0,
        depth.width,
        depth.height,
        0,
        0,
        depth.width,
        depth.height,
        gl.DEPTH_BUFFER_BIT | (depth.format === 75 ? gl.STENCIL_BUFFER_BIT : 0),
        gl.NEAREST,
      );
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
      texture.validMask = depth.format === 75 ? 6 : 2;
      return this.snapshotDepthStencil(texture);
    } finally {
      this.destroyRenderTarget(target);
      this.destroyDepthStencil(texture);
      gl.deleteFramebuffer(source);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
      else gl.disable(gl.SCISSOR_TEST);
    }
  }
  restoreDepthStencil(depth, state) {
    this.requireDevice();
    if (
      depth.owner !== this ||
      state.width !== depth.width ||
      state.height !== depth.height ||
      state.format !== depth.format ||
      state.bytes.length !== depth.width * depth.height * 4
    )
      throw new Error('Native depth/stencil checkpoint does not match its surface');
    const gl = this.gl,
      program = this.depthStateProgram(),
      input = this.createRenderTarget(depth.width, depth.height, state.bytes),
      output = this.createRenderTarget(depth.width, depth.height);
    try {
      this.withRenderTarget(
        output,
        () => {
          gl.useProgram(program.program);
          gl.uniform1i(program.image, 0);
          gl.uniform1i(program.mode, 2);
          gl.uniform1i(program.selector, -1);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, input.texture);
          for (const capability of [
            gl.BLEND,
            gl.STENCIL_TEST,
            gl.SCISSOR_TEST,
            gl.CULL_FACE,
            gl.POLYGON_OFFSET_FILL,
            gl.DITHER,
          ])
            gl.disable(capability);
          gl.colorMask(false, false, false, false);
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.ALWAYS);
          gl.depthMask(true);
          gl.stencilMask(255);
          gl.clearStencil(0);
          gl.clear(gl.STENCIL_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (depth.format === 75) {
            const values = new Set();
            for (let i = 3; i < state.bytes.length; i += 4)
              if (state.bytes[i]) values.add(state.bytes[i]);
            gl.disable(gl.DEPTH_TEST);
            gl.depthMask(false);
            gl.enable(gl.STENCIL_TEST);
            gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
            for (const value of values) {
              gl.stencilFunc(gl.ALWAYS, value, 255);
              gl.uniform1i(program.selector, value);
              gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
          }
        },
        { depthStencil: depth },
      );
      depth.validMask = depth.format === 75 ? 6 : 2;
    } finally {
      this.destroyRenderTarget(input);
      this.destroyRenderTarget(output);
    }
  }
  releaseTextureFrame(frame) {
    settleNativeTextureRead(this, frame);
    const texture = textureCacheField(this, 'textures').get(frame);
    if (!texture) return;
    textureCacheField(this, 'textures').delete(frame);
    markTextureCacheSettleDirty(this);
    forgetNativeTextureReader(this, frame);
    this.textureBytes -= this.textureSizes.get(texture) || 0;
    this.textureSizes.delete(texture);
    this.ownedTextures.delete(texture);
    this.pendingTextureTransparency.delete(texture);
    this.gl.deleteTexture(texture);
  }
  texture(frame, trackTransparency = false) {
    this.requireDevice();
    if (frame.nativeTarget) {
      this.requireTargetContent(frame.nativeTarget);
      if (frame.nativeTarget.owner !== this)
        throw new Error('Native texture belongs to a different graphics device');
      return frame.nativeTarget.texture;
    }
    return this.managedTexture(frame, trackTransparency);
  }
  managedTexture(frame, trackTransparency = false) {
    const owner = nativeTextureReadOwners.get(frame);
    owner?.settle();
    const cached = nativeCachedTexture(this, frame, owner);
    if (cached) return cached;
    settleNativeTextureRead(this, frame, true);
    let texture = textureCacheField(this, 'textures').get(frame);
    if (texture) {
      textureCacheField(this, 'textures').delete(frame);
      textureCacheField(this, 'textures').set(frame, texture);
      if (frame.rgba && textureCacheField(this, 'textureRevisions').get(frame) === frame.revision)
        return texture;
    }
    const gl = this.gl;
    texture ||= gl.createTexture();
    this.ownedTextures.add(texture);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const previousUpload = this.textureTransparency.get(texture);
    const inspectTransparency =
      trackTransparency ||
      previousUpload !== undefined ||
      this.pendingTextureTransparency.has(texture);
    if (inspectTransparency) {
      this.textureTransparency.delete(texture);
      this.pendingTextureTransparency.delete(texture);
    }
    if (frame.rgba) {
      const { width, height } = frame,
        pixels = new Uint8Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.rgba.byteLength);
      let reuse = false,
        upload;
      if (inspectTransparency) {
        let transparent =
            pixels.buffer instanceof ArrayBuffer &&
            pixels.length > 0 &&
            pixels.length === width * height * 4,
          zero = false;
        if (
          transparent &&
          pixels.byteOffset % 4 === 0 &&
          Number.isInteger(width) &&
          Number.isInteger(height) &&
          width > 0 &&
          height > 0
        ) {
          const bits = inspectAlignedTexturePixels(pixels);
          transparent = (bits & rgbaAlphaMask) === 0;
          zero = bits === 0;
        } else
          for (let i = 3; transparent && i < pixels.length; i += 4) transparent = pixels[i] === 0;
        // A dimension record witnesses an earlier checked upload of entirely zero RGBA bytes.
        reuse = zero && previousUpload?.width === width && previousUpload.height === height;
        upload = zero ? { transparent, width, height } : { transparent };
      }
      if (!reuse) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          width,
          height,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
      }
      if (upload) {
        if (upload.transparent) this.pendingTextureTransparency.set(texture, upload);
        else this.textureTransparency.set(texture, upload);
      }
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.canvas || frame);
    }
    this.textureParameters(texture);
    const textures = textureCacheField(this, 'textures');
    const isNewFrame = !textures.has(frame);
    textures.set(frame, texture);
    if (isNewFrame) markTextureCacheSettleDirty(this);
    textureCacheField(this, 'textureRevisions').set(frame, frame.revision);
    const size = frame.width * frame.height * 4;
    this.textureBytes += size - (this.textureSizes.get(texture) || 0);
    this.textureSizes.set(texture, size);
    while (this.textureBytes > this.textureBudget && textures.size > 1) {
      const [key, old] = textures.entries().next().value;
      textures.delete(key);
      markTextureCacheSettleDirty(this);
      forgetNativeTextureReader(this, key);
      this.textureBytes -= this.textureSizes.get(old);
      this.textureSizes.delete(old);
      this.ownedTextures.delete(old);
      this.pendingTextureTransparency.delete(old);
      gl.deleteTexture(old);
    }
    return texture;
  }
  #checkedError(force = false) {
    const pending = this.pendingTextureTransparency.size > 0;
    if (!force && !pending) return this.gl.NO_ERROR;
    const error = this.gl.getError();
    // Publish upload results at the existing error check. An unchecked or failed upload
    // always uses the shader, including during the frame that changed the texture.
    if (error === this.gl.NO_ERROR && pending)
      for (const [texture, upload] of this.pendingTextureTransparency)
        this.textureTransparency.set(texture, upload);
    this.pendingTextureTransparency.clear();
    return error;
  }
  textureParameters(texture = null) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (texture) glShadowState(this).textureSamplerMode.set(texture, 0);
  }
  upload(vertices) {
    const count = vertices.length * 10;
    if (!this.vertexData || this.vertexData.length < count)
      this.vertexData = new Float32Array(Math.max(count, (this.vertexData?.length ?? 128) * 2));
    const data = this.vertexData;
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i],
        at = i * 10;
      data[at] = v.x;
      data[at + 1] = v.y;
      data[at + 2] = v.z;
      data[at + 3] = v.w;
      if (v.diffuse) data.set(v.diffuse, at + 4);
      else {
        data[at + 4] = ((v.color >>> 16) & 255) / 255;
        data[at + 5] = ((v.color >>> 8) & 255) / 255;
        data[at + 6] = (v.color & 255) / 255;
        data[at + 7] = (v.color >>> 24) / 255;
      }
      data[at + 8] = v.u;
      data[at + 9] = v.v;
    }
    // WebGL2's source range avoids allocating a fresh TypedArray view for
    // every mesh/particle draw. Capacity grows only when a larger draw arrives.
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.STREAM_DRAW, 0, count);
  }
  beginFrame(destination = 0xff000000, { preserve = false } = {}) {
    this.requireDevice();
    if (this.drawing) throw new Error('Particle graphics frame is already open');
    this.drawing = true;
    this.activeTarget = null;
    const gl = this.gl;
    bindShadowFramebuffer(this, gl.FRAMEBUFFER, this.framebuffer);
    glShadowState(this).shadowStateValid = true;
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_STENCIL_ATTACHMENT,
      gl.RENDERBUFFER,
      this.depthStencil,
    );
    this.primaryTarget.depthStencil = this.primaryDepthStencil;
    this.primaryTarget.attachmentsChecked = true;
    gl.useProgram(this.program);
    this.bindVertexLayout();
    gl.uniform2f(this.uniform.resolution, this.canvas.width, this.canvas.height);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.stencilMask(0xff);
    setShadowScissor(this, false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    if (preserve) return;
    gl.clearDepth(1);
    gl.clearStencil(0);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    this.primaryDepthStencil.validMask = 6;
    if (typeof destination === 'number') {
      gl.clearColor(...colorVector(destination));
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.primaryTarget.contentValid = true;
      return;
    }
    gl.uniform1i(this.uniform.backgroundPass, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.background);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, destination);
    this.textureParameters();
    const w = this.canvas.width,
      h = this.canvas.height;
    this.upload(
      [
        [0, 0, 0, 0],
        [w, 0, 1, 0],
        [0, h, 0, 1],
        [w, h, 1, 1],
      ].map(([x, y, u, v]) => ({ x, y, z: 0, w: 1, color: 0xffffffff, u, v })),
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.primaryTarget.contentValid = true;
  }
  clear({
    flags,
    color = 0,
    depth = 0x3f800000,
    stencil = 0,
    rectangles = [],
    opaqueTarget = this.frameOpaqueTarget ?? false,
  }) {
    this.requireDevice();
    if (!this.drawing) throw new Error('beginFrame must precede native clear');
    const gl = this.gl;
    bindShadowFramebuffer(this, gl.FRAMEBUFFER, this.target.framebuffer);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.stencilMask(255);
    gl.clearColor(...colorVector(opaqueTarget ? color | 0xff000000 : color));
    gl.clearDepth(bitsFloat(depth));
    gl.clearStencil(stencil);
    const mask =
      (flags & 1 ? gl.COLOR_BUFFER_BIT : 0) |
      (flags & 2 ? gl.DEPTH_BUFFER_BIT : 0) |
      (flags & 4 ? gl.STENCIL_BUFFER_BIT : 0);
    if (rectangles.length) {
      setShadowScissor(this, true);
      for (const [x1, y1, x2, y2] of rectangles) {
        gl.scissor(x1, y1, Math.max(0, x2 - x1), Math.max(0, y2 - y1));
        gl.clear(mask);
      }
    } else {
      setShadowScissor(this, false);
      gl.clear(mask);
    }
    const full =
      !rectangles.length ||
      rectangles.some(
        ([x1, y1, x2, y2]) =>
          x1 <= 0 && y1 <= 0 && x2 >= this.target.width && y2 >= this.target.height,
      );
    if (full) {
      if (flags & 1) this.target.contentValid = true;
      const depth = this.target.depthStencil;
      if (depth && this.target.width >= depth.width && this.target.height >= depth.height)
        depth.validMask |= flags & 6;
    }
  }
  drawTexturePages(draws, { blendMode, context, scissor }) {
    if (draws.length)
      withNativeTextureConsumerScope(this, () =>
        this.#drawGeometry(null, null, { blendMode, context, scissor, texturePages: draws }),
      );
  }
  #bindGeometryTexture(
    frame,
    samplers,
    nativeAnisotropy,
    trackTransparency = false,
    hardwareSample = false,
  ) {
    const gl = this.gl,
      texture = this.texture(frame, trackTransparency),
      samplerModes = glShadowState(this).textureSamplerMode;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (nativeAnisotropy) {
      const aniso = Math.min(this.maxAnisotropy, Math.max(1, samplers.get(10))),
        addrU = samplers.get(1),
        addrV = samplers.get(2),
        mag = samplers.get(5),
        min = samplers.get(6),
        modeKey =
          0x10000 |
          ((addrU & 7) << 0) |
          ((addrV & 7) << 3) |
          ((mag & 7) << 6) |
          ((min & 7) << 9) |
          ((aniso & 31) << 12);
      if (samplerModes.get(texture) !== modeKey) {
        if (this.anisotropy)
          gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
        const addressing = [
          gl.CLAMP_TO_EDGE,
          gl.REPEAT,
          gl.MIRRORED_REPEAT,
          gl.CLAMP_TO_EDGE,
          gl.CLAMP_TO_EDGE,
          gl.CLAMP_TO_EDGE,
        ];
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min === 1 ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag === 1 ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, addressing[addrU]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, addressing[addrV]);
        samplerModes.set(texture, modeKey);
      }
    } else if (hardwareSample && (this.ownedTextures.has(texture) || frame?.nativeTarget)) {
      const addrU = samplers.get(1),
        addrV = samplers.get(2),
        mag = samplers.get(5),
        min = samplers.get(6),
        modeKey =
          0x20000 | ((addrU & 7) << 0) | ((addrV & 7) << 3) | ((mag & 7) << 6) | ((min & 7) << 9);
      if (samplerModes.get(texture) !== modeKey) {
        if (this.anisotropy)
          gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 1);
        const glWrapU =
            addrU === 1 ? gl.REPEAT : addrU === 2 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE,
          glWrapV = addrV === 1 ? gl.REPEAT : addrV === 2 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min === 1 ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag === 1 ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, glWrapU);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, glWrapV);
        samplerModes.set(texture, modeKey);
      }
    } else if (this.anisotropy && (samplerModes.get(texture) ?? 0) & 0x10000) {
      gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 1);
      samplerModes.set(texture, -1);
    }
    return texture;
  }
  #ensureUberProgram() {
    const shadow = glShadowState(this);
    if (shadow.uberProgram) return shadow.uberProgram;
    const gl = this.gl,
      shader = (type, source) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          const message = gl.getShaderInfoLog(s);
          gl.deleteShader(s);
          throw new Error(message);
        }
        return s;
      },
      program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertexSource],
      [gl.FRAGMENT_SHADER, fragmentSource],
    ]) {
      const compiled = shader(type, source);
      gl.attachShader(program, compiled);
      gl.deleteShader(compiled);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(message);
    }
    const uniform = Object.fromEntries(
      [
        'resolution',
        'backgroundPass',
        'effekseerPass',
        'effekseerTextured',
        'effekseerCamera',
        'effekseerProjection',
        'effekseerViewportSize',
        'image',
        'addressMode',
        'filters',
        'borderColor',
        'srgbTexture',
        'textureOperations',
        'directModulation',
        'followingColorOperation',
        'textureColorArgs',
        'textureAlphaArgs',
        'textureFactor',
        'textureConstant',
        'nativeAnisotropy',
        'maxAnisotropy',
        'hardwareSample',
        'srgbWrite',
        'destination',
        'blending',
        'blendFactors',
        'blendOperations',
        'blendConstant',
        'fogEnabled',
        'fogMode',
        'fogParameters',
        'fogColor',
        'lineAntialias',
        'lineSegment',
        'alphaTest',
        'alphaFunction',
        'alphaReference',
      ].map((n) => [n, gl.getUniformLocation(program, n)]),
    );
    gl.useProgram(program);
    gl.uniform1i(uniform.image, 0);
    gl.uniform1i(uniform.destination, 1);
    shadow.uberProgram = { program, uniform };
    return shadow.uberProgram;
  }
  drawGeometry(geometry, frame, options) {
    return this.#drawGeometry(geometry, frame, options);
  }
  #drawGeometry(
    geometry,
    frame,
    {
      blendMode = 0,
      renderStates = [],
      samplerStates = [],
      state,
      context,
      drawType = 0,
      force = false,
      scissor,
      opaqueTarget = this.frameOpaqueTarget ?? false,
      lineViewport = null,
      effekseer = null,
      texturePages = null,
    } = {},
  ) {
    this.requireDevice();
    if (!this.drawing) throw new Error('beginFrame must precede particle drawGeometry');
    context ||= this.frameContext;
    if (effekseer) this.validateEffekseerPacket(effekseer, state, geometry, lineViewport);
    if (context && !state)
      state = advanceD3DContext(context, {
        blendMode,
        drawType,
        force,
        renderStates,
        samplerStates,
      });
    const gl = this.gl,
      { states: s, samplers: t } = effekseer
        ? state
        : particleRenderState(
            blendMode,
            state?.states || renderStates,
            state?.samplers || samplerStates,
          );
    const solidTriangles = s.get(8) === 3 && s.get(9) !== 1 && !s.get(194);
    if (texturePages && !solidTriangles) {
      for (const page of texturePages)
        this.#drawGeometry(page.triangles, page.frame, {
          state,
          context,
          blendMode,
          opaqueTarget,
        });
      return;
    }
    this.requireDepthContent(
      this.target.depthStencil,
      (s.get(7) && ![1, 8].includes(s.get(23)) ? 2 : 0) | (s.get(52) ? 4 : 0),
    );
    if (s.get(27) || s.get(194)) this.requireTargetContent(this.target);
    bindShadowFramebuffer(this, gl.FRAMEBUFFER, this.target.framebuffer);
    const addrU = t.get(1),
      addrV = t.get(2),
      magFilter = t.get(5),
      minFilter = t.get(6),
      srgbTexture = Boolean(t.get(11)),
      anisotropic = magFilter === 3 || minFilter === 3,
      nativeAnisotropy = anisotropic && this.anisotropy && addrU !== 4 && addrV !== 4,
      hardwareSample =
        !nativeAnisotropy &&
        !srgbTexture &&
        (minFilter === 1 || minFilter === 2) &&
        (magFilter === 1 || magFilter === 2) &&
        addrU >= 1 &&
        addrU <= 3 &&
        addrV >= 1 &&
        addrV <= 3;
    let discardTransparentPages = false,
      directModulation = 0,
      colorOperation = 4,
      alphaOperation = 4,
      colorArgs = null,
      alphaArgs = null,
      following = 0,
      textureStage = null;
    // Programmable normal EFK PS replaces texture-stage operations. Keep the
    // inherited stages untouched; ordinary draws still validate/use them.
    if (!effekseer) {
      textureStage = state?.stages?.get(0);
      colorOperation = textureStage?.get(1) ?? 4;
      alphaOperation = textureStage?.get(4) ?? 4;
      colorArgs = [
        textureStage?.get(2) ?? 2,
        textureStage?.get(3) ?? 0,
        textureStage?.get(26) ?? 1,
      ];
      alphaArgs = [
        textureStage?.get(5) ?? 2,
        textureStage?.get(6) ?? 0,
        textureStage?.get(27) ?? 1,
      ];
      for (const operation of [colorOperation, alphaOperation])
        if (operation < 1 || operation > 26 || [17, 22, 23].includes(operation))
          throw new Error(`D3D texture operation ${operation} requires dependent texture sampling`);
      for (const argument of [...colorArgs, ...alphaArgs])
        if (argument & ~63 || (argument & 15) > 6)
          throw new Error(`Invalid D3D texture-stage argument ${argument}`);
      for (const [stage, states] of state?.stages || []) {
        if (!stage || states.get(1) === undefined || states.get(1) === 1) continue;
        if (
          stage === 1 &&
          (states.get(4) ?? 1) === 1 &&
          states.get(1) === 4 &&
          states.get(2) === 33 &&
          states.get(3) === 1
        )
          following = 1; // CURRENT alpha-replicate * CURRENT.
        else if (
          stage === 1 &&
          (states.get(4) ?? 1) === 1 &&
          states.get(1) === 2 &&
          states.get(2) === 17
        )
          following = 2; // Complement CURRENT; no additional texture source.
        else throw new Error(`D3D texture stage ${stage} requires its additional texture source`);
      }
      const alphaFunction = s.get(25);
      // Wireframes can apply antialias coverage even without an explicit line viewport.
      const directBase =
        !lineViewport &&
        s.get(8) === 3 &&
        !s.get(194) &&
        !s.get(28) &&
        (!s.get(15) || alphaFunction === 5 || alphaFunction === 7) &&
        following === 0 &&
        usesTextureAndDiffuse(colorArgs);
      directModulation = !directBase
        ? 0
        : (colorOperation === 4 || colorOperation === 5) &&
            alphaOperation === 4 &&
            usesTextureAndDiffuse(alphaArgs)
          ? colorOperation
          : colorOperation === 4 &&
              alphaOperation === 2 &&
              (alphaArgs[0] === 0 || alphaArgs[0] === 1)
            ? 1
            : 0;
      // A GLSL ES discard precedes framebuffer writes, including depth and stencil.
      discardTransparentPages =
        texturePages &&
        directModulation >= 4 &&
        s.get(15) &&
        (alphaFunction === 5 || (alphaFunction === 7 && (s.get(24) & 255) > 0)) &&
        addrU !== 4 &&
        addrV !== 4 &&
        magFilter !== 3 &&
        minFilter !== 3;
    }
    const useFast2d =
      !effekseer &&
      hardwareSample &&
      directModulation !== 0 &&
      !s.get(194) &&
      !s.get(28) &&
      !s.get(176);
    let activeUniform = this.uniform;
    const shadow = glShadowState(this);
    if (useFast2d) {
      if (shadow.effekseerActive && shadow.uberProgram) {
        gl.useProgram(shadow.uberProgram.program);
        gl.uniform1i(shadow.uberProgram.uniform.effekseerPass, 0);
        shadow.effekseerActive = false;
      }
      gl.useProgram(this.program);
      this.bindVertexLayout();
      gl.uniform2f(this.uniform.resolution, this.target.width, this.target.height);
      gl.uniform1i(this.uniform.backgroundPass, 0);
      gl.uniform1i(this.uniform.directModulation, directModulation);
      gl.uniform1i(this.uniform.alphaTest, Number(Boolean(s.get(15))));
      gl.uniform1i(this.uniform.alphaFunction, s.get(25));
      gl.uniform1f(this.uniform.alphaReference, s.get(24) & 255);
      if (!texturePages) this.#bindGeometryTexture(frame, t, false, false, true);
    } else {
      const uber = this.#ensureUberProgram();
      shadow.effekseerActive = Boolean(effekseer);
      activeUniform = uber.uniform;
      gl.useProgram(uber.program);
      this.bindVertexLayout();
      gl.uniform2f(activeUniform.resolution, this.target.width, this.target.height);
      gl.uniform1i(activeUniform.backgroundPass, 0);
      gl.uniform1i(activeUniform.effekseerPass, Number(Boolean(effekseer)));
      if (effekseer) {
        gl.uniform1i(activeUniform.effekseerTextured, Number(Boolean(frame)));
        gl.uniformMatrix4fv(activeUniform.effekseerCamera, false, effekseer.camera);
        gl.uniformMatrix4fv(activeUniform.effekseerProjection, false, effekseer.projection);
        gl.uniform2f(
          activeUniform.effekseerViewportSize,
          effekseer.viewport[2],
          effekseer.viewport[3],
        );
        if (!frame)
          frame = this.effekseerWhite ??= {
            width: 1,
            height: 1,
            rgba: new Uint8Array([255, 255, 255, 255]),
          };
      }
      if (!texturePages)
        this.#bindGeometryTexture(frame, t, nativeAnisotropy, false, hardwareSample);
      gl.uniform1i(activeUniform.nativeAnisotropy, Number(Boolean(nativeAnisotropy)));
      gl.uniform1i(activeUniform.hardwareSample, Number(hardwareSample));
      gl.uniform1f(activeUniform.maxAnisotropy, Math.min(16, Math.max(1, t.get(10))));
      gl.uniform2i(activeUniform.addressMode, addrU, addrV);
      gl.uniform2i(activeUniform.filters, minFilter, magFilter);
      gl.uniform4fv(activeUniform.borderColor, colorVector(t.get(4)));
      gl.uniform1i(activeUniform.srgbTexture, Number(srgbTexture));
      if (!effekseer) {
        gl.uniform1i(activeUniform.directModulation, directModulation);
        gl.uniform1i(activeUniform.followingColorOperation, following);
        gl.uniform2i(activeUniform.textureOperations, colorOperation, alphaOperation);
        gl.uniform3i(activeUniform.textureColorArgs, ...colorArgs);
        gl.uniform3i(activeUniform.textureAlphaArgs, ...alphaArgs);
        gl.uniform4fv(activeUniform.textureFactor, colorVector(s.get(60)));
        gl.uniform4fv(
          activeUniform.textureConstant,
          colorVector(textureStage?.get(32) ?? 0xffffffff),
        );
      }
      gl.uniform1i(activeUniform.srgbWrite, Number(Boolean(s.get(194))));
      gl.uniform1i(activeUniform.blending, Number(Boolean(s.get(27))));
      gl.uniform4i(
        activeUniform.blendFactors,
        s.get(19),
        s.get(20),
        s.get(206) ? s.get(207) : s.get(19),
        s.get(206) ? s.get(208) : s.get(20),
      );
      gl.uniform2i(activeUniform.blendOperations, s.get(171), s.get(206) ? s.get(209) : s.get(171));
      gl.uniform4fv(activeUniform.blendConstant, colorVector(s.get(193)));
      gl.uniform1i(activeUniform.fogEnabled, Number(Boolean(s.get(28))));
      gl.uniform1i(activeUniform.fogMode, s.get(35));
      gl.uniform4f(
        activeUniform.fogParameters,
        bitsFloat(s.get(36)),
        bitsFloat(s.get(37)),
        bitsFloat(s.get(38)),
        0,
      );
      gl.uniform3fv(activeUniform.fogColor, colorVector(s.get(34)).slice(0, 3));
      gl.uniform1i(activeUniform.lineAntialias, 0);
      gl.uniform1i(activeUniform.alphaTest, Number(Boolean(s.get(15))));
      gl.uniform1i(activeUniform.alphaFunction, s.get(25));
      gl.uniform1f(
        activeUniform.alphaReference,
        effekseer ? Math.fround((s.get(24) & 255) / 255) : s.get(24) & 255,
      );
    }
    const capability = (key, enabled) => (enabled ? gl.enable(key) : gl.disable(key)),
      comparison = [
        null,
        gl.NEVER,
        gl.LESS,
        gl.EQUAL,
        gl.LEQUAL,
        gl.GREATER,
        gl.NOTEQUAL,
        gl.GEQUAL,
        gl.ALWAYS,
      ];
    const factors = [
      null,
      gl.ZERO,
      gl.ONE,
      gl.SRC_COLOR,
      gl.ONE_MINUS_SRC_COLOR,
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.DST_ALPHA,
      gl.ONE_MINUS_DST_ALPHA,
      gl.DST_COLOR,
      gl.ONE_MINUS_DST_COLOR,
      gl.SRC_ALPHA_SATURATE,
      null,
      null,
      gl.CONSTANT_COLOR,
      gl.ONE_MINUS_CONSTANT_COLOR,
    ];
    if ((!factors[s.get(19)] && s.get(19) !== 1) || (!factors[s.get(20)] && s.get(20) !== 1))
      throw new Error('Unsupported PPI source/destination blend factor');
    capability(gl.BLEND, s.get(27) && !s.get(194));
    gl.blendColor(...colorVector(s.get(193)));
    const equations = [
      null,
      gl.FUNC_ADD,
      gl.FUNC_SUBTRACT,
      gl.FUNC_REVERSE_SUBTRACT,
      gl.MIN,
      gl.MAX,
    ];
    if (!equations[s.get(171)]) throw new Error('Invalid PPI blend operation');
    gl.blendEquationSeparate(equations[s.get(171)], equations[s.get(209)] || gl.FUNC_ADD);
    if (s.get(206))
      gl.blendFuncSeparate(
        factors[s.get(19)],
        factors[s.get(20)],
        factors[s.get(207)],
        factors[s.get(208)],
      );
    else {
      gl.blendEquation(equations[s.get(171)]);
      gl.blendFunc(factors[s.get(19)], factors[s.get(20)]);
    }
    // The observed native device does not advertise D3DPRASTERCAPS_WBUFFER.
    // It accepts D3DZB_USEW but retains z depth for XYZRHW draws, including when
    // reciprocal-w ordering disagrees. Match that device profile explicitly.
    capability(gl.DEPTH_TEST, s.get(7));
    gl.depthFunc(comparison[s.get(23)]);
    gl.depthMask(Boolean(s.get(14)));
    capability(gl.CULL_FACE, s.get(22) !== 1);
    gl.frontFace(gl.CCW);
    gl.cullFace(s.get(22) === 2 ? gl.FRONT : gl.BACK);
    capability(gl.DITHER, s.get(26));
    const mask = s.get(168);
    gl.colorMask(
      Boolean(mask & 1),
      Boolean(mask & 2),
      Boolean(mask & 4),
      !opaqueTarget && Boolean(mask & 8),
    );
    capability(gl.STENCIL_TEST, s.get(52));
    setShadowScissor(this, Boolean(s.get(174) || scissor));
    const rectangle = scissor || context?.scissor || [0, 0, this.target.width, this.target.height];
    gl.scissor(
      Math.floor(rectangle[0]),
      Math.floor(rectangle[1]),
      Math.max(0, Math.floor(rectangle[2] - rectangle[0])),
      Math.max(0, Math.floor(rectangle[3] - rectangle[1])),
    );
    const stencil = [
      null,
      gl.KEEP,
      gl.ZERO,
      gl.REPLACE,
      gl.INCR,
      gl.DECR,
      gl.INVERT,
      gl.INCR_WRAP,
      gl.DECR_WRAP,
    ];
    gl.stencilFunc(comparison[s.get(56)], s.get(57), s.get(58));
    gl.stencilMask(s.get(59));
    gl.stencilOp(stencil[s.get(53)], stencil[s.get(54)], stencil[s.get(55)]);
    if (s.get(185)) {
      gl.stencilFuncSeparate(gl.BACK, comparison[s.get(189)], s.get(57), s.get(58));
      gl.stencilOpSeparate(gl.BACK, stencil[s.get(186)], stencil[s.get(187)], stencil[s.get(188)]);
    }
    const factor = bitsFloat(s.get(175)),
      units = bitsFloat(s.get(195)) * 2 ** 24;
    capability(gl.POLYGON_OFFSET_FILL, Boolean(factor || units));
    gl.polygonOffset(factor, units);
    if (effekseer) {
      this.submitEffekseer(effekseer, Boolean(s.get(194)));
      return;
    }
    const submit = (primitive, vertices) => {
      if (s.get(194)) {
        // WebGL has no switchable FRAMEBUFFER_SRGB capability. Copy the native
        // RGBA8 destination before each primitive, decode it for linear-space
        // blending, then encode RGB only. Separate triangles retain overlap,
        // alpha-test, depth/stencil, masks and destination-factor behavior.
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.destination);
        gl.copyTexImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          0,
          0,
          this.target.width,
          this.target.height,
          0,
        );
        this.textureParameters();
        gl.activeTexture(gl.TEXTURE0);
      }
      this.upload(vertices);
      gl.drawArrays(primitive, 0, vertices.length);
    };
    const valid = (vertices) =>
      vertices.every(
        (v) =>
          Number.isFinite(v.x) &&
          Number.isFinite(v.y) &&
          Number.isFinite(v.z) &&
          Number.isFinite(v.w) &&
          v.w !== 0,
      );
    const antialiasedLine = (a, b) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!length) return;
      const dx = (b.x - a.x) / length,
        dy = (b.y - a.y) / length;
      gl.uniform4f(activeUniform.lineSegment, a.x, a.y, b.x, b.y);
      submit(gl.TRIANGLE_STRIP, [
        { ...a, x: a.x - dx * 0.5 + dy, y: a.y - dy * 0.5 - dx },
        { ...b, x: b.x + dx * 0.5 + dy, y: b.y + dy * 0.5 - dx },
        { ...a, x: a.x - dx * 0.5 - dy, y: a.y - dy * 0.5 + dx },
        { ...b, x: b.x + dx * 0.5 - dy, y: b.y + dy * 0.5 + dx },
      ]);
    };
    if (lineViewport) {
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      const flat = s.get(9) === 1,
        [x, y, width, height] = lineViewport,
        bounds = [
          Math.max(0, x, s.get(174) ? rectangle[0] : 0),
          Math.max(0, y, s.get(174) ? rectangle[1] : 0),
          Math.min(this.target.width, x + width, s.get(174) ? rectangle[2] : Infinity),
          Math.min(this.target.height, y + height, s.get(174) ? rectangle[3] : Infinity),
        ];
      if (bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) return;
      if (s.get(176)) {
        setShadowScissor(this, true);
        gl.scissor(bounds[0], bounds[1], bounds[2] - bounds[0], bounds[3] - bounds[1]);
        gl.uniform1i(activeUniform.lineAntialias, 1);
        for (const { vertices } of geometry) {
          if (!valid(vertices)) continue;
          const [a, b] = vertices;
          antialiasedLine(a, flat ? { ...b, color: a.color } : b);
        }
        gl.uniform1i(activeUniform.lineAntialias, 0);
      } else {
        const pixels = [],
          separate = s.get(194);
        for (const { vertices } of geometry) {
          if (!valid(vertices)) continue;
          const [a, b] = vertices;
          appendNativeLinePixels(pixels, a, b, flat, bounds);
          if (pixels.length && (separate || pixels.length >= 65536)) {
            submit(gl.POINTS, pixels);
            pixels.length = 0;
          }
        }
        if (pixels.length) submit(gl.POINTS, pixels);
      }
      return;
    }
    // Within one draw, solid Gouraud triangles share all device state. A
    // triangle list retains their primitive order, winding, blending and
    // depth/stencil effects while avoiding a separate upload per triangle.
    // sRGB's explicit destination-copy path must remain per primitive.
    if (solidTriangles) {
      const discardZeroAlpha =
        directModulation !== 0 &&
        Boolean(s.get(15)) &&
        (s.get(25) === 5 || (s.get(25) === 7 && (s.get(24) & 255) > 0));
      const cullOffscreen = !s.get(176),
        targetW = this.target.width,
        targetH = this.target.height;
      const drawTriangles = (triangles) => {
        const vertices = [];
        for (const particle of triangles) {
          const verts = particle.vertices;
          if (!valid(verts)) continue;
          if (
            discardZeroAlpha &&
            verts.every((v) => (v.diffuse ? v.diffuse[3] <= 0 : v.color >>> 24 === 0))
          )
            continue;
          if (cullOffscreen) {
            let allPosW = true,
              minX = Infinity,
              maxX = -Infinity,
              minY = Infinity,
              maxY = -Infinity;
            for (let i = 0; i < verts.length; i++) {
              const v = verts[i];
              if (v.w <= 0) {
                allPosW = false;
                break;
              }
              if (v.x < minX) minX = v.x;
              if (v.x > maxX) maxX = v.x;
              if (v.y < minY) minY = v.y;
              if (v.y > maxY) maxY = v.y;
            }
            if (allPosW && (maxX < -1 || minX > targetW + 1 || maxY < -1 || minY > targetH + 1))
              continue;
          }
          if (verts.length === 3) vertices.push(...verts);
          else for (const index of [0, 1, 2, 1, 3, 2]) vertices.push(verts[index]);
        }
        if (vertices.length) submit(gl.TRIANGLES, vertices);
      };
      // An ordered set of pages for one graph shares every draw state.
      // Texture storage and per-texture sampler parameters still bind per page.
      if (texturePages)
        for (const page of texturePages) {
          const texture = this.#bindGeometryTexture(
            page.frame,
            t,
            nativeAnisotropy,
            true,
            hardwareSample,
          );
          if (
            !discardTransparentPages ||
            this.textureTransparency.get(texture)?.transparent !== true
          )
            drawTriangles(page.triangles);
        }
      else drawTriangles(geometry);
      return;
    }
    // WRAPn and point-size/lighting inputs belong to vertex processing; the
    // native XYZRHW path retains the supplied UVs and 1-pixel triangle points.
    for (const particle of geometry) {
      if (!valid(particle.vertices)) continue;
      const triangle = particle.vertices.length === 3;
      const renderFaces = triangle
        ? [[0, 1, 2]]
        : [
            [0, 1, 2],
            [1, 3, 2],
          ];
      const faces = (
        triangle
          ? [[0, 1, 2]]
          : [
              [0, 1, 2],
              [2, 1, 3],
            ]
      ).filter((indices) => {
        const [a, b, c] = indices.map((i) => particle.vertices[i]),
          area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        return s.get(22) === 1 || (s.get(22) === 2 ? area <= 0 : area >= 0);
      });
      if (s.get(8) === 1) {
        for (const indices of faces)
          for (const index of indices) submit(gl.POINTS, [particle.vertices[index]]);
      } else if (s.get(8) === 2) {
        if (s.get(176)) {
          gl.disable(gl.CULL_FACE);
          gl.uniform1i(activeUniform.lineAntialias, 1);
          for (const [ia, ib] of faces.flatMap(([a, b, c]) => [
            [a, b],
            [b, c],
            [c, a],
          ])) {
            antialiasedLine(particle.vertices[ia], particle.vertices[ib]);
          }
          gl.uniform1i(activeUniform.lineAntialias, 0);
        } else
          for (const indices of faces)
            submit(
              gl.LINE_LOOP,
              indices.map((i) => particle.vertices[i]),
            );
      } else if (s.get(9) === 1) {
        for (const indices of renderFaces)
          submit(
            gl.TRIANGLES,
            indices.map((i) => ({
              ...particle.vertices[i],
              color: particle.vertices[indices[0]].color,
            })),
          );
      } else if (s.get(194)) {
        for (const indices of renderFaces)
          submit(
            gl.TRIANGLES,
            indices.map((i) => particle.vertices[i]),
          );
      } else {
        submit(triangle ? gl.TRIANGLES : gl.TRIANGLE_STRIP, particle.vertices);
      }
    }
  }
  validateEffekseerPacket(packet, state, geometry, lineViewport) {
    if (geometry !== null || lineViewport)
      throw new Error('Effekseer typed upload requires its own indexed path');
    if (!(state?.states instanceof Map) || !(state?.samplers instanceof Map))
      throw new Error('Effekseer drawing requires current shared device state');
    for (const key of stateDefaults.keys())
      if (!state.states.has(key))
        throw new Error('Effekseer shared render state ' + key + ' is missing');
    for (const key of [1, 2, 4, 5, 6, 10, 11])
      if (!state.samplers.has(key))
        throw new Error('Effekseer shared sampler state ' + key + ' is missing');
    if (state.states.get(28))
      throw new Error('Unverified inherited Effekseer fog-enabled shader branch');
    if (state.states.get(8) !== 3)
      throw new Error('Unverified inherited Effekseer non-solid fill branch');
    if (state.states.get(9) !== 2)
      throw new Error('Effekseer Renderer.Begin Gouraud state is required');
    if (
      !packet.effekseer ||
      !(packet.vertices instanceof Float32Array) ||
      !(packet.indices instanceof Uint16Array) ||
      !Number.isInteger(packet.vertexCount) ||
      packet.vertexCount < 0 ||
      packet.vertexCount > 8000 ||
      packet.vertexCount % 4 ||
      packet.indexCount !== (packet.vertexCount / 4) * 6 ||
      packet.vertices.length < packet.vertexCount * 10 ||
      packet.indices.length < packet.indexCount
    )
      throw new Error('Invalid or unverified Effekseer typed upload range');
    for (const [values, count] of [
      [packet.camera, 16],
      [packet.projection, 16],
      [packet.viewport, 6],
    ]) {
      if (
        !(values instanceof Float32Array) ||
        values.length !== count ||
        !values.every(Number.isFinite)
      )
        throw new Error('Invalid Effekseer current matrix or viewport');
    }
    if (
      packet.viewport[2] <= 0 ||
      packet.viewport[3] <= 0 ||
      packet.viewport[4] < 0 ||
      packet.viewport[5] > 1 ||
      packet.viewport[4] > packet.viewport[5]
    )
      throw new Error('Invalid Effekseer current viewport extent or depth range');
    for (let i = 0; i < packet.vertexCount * 10; i++)
      if (!Number.isFinite(packet.vertices[i]))
        throw new Error('Invalid Effekseer nonfinite typed vertex');
    const order = [3, 1, 0, 3, 0, 2];
    for (let i = 0; i < packet.indexCount; i++)
      if (packet.indices[i] !== Math.floor(i / 6) * 4 + order[i % 6])
        throw new Error('Effekseer original quad order changed');
  }
  submitEffekseer(packet, srgbWrite) {
    const gl = this.gl,
      viewport = gl.getParameter(gl.VIEWPORT),
      depthRange = gl.getParameter(gl.DEPTH_RANGE);
    try {
      gl.viewport(packet.viewport[0], packet.viewport[1], packet.viewport[2], packet.viewport[3]);
      gl.depthRange(packet.viewport[4], packet.viewport[5]);
      this.bindVertexLayout();
      gl.bufferData(gl.ARRAY_BUFFER, packet.vertices, gl.STREAM_DRAW, 0, packet.vertexCount * 10);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.effekseerIndexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, packet.indices, gl.STREAM_DRAW, 0, packet.indexCount);
      if (srgbWrite) {
        // Existing GPU-only destination handling and original triangle order.
        // No vertex objects, CPU projection or pixel readback.
        for (let offset = 0; offset < packet.indexCount; offset += 3) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.destination);
          gl.copyTexImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            0,
            0,
            this.target.width,
            this.target.height,
            0,
          );
          this.textureParameters();
          gl.activeTexture(gl.TEXTURE0);
          gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, offset * 2);
        }
      } else if (packet.indexCount)
        gl.drawElements(gl.TRIANGLES, packet.indexCount, gl.UNSIGNED_SHORT, 0);
    } finally {
      gl.viewport(...viewport);
      gl.depthRange(...depthRange);
    }
  }
  endFrame() {
    if (!this.drawing) throw new Error('Particle graphics frame is not open');
    this.drawPresentation(this.primaryTarget);
    this.endNativeFrame();
    return this.canvas;
  }
  endNativeFrame() {
    if (!this.drawing) throw new Error('Particle graphics frame is not open');
    this.drawing = false;
    bindShadowFramebuffer(this, this.gl.FRAMEBUFFER, null);
  }
  presentPrimaryTo(context, { trustShadowState = false } = {}) {
    const gl = this.gl,
      target = this.primaryTarget,
      canvas = context.canvas,
      { width, height } = target;
    if (
      !canvas ||
      width !== canvas.width ||
      height !== canvas.height ||
      !('blitFramebuffer' in gl) ||
      width !== gl.drawingBufferWidth ||
      height !== gl.drawingBufferHeight
    )
      return false;
    this.requireTargetContent(target);
    const shadow = glShadowState(this),
      useShadow = trustShadowState && shadow.shadowStateValid,
      draw = useShadow ? shadow.drawFbo : gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),
      read = useShadow ? shadow.readFbo : gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
      scissor = useShadow ? shadow.scissorEnabled : gl.isEnabled(gl.SCISSOR_TEST);
    try {
      bindShadowFramebuffer(this, gl.DRAW_FRAMEBUFFER, null);
      bindShadowFramebuffer(this, gl.READ_FRAMEBUFFER, target.framebuffer);
      if (scissor) setShadowScissor(this, false);
      // Convert native top-down rows to the opaque canvas drawing buffer.
      gl.blitFramebuffer(0, 0, width, height, 0, height, width, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      const nativeBlit = !nativeBlitFramebuffer || gl.blitFramebuffer === nativeBlitFramebuffer,
        needsProbe = !shadow.blitFramebufferProbed || !nativeBlit,
        error = this.#checkedError(needsProbe);
      if (error === gl.INVALID_OPERATION) return false;
      if (error !== gl.NO_ERROR)
        throw new Error(`Native presentation blit failed: 0x${error.toString(16)}`);
      if (needsProbe && nativeBlit) shadow.blitFramebufferProbed = true;
      context.reset();
      context.drawImage(this.canvas, 0, 0);
      return true;
    } finally {
      bindShadowFramebuffer(this, gl.DRAW_FRAMEBUFFER, draw);
      bindShadowFramebuffer(this, gl.READ_FRAMEBUFFER, read);
      if (scissor) setShadowScissor(this, true);
    }
  }
  presentTarget(target = this.primaryTarget) {
    if (target.owner !== this || target.destroyed)
      throw new Error('Native presentation target belongs to a different or closed device');
    const gl = this.gl,
      width = this.canvas.width,
      height = this.canvas.height,
      draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),
      read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
      scissor = gl.isEnabled(gl.SCISSOR_TEST),
      viewport = gl.getParameter(gl.VIEWPORT),
      program = gl.getParameter(gl.CURRENT_PROGRAM),
      resolution = gl.getUniform(this.program, this.uniform.resolution),
      background = gl.getUniform(this.program, this.uniform.backgroundPass);
    try {
      if (width !== target.width) this.canvas.width = target.width;
      if (height !== target.height) this.canvas.height = target.height;
      this.drawPresentation(target);
      this.presentationCanvas ??= new OffscreenCanvas(target.width, target.height);
      if (this.presentationCanvas.width !== target.width)
        this.presentationCanvas.width = target.width;
      if (this.presentationCanvas.height !== target.height)
        this.presentationCanvas.height = target.height;
      const context = this.presentationCanvas.getContext('2d', { alpha: false });
      context.reset();
      context.globalCompositeOperation = 'copy';
      context.imageSmoothingEnabled = false;
      context.drawImage(this.canvas, 0, 0);
      return this.presentationCanvas;
    } finally {
      if (this.canvas.width !== width) this.canvas.width = width;
      if (this.canvas.height !== height) this.canvas.height = height;
      bindShadowFramebuffer(this, gl.DRAW_FRAMEBUFFER, draw);
      bindShadowFramebuffer(this, gl.READ_FRAMEBUFFER, read);
      setShadowScissor(this, scissor);
      gl.viewport(...viewport);
      gl.useProgram(this.program);
      gl.uniform2fv(this.uniform.resolution, resolution);
      gl.uniform1i(this.uniform.backgroundPass, Number(background));
      gl.useProgram(program);
    }
  }
  drawPresentation(target) {
    this.requireTargetContent(target);
    const gl = this.gl,
      w = this.canvas.width,
      h = this.canvas.height;
    // Native render-target alpha remains in targetTexture. Presentation ignores
    // that alpha, like a D3D backbuffer, and reverses Y only at the final copy.
    // Keeping native Y in the draw FBO preserves D3D's top-left fill convention.
    bindShadowFramebuffer(this, gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    this.bindVertexLayout();
    gl.uniform2f(this.uniform.resolution, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    setShadowScissor(this, false);
    gl.disable(gl.DITHER);
    gl.colorMask(true, true, true, true);
    gl.uniform1i(this.uniform.backgroundPass, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    this.textureParameters(target.texture);
    this.upload(
      [
        [0, 0, 0, 1],
        [w, 0, 1, 1],
        [0, h, 0, 0],
        [w, h, 1, 0],
      ].map(([x, y, u, v]) => ({ x, y, z: 0, w: 1, color: 0xffffffff, u, v })),
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const error = this.#checkedError();
    if (error !== gl.NO_ERROR)
      throw new Error(`Particle WebGL draw failed: 0x${error.toString(16)}`);
  }
  render(geometry, frame, destination, options = {}) {
    this.beginFrame(destination);
    try {
      this.drawGeometry(geometry, frame, options);
      return this.endFrame();
    } catch (error) {
      this.drawing = false;
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
      throw error;
    }
  }
  pixels(target = this.primaryTarget) {
    settleNativeTextureCache(this);
    this.requireTargetContent(target);
    const gl = this.gl,
      previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
      bytes = new Uint8Array(target.width * target.height * 4);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.framebuffer);
    try {
      gl.readPixels(0, 0, target.width, target.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      return bytes;
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    }
  }
  releaseResources() {
    settleNativeTextureCache(this);
    for (const frame of textureCacheField(this, 'textures')?.keys() ?? [])
      forgetNativeTextureReader(this, frame);
    const gl = this.gl;
    this.pendingTextureTransparency?.clear();
    for (const target of [...(this.nativeTargets ?? [])]) this.destroyRenderTarget(target);
    for (const depth of [...(this.nativeDepth ?? [])]) this.destroyDepthStencil(depth);
    if (this.depthProgram) gl.deleteProgram(this.depthProgram.program);
    if (this.blendProgram) gl.deleteProgram(this.blendProgram.program);
    const shadow = nativeGLShadowStates.get(this);
    if (shadow?.uberProgram) {
      gl.deleteProgram(shadow.uberProgram.program);
      shadow.uberProgram = null;
    }
    for (const texture of this.ownedTextures ?? []) gl.deleteTexture(texture);
    if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
    if (this.depthStencil) gl.deleteRenderbuffer(this.depthStencil);
    if (this.vertexArray) gl.deleteVertexArray(this.vertexArray);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    if (this.effekseerIndexBuffer) gl.deleteBuffer(this.effekseerIndexBuffer);
    if (this.program) gl.deleteProgram(this.program);
  }
  close() {
    if (this.closed) return;
    settleNativeTextureCache(this);
    this.closed = true;
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
    this.devicePort?.retire();
    this.releaseResources();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
const particleMethods = Reflect.ownKeys(ParticlesGL.prototype)
  .filter((key) => key !== 'constructor')
  .map((key) => [key, Object.getOwnPropertyDescriptor(ParticlesGL.prototype, key)]);
const mapMethods = [Map.prototype, WeakMap.prototype].map((prototype) => [
  prototype,
  Reflect.ownKeys(prototype)
    .filter((key) => key !== 'constructor')
    .map((key) => [key, Object.getOwnPropertyDescriptor(prototype, key)]),
]);
const collectionMethods = [Map.prototype, WeakMap.prototype, Set.prototype].map((prototype) => [
  prototype,
  Reflect.ownKeys(prototype)
    .filter((key) => key !== 'constructor')
    .map((key) => [key, Object.getOwnPropertyDescriptor(prototype, key)]),
]);
const collectionBrands = [nativeTextureMapHas, nativeTextureWeakMapHas, nativeTextureSetHas];
const textureMetadataPorts = [
  [
    'textures',
    nativeTextureMapHas,
    Map.prototype,
    [
      ['get', nativeTextureMapGet],
      ['delete', nativeTextureMapDelete],
      ['set', nativeTextureMapSet],
    ],
  ],
  ['revisions', nativeTextureWeakMapHas, WeakMap.prototype, [['get', nativeTextureRevisionGet]]],
];
const textureArrayMethods = Reflect.ownKeys(Array.prototype).map((key) => [
  key,
  Object.getOwnPropertyDescriptor(Array.prototype, key),
]);
function rememberNativeTextureCache(gpu) {
  const extensionFields = [],
    extensionKeys = [];
  for (
    let object = gpu.anisotropy;
    object && object !== Object.prototype;
    object = Object.getPrototypeOf(object)
  ) {
    const keys = Reflect.ownKeys(object);
    extensionKeys.push([object, keys, Object.getPrototypeOf(object)]);
    for (const key of keys)
      extensionFields.push([object, key, Object.getOwnPropertyDescriptor(object, key)]);
  }
  nativeTextureCaches.set(gpu, {
    textures: textureCacheField(gpu, 'textures'),
    revisions: textureCacheField(gpu, 'textureRevisions'),
    uniform: gpu.uniform,
    anisotropy: gpu.anisotropy,
    extensionFields,
    extensionKeys,
    collections: [
      ['textureTransparency', gpu.textureTransparency, 1],
      ['pendingTextureTransparency', gpu.pendingTextureTransparency, 0],
      ['textureSizes', gpu.textureSizes, 0],
      ['ownedTextures', gpu.ownedTextures, 2],
      ['primaryAttachmentChecks', gpu.primaryAttachmentChecks, 1],
      ['nativeTargets', gpu.nativeTargets, 2],
      ['nativeDepth', gpu.nativeDepth, 2],
    ],
  });
}

const textureCachePorts = new Map(
  ['textures', 'textureRevisions'].map((key) => [
    key,
    Object.getOwnPropertyDescriptor(ParticlesGL.prototype, key),
  ]),
);
