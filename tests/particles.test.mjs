// SPDX-License-Identifier: MPL-2.0
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { authoredPPI } from './fixtures/ppi-js-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Particles } from '../src/particles.mjs';
import { initialParticle } from '../src/ppi/abi.mjs';
import { projectParticle, particleGeometry } from '../src/ppi/geometry.mjs';
import { particleRenderState } from '../src/render/particles-gl.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
function host() {
  const dll = nativeParticleFixture(),
    stage = {
      frame: 0,
      width: 1280,
      height: 720,
      emitters: {},
      evaluate: (value) => Number(value),
    };
  const game = {
    has: (name) => ['ptclpi/probe.ppi', 'image/quad.hg3'].includes(name),
    require: async (name) => {
      if (name === 'ptclpi/probe.ppi') return dll;
      throw new Error(`Missing ${name}`);
    },
  };
  const images = {
    frame: async () => ({ width: 64, height: 32, rgba: new Uint8Array(64 * 32 * 4) }),
  };
  return new Particles(stage, {
    game,
    images,
    registry: new PPIRegistry({ implementations: { probe: authoredPPI } }),
    attachment: (_id, { namespace }) => ({
      id: namespace === 'cst' ? 77 : 9,
      base: [32, 16, 0],
      pos: [640, 360, 0],
      disp: 1,
    }),
  });
}

test('particle geometry retains native projection, transform fields, alpha and asymmetric z-shift indexing', () => {
  const p = initialParticle(64, 32),
    options = { width: 1280, height: 720, priority: 10000 };
  let quad = projectParticle(p, options);
  assert.deepEqual(
    quad.map((v) => [v.x, v.y]),
    [
      [0, 0],
      [64, 0],
      [0, 32],
      [64, 32],
    ],
  );
  assert.equal(quad[0].w, Math.fround(0.001));
  p.pos[2] = 500;
  quad = projectParticle(p, { ...options, alpha: 128 });
  assert.deepEqual(
    quad.map((v) => [v.x, v.y]),
    [
      [-640, -360],
      [-512, -360],
      [-640, -296],
      [-512, -296],
    ],
  );
  assert.equal(quad[0].color, 0x7fffffff);
  const a = initialParticle(1, 1),
    b = initialParticle(1, 1);
  a.pos[2] = 50;
  b.pos[2] = -50;
  const sorted = particleGeometry([a, b], { ...options, zShifts: [0.1, 0.2] });
  assert.deepEqual(
    sorted.map((p) => p.index),
    [1, 0],
  );
  assert.equal(sorted[0].vertices[0].z, Math.fround(projectParticle(b, options)[0].z - 0.1));
});

test('PPI34 uses sampler states, with native mirror address defaults and explicit unsupported graphics states', () => {
  const { states, samplers } = particleRenderState(
    3,
    [[19, 2]],
    [
      [1, 4],
      [4, 0xff00ff00],
    ],
  );
  assert.equal(states.get(19), 2);
  assert.equal(states.get(20), 3);
  assert.equal(samplers.get(1), 4);
  assert.equal(samplers.get(2), 2);
  assert.throws(() => particleRenderState(0, [[999, 1]]), /render state/);
  assert.equal(particleRenderState(0, [], [[6, 3]]).samplers.get(6), 3);
  assert.throws(() => particleRenderState(0, [], [[6, 0]]), /filter/);
});

test('CST particle banks execute JS callbacks, share bank namespaces, retain fade endpoints and save their private state', async () => {
  const particles = host();
  let restored;
  try {
    await particles.command('particle3', ['0', 'probe', 'quad', '2', '10000', '1', '4', '5']);
    const bank = particles.get(0);
    assert.equal(bank.instance.hasFrame, false);
    assert.equal(bank.instance.attachPlane, 77);
    assert.deepEqual([...bank.instance.registers.slice(0, 3)], [4, 5, 0]);
    particles.update(100);
    assert.equal(bank.instance.frame, 0);
    particles.update(101);
    assert.equal(bank.instance.before, 0);
    assert.equal(bank.instance.frame, 1);
    await particles.command('particle2', ['0', 'set', '9']);
    assert.deepEqual([...bank.instance.registers.slice(0, 3)], [9, 0, 0]);
    await particles.command('particle', ['0', 'fade', '4', '255', '0']);
    particles.update(101);
    particles.update(103);
    assert.equal(bank.alpha, 128);
    particles.update(105);
    assert.equal(bank.alpha, 0);
    assert.equal(bank.fade, null);
    assert.equal(particles.busy(0), true);
    assert.equal(particles.drawItems().length, 0);
    await particles.command('particle3', ['0', 'alpha']);
    assert.equal(bank.alpha, 255);
    assert.equal(particles.drawItems()[0].priority, 10000);
    const state = particles.snapshot();
    assert.ok(JSON.stringify(state).length < 2 * 1024 * 1024);
    particles.update(107);
    const expected = bank.instance.records();
    restored = host();
    await restored.restore(state);
    restored.update(107);
    assert.deepEqual(restored.get(0).instance.records(), expected);
    await particles.command('particle2', ['0', 'stop']);
    assert.equal(particles.get(0), null);
    assert.equal(particles.runtime.modules.size, 0);
    await assert.rejects(() => particles.command('ptclp', ['0']), /Unknown particle scene/);
  } finally {
    restored?.close();
    particles.close();
  }
});

