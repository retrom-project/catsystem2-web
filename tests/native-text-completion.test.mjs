// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import { textConfig, packTextConfiguration } from '../src/native/text-config.mjs';
import { nativeABI, clearDynamicABIs } from '../src/native/abi/index.mjs';
import { selectNativeProfile } from '../src/native/profile.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';

const profile = 'utatemeguri-engine-2.5.3.19',
  glyphs = {
    measure: () => ({
      width: 4,
      height: 6,
      ascent: 6,
      descent: 0,
      averageWidth: 4,
      maximumWidth: 4,
    }),
    glyph: () => ({
      width: 4,
      height: 6,
      originX: 0,
      originY: 6,
      advanceX: 4,
      advanceY: 0,
      alpha: new Uint8Array(24).fill(255),
    }),
  };

// The 2.5.3.19 STRING receiver (raw 395) negates its parsed pending-glyph
// count. Main616 forwards that completion boolean, unlike the later count API.
test('early STRING completion queries stay read-only across pending, draw, finish and cold restore', async (t) => {
  const world = await dataWorld(profile, {}, { glyphs });
  t.after(() => world.close({ flushFiles: false }));
  const id = await world.objects.create({ kind: 47, parent: world.main.id }),
    runtime = await world.text.runtime(),
    config = textConfig(profile, 'cp932', world.configuration),
    view = new DataView(config.buffer);
  view.setUint32(4, 64, true);
  view.setUint32(8, 24, true);
  view.setUint32(112, 10, true);
  runtime.rate = 60;
  const packet = packTextConfiguration(runtime.bindings('cp932'), config, 0, 0, 1),
    m = world.main.machine,
    call = (code, args) => world.runtime.native('main', code, args, m, world.main);
  m.bytes(128, packet.length).set(packet);
  await call(612, [id, 128]);
  const task = world.objects.objects.get(id).implementation,
    writer = await task.writer(),
    query = async (current, expected) => {
      const caller = current.main,
        actual = await current.objects.objects.get(id).implementation.writer(),
        before = structuredClone(actual.snapshot());
      assert.deepEqual(await current.runtime.native('main', 616, [id], caller.machine, caller), {
        control: 1,
        value: expected,
      });
      assert.deepEqual(actual.snapshot(), before, 'query must not parse or draw');
    };
  await query(world, 1);
  m.writeString('ABC', 512);
  await call(614, [id, 512]);
  assert(writer.parser.dirty);
  await query(world, 1);
  await task.message([world.main.id, 47, 0, 1]);
  await call(619, [id, 0]);
  assert(writer.parser.rows.some((r) => r[1] > 9 && r[15] === 0));
  await query(world, 0);
  const fresh = await dataWorld(profile, {}, { glyphs, initialize: false });
  t.after(() => fresh.close({ flushFiles: false }));
  await fresh.restore(structuredClone(world.snapshot()));
  await query(fresh, 0);
  await fresh.runtime.native('main', 617, [id], fresh.main.machine, fresh.main);
  await query(fresh, 1);
  await call(617, [id]);
  await query(world, 1);
  await call(615, [id]);
  await query(world, 1);
});

test('completion booleans require reviewed receiver evidence rather than a legacy family shape', async () => {
  assert.equal(nativeABI(profile).text.resourceMessages.cp932RemainingIsComplete, true);
  const bytes = structuredTestPE({
    version: '2.5.3.15',
    mainCount: 704,
    blockSizes: [2856, 52, 28],
    systemVoiceRows: 32,
    scriptNotify570: 383,
    slotImmediates: {
      156: 165,
      262: 257,
      272: 278,
      520: 323,
      571: 386,
      572: 385,
      611: 390,
      690: 403,
    },
  });
  try {
    const selected = await selectNativeProfile({
        names: () => ['engine.exe'],
        require: async () => bytes,
      }),
      derived = nativeABI(selected.profile);
    assert.match(selected.profile, /^dynamic-engine-2\.5\.3\.15-/);
    assert.equal(derived.text.cp932TaskKind, 47);
    assert.equal(derived.text.resourceMessages.cp932RemainingIsComplete, undefined);
    assert.doesNotMatch(derived.tables.main.entries[616].evidence, /completion boolean/);
  } finally {
    clearDynamicABIs();
  }
});

test('same-version structural admission keeps the count contract for an unreviewed executable identity', async (t) => {
  const bytes = structuredTestPE({
      version: '2.5.3.19',
      mainCount: 704,
      blockSizes: [2856, 52, 28],
      scriptNotify570: 383,
    }),
    selected = await selectNativeProfile({
      names: () => ['engine.exe'],
      require: async () => bytes,
    });
  assert.equal(selected.profile, profile);
  assert.equal(selected.executable.abiObservation.route, 'structural');
  assert.match(selected.executable.sha256, /^[0-9a-f]{64}$/);
  assert.notEqual(selected.executable.sha256, nativeABI(profile).executableSha256);
  const world = await dataWorld(
    profile,
    {},
    {
      glyphs,
      bootstrapOwner: selected,
      storage: { size: async () => null, read: async () => null, write: async () => true },
    },
  );
  t.after(() => world.close({ flushFiles: false }));
  const id = await world.objects.create({ kind: 47, parent: world.main.id }),
    runtime = await world.text.runtime(),
    config = textConfig(profile, 'cp932', world.configuration),
    packet = packTextConfiguration(runtime.bindings('cp932'), config),
    m = world.main.machine;
  m.bytes(128, packet.length).set(packet);
  await world.runtime.native('main', 612, [id, 128], m, world.main);
  assert.deepEqual(await world.runtime.native('main', 616, [id], m, world.main), {
    control: 1,
    value: 0,
  });
  m.writeString('ABC', 512);
  await world.runtime.native('main', 614, [id, 512], m, world.main);
  assert.deepEqual(await world.runtime.native('main', 616, [id], m, world.main), {
    control: 1,
    value: 0xffffffff,
  });
});
