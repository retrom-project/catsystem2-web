// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATIVE_ABIS,
  clearDynamicABIs,
  deriveRuntimeNativeABI,
  nativeABI,
} from '../src/native/abi/index.mjs';
import { setFESImageFile } from '../src/native/fes-image-driver.mjs';
import { dataWorld } from './fixtures/data-world.mjs';
import {
  imageObject,
  imageWorld,
  setupImages,
  syncImages,
} from './fixtures/fes-image-driver-world.mjs';
import { hg3 } from './helpers.mjs';

const targetProfiles = [
  'rebellions-jp-engine-2.6.1.63',
  'bokutomo-engine-2.6.1.67',
  'sdk-4.01-engine-2.6.1.74',
  'nekopara-vol3-engine-2.6.1.76',
  'island-engine-2.6.1.80',
  'amakano2-engine-2.6.1.90',
  'witchgarden-engine-2.6.1.92',
];

function makeVerticalMaskHG3(width, height, opaqueLogicalRows) {
  const rgba = new Uint8Array(width * height * 4);
  for (const y of opaqueLogicalRows)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      rgba[at] = 0x80;
      rgba[at + 1] = 0x90;
      rgba[at + 2] = 0xa0;
      rgba[at + 3] = 0xff;
    }
  return hg3(width, height, rgba);
}

test('every static and derived CatSystem2 ABI enables bitmapMaskNativeRows', (t) => {
  t.after(() => clearDynamicABIs());
  for (const profile of [
    'grisaia-jp-engine-2.6.1.23',
    ...targetProfiles,
    ...Object.keys(NATIVE_ABIS),
  ]) {
    assert.equal(
      nativeABI(profile).input?.bitmapMaskNativeRows,
      true,
      `${profile} must sample native bottom-up DIB rows for alpha masks`,
    );
  }

  const dynamic74 = deriveRuntimeNativeABI({
    engineVersion: '2.6.1.74',
    executableSha256: 'a'.repeat(64),
    anchors: {
      mainCount: 1009,
      blockSizes: [5628, 60, 28, 12],
      systemVoiceRows: 48,
      systemVoiceQueryWordIndex: -3277,
      features: { string8: false, freeType: true },
      drawEnable: 281,
      soundFirst: 179,
      particleTaskMessageStart: 309,
      controlFirst: 372,
      scriptNotifications: { 570: 437, 571: 440, 572: 439 },
      textCp932First: 444,
      screenMosaicFirst: 481,
    },
  });
  assert.ok(dynamic74, 'expected dynamic 2.6.1.74 CP932 ABI');
  assert.equal(dynamic74.input?.bitmapMaskNativeRows, true);

  for (const [engineVersion, mainCount, ch] of [
    ['2.6.1.76', 1055, 'b'],
    ['2.6.1.80', 1065, 'c'],
    ['2.6.1.90', 1080, 'd'],
    ['2.6.1.92', 1087, 'e'],
  ]) {
    const derived = deriveRuntimeNativeABI({
      engineVersion,
      executableSha256: ch.repeat(64),
      anchors: {
        mainCount,
        blockSizes: [5628, 72, 32, 12],
        systemVoiceRows: 48,
        features: { string8: true, freeType: true },
        drawEnable: 286,
        soundFirst: 181,
        controlFirst: 377,
        textCp932First: 449,
      },
    });
    assert.ok(derived, `expected dynamic ${engineVersion} UTF-8 ABI`);
    assert.equal(derived.input?.bitmapMaskNativeRows, true);
  }
});

