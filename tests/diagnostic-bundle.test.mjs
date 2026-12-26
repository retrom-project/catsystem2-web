// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { CatSystem2 } from '../src/engine.mjs';
import {
  DIAGNOSTIC_BUNDLE_SCHEMA,
  DIAGNOSTIC_GCALL_LIMIT,
  DIAGNOSTIC_MESSAGE_LIMIT,
  sanitizeDiagnosticEntry,
  sanitizeDiagnosticText,
} from '../src/diagnostic-bundle.mjs';
import {
  TEXT_HOOK_FLAG_FONT_PRIORITY,
  TEXT_HOOK_MAGIC,
  TEXT_HOOK_VERSION,
} from '../src/native/text-hook.mjs';
import { encodeCP932 } from '../src/kcs/strings.mjs';
import { audioFixture } from './fixtures/audio-context.mjs';
import {
  StartupCanvas,
  startupEnvironment,
  ordinaryStartupGame,
} from './fixtures/ordinary-startup.mjs';
import { scene } from './fixtures/fes-log-model.mjs';

const utf8Encoder = new TextEncoder();

function encodeTextHook({ fontPriority = false, speakers = {}, byId = {}, byText = {} } = {}) {
  const sections = [speakers, byId, byText].map((record) =>
    Object.entries(record).map(([k, v]) => [utf8Encoder.encode(k), utf8Encoder.encode(v)]),
  );
  let total = 16;
  for (const entries of sections) {
    total += 4;
    for (const [k, v] of entries) total += 8 + k.byteLength + v.byteLength;
  }
  const out = new Uint8Array(total);
  out.set(utf8Encoder.encode(TEXT_HOOK_MAGIC), 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, TEXT_HOOK_VERSION, true);
  view.setUint32(12, fontPriority ? TEXT_HOOK_FLAG_FONT_PRIORITY : 0, true);
  let pos = 16;
  for (const entries of sections) {
    view.setUint32(pos, entries.length, true);
    pos += 4;
    for (const [k, v] of entries) {
      view.setUint32(pos, k.byteLength, true);
      pos += 4;
      out.set(k, pos);
      pos += k.byteLength;
      view.setUint32(pos, v.byteLength, true);
      pos += 4;
      out.set(v, pos);
      pos += v.byteLength;
    }
  }
  return out;
}

