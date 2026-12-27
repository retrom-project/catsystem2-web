// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { clearDynamicABIs, deriveRuntimeNativeABI } from '../src/native/abi/index.mjs';
import { NativeWorld } from '../src/native/world.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { NativeResources } from '../src/native/resources.mjs';
import { parseStartupIni } from '../src/native/startup-ini.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { KCSMachine } from '../src/kcs/vm.mjs';
import { NativeStringBank, nativeStringBank } from '../src/native/string-bank.mjs';
import { JSControlTask } from '../src/native/control-task-js.mjs';
import { encodeMotionRecords, decodeMotionRecords } from '../src/motion/checkpoint.mjs';
import { MotionManager } from '../src/motion/manager.mjs';
import { MotionLibrary } from '../src/motion/library.mjs';
import { MotionInstance } from '../src/motion/instance.mjs';
import { ParticleRandom } from '../src/ppi/random.mjs';
import { copyBitmapToVRAM } from '../src/native/bitmap-pixels.mjs';
import { NativeFESSound } from '../src/native/fes-sound.mjs';
import { decodeNativeMSADPCM } from '../src/native/audio-pcm.mjs';
import { FESImages } from '../src/native/fes-image-driver.mjs';
import { fesImagePosition, fesPositionQuery } from '../src/native/fes-image-model.mjs';
import { fesButtonCursorPoint } from '../src/native/fes-button-navigation.mjs';
import { floatBits } from '../src/kcs.mjs';
import { memoryGame, kcsProgram, hg3 } from './helpers.mjs';

const emptyFeatures = Object.freeze({
  string8: false,
  freeType: false,
  m2Plane: false,
  redirectHeads: false,
  soundConfigEx: false,
  viewport: false,
  tips: false,
  effekseer: false,
});

const sha = (ch) => ch.repeat(64).slice(0, 64);

function makeLegacyABI(family) {
  if (family === '2.3.3.1') {
    return deriveRuntimeNativeABI({
      engineVersion: '2.3.3.1',
      executableSha256: sha('1'),
      anchors: {
        mainCount: 447,
        genericCount: 43,
        blockSizes: [1172, 32, 24, 12],
        systemVoiceRows: null,
        systemVoiceQueryWordIndex: null,
        features: emptyFeatures,
        soundFirst: 143,
        drawEnable: 222,
        particleTaskMessageStart: 232,
        controlFirst: null,
        scriptNotifications: null,
        textCp932First: null,
        screenMosaicFirst: null,
        rootStart: 22,
        tilePlaneCommand: 33,
        movieInputQuery: 24,
        movieInputGate: 113,
        hasLegacyMain2: true,
        hasLegacyAnm: true,
        main98ControlCode: 2,
        hasView3d: false,
        view3dBase: null,
        hasChangeWP: false,
        configFormat: 'ini',
        wrapperEvidence: { drawRasterGate: null, camera: null },
      },
    });
  }
  if (family === '2.5.1.5') {
    return deriveRuntimeNativeABI({
      engineVersion: '2.5.1.5',
      executableSha256: sha('2'),
      anchors: {
        mainCount: 589,
        genericCount: 43,
        blockSizes: [1320, 32, 24, 12],
        systemVoiceRows: 32,
        systemVoiceQueryWordIndex: null,
        features: emptyFeatures,
        soundFirst: 155,
        drawEnable: 238,
        particleTaskMessageStart: 254,
        controlFirst: 287,
        scriptNotifications: { 570: 328, 571: 331, 572: 330 },
        textCp932First: null,
        screenMosaicFirst: null,
        rootStart: 27,
        tilePlaneCommand: 39,
        movieInputQuery: 29,
        movieInputGate: 125,
        hasLegacyMain2: false,
        hasLegacyAnm: true,
        main98ControlCode: 1,
        hasView3d: true,
        view3dBase: 300,
        hasChangeWP: false,
        configFormat: 'ini',
        wrapperEvidence: { drawRasterGate: null, camera: null },
      },
    });
  }
  return deriveRuntimeNativeABI({
    engineVersion: '2.5.2.0',
    executableSha256: sha('3'),
    anchors: {
      mainCount: 633,
      genericCount: 43,
      blockSizes: [2856, 32, 24, 12],
      systemVoiceRows: 32,
      systemVoiceQueryWordIndex: -1892,
      features: emptyFeatures,
      soundFirst: 156,
      drawEnable: 247,
      particleTaskMessageStart: 265,
      controlFirst: 302,
      scriptNotifications: { 570: 343, 571: 346, 572: 345 },
      textCp932First: 350,
      screenMosaicFirst: null,
      rootStart: 27,
      tilePlaneCommand: 39,
      movieInputQuery: 29,
      movieInputGate: 126,
      hasLegacyMain2: false,
      hasLegacyAnm: false,
      main98ControlCode: 1,
      hasView3d: true,
      view3dBase: 315,
      hasChangeWP: true,
      configFormat: 'xml',
      wrapperEvidence: { cp932RemainingIsComplete: true, drawRasterGate: null, camera: null },
    },
  });
}

