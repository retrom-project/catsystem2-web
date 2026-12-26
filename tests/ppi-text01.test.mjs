// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';

const f = Math.fround;
const f22 = nativeParticleFixture({ version: 0x20002 });

function makeText01Plist(numword, overrides = {}) {
  const entries = [`<key>numword</key><integer>${numword}</integer>`];
  for (let w = 1; w <= 8; w++) {
    const cfg = overrides[w] ?? {};
    const fields = [
      ['startposx', cfg.startPos?.[0] ?? 100 * w],
      ['startposy', cfg.startPos?.[1] ?? 200],
      ['startposz', cfg.startPos?.[2] ?? 0],
      ['endposx', cfg.endPos?.[0] ?? 300 + 40 * w],
      ['endposy', cfg.endPos?.[1] ?? 360],
      ['endposz', cfg.endPos?.[2] ?? 0],
      ['startrotx', cfg.startRot?.[0] ?? 0],
      ['startroty', cfg.startRot?.[1] ?? 0],
      ['startrotz', cfg.startRot?.[2] ?? 0],
      ['endrotx', cfg.endRot?.[0] ?? 0],
      ['endroty', cfg.endRot?.[1] ?? 0],
      ['endrotz', cfg.endRot?.[2] ?? 0],
      ['startscalex', cfg.startScale?.[0] ?? 2],
      ['startscaley', cfg.startScale?.[1] ?? 2],
      ['startscalez', cfg.startScale?.[2] ?? 1],
      ['endscalex', cfg.endScale?.[0] ?? 1],
      ['endscaley', cfg.endScale?.[1] ?? 1],
      ['endscalez', cfg.endScale?.[2] ?? 1],
    ];
    for (const [name, value] of fields) {
      entries.push(`<key>${name}${w}</key><real>${value}</real>`);
    }
  }
  return new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${entries.join('')}</dict></plist>`,
  );
}

test('text01 exits init cleanly when plist is missing and leaves exec as a 0-RNG no-op', async () => {
  const seen = [];
  const runtime = new JSPluginRuntime({
    warn: () => {},
    readParticleData: (name) => {
      seen.push(name);
      return null;
    },
  });
  try {
    const beforeRng = runtime.random.snapshot();
    const inst = await runtime.create(f22, {
      name: 'text01.ppi',
      count: 12,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      registers: [9, 0, 0, 20, 8, 0, 80],
    });
    assert.deepEqual(seen, ['ptcl9000.plist']);
    assert.equal(inst.state.groups, undefined);
    const records = inst.records().slice();
    inst.update(0);
    inst.update(1);
    assert.deepEqual(inst.records(), records);
    assert.deepEqual(runtime.random.snapshot(), beforeRng);
  } finally {
    runtime.close();
  }
});

test('text01 parses 145-key plist with startroty int truncation, runs 6-phase glow/UV shift, and round-trips checkpoints', async () => {
  const plist = makeText01Plist(2, {
    1: { startRot: [0.5, 2.9, 0.25], startPos: [100, 100, 0], endPos: [400, 300, 0] },
    2: { startRot: [0, -3.7, 0], startPos: [200, 100, 0], endPos: [500, 300, 0] },
  });
  const requested = [];
  const makeRuntime = () =>
    new JSPluginRuntime({
      warn: () => {},
      readParticleData: (name) => {
        requested.push(name);
        return name === 'ptcl9005.plist' ? plist : null;
      },
    });
  const runtime = makeRuntime();
  let restored;
  try {
    const inst = await runtime.create(f22, {
      name: 'wc_text01.ppi',
      count: 12,
      width: 64,
      height: 64,
      screenWidth: 1280,
      screenHeight: 720,
      attachPlane: 18,
      attachment: () => ({ base: [0, 0, 0], pos: [640, 360, 0], disp: 1 }),
      // r[0..6]: ptcl9005.plist, blendMode=0 initially, flyDur=3, spawnInterval=1, delay=2, holdBase=4
      registers: [9, 5, 0, 3, 1, 2, 4],
    });
    assert.deepEqual(requested, ['ptcl9005.plist', 'ptcl9005.plist']);
    assert.equal(inst.blendMode, 0);
    assert.equal(inst.state.groups.length, 2);
    assert.equal(inst.state.groups[0].tails.length, 5);
    // Verify startroty int truncation quirk (2.9 -> 2, -3.7 -> -3) while startrotx stays float (0.5).
    assert.equal(inst.state.wordSlots[0].startRot[0], f(0.5));
    assert.equal(inst.state.wordSlots[0].startRot[1], f(2));
    assert.equal(inst.state.wordSlots[1].startRot[1], f(-3));
    // Staggered hold durations: d2(g=0)=4, d2(g=1)=4 - (1+1)*1 = 2.
    assert.equal(inst.state.particles[0].d2, 4);
    assert.equal(inst.state.particles[1].d2, 2);

    // Frames 0 & 1 consume delay=2 without starting group 0.
    inst.update(0);
    inst.update(1);
    assert.equal(inst.state.delay, 0);
    assert.equal(inst.state.particles[0].mode, 0);

    // Frame 2: mode 0 falls through directly into mode 1; tail spawns and early-kill quirk fires (life=5 > tick=1).
    inst.update(2);
    assert.equal(inst.state.particles[0].mode, 1);
    assert.equal(inst.state.particles[inst.state.groups[0].tails[0]].mode, 0);

    // Advance until mode 2 -> 3 transition triggers unconditional blendMode=1 and +0.5 UV shift.
    for (let frame = 3; frame <= 12; frame++) inst.update(frame);
    assert.equal(inst.state.active, 2);
    assert.equal(inst.state.particles[0].mode, 3);
    assert.equal(inst.blendMode, 1);
    assert.equal(inst.particle(0).vertices[0].v, f(0.5));
    assert.equal(inst.particle(inst.state.groups[0].tails[0]).vertices[0].v, f(0.5));

    // In mode 3, tails stay alive (tick <= 30) and grow by 1.006 per frame.
    const firstTail = inst.state.groups[0].tails[0];
    assert.equal(inst.state.particles[firstTail].mode, 1);
    const tailScaleBefore = inst.particle(firstTail).scale.x;
    inst.update(13);
    assert.equal(inst.particle(firstTail).scale.x, f(tailScaleBefore * f(1.006)));

    // Checkpoint round-trip through modes 3 -> 4 -> 5 (terminal flash stretch).
    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, {
      warn: () => {},
      instanceOptions: () => ({
        attachment: () => ({ base: [0, 0, 0], pos: [640, 360, 0], disp: 1 }),
      }),
    });
    const twin = restored.instances.get(inst.id);
    for (let frame = 14; frame <= 55; frame++) {
      inst.update(frame);
      twin.update(frame);
    }
    assert.equal(inst.state.particles[0].mode, 5);
    assert.equal(inst.particle(0).vertices[0].color >>> 24, 0);
    assert.deepEqual(twin.records(), inst.records());
    assert.deepEqual(restored.random.snapshot(), runtime.random.snapshot());
  } finally {
    restored?.close();
    runtime.close();
  }
});
