// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { imageCompositeFixture, imageCompositeFiles } from './fixtures/image-composite-fixture.mjs';
import { NativeWorld } from '../web/transitional-entry.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { memoryGame, kcsProgram } from './helpers.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import { authoredHG3 } from './fixtures/hg3.mjs';
import {
  nativeABI,
  deriveRuntimeNativeABI,
  refineVerifiedNativeABI,
  clearDynamicABIs,
} from '../src/native/abi/index.mjs';
import { nativeCompositeWideBase } from '../src/native/abi/wrapper-evidence.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { parseNativeResourceSelection } from '../src/native/resource-selection.mjs';

for (const [profile, variable] of [
  ['nekopara-vol3-engine-2.6.1.76', 'CATSYSTEM2_ENGINE_EXE'],
  ['sdk-4.01-engine-2.6.1.74', 'CATSYSTEM2_SDK_EXE'],
])
  test(
    `${profile} selector image factory preserves original pixels, metadata and explicit wrapper references`,
    { skip: !process.env[variable] },
    async () => {
      const f = await imageCompositeFixture(
          new Uint8Array(await readFile(process.env[variable])),
          profile,
        ),
        m = f.machine,
        p = f.process,
        query = async (source, at = 0, clearStack = true) => {
          m.writeString(source, at);
          const before = [m.memory.slice(), m.shared.slice(), ...m.blocks.map((b) => b.slice())];
          if (clearStack) p.zero(p.stackTop - 0x6000, 0x6000);
          f.requests.length = 0;
          const reply = await f.composites.apply(0x1cc, [at], m, { id: 1 });
          assert.deepEqual(
            [m.memory, m.shared, ...m.blocks],
            before,
            'factory preserves VM input bytes',
          );
          return reply;
        };
      try {
        assert.deepEqual(await query(''), { control: 1, value: 0 });
        assert.deepEqual(await query('missing.hg3'), { control: 1, value: 0 });
        assert.deepEqual(await query('broken.hg3'), { control: 1, value: 0 });
        const h = (await query('x,1.hg3')).value,
          wrapper = await f.memory.wrapper(h),
          bitmap = await f.memory.pointer(h);
        assert.ok(h);
        assert.equal(p.allocations.get(wrapper), f.layout.wrapperBytes);
        assert.equal(p.load(wrapper + f.layout.wrapperReferences), 1);
        assert.equal(f.images.get(h).owner, null);
        assert.equal(
          f.factories.refs.contexts.size,
          0,
          '1CC does not register an automatic Script list',
        );
        assert.deepEqual(await f.images.get(h).pixels(), new Uint8ClampedArray(f.frames[0].rgba));
        await f.images.releaseOwner(1);
        assert.equal(
          p.allocations.has(wrapper),
          true,
          'Script cleanup cannot release an unregistered result',
        );
        const alias = f.images.alias(h);
        assert.equal(p.load(bitmap + 80), 2);
        await f.factories.apply(0x72, [h], m, { id: 1 });
        assert.equal(
          p.allocations.has(wrapper),
          false,
          'existing main72 frees the original wrapper',
        );
        assert.equal(
          p.load(bitmap + 80),
          1,
          'an explicit bitmap alias retains its original backing',
        );
        assert.deepEqual(
          await f.images.get(alias).pixels(),
          new Uint8ClampedArray(f.frames[0].rgba),
        );
        await f.images.release(alias);
        assert.equal(p.allocations.has(bitmap), false);
        const composite = (await query('x,1,2.hg3')).value,
          image = f.images.get(composite),
          rgba = await image.pixels();
        assert.deepEqual(
          [
            image.width,
            image.height,
            image.state.offsetX,
            image.state.offsetY,
            image.state.canvasWidth,
            image.state.canvasHeight,
            image.state.baseX,
            image.state.baseY,
          ],
          [3, 4, 0, 0, 9, 8, 2, 1],
        );
        assert.deepEqual(
          [...rgba.slice(9 * 4, 12 * 4)],
          [...f.frames[0].rgba.slice(3 * 4, 6 * 4)],
          'opaque bottom row',
        );
        assert.deepEqual(
          [...rgba.slice(6 * 4, 9 * 4)],
          [19, 56, 93, 255, 152, 189, 226, 255, 44, 81, 118, 255],
          'original alpha composition',
        );
        assert.deepEqual([...rgba.slice(4, 12)], [57, 94, 131, 128, 205, 242, 23, 128]);
        await f.images.release(composite);
        const block = m.allocate(128);
        for (const at of [0, 512, 4608, 0x80000020, block + 32]) {
          const selected = (await query('x,0,2.hg3', at)).value;
          assert.deepEqual(
            await f.images.get(selected).pixels(),
            new Uint8ClampedArray(f.frames[1].rgba),
          );
          assert.deepEqual(
            f.requests,
            new Array(4).fill('x_02.hg3'),
            'selector position determines zero padding',
          );
          await f.images.release(selected);
        }
        assert.deepEqual(await query('x,0,0.hg3'), { control: 1, value: 0 });
        const rgb = (await query('rgb.hg3')).value;
        assert.equal(
          f.images.get(rgb).state.bpp,
          profile.startsWith('sdk-') ? 3 : 4,
          'the original profile decoder selects its BPP',
        );
        await f.images.release(rgb);
        const named = (await query('abc,1,2.hg3')).value;
        assert.ok(named);
        assert.equal(f.requests[0], profile.startsWith('sdk-') ? 'abc_1.hg3' : '\u6261c_1.hg3');
        await f.images.release(named);
        if (!profile.startsWith('sdk-')) {
          const primed = (await query('single.hg3')).value;
          await f.images.release(primed);
          const uninitialized = await query('x,1,2.hg3', 0, false);
          assert.equal(uninitialized.value, 0);
          assert.notEqual(
            f.requests[0],
            'x_1.hg3',
            'the original wide read preserves leftover narrow-buffer bytes',
          );
        }
      } finally {
        await f.engine.close();
      }
    },
  );