for (const profile of targetProfiles) {
  test(`${profile} TYPE 1 FES alpha-mask buttons hit-test bottom-up DIB rows without vertical flip`, async (t) => {
    // Native CImage::GetColor indexes bottom-up DIB storage without flipping Y,
    // so masks authored for top canvas rows store opaque alpha in logical bottom
    // HG3 rows and vice versa (matching scenarioselect.fes TYPE 1 buttons).
    const files = {
      'mask_top.hg3': makeVerticalMaskHG3(8, 4, [2, 3]),
      'mask_bottom.hg3': makeVerticalMaskHG3(8, 4, [0, 1]),
    };
    const world = await imageWorld(profile, files);
    t.after(() => world.close({ flushFiles: false }));

    const { api, id } = await setupImages(world),
      btnTop = imageObject(api, 6, 'btn_top', {
        renderID: 100,
        pri: 10,
        disp: true,
        x: 4,
        y: 6,
        buttonType: 1,
      }),
      btnBottom = imageObject(api, 6, 'btn_bottom', {
        renderID: 200,
        pri: 10,
        disp: true,
        x: 4,
        y: 6,
        buttonType: 1,
      });

    setFESImageFile(btnTop, 'mask_top');
    setFESImageFile(btnBottom, 'mask_bottom');
    await syncImages(api);

    const input = world.inputFor(id),
      topRegion = input.get(btnTop.nativeInputTaskID),
      bottomRegion = input.get(btnBottom.nativeInputTaskID);
    assert.deepEqual(topRegion.bounds, [4, 6, 12, 10]);
    assert.deepEqual(bottomRegion.bounds, [4, 6, 12, 10]);
    assert.deepEqual([...topRegion.alpha.bytes], [0xff, 0xff, 0x00, 0x00]);
    assert.deepEqual([...bottomRegion.alpha.bytes], [0x00, 0x00, 0xff, 0xff]);

    // Upper half (y = 6..7) hits btn_top and misses btn_bottom.
    assert.equal(input.hit(topRegion, false, [6, 6]), true);
    assert.equal(input.hit(bottomRegion, false, [6, 6]), false);
    // Lower half (y = 8..9) hits btn_bottom and misses btn_top.
    assert.equal(input.hit(topRegion, false, [6, 9]), false);
    assert.equal(input.hit(bottomRegion, false, [6, 9]), true);

    // Click upper half -> routes to btn_top.
    input.pointer(6, 6, 1);
    await world.tick();
    input.key(0, true, 2, 1);
    await world.tick();
    assert.equal(input.captures[0], btnTop.nativeInputTaskID);
    assert.ok(api.events.some(([key, ev]) => key === 'btn_top' && ev === 'PUSH_L'));
    assert.ok(!api.events.some(([key, ev]) => key === 'btn_bottom' && ev === 'PUSH_L'));
    input.key(0, false, 2, 1);
    await world.tick();

    // Click lower half -> routes to btn_bottom.
    api.events.length = 0;
    input.pointer(6, 9, 1);
    await world.tick();
    input.key(0, true, 2, 1);
    await world.tick();
    assert.equal(input.captures[0], btnBottom.nativeInputTaskID);
    assert.ok(api.events.some(([key, ev]) => key === 'btn_bottom' && ev === 'PUSH_L'));
    assert.ok(!api.events.some(([key, ev]) => key === 'btn_top' && ev === 'PUSH_L'));
    input.key(0, false, 2, 1);
    await world.tick();
  });

  test(`${profile} Input msg 146 and BasePlane msg 97 share native-row alpha mask semantics and leave input.changed false`, async (t) => {
    const world = await dataWorld(profile);
    t.after(() => world.close({ flushFiles: false }));

    const parent = world.main.id,
      planeID = await world.objects.create({ kind: 6, parent, name: 'alpha plane' }),
      msg146Owner = await world.objects.create({ kind: 6, parent, name: 'msg146 owner' }),
      input = world.inputFor(parent);

    input.register({ owner: planeID, receiver: parent, bounds: [20, 40, 30, 44], priority: 5 });
    input.register({
      owner: msg146Owner,
      receiver: parent,
      bounds: [20, 40, 30, 44],
      priority: 4,
    });
    const planeRegion = input.get(planeID),
      msg146Region = input.get(msg146Owner);

    // 3x2 bitmap inside a 10x4 canvas at offset (1, 1):
    // logical row 0: (1, 0) alpha 0x10 (bottom-up DIB row 1 -> canvas y=2, x=2 -> bit 2 = 4)
    // logical row 1: (0, 1) alpha 0x0f (low nibble only: opaque at 32bpp, transparent at 16bpp)
    //                (1, 1) alpha 0xf0 (bottom-up DIB row 0 -> canvas y=1, x=2 -> bit 2)
    //                (2, 1) alpha 0xf0 (bottom-up DIB row 0 -> canvas y=1, x=3 -> bit 3)
    const handle = world.graphics.images.create(3, 2, parent),
      bitmap = world.graphics.images.get(handle),
      rgba = await bitmap.pixels();
    Object.assign(bitmap.state, { canvasWidth: 10, canvasHeight: 4, offsetX: 1, offsetY: 1 });
    rgba[(0 * 3 + 1) * 4 + 3] = 0x10;
    rgba[(1 * 3 + 0) * 4 + 3] = 0x0f;
    rgba[(1 * 3 + 1) * 4 + 3] = 0xf0;
    rgba[(1 * 3 + 2) * 4 + 3] = 0xf0;
    await bitmap.changed();

    const expectedByBpp = {
      // bpp 4: y=1 has x=1,2,3 -> (1<<1)|(1<<2)|(1<<3)=14; y=2 has x=2 -> (1<<2)=4
      4: [0, 0, 14, 0, 4, 0, 0, 0],
      // bpp 2: 0x0f masked out by 0xf0 -> y=1 has x=2,3 -> (1<<2)|(1<<3)=12; y=2 has x=2 -> 4
      2: [0, 0, 12, 0, 4, 0, 0, 0],
      // bpp 3: 24-bit RGB has no alpha -> all zeros
      3: [0, 0, 0, 0, 0, 0, 0, 0],
    };

    for (const bpp of [4, 2, 3]) {
      bitmap.state.bpp = bpp;
      input.changed = false;
      await world.graphics.send(planeID, parent, 97, 0, handle);
      assert.equal(input.changed, false, `${profile} msg 97 (bpp=${bpp}) must not mark changed`);

      await input.message(146, msg146Owner, handle);
      assert.equal(input.changed, false, `${profile} msg 146 (bpp=${bpp}) must not mark changed`);

      assert.deepEqual([...planeRegion.alpha.bytes], expectedByBpp[bpp]);
      assert.deepEqual([...msg146Region.alpha.bytes], expectedByBpp[bpp]);
      assert.deepEqual([msg146Region.alpha.width, msg146Region.alpha.height], [10, 4]);

      // Verify hit points reflect bottom-up DIB sampling on both regions.
      assert.equal(input.hit(msg146Region, false, [22, 41]), bpp !== 3);
      assert.equal(input.hit(msg146Region, false, [23, 41]), bpp !== 3);
      assert.equal(input.hit(msg146Region, false, [21, 41]), bpp === 4);
      assert.equal(input.hit(msg146Region, false, [22, 42]), bpp !== 3);
      assert.equal(input.hit(msg146Region, false, [23, 42]), false);
    }

    input.changed = false;
    await world.graphics.send(planeID, parent, 97, 0, 0);
    assert.equal(planeRegion.alpha, null);
    assert.equal(input.changed, false);

    await input.message(146, msg146Owner, 0);
    assert.equal(msg146Region.alpha, null);
    assert.equal(input.changed, false);
  });
}
