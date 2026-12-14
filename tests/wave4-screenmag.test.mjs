// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { EmoteDocument } from '../src/emote/document.mjs';
import { EmoteModel } from '../src/emote/model.mjs';
import { EmoteProfiles } from '../src/emote/profiles.mjs';
import { M2Model } from '../src/emote/m2-model.mjs';
import { EmoteRuntime } from '../src/emote/runtime.mjs';
import { Stage } from '../src/stage.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { NativeSoundPacket } from '../src/native/sound.mjs';
import { floatBits } from '../src/kcs/vm.mjs';
import { emoteM2SequenceFiles } from './fixtures/emote-m2-sequences.mjs';
import { memoryGame, kcsProgram } from './helpers.mjs';

const f = Math.fround;
const textBytes = (s) => new TextEncoder().encode(s.replaceAll('\n', '\r\n'));

function syntheticStageModel() {
  return new EmoteModel({
    resource: () => new Uint8Array(16).fill(255),
    root: {
      id: 'motion',
      source: {
        tex: {
          texture: { width: 2, height: 2, pixel: { resource: 0 } },
          icon: { dot: { width: 2, height: 2, left: 0, top: 0, originX: 1, originY: 1 } },
        },
      },
      object: {
        body: {
          motion: {
            base: {
              lastTime: 61,
              layer: [
                {
                  label: 'image',
                  type: 0,
                  frameList: [
                    {
                      time: 0,
                      type: 2,
                      content: { mask: 2, src: 'tex', icon: 'dot', coord: [0, 0, 0] },
                    },
                    { time: 61, type: 0 },
                  ],
                },
              ],
            },
          },
        },
      },
      metadata: {
        base: { chara: 'body', motion: 'base' },
        variableList: [],
        timelineControl: [{ label: '初期化', variableList: [{ label: 'empty', frameList: [] }] }],
      },
    },
  });
}

async function openModel({
  m2view = '#wndsize\n640 640\n#fade\n1\n#chheader\ncf\n#profile\ncf01l cf01l.pfl\n',
  dif = '#position\n-741 537\n#scale\n1 1\n#attribute\n0 -741 537 7\n',
} = {}) {
  const base = emoteM2SequenceFiles();
  const texts = new Map([
    ['m2view.cnf', m2view],
    ['cf01l.pfl', '#charaname\n1 body authored\n#motname\n1 0 base cf01l.dif\n'],
    ['cf01l.dif', dif],
  ]);
  const profiles = new EmoteProfiles(texts);
  const document = await EmoteDocument.open(base['authored.psb']);
  const model = new M2Model(document, { profiles, program: 'cf01l,1' });
  return { profiles, document, model };
}

function firstVertexXY(command) {
  const view = new DataView(
    command.bytes.buffer,
    command.bytes.byteOffset,
    command.bytes.byteLength,
  );
  return [view.getFloat32(0, true), view.getFloat32(4, true)];
}

test('EmoteProfiles parses #screenmag as float32 with last-line precedence and default/invalid fallback', async () => {
  assert.equal(new EmoteProfiles(new Map()).screenMag, 1);
  assert.equal(new EmoteProfiles(new Map([['m2view.cnf', '#fade\n20\n']])).screenMag, 1);

  const hd = new EmoteProfiles(new Map([['m2view.cnf', '#fade\n20\n#screenmag\n1.5\n']]));
  assert.equal(hd.screenMag, f(1.5));

  const repeated = new EmoteProfiles(
    new Map([
      [
        'm2view.cnf',
        '#SCREENMAG\n1.25 // first\n/* comment */\n1.5 extra_token\n#screenmag\n#fade\n20\n',
      ],
    ]),
  );
  assert.equal(repeated.screenMag, f(1.5));

  const repeatedSections = new EmoteProfiles(
    new Map([['m2view.cnf', '#screenmag\n1.25\n#fade\n10\n#screenmag\n2.25\n']]),
  );
  assert.equal(repeatedSections.screenMag, f(2.25));

  const float32Rounded = new EmoteProfiles(
    new Map([['m2view.cnf', '#screenmag\n1.3333333333333333\n']]),
  );
  assert.equal(float32Rounded.screenMag, f(1.3333333333333333));
  assert.notEqual(float32Rounded.screenMag, 1.3333333333333333);

  for (const invalid of ['not-a-number', 'Infinity', '-Infinity', 'NaN']) {
    const profiles = new EmoteProfiles(new Map([['m2view.cnf', `#screenmag\n${invalid}\n`]]));
    assert.equal(profiles.screenMag, 1, `expected fallback 1 for ${invalid}`);
  }

  const emptySection = new EmoteProfiles(new Map([['m2view.cnf', '#screenmag\n#fade\n20\n']]));
  assert.equal(emptySection.screenMag, 1);

  const game = memoryGame({ 'm2view.cnf': textBytes('#fade\n20\n#screenmag\n1.5\n') });
  const loaded = await EmoteProfiles.load(game);
  assert.equal(loaded.screenMag, f(1.5));
});

