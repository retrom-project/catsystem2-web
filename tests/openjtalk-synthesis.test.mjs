// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createOpenJTalkBackend } from '../src/audio/openjtalk-backend.mjs';
const root = process.env.CATSYSTEM2_OPENJTALK_RESOURCES,
  golden = JSON.parse(
    await readFile(new URL('./fixtures/openjtalk-original-golden.json', import.meta.url)),
  ),
  hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function fixture() {
  const dictionary = new Map();
  for (const name of ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic']) {
    const bytes = new Uint8Array(await readFile(join(root, 'dic', name)));
    assert.equal(hash(bytes), golden.rows[0].original.dictionary[name]);
    dictionary.set(name, bytes);
  }
  const voices = new Map();
  for (const row of golden.rows)
    if (!voices.has(row.voice)) {
      const bytes = new Uint8Array(
        await readFile(join(root, 'htvoice', 'mei', 'mei_' + row.voice + '.htsvoice')),
      );
      assert.equal(hash(bytes), row.original.voiceSHA256);
      voices.set(row.voice, bytes);
    }
  return { dictionary, voices };
}
test(
  'real models and parameter combinations retain original stream PCM bytes',
  { skip: !root },
  async () => {
    const { dictionary, voices } = await fixture(),
      session = await createOpenJTalkBackend({ dictionary });
    try {
      for (const row of golden.rows) {
        const result = await session.synthesize({ ...row, voice: voices.get(row.voice) });
        assert.equal(result.sampleRate, row.sampleRate);
        assert.equal(result.channels, 1);
        assert.equal(result.pcm16.length, row.samples);
        assert.equal(hash(new Uint8Array(result.pcm16.buffer)), row.pcmSHA256, row.voice);
      }
    } finally {
      session.close();
    }
  },
);
test(
  'model failure, repeated pitch and empty text preserve a reusable synthesis owner',
  { skip: !root },
  async () => {
    const { dictionary, voices } = await fixture(),
      session = await createOpenJTalkBackend({ dictionary }),
      voice = voices.get('normal');
    const synthesize = (options) => session.synthesize({ voice, text: 'こんにちは。', ...options });
    try {
      const normal = await synthesize({});
      assert.equal(hash(new Uint8Array(normal.pcm16.buffer)), golden.rows[0].pcmSHA256);
      const incompatible = Uint8Array.from(voice),
        at = Buffer.from(incompatible).indexOf('HTS_TTS_JPN');
      assert.ok(at >= 0);
      incompatible.set(new TextEncoder().encode('HTS_TTS_BAD'), at);
      for (const bad of [new TextEncoder().encode('broken model'), incompatible]) {
        await assert.rejects(synthesize({ voice: bad }), {
          code: 'CATSYSTEM2_OPENJTALK_RESOURCE',
          message: 'Open JTalk voice could not be opened',
        });
        assert.equal(
          hash(new Uint8Array((await synthesize({})).pcm16.buffer)),
          golden.rows[0].pcmSHA256,
        );
      }
      for (const pitch of [2, 2, 0])
        assert.equal(
          hash(new Uint8Array((await synthesize({ pitch })).pcm16.buffer)),
          pitch ? golden.pitchPlus2 : golden.rows[0].pcmSHA256,
        );
      const empty = await synthesize({ text: '' });
      assert.equal(empty.pcm16.length, 0);
      assert.equal(
        hash(new Uint8Array((await synthesize({})).pcm16.buffer)),
        golden.rows[0].pcmSHA256,
      );
    } finally {
      session.close();
    }
    await assert.rejects(synthesize({}), /session is closed/);
  },
);