test(
  'SDK World composite factory uses its original cache, explicit lifetime and fresh independent bitmap backing',
  { skip: !process.env.CATSYSTEM2_SDK_EXE },
  async () => {
    const profile = 'sdk-4.01-engine-2.6.1.74',
      executable = new Uint8Array(await readFile(process.env.CATSYSTEM2_SDK_EXE)),
      make = () => {
        const authored = imageCompositeFiles(),
          files = Object.fromEntries([
            ...authored.files,
            ['engine.exe', executable],
            ['main.kcs', kcsProgram([[37, 1024], [43, 0x47, 4], [59]])],
          ]),
          game = memoryGame(files),
          random = new ParticleRandom(),
          requests = [],
          originalRead = game.read;
        game.nativeResources = { resolve: (name) => name };
        game.read = async (name) => {
          requests.push(name);
          return originalRead(name);
        };
        const world = new NativeWorld({
          game,
          profile,
          random,
          images: {},
          host: {},
          configuration: new NativeConfiguration({ profile }),
          motionLibrary: new MotionLibrary(game, { profile, random }),
          storage: { read: async () => null, write: async () => true },
        });
        return { world, requests, files };
      },
      original = make(),
      world = original.world,
      query = async (world) => {
        world.main.machine.writeString('x,1,2.hg3', 512);
        return world.runtime.native('main', 0x1cc, [512], world.main.machine, world.main);
      };
    let fresh;
    try {
      await world.initialize('main.kcs');

      const h = (await query(world)).value;
      const memory = await world.getNativeFeature('bitmap-memory'),
        wrapper = await memory.wrapper(h),
        p = world.nativeEngine.process,
        bitmap = await memory.pointer(h),
        expected = (await world.graphics.images.get(h).pixels()).slice();
      assert.ok(h);
      assert(original.requests.some((name) => name.endsWith('x_1.hg3')));
      original.requests.length = 0;
      const second = (await query(world)).value;
      assert.equal(
        original.requests.length,
        0,
        'the original initialized-view cache avoids all file opens',
      );
      assert.deepEqual(await world.graphics.images.get(second).pixels(), expected);
      const factories = await world.getNativeFeature('bitmap-factories');
      assert.equal(factories, world.bitmapFactories);
      const restored = make();
      fresh = restored.world;
      await fresh.restore(structuredClone(world.snapshot()));
      const restoredMemory = await fresh.getNativeFeature('bitmap-memory');
      assert.equal(await restoredMemory.wrapper(h), wrapper);
      assert.equal(await restoredMemory.pointer(h), bitmap);
      assert.deepEqual(await fresh.graphics.images.get(h).pixels(), expected);
      delete restored.files['x_1.hg3'];
      delete restored.files['x_02.hg3'];
      restored.requests.length = 0;
      const cached = (await query(fresh)).value;
      assert.ok(cached);
      assert.deepEqual(await fresh.graphics.images.get(cached).pixels(), expected);
      assert.equal(
        restored.requests.length,
        0,
        'the restored cache retains its original image references',
      );
      const fm = fresh.main.machine;
      await fresh.runtime.native('main', 0x72, [h], fm, fresh.main);
      assert.equal(fresh.nativeEngine.process.allocations.has(wrapper), false);
      assert.equal(p.allocations.has(wrapper), true, 'source process remains independent');
      await fresh.objects.objects
        .get(fresh.main.id)
        .implementation.loadScript('missing.kcs', { nativeLoad: true });
      assert.deepEqual(
        await fresh.graphics.images.get(cached).pixels(),
        expected,
        'Script reload leaves explicitly owned results alive',
      );
      await fresh.graphics.images.release(cached);
      await fresh.graphics.images.release(second);
      assert.equal(fresh.nativeEngine.process.allocations.has(await memory.wrapper(second)), false);
    } finally {
      await fresh?.close({ flushFiles: false });
      await world.close({ flushFiles: false });
    }
  },
);

