// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectNativeProfile } from '../src/native/profile.mjs';
import { nativeABI, clearDynamicABIs } from '../src/native/abi/index.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';
import { NativeRuntime } from '../src/native/runtime.mjs';
import { nativeReply } from '../src/kcs.mjs';
import { kcsProgram } from './helpers.mjs';
import { structuredTestPE } from './fixtures/structured-native-pe.mjs';

const source = (bytes) => ({ names: () => ['engine.exe'], require: async () => bytes });
const calls = (...ids) => [...ids.map((id) => [43, id, 0]), [59]];

async function observeSlots(bytes, slots) {
  const selected = await selectNativeProfile(source(bytes));
  const abi = nativeABI(selected.profile);
  const runtime = new NativeRuntime({
    profile: selected.profile,
    abiObservation: selected.executable.abiObservation,
    read: async () => kcsProgram(calls(...slots)),
  });
  for (const id of slots) {
    const control = abi.tables.main.entries[id]?.controlCodes?.[0] ?? 2;
    runtime.register('main', id, () => (control === 1 ? nativeReply(1, 0) : nativeReply(2)));
  }
  await runtime.spawn('probe.kcs');
  await runtime.tick();
  return { selected, abi, snapshot: runtime.abiObservations?.snapshot() };
}

test('2.6.1.90/92 static profiles expose exact per-band channels while preserving TTS 225..227', () => {
  for (const profile of [
    'amakano2-engine-2.6.1.90',
    'witchgarden-engine-2.6.1.92',
    'amakano2-plus-engine-2.6.1.92',
  ]) {
    const abi = nativeABI(profile);
    assert.equal(abi.sound.firstMessage, 180);
    assert.equal(abi.sound.lastMessage, 227);
    assert.equal(abi.messages.root.soundReset, 195);
    assert.equal(mapABIMessage(profile, 'sound', 'raw', 179), 180);
    assert.equal(mapABIMessage(profile, 'sound', 'raw', 181), 182);
    assert.equal(mapABIMessage(profile, 'sound', 'raw', 182), 183);
    assert.equal(mapABIMessage(profile, 'sound', 'raw', 223), 224);
    assert.equal(mapABIMessage(profile, 'sound', 'canonical', 180), 179);
    assert.equal(mapABIMessage(profile, 'sound', 'canonical', 195), 194);
    assert.equal(mapABIMessage(profile, 'sound', 'canonical', 224), 223);
    // TTS messages sit at raw 225..227 right after shifted normal sound 180..224.
    for (const tts of [225, 226, 227]) {
      assert.equal(mapABIMessage(profile, 'sound', 'raw', tts), tts);
      assert.equal(mapABIMessage(profile, 'sound', 'canonical', tts), tts);
    }
    assert.equal(mapABIMessage(profile, 'fesSound', 'raw', 181), 182);
    assert.equal(mapABIMessage(profile, 'draw', 'raw', 212), 213);
    assert.equal(mapABIMessage(profile, 'area', 'raw', 257, 26) + 29, 292);
    assert.equal(abi.particle.taskMessageStart, 320);
    assert.equal(mapABIMessage(profile, 'control', 'raw', 353, 40), 359);
    assert.equal(mapABIMessage(profile, 'screen', 'raw', 377), 383);
    assert.deepEqual(abi.messages.scriptNotifications, { 570: 448, 571: 451, 572: 450 });
    assert.equal(abi.text.resourceMessages.first.cp932, 455);
    assert.equal(abi.text.resourceMessages.first.utf8, 475);
    assert.equal(abi.text.resourceMessages.first.nv, 495);
    assert.equal(mapABIMessage(profile, 'screen', 'raw', 516) - 9, 516);
  }
});

