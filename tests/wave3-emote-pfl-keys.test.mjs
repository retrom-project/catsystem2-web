// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { HTTPFile } from '../src/files.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { M2ScenePreparation } from '../src/native/emote-scene-preparation.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';

function uncompressedCST(blocks) {
  const lines = blocks.flat(),
    strings = [],
    offsets = [];
  for (const [kind, text] of lines) {
    offsets.push(strings.length);
    strings.push(1, kind, ...encodeCP932(text), 0);
  }
  const body = new Uint8Array(16 + blocks.length * 8 + lines.length * 4 + strings.length),
    view = new DataView(body.buffer);
  const header = [
    body.length - 16,
    blocks.length,
    blocks.length * 8,
    blocks.length * 8 + lines.length * 4,
  ];
  header.forEach((value, i) => view.setUint32(i * 4, value, true));
  let start = 0;
  blocks.forEach((block, i) => {
    view.setUint32(16 + i * 8, block.length, true);
    view.setUint32(20 + i * 8, start, true);
    start += block.length;
  });
  offsets.forEach((offset, i) => view.setUint32(16 + blocks.length * 8 + i * 4, offset, true));
  body.set(strings, 16 + header[3]);
  const file = new Uint8Array(16 + body.length),
    fileView = new DataView(file.buffer);
  file.set(new TextEncoder().encode('CatScene'));
  fileView.setUint32(8, 0, true);
  fileView.setUint32(12, body.length, true);
  file.set(body, 16);
  return file;
}

test('alphabetic .pfl #charaname and #motname keys resolve exact costumes without NaN collisions', () => {
  const profiles = new EmoteProfiles(
    new Map([
      ['m2view.cnf', '#profile\nsthona01l sthona1l.pfl\n'],
      [
        'sthona1l.pfl',
        [
          '#charaname',
          'a\tbody\tsthona01al',
          'b\tbody\tsthona01bl',
          'c\tbody\tsthona01cl',
          'd\tbody\tsthona01dl',
          't\tbody\tsthona01tl',
          '#motname',
          'a\t0\t全身変形基礎\tsthona1l_a.dif',
          'b\t0\t全身変形基礎\tsthona1l_b.dif',
          'c\t0\t全身変形基礎\tsthona1l_c.dif',
          'd\t0\t全身変形基礎\tsthona1l_d.dif',
          't\t0\t全身変形基礎\tsthona1l_t.dif',
        ].join('\r\n'),
      ],
      [
        'sthona1l_a.dif',
        '#position\n-400 -10\n#dif\n2\n3\n#pattern\n%2 1\ncheek 10\n%3 e\nface_sad 1\n',
      ],
      [
        'sthona1l_c.dif',
        '#position\n-485 -11\n#dif\n2\n3\n#pattern\n%2 1\ncheek 20\n%3 e\nface_sad 2\n',
      ],
      [
        'sthona1l_t.dif',
        '#position\n-500 -20\n#dif\n2\n3\n#pattern\n%2 1\ncheek 30\n%3 e\nface_sad 3\n',
      ],
    ]),
  );

  const parsed = profiles.profile('sthona01l');
  assert.equal(Object.hasOwn(parsed.bodies, 'NaN'), false);
  assert.equal(Object.hasOwn(parsed.characters, 'NaN'), false);
  assert.equal(Object.hasOwn(parsed.idles, 'NaN'), false);
  assert.equal(Object.hasOwn(parsed.expressions, 'NaN'), false);
  assert.deepEqual(Object.keys(parsed.bodies), ['a', 'b', 'c', 'd', 't']);

  const uniform = profiles.pose('sthona01l,c,0,1,e,0,0,0,0,0');
  assert.equal(uniform.model, 'sthona01cl');
  assert.equal(uniform.character, 'body');
  assert.equal(uniform.motion, '全身変形基礎');
  assert.equal(uniform.idle, '全身変形基礎');
  assert.equal(uniform.hasFaceDescriptor, true);
  assert.equal(uniform.positionX, -485);
  assert.equal(uniform.positionY, -11);
  assert.equal(uniform.codes[2], '1');
  assert.equal(uniform.codes[3], 'e');
  assert.equal(uniform.variables.cheek, 20);
  assert.equal(uniform.variables.face_sad, 2);

  const first = profiles.pose('sthona01l,a,0,1,e,0,0,0,0,0');
  assert.equal(first.model, 'sthona01al');
  assert.equal(first.positionX, -400);
  assert.equal(first.variables.cheek, 10);

  const apron = profiles.pose('sthona01l,t,0,1,e,0,0,0,0,0');
  assert.equal(apron.model, 'sthona01tl');
  assert.equal(apron.positionX, -500);
  assert.equal(apron.variables.cheek, 30);
});

