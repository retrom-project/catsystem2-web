// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { clearDynamicABIs, deriveRuntimeNativeABI, nativeABI } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { applyNativePreferences, serializeNativePreferences } from '../src/native/preferences.mjs';
import { parseStartupIni } from '../src/native/startup-ini.mjs';
import { parseNativeXML } from '../src/native/xml.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';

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

function sha(tag) {
  return tag.repeat(64).slice(0, 64);
}

function readWord(config, block, wordIndex) {
  const bytes = config.blocks[block];
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    wordIndex * 4,
    true,
  );
}

function writeWord(config, block, wordIndex, value) {
  const bytes = config.blocks[block];
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(
    wordIndex * 4,
    value >>> 0,
    true,
  );
}

test('Family 6 (2.5.2.x) derives compact 2856/32/24/12 ABI with 3DView, ChangeWP, StringPlane2(45), and Slider(41)', () => {
  clearDynamicABIs();
  try {
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.5.2.0',
      executableSha256: sha('a'),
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
    assert.ok(abi);
    assert.equal(nativeABI(abi.profile), abi);
    assert.equal(abi.tables.main.count, 633);
    assert.equal(abi.tables.generic.count, 43);
    assert.deepEqual(abi.configuration.blockSizes, [2856, 32, 24, 12]);
    assert.equal(abi.configuration.systemVoiceQueryWordIndex, -1892);
    assert.deepEqual(abi.text.configurationLayout, {
      fontBytes: 64,
      fontCount: 2,
      styleBytes: 20,
      keyNameBytes: 32,
      keyRows: 64,
      keyStride: 16,
      bytes: 3220,
      encoding: 'CP932',
    });
    assert.equal(abi.capabilities.view3dTask, true);
    assert.equal(abi.messages.view3dBase, 315);
    assert.equal(abi.messages.mesListTaskKind, 44);
    assert.equal(abi.messages.changeWPTaskKind, 43);
    assert.equal(abi.text.cp932TaskKind, 45);
    assert.equal(abi.text.resourceMessages.first.cp932, 350);
    assert.equal(abi.text.resourceMessages.cp932RemainingIsComplete, true);
    assert.deepEqual(abi.fes.controlResources.kinds, [40, 41]);
    assert.equal(abi.fes.controlResources.sliderTaskKind, 41);
    assert.equal(abi.fes.commonHeads.count, 42);
    assert.equal(abi.fes.definitionTypes.length, 19);
    assert.equal(abi.graphics.drawCompactPacket, true);
    assert.equal(abi.graphics.drawCompactVisibleLast, true);
    assert.equal(abi.globalFile.growthBytes, 0x80000);

    // Message channels
    assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 353, 40), 291);
    assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 291, 40), 353);
    assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 359, 41), 296);
    assert.equal(mapABIMessage(abi.profile, 'screen', 'raw', 377), 302);
    assert.equal(mapABIMessage(abi.profile, 'planeMesh', 'raw', 83, 2), 75);
    assert.equal(mapABIMessage(abi.profile, 'area', 'raw', 257), 218);

    // Slot statuses
    assert.equal(abi.tables.main.entries[2].status, 'reserved');
    assert.equal(abi.tables.main.entries[429].status, 'reserved');
    assert.equal(abi.tables.main.entries[432].status, 'constant-zero');
    assert.equal(abi.tables.main.entries[439].status, 'reserved');
    assert.equal(abi.tables.main.entries[457].status, 'recovered');
    assert.equal(abi.tables.main.entries[464].status, 'reserved');
    assert.equal(abi.tables.main.entries[543].status, 'recovered');
    assert.equal(abi.tables.main.entries[549].status, 'recovered');
    assert.equal(abi.tables.main.entries[549].signature.argumentWords, 1);
    assert.equal(abi.tables.main.entries[575].status, 'recovered');
    assert.equal(abi.tables.main.entries[575].signature.argumentWords, 3);
    assert.equal(abi.tables.main.entries[576].status, 'recovered');
    assert.equal(abi.tables.main.entries[600].status, 'recovered');
    assert.equal(abi.tables.main.entries[601].status, 'recovered');
    assert.equal(abi.tables.main.entries[626].status, 'recovered');
    assert.equal(abi.tables.main.entries[627].status, 'recovered');

    // Configuration + setup.xml round-trip
    const config = new NativeConfiguration({ profile: abi.profile });
    assert.deepEqual(
      config.blocks.map((b) => b.length),
      [2856, 32, 24, 12],
    );
    writeWord(config, 1, 4, 9);
    writeWord(config, 2, 5, 1);
    const xmlBytes = serializeNativePreferences(config);
    const xmlText = new TextDecoder('shift_jis').decode(xmlBytes);
    assert.match(xmlText, /<CHAR>9<\/CHAR>/);
    const reloaded = new NativeConfiguration({ profile: abi.profile });
    assert.equal(applyNativePreferences(reloaded, xmlBytes), true);
    assert.equal(readWord(reloaded, 1, 4), 9);
    assert.equal(readWord(reloaded, 2, 5), 1);
  } finally {
    clearDynamicABIs();
  }
});