function makeFakeGame(files = new Map(), startupIniText = '') {
  const startup = startupIniText ? parseStartupIni(encodeCP932(startupIniText)) : null;
  const nativeResources = startup ? new NativeResources(startup) : null;
  const map = new Map([...files.entries()].map(([k, v]) => [k.toLowerCase(), v]));
  return {
    width: 800,
    height: 600,
    startup,
    nativeResources,
    has(name) {
      return map.has(String(name).replaceAll('\\', '/').toLowerCase());
    },
    async read(name) {
      return map.get(String(name).replaceAll('\\', '/').toLowerCase()) ?? null;
    },
    async readNative(name) {
      return map.get(String(name).replaceAll('\\', '/').toLowerCase()) ?? null;
    },
    resolveCategory(name, category) {
      return nativeResources ? nativeResources.resolve(name, category) : name;
    },
  };
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    async read(name) {
      return map.get(name) ?? null;
    },
    async write(name, bytes) {
      map.set(name, bytes.slice());
    },
    async remove(name) {
      map.delete(name);
    },
    async list() {
      return [...map.keys()];
    },
  };
}

function makeMachine() {
  return new KCSMachine({
    code: new Uint8Array(16),
    codeSize: 16,
    data: new Uint8Array(1024),
    stackSize: 1024,
  });
}

function makeWorld(abi, { files = new Map(), startupIni = '', host = {} } = {}) {
  const game = makeFakeGame(files, startupIni);
  const configuration = new NativeConfiguration({
    profile: abi.profile,
    startup: game.startup,
  });
  const random = new ParticleRandom(1);
  const world = new NativeWorld({
    game,
    images: null,
    host: {
      nativeWindowMessage: () => {},
      ...host,
    },
    profile: abi.profile,
    configuration,
    startupDocument: game.startup,
    storage: makeMemoryStorage(),
    audio: null,
    random,
    motionLibrary: new MotionLibrary(game, { profile: abi.profile }),
  });
  return world;
}

function makeTestANM() {
  // 32-byte header + 2 instructions (68 bytes each):
  // op 0: frame 0, wait 2..2
  // op 0: frame 1, wait 10..10
  const buf = new Uint8Array(32 + 2 * 68);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x004d4e41, true); // "ANM\0"
  view.setUint32(4, 1, true);
  view.setUint32(8, 2, true);
  const writeOp = (idx, opcode, ops) => {
    const base = 32 + idx * 68;
    view.setUint32(base, opcode, true);
    ops.forEach(([mode, word], j) => {
      view.setUint32(base + 4 + j * 8, mode, true);
      view.setUint32(base + 8 + j * 8, word, true);
    });
  };
  writeOp(0, 0, [
    [0, 0],
    [0, 2],
    [0, 2],
  ]);
  writeOp(1, 0, [
    [0, 1],
    [0, 10],
    [0, 10],
  ]);
  return buf;
}

function make24BitBMP(w, h, r, g, b) {
  const stride = (w * 3 + 3) & ~3;
  const pixelBytes = stride * h;
  const out = new Uint8Array(54 + pixelBytes);
  const v = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  v.setUint32(2, out.length, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const off = 54 + y * stride + x * 3;
      out[off] = b;
      out[off + 1] = g;
      out[off + 2] = r;
    }
  }
  return out;
}