test('all four 2.6.1.90/92 sub-build anchor clusters resolve cleanly without false conflicting-anchor warnings', async () => {
  const clusters = [
    {
      label: '2.6.1.90 early (+1/+1/+3)',
      version: '2.6.1.90',
      mainCount: 1070,
      soundFirst: 182,
      drawEnable: 287,
      ptcl272: 316,
      controlFirst: 378,
      notify: [443, 446, 445],
      textCp932First: 450,
      screenMosaicFirst: 510,
      expectedRoute: 'dynamic',
    },
    {
      label: '2.6.1.90 mid-1 (+1/+4/+6)',
      version: '2.6.1.90',
      mainCount: 1075,
      soundFirst: 182,
      drawEnable: 290,
      ptcl272: 319,
      controlFirst: 381,
      notify: [446, 449, 448],
      textCp932First: 453,
      screenMosaicFirst: 513,
      expectedRoute: 'dynamic',
    },
    {
      label: '2.6.1.90 mid-2 (+1/+6/+8)',
      version: '2.6.1.90',
      mainCount: 1076,
      soundFirst: 182,
      drawEnable: 292,
      ptcl272: 321,
      controlFirst: 383,
      notify: [448, 451, 450],
      textCp932First: 455,
      screenMosaicFirst: 515,
      expectedRoute: 'dynamic',
    },
    {
      label: '2.6.1.90 late (+1/+6/+9)',
      version: '2.6.1.90',
      mainCount: 1080,
      soundFirst: 182,
      drawEnable: 292,
      ptcl272: 321,
      controlFirst: 383,
      notify: [448, 451, 450],
      textCp932First: 455,
      screenMosaicFirst: 516,
      expectedRoute: 'structural',
    },
    {
      label: '2.6.1.92 (+1/+6/+9)',
      version: '2.6.1.92',
      mainCount: 1087,
      soundFirst: 182,
      drawEnable: 292,
      ptcl272: 321,
      controlFirst: 383,
      notify: [448, 451, 450],
      textCp932First: 455,
      screenMosaicFirst: 516,
      expectedRoute: 'structural',
    },
  ];
  const anchorSlots = [156, 262, 272, 520, 570, 571, 572, 611];
  clearDynamicABIs();
  try {
    for (const c of clusters) {
      const pe = structuredTestPE({
        version: c.version,
        mainCount: c.mainCount,
        blockSizes: [5628, 72, 32],
        utf8Marker: true,
        scriptNotify570: c.notify[0],
        slotImmediates: {
          156: c.soundFirst,
          262: c.drawEnable,
          272: c.ptcl272,
          520: c.controlFirst,
          571: c.notify[1],
          572: c.notify[2],
          611: c.textCp932First,
          690: c.screenMosaicFirst,
        },
      });
      const { abi, snapshot } = await observeSlots(pe, anchorSlots);
      assert.equal(snapshot.origin.route, c.expectedRoute, c.label);
      assert.equal(abi.sound.firstMessage + 2, c.soundFirst, c.label);
      assert.equal(abi.particle.taskMessageStart, c.ptcl272 - 1, c.label);
      assert.equal(abi.text.resourceMessages.first.cp932, c.textCp932First, c.label);
      assert.equal(snapshot.wouldBlock.calls, 0, `${c.label}: unexpected wouldBlock`);
      for (const record of snapshot.records) {
        assert.ok(
          !record.reasons.includes('conflicting-anchor'),
          `${c.label} slot ${record.id} had conflicting-anchor`,
        );
      }
      const anchors = snapshot.records[0].evidence.anchors;
      for (const name of [
        'soundFirst',
        'drawEnable',
        'particleTaskMessageStart',
        'controlFirst',
        'scriptNotifications.570',
        'scriptNotifications.571',
        'scriptNotifications.572',
        'textCp932First',
        'screenMosaicFirst',
      ]) {
        assert.equal(
          anchors.find((a) => a.name === name)?.status,
          'match',
          `${c.label} anchor ${name} must match`,
        );
      }
    }
  } finally {
    clearDynamicABIs();
  }
});

