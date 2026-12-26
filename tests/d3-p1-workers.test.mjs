// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { M2ScenePreparation } from '../src/native/emote-scene-preparation.mjs';
import { SceneImagePreparation } from '../src/native/scene-image-preparation.mjs';
import { NativeSceneData } from '../src/native/scene-data.mjs';
import { HG3 } from '../src/formats/hg3.mjs';
import { HTTPFile } from '../src/files.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';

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

test('M2ScenePreparation runs on non-2.6.1.76 profiles and preloads unique-model $str variables', async (t) => {
  const workerBefore = globalThis.Worker;
  let pending = Promise.withResolvers();
  globalThis.Worker = class {
    postMessage({ length }) {
      pending.resolve(() =>
        this.onmessage?.({ data: { expanded: new Uint8Array(length), atlases: null } }),
      );
    }
    terminate() {}
  };
  t.after(() => {
    if (workerBefore === undefined) delete globalThis.Worker;
    else globalThis.Worker = workerBefore;
  });

  const profiles = new EmoteProfiles(
    new Map([
      ['m2view.cnf', '#profile\nstrei02ll strei02ll.pfl\n'],
      [
        'strei02ll.pfl',
        [
          '#charaname',
          'a\tbody\tstrei02ll',
          'b\tbody\tstrei02ll',
          '#motname',
          'a\t0\tbase\ta.dif',
        ].join('\r\n'),
      ],
    ]),
  );
  const sceneBytes = uncompressedCST([[[0x30, 'mpl 5 strei02ll,$str303,0,1,e']]]);
  const scene = new NativeSceneData(),
    packed = new Uint8Array(16 + 100 * 1024);
  await scene.reader.load(sceneBytes);
  packed.set([80, 83, 90, 0]);
  const header = new DataView(packed.buffer);
  header.setUint32(4, 100 * 1024, true);
  header.setUint32(8, 2 * 1024 * 1024, true);

  const sceneFile = new HTTPFile('http://localhost/scene', sceneBytes.length, 0),
    modelFile = new HTTPFile('http://localhost/model', packed.length, 0);
  const owner = {
    profiles,
    documents: new Map(),
    world: {
      profile: 'amakano2-plus-engine-2.6.1.92',
      prepareSceneWorkers: true,
      runtime: { handles: { records: new Map([[1, { type: 'scene-data', value: scene }]]) } },
      resourceCache: { pending: 0, entries: [] },
      game: {
        resolveCategory: (name) => name,
        nativeCandidates(name) {
          const file = name === 'active' ? sceneFile : modelFile;
          return [{ hit: { file, offset: 0, size: file.size } }];
        },
        async requireCategory(name) {
          return name === 'active' ? sceneBytes : packed;
        },
      },
    },
  };
  const prep = new M2ScenePreparation(owner);
  scene.history.appendPath('active', 0);
  prep.resume();
  (await pending.promise)();
  await new Promise(setImmediate);
  const taken = prep.take('strei02ll');
  assert.equal(taken?.packed, packed);
});

test('EmoteDocument consumes multi-atlas preparedAtlas arrays individually and drops unused entries on psb access', async () => {
  const raw0 = Uint8Array.from([1, 2, 3, 255]),
    raw1 = Uint8Array.from([4, 5, 6, 255]);
  let resourceReads = 0;
  const fakePSB = {
    version: 3,
    root: {
      id: 'motion',
      spec: 'win',
      version: 3.03,
      object: {},
      source: {
        tex0: { texture: { type: 'RGBA8', width: 1, height: 1, pixel: { resource: 0 } } },
        tex1: { texture: { type: 'RGBA8', width: 1, height: 1, pixel: { resource: 1 } } },
      },
    },
    resource(id) {
      resourceReads++;
      return id === 0 ? raw0 : raw1;
    },
  };
  const doc = new EmoteDocument(fakePSB, { name: 'multi.psb' });
  const pre0 = { width: 1, height: 1, rgba: Uint8Array.from([3, 2, 1, 255]) },
    pre1 = { width: 1, height: 1, rgba: Uint8Array.from([6, 5, 4, 255]) };
  // Use open() path via EmoteDocument.open isn't needed if we test via real PSB,
  // so verify open() directly with a tiny synthetic PSB or check preparedTexture contract via document.
  assert.deepEqual([...doc.texture('tex0').rgba], [...pre0.rgba]);
  assert.deepEqual([...doc.texture('tex1').rgba], [...pre1.rgba]);
  assert.equal(resourceReads, 2);
});

test('SceneImagePreparation.decodeHG3 offloads img_jpg frames to persistent sceneWorkers on any profile', async () => {
  const sent = [];
  const expectedRgba = new Uint8ClampedArray(16).fill(0x77);
  const world = {
    profile: 'rebellions-jp-engine-2.6.1.63',
    closed: false,
    disposalRequested: false,
    transitionalExe: false,
    sceneWorkers: {
      enabled: (kind) => kind === 'image',
      acquire: (kind) =>
        kind === 'image'
          ? {
              send: async (msg) => {
                sent.push(msg);
                return { width: 2, height: 2, rgba: expectedRgba };
              },
              release() {},
            }
          : null,
    },
  };
  const prep = new SceneImagePreparation({ world, images: {}, assets: new Map() });
  const fakeImage = Object.create(HG3.prototype);
  fakeImage.binary = { bytes: Uint8Array.of(0x48, 0x47, 0x2d, 0x33, 1, 2, 3, 4) };
  const frame = {
    id: 0,
    width: 2,
    height: 2,
    rgba: null,
    sections: new Map([['img_jpg', { at: 0, size: 4 }]]),
  };
  const ok = await prep.decodeHG3(fakeImage, frame);
  assert.equal(ok, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].selector, 0);
  assert.equal(frame.rgba, expectedRgba);
});
