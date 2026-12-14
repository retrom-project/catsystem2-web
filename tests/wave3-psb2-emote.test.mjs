// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { PSB } from '../src/formats/psb.mjs';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteAnimation } from '../src/emote/animation.mjs';
import { EmoteGeometry } from '../src/emote/geometry.mjs';
import { curveValue, interpolateContent, layerContent } from '../src/emote/geometry-content.mjs';
import { EmoteMaterials } from '../src/emote/materials.mjs';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { M2Model } from '../src/emote/m2-model.mjs';
import { encodeAuthoredPSB } from './fixtures/emote-psb-fixture.mjs';

const f = Math.fround;

function encodePSB2(root, resources = [], { compressPSZ = false } = {}) {
  const bytes = encodeAuthoredPSB(root, resources, { version: 3 });
  new DataView(bytes.buffer, bytes.byteOffset).setUint16(4, 2, true);
  if (!compressPSZ) return bytes;
  const packed = deflateSync(bytes),
    psz = new Uint8Array(16 + packed.length),
    view = new DataView(psz.buffer);
  psz.set([80, 83, 90, 0]);
  view.setUint32(4, packed.length, true);
  view.setUint32(8, bytes.length, true);
  psz.set(packed, 16);
  return psz;
}

function makeLayer(overrides = {}) {
  return {
    label: 'layer',
    type: 0,
    parameterize: null,
    children: [],
    coordinate: 0,
    groundCorrection: 0,
    inheritMask: 33556476,
    joinTarget: 1,
    objTriPriority: 2,
    meshCombine: 0,
    meshTransform: 0,
    stencilType: 0,
    transformOrder: [0, 3, 2, 1],
    frameList: [],
    ...overrides,
  };
}

function makeMotion(layers, overrides = {}) {
  const flat = [];
  const collect = (list) => {
    for (const layer of list) {
      flat.push(layer);
      collect(layer.children ?? []);
    }
  };
  collect(layers);
  return {
    type: 0,
    loopTime: -1,
    bounds: { bottom: 0, left: 0, right: 0, top: 0 },
    parameter: [],
    parameterize: null,
    variable: [],
    tag: [],
    priority: [
      { time: 0, type: 1, content: flat.map((_, i) => i) },
      { time: 61, type: 1, content: null },
    ],
    layerIndexMap: Object.fromEntries(flat.map((layer, i) => [layer.label, i])),
    lastTime: 61,
    layer: layers,
    ...overrides,
  };
}

function solidBGRA(width, height, b, g, r, a) {
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = b;
    out[i + 1] = g;
    out[i + 2] = r;
    out[i + 3] = a;
  }
  return out;
}