test('M2Model.update scales pose.positionX/Y by screenMag with float32 multiply and int32 truncation', async () => {
  const { model: sdModel } = await openModel({
    m2view: '#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif: '#position\n-741 537\n#scale\n1 1\n',
  });
  const { model: hdModel } = await openModel({
    m2view: '#screenmag\n1.5\n#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif: '#position\n-741 537\n#scale\n1 1\n',
  });
  const sdCmds = sdModel.update(0).commands;
  const hdCmds = hdModel.update(0).commands;

  // (-741 * 1.5) = -1111.5 -> trunc -1111; (537 * 1.5) = 805.5 -> trunc 805
  assert.deepEqual([...sdModel.animation.root.position.value], [-741, 537]);
  assert.deepEqual([...hdModel.animation.root.position.value], [-1111, 805]);
  assert.deepEqual([...hdModel.animation.root.scale.value], [1]);

  // Projected geometry shifts by exact (-370, +268) in model space.
  const [sdX, sdY] = firstVertexXY(sdCmds[0]);
  const [hdX, hdY] = firstVertexXY(hdCmds[0]);
  assert.equal(f(hdX - sdX), -370);
  assert.equal(f(hdY - sdY), 268);

  // Truncating negative fraction toward zero yields +0, never -0.
  const { model: halfModel } = await openModel({
    m2view: '#screenmag\n0.5\n#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif: '#position\n-1 1\n#scale\n1 1\n',
  });
  halfModel.update(0);
  assert.ok(Object.is(halfModel.animation.root.position.value[0], 0));
  assert.ok(Object.is(halfModel.animation.root.position.value[1], 0));

  // Float32 multiplication rounding before truncation matches native cvtdq2ps -> mulss -> cvttss2si.
  const oddMag = f(1.3333334);
  const { model: f32Model } = await openModel({
    m2view: `#screenmag\n${oddMag}\n#fade\n1\n#profile\ncf01l cf01l.pfl\n`,
    dif: '#position\n-741 537\n#scale\n1 1\n',
  });
  f32Model.update(0);
  assert.deepEqual(
    [...f32Model.animation.root.position.value],
    [f(Math.trunc(f(f(-741) * oddMag)) | 0), f(Math.trunc(f(f(537) * oddMag)) | 0)],
  );
});

test('M2Model.update keeps scaleX/Y, scaleOffsetX/Y, and script position unscaled by screenMag', async () => {
  const { model } = await openModel({
    m2view: '#screenmag\n1.5\n#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif: '#position\n-741 537\n#scale\n1.5 1.25\n#scaleoffset\n40 -60\n',
  });
  model.position = [100, -50];
  model.scale = [0.5, 0.5];
  model.update(0);

  // baseX = -1111, baseY = 805, offset = 1 - 0.5 = 0.5
  // rootX = (100 + -1111) + 40 * 0.5 = -991
  // rootY = (-50 + 805) + -60 * 0.5 = 725
  // rootScale = 1.5 * 0.5 = 0.75 (not multiplied by screenMag)
  assert.deepEqual([...model.animation.root.position.value], [-991, 725]);
  assert.deepEqual([...model.animation.root.scale.value], [f(0.75)]);
});

test('M2Model.update is bit-for-bit identical when #screenmag is absent vs explicit 1.0', async () => {
  const dif = '#position\n-741 537\n#scale\n1.25 1.25\n#scaleoffset\n12 -18\n';
  const absent = await openModel({
    m2view: '#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif,
  });
  const explicit = await openModel({
    m2view: '#screenmag\n1.0\n#fade\n1\n#profile\ncf01l cf01l.pfl\n',
    dif,
  });
  for (const { model } of [absent, explicit]) {
    model.position = [33.5, -19.25];
    model.scale = [0.8, 0.8];
  }
  const cmdsAbsent = absent.model.update(0).commands;
  const cmdsExplicit = explicit.model.update(0).commands;
  assert.deepEqual(
    [...absent.model.animation.root.position.value].map(floatBits),
    [...explicit.model.animation.root.position.value].map(floatBits),
  );
  assert.deepEqual(
    [...absent.model.animation.root.scale.value].map(floatBits),
    [...explicit.model.animation.root.scale.value].map(floatBits),
  );
  assert.equal(cmdsAbsent.length, cmdsExplicit.length);
  cmdsAbsent.forEach((cmd, i) => {
    assert.equal(
      Buffer.from(cmd.bytes).toString('hex'),
      Buffer.from(cmdsExplicit[i].bytes).toString('hex'),
    );
  });
});

