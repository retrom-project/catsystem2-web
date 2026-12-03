// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativePCMWindows, sourcePCM } from '../src/native/audio-pcm.mjs';
import { AudioMixer } from '../src/audio.mjs';
import { readVorbisBoundary } from '../src/native/audio-source.mjs';
import { audioFixture, fixtureAudioBuffer } from './fixtures/audio-context.mjs';

// Authored container structure; the fixture decoder supplies its waveform.
function sealOggPage(page) {
  let crc = 0;
  for (let i = 0; i < page.length; i++) {
    crc ^= (i >= 22 && i < 26 ? 0 : page[i]) << 24;
    for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  }
  new DataView(page.buffer, page.byteOffset, page.byteLength).setUint32(22, crc >>> 0, true);
  return page;
}
function vorbisContainer({ channels = 1, frames = 37, rate = 8000, firstPackets = 3 } = {}) {
  const header = (type) => Uint8Array.of(type, ...new TextEncoder().encode('vorbis'));
  const id = new Uint8Array(30);
  id.set(header(1));
  id[11] = channels;
  new DataView(id.buffer).setUint32(12, rate, true);
  id[28] = 0xb8;
  id[29] = 1;
  const page = (flags, sequence, granule, packets) => {
    const size = 27 + packets.length + packets.reduce((n, p) => n + p.length, 0),
      bytes = new Uint8Array(size),
      view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode('OggS'));
    bytes[5] = flags;
    view.setBigUint64(6, BigInt(granule), true);
    view.setUint32(14, 4123, true);
    view.setUint32(18, sequence, true);
    bytes[26] = packets.length;
    let at = 27 + packets.length;
    for (let i = 0; i < packets.length; i++) {
      bytes[27 + i] = packets[i].length;
      bytes.set(packets[i], at);
      at += packets[i].length;
    }
    return sealOggPage(bytes);
  };
  return new Uint8Array([
    ...page(2, 0, 0, [id]),
    ...page(0, 1, 0, [header(3), header(5)]),
    ...page(
      4,
      2,
      frames,
      Array.from({ length: firstPackets }, () => Uint8Array.of(0, 12)),
    ),
  ]);
}

async function browserVorbis(channels = 1, frames = 37, padding = 0, options = {}) {
  const { mixer, context } = audioFixture(),
    buffer = fixtureAudioBuffer(channels, frames + padding, 8000),
    metadata = {
      codec: 'ogg',
      sampleRate: 8000,
      channels,
      bitsPerSample: 16,
      sampleFrames: frames,
      pcmBytes: frames * channels * 2,
    };
  for (let c = 0; c < channels; c++)
    buffer
      .getChannelData(c)
      .set(Float32Array.from({ length: frames }, (_, i) => ((i % 13) - 6) / (19 + c)));
  for (let c = 0; c < channels; c++) buffer.getChannelData(c).fill(0.25 + c / 10, frames);
  const bytes = vorbisContainer({ channels, frames, ...options });
  context.decodeAudioData = async () => buffer;
  mixer.game.require = async () => bytes;
  assert.equal(await mixer.decodeBuffer(bytes), buffer);
  const pcm = mixer.pcmSources.get(buffer);
  mixer.rememberBuffer('owned.ogg', buffer);
  mixer.sourceMetadata.set(buffer, metadata);
  return { mixer, context, buffer, metadata, pcm };
}