test('mixed numeric, leading-zero, alphabetic, and case-sensitive .pfl keys follow exact string semantics', () => {
  const profiles = new EmoteProfiles(
    new Map([
      ['m2view.cnf', '#profile\ncb03 cb03.pfl\n'],
      [
        'cb03.pfl',
        [
          '#charaname',
          '0\tbody_zero\tcb03_zero',
          '00\tbody_zz\tcb03_double_zero',
          '1\tbody_one\tcb03_one\tbody_cb03',
          '01\tbody_01\tcb03_zero_one',
          'a\tbody_a\tcb03_a',
          'A\tbody_upper_a\tcb03_upper_a',
          'c\tbody_c\tcb03_c',
          'c\tdup_should_lose\tcb03_dup',
          '#motname',
          '0\t0\tidle_zero\texpr_0.dif\tbody_shared.dif',
          '00\t00\tidle_double_zero\texpr_00.dif',
          '1\t0\tidle_one_0\texpr_1.dif\tbody_one.dif',
          '1\t-1\tidle_one_off\texpr_1_off.dif\tbody_one.dif',
          '01\t0\tidle_01\texpr_01.dif',
          'a\t0\tidle_a_0\texpr_a0.dif\tbody_a.dif',
          'a\talt\tidle_a_alt\texpr_a_alt.dif',
          'A\t0\tidle_upper_a\texpr_upper_a.dif',
          'c\t0\tidle_c\texpr_c.dif',
        ].join('\n'),
      ],
      ['expr_0.dif', '#defval\nmarker 0\n'],
      ['expr_00.dif', '#defval\nmarker 100\n'],
      ['expr_1.dif', '#defval\nmarker 1\n'],
      ['expr_1_off.dif', '#defval\nmarker -1\n'],
      ['expr_01.dif', '#defval\nmarker 101\n'],
      ['expr_a0.dif', '#defval\nmarker 10\n'],
      ['expr_a_alt.dif', '#defval\nmarker 11\n'],
      ['expr_upper_a.dif', '#defval\nmarker 20\n'],
      ['expr_c.dif', '#defval\nmarker 30\n'],
      ['body_shared.dif', '#defval\nbody_tag 1\n'],
      ['body_one.dif', '#defval\nbody_tag 2\n'],
      ['body_a.dif', '#defval\nbody_tag 3\n'],
    ]),
  );

  // "0" vs "00" are distinct string keys
  const p0 = profiles.pose('cb03,0,0:0');
  assert.equal(p0.model, 'cb03_zero');
  assert.equal(p0.character, 'body_zero');
  assert.equal(p0.motion, 'idle_zero');
  assert.equal(p0.variables.marker, 0);
  assert.equal(p0.variables.body_tag, 1);

  const p00 = profiles.pose('cb03,00,0:00');
  assert.equal(p00.model, 'cb03_double_zero');
  assert.equal(p00.character, 'body_zz');
  assert.equal(p00.motion, 'idle_double_zero');
  assert.equal(p00.variables.marker, 100);
  assert.equal(p00.variables.body_tag, undefined);

  // "00" idle does not silently coerce to "0" idle
  const p0MissIdle = profiles.pose('cb03,0,0:00');
  assert.equal(p0MissIdle.model, 'cb03_zero');
  assert.equal(p0MissIdle.motion, '');
  assert.equal(p0MissIdle.idle, undefined);

  // "1" with trailing extra #charaname token picks rest[1] (cb03_one), not rest.at(-1) (body_cb03)
  const p1 = profiles.pose('cb03,1,0:0');
  assert.equal(p1.model, 'cb03_one');
  assert.equal(p1.character, 'body_one');
  assert.equal(p1.motion, 'idle_one_0');
  assert.equal(p1.variables.marker, 1);
  assert.equal(p1.variables.body_tag, 2);

  // Negative motion key "-1" selects its own motion and expression
  const p1Off = profiles.pose('cb03,1,0:-1');
  assert.equal(p1Off.model, 'cb03_one');
  assert.equal(p1Off.motion, 'idle_one_off');
  assert.equal(p1Off.variables.marker, -1);

  // "01" is distinct from "1"
  const p01 = profiles.pose('cb03,01,0:0');
  assert.equal(p01.model, 'cb03_zero_one');
  assert.equal(p01.character, 'body_01');
  assert.equal(p01.motion, 'idle_01');
  assert.equal(p01.variables.marker, 101);
  assert.equal(p01.variables.body_tag, undefined);

  // Case sensitivity: "a" vs "A", and alphabetic idle key "alt"
  const pLowerA = profiles.pose('cb03,a,0:');
  assert.equal(pLowerA.model, 'cb03_a');
  assert.equal(pLowerA.motion, 'idle_a_0');
  assert.equal(pLowerA.variables.marker, 10);
  assert.equal(pLowerA.variables.body_tag, 3);

  const pLowerAAlt = profiles.pose('cb03,a:alt');
  assert.equal(pLowerAAlt.model, 'cb03_a');
  assert.equal(pLowerAAlt.motion, 'idle_a_alt');
  assert.equal(pLowerAAlt.variables.marker, 11);
  assert.equal(pLowerAAlt.variables.body_tag, undefined);

  const pUpperA = profiles.pose('cb03,A,0');
  assert.equal(pUpperA.model, 'cb03_upper_a');
  assert.equal(pUpperA.character, 'body_upper_a');
  assert.equal(pUpperA.motion, 'idle_upper_a');
  assert.equal(pUpperA.variables.marker, 20);

  // Duplicate #charaname key keeps first entry, and missing key "C" does not match lowercase "c"
  const pLowerC = profiles.pose('cb03,c');
  assert.equal(pLowerC.model, 'cb03_c');
  assert.equal(pLowerC.character, 'body_c');
  assert.equal(pLowerC.motion, 'idle_c');

  const pUpperCMiss = profiles.pose('cb03,C');
  assert.equal(pUpperCMiss.model, 'cb03_zero');
  assert.equal(pUpperCMiss.character, '');
  assert.equal(pUpperCMiss.motion, '');
  assert.equal(pUpperCMiss.idle, undefined);
});

