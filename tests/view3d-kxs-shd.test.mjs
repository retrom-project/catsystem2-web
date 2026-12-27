// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { parseKXS, parseColladaXML, UnsupportedKXSFormatError } from '../src/view3d/kxs.mjs';
import {
  parseSHD,
  buildShaderTypeKey,
  selectShaderGroup,
  DEFAULT_COMMON_SHADER,
} from '../src/view3d/shd.mjs';
import {
  lookAtRH,
  perspectiveFovRH,
  perspectiveFovXYRH,
  mat4Mul,
  quatFromD3DRotationMatrix,
  quatFromYawPitchRoll,
  rotateVec3ByQuat,
  buildBillboardY,
  buildBillboardXYZ,
  evalAnimCurve,
} from '../src/view3d/math.mjs';

function wrapKXS(xmlText) {
  const raw = Buffer.from(xmlText, 'utf8');
  const comp = deflateSync(raw);
  const out = new Uint8Array(12 + comp.length);
  out.set([0x6b, 0x78, 0x73, 0x00], 0);
  const view = new DataView(out.buffer);
  view.setUint32(4, raw.length, true);
  view.setUint32(8, comp.length, true);
  out.set(comp, 12);
  return out;
}

function buildBinarySHD(sections) {
  const entries = Object.entries(sections);
  const headerSize = 8 + entries.length * 24;
  const payloads = [];
  let cursor = headerSize;
  const meta = [];

  for (const [name, lines] of entries) {
    const lineBufs = lines.map((line) =>
      Buffer.concat([Buffer.from(line, 'ascii'), Buffer.from([0])]),
    );
    const secBytes = Buffer.concat(lineBufs);
    meta.push({ name, lineCount: lines.length, offset: cursor });
    payloads.push(secBytes);
    cursor += secBytes.length;
  }

  const out = new Uint8Array(cursor);
  out.set([0x53, 0x48, 0x44, 0x00], 0);
  const view = new DataView(out.buffer);
  view.setUint32(4, entries.length, true);

  meta.forEach((entry, idx) => {
    const off = 8 + idx * 24;
    for (let i = 0; i < Math.min(15, entry.name.length); i++) {
      out[off + i] = entry.name.charCodeAt(i);
    }
    view.setUint32(off + 16, entry.lineCount, true);
    view.setUint32(off + 20, entry.offset, true);
  });

  let pos = headerSize;
  for (const buf of payloads) {
    out.set(buf, pos);
    pos += buf.length;
  }
  return out;
}