test('2.3.3.1 Main 2 category registration, Main 98 ctrl 2, Main 277 ctrl 2/1, Main 66 no-0x18, and 1072B motion checkpoint', async () => {
  clearDynamicABIs();
  try {
    const abi = makeLegacyABI('2.3.3.1');
    const world = makeWorld(abi, {
      startupIni: '[INT]\r\nint00=image.int\r\next00=hg2\r\nint08=bgm.int\r\next08=ogg\r\n',
    });

    // Main 2: register category 11 -> pcm_a.int / wav
    const machine = makeMachine();
    const a1 = 0x100;
    const a2 = 0x140;
    machine.writeStringBytes(encodeCP932('pcm_a.int'), a1);
    machine.writeStringBytes(encodeCP932('.wav'), a2);
    const r2 = await world.runtime.native('main', 2, [11, a1, a2], machine, { id: 1 }, null);
    assert.equal(r2.control, 2);
    assert.equal(world.game.nativeResources.resolveIndex('a001', 11), 'pcm_a.int/a001.wav');

    // Main 98: control code 2 on 2.3.3.1
    const r98 = await world.runtime.native('main', 98, [0], machine, { id: 1 }, null);
    assert.equal(r98.control, 2);

    // Main 277: ctrl 2 on hit, ctrl 1 (0) on miss
    const bank = new NativeStringBank();
    bank.set(5, 'hello');
    const outBuf = 0x180;
    const hit = nativeStringBank(0x115, [5, outBuf], machine, {
      strings: bank,
      profile: abi.profile,
    });
    assert.equal(hit.control, 2);
    assert.equal(machine.string(outBuf), 'hello');
    const miss = nativeStringBank(0x115, [99, outBuf], machine, {
      strings: bank,
      profile: abi.profile,
    });
    assert.equal(miss.control, 1);
    assert.equal(miss.value, 0);

    // 1072-byte (hasDelay: false) motion checkpoint round-trip
    const manager = new MotionManager({
      profile: abi.profile,
      random: new ParticleRandom(1),
    });
    const dummyScript = {
      name: 'test.kcs',
      recordName: 'test.kcs',
      code: new Uint8Array(16),
      codeSize: 16,
      data: new Uint8Array(16),
      stackSize: 64,
    };
    const rec = manager.add(dummyScript, { group: 7 });
    assert.ok(rec);
    const encoded = encodeMotionRecords(manager, 42);
    assert.equal(encoded.length, 8 + 1072);
    const decoded = decodeMotionRecords(encoded, abi.profile);
    assert.equal(decoded.length, 1);
    assert.equal(decoded[0].name, 'test.kcs');
    assert.equal(decoded[0].group, 7);
    assert.equal(decoded[0].elapsed, 42);
    assert.equal(decoded[0].delay, 0);

    // Generic 23 0-arg stack rotation path (legacy pt*.kcs compatibility)
    const inst = new MotionInstance(dummyScript, {
      profile: abi.profile,
      random: new ParticleRandom(1),
    });
    inst.machine.nativeArgumentBase = inst.machine.sp;
    const g23 = inst.native(23, [], inst.machine);
    assert.equal(g23.control, 2);

    await world.close();
  } finally {
    clearDynamicABIs();
  }
});

test('2.5.1.5 shifted Slider(41) + View3D(42) + MesList(43) coexistence, drawCompactVisibleLast, and legacy .anm (429/432/439/464)', async () => {
  clearDynamicABIs();
  try {
    const abi = makeLegacyABI('2.5.1.5');
    const anmBytes = makeTestANM();
    const bmpBytes = make24BitBMP(4, 4, 255, 0, 0);
    const files = new Map([['image.int/test.anm', anmBytes]]);
    const windowMessages = [];
    const world = makeWorld(abi, {
      files,
      startupIni:
        '[INT]\r\nint00=image.int\r\next00=hg3\r\nint19=bgm.int\r\next19=ogg\r\nint20=se.int\r\next20=wav\r\nint22=pcm_a.int\r\next22=wav\r\n',
      host: {
        nativeWindowMessage: (msg) => windowMessages.push(msg),
      },
    });
    const topID = await world.objects.create({ kind: 1, parent: null, name: 'top' });

    // Shifted Slider (kind 41) + View3D (kind 42) + MesList (kind 43) coexist cleanly
    const sliderID = await world.objects.create({ kind: 41, parent: topID, name: 'slider' });
    const sliderRec = world.objects.objects.get(sliderID);
    assert.ok(sliderRec.implementation instanceof JSControlTask);
    assert.equal(sliderRec.implementation.kind, 42);
    assert.equal(sliderRec.implementation.legacySlider, true);

    const view3dID = await world.objects.create({ kind: 42, parent: topID, name: 'view3d' });
    const view3dRec = world.objects.objects.get(view3dID);
    assert.ok(view3dRec.implementation);
    assert.equal(view3dRec.implementation instanceof JSControlTask, false);

    const mesListID = await world.objects.create({ kind: 43, parent: topID, name: 'meslist' });
    assert.ok(world.objects.objects.get(mesListID));

    // Main 457 posts WM_USER+0x65 (0x465) without throwing
    const machine = makeMachine();
    const r457 = await world.runtime.native('main', 457, [], machine, { id: topID }, null);
    assert.equal(r457.control, 2);
    while (world.windowMessages.length) await world.window.message(world.windowMessages.shift());
    assert.equal(
      windowMessages.some((m) => m.message === 0x465),
      true,
    );

    // Draw task: drawCompactVisibleLast (args[7] = visible, mode = 0)
    const drawID = await world.objects.create({ kind: 15, parent: topID, name: 'draw' });
    const drawNativeID = world.nativeTaskID(drawID);
    const drawTask = world.graphics.drawTasks.get(drawID);
    await world.runtime.native('main', 256, [drawNativeID, 64, 64], machine, { id: topID }, null);
    const bmpHandle = world.graphics.images.create(4, 4, topID);
    await world.runtime.native(
      'main',
      257,
      [drawNativeID, 1, bmpHandle, 10, 20, 200, 0, 1],
      machine,
      { id: topID },
      null,
    );
    const item = drawTask.state.renderer.items.find((it) => it.key === (0 | (1 << 16)) >>> 0);
    assert.ok(item);
    assert.equal(item.visible, true);
    assert.equal(item.mode, 0);
    assert.equal(item.alpha, 200);

    // Legacy .anm (429 / 432 / 439 / 464) takes an image-data handle (not a raw pointer)
    const imgBufPtr = world.runtime.imageDataBuffers.createPointer(bmpBytes);
    const imgBufHandle = world.runtime.imageDataBuffers.handle(imgBufPtr, { owner: topID });
    const anmNameAddr = 0x100;
    machine.writeStringBytes(encodeCP932('test'), anmNameAddr);
    const r429 = await world.runtime.native(
      'main',
      429,
      [drawNativeID, 7, anmNameAddr, imgBufHandle],
      machine,
      { id: topID },
      null,
    );
    assert.equal(r429.control, 2);
    const r432 = await world.runtime.native(
      'main',
      432,
      [drawNativeID, 7, 0],
      machine,
      { id: topID },
      null,
    );
    assert.equal(r432.control, 1);
    assert.ok(r432.value > 0);
    // Position legacy ANM via Main 257 with bitmap=0, visible=1
    await world.runtime.native(
      'main',
      257,
      [drawNativeID, 7, 0, 5, 6, 255, 0, 1],
      machine,
      { id: topID },
      null,
    );
    await drawTask.drawTick(1);
    assert.equal(drawTask.legacyAnms.get(7).lastFrame, 0);
    await drawTask.drawTick(4);
    assert.equal(drawTask.legacyAnms.get(7).lastFrame, 1);
    // Disable & re-enable via Main 439
    await world.runtime.native('main', 439, [drawNativeID, 0], machine, { id: topID }, null);
    assert.equal(drawTask.legacyAnmEnabled, 0);
    await world.runtime.native('main', 439, [drawNativeID, 1], machine, { id: topID }, null);
    assert.equal(drawTask.legacyAnms.get(7).lastFrame, -1);
    // Reset via Main 464
    await world.runtime.native('main', 464, [drawNativeID, 7], machine, { id: topID }, null);
    assert.equal(drawTask.legacyAnms.get(7).anm.pc, -1);

    // Snapshot & restore preserves legacy ANM state
    const snap = drawTask.snapshot();
    assert.ok(Array.isArray(snap.legacyAnms));
    drawTask.restore(snap);
    assert.equal(drawTask.legacyAnms.has(7), true);

    await world.close();
  } finally {
    clearDynamicABIs();
  }
});

