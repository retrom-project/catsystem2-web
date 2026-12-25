// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { PPIRegistry, ppiIdentity } from '../src/ppi/plugin-identity.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';

const bytes = nativeParticleFixture({ version: 0x20001 }),
  identity = await ppiIdentity(bytes, 'authored.ppi'),
  options = {
    name: 'authored.ppi',
    count: 1,
    width: 16,
    height: 32,
    screenWidth: 320,
    screenHeight: 240,
  },
  variant = 'authored-loop',
  reviewed = { ...identity, variant };
function definition(name, apiVersion) {
  return {
    name,
    apiVersion,
    construct(i) {
      i.module.shared.constructs = (i.module.shared.constructs ?? 0) + 1;
    },
    init(i) {
      i.state.inits = (i.state.inits ?? 0) + 1;
    },
    exec(i) {
      i.module.shared.execs = (i.module.shared.execs ?? 0) + 1;
      i.particle(0).pos.x = i.module.shared.execs;
    },
  };
}
const alternate = definition('authored-loop-js', 0x20001),
  base = { ...definition('authored-js', 0x20002), variants: { [variant]: alternate } },
  registry = (verified = [reviewed]) =>
    new PPIRegistry({ implementations: { authored: base }, verified });

test('only the reviewed origin/scale rain selects its full-cell variant', async () => {
  const reviewed = VERIFIED_PPI_VERSIONS.find((entry) => entry.variant === 'rain-origin-scale'),
    registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    expected = PPI_IMPLEMENTATIONS.rain.variants['rain-origin-scale'],
    selected = registry.select({ ...reviewed, path: 'ptclpi/rain.ppi' }),
    warnings = [];
  assert.equal(selected.implementation, expected);
  assert.equal(selected.moduleKey, 'rain::rain-origin-scale');
  for (const identity of [
    { ...reviewed, sha256: '03'.repeat(32) },
    { ...reviewed, version: 0x20002 },
  ])
    assert.equal(
      registry.select(identity, (message) => warnings.push(message)).implementation,
      PPI_IMPLEMENTATIONS.rain,
    );
  assert.equal(warnings.length, 2);
  const runtime = new JSPluginRuntime({
    registry: new PPIRegistry({ implementations: { authored: expected }, verified: [] }),
    warn: () => {},
  });
  try {
    const instance = await runtime.create(bytes, { ...options, autoStart: false }),
      before = runtime.random.snapshot();
    instance.active = true;
    instance.update(0);
    assert.deepEqual(instance.state, {});
    assert.deepEqual(runtime.random.snapshot(), before);
  } finally {
    runtime.close();
  }
});

test('the reviewed em_double loop is selected centrally and both definitions keep the uninitialized guard', async () => {
  const expected = VERIFIED_PPI_VERSIONS.find((entry) => entry.variant === 'em-double-2.1'),
    r = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    selected = r.select({ ...expected, path: 'ptclpi/em_double.ppi' }),
    warnings = [];
  assert.equal(selected.implementation.apiVersion, 0x20001);
  assert.equal(selected.implementation, PPI_IMPLEMENTATIONS.em_double.variants['em-double-2.1']);
  assert.equal(
    r.select({ ...expected, path: 'em_double.ppi', sha256: '02'.repeat(32) }, (message) =>
      warnings.push(message),
    ).implementation,
    PPI_IMPLEMENTATIONS.em_double,
  );
  assert.equal(warnings.length, 1);
  for (const implementation of [selected.implementation, PPI_IMPLEMENTATIONS.em_double]) {
    const runtime = new JSPluginRuntime({
      registry: new PPIRegistry({ implementations: { authored: implementation }, verified: [] }),
      warn: () => {},
    });
    try {
      const instance = await runtime.create(bytes, { ...options, autoStart: false }),
        before = runtime.random.snapshot(),
        records = instance.records().slice();
      instance.active = true;
      instance.update(3);
      assert.deepEqual(instance.records(), records);
      assert.deepEqual(runtime.random.snapshot(), before);
      assert.deepEqual(instance.state, {});
    } finally {
      runtime.close();
    }
  }
});