test('Family 7 (2.5.1.x) derives flat+mastervol 1320/32/24/12 INI ABI with legacy .anm and 3DView', () => {
  clearDynamicABIs();
  try {
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.5.1.5',
      executableSha256: sha('b'),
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
    assert.ok(abi);
    assert.equal(abi.tables.main.count, 589);
    assert.equal(abi.tables.generic.count, 43);
    assert.deepEqual(abi.configuration.blockSizes, [1320, 32, 24, 12]);
    assert.equal(abi.startup.loosePath, 'startup.ini');
    assert.equal(abi.startup.format, 'ini');
    assert.equal(abi.text.cp932TaskKind, null);
    assert.equal(abi.text.resourceMessages.first.cp932, null);
    assert.equal(abi.capabilities.view3dTask, true);
    assert.equal(abi.messages.view3dBase, 300);
    assert.equal(abi.messages.mesListTaskKind, 43);
    assert.deepEqual(abi.fes.controlResources.kinds, [40, 41]);
    assert.equal(abi.fes.controlResources.sliderTaskKind, 41);
    assert.equal(abi.fes.commonHeads.count, 37);
    assert.equal(abi.fes.definitionTypes.length, 17);
    assert.equal(abi.tables.main.entries[429].status, 'recovered');
    assert.equal(abi.tables.main.entries[432].status, 'recovered');
    assert.equal(abi.tables.main.entries[439].status, 'recovered');
    assert.equal(abi.tables.main.entries[464].status, 'recovered');
    assert.equal(abi.tables.main.entries[457].status, 'recovered');
    assert.equal(abi.tables.main.entries[543].status, 'recovered');
    assert.equal(abi.tables.main.entries[575].status, 'recovered');

    assert.equal(mapABIMessage(abi.profile, 'control', 'raw', 353, 40), 277);
    assert.equal(mapABIMessage(abi.profile, 'control', 'canonical', 359, 41), 282);
    assert.equal(mapABIMessage(abi.profile, 'screen', 'raw', 377), 287);

    const startup = parseStartupIni(
      encodeCP932(
        [
          '[GENERAL]',
          'gamemode=debug',
          '[VOICE]',
          'vol_master=50',
          'vol_bgm=80',
          'vol_se=90',
          'voice00=hero',
          'mastervol00=75',
          '[SYSTEMVOICE]',
          'name00=sys0',
          'play00=1',
        ].join('\r\n'),
      ),
    );
    const config = new NativeConfiguration({ profile: abi.profile, startup });
    assert.equal(config.authorMode, 1);
    assert.equal(readWord(config, 0, 0), 40); // floor(80 * 50 / 100)
    assert.equal(readWord(config, 0, 1), 45); // floor(90 * 50 / 100)
    assert.equal(readWord(config, 0, 4), 1); // play[0]
    assert.equal(readWord(config, 0, 293), 75); // mastervol[0]
    assert.equal(config.fields.sysplay[0], 1);

    const savedXml = serializeNativePreferences(config);
    assert.ok(parseNativeXML(savedXml));
    const restored = new NativeConfiguration({ profile: abi.profile });
    assert.equal(applyNativePreferences(restored, savedXml), true);
    restored.deriveVolumes();
    assert.equal(readWord(restored, 0, 0), 40);
    assert.equal(readWord(restored, 0, 293), 75);
  } finally {
    clearDynamicABIs();
  }
});