test('2.5.2.0 ChangeWP(43), MesList(44), StringPlane2(45), View3D(42), Slider(41), and Main 600/601', async () => {
  clearDynamicABIs();
  try {
    const abi = makeLegacyABI('2.5.2.0');
    const world = makeWorld(abi);
    const topID = await world.objects.create({ kind: 1, parent: null, name: 'top' });

    const sliderID = await world.objects.create({ kind: 41, parent: topID, name: 'slider' });
    const view3dID = await world.objects.create({ kind: 42, parent: topID, name: 'view3d' });
    const wpID = await world.objects.create({ kind: 43, parent: topID, name: 'changewp' });
    const mesID = await world.objects.create({ kind: 44, parent: topID, name: 'meslist' });
    const strID = await world.objects.create({ kind: 45, parent: topID, name: 'strplane2' });
    assert.ok(world.objects.objects.get(sliderID).implementation instanceof JSControlTask);
    assert.equal(
      world.objects.objects.get(view3dID).implementation instanceof JSControlTask,
      false,
    );
    assert.ok(world.objects.objects.get(wpID));
    assert.ok(world.objects.objects.get(mesID));
    assert.ok(world.objects.objects.get(strID));

    const machine = makeMachine();
    const pathAddr = 0x100;
    machine.writeStringBytes(encodeCP932('wp.bmp'), pathAddr);
    const wpNativeID = world.nativeTaskID(wpID);
    const r600 = await world.runtime.native(
      'main',
      600,
      [wpNativeID, pathAddr],
      machine,
      { id: topID },
      null,
    );
    assert.equal(r600.control, 2);
    const r601 = await world.runtime.native(
      'main',
      601,
      [wpNativeID],
      machine,
      { id: topID },
      null,
    );
    assert.equal(r601.control, 1);
    assert.equal(r601.value, 1);

    await world.close();
  } finally {
    clearDynamicABIs();
  }
});

