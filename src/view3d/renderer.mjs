// SPDX-License-Identifier: MPL-2.0
// Borrowed WebGL2 3D scene renderer integrating with StageRenderer's shared top-down FBO.
import { mat4Identity, mat4Mul, buildBillboardY, buildBillboardXYZ } from './math.mjs';

export const VIEW3D_VERTEX_SHADER = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uMvp;
uniform mat4 uWorld;
uniform mat4 uWorldView;
uniform mat4 uSpotMvp;

uniform vec4 uAmbient;
uniform vec4 uDiffuse;
uniform vec4 uSpecular;
uniform vec4 uDirLight0;
uniform vec4 uCamEye;
uniform float uSpecPower;
uniform vec2 uFogCoef;
uniform vec2 uViewportSize;

uniform int uLightingMode;
uniform int uFogMode;
uniform int uUseTexLight;
uniform int uDiffuseAlphaMode;

out vec4 vColor;
out vec4 vSpecular;
out vec2 vUV0;
out vec2 vUV1;
out float vFogFactor;

void main() {
  vec4 p = vec4(aPos, 1.0);
  vec4 proj = uMvp * p;
  // StageRenderer FBO is top-down (Y-inverted); remap D3D9 Z in [0, w] to GL [-w, w].
  gl_Position = vec4(
    proj.x + proj.w / uViewportSize.x,
    -proj.y + proj.w / uViewportSize.y,
    2.0 * proj.z - proj.w,
    proj.w
  );

  vec4 col = uAmbient * uDiffuse;
  vec4 spec = vec4(0.0);

  if (uLightingMode == 1) {
    col = uDiffuse;
  } else if (uLightingMode == 2) {
    float ndl = dot(aNormal, -uDirLight0.xyz);
    col = (uAmbient * uDiffuse) * ndl;
  } else if (uLightingMode == 3) {
    float ndl = dot(aNormal, -uDirLight0.xyz);
    col = uDiffuse * ndl;
  } else if (uLightingMode == 4 || uLightingMode == 5) {
    vec3 wPos = (uWorld * p).xyz;
    vec3 V = normalize(wPos + uCamEye.xyz);
    vec3 H = normalize(V - uDirLight0.xyz);
    vec3 N = mat3(uWorld) * aNormal;
    float ndl = dot(N, -uDirLight0.xyz);
    float ndh = dot(N, H);
    float specFactor = (ndl > 0.0 && ndh > 0.0)
      ? pow(ndh, clamp(uSpecPower, -128.0, 128.0))
      : 0.0;
    col = (uLightingMode == 4) ? vec4(ndl) : (uAmbient * uDiffuse) * ndl;
    spec = uSpecular * specFactor;
  }

  float fogF = 1.0;
  if (uFogMode != 0) {
    float viewZ = (uWorldView * p).z;
    fogF = clamp(viewZ * uFogCoef.x + uFogCoef.y, 0.0, 1.0);
    if (uFogMode == 1) {
      col *= fogF;
    }
  }

  if (uDiffuseAlphaMode == 1) col.a = 1.0;
  else if (uDiffuseAlphaMode == 2) col.a = 0.0;

  vColor = col;
  vSpecular = spec;
  vUV0 = aUV;
  vFogFactor = fogF;

  if (uUseTexLight != 0) {
    vec4 sClip = uSpotMvp * p;
    float invW = (sClip.w != 0.0) ? (1.0 / sClip.w) : 0.0;
    vec2 sNdc = sClip.xy * invW;
    vUV1 = sNdc * 0.5 + 0.5;
  } else {
    vUV1 = vec2(0.0);
  }
}
`;

export const VIEW3D_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec4 vColor;
in vec4 vSpecular;
in vec2 vUV0;
in vec2 vUV1;
in float vFogFactor;

uniform sampler2D uTex0;
uniform sampler2D uTex1;

uniform int uHasTex0;
uniform int uHasTexLight;
uniform int uTexLightModulatesAlpha;
uniform int uUseSpecular;
uniform int uSpecularAlphaTex;
uniform int uUseColorFog;
uniform vec3 uFogColor;
uniform int uAlphaTestEnable;
uniform float uAlphaRef;

out vec4 oColor;

void main() {
  vec4 diff = clamp(vColor, 0.0, 1.0);
  vec4 cur = diff;

  vec4 t0 = vec4(1.0);
  if (uHasTex0 != 0) {
    t0 = texture(uTex0, vUV0);
    cur = t0 * diff;
  }

  if (uHasTexLight != 0) {
    vec4 tl = texture(uTex1, vUV1);
    cur.rgb *= tl.rgb;
    if (uTexLightModulatesAlpha != 0) {
      cur.a *= tl.a;
    }
  } else if (uUseSpecular != 0) {
    cur.rgb = clamp(cur.rgb + clamp(vSpecular.rgb, 0.0, 1.0), 0.0, 1.0);
    if (uSpecularAlphaTex != 0 && uHasTex0 != 0) {
      cur.a = t0.a;
    }
  }

  if (uAlphaTestEnable != 0 && cur.a < uAlphaRef) {
    discard;
  }

  if (uUseColorFog != 0) {
    cur.rgb = mix(uFogColor, cur.rgb, clamp(vFogFactor, 0.0, 1.0));
  }

  oColor = cur;
}
`;