function makePSB2ModelRoot() {
  return {
    id: 'motion',
    spec: 'win',
    version: 2.87,
    label: 'psb2_sample',
    easing: [
      [
        {
          x: [0, 0.5, 1],
          y: [0, 0.75, 1],
          p: [0, -6, 0],
        },
      ],
    ],
    screenSize: { width: 500, height: 540, originX: 0, originY: 0 },
    source: {
      '#primitive': {
        texture: {
          width: 4,
          height: 4,
          truncated_width: 3,
          truncated_height: 3,
          type: 'A8',
          pixel: { resource: 0 },
        },
        icon: {
          0: { width: 2, height: 2, left: 1, top: 1, originX: 1, originY: 1 },
        },
      },
      // Deliberately shares the exact name of an object ('head_parts') to cover source/object name collisions.
      head_parts: {
        texture: { width: 4, height: 4, type: 'RGBA8', pixel: { resource: 1 } },
        icon: {
          face: { width: 4, height: 4, left: 0, top: 0, originX: 2, originY: 2 },
        },
      },
    },
    object: {
      body_parts: {
        type: 0,
        motion: {
          helper_leaf: makeMotion([
            makeLayer({
              label: 'leaf_dummy',
              type: 2,
              frameList: [{ time: 0, type: 2, content: { mask: 0 } }],
            }),
          ]),
          全身変形基礎: makeMotion(
            [
              makeLayer({
                label: 'clip_holder',
                type: 7,
                frameList: [
                  { time: 0, type: 2, content: { mask: 2, coord: [10, 20, 0] } },
                  { time: 61, type: 0 },
                ],
                children: [
                  makeLayer({
                    label: 'head_ref',
                    type: 3,
                    frameList: [
                      {
                        time: 0,
                        type: 2,
                        content: {
                          mask: 524288,
                          src: 'head_parts',
                          icon: '頭部変形基礎',
                          motion: { mask: 0, timeOffset: 0 },
                        },
                      },
                      { time: 61, type: 0 },
                    ],
                  }),
                  makeLayer({
                    label: 'dangling_child_motion',
                    type: 3,
                    frameList: [
                      {
                        time: 0,
                        type: 2,
                        content: {
                          mask: 524288,
                          src: 'body_parts',
                          icon: 'deleted_backup_motion',
                          motion: { mask: 0, timeOffset: 0 },
                        },
                      },
                      { time: 61, type: 0 },
                    ],
                  }),
                  makeLayer({
                    label: 'stripped_bust_icon',
                    type: 0,
                    frameList: [
                      {
                        time: 0,
                        type: 2,
                        content: { mask: 0, src: 'head_parts', icon: 'cropped_off_skirt' },
                      },
                      { time: 61, type: 0 },
                    ],
                  }),
                  makeLayer({
                    label: 'particle_stub',
                    type: 4,
                    frameList: [{ time: 0, type: 0 }],
                  }),
                ],
              }),
            ],
            {
              parameter: [
                {
                  id: 'body_LR',
                  enabled: 1,
                  rangeBegin: -30,
                  rangeEnd: 30,
                  division: 60,
                  discretization: 0,
                },
              ],
            },
          ),
        },
      },
      body_parts1: {
        type: 0,
        motion: {
          全身変形基礎: makeMotion([
            makeLayer({
              label: 'alt_body_sprite',
              type: 0,
              frameList: [
                {
                  time: 0,
                  type: 2,
                  content: { mask: 2, src: 'head_parts', icon: 'face', coord: [50, 0, 0] },
                },
                { time: 61, type: 0 },
              ],
            }),
          ]),
        },
      },
      head_parts: {
        type: 0,
        motion: {
          頭部変形基礎: makeMotion(
            [
              makeLayer({
                label: 'prim_deformer',
                type: 0,
                meshTransform: 1,
                meshSyncChildMask: 8,
                frameList: [
                  {
                    time: 0,
                    type: 2,
                    content: { mask: 0, src: '#primitive', icon: '0' },
                  },
                  { time: 61, type: 0 },
                ],
                children: [
                  makeLayer({
                    label: 'face_sprite',
                    type: 0,
                    parameterize: 0,
                    frameList: [
                      {
                        time: 0,
                        type: 3,
                        content: {
                          mask: 2,
                          src: 'head_parts',
                          icon: 'face',
                          coord: [0, 0, 0],
                          ccc: 0,
                        },
                      },
                      {
                        time: 60,
                        type: 2,
                        content: {
                          mask: 2,
                          src: 'head_parts',
                          icon: 'face',
                          coord: [100, 0, 0],
                        },
                      },
                      { time: 61, type: 0 },
                    ],
                  }),
                ],
              }),
            ],
            {
              parameter: [
                {
                  id: 'head_LR',
                  enabled: 1,
                  rangeBegin: 0,
                  rangeEnd: 60,
                  division: 60,
                  discretization: 0,
                },
              ],
            },
          ),
        },
      },
    },
  };
}

test('metadata-less PSB v2 / motionVersion 2.87 opens with warning, infers root motion & variables, and handles name collisions/missing refs/types 4 & 7', async () => {
  const warnings = [],
    a8 = new Uint8Array(16),
    rgba = solidBGRA(4, 4, 200, 100, 50, 255);
  a8[5] = 0x40;
  a8[6] = 0x80;
  const bytes = encodePSB2(makePSB2ModelRoot(), [a8, rgba], { compressPSZ: true });
  const doc = await EmoteDocument.open(bytes, {
    name: 'psb2_sample',
    warn: (message) => warnings.push(message),
  });
  assert.equal(doc.containerVersion, 2);
  assert.equal(doc.motionVersion, f(2.87));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /psb2_sample.*2\/.*\/absent.*continuing with emote-js/);
  assert.deepEqual([...doc.variables.keys()], ['body_LR', 'head_LR']);
  assert.deepEqual(doc.defaultMotion(), { object: 'body_parts', motion: '全身変形基礎' });

  const anim = new EmoteAnimation(doc);
  assert.deepEqual(anim.variables(), ['body_LR', 'head_LR']);
  anim.setVariable('head_LR', 30);
  anim.update(1);

  const geom = new EmoteGeometry(doc, anim);
  assert.equal(geom.root.name, 'body_parts/全身変形基礎');
  const cmds = geom.update();
  assert.equal(cmds.length, 2);
  // Layer 'face_sprite' sits under type-7 'clip_holder' (+10,+20) and interpolates x=0..100
  // with cubic spline easing[0] at u=0.5 -> y=0.75, so x = 10 + 75 = 85.
  const faceNode = geom.nodes.find((n) => n.layer.label === 'face_sprite');
  assert.ok(faceNode);
  assert.equal(faceNode.state.x, 85);
  assert.equal(faceNode.state.y, 20);

  // Explicit missing root motion and unknown layer types still fail explicitly.
  assert.throws(
    () => new EmoteGeometry(doc, anim, { object: 'body_parts', motion: 'absent' }),
    /Unknown E-mote motion/,
  );
  const badRoot = makePSB2ModelRoot();
  badRoot.object.body_parts.motion['全身変形基礎'].layer.push(
    makeLayer({ label: 'bad', type: 99 }),
  );
  const badDoc = new EmoteDocument(new PSB(encodePSB2(badRoot, [a8, rgba])));
  assert.throws(() => new EmoteGeometry(badDoc, new EmoteAnimation(badDoc)), /layer type 99/);
});