test('only a complete reviewed identity selects its declared variant; unknown identities retain default warnings', () => {
  const r = registry(),
    warnings = [];
  const selected = r.select(identity);
  assert.equal(selected.implementation, alternate);
  assert.equal(r.implementation(identity), alternate);
  assert.equal(selected.moduleKey, 'authored::authored-loop');
  for (const unfamiliar of [
    { ...identity, sha256: '01'.repeat(32) },
    { ...identity, version: 0x20002 },
    { ...identity, version: null },
  ]) {
    for (let n = 0; n < 2; n++) {
      const result = r.select(unfamiliar, (message) => warnings.push(message));
      assert.equal(result.implementation, base);
      assert.equal(result.moduleKey, 'authored');
    }
  }
  assert.equal(warnings.length, 3);
  assert.ok(warnings.every((message) => message.endsWith('continuing with authored-js')));
  assert.throws(
    () =>
      r.select({
        ...identity,
        name: variant,
        path: variant + '.ppi',
        sha256: '09'.repeat(32),
      }),
    /no JavaScript implementation/,
  );
  const aliasedVariant = r.select({ ...identity, name: 'alt_authored', path: 'alt_authored.ppi' });
  assert.equal(aliasedVariant.implementation, alternate);
  assert.equal(aliasedVariant.moduleKey, 'alt_authored::authored-loop');
  assert.throws(
    () => registry([{ ...reviewed, variant: 'missing' }]).select(identity),
    /reviewed variant missing/,
  );
});

test('same-name variants own separate module statics and resume without construction or Init', async () => {
  const runtime = new JSPluginRuntime({ registry: registry(), warn: () => {} });
  let restored;
  try {
    const a = await runtime.create(bytes, options),
      b = await runtime.create(bytes, options),
      defaultBytes = nativeParticleFixture({ version: 0x20002 }),
      c = await runtime.create(defaultBytes, options);
    assert.equal(a.module, b.module);
    assert.notEqual(a.module, c.module);
    assert.equal(a.host.version, 0x20001);
    assert.equal(c.host.version, 0x20002);
    a.update(0);
    b.update(0);
    c.update(0);
    assert.deepEqual([a.particle(0).pos.x, b.particle(0).pos.x, c.particle(0).pos.x], [1, 2, 1]);
    assert.equal(a.module.shared.constructs, 2);
    assert.equal(c.module.shared.constructs, 1);
    const saved = runtime.snapshot();
    restored = await JSPluginRuntime.fromSnapshot(saved, { registry: registry(), warn: () => {} });
    assert.deepEqual(restored.snapshot(), saved);
    for (const i of runtime.instances.values()) i.update(1);
    for (const i of restored.instances.values()) i.update(1);
    assert.deepEqual(restored.snapshot(), runtime.snapshot());
    a.close();
    assert.equal(runtime.modules.size, 2);
    b.close();
    assert.equal(runtime.modules.size, 1);
    assert.equal(c.module.key, 'authored');
    c.close();
    assert.equal(runtime.modules.size, 0);
  } finally {
    restored?.close();
    runtime.close();
  }
});

test('restore selects the current proved implementation while reading the saved shared-state key', async () => {
  const runtime = new JSPluginRuntime({ registry: registry([]), warn: () => {} });
  let restored;
  try {
    const a = await runtime.create(bytes, options);
    a.update(0);
    const saved = runtime.snapshot();
    assert.equal(saved.instances[0].moduleKey, 'authored');
    restored = await JSPluginRuntime.fromSnapshot(saved, { registry: registry() });
    const b = [...restored.instances.values()][0];
    assert.equal(b.module.key, 'authored::authored-loop');
    assert.equal(b.module.implementation, alternate);
    assert.deepEqual(b.module.shared, a.module.shared);
    assert.equal(b.state.inits, 1);
    assert.deepEqual(b.records(), a.records());
    b.update(1);
    assert.equal(b.particle(0).pos.x, 2);
  } finally {
    restored?.close();
    runtime.close();
  }
});

test('only the reviewed captured concent identity selects frozen settings, while unknown bytes use live settings', () => {
  const entry = VERIFIED_PPI_VERSIONS.find((row) => row.variant === 'captured-settings'),
    registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    selected = registry.select({ ...entry, path: 'ptclpi/concent.ppi' }),
    warnings = [];
  assert.equal(selected.implementation, PPI_IMPLEMENTATIONS.concent.variants['captured-settings']);
  assert.equal(selected.moduleKey, 'concent::captured-settings');
  assert.equal(
    registry.select({ ...entry, sha256: '04'.repeat(32) }, (message) => warnings.push(message))
      .implementation,
    PPI_IMPLEMENTATIONS.concent,
  );
  assert.equal(warnings.length, 1);
  const live = VERIFIED_PPI_VERSIONS.find((row) => row.name === 'concent' && !row.variant);
  assert.equal(registry.select(live).moduleKey, 'concent');
  assert.notEqual(registry.select(live).implementation, selected.implementation);
});