test('genuine anchor mismatches in 2.6.1.90/92 dynamic EXEs still trigger conflicting-anchor', async () => {
  clearDynamicABIs();
  try {
    // Mid-band disagreement: drawEnable (+6) disagrees with controlFirst (+4) and textCp932First (+4).
    const inconsistentMid = structuredTestPE({
      version: '2.6.1.95',
      mainCount: 1087,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      scriptNotify570: 446,
      slotImmediates: {
        156: 182,
        262: 292,
        272: 319,
        520: 381,
        571: 449,
        572: 448,
        611: 453,
        690: 513,
      },
    });
    const r1 = await observeSlots(inconsistentMid, [156, 262, 520, 611]);
    assert.ok(r1.snapshot.wouldBlock.calls > 0);
    assert.ok(
      r1.snapshot.wouldBlock.records.every((r) => r.reasons.includes('conflicting-anchor')),
    );

    // Non-monotonic mosaic (< midDelta): midDelta=+6, mosaicDelta=+2 (509 < 513).
    const badMosaic = structuredTestPE({
      version: '2.6.1.95',
      mainCount: 1087,
      blockSizes: [5628, 72, 32],
      utf8Marker: true,
      scriptNotify570: 448,
      slotImmediates: {
        156: 182,
        262: 292,
        272: 321,
        520: 383,
        571: 451,
        572: 450,
        611: 455,
        690: 509,
      },
    });
    const r2 = await observeSlots(badMosaic, [156, 520]);
    const mosaicCheck = r2.snapshot.records[0].evidence.anchors.find(
      (a) => a.name === 'screenMosaicFirst',
    );
    assert.equal(mosaicCheck.status, 'conflict');
    assert.equal(mosaicCheck.observed, 509);
    assert.equal(mosaicCheck.expected, 507);
  } finally {
    clearDynamicABIs();
  }
});

test('pre-2.6.1.37 controlFirst anchor uses screen(377) rather than stale control(353)+24', async () => {
  clearDynamicABIs();
  try {
    // 2.5.3.19 (うたてめぐり): control(353)+24 = 337 (stale), actual slot 520 = screen(377) = 325.
    const pe19 = structuredTestPE({
      version: '2.5.3.19',
      mainCount: 704,
      blockSizes: [2856, 52, 28],
      systemVoiceRows: 32,
      scriptNotify570: 383,
      slotImmediates: {
        156: 165,
        262: 257,
        272: 278,
        520: 325,
        571: 386,
        572: 385,
        611: 390,
        690: 403,
      },
    });
    const r19 = await observeSlots(pe19, [520]);
    assert.equal(r19.snapshot.wouldBlock.calls, 0);
    assert.equal(
      r19.snapshot.records[0].evidence.anchors.find((a) => a.name === 'controlFirst').status,
      'match',
    );

    // 2.6.1.23: control(353)+24 = 346 (stale), actual slot 520 = screen(377) = 342.
    const pe23 = structuredTestPE({
      version: '2.6.1.23',
      mainCount: 869,
      blockSizes: [2856, 56, 28],
      systemVoiceRows: 32,
      scriptNotify570: 400,
      slotImmediates: {
        156: 168,
        262: 260,
        272: 286,
        520: 342,
        571: 403,
        572: 402,
        611: 407,
        690: 438,
      },
    });
    const r23 = await observeSlots(pe23, [520]);
    assert.equal(r23.snapshot.wouldBlock.calls, 0);
    assert.equal(
      r23.snapshot.records[0].evidence.anchors.find((a) => a.name === 'controlFirst').status,
      'match',
    );

    // Genuine mismatch on pre-2.6.1.37 slot 520 still conflicts.
    const bad23 = structuredTestPE({
      version: '2.6.1.23',
      mainCount: 869,
      blockSizes: [2856, 56, 28],
      systemVoiceRows: 32,
      scriptNotify570: 400,
      slotImmediates: { 520: 346 },
    });
    const rBad = await observeSlots(bad23, [520]);
    assert.ok(rBad.snapshot.wouldBlock.records[0].reasons.includes('conflicting-anchor'));
  } finally {
    clearDynamicABIs();
  }
});
