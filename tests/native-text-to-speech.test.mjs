// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { dataWorld } from './fixtures/data-world.mjs';
import { audioFixture } from './fixtures/audio-context.mjs';
import { kcsProgram } from './helpers.mjs';
import { parseXML } from '../src/xml.mjs';
import { NativeTextToSpeech } from '../src/native/text-to-speech.mjs';
import { nativeTextToSpeechForExecutable } from '../src/native/profile.mjs';
import { NativeConfiguration } from '../src/native/config.mjs';
import { applyNativePreferences, serializeNativePreferences } from '../src/native/preferences.mjs';
import { NativeResourceSearch } from '../src/native/resource-search.mjs';
import { NativeSoundPacket } from '../src/native/sound.mjs';
import { mapABIMessage } from '../src/native/abi/messages.mjs';

const profile = 'amakano2-engine-2.6.1.90';
const rawPlayMessage = mapABIMessage(profile, 'sound', 'raw', 182);
const bytes = (text) => new TextEncoder().encode(text);
const files = {
  'table.xml': bytes(
    '<?xml version="1.0" encoding="UTF-8"?><document><dic>dict</dic><volume>10</volume><default>0</default><tbl00><id>w01</id><voice>voice.htsvoice</voice></tbl00><tbl01><id>m01</id><voice>missing.htsvoice</voice></tbl01></document>',
  ),
  'voice.htsvoice': Uint8Array.of(7, 8),
  ...Object.fromEntries(
    ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic'].map((name) => [
      'dict\\' + name,
      Uint8Array.of(1),
    ]),
  ),
};
async function fixture({ selector = 4, byGroup = 1, id = 1073, frames = 0 } = {}) {
  const world = await dataWorld(profile, {
    ...files,
    'speech.kcs': kcsProgram([
      [37, selector],
      [37, 0],
      [37, 512],
      [37, byGroup],
      [37, 1],
      ...(id === 1071 ? [] : [[37, frames]]),
      [43, id, id === 1071 ? 20 : 24],
      [38, 64],
      [59],
    ]),
  });
  const { mixer, context } = audioFixture();
  world.audio = world.sound.audio = mixer;
  mixer.configuration = world.configuration;
  world.startupDocument = parseXML(
    '<document><APP><ttstable>table.xml</ttstable></APP></document>',
  );
  const calls = [],
    owner = {
      closes: 0,
      async synthesize(options) {
        calls.push(options);
        return { sampleRate: 8000, channels: 1, pcm16: Int16Array.of(-32768, -123, 0, 123, 32767) };
      },
      close() {
        this.closes++;
      },
    };
  world.sound.speech.createSession = async ({ dictionary }) => {
    assert.equal(dictionary.size, 4);
    return owner;
  };
  const soundTask = world.sound.primary();
  soundTask.groups.set(4, { id: 4, typeCode: 2, min: 2, max: 3, type: 'voice', volume: 100 });
  async function invoke() {
    const task = await world.spawnScript('speech.kcs');
    task.machine.writeBytes(512, Uint8Array.of(...bytes('「こんにちは。」'), 0));
    await world.runtime.scheduler.execute(task);
    return task.machine.load(64);
  }
  return { world, mixer, context, calls, owner, soundTask, invoke };
}

test('ordinary VM text stream is disabled without I/O; enabled UTF-8 text owns exact PCM and normal audio control', async (t) => {
  const x = await fixture();
  t.after(() => x.world.close({ flushFiles: false }));
  assert.equal(await x.invoke(), 0xffffffff);
  assert.equal(x.calls.length, 0);
  assert.equal(x.world.fesConfiguration.get('use_jtalk'), 0);
  assert.equal(x.world.fesConfiguration.set('use_jtalk', 1), true);
  assert.equal(await x.invoke(), 2);
  assert.equal(x.calls[0].text, '「こんにちは。」');
  assert.equal(x.calls[0].volume, 10);
  assert.deepEqual(x.calls[0].voice, files['voice.htsvoice']);
  const device = x.world.sound.device[2];
  assert.equal(device.sourceMode, 'static');
  assert.equal(device.metadata.sampleFrames, 5);
  assert.equal(device.category, 'voice');
  assert.equal(x.mixer.buffers.size, 0, 'owned speech does not compete with file preloads');
  await x.soundTask.message([0, rawPlayMessage, 2, 1]);
  assert.equal(x.world.sound.playing(2), true);
  assert.deepEqual(
    [...x.mixer.channels.get('native:2').buffer.getChannelData(0)],
    [-1, -123 / 32768, 0, 123 / 32768, 32767 / 32768],
  );
  x.world.fesConfiguration.set('use_jtalk', 0);
  assert.equal(
    x.world.sound.playing(2),
    true,
    'switching off prevents new requests without stopping an existing voice',
  );
  x.context.advance(1);
  assert.equal(x.world.sound.playing(2), false);
  x.world.sound.release(2);
  assert.equal(x.mixer.ownedPCM.size, 0);
});

