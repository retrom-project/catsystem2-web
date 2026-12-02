// SPDX-License-Identifier: MPL-2.0
import { Binary } from '../binary.mjs';

const oggCRCTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index << 24;
  for (let i = 0; i < 8; i++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  return crc >>> 0;
});

// A prefix owner needs one complete, zero-origin Vorbis stream. This is only
// container evidence; synthesis and its precision still belong to the browser.
export function readVorbisBoundary(bytes) {
  const b = new Binary(bytes, 'Vorbis boundary');
  try {
    if (
      bytes.length < 58 ||
      !b.magic('OggS') ||
      b.u8(5) !== 2 ||
      b.u8(26) !== 1 ||
      b.u8(27) !== 30 ||
      b.u8(28) !== 1 ||
      !b.magic('vorbis', 29) ||
      b.u32(35) !== 0 ||
      b.u8(57) !== 1
    )
      return null;
    const channels = b.u8(39),
      sampleRate = b.u32(40),
      smallBlock = b.u8(56) & 15,
      largeBlock = b.u8(56) >>> 4,
      serial = b.u32(14),
      unknownGranule = 0xffffffffffffffffn;
    if (
      ![1, 2].includes(channels) ||
      sampleRate < 8000 ||
      sampleRate > 96000 ||
      smallBlock < 6 ||
      smallBlock > largeBlock ||
      largeBlock > 13
    )
      return null;
    let sequence = 0,
      packets = 0,
      continues = false,
      prefix = [],
      packetLength = 0,
      audioPages = 0,
      lastGranule = 0n;
    for (let at = 0; at < bytes.length; ) {
      b.range(at, 27);
      const flags = b.u8(at + 5),
        segments = b.u8(at + 26),
        granule = BigInt(b.u32(at + 6)) | (BigInt(b.u32(at + 10)) << 32n);
      if (
        !b.magic('OggS', at) ||
        b.u8(at + 4) !== 0 ||
        flags & ~7 ||
        (at && flags & 2) ||
        Boolean(flags & 1) !== continues ||
        !segments ||
        b.u32(at + 14) !== serial ||
        b.u32(at + 18) !== sequence++
      )
        return null;
      b.range(at + 27, segments);
      let end = at + 27 + segments,
        completedAudio = 0;
      for (let i = 0; i < segments; i++) {
        const size = b.u8(at + 27 + i),
          segment = b.range(end, size);
        prefix.push(...segment.subarray(0, Math.max(0, 7 - prefix.length)));
        packetLength += size;
        end += size;
        continues = size === 255;
        if (continues) continue;
        if (packets < 3) {
          if (
            prefix[0] !== [1, 3, 5][packets] ||
            String.fromCharCode(...prefix.slice(1)) !== 'vorbis' ||
            (packets === 0 && packetLength !== 30) ||
            (packets === 2 && i !== segments - 1)
          )
            return null;
        } else {
          if (!packetLength || prefix[0] & 1) return null;
          completedAudio++;
        }
        packets++;
        prefix = [];
        packetLength = 0;
      }
      let crc = 0;
      for (let i = at; i < end; i++) {
        const byte = i >= at + 22 && i < at + 26 ? 0 : bytes[i];
        crc = ((crc << 8) ^ oggCRCTable[(crc >>> 24) ^ byte]) >>> 0;
      }
      if (crc !== b.u32(at + 22)) return null;
      if (completedAudio) {
        // Nonzero initial PCM offsets must flush the second audio packet to
        // its own page (Vorbis I A.2). Three on the first audio page exclude
        // that separate beginning-trim shape without inferring a leading lag.
        if (!audioPages++ && completedAudio < 3) return null;
        if (granule === unknownGranule || granule < lastGranule) return null;
        lastGranule = granule;
      } else if (granule !== (audioPages ? unknownGranule : 0n)) return null;
      if (flags & 4)
        return end === bytes.length &&
          !continues &&
          completedAudio &&
          lastGranule > 0n &&
          lastGranule <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Object.freeze({
              channels,
              sampleRate,
              sampleFrames: Number(lastGranule),
              maxBlockFrames: 1 << largeBlock,
            })
          : null;
      at = end;
    }
  } catch {
    // A missing container boundary never grants a new decoder capability.
  }
  return null;
}