test('Vorbis boundary proof rejects incomplete, chained and nonzero-origin container shapes', () => {
  const good = vorbisContainer();
  assert.deepEqual(readVorbisBoundary(good), {
    channels: 1,
    sampleRate: 8000,
    sampleFrames: 37,
    maxBlockFrames: 2048,
  });
  for (const changed of [
    good.subarray(0, good.length - 1),
    new Uint8Array([...good, ...good]),
    vorbisContainer({ firstPackets: 2 }),
    vorbisContainer({ frames: 0 }),
    vorbisContainer({ channels: 3 }),
  ])
    assert.equal(readVorbisBoundary(changed), null);
  for (const [pageStart, offset, value] of [
    [0, 56, 0xe8], // invalid block size
    [0, 35, 1], // unsupported codec version
    [0, 57, 0], // identification framing
    [58, 18, 7], // missing page
    [58, 14, 8], // another logical stream
    [58, 6, 1], // header granule
    [58, 30, 7], // wrong comment signature
    [101, 5, 0], // no end-of-stream
    [101, 5, 5], // unfinished continuation
    [101, 30, 1], // non-audio packet after headers
  ]) {
    const changed = good.slice(),
      end = pageStart === 0 ? 58 : pageStart === 58 ? 101 : good.length;
    changed[pageStart + offset] = value;
    sealOggPage(changed.subarray(pageStart, end));
    assert.equal(readVorbisBoundary(changed), null, `${pageStart}+${offset}`);
  }
  const badCRC = good.slice();
  badCRC[badCRC.length - 1] ^= 1;
  assert.equal(readVorbisBoundary(badCRC), null);
});

test('ordinary Vorbis decoding defers full boundary scanning until a prefix owner and caches its result', async () => {
  for (const valid of [true, false]) {
    const { mixer, context } = audioFixture(),
      raw = vorbisContainer(),
      reads = new Map(),
      bytes = new Proxy(raw, {
        get(target, key) {
          if (/^\d+$/.test(String(key))) reads.set(key, (reads.get(key) ?? 0) + 1);
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      }),
      buffer = fixtureAudioBuffer(1, 45, 8000);
    if (!valid) raw[raw.length - 1] ^= 1;
    context.decodeAudioData = async () => buffer;
    mixer.game.require = async () => bytes;
    assert.equal((await mixer.preload('owned.ogg')).buffer, buffer);
    assert.equal(
      reads.has(String(raw.length - 1)),
      false,
      'ordinary preload does not scan payload CRC',
    );
    reads.clear();
    const prepare = () => mixer.prepareNativeDecoderBuffer('native:1', 'owned.ogg', 'static', 3);
    if (valid) await prepare();
    else await assert.rejects(prepare(), /owning codec implementation/);
    assert.equal(
      reads.get(String(raw.length - 1)),
      1,
      'first prefix checks the complete container',
    );
    reads.clear();
    if (valid) await prepare();
    else await assert.rejects(prepare(), /owning codec implementation/);
    assert.equal(reads.size, 0, 'both positive and negative boundary results are cached by owner');
    await mixer.dispose();
  }
});

test('a later Vorbis prefix decodes a fresh owner before qualifying changed mounted bytes', async () => {
  const { mixer, context, buffer } = await browserVorbis(1, 37, 8),
    replacement = fixtureAudioBuffer(1, 61, 8000),
    replacementBytes = vorbisContainer({ frames: 53 });
  let decodes = 0;
  replacement.getChannelData(0).fill(0.125);
  context.decodeAudioData = async () => {
    decodes++;
    return replacement;
  };
  mixer.game.require = async () => replacementBytes;
  const state = await mixer.prepareNativeDecoderBuffer('native:1', 'owned.ogg', 'static', 3),
    owner = mixer.nativeDecoderBuffers.get('native:1');
  assert.equal(decodes, 1);
  assert.equal(owner.sourceBuffer, replacement);
  assert.notEqual(owner.sourceBuffer, buffer);
  assert.equal(mixer.buffers.get('owned.ogg'), replacement);
  assert.equal(state.capacity, (53 + 24) * 2);
  assert.deepEqual(
    owner.buffer.getChannelData(0).subarray(24),
    replacement.getChannelData(0).subarray(0, 53),
  );
  await mixer.dispose();
});

test('Vorbis static prefix preserves the existing decoded waveform, precision and source ownership', async () => {
  for (const [channels, padding] of [
    [1, 0],
    [2, 8],
  ]) {
    const { mixer, buffer, metadata } = await browserVorbis(channels, 37, padding),
      before = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c).slice(0, 37)),
      state = await mixer.prepareNativeDecoderBuffer('native:1', 'owned.ogg', 'static', 3),
      prepared = mixer.nativeDecoderBuffers.get('native:1').buffer;
    assert.equal(state.prefixBytes, 24 * channels * 2);
    assert.equal(state.capacity, (37 + 24) * channels * 2);
    assert.equal(prepared.length, 61);
    assert.equal(mixer.pcmSources.get(prepared).precision, 'browser-decoder');
    for (let c = 0; c < channels; c++) {
      assert.deepEqual(prepared.getChannelData(c).subarray(0, 24), new Float32Array(24));
      assert.deepEqual(prepared.getChannelData(c).subarray(24), before[c]);
      assert.deepEqual(buffer.getChannelData(c).subarray(0, 37), before[c]);
      assert.equal(
        buffer
          .getChannelData(c)
          .subarray(37)
          .every((x) => x === Math.fround(0.25 + c / 10)),
        true,
      );
    }
    assert.equal(metadata.pcmBytes, 37 * channels * 2);
    assert.equal(
      mixer.nativeDecoderBuffers.get('native:1').sourcePCMView,
      mixer.pcmSources.get(buffer),
    );
    assert.equal(mixer.nativeDecoderBuffers.get('native:1').pcm.pcm.length, metadata.pcmBytes);
    const channel = await mixer.play({
      channel: 'native:1',
      file: 'owned.ogg',
      group: 'native',
      sourceMode: 'static',
      nativeBufferPlayback: true,
      nativeDecoderBuffer: state,
      loopCount: 2,
    });
    assert.equal(channel.source.buffer, prepared);
    mixer.context.advance(prepared.duration);
    assert.equal(
      channel.source.buffer,
      prepared,
      'a static repeat retains the same prefixed waveform',
    );
    mixer.context.advance(prepared.duration + 1e-8);
    assert.equal(channel.nativeCompleted, true);
    assert.equal(channel.completionCount, 2);
    assert.equal(channel.playing, false);
    mixer.releaseNativeDecoderBuffer('native:1');
    mixer.stop('native:1');
    assert.equal(mixer.nativeDecoderBuffers.size, 0);
    assert.equal(mixer.buffers.get('owned.ogg'), buffer);
    await mixer.dispose();
  }
});