test('cold sound restoration regenerates the same source PCM even after the preference is off', async (t) => {
  const a = await fixture(),
    b = await fixture();
  t.after(async () => {
    await a.world.close({ flushFiles: false });
    await b.world.close({ flushFiles: false });
  });
  a.world.fesConfiguration.set('use_jtalk', 1);
  await a.invoke();
  await a.soundTask.message([0, rawPlayMessage, 2, 1]);
  const state = a.world.sound.snapshot();
  assert.equal(
    JSON.stringify(state, (_, v) => (typeof v === 'bigint' ? String(v) : v)).includes('pcm16'),
    false,
  );
  await b.world.sound.restore(state);
  assert.equal(b.calls.length, 1);
  assert.deepEqual(b.world.sound.device[2].speech, state.device[2].speech);
  assert.equal(b.world.sound.playing(2), true);
  b.world.fesConfiguration.set('use_jtalk', 1);
  await b.invoke();
  assert.equal(
    b.mixer.ownedPCM.size,
    2,
    'new speech cannot replace an already restored source key',
  );
});

test('release or stop while synthesis is pending cannot attach a stale PCM owner', async (t) => {
  for (const action of ['release', 'stop']) {
    const x = await fixture();
    t.after(() => x.world.close({ flushFiles: false }));
    x.world.fesConfiguration.set('use_jtalk', 1);
    let finish, started;
    const ready = new Promise((resolve) => {
      started = resolve;
    });
    x.world.sound.speech.createSession = async () => ({
      synthesize() {
        started();
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      close() {},
    });
    const pending = x.invoke();
    await ready;
    x.world.sound[action](2);
    finish({ sampleRate: 8000, channels: 1, pcm16: Int16Array.of(1) });
    assert.equal(await pending, 0xffffffff);
    assert.equal(x.mixer.ownedPCM.size, 0);
    assert.equal(x.world.sound.device[2].loaded, false);
  }
});

test('native resource failures return failed sound loads while unexpected backend errors remain visible', async (t) => {
  for (const phase of ['initialize', 'synthesize']) {
    const x = await fixture();
    t.after(() => x.world.close({ flushFiles: false }));
    x.world.fesConfiguration.set('use_jtalk', 1);
    const fail = () => {
      throw Object.assign(new Error('Rejected model or dictionary'), {
        code: 'CATSYSTEM2_OPENJTALK_RESOURCE',
      });
    };
    x.world.sound.speech.createSession = async () => {
      if (phase === 'initialize') fail();
      return { synthesize: fail, close() {} };
    };
    assert.equal(await x.invoke(), 0xffffffff, phase);
    assert.equal(x.mixer.ownedPCM.size, 0);
    assert.equal(x.world.sound.device[2].loaded, false);
    const packet = new NativeSoundPacket([], 300);
    packet.store(0, 0);
    packet.store(288, 292);
    packet.data.set(bytes('hello'), 292);
    assert.equal(await x.soundTask.message([0, 225, 0, 0], { payload: packet }), 0, phase);
    assert.equal(x.mixer.ownedPCM.size, 0);
  }
  const x = await fixture();
  t.after(() => x.world.close({ flushFiles: false }));
  x.world.fesConfiguration.set('use_jtalk', 1);
  x.owner.synthesize = async () => {
    throw new Error('Open JTalk returned an inconsistent PCM result');
  };
  await assert.rejects(x.invoke(), /inconsistent PCM result/);
});

test('missing source models are not replaced with another voice, and disabled requests do not open resources', async () => {
  const reads = [],
    world = {
      textToSpeech: true,
      configuration: { getField: () => 0 },
      startupDocument: parseXML('<document><APP><ttstable>table.xml</ttstable></APP></document>'),
      game: {
        async read(name) {
          reads.push(name);
          return files[name] ?? null;
        },
      },
    };
  const speech = new NativeTextToSpeech(world, () => {
    throw Error('unexpected backend');
  });
  assert.equal(await speech.descriptor('hello'), null);
  assert.deepEqual(reads, []);
  world.configuration.getField = () => 1;
  const descriptor = await speech.descriptor('hello');
  descriptor.voice = 'missing.htsvoice';
  assert.equal(await speech.synthesize(descriptor), null);
  assert.deepEqual(reads, ['table.xml', 'missing.htsvoice']);
  speech.close();
});

test('new speech semantics require a verified executable contract, not version, table shape, or a supplied table file', () => {
  assert.equal(nativeTextToSpeechForExecutable(profile, null), true);
  assert.equal(
    nativeTextToSpeechForExecutable(profile, { sha256: '00'.repeat(32), bytes: new Uint8Array() }),
    false,
  );
  assert.equal(
    nativeTextToSpeechForExecutable(profile, {
      sha256: '8c64af7a27380e088cf6bbaa916eb4c15f5d32e360eb6668f1d5f4a0c61e8fa4',
      bytes: new Uint8Array(),
    }),
    true,
  );
  assert.equal(nativeTextToSpeechForExecutable('harukaze-engine-2.6.1.68', null), false);
});

test('native TTS model, float32 speed/tone and menu switch persist through preferences and configuration checkpoints', () => {
  const a = new NativeConfiguration({ profile }),
    b = new NativeConfiguration({ profile });
  a.setField('scene.useJtalk', 1);
  a.setField('tts.id', 'w04');
  a.setField('tts.speed', 1.25);
  a.setField('tts.tone', -2.5);
  const bytes = serializeNativePreferences(a);
  assert.match(new TextDecoder().decode(bytes), /<speed>1\.250000<\/speed>/);
  assert.equal(applyNativePreferences(b, bytes), true);
  for (const key of ['scene.useJtalk', 'tts.id', 'tts.speed', 'tts.tone'])
    assert.equal(b.getField(key), a.getField(key));
  const state = a.snapshot();
  b.restore(state);
  assert.deepEqual(b.fields.tts, a.fields.tts);
});

test('Windows table paths retain physical semantics; dictionary/model reads never become archive namespaces', async () => {
  const loose = new Map(
      Object.entries({
        ...Object.fromEntries(
          ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic'].map((name) => [
            'dict/' + name,
            { bytes: Uint8Array.of(1) },
          ]),
        ),
        'config/table.xml': { bytes: files['table.xml'] },
        'voice.htsvoice': { bytes: files['voice.htsvoice'] },
      }),
    ),
    search = new NativeResourceSearch({
      archives: new Map(),
      loose,
      directories: new Set(['config', 'dict']),
      lists: new Map(),
      mounts: [{ archive: 'missing.int', directory: '' }],
    }),
    reads = [];
  assert.equal(
    search.candidates('config/table.xml').some((row) => row.hit),
    false,
  );
  const world = {
    textToSpeech: true,
    configuration: { getField: () => 1 },
    startupDocument: parseXML(
      '<document><APP><ttstable>config\\table.xml</ttstable></APP></document>',
    ),
    game: {
      async read(name) {
        reads.push(name);
        return search.candidates(name).find((row) => row.hit)?.hit.bytes ?? null;
      },
      async readLoose(name) {
        reads.push(name);
        return search.looseCandidate(name).hit?.bytes ?? null;
      },
    },
  };
  const speech = new NativeTextToSpeech(world, async () => ({
    async synthesize() {
      return { sampleRate: 8000, channels: 1, pcm16: Int16Array.of(12) };
    },
    close() {},
  }));
  try {
    assert.equal((await speech.synthesize(await speech.descriptor('hello'))).pcm16[0], 12);
    assert.equal(reads[0], 'config\\table.xml');
    assert.ok(reads.includes('dict\\sys.dic'));
  } finally {
    speech.close();
  }
});