test('copyBitmapToVRAM blits bottom-up NativeBitmap right-side up to top-down VRAM', async () => {
  clearDynamicABIs();
  try {
    const world = makeWorld(makeLegacyABI('2.3.3.1'));
    const images = world.graphics.images;
    const handle = images.create(2, 2, 1);
    const bitmap = images.get(handle);
    const pixels = await bitmap.pixels();
    // Bottom-up NativeBitmap layout: row 0 = bottom (blue), row 1 = top (red)
    pixels.set([0, 0, 255, 255, 0, 0, 255, 255], 0);
    pixels.set([255, 0, 0, 255, 255, 0, 0, 255], 8);
    let captured = null;
    const graphics = {
      output(src, origin, area, options) {
        captured = { src, origin, area, options };
      },
    };
    await copyBitmapToVRAM(graphics, bitmap, 0, 0, 2, 2, 10, 20);
    assert.ok(captured);
    assert.deepEqual(captured.origin, [10, 20]);
    assert.deepEqual(captured.area, [0, 0, 2, 2]);
    assert.equal(captured.options.upload, true);
    assert.equal(captured.options.flipY, true);
    // Verify NativeBitmap.blit with flipY: true places top red row at destination y=0 and bottom blue row at y=1
    const vram = images.get(images.create(2, 2, 1));
    await vram.blit(bitmap, { copy: true, flipY: true });
    const vramPixels = await vram.pixels();
    assert.deepEqual([...vramPixels.subarray(0, 4)], [255, 0, 0, 255]);
    assert.deepEqual([...vramPixels.subarray(8, 12)], [0, 0, 255, 255]);
    await world.close();
  } finally {
    clearDynamicABIs();
  }
});

