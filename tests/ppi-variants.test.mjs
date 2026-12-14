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