function makeSyntheticCompositePE({
  withWsprintfW = true,
  withMb2WcInLoop = true,
  withEarlierMb2Wc = false,
} = {}) {
  const imageBase = 0x400000,
    size = 0x6000,
    bytes = new Uint8Array(size),
    view = new DataView(bytes.buffer),
    peOff = 0x80,
    optOff = peOff + 24,
    mainRaw = 0x4000,
    mainCount = 1070,
    codeStart = 0x1000,
    codeEnd = 0x2000,
    vaFromRaw = (raw) => (imageBase + raw) >>> 0,
    rawFromVA = (va) => {
      const off = va - imageBase;
      return off >= 0 && off < size ? off : -1;
    },
    isCodeVA = (va) => va >= vaFromRaw(codeStart) && va < vaFromRaw(codeEnd),
    isImageVA = (va) => va >= imageBase && va < imageBase + size,
    writeAscii = (raw, text) => {
      for (let i = 0; i < text.length; i++) bytes[raw + i] = text.charCodeAt(i);
      bytes[raw + text.length] = 0;
    };

  // Minimal PE32 header with import directory at 0x3000.
  view.setUint32(60, peOff, true);
  view.setUint32(optOff + 28, imageBase, true);
  view.setUint32(optOff + 104, 0x3000, true);

  const user32Name = 0x3100,
    kernel32Name = 0x3120,
    wsprintfName = 0x3140,
    mb2wcName = 0x3160,
    user32Iat = 0x3200,
    kernel32Iat = 0x3220,
    fmtRaw = 0x3300;
  writeAscii(user32Name, 'USER32.dll');
  writeAscii(kernel32Name, 'KERNEL32.dll');
  writeAscii(wsprintfName + 2, 'wsprintfW');
  writeAscii(mb2wcName + 2, 'MultiByteToWideChar');
  // UTF-16LE L"%s_\0"
  bytes.set([0x25, 0x00, 0x73, 0x00, 0x5f, 0x00, 0x00, 0x00], fmtRaw);

  let desc = 0x3000;
  if (withWsprintfW) {
    view.setUint32(desc + 12, user32Name, true);
    view.setUint32(desc + 16, user32Iat, true);
    view.setUint32(user32Iat, wsprintfName, true);
    desc += 20;
  }
  view.setUint32(desc + 12, kernel32Name, true);
  view.setUint32(desc + 16, kernel32Iat, true);
  view.setUint32(kernel32Iat, mb2wcName, true);

  // Stub all slots to a plain ret at 0x1000.
  bytes[codeStart] = 0xc3;
  for (let s = 0; s < mainCount; s++) view.setUint32(mainRaw + s * 4, vaFromRaw(codeStart), true);

  // mb2wcInner at 0x1100: call [MultiByteToWideChar]; ret
  const mb2wcInner = 0x1100;
  bytes.set([0xff, 0x15], mb2wcInner);
  view.setUint32(mb2wcInner + 2, vaFromRaw(kernel32Iat), true);
  bytes[mb2wcInner + 6] = 0xc3;

  // mb2wcOuter at 0x1120: call mb2wcInner; ret (2-hop wrapper matching CS2 2.6.1.76..92)
  const mb2wcOuter = 0x1120;
  bytes[mb2wcOuter] = 0xe8;
  view.setInt32(mb2wcOuter + 1, vaFromRaw(mb2wcInner) - vaFromRaw(mb2wcOuter + 5), true);
  bytes[mb2wcOuter + 5] = 0xc3;

  // Composite factory at 0x1200.
  const factoryRaw = 0x1200;
  let c = factoryRaw;
  if (withEarlierMb2Wc) {
    // Earlier basic block (e.g. extension conversion) followed by conditional branch.
    bytes[c++] = 0xe8;
    view.setInt32(c, vaFromRaw(mb2wcOuter) - vaFromRaw(c + 4), true);
    c += 4;
    bytes[c++] = 0x74; // je +0
    bytes[c++] = 0x00;
  }
  if (withMb2WcInLoop) {
    bytes[c++] = 0xe8;
    view.setInt32(c, vaFromRaw(mb2wcOuter) - vaFromRaw(c + 4), true);
    c += 4;
  }
  if (withWsprintfW) {
    bytes[c++] = 0x68; // push L"%s_"
    view.setUint32(c, vaFromRaw(fmtRaw), true);
    c += 4;
    bytes[c++] = 0x50; // push eax
    bytes[c++] = 0xff;
    bytes[c++] = 0x15;
    view.setUint32(c, vaFromRaw(user32Iat), true);
    c += 4;
  }
  bytes[c++] = 0xc3;

  // Slot 0x1cc handler at 0x1300: call mb2wcOuter; call factory; ret
  const handlerRaw = 0x1300;
  c = handlerRaw;
  bytes[c++] = 0xe8;
  view.setInt32(c, vaFromRaw(mb2wcOuter) - vaFromRaw(c + 4), true);
  c += 4;
  bytes[c++] = 0xe8;
  view.setInt32(c, vaFromRaw(factoryRaw) - vaFromRaw(c + 4), true);
  c += 4;
  bytes[c++] = 0xc3;
  view.setUint32(mainRaw + 0x1cc * 4, vaFromRaw(handlerRaw), true);

  return {
    bytes,
    inspection: {
      main: { va: vaFromRaw(mainRaw), rawOffset: mainRaw, count: mainCount },
      slotOffset: (slot) =>
        slot >= 0 && slot < mainCount ? rawFromVA(view.getUint32(mainRaw + slot * 4, true)) : -1,
      rawFromVA,
      vaFromRaw,
      isCodeVA,
      isImageVA,
    },
  };
}

