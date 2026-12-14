// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { PSB } from '../src/formats/psb.mjs';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteProfiles, readM2Waiting } from '../src/emote/profiles.mjs';
import { M2Model } from '../src/emote/m2-model.mjs';
import { emotePSBFixture, encodeAuthoredPSB } from './fixtures/emote-psb-fixture.mjs';

const f = Math.fround;

async function buildDocument(variableNames, { graphVariables = [] } = {}) {
  const psb = new PSB(emotePSBFixture());
  const root = psb.root;
  const motion = root.object.body.motion.base;
  const image = motion.layer[0];
  root.metadata.variableList = variableNames.map((label) => ({
    label,
    frameList: [
      { frame: -100, label: 'min' },
      { frame: 0, label: 'rest' },
      { frame: 100, label: 'max' },
    ],
  }));
  const graphSet = new Set(graphVariables);
  root.metadata.transitionControl = variableNames
    .filter((label) => !graphSet.has(label))
    .map((label) => ({ label, enabled: 1 }));
  root.metadata.eyeControl = graphVariables.map((label) => ({
    label,
    enabled: 1,
    blinkEnabled: 0,
    edge: [[0, 100]],
    node: [],
    beginFrame: 0,
    endFrame: 5,
    blinkFrameCount: 4,
  }));
  root.metadata.timelineControl = [];
  motion.parameter = variableNames.map((id) => ({
    id,
    enabled: 1,
    rangeBegin: -100,
    rangeEnd: 100,
    division: 200,
    discretization: 0,
  }));
  motion.layer = [
    {
      ...structuredClone(image),
      label: 'image0',
      parameterize: 0,
      frameList: [
        { time: 0, type: 3, content: { mask: 2, src: 'tex', icon: 'dot', coord: [-100, 0, 0] } },
        { time: 200, type: 2, content: { mask: 2, src: 'tex', icon: 'dot', coord: [100, 0, 0] } },
        { time: 201, type: 0 },
      ],
    },
  ];
  motion.layerIndexMap = { image0: 0 };
  motion.priority[0].content = [0];
  const bytes = encodeAuthoredPSB(root, [psb.resource(0)]);
  return EmoteDocument.open(bytes);
}

function makeProfiles(files, options) {
  const map = new Map(Object.entries(files).map(([k, v]) => [k.toLowerCase(), v]));
  return new EmoteProfiles(map, options);
}

test('#pattern_shift parses ca01.inc/ca02.inc syntax, applies additive pose offsets, and respects #defval pins', () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif body.dif\n',
    'ca01.dif': '#include\nca01.inc\n',
    'ca01.inc': [
      '#defval',
      'pinned_var 5',
      'body_UD',
      '#dif',
      '3 eye',
      '#pattern',
      '%3 1 default',
      'face_eye_open 0',
      '%3 2',
      'face_eye_open 10',
      '%3 5',
      'face_eye_open 20',
      '#pattern_shift',
      '%3 2',
      'face_left_eye_LR 30 sin_fs 30',
      'face_right_eye_LR 25 sin_fs 30',
      'pinned_var 99 sin_fs 30',
      '%3 5',
      'face_right_eye_UD 10 fade 20',
      'default_curve_var 7',
    ].join('\n'),
    'body.dif': [
      '#dif',
      '1 eye_lr',
      '#pattern',
      '%1 1 default',
      'face_left_eye_LR 0',
      'face_right_eye_LR 0',
      '%1 2',
      'face_left_eye_LR 10',
      'face_right_eye_LR -5',
    ].join('\n'),
  });

  const face = profiles.expressions('ca01.dif');
  assert.equal(Object.hasOwn(face.defaults, 'body_UD'), false);
  assert.deepEqual(face.patternShifts[3]['2'], [
    { variable: 'face_left_eye_LR', value: 30, curve: 'sin_fs', frames: 30 },
    { variable: 'face_right_eye_LR', value: 25, curve: 'sin_fs', frames: 30 },
    { variable: 'pinned_var', value: 99, curve: 'sin_fs', frames: 30 },
  ]);
  assert.deepEqual(face.patternShifts[3]['5'], [
    { variable: 'face_right_eye_UD', value: 10, curve: 'fade', frames: 20 },
    { variable: 'default_curve_var', value: 7, curve: 'fix', frames: 0 },
  ]);

  // Base pose (%3 1) has no shift
  const pose1 = profiles.pose('ca01,1,1,1,1', ['2']);
  assert.equal(pose1.variables.face_left_eye_LR, 10);
  assert.equal(pose1.variables.face_right_eye_LR, -5);
  assert.equal(pose1.variables.pinned_var, 5);

  // Shifted pose (%3 2) composes additively with body base values and skips #defval pin
  const pose2 = profiles.pose('ca01,1,1,1,2', ['2']);
  assert.equal(pose2.variables.face_left_eye_LR, 40);
  assert.equal(pose2.variables.face_right_eye_LR, 20);
  assert.equal(pose2.variables.pinned_var, 5);

  // %3 5 applies fade and default fix shifts
  const pose5 = profiles.pose('ca01,1,1,1,5', ['1']);
  assert.equal(pose5.variables.face_right_eye_UD, 10);
  assert.equal(pose5.variables.default_curve_var, 7);
});