test('CST particle commands share eight slots while the legacy stop-all clears only the first four', async () => {
  const particles = host();
  const load = (slot) => particles.command('particle3', [slot, 'probe', 'quad', '1', '10000', '1']);
  const slots = () => [...particles.banks.keys()];
  try {
    await load('0');
    await load('3');
    await load('4');
    await load('7');
    await particles.command('particle2', ['7', 'set', '6']);
    assert.equal(particles.get(7).instance.registers[0], 6);
    await particles.command('particle', ['stop']);
    assert.deepEqual(slots(), [4, 7]);
    await particles.command('particle', ['4', 'stop']);
    assert.deepEqual(slots(), [7]);
    await particles.command('particle2', ['stop']);
    assert.deepEqual(slots(), []);
    await load('7');
    await particles.command('particle3', ['stop']);
    assert.deepEqual(slots(), []);
    assert.equal(particles.runtime.modules.size, 0);
    // Out-of-range banks (0..7) degrade non-fatally rather than throwing (#41).
    await load('2');
    for (const invalid of [
      ['8', 'probe', 'quad', '1', '10000', '1'],
      ['9', 'fade'],
      ['9', 'stop'],
      ['-1', 'fade'],
      ['4294967296', 'probe', 'quad', '1', '10000', '1'],
    ]) {
      await particles.command('particle3', invalid);
      assert.equal(particles.events.at(-1).type, 'invalid-bank');
    }
    assert.deepEqual(slots(), [2]);
    assert.ok(particles.unsupported.has('cst-bank-range:particle3:9'));
    assert.ok(particles.unsupported.has('cst-bank-range:particle3:8'));
    assert.ok(particles.unsupported.has('cst-bank-range:particle3:-1'));
    assert.ok(particles.unsupported.has('cst-bank-range:particle3:4294967296'));
  } finally {
    particles.close();
  }
});

test('particle task load/start/stop/end are separate from main VM native IDs', async () => {
  const particles = host();
  try {
    await particles.message('task:45', 0x13a, {
      family: 'plugin',
      program: 'probe',
      texture: 'quad',
      count: 1,
      priority: 5000,
    });
    assert.equal(particles.busy('task:45'), false);
    assert.equal(particles.get('task:45').instance.calls.size, 0);
    await particles.message('task:45', 0x13b);
    particles.update(0);
    assert.equal(await particles.message('task:45', 0x13e), 1);
    await particles.message('task:45', 0x13c);
    assert.equal(particles.busy('task:45'), false);
    assert.ok(particles.get('task:45').loaded);
    await particles.message('task:45', 0x13b);
    particles.update(9);
    assert.equal(particles.get('task:45').instance.frame, 0);
    await particles.message('task:45', 0x13d);
    assert.equal(particles.get('task:45'), null);
  } finally {
    particles.close();
  }
});

