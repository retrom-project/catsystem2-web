// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import { NativeGraphicsPacket } from '../src/native/graphics-task.mjs';
import { floatBits } from '../src/kcs.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { kcsProgram } from './helpers.mjs';

class RecordingGPU {
  constructor(width = 8, height = 6) {
    this.gl = { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 };
    this.primaryTarget = this.createRenderTarget(width, height);
    this.primaryDepthStencil = this.createDepthStencil(width, height);
    this.draws = [];
    this.activeTarget = null;
  }
  get target() {
    return this.activeTarget ?? this.primaryTarget;
  }
  beginNativeBatch() {
    return () => {};
  }
  close() {}
  createRenderTarget(width, height, rgba) {
    return {
      owner: this,
      width,
      height,
      contentValid: rgba !== undefined,
      bytes: rgba?.slice() ?? new Uint8Array(width * height * 4),
    };
  }
  createDepthStencil(width, height, format = 75) {
    return { owner: this, width, height, format, bytes: new Uint8Array(width * height * 4) };
  }
  releaseRenderTarget() {}
  releaseDepthStencil() {}
  releaseTextureFrame() {}
  updateRenderTarget(target, rgba) {
    target.bytes.set(rgba);
    target.contentValid = true;
  }
  readRenderTarget(target) {
    return target.bytes.slice();
  }
  clear(color = 0, options = {}) {
    this.clearRenderTarget(color, options);
  }
  clearRenderTarget(color = 0, { depthOnly = false } = {}) {
    if (depthOnly) return;
    const rgba = [color & 255, (color >>> 8) & 255, (color >>> 16) & 255, (color >>> 24) & 255];
    for (let i = 0; i < this.target.bytes.length; i += 4) this.target.bytes.set(rgba, i);
  }
  drawGeometry(geometry, frame, options) {
    this.draws.push({
      geometry,
      frame,
      drawType: options.state.lastDrawType,
      alphaOp: options.state.stages.get(0)?.get(4),
      target: this.target,
    });
  }
  withRenderTarget(target, fn) {
    const previous = this.activeTarget;
    this.activeTarget = target;
    try {
      return fn();
    } finally {
      this.activeTarget = previous;
    }
  }
  async withRenderTargetAsync(target, fn) {
    const previous = this.activeTarget;
    this.activeTarget = target;
    try {
      return await fn();
    } finally {
      this.activeTarget = previous;
    }
  }
}

async function setupTransitionWorld(profile) {
  const world = await dataWorld(profile, {}, { initialize: false });
  Object.assign(world.configuration.screen, {
    width: 8,
    height: 6,
    currentWidth: 8,
    currentHeight: 6,
    virtualWidth: 8,
    virtualHeight: 6,
  });
  world.graphics.view.configure({
    clientWidth: 8,
    clientHeight: 6,
    virtualWidth: 8,
    virtualHeight: 6,
    drawingRectangle: [0, 0, 8, 6],
  });
  world.stageRenderer.gpu = new RecordingGPU(8, 6);
  world.graphics.createLogicalDevice();
  await world.initialize('case.kcs');
  return world;
}

function alphaOp(draw) {
  return draw.alphaOp;
}