test('#pattern_shift runtime drives cross-file Pass 1/Pass 2 transitions, linear 20 resets, fade/nomove, finish, and snapshot/restore', async () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif body.dif\n',
    'ca01.dif': [
      '#dif',
      '1 face_eye',
      '#pattern',
      '%1 1 default',
      'face_eye_open 0',
      '%1 2',
      'face_eye_open 10',
      '%1 3',
      'face_eye_open 15',
      '%1 4',
      'face_eye_open 20',
      '#chain',
      '1 fix 1',
      '#pattern_shift',
      '%1 2',
      'face_left_eye_LR 30 sin_fs 30',
      'shift_only 12 linear 10',
      '%1 3',
      'face_left_eye_LR 10 fade 20',
      '%1 4',
      'face_left_eye_LR 50 nomove 20',
    ].join('\n'),
    'body.dif': [
      '#dif',
      '1 body_eye',
      '#pattern',
      '%1 1 default',
      'face_left_eye_LR 0',
      '%1 2',
      'face_left_eye_LR 10',
      '#chain',
      '1 linear 10',
      '#smooth',
      'face_left_eye_LR',
    ].join('\n'),
  });

  const doc = await buildDocument(['face_eye_open', 'face_left_eye_LR', 'shift_only']);
  const model = new M2Model(doc, { profiles, program: 'ca01,1,1' });
  model.update(0);
  assert.equal(model.animation.variable('face_left_eye_LR'), 0);
  assert.equal(model.animation.variable('shift_only'), 0);

  // Pass 2: switching face %1 1 -> 2 shifts body variable face_left_eye_LR over sin_fs 30
  model.setProgram('ca01,1,2', { animate: true });
  assert.equal(model.busy, true);
  model.update(1);
  // Halfway around frame 16: strictly between 0 and 30 (sin_fs is fast-start -> > 15)
  model.update(16);
  const midShift = model.animation.variable('face_left_eye_LR');
  assert.ok(midShift > 15 && midShift < 30, `expected sin_fs mid-value > 15, got ${midShift}`);
  assert.equal(model.animation.variable('shift_only'), 12);

  // Verify snapshot/restore mid-shift matches bit-for-bit
  const clone = new M2Model(doc, { profiles, program: 'ca01,1,1' });
  clone.restore(model.snapshot());
  for (const frame of [20, 25, 31, 32]) {
    model.update(frame);
    clone.update(frame);
    assert.equal(
      clone.animation.variable('face_left_eye_LR'),
      model.animation.variable('face_left_eye_LR'),
    );
  }
  assert.equal(model.animation.variable('face_left_eye_LR'), 30);
  assert.equal(model.busy, false);

  // Pass 1: changing body pattern %1 1 -> 2 while face %1 2 stays active composes 10 + 30 = 40 over body linear 10
  // (M2 linear maps to DLL easing 1 -> power 2, so phase 0.5 has weight 0.25 -> 30 + 0.25 * 10 = 32.5)
  model.setBody('2', { animate: true });
  model.update(37);
  assert.ok(Math.abs(model.animation.variable('face_left_eye_LR') - 32.5) < 1e-4);
  model.update(42);
  assert.equal(model.animation.variable('face_left_eye_LR'), 40);

  // Reset: switching face %1 2 -> 1 resets shift back to 0 over linear 20 (40 -> 10, halfway weight 0.25 -> 32.5)
  model.setProgram('ca01,1,1', { animate: true });
  assert.equal(model.busy, true);
  model.update(52);
  assert.ok(Math.abs(model.animation.variable('face_left_eye_LR') - 32.5) < 1e-4);
  assert.ok(Math.abs(model.animation.variable('shift_only') - 9) < 1e-4);
  // finish() mid-reset snaps both body-owned and shift-only variables cleanly without NaN
  model.finish();
  assert.equal(model.animation.variable('face_left_eye_LR'), 10);
  assert.equal(model.animation.variable('shift_only'), 0);
  assert.equal(model.busy, false);

  // fade curve in #pattern_shift applies immediately (duration 0)
  model.setProgram('ca01,1,3', { animate: true });
  model.update(53);
  assert.equal(model.animation.variable('face_left_eye_LR'), 20);
  assert.equal(model.busy, false);

  // nomove curve skips driving the variable
  model.setProgram('ca01,1,4', { animate: true });
  model.update(54);
  assert.equal(model.animation.variable('face_left_eye_LR'), 20);

  // Initial load with animate: false into shifted pattern applies immediately
  const direct = new M2Model(doc, { profiles, program: 'ca01,1,2' });
  direct.update(0);
  assert.equal(direct.animation.variable('face_left_eye_LR'), 30);
  assert.equal(direct.animation.variable('shift_only'), 12);
});

