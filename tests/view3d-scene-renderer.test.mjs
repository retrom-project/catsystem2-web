// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseColladaXML } from '../src/view3d/kxs.mjs';
import { parseSHD } from '../src/view3d/shd.mjs';
import { View3DScene, VIEW3D_STATE_BLOCK_SIZE, packColorAABBGGRR } from '../src/view3d/scene.mjs';
import {
  View3DRendererGL,
  VIEW3D_VERTEX_SHADER,
  VIEW3D_FRAGMENT_SHADER,
} from '../src/view3d/renderer.mjs';

const TEST_SCENE_XML = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA version="1.4.1">
  <library_images>
    <image id="img0"><init_from>tex_wall.bmp</init_from></image>
  </library_images>
  <library_effects>
    <effect id="eff0"><profile_COMMON>
      <newparam sid="s0"><surface type="2D"><init_from>img0</init_from></surface></newparam>
      <newparam sid="sp0"><sampler2D><source>s0</source></sampler2D></newparam>
      <technique sid="common"><lambert><diffuse><texture texture="sp0" texcoord="UV"/></diffuse></lambert></technique>
    </profile_COMMON></effect>
    <effect id="effAlpha"><profile_COMMON>
      <technique sid="common"><lambert><diffuse><color>0.5 0.6 0.7 0.8</color></diffuse></lambert></technique>
    </profile_COMMON></effect>
  </library_effects>
  <library_materials>
    <material id="matWall" name="Wall"><instance_effect url="#eff0"/></material>
    <material id="matGlow" name="Glow">
      <instance_effect url="#effAlpha"/>
      <extra><technique profile="MAYA"><dynamic_attributes>
        <Alpha>1</Alpha>
      </dynamic_attributes></technique></extra>
    </material>
  </library_materials>
  <library_geometries>
    <geometry id="triGeom">
      <mesh>
        <source id="tri-pos">
          <float_array count="9">-1 -1 0  1 -1 0  0 1 0</float_array>
          <technique_common><accessor count="3" stride="3"/></technique_common>
        </source>
        <source id="tri-map1">
          <float_array count="6">0 0  1 0  0.5 1</float_array>
          <technique_common><accessor count="3" stride="2"/></technique_common>
        </source>
        <vertices id="tri-verts"><input semantic="POSITION" source="#tri-pos"/></vertices>
        <triangles count="1" material="mSym">
          <input semantic="VERTEX" source="#tri-verts" offset="0"/>
          <input semantic="TEXCOORD" source="#tri-map1" offset="1"/>
          <p>0 0 1 1 2 2</p>
        </triangles>
      </mesh>
    </geometry>
  </library_geometries>
  <library_cameras>
    <camera id="cam1Shape" name="cam1Shape">
      <optics><technique_common><perspective><yfov>40</yfov><znear>0.01</znear><zfar>500</zfar></perspective></technique_common></optics>
    </camera>
    <camera id="cam2Shape" name="cam2Shape">
      <optics><technique_common><perspective><yfov>50</yfov><znear>0.05</znear><zfar>500</zfar></perspective></technique_common></optics>
    </camera>
  </library_cameras>
  <library_lights>
    <light id="spotA"><technique_common><spot><color>1 1 1</color><falloff_angle>40</falloff_angle></spot></technique_common></light>
    <light id="spotB"><technique_common><spot><color>0.5 0.5 1</color><falloff_angle>60</falloff_angle></spot></technique_common></light>
  </library_lights>
  <library_visual_scenes>
    <visual_scene id="Room" name="Room">
      <node id="wallNode" name="wallNode">
        <rotate sid="rotateY">0 1 0 90</rotate>
        <instance_geometry url="#triGeom">
          <bind_material><technique_common><instance_material symbol="mSym" target="#matWall"/></technique_common></bind_material>
        </instance_geometry>
      </node>
      <node id="glowNode" name="glowNode">
        <translate sid="translate">0 1 -2</translate>
        <instance_geometry url="#triGeom">
          <bind_material><technique_common><instance_material symbol="mSym" target="#matGlow"/></technique_common></bind_material>
        </instance_geometry>
      </node>
      <node id="camA" name="camA">
        <translate sid="translate">0 0 10</translate>
        <instance_camera url="#cam1Shape"/>
        <node id="spotNodeA" name="spotNodeA"><instance_light url="#spotA"/></node>
      </node>
      <node id="camNode13" name="cam11">
        <translate sid="translate">0 0 20</translate>
        <instance_camera url="#cam2Shape"/>
        <node id="spotNodeB" name="spotNodeB"><instance_light url="#spotB"/></node>
      </node>
    </visual_scene>
  </library_visual_scenes>
  <library_animations>
    <animation id="camAnim">
      <source id="t"><float_array count="2">0 1</float_array></source>
      <source id="v"><float_array count="6">0 0 20  10 0 20</float_array><technique_common><accessor count="2" stride="3"/></technique_common></source>
      <sampler id="cam11.translate_camNode13-sampler">
        <input semantic="INPUT" source="#t"/>
        <input semantic="OUTPUT" source="#v"/>
      </sampler>
      <channel source="#cam11.translate_camNode13-sampler" target="camNode13/translate"/>
    </animation>
  </library_animations>
  <scene><instance_visual_scene url="#Room"/></scene>