test('verified active fallback variants (photon-oneshot, ice-always-additive, s-080103-inset-uv, rain-v2.0) select cleanly and exhibit exact diffs', async () => {
  const f = Math.fround;
  const reg = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  const cases = [
    [
      'a_photon',
      0x20001,
      '6178d2dc4deff9517253d4bc0fcc7eb477d6b8051e0b9bb3576dc85bd5f04cc9',
      'photon-oneshot',
    ],
    [
      'ice',
      0x20001,
      '4544d0f5ed4128712b60d3148010b6a427fbdfe25b61dc2db18c3911a69c270a',
      'ice-always-additive',
    ],
    [
      's_080103',
      0x20001,
      '7a453868fcda12e698390904746f0acf223df75eaa44ed26768970b0ed3578ff',
      's-080103-inset-uv',
    ],
    [
      'rain',
      0x20000,
      '2c85d6fcdbe2ff46b96579dd20d90b90321b51bdd2816d92e076ca6bf5772321',
      'rain-v2.0',
    ],
    [
      'rain',
      0x20000,
      '85cd9abde12a2a580051cbc2c008fb62933f61e1571b1ba8a510af90017aba0f',
      'rain-v2.0',
    ],
  ];
  for (let idx = 0; idx < cases.length; idx++) {
    const [name, version, sha256, variantName] = cases[idx];
    const warnings = [];
    const selected = reg.select({ name, version, sha256, path: `ptclpi/${name}.ppi` }, (w) =>
      warnings.push(w),
    );
    assert.equal(warnings.length, 0);
    assert.equal(selected.moduleKey, `${name}::${variantName}`);
    assert.equal(selected.implementation, PPI_IMPLEMENTATIONS[name].variants[variantName]);
    // Mismatched hash warns and falls back to base implementation.
    const fallback = reg.select(
      {
        name,
        version,
        sha256: (0xf0 + idx).toString(16).repeat(32),
        path: `ptclpi/${name}.ppi`,
      },
      (w) => warnings.push(w),
    );
    assert.equal(fallback.implementation, PPI_IMPLEMENTATIONS[name]);
    assert.equal(warnings.length, 1);

    // Uninitialized Exec guard holds for every new variant.
    const rt = new JSPluginRuntime({
      registry: new PPIRegistry({
        implementations: { authored: selected.implementation },
        verified: [],
      }),
      warn: () => {},
    });
    try {
      const inst = await rt.create(bytes, { ...options, autoStart: false });
      const before = rt.random.snapshot();
      const recs = inst.records().slice();
      inst.active = true;
      inst.update(2);
      assert.deepEqual(inst.state, {});
      assert.deepEqual(inst.records(), recs);
      assert.deepEqual(rt.random.snapshot(), before);
    } finally {
      rt.close();
    }
  }

  // 1. photon-oneshot ignores r[12]=1 loop flag and stays in phase 3.
  {
    const rt = new JSPluginRuntime({
      registry: new PPIRegistry({
        implementations: { authored: PPI_IMPLEMENTATIONS.a_photon.variants['photon-oneshot'] },
        verified: [],
      }),
      warn: () => {},
    });
    try {
      const inst = await rt.create(bytes, {
        ...options,
        count: 2,
        registers: [1, 640, 360, 200, 200, 100, 50, 2, 2, 2, 1, 2, 1],
      });
      for (let frame = 0; frame <= 15; frame++) inst.update(frame);
      assert.equal(inst.state.particles[0].phase, 3);
      assert.equal(inst.particle(0).vertices[0].color >>> 24, 0);
    } finally {
      rt.close();
    }
  }

  // 2. ice-always-additive forces blendMode=1 even when r[6] !== 0.
  {
    const rt = new JSPluginRuntime({
      registry: new PPIRegistry({
        implementations: { authored: PPI_IMPLEMENTATIONS.ice.variants['ice-always-additive'] },
        verified: [],
      }),
      warn: () => {},
    });
    try {
      const inst = await rt.create(bytes, {
        ...options,
        count: 4,
        registers: [2, 100, 50, 0, 1, 0, 1],
      });
      assert.equal(inst.blendMode, 1);
    } finally {
      rt.close();
    }
  }

  // 3. s-080103-inset-uv uses 0.46 UV span, [0, 0.01, 0.02, 0.03] zShifts even when r[8]=0, and does not clear blendMode.
  {
    const rt = new JSPluginRuntime({
      registry: new PPIRegistry({
        implementations: { authored: PPI_IMPLEMENTATIONS.s_080103.variants['s-080103-inset-uv'] },
        verified: [],
      }),
      warn: () => {},
    });
    try {
      const inst = await rt.create(bytes, {
        ...options,
        count: 4,
        registers: [640, 360, 100, 200, 10, 20, 5, 30, 0],
      });
      assert.equal(inst.blendMode, 0);
      assert.deepEqual([...inst.zShifts], [0, f(0.01), f(0.02), f(0.03)]);
      assert.equal(inst.particle(0).vertices[1].u, f(0.46));
      assert.equal(inst.particle(0).vertices[2].v, f(0.46));
      assert.equal(inst.particle(3).vertices[0].u, 0.5);
      assert.equal(inst.particle(3).vertices[3].u, f(0.5 + f(0.46)));
    } finally {
      rt.close();
    }
  }

  // 4. rain-v2.0 uses 3-param VecRotateZ velocity, float dt, and live respawn past screenHeight + 200.
  {
    const rt = new JSPluginRuntime({
      registry: new PPIRegistry({
        implementations: { authored: PPI_IMPLEMENTATIONS.rain.variants['rain-v2.0'] },
        verified: [],
      }),
      warn: () => {},
    });
    try {
      const inst = await rt.create(bytes, {
        ...options,
        count: 3,
        screenWidth: 1280,
        screenHeight: 720,
        registers: [50, -10, 10],
      });
      assert.equal(inst.blendMode, 0);
      const y0 = inst.particle(0).pos.y;
      inst.update(0); // dt = 1
      assert.ok(inst.particle(0).pos.y > y0);
      inst.setRegisters([2000, 0, 0]);
      inst.update(100); // dt = 100 -> crosses 920 and respawns with y <= 0 and rot.z = -0
      assert.ok(inst.particle(0).pos.y <= 0);
      assert.equal(inst.state.particles[0][1], 2000);
    } finally {
      rt.close();
    }
  }
});