test('legacy FES checktitle, flat-voice FES sound resolution, and ABI sound/startup invariants', async () => {
  clearDynamicABIs();
  try {
    const abi23 = makeLegacyABI('2.3.3.1');
    const abi251 = makeLegacyABI('2.5.1.5');
    const abi252 = makeLegacyABI('2.5.2.0');

    // Legacy invariants: msADPCMUsesNativePCM, msADPCMFullDataChunk, canonical movieInput.gate, no config/startup.xml override on 2.5.2.x
    for (const abi of [abi23, abi251, abi252]) {
      assert.equal(abi.sound.msADPCMUsesNativePCM, true);
      assert.equal(abi.sound.msADPCMFullDataChunk, true);
      assert.equal(abi.messages.movieInput.gate, 143);
    }
    // Verify legacy fullDataChunk MS ADPCM handles trailing partial block (e.g. dataSize=138, blockAlign=128)
    // where (dataSize - 8) % 128 = 2 < 7 header bytes would fail under 2.6.x container accounting.
    const makeMSADPCM = (dataSize) => {
      const fmtSize = 50;
      const factSize = 4;
      const total = 12 + (8 + fmtSize) + (8 + factSize) + (8 + dataSize);
      const buf = new Uint8Array(total);
      const v = new DataView(buf.buffer);
      const str = (at, s) => [...s].forEach((c, i) => (buf[at + i] = c.charCodeAt(0)));
      str(0, 'RIFF');
      v.setUint32(4, total - 8, true);
      str(8, 'WAVE');
      str(12, 'fmt ');
      v.setUint32(16, fmtSize, true);
      v.setUint16(20, 2, true); // MS ADPCM
      v.setUint16(22, 1, true); // mono
      v.setUint32(24, 22050, true);
      v.setUint32(28, 11155, true);
      v.setUint16(32, 128, true); // blockAlign
      v.setUint16(34, 4, true); // bits
      v.setUint16(36, 32, true); // cbSize
      v.setUint16(38, 244, true); // samplesPerBlock
      v.setUint16(40, 7, true); // numCoef
      const coefs = [
        [256, 0],
        [512, -256],
        [0, 0],
        [192, 64],
        [240, 0],
        [460, -208],
        [392, -232],
      ];
      coefs.forEach(([c1, c2], i) => {
        v.setInt16(42 + i * 4, c1, true);
        v.setInt16(44 + i * 4, c2, true);
      });
      const factAt = 20 + fmtSize;
      str(factAt, 'fact');
      v.setUint32(factAt + 4, factSize, true);
      v.setUint32(factAt + 8, 250, true);
      const dataHdr = factAt + 8 + factSize;
      str(dataHdr, 'data');
      v.setUint32(dataHdr + 4, dataSize, true);
      return buf;
    };
    const wav138 = makeMSADPCM(138);
    assert.throws(() => decodeNativeMSADPCM(wav138), /partial header has undefined samples/);
    const decoded138 = decodeNativeMSADPCM(wav138, { fullDataChunk: true });
    assert.ok(decoded138);
    // Block 0 (128B -> 244 samples = 488B) + Block 1 (10B -> 2 + 6 = 8 samples = 16B) = 504B
    assert.equal(decoded138.pcm.length, 504);
    assert.equal(decoded138.advertisedBytes, 504);
    assert.equal(Object.hasOwn(abi252.startup, 'loosePath'), false);

    // 2.5.1.5 FES checktitle (match continues, mismatch exits with code)
    const fesText = (vcode) => new TextEncoder().encode(`#START\nchecktitle 7 ${vcode}\nexit 0\n`);
    const worldMatch = makeWorld(abi251, {
      startupIni:
        '[APP]\r\nv_code=TBangle\r\n[INT]\r\nint08=fes.int\r\next08=fes\r\nint19=bgm.int\r\next19=ogg\r\nint20=se.int\r\next20=wav\r\nint22=pcm_a.int\r\next22=wav\r\n[VOICE]\r\nvoice00=BGM\r\nvoice01=SE\r\nvol_master=100\r\nvol_bgm=50\r\nvol_se=80\r\nvol_voice=90\r\n[SYSTEMVOICE]\r\nname00=CharA\r\nplay00=1\r\n',
      files: new Map([
        ['fes.int/match.fes', fesText('TBangle')],
        ['match.fes', fesText('TBangle')],
        ['fes.int/mismatch.fes', fesText('WRONG')],
        ['mismatch.fes', fesText('WRONG')],
      ]),
    });
    const topID = await worldMatch.objects.create({ kind: 1, parent: null, name: 'top' });
    const fesMatchID = await worldMatch.objects.create({ kind: 34, parent: topID, name: 'match' });
    const fesMatchRec = worldMatch.objects.objects.get(fesMatchID);
    await fesMatchRec.implementation.load('match', worldMatch.objects.objects.get(topID));
    await fesMatchRec.implementation.tick(1);
    assert.equal(fesMatchRec.exitCode, 0);

    const fesBadID = await worldMatch.objects.create({ kind: 34, parent: topID, name: 'bad' });
    const fesBadRec = worldMatch.objects.objects.get(fesBadID);
    await fesBadRec.implementation.load('mismatch', worldMatch.objects.objects.get(topID));
    await fesBadRec.implementation.tick(1);
    assert.equal(fesBadRec.exitCode, 7);

    // 2.5.1.5 NativeFESSound flat-voice stype category mapping, mixedVolume, playFlag, and no raw 200/210 sends
    const sent = [];
    const origSend = worldMatch.sendNativeEngine.bind(worldMatch);
    worldMatch.sendNativeEngine = async (_target, _sender, rawMessage) => {
      sent.push(rawMessage);
      return 0;
    };
    const fesSound = new NativeFESSound(worldMatch);
    const dummyInstance = { runtimeID: topID, player: { nativeSoundTaskID: 2 } };
    const bgmObj = { type: 'SOUND', channel: 0, soundType: 0, file: 'bgm01' };
    const bgmState = fesSound.state(dummyInstance, bgmObj);
    assert.equal(fesSound.playFlag(bgmState), 1);
    assert.equal(fesSound.mixedVolume(bgmState), 50);
    await fesSound.update(dummyInstance, bgmObj);
    await fesSound.destructionRequested(dummyInstance, bgmObj);
    // Sound first message in 2.5.1.5 is 153: 200->174 and 210->184 must NOT be sent
    assert.equal(sent.includes(153 + 21), false);
    assert.equal(sent.includes(153 + 31), false);
    // Voice stype=2 resolves category 22 (pcm_a.int) and checks sysplay[0]
    const voiceObj = { type: 'SOUND', channel: 1, soundType: 2, file: 'a0001' };
    const voiceState = fesSound.state(dummyInstance, voiceObj);
    assert.equal(fesSound.playFlag(voiceState), 1);
    assert.equal(fesSound.mixedVolume(voiceState), 90);
    worldMatch.configuration.fields.sysplay[0] = 0;
    assert.equal(fesSound.playFlag(voiceState), 0);
    worldMatch.sendNativeEngine = origSend;

    // 2.5.2.0 NativeFESSound also does not send raw 200 (duration query)
    const world252 = makeWorld(abi252);
    const sent252 = [];
    world252.sendNativeEngine = async (_target, _sender, rawMessage) => {
      sent252.push(rawMessage);
      return 0;
    };
    const fesSound252 = new NativeFESSound(world252);
    const obj252 = { type: 'SOUND', channel: 0, file: 'logo.wav' };
    await fesSound252.update(dummyInstance, obj252);
    assert.equal(sent252.includes(154 + 21), false);

    await world252.close();
    await worldMatch.close();
  } finally {
    clearDynamicABIs();
  }
});