test('short #motname, single-column #charaname, and prototype-named keys stay safe', () => {
  const profiles = new EmoteProfiles(
    new Map([
      ['m2view.cnf', '#profile\nshort short.pfl\n'],
      [
        'short.pfl',
        [
          '#charaname',
          '1\tonly_model',
          'toString\tbody_proto\tproto_model',
          '#motname',
          '1\tbase\tshort.dif',
          'toString\t0\tproto_idle\tproto.dif',
        ].join('\n'),
      ],
      ['short.dif', '#defval\nv 7\n'],
      ['proto.dif', '#defval\nv 9\n'],
    ]),
  );

  const p1 = profiles.pose('short,1,0:0');
  assert.equal(p1.model, 'only_model');
  assert.equal(p1.character, '');
  assert.equal(p1.idle, undefined);
  assert.equal(p1.motion, '');
  assert.equal(p1.hasFaceDescriptor, false);
  assert.equal(p1.variables.v, 7);

  const pProto = profiles.pose('short,toString,0:0');
  assert.equal(pProto.model, 'proto_model');
  assert.equal(pProto.character, 'body_proto');
  assert.equal(pProto.idle, 'proto_idle');
  assert.equal(pProto.hasFaceDescriptor, true);
  assert.equal(pProto.variables.v, 9);

  // Unlisted prototype property name "constructor" must not match Object.prototype.constructor
  const pCtor = profiles.pose('short,constructor,0:0');
  assert.equal(pCtor.model, 'only_model');
  assert.equal(pCtor.character, '');
  assert.equal(pCtor.idle, undefined);
});