test('M2Task case 529 and native 910 scale GetAttribute x/y by screenMag while keeping extra unscaled', async () => {
  const makeWorld = async (m2viewText) => {
    const base = emoteM2SequenceFiles();
    const files = {
      ...base,
      'm2view.cnf': textBytes(m2viewText),
      'authored.dif': textBytes(
        '#position\n-741 537\n#scale\n1 1\n#attribute\n0 -741 537 7\n1 123 -45 999\n2 -1 1 3\n',
      ),
      'main.kcs': kcsProgram([[59]]),
    };
    const game = memoryGame(files),
      profile = 'witchgarden-engine-2.6.1.92',
      configuration = new NativeConfiguration({ profile });
    game.width = 1920;
    game.height = 1080;
    game.resolveCategory = (name, category) =>
      category === 'image'
        ? null
        : category === 'm2psb'
          ? `${name}.psb`
          : category === 'fes'
            ? `${name}.fes`
            : name;
    game.readCategory = (name, category) => game.read(game.resolveCategory(name, category));
    game.requireCategory = (name, category) => game.require(game.resolveCategory(name, category));
    const world = new NativeWorld({
      game,
      configuration,
      profile,
      random: new ParticleRandom(),
      images: {},
      host: {},
      motionLibrary: new MotionLibrary(game, { random: new ParticleRandom(), profile }),
      storage: {
        read: async () => null,
        write: async () => true,
        stat: async () => null,
        remove: async () => true,
      },
    });
    await world.initialize('main.kcs');
    const id = await world.objects.create({ kind: 54, parent: world.root });
    const nativeID = world.nativeTaskID(id);
    const task = world.graphics.get(id);
    const machine = world.main.machine;
    machine.writeString('aa01,1', 128);
    await world.runtime.native('main', 906, [nativeID, 128, 0], machine, world.main);
    return { world, task, nativeID, machine };
  };

  // #screenmag 1.5 (Witch's Garden HD)
  const hd = await makeWorld(
    '#wndsize\n640 640\n#fade\n1\n#screenmag\n1.5\n#chheader\naa\n#profile\naa01 authored.pfl\n',
  );
  try {
    // Direct case 529
    const packet = new NativeSoundPacket();
    await hd.task.message([hd.world.main.id, 529, 0, 4], { payload: packet });
    assert.deepEqual(
      [packet.load(4) | 0, packet.load(8) | 0, packet.load(12) | 0],
      [-1111, 805, 7],
    );

    // Script native 910 (attr 0, attr 1, missing attr 99)
    await hd.world.runtime.native(
      'main',
      910,
      [hd.nativeID, 0, 700, 704, 708],
      hd.machine,
      hd.world.main,
    );
    assert.deepEqual(
      [700, 704, 708].map((at) => hd.machine.load(at) | 0),
      [-1111, 805, 7],
    );

    await hd.world.runtime.native(
      'main',
      910,
      [hd.nativeID, 1, 700, 704, 708],
      hd.machine,
      hd.world.main,
    );
    assert.deepEqual(
      [700, 704, 708].map((at) => hd.machine.load(at) | 0),
      [184, -67, 999],
    );

    await hd.world.runtime.native(
      'main',
      910,
      [hd.nativeID, 99, 700, 704, 708],
      hd.machine,
      hd.world.main,
    );
    assert.deepEqual(
      [700, 704, 708].map((at) => hd.machine.load(at) | 0),
      [0, 0, 0],
    );
  } finally {
    await hd.world.close({ flushFiles: false });
  }

  // #screenmag 0.5 truncation toward zero on (-1, 1) -> (0, 0), extra stays 3
  const half = await makeWorld(
    '#wndsize\n640 640\n#fade\n1\n#screenmag\n0.5\n#chheader\naa\n#profile\naa01 authored.pfl\n',
  );
  try {
    await half.world.runtime.native(
      'main',
      910,
      [half.nativeID, 2, 700, 704, 708],
      half.machine,
      half.world.main,
    );
    assert.deepEqual(
      [700, 704, 708].map((at) => half.machine.load(at) | 0),
      [0, 0, 3],
    );
  } finally {
    await half.world.close({ flushFiles: false });
  }

  // Absent #screenmag vs explicit #screenmag 1.0 -> bit-exact identity
  const sd = await makeWorld(
    '#wndsize\n640 640\n#fade\n1\n#chheader\naa\n#profile\naa01 authored.pfl\n',
  );
  const one = await makeWorld(
    '#wndsize\n640 640\n#fade\n1\n#screenmag\n1\n#chheader\naa\n#profile\naa01 authored.pfl\n',
  );
  try {
    for (const [attrId, expected] of [
      [0, [-741, 537, 7]],
      [1, [123, -45, 999]],
    ]) {
      await sd.world.runtime.native(
        'main',
        910,
        [sd.nativeID, attrId, 700, 704, 708],
        sd.machine,
        sd.world.main,
      );
      await one.world.runtime.native(
        'main',
        910,
        [one.nativeID, attrId, 700, 704, 708],
        one.machine,
        one.world.main,
      );
      const sdWords = [700, 704, 708].map((at) => sd.machine.load(at));
      const oneWords = [700, 704, 708].map((at) => one.machine.load(at));
      assert.deepEqual(sdWords, oneWords);
      assert.deepEqual(
        sdWords.map((v) => v | 0),
        expected,
      );
    }
  } finally {
    await sd.world.close({ flushFiles: false });
    await one.world.close({ flushFiles: false });
  }
});