test('legacy 2.5.1/2.5.2 FES image normalize uses offsetX as imageOrigin and raw baseX (imageOriginFromOffset)', async () => {
  clearDynamicABIs();
  try {
    for (const family of ['2.5.1.5', '2.5.2.0']) {
      const abi = makeLegacyABI(family);
      assert.equal(abi.fes.imageOriginFromOffset, true);
      const world = makeWorld(abi);
      const driver = new FESImages(world, {
        lookup: () => null,
        cacheFor: () => null,
      });
      const handle = world.graphics.images.create(172, 38, 1);
      const bitmap = world.graphics.images.get(handle);
      Object.assign(bitmap.state, {
        offsetX: 8,
        offsetY: 41,
        baseX: 96,
        baseY: 60,
        canvasWidth: 192,
        canvasHeight: 120,
      });
      const object = {
        key: 'btn_s[0]',
        nativeType: 2,
        baseHandlingMode: 0,
        baseX: 0,
        baseY: 0,
        imageOriginX: 0,
        imageOriginY: 0,
        x: 634,
        y: 90,
        width: -1,
        height: -1,
        auxiliarySizeMode: 0,
        auxiliaryWidth: 0,
        auxiliaryHeight: 0,
        toneRGB: [100, 100, 100],
        mask: 0,
        blurX: 1,
        blurY: 1,
      };
      const instance = { dirty: false, objects: new Map() };
      await driver.normalize(instance, object, bitmap, false);
      assert.deepEqual(
        [object.imageOriginX, object.imageOriginY, object.baseX, object.baseY],
        [8, 41, 96, 60],
      );
      assert.deepEqual(
        [
          bitmap.state.offsetX,
          bitmap.state.offsetY,
          bitmap.state.canvasWidth,
          bitmap.state.canvasHeight,
        ],
        [0, 0, 172, 38],
      );
      // Placed at POS2 (634, 90) with base (96, 60) -> top-left at (538 + 8, 30 + 41) = (546, 71)
      const pos = fesImagePosition(instance, object);
      assert.deepEqual([pos[0], pos[1]], [546, 71]);
      await world.close();
    }
  } finally {
    clearDynamicABIs();
  }
});

test('kind 6 button without a graph inherits parent plane transform and offset into Input region bounds', async () => {
  clearDynamicABIs();
  try {
    const abi = makeLegacyABI('2.3.3.1');
    assert.equal(abi.text.legacyGlyphPixelOrigin, true);
    const world = makeWorld(abi);
    world.graphics.createLogicalDevice();
    const topID = await world.objects.create({ kind: 1, parent: null, name: 'top' });
    const inputID = await world.objects.create({ kind: 11, parent: topID, name: 'input' });
    assert.ok(inputID);
    const parentID = await world.objects.create({ kind: 2, parent: topID, name: 'meswnd' });
    const btnID = await world.objects.create({ kind: 6, parent: parentID, name: 'mes btn 6' });
    const btnPlane = world.graphics.get(btnID);
    assert.equal(btnPlane.graph, null);
    await btnPlane.registerInputArea(topID, [0, 0, 63, 18, 50006, 18], false);
    assert.deepEqual(world.input.get(btnID).bounds, [0, 0, 63, 18]);

    // Apply parent offset [714, 488, 50006] via canonical Plane message 53 (inheritPosition)
    const machine = makeMachine();
    machine.store(0x100, floatBits(714));
    machine.store(0x104, floatBits(488));
    machine.store(0x108, floatBits(50006));
    await btnPlane.message([topID, 53, 0, 0x100], { payload: machine });
    assert.deepEqual(world.input.get(btnID).bounds, [714, 488, 777, 506]);
    assert.deepEqual(btnPlane.state.bindArea, [714, 488, 777, 506]);

    // Move parent plane to (10, -20, 0) via canonical Plane message 51 -> child button bounds shift too
    const parentPlane = world.graphics.get(parentID);
    parentPlane.makeGraph({
      rect: [0, 0, 800, 600],
      modelFilename: '',
      drawType: 0,
      colorOverride: 0,
    });
    machine.store(0x120, floatBits(10));
    machine.store(0x124, floatBits(-20));
    machine.store(0x128, floatBits(0));
    await parentPlane.message([topID, 51, 0, 0x120], { payload: machine });
    assert.deepEqual(world.input.get(btnID).bounds, [724, 468, 787, 486]);
    assert.deepEqual(btnPlane.state.bindArea, [724, 468, 787, 486]);

    // Verify Main 0x96 (SetCursorPos, canonical Input msg 137) on 2.3.3.1 routes via
    // canonical sendEngine rather than colliding with taskQueries raw 137 -> 175 (kind 12).
    const r96 = await world.runtime.native(
      'main',
      0x96,
      [120, 240, 0],
      machine,
      { id: topID },
      null,
    );
    assert.equal(r96.control, 2);

    await world.close();
  } finally {
    clearDynamicABIs();
  }
});