test('all 20 new wc_* / bare verified identities and both verified steam v2.1 builds select with zero warnings', () => {
  const reg = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  const expectedNames = [
    'rotbg',
    'fall',
    'invisi',
    'bubble',
    'heart',
    'firebase3',
    'firebase4',
    'message',
    'arrow',
    'text01',
    'wc_rotbg',
    'wc_fall',
    'wc_invisi',
    'wc_bubble',
    'wc_heart',
    'wc_firebase3',
    'wc_firebase4',
    'wc_message',
    'wc_arrow',
    'wc_text01',
  ];
  for (const name of expectedNames) {
    const entry = VERIFIED_PPI_VERSIONS.find((row) => row.name === name);
    assert.ok(entry, `missing VERIFIED_PPI_VERSIONS entry for ${name}`);
    const warnings = [];
    const selected = reg.select({ ...entry, path: `ptclpi/${name}.ppi` }, (w) => warnings.push(w));
    assert.equal(warnings.length, 0);
    assert.equal(selected.implementation, PPI_IMPLEMENTATIONS[name]);
  }
  for (const sha256 of [
    'dea3f0313a42e371485676033102aa37c3caeae97bd3300c62bee151ec49064a',
    'ad564d7eb6ed6ac271dd5f8dfd0bbf1e0ada699a87f54c671cd9194fde6faedc',
  ]) {
    const warnings = [];
    const selected = reg.select(
      { name: 'steam', version: 0x20001, sha256, path: 'ptclpi/steam.ppi' },
      (w) => warnings.push(w),
    );
    assert.equal(warnings.length, 0);
    assert.equal(selected.implementation, PPI_IMPLEMENTATIONS.steam);
  }
});