test('A8, L8, and A8L8 textures decode raw, RL-compressed, and cropped payloads to canonical RGBA', () => {
  const root = makePSB2ModelRoot();
  root.source = {
    a8_crop: {
      texture: {
        width: 3,
        height: 2,
        truncated_width: 2,
        truncated_height: 2,
        type: 'A8',
        pixel: { resource: 0 },
      },
      icon: { i: { width: 2, height: 2, left: 0, top: 0, originX: 0, originY: 0 } },
    },
    l8_rl: {
      texture: { width: 4, height: 1, type: 'L8', compress: 'RL', pixel: { resource: 1 } },
      icon: { i: { width: 4, height: 1, left: 0, top: 0, originX: 0, originY: 0 } },
    },
    a8l8_rl: {
      texture: { width: 4, height: 1, type: 'A8L8', compress: 'RL', pixel: { resource: 2 } },
      icon: { i: { width: 4, height: 1, left: 0, top: 0, originX: 0, originY: 0 } },
    },
  };
  const a8Raw = Uint8Array.of(10, 20, 99, 30, 40, 88);
  // RL: literal 1 pixel (0x00, 0x11), repeat 3 pixels (0x80, 0x77)
  const l8RL = Uint8Array.of(0x00, 0x11, 0x80, 0x77);
  // RL: literal 1 pixel (0x00, L=0x22, A=0xaa), repeat 3 pixels (0x80, L=0x44, A=0xcc)
  const a8l8RL = Uint8Array.of(0x00, 0x22, 0xaa, 0x80, 0x44, 0xcc);
  const doc = new EmoteDocument(new PSB(encodePSB2(root, [a8Raw, l8RL, a8l8RL])));

  const texA8 = doc.texture('a8_crop');
  assert.deepEqual([texA8.width, texA8.height], [2, 2]);
  assert.deepEqual(
    texA8.rgba,
    Uint8Array.of(255, 255, 255, 10, 255, 255, 255, 20, 255, 255, 255, 30, 255, 255, 255, 40),
  );

  const texL8 = doc.texture('l8_rl');
  assert.deepEqual(
    texL8.rgba,
    Uint8Array.of(
      0x11,
      0x11,
      0x11,
      255,
      0x77,
      0x77,
      0x77,
      255,
      0x77,
      0x77,
      0x77,
      255,
      0x77,
      0x77,
      0x77,
      255,
    ),
  );

  const texA8L8 = doc.texture('a8l8_rl');
  assert.deepEqual(
    texA8L8.rgba,
    Uint8Array.of(
      0x22,
      0x22,
      0x22,
      0xaa,
      0x44,
      0x44,
      0x44,
      0xcc,
      0x44,
      0x44,
      0x44,
      0xcc,
      0x44,
      0x44,
      0x44,
      0xcc,
    ),
  );
});