test('CST particle3 degrades unimplemented and missing PPI plugins to empty banks with diagnostics', async () => {
  const dll = nativeParticleFixture(),
    stage = {
      frame: 0,
      width: 1280,
      height: 720,
      emitters: {},
      evaluate: (value) => Number(value),
    },
    game = {
      has: (name) => ['ptclpi/probe.ppi', 'ptclpi/unknown_fx.ppi', 'image/quad.hg3'].includes(name),
      require: async (name) => {
        if (name === 'ptclpi/probe.ppi' || name === 'ptclpi/unknown_fx.ppi') return dll;
        throw new Error(`Missing ${name}`);
      },
    },
    particles = new Particles(stage, {
      game,
      images: { frame: async () => ({ width: 8, height: 8, rgba: new Uint8Array(256) }) },
      registry: new PPIRegistry({ implementations: { probe: authoredPPI }, verified: [] }),
    });
  try {
    await particles.command('particle3', ['0', 'unknown_fx', 'quad', '20', '10000', '-1']);
    assert.equal(particles.get(0), null);
    assert.equal(particles.banks.size, 0);
    assert.equal(particles.unsupported.size, 1);
    assert.match([...particles.unsupported][0], /^ppi:ptclpi\/unknown_fx\.ppi PPI=2\.2 sha256=/);
    assert.equal(particles.events.at(-1).type, 'unsupported-plugin');

    // Subsequent bank commands on the empty degraded bank are safe no-ops.
    await particles.command('particle3', ['0', 'set', '1', '2']);
    await particles.command('particle3', ['0', 'alpha', '128']);
    await particles.command('particle3', ['0', 'fade', '10', '255', '0']);
    await particles.command('particle3', ['0', 'stop']);

    // Missing .ppi resource also degrades without throwing fatally.
    await particles.command('particle3', ['1', 'summon', 'quad', '10', '10000', '-1']);
    assert.equal(particles.get(1), null);
    assert.ok(particles.unsupported.has('ppi-missing:summon'));
    assert.equal(particles.events.at(-1).type, 'missing-plugin');

    // Implemented control plugin still loads and runs normally.
    await particles.command('particle3', ['2', 'probe', 'quad', '2', '10000', '-1']);
    assert.ok(particles.get(2));
  } finally {
    particles.close();
  }
});

test('particle3 attach out-of-range degrades without throwing or poisoning state and missing-texture emits diagnostic', async () => {
  const dll = nativeParticleFixture(),
    diagnostics = [],
    stage = {
      frame: 0,
      width: 1280,
      height: 720,
      emitters: {},
      evaluate: (value) => Number(value),
    },
    game = {
      has: (name) => ['ptclpi/probe.ppi', 'image/quad.hg3'].includes(name),
      require: async (name) => {
        if (name === 'ptclpi/probe.ppi') return dll;
        throw new Error(`Missing ${name}`);
      },
    },
    particles = new Particles(stage, {
      game,
      images: { frame: async () => ({ width: 8, height: 8, rgba: new Uint8Array(256) }) },
      registry: new PPIRegistry({ implementations: { probe: authoredPPI } }),
      attachment: (plane, { namespace }) =>
        plane === 1
          ? { id: namespace === 'cst' ? 77 : 9, base: [0, 0, 0], pos: [0, 0, 0], disp: 1 }
          : null,
      onDiagnostic: (kind, detail) => diagnostics.push({ kind, detail }),
    });
  try {
    // Load bank 0 attached to valid plane 1 with a missing texture -> emits structured diagnostic.
    await particles.command('particle3', ['0', 'probe', 'missing_tex', '2', '10000', '1']);
    const bank = particles.get(0);
    assert.ok(bank);
    assert.equal(bank.attachPlane, 1);
    assert.equal(bank.instance.attachPlane, 77);
    assert.ok(particles.unsupported.has('particle-missing-texture:missing_tex'));
    assert.equal(diagnostics.at(-1).kind, 'particle-missing-texture');
    assert.equal(diagnostics.at(-1).detail.texture, 'missing_tex');

    // Out-of-range attach on existing bank does NOT throw and does NOT poison attachPlane.
    assert.equal(particles.attach(0, 999, 'cst'), false);
    assert.equal(bank.attachPlane, 1, 'attachPlane must remain unpoisoned');
    assert.equal(bank.instance.attachPlane, 77, 'instance attachPlane must remain unpoisoned');
    assert.equal(particles.events.at(-1).type, 'attachment-unavailable');
    assert.equal(diagnostics.at(-1).kind, 'particle-attachment-unavailable');
    assert.equal(diagnostics.at(-1).detail.plane, 999);

    // Subsequent frames update cleanly without rethrowing.
    particles.update(1);
    particles.update(2);
    assert.equal(bank.instance.frame, 1);

    // Out-of-range attach at CST load time degrades cleanly to detached (-1) with diagnostic.
    await particles.command('particle3', ['1', 'probe', 'quad', '2', '10000', '999']);
    const bank1 = particles.get(1);
    assert.ok(bank1);
    assert.equal(bank1.attachPlane, -1);
    assert.equal(bank1.instance.attachPlane, -1);
    assert.equal(diagnostics.at(-1).kind, 'particle-attachment-unavailable');
    particles.update(3);
    particles.update(4);
    assert.equal(bank1.instance.frame, 1);
  } finally {
    particles.close();
  }
});
