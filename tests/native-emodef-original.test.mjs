// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { NativePPIRuntime } from '../oracle/ppi-native-original.mjs';
import { loadUnicorn } from '../oracle/ppi-backend.mjs';
import { resolveEmotionDefinition } from '../src/native/emotion-definition.mjs';

test(
  'original emotion resolver and queries confirm signed scaling, texture selection and failure writes',
  { skip: !process.env.CATSYSTEM2_EMODEF_EXE },
  async () => {
    const bytes = await readFile(process.env.CATSYSTEM2_EMODEF_EXE);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      '5869b7d03a636c200f5042f0c3fc37878a362615bf724f58d47aec5eb8b2d44c',
    );
    const runtime = await NativePPIRuntime.open({ unicornFactory: loadUnicorn }),
      p = runtime.process;
    try {
      p.loadExecutable(bytes, (symbol) =>
        symbol.name === 'lstrcpyW'
          ? p.trap('lstrcpyW', 2, ([destination, source]) => {
              const data = p.stringBytes(source, true, true);
              p.write(destination, data);
              return destination;
            })
          : runtime.services.resolve(symbol),
      );
      const owner = p.allocate(256, true),
        size = p.allocate(32, true),
        emotion = p.allocate(116, true),
        name = p.allocate(128, true),
        out = p.allocate(256, true);
      const wide = (at, text) => p.write(at, new Uint8Array(Buffer.from(text + '\0', 'utf16le')));
      const owned = (at, text) => {
        const address = text.length < 8 ? at : p.allocate((text.length + 1) * 2, true);
        wide(address, text);
        if (address !== at) p.store(at, address);
        p.store(at + 16, text.length);
        p.store(at + 20, Math.max(7, text.length));
      };
      p.store(owner + 4, size);
      p.store(owner + 8, size + 32);
      p.store(size, 4);
      p.store(owner + 28, emotion);
      p.store(owner + 32, emotion + 116);
      owned(emotion + 4, 'em_13');
      owned(emotion + 28, 'scene_label');
      owned(emotion + 68, 'texture_full');
      owned(emotion + 92, 'texture_half');
      owned(owner + 40, 'stop_label');
      for (const [
        scale,
        textureScale,
        emotionScale,
        half,
        x,
        y,
        correctionX,
        correctionY,
        query,
      ] of [
        [100, 54, 100, 1, -120, -100, 0, 0, 'em_13'],
        [56, 54, 100, 1, -120, -100, -7, 11, 'em_13'],
        [100, 50, 100, 1, 0, 0, 0, 0, 'em_13'],
        [100, 54, 13, 0, 0, 0, 0, 0, 'em_13'],
        [100, 54, 22, 1, 0, 0, 0, 0, 'em_13'],
        [0x7fffffff, 100, 100, 1, 2, -3, 0, 0, 'em_13'],
        [100, 54, 100, 1, 0, 0, 0, 0, 'EM_13'],
      ]) {
        p.store(owner, textureScale);
        p.store(size + 28, scale);
        p.store(emotion + 52, x);
        p.store(emotion + 56, y);
        p.store(emotion + 60, emotionScale);
        p.store(emotion + 64, half);
        wide(name, query);
        p.zero(out, 256);
        p.store(out + 8, 0x12345678);
        const result = p.call(
            0x5ada50,
            [name, 4, correctionX, correctionY, out, out + 4, out + 8, out + 12],
            owner,
          ),
          expected = resolveEmotionDefinition(
            {
              textureScale,
              sizes: [{ id: 4, scale }],
              emotions: [
                {
                  name: 'em_13',
                  x,
                  y,
                  scale: emotionScale,
                  half,
                  large: 'texture_full',
                  small: 'texture_half',
                },
              ],
            },
            query,
            4,
            correctionX,
            correctionY,
          );
        assert.equal(result, expected ? 1 : 0);
        assert.deepEqual(
          [p.load(out) | 0, p.load(out + 4) | 0, p.load(out + 8) | 0],
          expected ? [expected.x, expected.y, expected.scale] : [0, 0, 0x12345678],
        );
        if (expected) assert.equal(p.string(out + 12, true), expected.texture);
      }
      assert.equal(p.call(0x5ad9a0, [], owner), 1);
      assert.equal(p.string(p.call(0x5ada00, [0], owner), true), 'em_13');
      assert.equal(p.string(p.call(0x5ad9c0, [0], owner), true), 'scene_label');
      assert.equal(p.call(0x5ada00, [0xffffffff], owner), 0);
      assert.equal(p.string(p.call(0x5ada40, [], owner), true), 'stop_label');
      const character = p.allocate(16, true),
        pose = p.allocate(16, true),
        metric = p.allocate(40, true);
      p.store(owner + 16, character);
      p.store(owner + 20, character + 16);
      p.store(character, 7);
      p.store(character + 4, pose);
      p.store(character + 8, pose + 16);
      p.store(pose, 3);
      p.store(pose + 4, metric);
      p.store(pose + 8, metric + 40);
      p.store(metric, 28);
      p.store(metric + 28, -7);
      p.store(metric + 32, 11);
      for (const ids of [
        [7, 3, 28],
        [8, 3, 28],
        [7, 4, 28],
        [7, 3, 29],
      ]) {
        p.store(out, 0x12345678);
        p.store(out + 4, 0x87654321);
        p.call(0x5adc10, [...ids, out, out + 4], owner);
        assert.deepEqual(
          [p.load(out) | 0, p.load(out + 4) | 0],
          ids[0] === 7 && ids[1] === 3 && ids[2] === 28 ? [-7, 11] : [0, 0],
        );
      }
    } finally {
      runtime.close();
    }
  },
);