test('modern 2.6.1.76+ derived profiles default compositeWideBase to false while nekopara-vol3 retains true', async (t) => {
  t.after(() => clearDynamicABIs());
  assert.equal(nativeABI('nekopara-vol3-engine-2.6.1.76').graphics.compositeWideBase, true);
  for (const profile of [
    'sdk-4.01-engine-2.6.1.74',
    'amakano-engine-2.6.1.73',
    'island-engine-2.6.1.80',
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
  ]) {
    assert.equal(
      nativeABI(profile).graphics.compositeWideBase,
      false,
      `${profile} must not inherit Nekopara Vol. 3 compositeWideBase quirk`,
    );
  }

  const modernAnchors = (mainCount, wrapperEvidence = {}) => ({
    mainCount,
    blockSizes: [5628, 72, 32, 12],
    systemVoiceRows: 48,
    systemVoiceQueryWordIndex: -7265,
    features: {
      string8: true,
      freeType: true,
      m2Plane: true,
      redirectHeads: true,
      soundConfigEx: true,
      viewport: mainCount >= 1070,
    },
    soundFirst: 182,
    drawEnable: 287,
    particleTaskMessageStart: 315,
    controlFirst: 378,
    scriptNotifications: { 570: 443, 571: 446, 572: 445 },
    textCp932First: 450,
    screenMosaicFirst: 510,
    hasUtf8FromCP932At1063: mainCount >= 1065,
    wrapperEvidence: { drawRasterGate: null, camera: null, ...wrapperEvidence },
  });

  for (const [engineVersion, mainCount, byte] of [
    ['2.6.1.76', 1063, '11'],
    ['2.6.1.80', 1065, '22'],
    ['2.6.1.90', 1070, '33'],
    ['2.6.1.92', 1087, '44'],
  ]) {
    const derived = deriveRuntimeNativeABI({
      engineVersion,
      executableSha256: byte.repeat(32),
      anchors: modernAnchors(mainCount, { compositeWideBase: false }),
    });
    assert.ok(derived, `expected derived ABI for ${engineVersion}`);
    assert.equal(derived.graphics.compositeWideBase, false, `${engineVersion} dynamic profile`);
  }

  const wideDerived = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.76',
    executableSha256: '55'.repeat(32),
    anchors: modernAnchors(1055, { compositeWideBase: true }),
  });
  assert.equal(wideDerived?.graphics.compositeWideBase, true);

  // refineVerifiedNativeABI refines engine76 when PE evidence proves narrow-to-wide conversion.
  const base76 = nativeABI('nekopara-vol3-engine-2.6.1.76'),
    refined76 = refineVerifiedNativeABI(base76, {
      executableSha256: '66'.repeat(32),
      anchors: modernAnchors(1055, { compositeWideBase: false }),
      structure: { mainCount: 1055, blockSizes: base76.configuration.blockSizes },
    });
  assert.notEqual(refined76.profile, base76.profile);
  assert.equal(refined76.graphics.compositeWideBase, false);

  // Absent compositeWideBase evidence does not alter engine76.
  const unrefined76 = refineVerifiedNativeABI(base76, {
    executableSha256: '77'.repeat(32),
    anchors: modernAnchors(1055),
    structure: { mainCount: 1055, blockSizes: base76.configuration.blockSizes },
  });
  assert.equal(unrefined76.profile, base76.profile);
  assert.equal(unrefined76.graphics.compositeWideBase, true);
});