test('#lip is parsed as non-runtime legacy metadata without altering #lip_table / M2Lip runtime', async () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif\n',
    'ca01.dif': [
      '#dif',
      '2 mouth',
      '#pattern',
      '%2 1 default',
      'face_mouth 0',
      '#lip',
      '2 1 120 124 15 20 10 700 0.05 0.75 fix',
      '2 2 115 119 15 20 10 700 0.05 0.75 fix',
      '#lip_table',
      '2 1 fix 50 300 0 1 2',
      '#lip_variable',
      '2 1 face_talk',
      '#lip_flow',
      '2 1 0,2,1 1,2,0 2,2,0',
    ].join('\n'),
  });

  const face = profiles.expressions('ca01.dif');
  assert.equal(face.legacyLips.length, 2);
  assert.deepEqual(face.legacyLips[0], {
    digit: 2,
    code: '1',
    from: 120,
    to: 124,
    speedMin: 15,
    speedMax: 20,
    levelMin: 10,
    levelMax: 700,
    minArea: 0.05,
    maxArea: 0.75,
    curve: 'fix',
  });
  // Only #lip_table populates runtime lips
  assert.equal(face.lips.length, 1);
  assert.equal(face.lips[0].code, '1');
  assert.equal(face.lips[0].variable, 'face_talk');

  // A file containing ONLY legacy #lip does not activate runtime M2Lip
  const legacyOnly = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif\n',
    'ca01.dif': [
      '#dif',
      '2 mouth',
      '#pattern',
      '%2 1 default',
      'face_mouth 0',
      '#lip',
      '2 1 120 124 15 20 10 700 0.05 0.75 fix',
    ].join('\n'),
  });
  assert.equal(legacyOnly.expressions('ca01.dif').legacyLips.length, 1);
  assert.equal(legacyOnly.expressions('ca01.dif').lips.length, 0);
  const doc = await buildDocument(['face_mouth']);
  const model = new M2Model(doc, { profiles: legacyOnly, program: 'ca01,1,1,1' });
  assert.deepEqual(model.external.lip.entries, []);
});