test('EmoteRuntime scales pose.positionX/Y and .dif attributes by screenMag consistently', async () => {
  const makeRuntime = (screenMag) => {
    const model = syntheticStageModel();
    const face = {
      blinks: [],
      lips: [],
      chains: {},
      patterns: {},
      materials: {},
      inertiaLR: [],
      inertiaUD: [],
      inertiaFromChange: [],
      attributes: {
        0: { x: -741, y: 537, extra: 7 },
      },
    };
    const pose = {
      model: 'synthetic',
      variables: {},
      codes: {},
      bodyCodes: {},
      face,
      body: face,
      scaleX: 1.25,
      scaleY: 1.25,
      positionX: -741,
      positionY: 537,
      scaleOffsetX: 40,
      scaleOffsetY: -60,
    };
    const profiles =
      screenMag === undefined ? { pose: () => pose } : { screenMag, pose: () => pose };
    const runtime = new EmoteRuntime({}, profiles, null);
    runtime.models.set('synthetic', model);
    return runtime;
  };

  const stage = new Stage(1920, 1080, Number);
  const actor = stage.actor(0);
  actor.model = 'actor';
  actor.x = 100;
  actor.y = -50;
  actor.scaleX = 50;
  actor.scaleY = 50;

  const hdRuntime = makeRuntime(f(1.5));
  await hdRuntime.prepare(stage);
  const hdDrawing = hdRuntime.drawing(stage, 0);
  const hdTransform = hdDrawing.list.nodes[0].transform;
  // sx = 1.25 * 50 / 100 = 0.625 (unscaled by screenMag)
  // tx = 100 + (-1111) + 960 + 40 * 0.5 = -31
  // ty = -50 + 805 + 540 + (-60) * 0.5 = 1265
  assert.equal(hdTransform[0], 0.625);
  assert.equal(hdTransform[3], 0.625);
  assert.equal(hdTransform[4], -31);
  assert.equal(hdTransform[5], 1265);

  // Attribute 0 uses scaled (-1111, 805) and preserves extra = 7
  const hdAttr = await hdRuntime.attribute(stage, 0, 0);
  assert.equal(hdAttr.extra, 7);
  assert.equal(hdAttr.x, -31 + 0.625 * -1111);
  assert.equal(hdAttr.y, 1265 + 0.625 * (-445 + 805));

  // Default (screenMag undefined -> 1)
  const sdRuntime = makeRuntime(undefined);
  await sdRuntime.prepare(stage);
  const sdDrawing = sdRuntime.drawing(stage, 0);
  assert.equal(sdDrawing.list.nodes[0].transform[4], 100 + -741 + 960 + 40 * 0.5);
  assert.equal(sdDrawing.list.nodes[0].transform[5], -50 + 537 + 540 + -60 * 0.5);
  const sdAttr = await sdRuntime.attribute(stage, 0, 0);
  assert.equal(sdAttr.extra, 7);
  assert.equal(sdAttr.x, 339 + 0.625 * -741);
  assert.equal(sdAttr.y, 997 + 0.625 * (-445 + 537));
});