test('natural cubic spline curveValue and interpolateContent evaluate easing tables and reject invalid curves', () => {
  // Natural cubic spline on knots (0,0), (0.5,0.75), (1,1) has p = [0, -6, 0].
  const easings = [
    [
      {
        x: [0, 0.5, 1],
        y: [0, 0.75, 1],
        p: [0, -6, 0],
      },
    ],
  ];
  assert.equal(curveValue(null, 0.25, easings), 0.25);
  assert.equal(curveValue(0, -0.5, easings), 0);
  assert.equal(curveValue(0, 0, easings), 0);
  assert.equal(curveValue(0, 0.5, easings), 0.75);
  assert.equal(curveValue(0, 1, easings), 1);
  assert.equal(curveValue(0, 1.5, easings), 1);
  // At u = 0.25: h = 0.5, t = 0.5, s = 0.5, a = b = -0.375,
  // cubic = (-0.375 * -6) * 0.25 / 6 = 0.09375, linear = 0.375 -> 0.46875.
  assert.equal(curveValue(0, 0.25, easings), f(0.46875));

  const a = layerContent({
      mask: 2 | 16 | 96 | 384 | 33554432,
      coord: [0, 0, 0],
      angle: 0,
      zx: 1,
      zy: 1,
      sx: 0,
      sy: 0,
      ccc: 0,
      zcc: 0,
      scc: 0,
      acc: 0,
      mesh: { bp: new Array(32).fill(0), cc: 0 },
    }),
    b = layerContent({
      mask: 2 | 16 | 96 | 384 | 33554432,
      coord: [100, 0, 0],
      angle: 80,
      zx: 3,
      zy: 1,
      sx: 4,
      sy: 0,
      mesh: { bp: new Array(32).fill(1) },
    }),
    out = { colors: new Uint32Array(4), patch: new Float32Array(32) };
  interpolateContent(out, a, b, 0.5, easings);
  assert.equal(out.x, 75);
  assert.equal(out.scaleX, 2.5);
  assert.equal(out.slantX, 3);
  assert.equal(out.angle, 60);
  assert.equal(out.patch[0], 0.75);

  assert.throws(
    () => curveValue(1, 0.5, easings),
    /Unsupported E-mote per-key interpolation curve/,
  );
  assert.throws(() => curveValue(0, 0.5, null), /Unsupported E-mote per-key interpolation curve/);
});

test('inverted composite (stencilType 6) and self stencils (stencilType 1/2) emit distinct mask and material states', () => {
  const root = {
    id: 'motion',
    spec: 'win',
    version: 2.87,
    source: {
      tex: {
        texture: { width: 2, height: 2, type: 'RGBA8', pixel: { resource: 0 } },
        icon: { dot: { width: 2, height: 2, left: 0, top: 0, originX: 1, originY: 1 } },
      },
    },
    object: {
      body: {
        type: 0,
        motion: {
          base: makeMotion([
            makeLayer({
              label: 'hat_mask',
              type: 0,
              frameList: [
                { time: 0, type: 2, content: { mask: 0, src: 'tex', icon: 'dot' } },
                { time: 61, type: 0 },
              ],
            }),
            makeLayer({
              label: 'inverted_composite',
              type: 12,
              stencilType: 6,
              stencilCompositeMaskLayerList: ['hat_mask'],
              frameList: [
                { time: 0, type: 2, content: { mask: 0 } },
                { time: 61, type: 0 },
              ],
              children: [
                makeLayer({
                  label: 'clipped_head',
                  type: 0,
                  frameList: [
                    { time: 0, type: 2, content: { mask: 0, src: 'tex', icon: 'dot' } },
                    { time: 61, type: 0 },
                  ],
                }),
              ],
            }),
            makeLayer({
              label: 'hidden_eye_mask',
              type: 0,
              frameList: [
                { time: 0, type: 2, content: { mask: 1024, opa: 0, src: 'tex', icon: 'dot' } },
                { time: 61, type: 0 },
              ],
            }),
            makeLayer({
              label: 'eye_composite',
              type: 12,
              stencilType: 5,
              stencilCompositeMaskLayerList: ['hidden_eye_mask'],
              frameList: [
                { time: 0, type: 2, content: { mask: 0 } },
                { time: 61, type: 0 },
              ],
              children: [
                makeLayer({
                  label: 'eye_pupil',
                  type: 0,
                  frameList: [
                    { time: 0, type: 2, content: { mask: 0, src: 'tex', icon: 'dot' } },
                    { time: 61, type: 0 },
                  ],
                }),
              ],
            }),
            makeLayer({
              label: 'self_mask_parent',
              type: 0,
              stencilType: 1,
              frameList: [
                { time: 0, type: 2, content: { mask: 0, src: 'tex', icon: 'dot' } },
                { time: 61, type: 0 },
              ],
              children: [
                makeLayer({
                  label: 'self_masked_child',
                  type: 0,
                  frameList: [
                    { time: 0, type: 2, content: { mask: 0, src: 'tex', icon: 'dot' } },
                    { time: 61, type: 0 },
                  ],
                }),
              ],
            }),
          ]),
        },
      },
    },
  };
  const doc = new EmoteDocument(new PSB(encodePSB2(root, [solidBGRA(2, 2, 255, 255, 255, 255)])));
  const anim = new EmoteAnimation(doc),
    geom = new EmoteGeometry(doc, anim),
    commands = geom.update();

  const headCmd = commands.find((c) => c.node.layer.label === 'clipped_head' && !c.maskWrite);
  assert.equal(headCmd, undefined, 'inverted child must carry maskWrite="invert", not false');
  const invertedHead = commands.find(
    (c) => c.node.layer.label === 'clipped_head' && c.maskWrite === 'invert',
  );
  assert.ok(invertedHead);
  assert.ok(invertedHead.stencil >= 1);
  const headMaskWrite = commands.find(
    (c) =>
      c.node.layer.label === 'hat_mask' &&
      c.maskWrite === true &&
      c.stencil === invertedHead.stencil,
  );
  assert.ok(headMaskWrite);

  // Self-stencil parent is NOT masked by itself, while its child IS masked by parent's packet.
  const selfParent = commands.find(
    (c) => c.node.layer.label === 'self_mask_parent' && c.maskWrite === false,
  );
  const selfChild = commands.find(
    (c) => c.node.layer.label === 'self_masked_child' && c.maskWrite === false,
  );
  const selfMaskWrite = commands.find(
    (c) => c.node.layer.label === 'self_mask_parent' && c.maskWrite === true,
  );
  assert.ok(selfParent && selfChild && selfMaskWrite);
  assert.equal(selfParent.stencil, 0);
  assert.equal(selfChild.stencil, selfMaskWrite.stencil);
  assert.ok(selfChild.stencil >= 1);

  // Opacity-0 mask layer skips color output but still emits stencil mask writes for eye_pupil.
  const hiddenMaskColor = commands.find(
    (c) => c.node.layer.label === 'hidden_eye_mask' && c.maskWrite === false,
  );
  const eyePupil = commands.find(
    (c) => c.node.layer.label === 'eye_pupil' && c.maskWrite === false,
  );
  const eyeMaskWrite = commands.find(
    (c) =>
      c.node.layer.label === 'hidden_eye_mask' &&
      c.maskWrite === true &&
      c.stencil === eyePupil?.stencil,
  );
  assert.equal(hiddenMaskColor, undefined);
  assert.ok(eyePupil && eyeMaskWrite);
  assert.ok(eyePupil.stencil >= 1);

  // Verify EmoteMaterials distinguishes positive, mask-write, and inverted stencil states.
  const materials = new EmoteMaterials(),
    pos = materials.get(16, 2, false),
    write = materials.get(16, 2, true),
    inv = materials.get(16, 2, 'invert');
  assert.equal(pos.states.get(57), 2);
  assert.equal(write.states.get(57), 1);
  assert.equal(write.states.get(55), 7);
  assert.equal(write.states.get(7), 1);
  assert.equal(inv.states.get(57), 1);
  assert.equal(inv.states.get(7), 0);
  assert.equal(inv.states.get(55), 1);
  assert.notEqual(pos, inv);
  assert.notEqual(write, inv);
});