test('#same and #start rewrite transition endpoints (ha03.inc) and settle to original target upon completion', async () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nha03 ha03.pfl\n',
    'ha03.pfl': '#charaname\n1 body ha03\n#motname\n1 0 base ha03.dif\n',
    'ha03.dif': [
      '#dif',
      '1 eye',
      '2 tie',
      '#pattern',
      '%1 1 default',
      'face_eye_open 0',
      '%1 2',
      'face_eye_open 30',
      '%1 3',
      'face_eye_open 20',
      '%2 1 default',
      'tie_var 20',
      '%2 2',
      'tie_var 30',
      '#chain',
      '1 linear 10',
      '2 linear 10',
      '#same',
      'face_eye_open 5 30',
      'tie_var 10 30',
      '#start',
      'face_eye_open 30 5',
    ].join('\n'),
  });

  const face = profiles.expressions('ha03.dif');
  assert.deepEqual(face.same.face_eye_open, [5, 30]);
  assert.deepEqual(face.start.face_eye_open, [{ from: 30, to: 5 }]);

  const doc = await buildDocument(['face_eye_open', 'tie_var'], {
    graphVariables: ['face_eye_open'],
  });
  const model = new M2Model(doc, { profiles, program: 'ha03,1,1,1' });
  model.update(0);
  assert.equal(model.animation.variable('face_eye_open'), 0);

  // Case 1: 0 -> 30 picks w1 = 5 via #same (|0-5| < |0-30|), tweens 0 -> 5, then settles at 30
  // (M2 linear maps to DLL easing 1 -> power 2, so phase 0.5 has weight 0.25)
  model.setProgram('ha03,1,2,1', { animate: true });
  model.update(5);
  assert.ok(Math.abs(model.animation.variable('face_eye_open') - 1.25) < 1e-3);
  assert.equal(model.busy, true);
  model.update(10);
  assert.equal(model.animation.variable('face_eye_open'), 30);
  assert.equal(model.busy, false);

  // Case 2: 30 -> 0 picks w0 = 5 via #same (|0-5| < |0-30|) and tweens 5 -> 0 (halfway = 3.75)
  model.setProgram('ha03,1,1,1', { animate: true });
  model.update(15);
  assert.ok(Math.abs(model.animation.variable('face_eye_open') - 3.75) < 1e-3);
  model.update(20);
  assert.equal(model.animation.variable('face_eye_open'), 0);

  // Case 3: 30 -> 20: #same keeps w0 = 30 (|20-30|=10 < |20-5|=15), then #start rewrites 30 -> 5!
  model.setProgram('ha03,1,2,1', { animate: false });
  model.update(21);
  assert.equal(model.animation.variable('face_eye_open'), 30);
  model.setProgram('ha03,1,3,1', { animate: true });
  model.update(26); // phase 0.5 from 5 -> 20 with power 2: 5 + 0.25 * 15 = 8.75
  assert.ok(Math.abs(model.animation.variable('face_eye_open') - 8.75) < 1e-3);
  model.update(31);
  assert.equal(model.animation.variable('face_eye_open'), 20);

  // Case 4: #same tie-breaking picks smaller candidate (tie_var: 20 -> 30 with [10, 30] -> |20-10| == |20-30| -> 10)
  model.setProgram('ha03,1,3,2', { animate: true });
  model.update(36); // phase 0.5 from 20 -> 10 with power 2: 20 + 0.25 * (-10) = 17.5
  assert.ok(Math.abs(model.animation.variable('tie_var') - 17.5) < 1e-3);
  model.update(41); // settles to original target 30
  assert.equal(model.animation.variable('tie_var'), 30);

  // Case 5: finish() mid-#same transition settles directly to original raw target 30
  model.setProgram('ha03,1,1,1', { animate: false });
  model.update(42);
  model.setProgram('ha03,1,2,1', { animate: true });
  model.update(45);
  assert.ok(model.animation.variable('face_eye_open') < 5);
  model.finish();
  assert.equal(model.animation.variable('face_eye_open'), 30);
  assert.equal(model.busy, false);
});