test('nativeCompositeWideBase detects whether 0x1cc factory converts narrow basename before wsprintfW', () => {
  const converts = makeSyntheticCompositePE({ withWsprintfW: true, withMb2WcInLoop: true });
  assert.equal(nativeCompositeWideBase(converts.bytes, converts.inspection), false);

  const omits = makeSyntheticCompositePE({
    withWsprintfW: true,
    withMb2WcInLoop: false,
    withEarlierMb2Wc: true,
  });
  assert.equal(nativeCompositeWideBase(omits.bytes, omits.inspection), true);

  const narrow = makeSyntheticCompositePE({ withWsprintfW: false, withMb2WcInLoop: false });
  assert.equal(nativeCompositeWideBase(narrow.bytes, narrow.inspection), undefined);
});

test('derived modern profiles compose layered HG3 character sprites without UTF-16LE mojibake', async (t) => {
  t.after(() => clearDynamicABIs());
  const solid = (r, g, b, a = 255) =>
    authoredHG3([
      {
        width: 2,
        height: 2,
        rgba: Uint8Array.from([r, g, b, a, r, g, b, a, r, g, b, a, r, g, b, a]),
      },
    ]);
  const files = {
    'image.int/ca02_2.hg3': solid(10, 20, 30, 255),
    'image.int/ca02_01.hg3': solid(40, 50, 60, 128),
    'image.int/ca02_004.hg3': solid(70, 80, 90, 128),
    'image.int/ca02_0001.hg3': solid(100, 110, 120, 128),
    'image.int/ca02_000001.hg3': solid(130, 140, 150, 128),
    'image.int/ca02_0000000h.hg3': solid(200, 210, 220, 255),
  };

  const derived90 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.90',
    executableSha256: '88'.repeat(32),
    anchors: {
      mainCount: 1070,
      blockSizes: [5628, 72, 32, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -7267,
      features: {
        string8: true,
        freeType: true,
        m2Plane: true,
        redirectHeads: true,
        soundConfigEx: true,
        viewport: true,
      },
      soundFirst: 182,
      drawEnable: 287,
      particleTaskMessageStart: 315,
      controlFirst: 378,
      scriptNotifications: { 570: 443, 571: 446, 572: 445 },
      textCp932First: 450,
      screenMosaicFirst: 510,
      hasUtf8FromCP932At1063: true,
      wrapperEvidence: { drawRasterGate: null, camera: null, compositeWideBase: false },
    },
  });
  assert.ok(derived90);

  for (const profile of [
    'island-engine-2.6.1.80',
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
    derived90.profile,
  ]) {
    const world = await dataWorld(profile, files);
    try {
      const handle = await world.imageComposites.load('image.int/ca02,2,1,4,1,0,1,0,h.hg3');
      assert.ok(handle > 0, `${profile} must load layered HG3 sprite`);
      const pixels = await world.graphics.images.get(handle).pixels();
      assert.deepEqual([...pixels.slice(0, 4)], [200, 210, 220, 255]);
      await world.graphics.images.release(handle);
    } finally {
      await world.close();
    }
  }

  // Nekopara Vol. 3 frozen profile retains wide-base name behavior.
  const nekoparaWorld = await dataWorld('nekopara-vol3-engine-2.6.1.76', {});
  try {
    const sel = parseNativeResourceSelection(encodeCP932('abc,1,2'));
    assert.deepEqual(nekoparaWorld.imageComposites.names(sel, '.hg3'), [
      '\u6261c_1.hg3',
      '\u6261c_02.hg3',
    ]);
  } finally {
    await nekoparaWorld.close();
  }
});