test('Vorbis stream prefix uses the existing queue and delays the unmodified source only once', async () => {
  const { mixer, context, buffer } = await browserVorbis(2, 80000, 8),
    state = await mixer.prepareNativeDecoderBuffer('native:2', 'owned.ogg', 'stream', 3),
    channel = await mixer.play({
      channel: 'native:2',
      file: 'owned.ogg',
      group: 'native',
      sourceMode: 'stream',
      nativeBufferPlayback: true,
      nativeDecoderBuffer: state,
      loopCount: 2,
    });
  const trimmed = mixer.nativeDecoderBuffers.get('native:2').buffer;
  assert.equal(mixer.nativeDecoderBuffers.get('native:2').sourceBuffer, buffer);
  assert.equal(trimmed.length, 80000);
  assert.equal(channel.source.buffer, trimmed);
  assert.equal(channel.duration, 10);
  assert.equal(channel.source.loopEnd, 10);
  assert.equal(channel.nativeStreamQueue.source.pcm.length, 80000 * 2 * 2);
  for (let c = 0; c < 2; c++)
    assert.deepEqual(trimmed.getChannelData(c), buffer.getChannelData(c).subarray(0, 80000));
  assert.equal(channel.source.when, 0.003);
  assert.equal(channel.source.offset, 0);
  context.advance(0.5);
  await mixer.seek('native:2', 0.25);
  assert.equal(channel.source.buffer, trimmed);
  assert.equal(
    channel.source.offset,
    0.25 - 0.003,
    'seek counts output bytes including the initial prefix',
  );
  assert.equal(channel.source.when, context.currentTime);
  assert.equal(channel.nativeStreamQueue.prefixRemaining, 0);
  await mixer.dispose();
});

test('unowned, resampled, multichannel or length-mismatched browser decode results keep the decoder guard', async () => {
  for (const change of [
    { codec: 'unknown' },
    { codec: 'wav', formatTag: 3 },
    { sampleRate: 44100 },
    { sampleFrames: 38, pcmBytes: 76 },
    { pcmBytes: 72 },
    { channels: 3 },
  ]) {
    const { mixer, buffer } = await browserVorbis();
    await mixer.prepareNativeDecoderBuffer('qualified', 'owned.ogg', 'static', 3);
    mixer.sourceMetadata.set(buffer, { ...mixer.sourceMetadata.get(buffer), ...change });
    await assert.rejects(
      mixer.prepareNativeDecoderBuffer('native:3', 'owned.ogg', 'static', 3),
      /owning codec implementation/,
    );
    assert.equal(mixer.nativeDecoderBuffers.size, 1);
    await mixer.dispose();
  }
});