// The decoded AudioBuffer may use the browser output rate. Native decoder
// queries and loop positions retain the source rate and container units.
export function readAudioSource(bytes, decoded) {
  const b = new Binary(bytes, 'audio source');
  let fields = {
    codec: 'unknown',
    sampleRate: decoded?.sampleRate ?? null,
    channels: decoded?.numberOfChannels ?? null,
    bitsPerSample: null,
    pcmBytes: null,
    sampleFrames: null,
    durationSeconds: decoded?.duration ?? null,
  };
  if (bytes.length >= 12 && b.magic('RIFF') && b.str(8, 4) === 'WAVE') {
    let format = null,
      dataBytes = 0;
    for (let at = 12; at + 8 <= bytes.length; ) {
      const size = b.u32(at + 4);
      if (at + 8 + size > bytes.length) throw new Error('Truncated WAV chunk');
      if (b.str(at, 4) === 'fmt ') {
        if (size < 16) throw new Error('Truncated WAV format');
        const data = at + 8;
        format = {
          formatTag: b.u16(data),
          channels: b.u16(data + 2),
          sampleRate: b.u32(data + 4),
          averageBytesPerSecond: b.u32(data + 8),
          blockAlign: b.u16(data + 12),
          bitsPerSample: b.u16(data + 14),
          samplesPerBlock: size >= 20 ? b.u16(data + 18) : 0,
        };
      } else if (b.str(at, 4) === 'data') dataBytes += size;
      at += 8 + size + (size & 1);
    }
    if (!format) throw new Error('WAV format is absent');
    const adpcm = [2, 17].includes(format.formatTag);
    const sampleFrames = adpcm
      ? format.blockAlign
        ? Math.floor(dataBytes / format.blockAlign) * format.samplesPerBlock
        : 0
      : format.channels && format.bitsPerSample
        ? Math.floor(dataBytes / (format.channels * (format.bitsPerSample >>> 3)))
        : 0;
    const bitsPerSample = adpcm ? 16 : format.bitsPerSample;
    fields = {
      ...fields,
      ...format,
      codec: adpcm ? 'adpcm' : 'wav',
      dataBytes,
      bitsPerSample,
      sampleFrames,
      pcmBytes: adpcm ? sampleFrames * format.channels * 2 : dataBytes,
      durationSeconds: format.sampleRate
        ? sampleFrames / format.sampleRate
        : (decoded?.duration ?? null),
    };
  } else if (bytes.length >= 27 && b.magic('OggS')) {
    let stream = null,
      total = null,
      sampleRate = null,
      channels = null;
    for (let at = 0; at + 27 <= bytes.length; ) {
      if (!b.magic('OggS', at) || b.u8(at + 4) !== 0) throw new Error('Invalid Ogg page');
      const segments = b.u8(at + 26);
      b.range(at + 27, segments);
      let length = 0;
      for (let i = 0; i < segments; i++) length += b.u8(at + 27 + i);
      const data = at + 27 + segments;
      b.range(data, length);
      const serial = b.u32(at + 14),
        granule = BigInt(b.u32(at + 6)) | (BigInt(b.u32(at + 10)) << 32n);
      if (length >= 16 && b.u8(data) === 1 && b.str(data + 1, 6) === 'vorbis') {
        stream = serial;
        channels = b.u8(data + 11);
        sampleRate = b.u32(data + 12);
      }
      if (serial === stream && granule !== 0xffffffffffffffffn) total = granule;
      at = data + length;
    }
    if (sampleRate) {
      if (total !== null && total > BigInt(Number.MAX_SAFE_INTEGER))
        throw new Error('Ogg sample count exceeds exact browser addressing');
      fields = {
        ...fields,
        codec: 'ogg',
        sampleRate,
        channels,
        bitsPerSample: 16,
        sampleFrames: total === null ? null : Number(total),
        pcmBytes: total === null ? null : Number(total) * channels * 2,
        durationSeconds: total === null ? (decoded?.duration ?? null) : Number(total) / sampleRate,
      };
    }
  }
  return Object.freeze(fields);
}