test('CatSystem2.exportDiagnosticBundle() exports sanitized JSON schema, enforces 16-GCALL and 64-message ring bounds, and never leaks copyrighted/secret content', async () => {
  const env = startupEnvironment();
  const profile = 'sdk-4.01-engine-2.6.1.74';

  const PLANTED_DIALOGUE = 'SECRET_DIALOGUE_LINE_NEVER_LEAK_99123';
  const PLANTED_SPEAKER = 'SECRET_SPEAKER_NAME_NEVER_LEAK_88234';
  const PLANTED_TRANSLATION = 'SECRET_TRANSLATION_VALUE_NEVER_LEAK_77345';
  const PLANTED_VCODE2 = 'PLANTED_VCODE2_SECRET_KEY_66456';
  const PLANTED_KEYCODE = 'PLANTED_KEYCODE_SECRET_55567';
  const PLANTED_FES_SOURCE = '#DEFINE\nSTRING secret_fes_payload_44678\n#START\nbreak\n';
  const PLANTED_LONG_HEX = 'deadbeefcafebabe0123456789abcdefdeadbeefcafebabe';
  const PLANTED_BASE64 = 'U0VDUkVUX0JJTkFSWV9QQVlMT0FEX05FVkVSX0xFQUtfMTIzNDU2Nzg5MA==';

  const cstBytes = scene([
    [
      [0x21, PLANTED_SPEAKER],
      [0x20, PLANTED_DIALOGUE],
      [0x02, ''],
    ],
  ]);
  const hookBytes = encodeTextHook({
    fontPriority: true,
    speakers: { [PLANTED_SPEAKER]: 'REDACTED_SPK_OUT' },
    byId: { '01_01.cst\x000:1': PLANTED_TRANSLATION },
    byText: { [PLANTED_DIALOGUE]: PLANTED_TRANSLATION },
  });

  let engine;
  try {
    const game = await ordinaryStartupGame(profile, {
      sound: false,
      files: {
        'scene/01_01.cst': cstBytes,
        '01_01.cst': cstBytes,
        'secret.fes': utf8Encoder.encode(PLANTED_FES_SOURCE),
        'cue.wav': new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0]),
      },
    });
    // Plant secret key material on game metadata to prove exportDiagnosticBundle never reads it.
    game.vcode2 = PLANTED_VCODE2;
    game.keyCode = PLANTED_KEYCODE;

    const { context } = audioFixture();
    engine = new CatSystem2({
      game,
      canvas: new StartupCanvas(),
      audioContext: context,
      nativeProfile: profile,
      randomSeed: 42,
      textHook: hookBytes,
      prepareSceneWorkers: false,
    });

    // Pre-initialize bundle returns clean legacy/loading state.
    const preBundle = engine.exportDiagnosticBundle();
    assert.equal(preBundle.schema, DIAGNOSTIC_BUNDLE_SCHEMA);
    assert.equal(preBundle.engine.matchMode, 'legacy');
    assert.equal(preBundle.engine.textHookActive, true);
    assert.equal(preBundle.engine.textHookFontPriority, true);
    assert.deepEqual(JSON.parse(JSON.stringify(preBundle)), preBundle);

    await engine.initialize();

    const world = engine.world;
    const main = world.main;
    const m = main.machine;
    const call = (id, args = []) =>
      world.runtime.native('main', id, args, m, main, world.runtime.scheduler);

    // Load CST with planted dialogue & speaker into scene-data, string bank, and display log.
    const sceneHandle = (await call(0x143, [])).value;
    const sceneData = world.runtime.handles.get(sceneHandle, 'scene-data');
    assert.equal(await sceneData.reader.load(cstBytes), true);
    sceneData.reader.sourceName = '01_01.cst';
    assert.ok((await call(0x147, [sceneHandle, 512, 0, 0])).value > 0);
    assert.ok((await call(0x147, [sceneHandle, 768, 0, 1])).value > 0);
    await call(0x114, [1001, 512]);
    await call(0x114, [1000, 768]);

    const logHandle = world.displayLogs.create(main.id);
    const logModel = world.displayLogs.get(logHandle);
    world.displayLogs.append(
      logModel,
      encodeCP932('01_01.cst'),
      0,
      encodeCP932(PLANTED_SPEAKER),
      encodeCP932(PLANTED_DIALOGUE),
      false,
      false,
    );

    // Invoke > 20 GCALL slots (25 calls) to verify ring buffer retains ONLY the most recent 16.
    const firedIds = [];
    for (let i = 0; i < 25; i++) {
      // Alternate between Main 6 (copy word, control 1) and Main 7 (frame rate, control 1).
      const slotId = i % 2 === 0 ? 6 : 7;
      firedIds.push(slotId);
      await call(slotId, slotId === 6 ? [i] : []);
    }

    // Plant > 64 diagnostic messages, including sensitive keys, raw buffers, and planted secrets!
    for (let i = 0; i < 72; i++) {
      engine.host.nativeDiagnostic({
        type: `event-${i}`,
        message:
          i === 71
            ? `Failed V_CODE2=${PLANTED_VCODE2} KEY_CODE=${PLANTED_KEYCODE} hex=${PLANTED_LONG_HEX} data=${PLANTED_BASE64}`
            : `status update ${i}`,
        code: i,
        // Sensitive extra properties MUST be dropped by sanitizer!
        dialogue: PLANTED_DIALOGUE,
        speaker: PLANTED_SPEAKER,
        bytes: new Uint8Array([0xde, 0xad, 0xbe, 0xef]),
        vcode2: PLANTED_VCODE2,
        key: PLANTED_KEYCODE,
      });
    }
    engine.audio.warnings.add(`Missing audio track with V_CODE2=${PLANTED_VCODE2}`);
    engine.unsupported.add('unsupported-feature-sample');

    // Simulate surface target validity & worker counters to verify telemetry reporting.
    world.stageRenderer.surfaceTargets.set(1, { contentValid: true });
    world.stageRenderer.surfaceTargets.set(2, { contentValid: false });
    world.graphics.images.scenePreparation.offloadCount = 3;
    if (world.m2?.scenePreparation) world.m2.scenePreparation.offloadCount = 2;

    // Export bundle and verify read-only behavior (world snapshot unchanged across export).
    const beforeSnap = world.snapshot();
    const bundle = engine.exportDiagnosticBundle();
    const afterSnap = world.snapshot();
    assert.deepEqual(afterSnap, beforeSnap, 'exportDiagnosticBundle must be strictly read-only');

    // Exact JSON round-trip with no lossy or non-serializable values.
    const serialized = JSON.stringify(bundle);
    const parsed = JSON.parse(serialized);
    assert.deepEqual(parsed, bundle);

    // 1. Engine metadata & match mode.
    assert.equal(bundle.schema, DIAGNOSTIC_BUNDLE_SCHEMA);
    assert.equal(typeof bundle.exportedAt, 'string');
    assert.equal(bundle.engine.version, '2.6.1.74');
    assert.equal(bundle.engine.profile, profile);
    assert.equal(bundle.engine.matchMode, 'reviewed');
    assert.equal(bundle.engine.textHookActive, true);
    assert.equal(bundle.engine.textHookFontPriority, true);

    // 2. Structural scene & task tree summary.
    assert.equal(bundle.scene.activeSceneCount, 1);
    assert.equal(bundle.scene.sceneHandles.length, 1);
    assert.equal(bundle.scene.sceneHandles[0].handle, sceneHandle);
    assert.equal(bundle.scene.sceneHandles[0].blockCount, 1);
    assert.ok(bundle.tasks.totalCount >= 2);
    assert.ok(bundle.tasks.activeScripts.length >= 1);
    assert.equal(bundle.tasks.displayLogCount, 1);

    // 3. Recent GCALL ring buffer bounded to exact 16 entries (most recent 16 of the 25 fired).
    assert.equal(bundle.recentGcalls.length, DIAGNOSTIC_GCALL_LIMIT);
    assert.deepEqual(
      bundle.recentGcalls.map((g) => g.id),
      firedIds.slice(-DIAGNOSTIC_GCALL_LIMIT),
    );
    for (const gcall of bundle.recentGcalls) {
      assert.deepEqual(Object.keys(gcall).sort(), ['controlCode', 'id', 'name', 'status', 'table']);
      assert.equal(gcall.table, 'main');
      assert.equal(gcall.status, 'recovered');
      assert.equal(gcall.controlCode, 1);
    }

    // 4. Bounded diagnostic ring (capacity 64, dropped > 0) with redaction applied.
    assert.equal(bundle.diagnostics.capacity, DIAGNOSTIC_MESSAGE_LIMIT);
    assert.equal(bundle.diagnostics.entries.length, DIAGNOSTIC_MESSAGE_LIMIT);
    assert.ok(bundle.diagnostics.dropped > 0);
    const redactedEntry = bundle.diagnostics.entries.find((e) => e.type === 'event-71');
    assert.ok(redactedEntry, 'most recent diagnostic entry preserved in ring');
    assert.ok(redactedEntry.message.includes('[redacted]'));
    assert.ok(redactedEntry.message.includes('[redacted-hex]'));
    assert.ok(redactedEntry.message.includes('[redacted-data]'));

    // 5. Graphics, workers, and audio subsystem counters.
    assert.equal(typeof bundle.graphics.status, 'string');
    assert.equal(typeof bundle.graphics.deviceGeneration, 'number');
    assert.deepEqual(bundle.graphics.surfaceTargets, { total: 2, valid: 1, invalid: 1 });
    assert.equal(bundle.workers.imageOffloads, 3);
    assert.equal(bundle.audio.contextState, context.state);
    assert.equal(bundle.audio.warningCount, 1);

    // 6. Strict negative privacy & copyright red-line assertions!
    for (const forbidden of [
      PLANTED_DIALOGUE,
      PLANTED_SPEAKER,
      PLANTED_TRANSLATION,
      PLANTED_VCODE2,
      PLANTED_KEYCODE,
      'secret_fes_payload_44678',
      PLANTED_LONG_HEX,
      PLANTED_BASE64,
      'REDACTED_SPK_OUT',
    ]) {
      assert.equal(
        serialized.includes(forbidden),
        false,
        `Diagnostic bundle must NEVER leak sensitive/copyrighted payload: ${forbidden}`,
      );
    }
  } finally {
    await engine?.dispose();
    env.restore();
  }
});