</COLLADA>`;

function makeSHDBytes(sections) {
  const entries = Object.entries(sections);
  let cursor = 8 + entries.length * 24;
  const meta = [];
  const payloads = [];
  for (const [name, lines] of entries) {
    const buf = Buffer.concat(
      lines.map((l) => Buffer.concat([Buffer.from(l, 'ascii'), Buffer.from([0])])),
    );
    meta.push({ name, lineCount: lines.length, offset: cursor });
    payloads.push(buf);
    cursor += buf.length;
  }
  const out = new Uint8Array(cursor);
  out.set([0x53, 0x48, 0x44, 0x00], 0);
  const view = new DataView(out.buffer);
  view.setUint32(4, entries.length, true);
  meta.forEach((m, i) => {
    const off = 8 + i * 24;
    for (let j = 0; j < Math.min(15, m.name.length); j++) out[off + j] = m.name.charCodeAt(j);
    view.setUint32(off + 16, m.lineCount, true);
    view.setUint32(off + 20, m.offset, true);
  });
  let at = 8 + entries.length * 24;
  for (const b of payloads) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

function createMockWebGL2() {
  const log = [];
  const uniforms = new Map();
  const texParams = new Map();
  let nextId = 1;
  let boundTex = null;
  let activeUnit = 0;
  let contextLost = false;
  const deleted = { shaders: 0, programs: 0, vaos: 0, buffers: 0, textures: 0 };

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_INT: 0x1405,
    TRIANGLES: 0x0004,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    RGBA: 0x1908,
    LINEAR: 0x2601,
    REPEAT: 0x2901,
    CLAMP_TO_EDGE: 0x812f,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    UNPACK_ALIGNMENT: 0x0cf5,
    UNPACK_ROW_LENGTH: 0x0cf2,
    UNPACK_SKIP_ROWS: 0x0cf3,
    UNPACK_SKIP_PIXELS: 0x0cf4,
    FRAMEBUFFER: 0x8d40,
    STENCIL_TEST: 0x0b90,
    POLYGON_OFFSET_FILL: 0x8037,
    DEPTH_BUFFER_BIT: 0x0100,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_TEST: 0x0b71,
    DEPTH_WRITEMASK: 0x0b72,
    DEPTH_FUNC: 0x0b74,
    LEQUAL: 0x0203,
    CULL_FACE: 0x0b44,
    CULL_FACE_MODE: 0x0b45,
    FRONT_FACE: 0x0b46,
    CCW: 0x0901,
    FRONT: 0x0404,
    BACK: 0x0405,
    BLEND: 0x0be2,
    FUNC_ADD: 0x8006,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ONE: 0x0001,
    SCISSOR_TEST: 0x0c11,
    CURRENT_PROGRAM: 0x8b8d,
    VERTEX_ARRAY_BINDING: 0x85b5,
    ARRAY_BUFFER_BINDING: 0x8894,
    ELEMENT_ARRAY_BUFFER_BINDING: 0x8895,
    ACTIVE_TEXTURE: 0x84e0,

    _log: log,
    _uniforms: uniforms,
    _texParams: texParams,
    _deleted: deleted,
    _setLost(v) {
      contextLost = v;
    },

    isContextLost: () => contextLost,
    createShader: (type) => ({ kind: 'shader', type, id: nextId++ }),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader: () => {
      deleted.shaders++;
    },
    createProgram: () => {
      const p = { kind: 'program', id: nextId++ };
      log.push(['createProgram', p.id]);
      return p;
    },
    attachShader: () => {},
    linkProgram: () => {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    deleteProgram: () => {
      deleted.programs++;
    },
    getUniformLocation: (_prog, name) => ({ name }),
    useProgram: (p) => log.push(['useProgram', p?.id ?? null]),
    createVertexArray: () => ({ kind: 'vao', id: nextId++ }),
    bindVertexArray: (v) => log.push(['bindVAO', v?.id ?? null]),
    deleteVertexArray: () => {
      deleted.vaos++;
    },
    createBuffer: () => ({ kind: 'buf', id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    deleteBuffer: () => {
      deleted.buffers++;
    },
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    createTexture: () => {
      const t = { kind: 'tex', id: nextId++ };
      log.push(['createTexture', t.id]);
      return t;
    },
    deleteTexture: () => {
      deleted.textures++;
    },
    bindFramebuffer: (target, fb) => log.push(['bindFramebuffer', target, fb]),
    bindSampler: (unit, sampler) => log.push(['bindSampler', unit, sampler]),
    activeTexture: (unit) => {
      activeUnit = unit - 0x84c0;
      log.push(['activeTexture', activeUnit]);
    },
    bindTexture: (_target, tex) => {
      boundTex = tex;
      log.push(['bindTexture', activeUnit, tex?.id ?? null]);
    },
    pixelStorei: (pname, val) => log.push(['pixelStorei', pname, val]),
    texImage2D: () => log.push(['texImage2D', boundTex?.id ?? null]),
    texParameteri: (_target, pname, param) => {
      if (boundTex) {
        let entry = texParams.get(boundTex.id);
        if (!entry) {
          entry = {};
          texParams.set(boundTex.id, entry);
        }
        entry[pname] = param;
      }
      log.push(['texParameteri', boundTex?.id ?? null, pname, param]);
    },
    viewport: (...a) => log.push(['viewport', ...a]),
    enable: (cap) => log.push(['enable', cap]),
    disable: (cap) => log.push(['disable', cap]),
    depthMask: (m) => log.push(['depthMask', m]),
    depthFunc: (f) => log.push(['depthFunc', f]),
    clearDepth: (d) => log.push(['clearDepth', d]),
    clear: (mask) => log.push(['clear', mask]),
    colorMask: (r, g, b, a) => log.push(['colorMask', r, g, b, a]),
    frontFace: (f) => log.push(['frontFace', f]),
    cullFace: (m) => log.push(['cullFace', m]),
    blendEquation: (eq) => log.push(['blendEquation', eq]),
    blendFunc: (s, d) => log.push(['blendFunc', s, d]),
    blendFuncSeparate: (sr, dr, sa, da) => log.push(['blendFuncSeparate', sr, dr, sa, da]),
    uniform1i: (loc, v) => loc && uniforms.set(loc.name, v),
    uniform1f: (loc, v) => loc && uniforms.set(loc.name, v),
    uniform2f: (loc, a, b) => loc && uniforms.set(loc.name, [a, b]),
    uniform3f: (loc, a, b, c) => loc && uniforms.set(loc.name, [a, b, c]),
    uniform4f: (loc, a, b, c, d) => loc && uniforms.set(loc.name, [a, b, c, d]),
    uniform4fv: (loc, v) => loc && uniforms.set(loc.name, Array.from(v)),
    uniformMatrix4fv: (loc, _t, v) => loc && uniforms.set(loc.name, Array.from(v)),
    drawElements: (mode, count, type, off) => log.push(['drawElements', mode, count, type, off]),
    getParameter: () => null,
    isEnabled: () => false,
  };
  return gl;
}

test('View3DScene camera/spotlight coupling, animation binding, reparent cycle guard, overrides, and checkpoints', () => {
  const asset = parseColladaXML(TEST_SCENE_XML, { modelName: 'room' });
  const scene = new View3DScene();
  scene.loadBaseScene(asset, 'room');

  // Immediately on load (before selectCamera), only the first registered camera (camA) is active
  // and visible; cam11 and its child spotNodeB are hidden so spotCount is 1 (not 2).
  assert.equal(scene.activeCameraName, 'camA');
  assert.equal(scene.getNodeVisible('camA'), 1);
  assert.equal(scene.getNodeVisible('cam11'), 0);
  let frame = scene.buildRenderFrame(0, 800, 600);
  assert.equal(frame.passes[0].draws.length, 1);
  assert.equal(frame.passes[1].draws.length, 1); // Glow has <Alpha>1</Alpha> on material
  assert.equal(frame.passes[0].lights.spot.length, 1);
  assert.equal(frame.passes[0].lights.spot[0].light.id, 'spotA');

  // Switch to cam11 (whose XML id is camNode13): spotB becomes active, spotA hidden.
  assert.equal(scene.selectCamera('cam11'), true);
  frame = scene.buildRenderFrame(0, 800, 600);
  assert.equal(frame.passes[0].lights.spot.length, 1);
  assert.equal(frame.passes[0].lights.spot[0].light.id, 'spotB');

  // Unknown camera name is a no-op and must not wipe activeCamera or hide cameras.
  assert.equal(scene.selectCamera('no_such_camera'), false);
  assert.equal(scene.activeCameraName, 'cam11');
  assert.equal(scene.getNodeVisible('cam11'), 1);

  // Slot 560 offsetPos rotates by local orientation (wallNode is rotated +90 deg around Y:
  // local (0, 0, -10) rotates to (-10, 0, 0)) and does NOT force permanent redraws after update.
  scene.setNodeOffset('wallNode', [0, 0, -10, 0], [1, 1, 1, 1], [0, 0, 0, 1]);
  assert.equal(scene.needsRedraw(0), true);
  scene.buildRenderFrame(0, 800, 600);
  const wallNode = scene.findNode('room', 'wallNode');
  assert.ok(Math.abs(wallNode.worldPos[0] - -10) < 1e-4);
  assert.ok(Math.abs(wallNode.worldPos[2]) < 1e-4);
  assert.equal(scene.needsRedraw(0), false);

  // Animation playback on cam11 (dual target/sampler binding): 1 -> 1 -> 0
  scene.playAnimation('cam11', 10, 100);
  assert.equal(scene.isAnimationPlaying('cam11'), 1);
  scene.update(60, false);
  const cam11Node = scene.findNode('room', 'cam11');
  assert.ok(Math.abs(cam11Node.worldPos[0] - 5) < 1e-4);
  assert.equal(scene.getAnimationElapsed('cam11', 60), 50);

  // Seek preserves span and updates elapsed ticks
  scene.seekAnimation('cam11', 60, 80);
  assert.equal(scene.getAnimationElapsed('cam11', 60), 80);
  scene.update(90, false);
  assert.equal(scene.isAnimationPlaying('cam11'), 0);
  assert.ok(Math.abs(cam11Node.worldPos[0] - 10) < 1e-4);

  // Reparenting + cycle guard
  assert.equal(scene.reparentNode('glowNode', 'wallNode'), true);
  assert.equal(scene.reparentNode('wallNode', 'glowNode'), false); // cycle rejected
  assert.equal(scene.reparentNode('wallNode', 'wallNode'), false); // self rejected
  assert.equal(scene.reparentNode('glowNode', ''), true); // back to root

  // Material diffuse cfade (0xAABBGGRR)
  const colorWord = packColorAABBGGRR([0.2, 0.4, 0.6, 0.8]);
  assert.equal(scene.setMaterialDiffuse('Wall', colorWord), true);
  assert.equal(scene.getMaterialDiffuse('Wall'), colorWord);

  // Global tlts + shader overrides + 0x824-byte block save/load round-trip
  scene.setGlobalTexture(0, 'tex_light2');
  scene.setShaderOverride('room:wallNode', 'TexLightFogB');
  scene.setShaderOverride('Glow', 'BillboardXYZ2');
  const block = scene.saveOverridesBlock();
  assert.equal(block.byteLength, VIEW3D_STATE_BLOCK_SIZE);
  const parsedBlock = scene.parseOverridesBlock(block);
  assert.equal(parsedBlock.tltsTexName, 'tex_light2');
  assert.deepEqual(parsedBlock.overrides, [
    ['room:wallnode', 'TexLightFogB'],
    ['room:glow', 'BillboardXYZ2'],
  ]);
  assert.equal(scene.parseOverridesBlock(new Uint8Array(VIEW3D_STATE_BLOCK_SIZE)), null);

  // Fog D3DCOLOR (0xAARRGGBB)
  scene.setFog(0x00112233, 50, 700);
  const fogFrame = scene.buildRenderFrame(90, 800, 600);
  assert.ok(Math.abs(fogFrame.fogColorRGB[0] - 0x11 / 255) < 1e-5);
  assert.ok(Math.abs(fogFrame.fogColorRGB[1] - 0x22 / 255) < 1e-5);
  assert.ok(Math.abs(fogFrame.fogColorRGB[2] - 0x33 / 255) < 1e-5);

  // Full checkpoint snapshot & restoreState
  const snap = scene.snapshot();
  const scene2 = new View3DScene();
  scene2.loadBaseScene(asset, 'room');
  scene2.restoreState(snap);
  assert.equal(scene2.activeCameraName, 'cam11');
  assert.equal(scene2.getMaterialDiffuse('Wall'), colorWord);
  assert.equal(scene2.tltsTexName, 'tex_light2');
  assert.equal(scene2.fogStart, 50);
  assert.equal(scene2.fogEnd, 700);
});

test('View3DRendererGL enforces depth-only clears, top-down FBO culling, CLAMP_TO_EDGE tlts, binding capture, and context loss rebuild', () => {
  assert.ok(VIEW3D_VERTEX_SHADER.includes('-proj.y'));
  assert.ok(VIEW3D_VERTEX_SHADER.includes('2.0 * proj.z - proj.w'));
  assert.ok(VIEW3D_FRAGMENT_SHADER.includes('uAlphaRef'));

  const asset = parseColladaXML(TEST_SCENE_XML, { modelName: 'room' });
  const scene = new View3DScene();
  scene.loadBaseScene(asset, 'room');
  scene.registerTexture('tex_wall', { width: 2, height: 2, rgba: new Uint8Array(16).fill(255) });
  scene.setGlobalTexture(0, 'tex_light2', {
    width: 2,
    height: 2,
    rgba: new Uint8Array(16).fill(200),
  });

  const texLightShd = parseSHD(
    makeSHDBytes({
      SHADER: ['GROUP = 0', 'TYPE = 0x00100013', 'INPUT = I0', 'VS = V0', 'EFFECT = E0'],
      I0: ['0 = M_WORLDVIEWPROJ', '5 = V_DIFFUSE', '6 = M_LT_SPOT_0'],
      V0: ['vs.1.0', 'm4x4 oPos, v0, c0', 'mov oD0, c5'],
      E0: [
        'Texture[0] = <tex0>;',
        'Texture[1] = <tlts>;',
        'CullMode = CW;',
        'AddressU[1] = Clamp;',
      ],
    }),
    'TexLightTest',
  );
  const billAddShd = parseSHD(
    makeSHDBytes({
      SHADER: ['GROUP = 0', 'TYPE = 0x00000003', 'INPUT = I0', 'VS = V0', 'EFFECT = E0'],
      I0: ['0 = M_WVP_BILL_XYZ', '4 = V_AMBDIF'],
      V0: ['vs.1.0', 'm4x4 oPos, v0, c0', 'mov oD0, c4'],
      E0: ['CullMode = None;', 'DestBlend = One;', 'AlphaTestEnable = TRUE;', 'AlphaRef = 0x01;'],
    }),
    'BillAdd',
  );
  scene.registerShader('TexLightTest', texLightShd);
  scene.registerShader('BillAdd', billAddShd);
  scene.setShaderOverride('wallNode', 'TexLightTest');
  scene.setShaderOverride('glowNode', 'BillAdd');
  scene.selectCamera('camA');

  const gl = createMockWebGL2();
  let captured = 0;
  let restored = 0;
  const device = { generation: 1, status: 'ready' };
  const fakeFbo = { id: 'stage-fbo' };
  const gpu = {
    gl,
    drawing: true,
    graphicsDevice: device,
    target: { framebuffer: fakeFbo },
    frameOpaqueTarget: true,
    requireDevice() {},
    createBindingCapture() {
      return { owner: gpu, token: 1 };
    },
    captureBindings() {
      captured++;
      gl._log.push(['captureBindings']);
    },
    restoreBindings() {
      restored++;
      gl._log.push(['restoreBindings']);
    },
  };

  const renderer = new View3DRendererGL();
  assert.equal(renderer.draw(gpu, scene, 0, 800, 600), 1);
  assert.equal(captured, 1);
  assert.equal(restored, 1);

  // Binding capture MUST happen BEFORE any GL program/texture mutation on first draw.
  const capIdx = gl._log.findIndex(([op]) => op === 'captureBindings');
  const firstMutIdx = gl._log.findIndex(
    ([op]) => op === 'createProgram' || op === 'createTexture' || op === 'texImage2D',
  );
  assert.ok(capIdx >= 0 && firstMutIdx > capIdx);

  // Target FBO bound, stencil/polygon-offset disabled, samplers unbound, opaque colorMask alpha=false.
  assert.ok(
    gl._log.some(
      ([op, t, fb]) => op === 'bindFramebuffer' && t === gl.FRAMEBUFFER && fb === fakeFbo,
    ),
  );
  assert.ok(gl._log.some(([op, c]) => op === 'disable' && c === gl.STENCIL_TEST));
  assert.ok(gl._log.some(([op, c]) => op === 'disable' && c === gl.POLYGON_OFFSET_FILL));
  assert.ok(gl._log.some(([op, u, s]) => op === 'bindSampler' && u === 0 && s === null));
  assert.ok(gl._log.some(([op, u, s]) => op === 'bindSampler' && u === 1 && s === null));
  assert.ok(
    gl._log.some(
      ([op, r, g, b, a]) =>
        op === 'colorMask' && r === true && g === true && b === true && a === false,
    ),
  );
  // Unpack state reset cleanly before texture upload.
  assert.ok(
    gl._log.some(([op, p, v]) => op === 'pixelStorei' && p === gl.UNPACK_ROW_LENGTH && v === 0),
  );
  assert.ok(
    gl._log.some(([op, p, v]) => op === 'pixelStorei' && p === gl.UNPACK_SKIP_PIXELS && v === 0),
  );
  assert.ok(
    gl._log.some(([op, p, v]) => op === 'pixelStorei' && p === gl.UNPACK_SKIP_ROWS && v === 0),
  );
  assert.ok(
    gl._log.some(
      ([op, p, v]) =>
        op === 'pixelStorei' && p === gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL && v === false,
    ),
  );

  // Depth-only clears before Pass 0 and after Pass 1; NEVER COLOR_BUFFER_BIT!
  const clears = gl._log.filter(([op]) => op === 'clear').map(([, mask]) => mask);
  assert.deepEqual(clears, [gl.DEPTH_BUFFER_BIT, gl.DEPTH_BUFFER_BIT]);

  // Two draw calls (Pass 0 wallNode + Pass 1 glowNode)
  const draws = gl._log.filter(([op]) => op === 'drawElements');
  assert.equal(draws.length, 2);

  // Pass 0 wallNode uses CW -> frontFace(CCW) + cullFace(FRONT); Pass 1 glowNode disables CULL_FACE + additive blend
  assert.ok(gl._log.some(([op, a]) => op === 'cullFace' && a === gl.FRONT));
  assert.ok(gl._log.some(([op, a]) => op === 'disable' && a === gl.CULL_FACE));
  assert.ok(gl._log.some(([op, s, d]) => op === 'blendFunc' && s === gl.SRC_ALPHA && d === gl.ONE));

  // All pixelStorei UNPACK_FLIP_Y_WEBGL calls must be false
  const flipCalls = gl._log.filter(
    ([op, p]) => op === 'pixelStorei' && p === gl.UNPACK_FLIP_Y_WEBGL,
  );
  assert.ok(flipCalls.length > 0);
  assert.ok(flipCalls.every(([, , val]) => val === false));

  // Verify tex0 uses REPEAT and tlts uses CLAMP_TO_EDGE
  const paramValues = [...gl._texParams.values()];
  assert.ok(paramValues.some((p) => p[gl.TEXTURE_WRAP_S] === gl.REPEAT));
  assert.ok(paramValues.some((p) => p[gl.TEXTURE_WRAP_S] === gl.CLAMP_TO_EDGE));

  // Simulated WebGL context loss + generation bump rebuilds cleanly on new GL context
  const gl2 = createMockWebGL2();
  device.generation = 2;
  gpu.gl = gl2;
  scene.sceneDirty = true;
  assert.equal(renderer.draw(gpu, scene, 1, 800, 600), 1);
  assert.equal(renderer.generation, 2);
  assert.equal(gl2._log.filter(([op]) => op === 'drawElements').length, 2);

  // Explicit disposal cleans up GL resources
  renderer.dispose();
  assert.equal(gl2._deleted.programs, 1);
  assert.ok(gl2._deleted.vaos >= 1);
  assert.ok(gl2._deleted.buffers >= 2);
  assert.ok(gl2._deleted.textures >= 2);
});