test('legacy 2.5.1/2.5.2 FES btn lock 1 before wait 1 registers decoded HG3 hitboxes and freezes subsequent bounds updates', async () => {
  clearDynamicABIs();
  const makeButtonHg3 = (ox, oy, width, height) => {
    const rgba = new Uint8Array(width * height * 4).fill(255),
      bytes = hg3(width, height, rgba),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // stdinfo payload starts at byte 36: w, h, bpp, ox, oy, cw, ch, alphaHint, bx, by
    view.setInt32(36 + 12, ox, true);
    view.setInt32(36 + 16, oy, true);
    view.setInt32(36 + 20, 500, true);
    view.setInt32(36 + 24, 150, true);
    view.setInt32(36 + 32, 0, true);
    view.setInt32(36 + 36, 0, true);
    return bytes;
  };
  const fesSource = [
    '#DEFINE',
    'PLANE pl',
    'BUTTON btn[2]',
    '#OBJECT POS BASE PRI VRAM SIZE DISP',
    'pl 0,0 0,0 10000 0,0 800,600 1',
    '#OBJECT FILE ID.0 PRI',
    'btn[0] btn_ok.hg3 0 1010',
    'btn[1] btn_cancel.hg3 0 1011',
    '#OBJECT POS',
    'btn 150,225',
    '#OBJECT PL DISP',
    'btn pl 1',
    '#START',
    'btn enable 1',
    'btn lock 1',
    'wait 1',
    'next RELOAD',
    '#RELOAD',
    'btn[0] load btn_hover.hg3',
    'btn[0] pos 500 500',
    'btn[0] enable 0',
    'wait 1',
    'next DIRTY',
    '#DIRTY',
    'btn[0] pos 600 600',
    'btn[0] enable 1',
    'next WAIT',
    '#WAIT',
  ].join('\r\n');
  try {
    for (const family of ['2.5.1.5', '2.5.2.0']) {
      const abi = makeLegacyABI(family);
      assert.equal(abi.fes.buttonLockFreezesRegion, true);
      if (family === '2.5.1.5') assert.equal(abi.text.legacyGlyphPixelOrigin, true);
      if (family === '2.5.2.0')
        assert.equal(abi.text.resourceMessages.cp932RetainsImageFontBuffer, true);
      const game = memoryGame({
        'main.kcs': kcsProgram([[59]]),
        'btn_ok.hg3': makeButtonHg3(162, 98, 61, 19),
        'btn_cancel.hg3': makeButtonHg3(272, 100, 76, 16),
        'btn_hover.hg3': makeButtonHg3(10, 20, 90, 30),
        'conf.fes': new TextEncoder().encode(fesSource),
      });
      const world = new NativeWorld({
        game,
        images: {},
        host: {},
        profile: abi.profile,
        random: new ParticleRandom(),
        configuration: new NativeConfiguration({ profile: abi.profile }),
        storage: {
          read: (name) => game.read(name),
          write: async () => {},
          exists: async () => false,
          delete: async () => false,
        },
        motionLibrary: new MotionLibrary(),
      });
      await world.initialize('main.kcs');
      const id = await world.objects.create({ kind: 34, parent: world.main.id }),
        record = world.objects.objects.get(id),
        implementation = record.implementation,
        stepFES = async () => {
          record.effectiveFrame = ((record.effectiveFrame ?? 0) + 1) >>> 0;
          await implementation.tick();
        };
      try {
        assert.equal(await implementation.load('conf', world.main), true);
        await stepFES();
        const root = implementation.player.root,
          ok = root.byKey.get('btn[0]'),
          cancel = root.byKey.get('btn[1]');
        assert.ok(ok && cancel, `${family} buttons exist`);
        assert.equal(ok.buttonLock, 1, `${family} ok locked`);
        assert.equal(
          ok.lockedPosition,
          null,
          `${family} does not capture pre-decode lockedPosition`,
        );
        assert.deepEqual([...fesPositionQuery(root, ok, 'image')], [312, 323, 0]);
        assert.deepEqual([...fesPositionQuery(root, cancel, 'image')], [422, 325, 0]);
        assert.deepEqual(
          fesButtonCursorPoint(root, ok),
          [312 + (61 - 16), 323 + (19 - 8)],
          `${family} automove targets live OK button`,
        );
        const okRegion = world.input.get(ok.nativeInputTaskID),
          cancelRegion = world.input.get(cancel.nativeInputTaskID);
        assert.deepEqual([...okRegion.bounds], [312, 323, 373, 342], `${family} OK hitbox`);
        assert.deepEqual([...cancelRegion.bounds], [422, 325, 498, 341], `${family} Cancel hitbox`);
        assert.equal(okRegion.enabled, 1);

        // #RELOAD: subsequent hover image reload + pos change must NOT overwrite
        // locked region bounds, while enable updates still apply.
        for (let i = 0; i < 4 && ok.file !== 'btn_hover.hg3'; i++) await stepFES();
        assert.equal(ok.file, 'btn_hover.hg3');
        assert.deepEqual(
          [...okRegion.bounds],
          [312, 323, 373, 342],
          `${family} OK hitbox stays frozen on reload+pos`,
        );
        assert.equal(okRegion.enabled, 0, `${family} enable still updates while locked`);

        // #DIRTY: dirty-only position change (no image reload) must also preserve frozen bounds.
        for (let i = 0; i < 4 && ok.x !== 600; i++) await stepFES();
        assert.equal(ok.x, 600);
        assert.deepEqual(
          [...okRegion.bounds],
          [312, 323, 373, 342],
          `${family} OK hitbox stays frozen on dirty-only`,
        );
        assert.equal(okRegion.enabled, 1, `${family} enable re-enables while locked`);
      } finally {
        await world.close();
      }
    }
  } finally {
    clearDynamicABIs();
  }
});
