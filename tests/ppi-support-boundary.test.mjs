// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { PPIRegistry } from '../src/ppi/plugin-identity.mjs';
import { PPI_IMPLEMENTATIONS } from '../src/ppi/plugins/index.mjs';
import { nativeParticleFixture } from './fixtures/ppi-native-fixture.mjs';
import { JSPluginRuntime } from '../src/ppi/js-runtime.mjs';
import { VERIFIED_PPI_VERSIONS } from '../src/ppi/verified-versions.mjs';
const legacy = {
  name: 'sample_rain',
  path: 'ptclpi/sample_rain.ppi',
  version: 0x10000,
  sha256: '90266315c608b53e081fc2fa33a799178e245f621b9d49f56ee502b5bb3bb758',
};
test('reviewed sample_rain 1.0 fails explicitly instead of aliasing the rain 2.1 algorithm', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  assert.throws(
    () => registry.select(legacy),
    (error) => {
      assert.equal(error.code, 'CATSYSTEM2_PPI_UNSUPPORTED');
      assert.match(error.message, /sample_rain\.ppi PPI=1\.0/);
      assert.ok(error.message.includes(legacy.sha256));
      return true;
    },
  );
});
test('the support boundary is implementation name, so an unverified rain version still warns and continues', async () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [];
  const result = await registry.resolve(
    nativeParticleFixture({ version: 0x10000 }),
    'rain.ppi',
    (message) => warnings.push(message),
  );
  assert.equal(result.implementation, PPI_IMPLEMENTATIONS.rain);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /PPI=1\.0.*continuing with rain-js/);
});
test('deferred names and speech-provider names have no particle implementation or silent substitute', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS });
  for (const name of ['sample', 'OpenJTalk.dll', 'tts']) {
    assert.throws(
      () => registry.select({ ...legacy, name, path: name, version: null }),
      (error) => {
        assert.equal(error.code, 'CATSYSTEM2_PPI_UNSUPPORTED');
        assert.match(error.message, /no JavaScript implementation/);
        assert.ok(error.message.includes(name));
        return true;
      },
    );
  }
});

test('happy uses its proved definition, allows exact verified hash aliases, and rejects unverified alternate names', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [],
    known = VERIFIED_PPI_VERSIONS.find((entry) => entry.name === 'happy');
  const exact = registry.select({ ...known, path: 'ptclpi/happy.ppi' }, (message) =>
    warnings.push(message),
  );
  assert.equal(exact.implementation.name, 'happy-js');
  assert.equal(warnings.length, 0);
  const aliased = registry.select(
    { ...known, name: 'renamed_happy', path: 'ptclpi/renamed_happy.ppi' },
    (message) => warnings.push(message),
  );
  assert.equal(aliased.implementation, exact.implementation);
  assert.equal(aliased.moduleKey, 'renamed_happy');
  assert.equal(warnings.length, 0);
  const unfamiliar = { ...known, path: 'happy.ppi', version: 0x20009, sha256: '01'.repeat(32) };
  for (let i = 0; i < 2; i++)
    assert.equal(
      registry.select(unfamiliar, (message) => warnings.push(message)).implementation,
      exact.implementation,
    );
  assert.equal(warnings.length, 1);
  assert.throws(
    () =>
      registry.select({
        ...known,
        name: 'renamed_happy',
        path: 'renamed_happy.ppi',
        sha256: '02'.repeat(32),
      }),
    /no JavaScript implementation/,
  );
});