test('1071/1073 preserve the original +4 selector versus 227 +8 type-field asymmetry', async (t) => {
  for (const [id, selector] of [1071, 1073].flatMap((id) =>
    [2, 4, 9].map((selector) => [id, selector]),
  )) {
    const x = await fixture({ id, selector, byGroup: 0 });
    t.after(() => x.world.close({ flushFiles: false }));
    x.soundTask.groups.set(9, { id: 9, typeCode: 0, min: 5, max: 5, volume: 100 });
    x.world.fesConfiguration.set('use_jtalk', 1);
    assert.equal(await x.invoke(), 5, 'a nonzero type or existing group ID in +4 cannot select +8');
    const text = bytes('hello'),
      packet = new NativeSoundPacket([], 292 + text.length + 1);
    packet.store(4, 9);
    packet.store(8, 2);
    packet.store(288, 292);
    packet.data.set(text, 292);
    assert.equal(
      await x.soundTask.message([0, 227, 0, 0], { payload: packet }),
      2,
      'a direct packet with a nonzero +8 type selects that type',
    );
  }
});

test('speech option frames use the ordinary PCM prefix and restore its exact source tail', async (t) => {
  const a = await fixture({ frames: 1 }),
    b = await fixture();
  t.after(async () => {
    await a.world.close({ flushFiles: false });
    await b.world.close({ flushFiles: false });
  });
  a.world.fesConfiguration.set('use_jtalk', 1);
  assert.equal(await a.invoke(), 2);
  assert.equal(a.world.sound.device[2].nativeDecoderBuffer.prefixBytes, 256);
  await a.soundTask.message([0, rawPlayMessage, 2, 1]);
  const buffer = a.mixer.channels.get('native:2').buffer,
    samples = buffer.getChannelData(0);
  assert.equal(buffer.length, 133);
  assert.ok(samples.slice(0, 128).every((value) => value === 0));
  assert.deepEqual([...samples.slice(128)], [-1, -123 / 32768, 0, 123 / 32768, 32767 / 32768]);
  const state = a.world.sound.snapshot();
  await b.world.sound.restore(state);
  assert.deepEqual(b.mixer.channels.get('native:2').buffer.getChannelData(0), samples);
});