const UNIFORM_NAMES = Object.freeze([
  'uMvp',
  'uWorld',
  'uWorldView',
  'uSpotMvp',
  'uAmbient',
  'uDiffuse',
  'uSpecular',
  'uDirLight0',
  'uCamEye',
  'uSpecPower',
  'uFogCoef',
  'uViewportSize',
  'uLightingMode',
  'uFogMode',
  'uUseTexLight',
  'uDiffuseAlphaMode',
  'uTex0',
  'uTex1',
  'uHasTex0',
  'uHasTexLight',
  'uTexLightModulatesAlpha',
  'uUseSpecular',
  'uSpecularAlphaTex',
  'uUseColorFog',
  'uFogColor',
  'uAlphaTestEnable',
  'uAlphaRef',
]);

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'unknown shader error';
    gl.deleteShader(shader);
    throw new Error(`View3D GLSL compile failed: ${log}`);
  }
  return shader;
}

function createFallbackStateGuard(gl) {
  const saved = {
    program: gl.getParameter(gl.CURRENT_PROGRAM),
    vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
    arrayBuf: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
    elemBuf: gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING),
    activeTex: gl.getParameter(gl.ACTIVE_TEXTURE),
    depthTest: gl.isEnabled(gl.DEPTH_TEST),
    depthMask: gl.getParameter(gl.DEPTH_WRITEMASK),
    depthFunc: gl.getParameter(gl.DEPTH_FUNC),
    cullFace: gl.isEnabled(gl.CULL_FACE),
    cullMode: gl.getParameter(gl.CULL_FACE_MODE),
    frontFace: gl.getParameter(gl.FRONT_FACE),
    blend: gl.isEnabled(gl.BLEND),
    scissor: gl.isEnabled(gl.SCISSOR_TEST),
    unpackFlipY: gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),
  };
  return () => {
    if (gl.isContextLost?.()) return;
    gl.useProgram(saved.program);
    gl.bindVertexArray(saved.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, saved.arrayBuf);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, saved.elemBuf);
    gl.activeTexture(saved.activeTex);
    if (saved.depthTest) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    gl.depthMask(Boolean(saved.depthMask));
    if (saved.depthFunc) gl.depthFunc(saved.depthFunc);
    if (saved.cullFace) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
    if (saved.cullMode) gl.cullFace(saved.cullMode);
    if (saved.frontFace) gl.frontFace(saved.frontFace);
    if (saved.blend) gl.enable(gl.BLEND);
    else gl.disable(gl.BLEND);
    if (saved.scissor) gl.enable(gl.SCISSOR_TEST);
    else gl.disable(gl.SCISSOR_TEST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, saved.unpackFlipY ?? false);
  };
}