test('verified hash fallback resolves byte-identical renamed PPIs and their variants without mis-aliasing different hashes', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [],
    wcMirror = VERIFIED_PPI_VERSIONS.find((entry) => entry.name === 'wc_mirror'),
    wcDark = VERIFIED_PPI_VERSIONS.find((entry) => entry.name === 'wc_dark'),
    dustWander = VERIFIED_PPI_VERSIONS.find(
      (entry) => entry.name === 'dust' && entry.variant === 'dust-wander',
    );
  assert.ok(wcMirror && wcDark && dustWander);
  const mirror = registry.select(
    { ...wcMirror, name: 'mirror', path: 'ptclpi/mirror.ppi' },
    (message) => warnings.push(message),
  );
  assert.equal(mirror.implementation, PPI_IMPLEMENTATIONS.wc_mirror);
  assert.equal(mirror.moduleKey, 'mirror');

  const wcDust = registry.select(
    { ...dustWander, name: 'wc_dust', path: 'ptclpi/wc_dust.ppi' },
    (message) => warnings.push(message),
  );
  assert.equal(wcDust.implementation, PPI_IMPLEMENTATIONS.dust.variants['dust-wander']);
  assert.equal(wcDust.moduleKey, 'wc_dust::dust-wander');

  const wizDark = registry.select({ ...wcDark, name: 'dark', path: 'ptclpi/dark.ppi' }, (message) =>
    warnings.push(message),
  );
  assert.equal(wizDark.implementation, PPI_IMPLEMENTATIONS.wc_dark);
  assert.equal(warnings.length, 0);

  // A different dark.ppi binary must NOT alias wc_dark.
  assert.throws(
    () =>
      registry.select({
        name: 'dark',
        path: 'ptclpi/dark.ppi',
        version: 0x20001,
        sha256: 'a58f167065a00000000000000000000000000000000000000000000000000000',
      }),
    (error) => error.code === 'CATSYSTEM2_PPI_UNSUPPORTED',
  );
});

test('an unstarted happy bank does not invent native private state or consume RNG', async () => {
  const runtime = new JSPluginRuntime({ warn: () => {} });
  try {
    const instance = await runtime.create(Uint8Array.of(1), {
        name: 'happy.ppi',
        count: 2,
        width: 32,
        height: 64,
        screenWidth: 1280,
        screenHeight: 720,
        autoStart: false,
      }),
      before = structuredClone(runtime.random.snapshot()),
      records = instance.records().slice();
    instance.active = true;
    instance.update(7);
    assert.deepEqual(runtime.random.snapshot(), before);
    assert.deepEqual(instance.records(), records);
    instance.start();
    assert.equal(instance.state.particles.length, 2);
    const started = instance.records().slice();
    instance.stop();
    assert.deepEqual(
      instance.records(),
      started,
      'the original Stop callback does not clear records',
    );
    instance.close();
    assert.equal(runtime.instances.size, 0);
    assert.equal(runtime.modules.size, 0);
  } finally {
    runtime.close();
  }
});

test('the reviewed wander dust identity selects its variant while unfamiliar dust bytes retain the same-name warning policy', () => {
  const registry = new PPIRegistry({ implementations: PPI_IMPLEMENTATIONS }),
    warnings = [],
    known = VERIFIED_PPI_VERSIONS.find(
      (entry) =>
        entry.name === 'dust' &&
        entry.sha256 === '8e0528946bc29332879a636eb169b07370e08e1739ba1f60bb6a3543e0e6bec9',
    ),
    wander = {
      ...known,
      path: 'ptclpi/dust.ppi',
      sha256: '431411cb40d0c49f61b900de7f9005be9e625b03b4afa22313d28f1db512bc28',
    },
    unfamiliar = {
      ...known,
      path: 'ptclpi/dust.ppi',
      sha256: '05'.repeat(32),
    };
  assert.ok(known);
  const selectedWander = registry.select(wander, (message) => warnings.push(message));
  assert.equal(selectedWander.implementation, PPI_IMPLEMENTATIONS.dust.variants['dust-wander']);
  assert.equal(selectedWander.moduleKey, 'dust::dust-wander');
  assert.equal(registry.reviewed(wander)?.variant, 'dust-wander');
  assert.equal(warnings.length, 0);
  for (let n = 0; n < 2; n++) {
    const selected = registry.select(unfamiliar, (message) => warnings.push(message));
    assert.equal(selected.implementation, PPI_IMPLEMENTATIONS.dust);
    assert.equal(selected.moduleKey, 'dust');
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Unverified PPI.*continuing with dust-js/);
  assert.equal(registry.reviewed(unfamiliar), undefined);
});