test('decoded PCM preserves quantization and little-endian interleaving in every channel layout', () => {
  const samples = Float32Array.of(-1.2, 1.2, -0.5 / 32768, 0.5 / 32768, NaN, 0.25);
  for (const channels of [1, 2, 4]) {
    const pcm = sourcePCM(
      new Uint8Array(),
      { codec: 'ogg' },
      {
        numberOfChannels: channels,
        sampleRate: 44100,
        length: samples.length,
        getChannelData(channel) {
          assert(channel >= 0 && channel < channels);
          return Float32Array.from(samples, (value) => (channel % 2 ? -value : value));
        },
      },
    );
    assert.equal(pcm.channels, channels);
    assert.equal(pcm.sampleRate, 44100);
    assert.equal(pcm.precision, 'browser-decoder');
    const positive = [
        [0, 128],
        [255, 127],
        [0, 0],
        [1, 0],
        [0, 0],
        [0, 32],
      ],
      negative = [
        [255, 127],
        [0, 128],
        [1, 0],
        [0, 0],
        [0, 0],
        [0, 224],
      ];
    assert.deepEqual(
      pcm.pcm,
      Uint8Array.from(
        positive.flatMap((word, i) =>
          Array.from({ length: channels }, (_, j) => (j % 2 ? negative[i] : word)).flat(),
        ),
      ),
    );
  }
});

test('native PCM windows retain difference levels until enabled stream writes and checkpoint independently', () => {
  const ring = new NativePCMWindows({ channels: 1, bitsPerSample: 16, sampleRate: 8000 }),
    pcm = new Uint8Array(8000),
    view = new DataView(pcm.buffer);
  for (let at = 0; at < pcm.length; at += 2) view.setInt16(at, at % 4 ? 100 : -100, true);
  ring.fill(0, pcm, { initial: true });
  assert.equal(ring.level(0, true), 199);
  assert.equal(ring.level(0, false), 0);
  ring.fill(0, new Uint8Array(800));
  assert.equal(ring.level(0, true), 199);
  const saved = structuredClone(ring.snapshot());
  ring.fill(0, new Uint8Array(800), { enabled: true });
  assert.equal(ring.level(0, true), 0);
  ring.restore(saved);
  assert.equal(ring.level(0, true), 199);
});

test('short final stereo windows have no activity between frames', () => {
  for (const [sampleRate, tailBytes] of [
    [44100, 4],
    [22050, 2],
  ]) {
    const ring = new NativePCMWindows({ channels: 2, bitsPerSample: 16, sampleRate }),
      pcm = new Uint8Array(ring.windowBytes + tailBytes),
      view = new DataView(pcm.buffer);
    for (let at = 0; at < pcm.length; at += 2) view.setInt16(at, at % 8 < 4 ? -300 : 300, true);
    ring.fill(0, pcm, { initial: true });
    assert.equal(ring.level(0, true), 599);
    assert.equal(ring.level(ring.windowBytes, true), 0);
  }
});

test('native multi-level queries zero-fill the requested capacity and preserve the write-index early break', () => {
  const ring = new NativePCMWindows({ channels: 1, bitsPerSample: 16, sampleRate: 8000 });
  ring.values.set(Array.from({ length: 80 }, (_, i) => i + 1));
  assert.deepEqual(ring.levels(5, 800, 2400), [2, 3, 4, 0, 0]);
  assert.deepEqual(ring.levels(5, 800 * 79, 800), [80, 0, 0, 0, 0]);
  assert.deepEqual(ring.levels(5, 800 * 80, 0), [0, 0, 0, 0, 0]);
  assert.equal(ring.levels(120, 0, 64000).length, 80);
});