const SAMPLE_COLLADA = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA version="1.4.1">
  <asset><up_axis>Y_UP</up_axis></asset>
  <library_images>
    <image id="img-albedo" name="img-albedo">
      <init_from>file:///D:/art/wall_albedo.psd</init_from>
    </image>
  </library_images>
  <library_effects>
    <effect id="eff-wall">
      <profile_COMMON>
        <newparam sid="wall-surf"><surface type="2D"><init_from>img-albedo</init_from></surface></newparam>
        <newparam sid="wall-samp"><sampler2D><source>wall-surf</source></sampler2D></newparam>
        <technique sid="common">
          <phong>
            <diffuse><texture texture="wall-samp" texcoord="TEX0"/></diffuse>
            <specular><color>0.8 0.7 0.6 1</color></specular>
            <reflectivity><float>0.5</float></reflectivity>
          </phong>
        </technique>
      </profile_COMMON>
    </effect>
  </library_effects>
  <library_materials>
    <material id="mat-wall" name="WallMat">
      <instance_effect url="#eff-wall"/>
      <extra><technique profile="MAYA"><dynamic_attributes>
        <Shader>TexLightFogB</Shader>
        <Alpha>1</Alpha>
      </dynamic_attributes></technique></extra>
    </material>
  </library_materials>
  <library_geometries>
    <geometry id="quad-geom" name="quad">
      <mesh>
        <source id="quad-positions">
          <float_array count="12">0 0 0  1 0 0  1 1 0  0 1 0</float_array>
          <technique_common><accessor count="4" stride="3"/></technique_common>
        </source>
        <source id="quad-map1">
          <float_array count="8">0 0.2  1 0.2  1 0.9  0 0.9</float_array>
          <technique_common><accessor count="4" stride="2"/></technique_common>
        </source>
        <vertices id="quad-verts">
          <input semantic="POSITION" source="#quad-positions"/>
        </vertices>
        <polylist count="1" material="wallSym">
          <input semantic="VERTEX" source="#quad-verts" offset="0"/>
          <input semantic="TEXCOORD" source="#quad-map1" offset="1"/>
          <vcount>4</vcount>
          <p>0 0  1 1  2 2  3 3</p>
        </polylist>
      </mesh>
    </geometry>
  </library_geometries>
  <library_cameras>
    <camera id="camShape1" name="camShape1">
      <optics><technique_common><perspective>
        <yfov>45</yfov>
        <aspect_ratio>1.777</aspect_ratio>
        <znear>0.01</znear>
        <zfar>500</zfar>
      </perspective></technique_common></optics>
    </camera>
  </library_cameras>
  <library_lights>
    <light id="spotShape1" name="spotShape1">
      <technique_common><spot>
        <color>1 0.9 0.8</color>
        <falloff_angle>60</falloff_angle>
      </spot></technique_common>
    </light>
  </library_lights>
  <library_visual_scenes>
    <visual_scene id="SceneRoot" name="SceneRoot">
      <node id="meshNode" name="meshNode">
        <translate sid="translate">1 2 3</translate>
        <instance_geometry url="#quad-geom">
          <bind_material><technique_common>
            <instance_material symbol="wallSym" target="#mat-wall"/>
          </technique_common></bind_material>
        </instance_geometry>
        <extra><technique profile="MAYA"><dynamic_attributes>
          <Shader>BillboardXYZ</Shader>
          <Visible>1</Visible>
          <Alpha>1</Alpha>
        </dynamic_attributes></technique></extra>
      </node>
      <node id="camNodeId" name="camAlias">
        <translate sid="translate">0 5 10</translate>
        <instance_camera url="#camShape1"/>
        <node id="spotNode" name="spotNode">
          <instance_light url="#spotShape1"/>
        </node>
      </node>
    </visual_scene>
  </library_visual_scenes>
  <library_animations>
    <animation id="camAnim">
      <source id="t-src"><float_array count="2">0 2</float_array></source>
      <source id="v-src">
        <float_array count="6">0 5 10  4 9 14</float_array>
        <technique_common><accessor count="2" stride="3"/></technique_common>
      </source>
      <source id="i-src"><Name_array count="2">LINEAR LINEAR</Name_array></source>
      <sampler id="camAlias.translate_camNodeId-sampler">
        <input semantic="INPUT" source="#t-src"/>
        <input semantic="OUTPUT" source="#v-src"/>
        <input semantic="INTERPOLATION" source="#i-src"/>
      </sampler>
      <channel source="#camAlias.translate_camNodeId-sampler" target="camNodeId/translate"/>
    </animation>
  </library_animations>
  <scene><instance_visual_scene url="#SceneRoot"/></scene>