test('exportDiagnosticBundle() accurately classifies structural, dynamic, reviewed, and legacy match modes and sanitizes unknown GCALLs', async () => {
  const env = startupEnvironment();
  const profile = 'sdk-4.01-engine-2.6.1.74';
  let engine;
  try {
    const game = await ordinaryStartupGame(profile, { sound: false });
    engine = new CatSystem2({
      game,
      canvas: new StartupCanvas(),
      audioContext: audioFixture().context,
      nativeProfile: profile,
      randomSeed: 7,
      prepareSceneWorkers: false,
    });
    await engine.initialize();

    engine.nativeExecutable = {
      name: 'cs2.exe',
      bytes: new Uint8Array(0),
      abiObservation: { route: 'structural' },
    };
    assert.equal(engine.exportDiagnosticBundle().engine.matchMode, 'structural');

    engine.nativeExecutable = {
      name: 'cs2.exe',
      bytes: new Uint8Array(0),
      abiObservation: { route: 'dynamic' },
    };
    assert.equal(engine.exportDiagnosticBundle().engine.matchMode, 'dynamic');

    // Triggering an unknown GCALL still records its slot metadata with controlCode = null and throws fail-fast.
    const unknownId = 690;
    assert.throws(() =>
      engine.world.runtime.native(
        'main',
        unknownId,
        [],
        engine.world.main.machine,
        engine.world.main,
        engine.world.runtime.scheduler,
      ),
    );
    const lastGcall = engine.exportDiagnosticBundle().recentGcalls.at(-1);
    assert.deepEqual(lastGcall, {
      table: 'main',
      id: unknownId,
      name: null,
      status: 'unknown',
      controlCode: null,
    });

    // Direct unit checks on sanitizers.
    assert.equal(
      sanitizeDiagnosticText('psbKey=1234567890 token=mysecrettoken\x00\x07\nnext'),
      '[redacted] [redacted] next',
    );
    const entry = sanitizeDiagnosticEntry('native-diagnostic', {
      type: 'C:\\secret\\path\\crash-report',
      message: 'status '.repeat(40),
      code: 'E_TEST',
      rawBytes: new Uint8Array([1, 2, 3]),
      dialogue: 'do not include',
    });
    assert.equal(entry.type, 'crash-report');
    assert.ok(entry.message.length <= 160 && entry.message.endsWith('...'));
    assert.equal(sanitizeDiagnosticText('x'.repeat(60)), '[redacted-data]');
    assert.equal(entry.code, 'E_TEST');
    assert.deepEqual(Object.keys(entry).sort(), ['code', 'message', 'source', 'type']);
  } finally {
    await engine?.dispose();
    env.restore();
  }
});