export class View3DRendererGL {
  constructor() {
    this.gpu = null;
    this.gl = null;
    this.generation = -1;
    this.program = null;
    this.uniforms = null;
    this.bindingCapture = null;
    this.whiteTexture = null;
    this.meshCache = new WeakMap();
    this.meshList = [];
    this.textureCache = new Map(); // lowerKey -> { texture, version, clamp }

    // Reusable scratch matrices/vectors
    this._vp = new Float32Array(16);
    this._mvp = new Float32Array(16);
    this._worldView = new Float32Array(16);
    this._spotMvp = new Float32Array(16);
    this._identity = mat4Identity(new Float32Array(16));
    this._dirLight = new Float32Array(4);
    this._camEye = new Float32Array(4);
  }

  #dropHandles(deleteOnGL) {
    const gl = this.gl;
    const canDelete = Boolean(deleteOnGL && gl && !gl.isContextLost?.());
    if (canDelete) {
      for (const entry of this.meshList) {
        if (entry.vao) gl.deleteVertexArray(entry.vao);
        if (entry.vbo) gl.deleteBuffer(entry.vbo);
        if (entry.ibo) gl.deleteBuffer(entry.ibo);
      }
      for (const entry of this.textureCache.values()) {
        if (entry.texture) gl.deleteTexture(entry.texture);
      }
      if (this.whiteTexture) gl.deleteTexture(this.whiteTexture);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.meshCache = new WeakMap();
    this.meshList = [];
    this.textureCache.clear();
    this.whiteTexture = null;
    this.program = null;
    this.uniforms = null;
  }

  #resetTextureUnpackState(gl) {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL !== undefined) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    if (gl.UNPACK_ALIGNMENT !== undefined) gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (gl.UNPACK_ROW_LENGTH !== undefined) gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    if (gl.UNPACK_SKIP_PIXELS !== undefined) gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    if (gl.UNPACK_SKIP_ROWS !== undefined) gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }

  #ensureContext(gpu) {
    const gl = gpu.gl;
    const gen = gpu.graphicsDevice?.generation ?? 0;
    if (this.gpu !== gpu || this.gl !== gl || this.generation !== gen || !this.program) {
      // Only call gl.delete* when still on the same live context; across context loss/rebuild
      // old handles belong to the retired context and are simply discarded.
      const sameLiveGL = this.gl === gl && this.generation === gen;
      this.#dropHandles(sameLiveGL);
      this.gpu = gpu;
      this.gl = gl;
      this.generation = gen;
      this.#initProgram(gl);
    }
  }

  #initProgram(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VIEW3D_VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, VIEW3D_FRAGMENT_SHADER);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || 'unknown link error';
      gl.deleteProgram(program);
      throw new Error(`View3D GLSL link failed: ${log}`);
    }
    this.program = program;
    this.uniforms = Object.create(null);
    for (const name of UNIFORM_NAMES) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }

    // 1x1 opaque white fallback texture.
    const white = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, white);
    this.#resetTextureUnpackState(gl);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.whiteTexture = white;
  }

  #getMesh(gl, primitive) {
    let cached = this.meshCache.get(primitive);
    if (cached) return cached;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, primitive.vertices, gl.STATIC_DRAW);

    const stride = 8 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, primitive.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    cached = { vao, vbo, ibo, indexCount: primitive.indices.length };
    this.meshCache.set(primitive, cached);
    this.meshList.push(cached);
    return cached;
  }

  #getTexture(gl, texRecord, clamp) {
    if (!texRecord) return this.whiteTexture;
    const key = texRecord.key;
    let cached = this.textureCache.get(key);
    if (!cached) {
      const texture = gl.createTexture();
      cached = { texture, version: -1, clamp: null };
      this.textureCache.set(key, cached);
    }

    gl.bindTexture(gl.TEXTURE_2D, cached.texture);
    if (cached.version !== texRecord.version) {
      // Decoded HG-3/image bitmaps are top-down RGBA; upload without Y-flip so v=0 is top.
      this.#resetTextureUnpackState(gl);
      const pixels =
        texRecord.rgba instanceof Uint8Array
          ? texRecord.rgba
          : new Uint8Array(
              texRecord.rgba.buffer,
              texRecord.rgba.byteOffset,
              texRecord.rgba.byteLength,
            );
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        texRecord.width,
        texRecord.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      cached.version = texRecord.version;
      cached.clamp = null;
    }

    const wrap = clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    if (cached.clamp !== clamp) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      cached.clamp = clamp;
    }
    return cached.texture;
  }

  draw(gpu, scene, clockTicks, viewportWidth, viewportHeight) {
    if (!gpu || !gpu.gl || !scene?.rootNode) return 0;
    if (typeof gpu.requireDevice === 'function') gpu.requireDevice();
    if (gpu.drawing === false) {
      throw new Error('View3D rendering requires an open StageRenderer frame');
    }

    const gl = gpu.gl;
    if (gl.isContextLost?.()) return 0;

    const frame = scene.buildRenderFrame(clockTicks, viewportWidth, viewportHeight);
    if (!frame) return 0;

    // Capture GL bindings BEFORE #ensureContext/#initProgram mutates any GL state.
    if (typeof gpu.createBindingCapture === 'function') {
      if (!this.bindingCapture || this.bindingCapture.owner !== gpu) {
        this.bindingCapture = gpu.createBindingCapture();
      }
    } else {
      this.bindingCapture = null;
    }

    let restoreBindings;
    if (
      this.bindingCapture &&
      typeof gpu.captureBindings === 'function' &&
      typeof gpu.restoreBindings === 'function'
    ) {
      gpu.captureBindings(this.bindingCapture);
      restoreBindings = () => gpu.restoreBindings(this.bindingCapture);
    } else {
      restoreBindings = createFallbackStateGuard(gl);
    }

    try {
      this.#ensureContext(gpu);

      const targetFb = gpu.target?.framebuffer ?? gpu.framebuffer;
      if (targetFb !== undefined && typeof gl.bindFramebuffer === 'function') {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targetFb);
      }

      gl.viewport(0, 0, viewportWidth, viewportHeight);
      gl.disable(gl.SCISSOR_TEST);
      if (gl.STENCIL_TEST !== undefined) gl.disable(gl.STENCIL_TEST);
      if (gl.POLYGON_OFFSET_FILL !== undefined) gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindSampler?.(0, null);
      gl.bindSampler?.(1, null);
      gl.colorMask(true, true, true, !gpu.frameOpaqueTarget);

      // Clear depth buffer ONLY before Pass 0 (preserve already-rendered lower-priority 2D color).
      gl.depthMask(true);
      gl.clearDepth(1.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(this.program);

      const u = this.uniforms;
      const { camera, fogCoef, fogColorRGB, passes } = frame;
      mat4Mul(this._vp, camera.proj, camera.view);

      this._camEye[0] = camera.eye[0];
      this._camEye[1] = camera.eye[1];
      this._camEye[2] = camera.eye[2];
      this._camEye[3] = 0;

      gl.uniform2f(u.uViewportSize, viewportWidth, viewportHeight);
      gl.uniform2f(u.uFogCoef, fogCoef[0], fogCoef[1]);
      gl.uniform3f(u.uFogColor, fogColorRGB[0], fogColorRGB[1], fogColorRGB[2]);
      gl.uniform4fv(u.uCamEye, this._camEye);
      gl.uniform1i(u.uTex0, 0);
      gl.uniform1i(u.uTex1, 1);

      for (const pass of passes) {
        const { lights, draws } = pass;
        if (!draws.length) continue;

        gl.uniform4f(
          u.uAmbient,
          lights.ambient[0],
          lights.ambient[1],
          lights.ambient[2],
          lights.ambient[3],
        );

        const dir0 = lights.directional[0]?.direction;
        if (dir0) {
          this._dirLight[0] = dir0[0];
          this._dirLight[1] = dir0[1];
          this._dirLight[2] = dir0[2];
          this._dirLight[3] = 0;
        } else {
          this._dirLight[0] = 0;
          this._dirLight[1] = 0;
          this._dirLight[2] = -1;
          this._dirLight[3] = 0;
        }
        gl.uniform4fv(u.uDirLight0, this._dirLight);

        const spot0 = lights.spot[0] ?? null;

        for (const item of draws) {
          const { node, primitive, material, group, tex0, tltsTexture } = item;

          // Compute MVP based on shader billboard mode.
          if (group.billboardMode === 'Y') {
            buildBillboardY(
              this._mvp,
              node.worldPos,
              node.worldScale,
              camera.eye,
              camera.at,
              camera.view,
              camera.proj,
            );
          } else if (group.billboardMode === 'XYZ') {
            buildBillboardXYZ(this._mvp, node.worldPos, camera.view, camera.proj);
          } else {
            mat4Mul(this._mvp, this._vp, node.worldMatrix);
          }

          mat4Mul(this._worldView, camera.view, node.worldMatrix);

          if (group.useTexLight && spot0) {
            mat4Mul(this._spotMvp, spot0.spotVP, node.worldMatrix);
          } else {
            this._spotMvp.set(this._identity);
          }

          gl.uniformMatrix4fv(u.uMvp, false, this._mvp);
          gl.uniformMatrix4fv(u.uWorld, false, node.worldMatrix);
          gl.uniformMatrix4fv(u.uWorldView, false, this._worldView);
          gl.uniformMatrix4fv(u.uSpotMvp, false, this._spotMvp);

          const diff = material?.diffuse ?? [1, 1, 1, 1];
          const spec = material?.specular ?? [0.95, 0.95, 0.95, 1];
          const reflectivity = material?.reflectivity ?? 0;
          gl.uniform4f(u.uDiffuse, diff[0], diff[1], diff[2], diff[3]);
          gl.uniform4f(u.uSpecular, spec[0], spec[1], spec[2], spec[3]);
          gl.uniform1f(u.uSpecPower, 32.0 - 32.0 * reflectivity);

          const useTex0 = Boolean(group.hasTex0 && tex0);
          const useTexLight = Boolean(group.useTexLight && tltsTexture);
          gl.uniform1i(u.uLightingMode, group.lightingMode);
          gl.uniform1i(u.uFogMode, group.fogMode);
          gl.uniform1i(u.uUseTexLight, useTexLight ? 1 : 0);
          gl.uniform1i(u.uDiffuseAlphaMode, group.diffuseAlphaMode);
          gl.uniform1i(u.uHasTex0, useTex0 ? 1 : 0);
          gl.uniform1i(u.uHasTexLight, useTexLight ? 1 : 0);
          gl.uniform1i(u.uTexLightModulatesAlpha, group.texLightModulatesAlpha ? 1 : 0);
          gl.uniform1i(u.uUseSpecular, group.useSpecular ? 1 : 0);
          gl.uniform1i(u.uSpecularAlphaTex, group.specularAlphaTex ? 1 : 0);
          gl.uniform1i(u.uUseColorFog, group.fogMode === 2 ? 1 : 0);
          gl.uniform1i(u.uAlphaTestEnable, group.alphaTestEnable ? 1 : 0);
          gl.uniform1f(u.uAlphaRef, group.alphaRef);

          // Top-down FBO mirrors winding: D3D CW -> FRONT, D3D CCW -> BACK, None -> disabled.
          if (group.cullMode === 'None') {
            gl.disable(gl.CULL_FACE);
          } else {
            gl.enable(gl.CULL_FACE);
            gl.frontFace(gl.CCW);
            gl.cullFace(group.cullMode === 'CCW' ? gl.BACK : gl.FRONT);
          }

          if (group.alphaBlendEnable === false) {
            gl.disable(gl.BLEND);
          } else {
            gl.enable(gl.BLEND);
            gl.blendEquation(gl.FUNC_ADD);
            if (group.additiveBlend) {
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
            } else {
              gl.blendFuncSeparate(
                gl.SRC_ALPHA,
                gl.ONE_MINUS_SRC_ALPHA,
                gl.ONE,
                gl.ONE_MINUS_SRC_ALPHA,
              );
            }
          }

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, this.#getTexture(gl, useTex0 ? tex0 : null, false));
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(
            gl.TEXTURE_2D,
            this.#getTexture(gl, useTexLight ? tltsTexture : null, true),
          );

          const mesh = this.#getMesh(gl, primitive);
          gl.bindVertexArray(mesh.vao);
          gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
        }
      }

      // Clear depth buffer ONLY after Pass 1 so higher-priority 2D layers draw cleanly.
      gl.depthMask(true);
      gl.clearDepth(1.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      return 1;
    } finally {
      restoreBindings();
    }
  }

  dispose() {
    this.#dropHandles(true);
    this.bindingCapture = null;
    this.gpu = null;
    this.gl = null;
    this.generation = -1;
  }
}