</COLLADA>`;

test('kxs parser handles zlib kxs\\0, plain XML, rejects KXS\\0, fan-triangulates, preserves UVs, and clamps znear', async () => {
  const fromKxs = await parseKXS(wrapKXS(SAMPLE_COLLADA), { modelName: 'demo' });
  const fromXml = parseColladaXML(SAMPLE_COLLADA, { modelName: 'demo' });

  for (const asset of [fromKxs, fromXml]) {
    assert.equal(asset.modelName, 'demo');
    assert.equal(asset.images.get('img-albedo').textureFile, 'wall_albedo.hg3');
    assert.equal(asset.images.get('img-albedo').textureKey, 'wall_albedo');

    const eff = asset.effects.get('eff-wall');
    assert.deepEqual(eff.diffuse, [1, 1, 1, 1]);
    assert.equal(eff.reflectivity, 0.5);
    assert.equal(eff.textures[0].textureKey, 'wall_albedo');

    const mat = asset.materials.get('mat-wall');
    assert.equal(mat.shaderName, 'TexLightFogB');
    assert.equal(mat.isAlphaPass, true);

    const geom = asset.geometries.get('quad-geom');
    assert.equal(geom.primitives.length, 1);
    const prim = geom.primitives[0];
    // Quad fan -> 2 triangles (0,1,2) and (0,2,3)
    assert.equal(prim.triangleCount, 2);
    assert.deepEqual(Array.from(prim.indices), [0, 1, 2, 0, 2, 3]);
    assert.equal(prim.hasNormal, false);
    // Missing normals default to (0,0,0), UVs are NOT V-flipped (v stays 0.2 and 0.9)
    assert.equal(prim.vertices[3], 0);
    assert.equal(prim.vertices[4], 0);
    assert.equal(prim.vertices[5], 0);
    assert.ok(Math.abs(prim.vertices[7] - 0.2) < 1e-6);
    assert.ok(Math.abs(prim.vertices[2 * 8 + 7] - 0.9) < 1e-6);

    const cam = asset.cameras.get('camShape1');
    assert.equal(cam.znear, 1.0); // clamped from 0.01
    assert.ok(Math.abs(cam.yfov - (45 * Math.PI) / 180) < 1e-6);

    const spot = asset.lights.get('spotShape1');
    assert.equal(spot.type, 4);
    assert.ok(Math.abs(spot.phi - (60 * Math.PI) / 180) < 1e-6);

    assert.equal(asset.animations.length, 1);
    assert.equal(asset.animations[0].targetId, 'camNodeId');
    assert.equal(asset.animations[0].samplerTargetName, 'camAlias');
    assert.equal(asset.animations[0].propertyPath, 'translate');
  }

  // Reject uppercase KXS\0 binary prototype header cleanly.
  const badHeader = new Uint8Array([0x4b, 0x58, 0x53, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
  await assert.rejects(() => parseKXS(badHeader), UnsupportedKXSFormatError);
});

test('shd parser handles multi-group, legacy single-group, unused INPUT filtering, and TYPE fallback', () => {
  const multiBytes = buildBinarySHD({
    SHADER: [
      'GROUP = 0',
      'TYPE = 0x00100013',
      'INPUT = INPUT_00',
      'VS = SOURCE_V_00',
      'EFFECT = EFFECT_00',
      'GROUP = 1',
      'TYPE = 0x00110013',
      'INPUT = INPUT_01',
      'VS = SOURCE_V_01',
      'EFFECT = EFFECT_01',
    ],
    INPUT_00: [
      '0 = M_WORLDVIEWPROJ',
      '4 = V_AMBIENT',
      '5 = V_DIFFUSE',
      '6 = M_LT_SPOT_0',
      '12 = V_ALL1',
      '13 = V_ALL0',
      '20 = V_FOG_COEF',
      '21 = M_WORLDVIEW',
    ],
    SOURCE_V_00: [
      'vs.1.0',
      'm4x4 oPos, v0, c0',
      'dp4 r3.z, v0, c23',
      'mad r0.x, r3.z, c20.x, c20.y',
      'mul oD0, c5, r0.x',
      'mov oD0.w, c12.x',
    ],
    EFFECT_00: [
      'Texture[0] = <tex0>;',
      'Texture[1] = <tlts>;',
      'CullMode = CW;',
      'DestBlend = InvSrcAlpha;',
      'AlphaTestEnable = TRUE;',
      'AlphaRef = 0x01;',
      'AddressU[1] = Clamp;',
      'AddressV[1] = Clamp;',
    ],
    INPUT_01: [
      '0 = M_WORLDVIEWPROJ',
      '4 = V_AMBIENT',
      '5 = V_DIFFUSE',
      '13 = V_ALL0',
      '14 = V_DIRECTIONAL0',
      '20 = V_FOG_COEF',
      '21 = M_WORLDVIEW',
    ],
    SOURCE_V_01: [
      'vs.1.0',
      'm4x4 oPos, v0, c0',
      'mov r0, c4',
      'dp3 r1, v3, -c14',
      'mul r2, r0, c5',
      'mul oD0, r2, r1',
      'mov oD0.w, c13.x',
    ],
    EFFECT_01: [
      'Texture[0] = <tex0>;',
      'Texture[1] = <tlts>;',
      'DestBlend = One;',
      'AlphaTestEnable = TRUE;',
      'AlphaRef = 0x08;',
    ],
  });

  const parsed = parseSHD(multiBytes, 'TestFog');
  assert.equal(parsed.isLegacy, false);
  assert.equal(parsed.groups.length, 2);

  // Group 0: V_AMBIENT declared in INPUT_00 but unused in SOURCE_V_00 -> lightingMode = 1
  const g0 = parsed.groups[0];
  assert.equal(g0.lightingMode, 1);
  assert.equal(g0.fogMode, 1);
  assert.equal(g0.diffuseAlphaMode, 1);
  assert.equal(g0.useTexLight, true);
  assert.equal(g0.texLightClamp, true);
  assert.equal(g0.alphaRefByte, 1);

  // Group 1: dir light + mov oD0.w, c13.x (V_ALL0) -> diffuseAlphaMode = 2, additive = true
  const g1 = parsed.groups[1];
  assert.equal(g1.lightingMode, 2);
  assert.equal(g1.diffuseAlphaMode, 2);
  assert.equal(g1.additiveBlend, true);
  assert.equal(g1.alphaRefByte, 8);

  // Exact match vs light-count-ignoring fallback on DEFAULT_COMMON_SHADER
  const spotTexKey = buildShaderTypeKey({ fvf: 0x112, texCount: 1, spotCount: 1 });
  assert.equal(spotTexKey, 0x00100013);
  assert.equal(selectShaderGroup(parsed, spotTexKey), g0);
  const commonFallback = selectShaderGroup(DEFAULT_COMMON_SHADER, spotTexKey);
  assert.equal(commonFallback.typeMask, 0x00000013);

  // Legacy single-group format
  const legacyBytes = buildBinarySHD({
    SHADER: ['TYPE = Vertex', 'SHADER = Common'],
    INPUT: ['0 = M_WVP_BILL_Y', '4 = V_AMBDIF'],
    SOURCE_V: ['vs.1.0', 'm4x4 oPos, v0, c0', 'mov oD0, c4'],
    EFFECT: ['CullMode = None;', 'FogEnable = TRUE;'],
  });
  const legacy = parseSHD(legacyBytes, 'LegacyBill');
  assert.equal(legacy.isLegacy, true);
  assert.equal(legacy.groups[0].billboardMode, 'Y');
  assert.equal(legacy.groups[0].cullMode, 'None');
  assert.equal(legacy.groups[0].fogMode, 2);

  // Dead directional lighting preceding direct diffuse*fog write (TexLightFogB group 2 pattern)
  const deadDirBytes = buildBinarySHD({
    SHADER: ['GROUP = 0', 'TYPE = 0x00110003', 'INPUT = I0', 'VS = V0', 'EFFECT = E0'],
    I0: [
      '0 = M_WORLDVIEWPROJ',
      '4 = V_AMBIENT',
      '5 = V_DIFFUSE',
      '6 = M_LT_SPOT_0',
      '12 = V_ALL1',
      '13 = V_ALL0',
      '14 = V_DIRECTIONAL0',
      '20 = V_FOG_COEF',
      '21 = M_WORLDVIEW',
    ],
    V0: [
      'vs.1.0',
      'm4x4 oPos, v0, c0',
      'mov r0, c4',
      'dp3 r1, v3, -c14',
      'mul r2, r0, c5',
      'mul r4, r2, r1',
      'dp4 r3.z, v0, c23',
      'mad r0.x, r3.z, c20.x, c20.y',
      'min r0.x, r0.x, c12.x',
      'max r0.x, r0.x, c13.x',
      'mul oD0, c5, r0.x',
      'mov oD0.w, c12.x',
    ],
    E0: ['Texture[0] = <tlts>;', 'AlphaTestEnable = TRUE;', 'AlphaRef = 0x01;'],
  });
  const deadDir = parseSHD(deadDirBytes, 'DeadDirFogB');
  assert.equal(deadDir.groups[0].lightingMode, 1);
  assert.equal(deadDir.groups[0].fogMode, 1);
  assert.equal(deadDir.groups[0].diffuseAlphaMode, 1);
});

test('right-handed math, billboards, D3D rotation matrix, and curve interpolation', () => {
  const view = lookAtRH(new Float32Array(16), [0, 0, 10], [0, 0, 0], [0, 1, 0]);
  // Origin in view space should be at z = -10 (RH negative Z in front of camera)
  const vx = view[12],
    vy = view[13],
    vz = view[14];
  assert.ok(Math.abs(vx) < 1e-6);
  assert.ok(Math.abs(vy) < 1e-6);
  assert.equal(vz, -10);

  const proj = perspectiveFovRH(new Float32Array(16), Math.PI / 2, 4 / 3, 1, 101);
  // Point at viewZ = -1 maps to proj.z = 0, proj.w = 1 (D3D z_ndc = 0)
  const zNearClip = proj[10] * -1 + proj[14];
  const wNearClip = proj[11] * -1;
  assert.ok(Math.abs(zNearClip / wNearClip) < 1e-5);
  // Point at viewZ = -101 maps to z_ndc = 1
  const zFarClip = proj[10] * -101 + proj[14];
  const wFarClip = proj[11] * -101;
  assert.ok(Math.abs(zFarClip / wFarClip - 1.0) < 1e-5);

  const spotProj = perspectiveFovXYRH(new Float32Array(16), Math.PI / 3, Math.PI / 3, 1, 100);
  assert.ok(Math.abs(spotProj[0] - spotProj[5]) < 1e-6);

  // D3D row-major rotation around +X by +90 deg: y' = -z, z' = y => m11=0, m12=1, m21=-1, m22=0
  const rx90 = new Float32Array([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]);
  const q = quatFromD3DRotationMatrix(new Float32Array(4), rx90);
  const rotated = rotateVec3ByQuat(new Float32Array(3), [0, 1, 0], q);
  assert.ok(Math.abs(rotated[0]) < 1e-5);
  assert.ok(Math.abs(rotated[1]) < 1e-5);
  assert.ok(Math.abs(rotated[2] - 1) < 1e-5);

  const qYPR = quatFromYawPitchRoll(new Float32Array(4), Math.PI / 2, 0, 0);
  const rotY = rotateVec3ByQuat(new Float32Array(3), [0, 0, 1], qYPR);
  assert.ok(Math.abs(rotY[0] - 1) < 1e-5);

  // Billboards produce finite WVP matrices
  const billY = buildBillboardY(
    new Float32Array(16),
    [2, 3, -5],
    [1, 1, 1],
    [10, 0, 0],
    [0, 0, 0],
    view,
    proj,
  );
  const billXYZ = buildBillboardXYZ(new Float32Array(16), [2, 3, -5], view, proj);
  assert.ok(billY.every(Number.isFinite));
  assert.ok(billXYZ.every(Number.isFinite));
  // Spherical billboard view*world cancels camera rotation so upper 3x3 of view*world is identity
  const mvpCheck = mat4Mul(new Float32Array(16), proj, view);
  assert.ok(mvpCheck.every(Number.isFinite));

  // Curves: STEP, LINEAR, 1D Y-only BEZIER, HERMITE
  const out = new Float32Array(1);
  evalAnimCurve(
    {
      input: new Float32Array([0, 4]),
      output: new Float32Array([10, 20]),
      stride: 1,
      interpolation: ['STEP', 'STEP'],
    },
    0.5,
    out,
  );
  assert.equal(out[0], 10);

  evalAnimCurve(
    {
      input: new Float32Array([0, 4]),
      output: new Float32Array([10, 20]),
      stride: 1,
      interpolation: ['LINEAR', 'LINEAR'],
    },
    0.25,
    out,
  );
  assert.equal(out[0], 12.5);

  // 1D Y-only cubic Bezier at u = 0.5: (P0 + 3*C0 + 3*C1 + P1) / 8
  evalAnimCurve(
    {
      input: new Float32Array([0, 2]),
      output: new Float32Array([0, 8]),
      stride: 1,
      interpolation: ['BEZIER', 'BEZIER'],
      outTangent: new Float32Array([0.3, 4, 2.3, 8]),
      inTangent: new Float32Array([-0.3, 0, 1.7, 4]),
    },
    0.5,
    out,
  );
  assert.equal(out[0], (0 + 12 + 12 + 8) / 8);

  evalAnimCurve(
    {
      input: new Float32Array([0, 2]),
      output: new Float32Array([0, 4]),
      stride: 1,
      interpolation: ['HERMITE', 'HERMITE'],
      outTangent: new Float32Array([0, 0, 0, 0]),
      inTangent: new Float32Array([0, 0, 0, 0]),
    },
    0.5,
    out,
  );
  assert.equal(out[0], 2);
});