test('M2Model selects #charaname/#motname root on PSB v2, switches multi-object roots, and preserves snapshot/restore', async () => {
  const bytes = encodePSB2(makePSB2ModelRoot(), [
      new Uint8Array(16),
      solidBGRA(4, 4, 255, 128, 64, 255),
    ]),
    doc = await EmoteDocument.open(bytes, { name: 'multi_obj', warn: () => {} }),
    profiles = new EmoteProfiles(
      new Map([
        ['m2view.cnf', '#fade\n1\n#profile\ncn01l cn01l.pfl\n'],
        [
          'cn01l.pfl',
          '#charaname\n1 body_parts multi_obj\n2 body_parts1 multi_obj\n#motname\n1 0 全身変形基礎 cn01.dif\n2 0 全身変形基礎 cn01.dif\n',
        ],
        ['cn01.dif', '#scale\n1 1\n#defval\nhead_LR 30\n'],
      ]),
    );
  const model = new M2Model(doc, { profiles, program: 'cn01l,1' });
  assert.equal(model.geometry.root.name, 'body_parts/全身変形基礎');
  model.update(0);
  assert.equal(model.geometry.commands.length, 2);

  model.setProgram('cn01l,2', { animate: false });
  assert.equal(model.geometry.root.name, 'body_parts1/全身変形基礎');
  model.update(1);
  assert.equal(model.geometry.commands.length, 1);
  assert.equal(model.geometry.nodes[0].state.x, 50);

  const saved = model.snapshot(),
    restored = new M2Model(doc, { profiles, program: 'cn01l,1' });
  restored.restore(saved);
  assert.equal(restored.geometry.root.name, 'body_parts1/全身変形基礎');
  assert.equal(restored.geometry.commands.length, 1);
  assert.equal(restored.geometry.nodes[0].state.x, 50);
});