test('#smooth starts mid-flight transitions from live value and bypasses #same/#start', async () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif body.dif\n',
    'ca01.dif': [
      '#dif',
      '1 v',
      '#pattern',
      '%1 1 default',
      'smooth_var 0',
      'snapped_var 0',
      '%1 2',
      'smooth_var 30',
      'snapped_var 30',
      '#chain',
      '1 linear 10',
      '#same',
      'smooth_var 5 30',
      '#start',
      'smooth_var 30 5',
    ].join('\n'),
    'body.dif': '#smooth\nsmooth_var\n',
  });

  const doc = await buildDocument(['smooth_var', 'snapped_var']);
  const model = new M2Model(doc, { profiles, program: 'ca01,1,1' });
  model.update(0);

  // Start transitioning both 0 -> 30 over 10 frames; smooth_var ignores #same (tweens toward 30, not 5)
  // (M2 linear -> power 2, so phase 0.5 gives 0.25 * 30 = 7.5)
  model.setProgram('ca01,1,2', { animate: true });
  model.update(5);
  assert.ok(Math.abs(model.animation.variable('smooth_var') - 7.5) < 1e-3);
  assert.ok(Math.abs(model.animation.variable('snapped_var') - 7.5) < 1e-3);

  // Interrupt mid-flight back to 0 over 10 frames:
  // - smooth_var starts from live 7.5 -> phase 0.5 with power 2: 7.5 + 0.25 * (-7.5) = 5.625
  // - snapped_var (not in #smooth) snaps start to prevTarget 30 -> phase 0.5: 30 + 0.25 * (-30) = 22.5
  model.setProgram('ca01,1,1', { animate: true });
  model.update(10);
  assert.ok(Math.abs(model.animation.variable('smooth_var') - 5.625) < 1e-3);
  assert.ok(Math.abs(model.animation.variable('snapped_var') - 22.5) < 1e-3);
  model.update(15);
  assert.equal(model.animation.variable('smooth_var'), 0);
  assert.equal(model.animation.variable('snapped_var'), 0);
});