test('M2ScenePreparation preloads alphabetic, numeric, and leading-zero costume keys and skips script variables', async (t) => {
  const workerBefore = globalThis.Worker;
  let pending = Promise.withResolvers();
  globalThis.Worker = class {
    postMessage({ bytes, length }) {
      assert.equal(bytes.length, 65536);
      pending.resolve(() => this.onmessage?.({ data: { expanded: new Uint8Array(length) } }));
    }
    terminate() {}
  };
  t.after(() => {
    if (workerBefore === undefined) delete globalThis.Worker;
    else globalThis.Worker = workerBefore;
  });

  const profiles = new EmoteProfiles(
    new Map([
      ['m2view.cnf', '#profile\nsthona01l sthona1l.pfl\n'],
      [
        'sthona1l.pfl',
        [
          '#charaname',
          'a\tbody\tsthona01al',
          'c\tbody\tsthona01cl',
          '01\tbody\tsthona0101l',
          't\tbody\tsthona01tl',
          '#motname',
          'a\t0\t全身変形基礎\tsthona1l.dif',
          'c\t0\t全身変形基礎\tsthona1l.dif',
          '01\t0\t全身変形基礎\tsthona1l.dif',
          't\t0\t全身変形基礎\tsthona1l.dif',
        ].join('\r\n'),
      ],
    ]),
  );

  const sceneBytes = uncompressedCST([
    [[0x30, 'mpl 1 sthona01l,c,0,1,e,0,0,0,0,0']],
    [[0x30, 'mpl 1 sthona01l,01:0']],
    [[0x30, 'mpl 1 sthona01l,$str303,0,1,e,0,0,0,0,0']],
    [[0x30, 'mpl 1 sthona01l,toString,0']],
  ]);
  const scene = new NativeSceneData(),
    packed = new Uint8Array(16 + 65536);
  await scene.reader.load(sceneBytes);
  packed.set([80, 83, 90, 0]);
  const header = new DataView(packed.buffer);
  header.setUint32(4, 65536, true);
  header.setUint32(8, 8 * 1024 * 1024, true);

  const sceneFile = new HTTPFile('http://localhost/scene', sceneBytes.length, 0),
    modelFile = new HTTPFile('http://localhost/model', packed.length, 0),
    reads = [];
  const owner = {
    profiles,
    documents: new Map(),
    world: {
      profile: 'nekopara-vol3-engine-2.6.1.76',
      prepareSceneWorkers: true,
      runtime: { handles: { records: new Map([[1, { type: 'scene-data', value: scene }]]) } },
      resourceCache: { pending: 0, entries: [] },
      game: {
        resolveCategory: (name) => name,
        nativeCandidates(name) {
          const file = name === 'active' ? sceneFile : modelFile;
          return [{ hit: { file, offset: 0, size: file.size } }];
        },
        async requireCategory(name, category) {
          reads.push([name, category]);
          return name === 'active' ? sceneBytes : packed;
        },
      },
    },
  };

  const preparation = new M2ScenePreparation(owner);

  // Block 0: alphabetic costume key "c" preloads sthona01cl (not sthona01tl!)
  scene.history.appendPath('active', 0);
  preparation.resume();
  (await pending.promise)();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), [
    ['active', 'scene'],
    ['sthona01cl', 'm2psb'],
  ]);
  assert.equal(preparation.take('sthona01tl'), null);
  const preparedC = preparation.take('sthona01cl');
  assert.equal(preparedC?.packed, packed);

  // Block 1: leading-zero key "01" followed directly by ":0" preloads sthona0101l
  pending = Promise.withResolvers();
  scene.history.appendPath('active', 1);
  preparation.resume();
  (await pending.promise)();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), [
    ['active', 'scene'],
    ['sthona0101l', 'm2psb'],
  ]);
  assert.equal(preparation.take('sthona0101l')?.packed, packed);

  // Block 2: script string variable "$str303" is not treated as a literal key
  scene.history.appendPath('active', 2);
  preparation.resume();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), []);

  // Block 3: prototype property name "toString" does not match Object.prototype
  scene.history.appendPath('active', 3);
  preparation.resume();
  await new Promise(setImmediate);
  assert.deepEqual(reads.splice(0), [['active', 'scene']]);
  assert.equal(preparation.take('sthona01cl'), null);
});