test('lazy sourcePCM matches eager quantization across slices and works with AudioMixer.pcmBuffer', () => {
  const samples = Float32Array.of(-1.2, 1.2, -0.5 / 32768, 0.5 / 32768, NaN, 0.25);
  for (const channels of [1, 2, 3]) {
    const audioBuffer = {
        numberOfChannels: channels,
        sampleRate: 44100,
        length: samples.length,
        getChannelData(channel) {
          return Float32Array.from(samples, (value) => (channel % 2 ? -value : value));
        },
      },
      eager = sourcePCM(new Uint8Array(), { codec: 'ogg' }, audioBuffer, { lazy: false }),
      lazy = sourcePCM(new Uint8Array(), { codec: 'ogg' }, audioBuffer, { lazy: true });
    assert.equal(lazy.pcm.length, eager.pcm.length);
    for (const [start, end] of [
      [0, undefined],
      [1, 7],
      [3, eager.pcm.length - 1],
      [-6, -1],
    ])
      assert.deepEqual(lazy.pcm.subarray(start, end), eager.pcm.subarray(start, end));
    const mixer = new AudioMixer(null, {
      createBuffer: (ch, frames) => {
        const planes = Array.from({ length: ch }, () => new Float32Array(frames));
        return { getChannelData: (c) => planes[c] };
      },
    });
    const decodedEager = mixer.pcmBuffer(eager),
      decodedLazy = mixer.pcmBuffer(lazy);
    for (let c = 0; c < channels; c++)
      assert.deepEqual(decodedLazy.getChannelData(c), decodedEager.getChannelData(c));
  }
});

test('Vorbis prefix retains the guard for missing boundaries and excess beyond the actual block', async () => {
  for (const [padding, options] of [
    [8, { firstPackets: 2 }],
    [2049, {}],
    [8, { channels: 2 }],
    [8, { frames: 100 }],
    [8, { rate: 16000 }],
  ]) {
    const { mixer } = await browserVorbis(1, 37, padding, options);
    await assert.rejects(
      mixer.prepareNativeDecoderBuffer('native:4', 'owned.ogg', 'static', 3),
      /owning codec implementation/,
    );
    await mixer.dispose();
  }
});

test('copying Vorbis metadata cannot confer the source container proof on another owner', async () => {
  const owned = await browserVorbis(1, 37, 8),
    other = audioFixture();
  other.mixer.rememberBuffer('owned.ogg', owned.buffer);
  other.mixer.sourceMetadata.set(owned.buffer, owned.metadata);
  other.mixer.pcmSources.set(owned.buffer, owned.pcm);
  await assert.rejects(
    other.mixer.prepareNativeDecoderBuffer('native:4', 'owned.ogg', 'static', 3),
    /owning codec implementation/,
  );
  assert.equal(other.mixer.nativeDecoderBuffers.size, 0);
  await owned.mixer.dispose();
  await other.mixer.dispose();
});

test('a fresh Vorbis prefix owner restores native length and waveform without replaying a decode precision upgrade', async () => {
  for (const mode of ['static', 'stream']) {
    const warm = await browserVorbis(2, mode === 'stream' ? 80000 : 37, 8),
      cold = await browserVorbis(2, mode === 'stream' ? 80000 : 37, 8);
    const state = await warm.mixer.prepareNativeDecoderBuffer('native:5', 'owned.ogg', mode, 3);
    await warm.mixer.play({
      channel: 'native:5',
      file: 'owned.ogg',
      group: 'native',
      sourceMode: mode,
      nativeBufferPlayback: true,
      nativeDecoderBuffer: state,
      loopCount: 2,
    });
    const snapshot = warm.mixer.snapshot();
    await cold.mixer.restore(structuredClone(snapshot));
    assert.deepEqual(cold.mixer.snapshot(), snapshot);
    const left = warm.mixer.nativeDecoderBuffers.get('native:5'),
      right = cold.mixer.nativeDecoderBuffers.get('native:5');
    assert.equal(right.pcm.precision, 'browser-decoder');
    assert.equal(right.state.capacity, left.state.capacity);
    for (let c = 0; c < 2; c++)
      assert.deepEqual(right.buffer.getChannelData(c), left.buffer.getChannelData(c));
    assert.equal(right.sourceBuffer, cold.buffer);
    await warm.mixer.dispose();
    await cold.mixer.dispose();
  }
});