test('#group and #group_inertia trigger exact inertia_dif impulse only on same-group model switch', async () => {
  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\nca02 ca02.pfl\ncb01 cb01.pfl\n',
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif body.dif\n',
    'ca02.pfl': '#charaname\n1 body ca02\n#motname\n1 0 base ca01.dif body.dif\n',
    'cb01.pfl': '#charaname\n1 body cb01\n#motname\n1 0 base ca01.dif body.dif\n',
    'ca01.dif': [
      '#material',
      'hair_UD 7 1.8 2.2 0.15 50 0 30 0',
      'hair_LR 7 1.8 2.2 0.15 50 0 30 0',
      '#inertia_ud',
      'hair_UD',
      '#inertia_lr',
      'hair_LR',
      '#inertia_dif',
      'head_UD hair_UD 0.60 25.0',
      'other_src hair_LR 0.60 25.0',
    ].join('\n'),
    'body.dif': ['#group', 'ca01 ca02 ca03', 'cb01 cb02', '#group_inertia', 'head_UD'].join('\n'),
  });

  const body = profiles.expressions('body.dif');
  assert.equal(body.groups.ca01, 0);
  assert.equal(body.groups.ca02, 0);
  assert.equal(body.groups.cb01, 1);
  assert.deepEqual(body.groupInertia, ['head_UD']);

  const doc = await buildDocument(['head_UD', 'other_src', 'hair_UD', 'hair_LR']);

  // Same group, different model: ca01.psb -> ca02
  const sameGroup = new M2Model(doc, { profiles, program: 'ca02,1', previousModel: 'm2/CA01.psb' });
  sameGroup.position = [0, 0];
  sameGroup.update(0); // initial frame
  sameGroup.update(1); // first active frame (readyFrame = 0 + 0 + 1 = 1)
  // Native force-trigger impulse is -material.limit * (1 / rule.limit) = -50 * (1 / 25) = -2
  // (NOT multiplied by rule.power = 0.60). After 1 spring step with mass=7, spring=1.8, step=0.15:
  const limit = f(50);
  const expectedInitPos = f(-f(limit * f(1 / f(25))));
  const expectedAccel = f(-f(f(1.8) * expectedInitPos) / f(7));
  const expectedVel = f(expectedAccel * f(0.15));
  const expectedPos = f(expectedInitPos + f(f(0.15) * expectedVel));
  const expectedHairUD = f(f(expectedPos / limit) * f(30));
  assert.equal(sameGroup.animation.variable('hair_UD'), expectedHairUD);
  assert.notEqual(expectedHairUD, 0);
  // other_src is NOT in #group_inertia -> hair_LR stays 0
  assert.equal(sameGroup.animation.variable('hair_LR'), 0);

  // Different group: cb01 -> ca02 must NOT trigger
  const diffGroup = new M2Model(doc, { profiles, program: 'ca02,1' });
  assert.equal(diffGroup.applyGroupInertia('cb01.psb'), false);
  diffGroup.position = [0, 0];
  diffGroup.update(0);
  diffGroup.update(1);
  assert.equal(diffGroup.animation.variable('hair_UD'), 0);

  // Same model: ca02 -> ca02 must NOT trigger
  assert.equal(diffGroup.applyGroupInertia('ca02.psb'), false);
});