for (const profile of ['sdk-4.01-engine-2.6.1.74', 'nekopara-vol3-engine-2.6.1.76']) {
  test(`${profile}: non-wipe transitions composite with drawType=1 so alpha=0 captures stay opaque`, async (t) => {
    const world = await setupTransitionWorld(profile);
    t.after(() => world.close({ flushFiles: false }));
    const { screenEffects, stageRenderer: stage } = world,
      rendering = screenEffects.rendering,
      gpu = stage.gpu;
    assert.equal(rendering.prepare(2), true);
    // Simulate a captured empty black screen (Clear(0) => RGBA = 0,0,0,0).
    for (const id of rendering.captures) stage.writeSurface(id, new Uint8Array(8 * 6 * 4));

    // Kind 38 (RDraw): pre-start frame (active === 0) must still draw with SELECTARG1 (2).
    const rdrawId = await world.objects.create({ kind: 38, parent: world.main.id });
    await world.sendEngine(rdrawId, world.main.id, 384, 0, 0, {
      payload: new NativeGraphicsPacket([floatBits(0), floatBits(100000), 90]),
    });
    gpu.draws.length = 0;
    await rendering.render([], async () => {}, null);
    assert.equal(gpu.draws.length, 1);
    assert.equal(
      alphaOp(gpu.draws[0]),
      2,
      'RDraw must use drawType=1 (TSS_ALPHAOP=SELECTARG1) to ignore capture texture alpha',
    );
    await world.objects.release(rdrawId);

    // Kind 50 (RWMos) and 51 (RFMos)
    for (const [kind, initMsg, words] of [
      [50, 516, [floatBits(0), floatBits(100000), 30, 8, 1]],
      [51, 519, [floatBits(0), floatBits(100000), 30, 8, 1, 0]],
    ]) {
      assert.equal(rendering.prepare(2), true);
      const id = await world.objects.create({ kind, parent: world.main.id });
      await world.sendEngine(id, world.main.id, initMsg, 0, 0, {
        payload: new NativeGraphicsPacket(words),
      });
      gpu.draws.length = 0;
      await rendering.render([], async () => {}, null);
      assert.equal(gpu.draws.length, 1);
      assert.equal(alphaOp(gpu.draws[0]), 2, `kind ${kind} must use drawType=1`);
      await world.objects.release(id);
    }

    // Kind 57 (Page)
    assert.equal(rendering.prepare(1), true);
    const pageId = await world.objects.create({ kind: 57, parent: world.main.id });
    await world.sendEngine(pageId, world.main.id, 390, 0, 0, {
      payload: new NativeGraphicsPacket([floatBits(0), floatBits(100000), 30, 2, 2, 0, 0, 0]),
    });
    gpu.draws.length = 0;
    await rendering.render([], async () => {}, null);
    assert.equal(gpu.draws.length, 1);
    assert.equal(alphaOp(gpu.draws[0]), 2, 'Page must use drawType=1');
    await world.objects.release(pageId);

    // Kind 58 (Cube): background, old face, and next face all use drawType=1.
    assert.equal(rendering.prepare(2), true);
    const cubeId = await world.objects.create({ kind: 58, parent: world.main.id });
    await world.sendEngine(cubeId, world.main.id, 394, 0, 0, {
      payload: new NativeGraphicsPacket([
        floatBits(0),
        floatBits(100000),
        30,
        2,
        2,
        floatBits(0),
        floatBits(0),
        floatBits(0),
        0xff000000,
      ]),
    });
    gpu.draws.length = 0;
    await rendering.render([], async () => {}, null);
    assert.equal(gpu.draws.length, 3);
    for (const [index, draw] of gpu.draws.entries())
      assert.equal(alphaOp(draw), 2, `Cube draw ${index} must use drawType=1`);
    await world.objects.release(cubeId);
  });

  test(`${profile}: RWipe initializes work alpha to 255 on init before active starts`, async (t) => {
    const world = await setupTransitionWorld(profile);
    t.after(() => world.close({ flushFiles: false }));
    const { graphics, screenEffects, stageRenderer: stage } = world,
      rendering = screenEffects.rendering,
      gpu = stage.gpu;
    assert.equal(rendering.prepare(1), true);
    // Start with empty black capture (A=0) like a fade-in from black.
    stage.writeSurface(rendering.captures[0], new Uint8Array(8 * 6 * 4));
    const wipeId = await world.objects.create({ kind: 39, parent: world.main.id }),
      wipe = screenEffects.tasks.get(wipeId),
      bitmap = graphics.images.create(8, 6, world.main.id);
    await graphics.images.get(bitmap).fill(0, 0, 8, 6, 0xffffffff);
    await world.sendEngine(wipeId, world.main.id, 387, 0, 0, {
      payload: new NativeGraphicsPacket([floatBits(0), floatBits(100000), 40, bitmap, 0]),
    });
    const pixels = stage.surfacePixels(wipe.state.work[0]);
    for (let at = 3; at < pixels.length; at += 4)
      assert.equal(pixels[at], 255, 'RWipe init must write opaque work alpha at time zero');
    gpu.draws.length = 0;
    await rendering.render([], async () => {}, null);
    assert.equal(gpu.draws.length, 1);
    assert.equal(
      alphaOp(gpu.draws[0]),
      4,
      'RWipe composites work texture with MODULATE (drawType=0)',
    );
    await world.objects.release(wipeId);
  });

  test(`${profile}: FES fade+disp and disp+fade run MOT in the same frame without 1-frame pop or flash`, async (t) => {
    const shared = (offset) => [0x13, (0x80000000 + offset) >>> 0];
    // fadeOut keeps base color/display (alpha=255, disp=1); fadeIn sets color=0 (alpha=0) via reg[0]=0.
    const fadeOutMot = kcsProgram([[59]]);
    const fadeInMot = kcsProgram([[21, shared(0x70), shared(156)], [59]]);
    const fesSource = [
      '#SUBCOMMAND',
      'oneshot fadeout motFadeOut p[10] : [0]',
      'oneshot fadein motFadeIn p[0] : [0]',
      '#DEFINE',
      'CPLANE bg',
      'CPLANE info',
      '#OBJECT COLOR SIZE DISP PRI',
      'bg 0xffffffff 8,6 1 10',
      'info 0xffffffff 8,6 0 20',
      '#START',
      'bg fadeout 4',
      'bg disp 0',
      'info disp 1',
      'info fadein 0',
      'wait 10',
      'next IDLE',
      '#IDLE',
      'wait 1',
    ].join('\r\n');
    const world = await dataWorld(
      profile,
      {
        'motfadeout.kcs': fadeOutMot,
        'motfadein.kcs': fadeInMot,
        'transition.fes': encodeCP932(fesSource),
      },
      { initialize: false },
    );
    t.after(() => world.close({ flushFiles: false }));
    world.stageRenderer.gpu = new RecordingGPU(8, 6);
    world.graphics.createLogicalDevice();
    await world.initialize('case.kcs');
    const fesId = await world.objects.create({
        kind: 34,
        parent: world.main.id,
        creator: world.main.id,
      }),
      fes = world.objects.objects.get(fesId).implementation;
    await fes.load('transition', world.objects.objects.get(world.main.id));
    await fes.tick(1);
    const root = fes.player.root,
      bg = root.byKey.get('bg'),
      info = root.byKey.get('info');
    assert.equal(bg.disp, true, 'fadeout followed by disp 0 must not vanish for 1 frame');
    assert.equal(bg.alpha, 255, 'fadeout starts at full opacity on frame 0');
    assert.equal(info.disp, true, 'disp 1 followed by fadein becomes display-enabled');
    assert.equal(info.alpha, 0, 'disp 1 followed by fadein must not flash alpha=255 for 1 frame');
  });

  test(`${profile}: RWipe with missing mask degrades to crossfade with diagnostic instead of freezing`, async (t) => {
    const diagnostics = [];
    const world = await setupTransitionWorld(profile);
    t.after(() => world.close({ flushFiles: false }));
    world.host.nativeDiagnostic = (detail) => diagnostics.push(detail);
    const { screenEffects, stageRenderer: stage } = world,
      rendering = screenEffects.rendering,
      gpu = stage.gpu;
    assert.equal(rendering.prepare(1), true);
    stage.writeSurface(rendering.captures[0], new Uint8Array(8 * 6 * 4).fill(255));
    const wipeId = await world.objects.create({ kind: 39, parent: world.main.id }),
      wipe = screenEffects.tasks.get(wipeId);
    await world.sendEngine(wipeId, world.main.id, 387, 0, 0, {
      payload: new NativeGraphicsPacket([floatBits(0), floatBits(100000), 10, 0, 0]),
    });
    assert.equal(wipe.state.mask, 0);
    assert.equal(wipe.state.degradedMask, true);
    assert.equal(wipe.state.alpha, 255);
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].type, 'screen-effect-missing-mask');
    assert.equal(diagnostics[0].handle, 0);

    wipe.record.effectiveFrame = 100;
    await world.sendEngine(wipeId, world.main.id, 388, 0, 1);
    gpu.draws.length = 0;
    wipe.record.effectiveFrame = 105;
    await rendering.render([], async () => {}, null);
    assert.equal(gpu.draws.length, 1);
    assert.ok(wipe.state.alpha > 0 && wipe.state.alpha < 255, 'mid-transition fades smoothly');
    assert.equal(gpu.draws[0].geometry[0].vertices[0].color >>> 24, wipe.state.alpha);

    wipe.record.effectiveFrame = 110;
    await rendering.render([], async () => {}, null);
    assert.equal(wipe.state.alpha, 0, 'completed degraded wipe reveals new frame fully');
    assert.equal(wipe.state.active, 0);
    await world.objects.release(wipeId);

    // Area wipe (kind 26) with missing mask emits area-effect-missing-mask and degrades cleanly.
    const areaId = await world.objects.create({ kind: 26, parent: world.main.id }),
      area = world.areaEffects.tasks.get(areaId),
      src = world.graphics.images.create(4, 4, world.main.id),
      dst = world.graphics.images.create(4, 4, world.main.id);
    diagnostics.length = 0;
    await area.initialize([10, src, 0, 0, dst, 0, 0, 0, 0, 0, 4, 4, 0, 0]);
    assert.equal(area.state.initialized, false);
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].type, 'area-effect-missing-mask');
    assert.equal(diagnostics[0].kind, 26);
    await world.objects.release(areaId);
    await world.graphics.images.release(src);
    await world.graphics.images.release(dst);
  });
}
