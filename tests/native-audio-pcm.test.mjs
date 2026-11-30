// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { NativePCMWindows, sourcePCM } from '../src/native/audio-pcm.mjs';
import { AudioMixer } from '../src/audio.mjs';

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