test('#waiting parses .wt tables (algo 0/1/2, 1s startDir, %time fallback), evaluates waves, crossfades 60 frames, and round-trips snapshots', async () => {
  const wtText = [
    '// Harukaze-style waiting table',
    '#act_algo2',
    '%time',
    '100',
    '%set',
    'body_UD  2  20  0  0  100  100',
    '#act_algo1',
    '%time',
    '100',
    '%set',
    'bust_UD  1  0  30  1s  100',
    '#act_algo0',
    '%time',
    '100',
    '%set',
    'body_LR  0  10  20  0  50  100',
    'head_LR  0  10  20  1  50  100',
  ].join('\n');

  const parsed = readM2Waiting(wtText);
  assert.equal(parsed.act_algo1.entries[0].startDir, 1); // C atoi("1s") === 1
  assert.equal(parsed.act_algo1.entries[0].durationRange, null); // falls back to %time
  assert.deepEqual(parsed.act_algo2.entries[0].minusRange, [20, 20]);

  const profiles = makeProfiles({
    'm2view.cnf': '#fade\n0\n#profile\nha01 ha01.pfl\n',
    'ha01.pfl': '#charaname\n1 body ha01\n#motname\n1 0 base ha01.dif body_ha01.dif\n',
    'ha01.dif': [
      '#dif',
      '1 face',
      '#pattern',
      '%1 1 default',
      'face_base 0',
      '#material',
      'bust_UD 7 1.8 2.2 0.15 50 0 30 0',
      '#inertia_ud',
      'bust_UD',
    ].join('\n'),
    'body_ha01.dif': [
      '#dif',
      '1 pose',
      '#pattern',
      '%1 1 default',
      'body_UD 5',
      'body_LR 0',
      'head_LR 0',
      '#waiting',
      'ha01.wt',
    ].join('\n'),
    'ha01.wt': wtText,
  });

  assert.deepEqual(profiles.expressions('body_ha01.dif').waitingFiles, ['ha01.wt']);
  assert.ok(profiles.expressions('body_ha01.dif').waitingMotions.act_algo2);

  const doc = await buildDocument(['face_base', 'body_UD', 'body_LR', 'head_LR', 'bust_UD']);
  const model = new M2Model(doc, { profiles, program: 'ha01,1,1' });
  model.position = [0, 0];
  model.update(0);
  model.update(1); // active frame; body_UD base = 5

  // Algo 2: body_UD oscillates 5 -> 5 - 20 = -15 at t = 50, back to 5 at t = 100 (no accumulation!)
  assert.equal(model.setWaitingMotion('act_algo2'), true);
  model.update(10); // startFrame = 10, elapsed = 0 -> offset = 0
  assert.equal(model.animation.variable('body_UD'), 5);
  model.update(60); // elapsed = 50 (half period) -> cos(pi) = -1 -> offset = -20 -> 5 - 20 = -15
  assert.ok(Math.abs(model.animation.variable('body_UD') - -15) < 1e-4);
  model.update(110); // elapsed = 100 -> wraps to 0 -> offset = 0 -> back to base 5
  assert.ok(Math.abs(model.animation.variable('body_UD') - 5) < 1e-4);

  // Algo 0: body_LR (startDir=0 -> negative first -> -10 at t=25, +20 at t=75)
  //         head_LR (startDir=1 -> positive first -> +20 at t=25, -10 at t=75)
  const m0 = new M2Model(doc, { profiles, program: 'ha01,1,1' });
  m0.position = [0, 0];
  m0.update(0);
  assert.equal(m0.setWaitingMotion('act_algo0'), true);
  m0.update(1); // elapsed = 0
  m0.update(26); // elapsed = 25
  assert.ok(Math.abs(m0.animation.variable('body_LR') - -10) < 1e-4);
  assert.ok(Math.abs(m0.animation.variable('head_LR') - 20) < 1e-4);
  m0.update(76); // elapsed = 75
  assert.ok(Math.abs(m0.animation.variable('body_LR') - 20) < 1e-4);
  assert.ok(Math.abs(m0.animation.variable('head_LR') - -10) < 1e-4);

  // Snapshot/restore determinism during active waiting + 60-frame crossfade to algo 1 (bust_UD)
  assert.equal(m0.setWaitingMotion('act_algo1'), true);
  m0.update(100); // crossfade = 0 (100% old, 0% new)
  m0.update(130); // crossfade = 30 (50% old, 50% new; act_algo1 at t=30 has bust_UD > 0)
  assert.ok(m0.animation.variable('bust_UD') > 0);
  const restored = new M2Model(doc, { profiles, program: 'ha01,1,1' });
  restored.restore(m0.snapshot());
  for (const frame of [140, 150, 160, 180]) {
    m0.update(frame);
    restored.update(frame);
    assert.deepEqual(restored.snapshot(), m0.snapshot());
    assert.equal(restored.animation.variable('bust_UD'), m0.animation.variable('bust_UD'));
    assert.equal(restored.animation.variable('body_LR'), m0.animation.variable('body_LR'));
  }
  // After 60-frame crossfade completed at frame 160, body_LR returned to base 0
  assert.equal(m0.animation.variable('body_LR'), 0);

  // Stopping via empty name fades bust_UD back to 0 over 60 frames; disabling restores immediately
  assert.equal(m0.setWaitingMotion(''), false);
  m0.update(200);
  m0.update(260);
  assert.equal(m0.animation.variable('bust_UD'), 0);

  assert.equal(m0.setWaitingMotion('act_algo1'), true);
  m0.update(300);
  m0.update(350); // peak bust_UD = 30
  assert.ok(Math.abs(m0.animation.variable('bust_UD') - 30) < 1e-4);
  m0.setWaitingEnabled(false);
  m0.update(351);
  assert.equal(m0.animation.variable('bust_UD'), 0);
});