test('Family 8 (2.3.x) derives flat direct-volume 1172/32/24/12 INI ABI without FES/3DView', () => {
  clearDynamicABIs();
  try {
    const abi = deriveRuntimeNativeABI({
      engineVersion: '2.3.3.1',
      executableSha256: sha('c'),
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
    assert.ok(abi);
    assert.equal(abi.tables.main.count, 447);
    assert.equal(abi.tables.generic.count, 43);
    assert.deepEqual(abi.configuration.blockSizes, [1172, 32, 24, 12]);
    assert.equal(abi.configuration.systemVoiceRows, 0);
    assert.deepEqual(abi.text.configurationLayout, {
      fontBytes: 64,
      fontCount: 1,
      styleBytes: 12,
      keyNameBytes: 32,
      keyRows: 32,
      keyStride: 16,
      bytes: 1612,
      encoding: 'CP932',
    });
    assert.equal(abi.startup.loosePath, 'startup.ini');
    assert.equal(abi.capabilities.view3dTask, false);
    assert.equal(abi.messages.root.start, 22);
    assert.equal(abi.messages.tilePlaneCommand, 33);
    assert.deepEqual(abi.messages.movieInput, { query: 24, gate: 143 });
    assert.equal(abi.messages.mesListTaskKind, null);
    assert.equal(abi.task.createForwardsContext, false);
    assert.equal(abi.graphics.planeButtonStateControlCode, 2);
    assert.equal(abi.stringBank.hitReturnsControl2, true);
    assert.equal(abi.motion.persistenceArgumentsReadFrame, true);
    assert.equal(abi.layouts.motionCheckpoint.size, 1072);
    assert.equal(abi.layouts.motionCheckpoint.hasDelay, false);
    assert.equal(abi.fes.commonHeads.count, 0);
    assert.equal(abi.fes.definitionTypes.length, 0);

    // Slot statuses & signatures
    assert.equal(abi.tables.main.entries[2].status, 'recovered');
    assert.equal(abi.tables.main.entries[429].status, 'recovered');
    assert.equal(abi.tables.main.entries[432].status, 'recovered');
    assert.equal(abi.tables.main.entries[439].status, 'recovered');
    assert.deepEqual(abi.tables.main.entries[98].controlCodes, [2]);
    assert.deepEqual(abi.tables.main.entries[277].controlCodes, [1, 2]);

    const config = new NativeConfiguration({ profile: abi.profile });
    assert.deepEqual(
      config.blocks.map((b) => b.length),
      [1172, 32, 24, 12],
    );
    // Direct volumes (no mastervol attenuation) and enabledrag=0 default
    assert.equal(readWord(config, 0, 0), 80);
    assert.equal(readWord(config, 0, 1), 90);
    assert.equal(readWord(config, 0, 2), 100);
    assert.equal(readWord(config, 0, 3), 40);
    assert.equal(readWord(config, 3, 1), 0);

    writeWord(config, 0, 0, 65);
    writeWord(config, 0, 292, 1); // cont_voice
    const saved = serializeNativePreferences(config);
    const restored = new NativeConfiguration({ profile: abi.profile });
    assert.equal(applyNativePreferences(restored, saved), true);
    assert.equal(readWord(restored, 0, 0), 65);
    assert.equal(readWord(restored, 0, 292), 1);
  } finally {
    clearDynamicABIs();
  }
});