test('#linked_with_window parses m2view.cnf and gates M2Model window-move inertia cleanly', async () => {
  const baseFiles = {
    'ca01.pfl': '#charaname\n1 body ca01\n#motname\n1 0 base ca01.dif\n',
    'ca01.dif': ['#material', 'hair_LR 7 1.8 2.2 0.15 50 0 30 0', '#inertia_lr', 'hair_LR'].join(
      '\n',
    ),
  };

  const disabled = makeProfiles({
    ...baseFiles,
    'm2view.cnf': '#fade\n0\n#profile\nca01 ca01.pfl\n',
  });
  assert.equal(disabled.linkedWithWindow, false);

  const explicitZero = makeProfiles({
    ...baseFiles,
    'm2view.cnf': '#fade\n0\n#linked_with_window\n1\n0\n#profile\nca01 ca01.pfl\n',
  });
  assert.equal(explicitZero.linkedWithWindow, false);

  const enabled = makeProfiles({
    ...baseFiles,
    'm2view.cnf': '#fade\n0\n#linked_with_window\n1\n#profile\nca01 ca01.pfl\n',
  });
  assert.equal(enabled.linkedWithWindow, true);

  const doc = await buildDocument(['hair_LR']);

  // Disabled: setWindowPosition returns false and leaves spring untouched
  const mDisabled = new M2Model(doc, { profiles: disabled, program: 'ca01,1' });
  mDisabled.position = [0, 0];
  mDisabled.update(0);
  assert.equal(mDisabled.setWindowPosition(100, 100), false);
  assert.equal(mDisabled.setWindowPosition(120, 100), false);
  mDisabled.update(1);
  assert.equal(mDisabled.animation.variable('hair_LR'), 0);

  // Enabled, fixed browser canvas (unmoved window): zero delta -> zero inertia
  const mFixed = new M2Model(doc, { profiles: enabled, program: 'ca01,1' });
  mFixed.position = [0, 0];
  mFixed.update(0);
  mFixed.update(1);
  assert.equal(mFixed.animation.variable('hair_LR'), 0);

  // Enabled, desktop window move delta feeds inertia LR spring identically to model movement
  const mMoved = new M2Model(doc, { profiles: enabled, program: 'ca01,1' });
  mMoved.position = [0, 0];
  mMoved.update(0);
  assert.equal(mMoved.setWindowPosition(100, 100), true);
  assert.equal(mMoved.setWindowPosition(110, 100), true);
  mMoved.update(1);
  assert.notEqual(mMoved.animation.variable('hair_LR'), 0);
});

test('EmoteProfiles.load includes .wt files alongside .cnf/.pfl/.dif/.inc without regressing existing profiles', async () => {
  const enc = (s) => new TextEncoder().encode(s);
  const files = new Map([
    ['m2view.cnf', enc('#fade\n20\n#linked_with_window\n1\n#profile\nha01 ha01.pfl\n')],
    ['ha01.pfl', enc('#charaname\n1 body ha01\n#motname\n1 0 base ha01.dif body.dif\n')],
    ['ha01.dif', enc('#scale\n1 1\n#dif\n1 eye\n#pattern\n%1 1 default\nv0 0\n')],
    ['body.dif', enc('#waiting\nha01.wt\n')],
    ['ha01.wt', enc('#idle_wave\n%time\n120\n%set\nv0 1 0 10 0 100 120\n')],
  ]);
  const game = {
    index: files,
    require: async (name) => files.get(name),
  };
  const profiles = await EmoteProfiles.load(game);
  assert.equal(profiles.linkedWithWindow, true);
  assert.equal(profiles.expressions('body.dif').waitingMotions.idle_wave.entries.length, 1);
  assert.deepEqual(profiles.pose('ha01,1,1').variables, { v0: 0 });
});
