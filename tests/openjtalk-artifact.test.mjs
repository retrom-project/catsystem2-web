// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { nativeEntryGraph } from '../scripts/check-native-entry.mjs';
import { fileURLToPath } from 'node:url';
import {
  NATIVE_OPENJTALK_SHA256,
  NATIVE_OPENJTALK_FILES,
} from '../src/native/openjtalk-artifact.mjs';
import { createOpenJTalk } from '../src/audio/openjtalk.mjs';
import { createOpenJTalkBackend } from '../src/audio/openjtalk-backend.mjs';
const root = new URL('../.local/vendor/openjtalk/', import.meta.url),
  hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
test('optional synthesis code has pinned public artifacts and current corresponding sources', async () => {
  const manifest = JSON.parse(await readFile(new URL('openjtalk-manifest.json', root)));
  for (const [name, expected] of Object.entries(NATIVE_OPENJTALK_SHA256))
    assert.equal(manifest.artifacts[name].sha256, expected);
  for (const [name, expected] of Object.entries(manifest.artifacts)) {
    assert.ok(NATIVE_OPENJTALK_FILES.includes(name));
    const bytes = await readFile(new URL(name, root));
    assert.equal(bytes.length, expected.bytes);
    assert.equal(hash(bytes), expected.sha256);
  }
  assert.equal(
    manifest.inputs.wrapperSHA256,
    hash(await readFile(new URL('../third_party/openjtalk/native-jtalk.c', import.meta.url))),
  );
  assert.equal(
    manifest.inputs.prepareScriptSHA256,
    hash(await readFile(new URL('../scripts/prepare-native-openjtalk.py', import.meta.url))),
  );
});
test('corresponding source artifact contains code and notices without dictionary/model or game binaries', async () => {
  const tar = gunzipSync(await readFile(new URL('openjtalk-source.tar.gz', root))),
    names = [];
  for (let at = 0; at + 512 <= tar.length && tar[at]; ) {
    const header = tar.subarray(at, at + 512),
      name = header.subarray(0, 100).toString().split('\0')[0],
      size =
        Number.parseInt(header.subarray(124, 136).toString().replaceAll('\0', '').trim(), 8) || 0;
    names.push(name);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  assert.ok(names.some((name) => name.endsWith('native-jtalk.c')));
  assert.ok(names.some((name) => name.endsWith('HTS_engine.c')));
  assert.ok(names.some((name) => name.endsWith('mecab/COPYING')));
  for (const name of names)
    assert.doesNotMatch(name, /mecab-naist-jdic|\.(?:htsvoice|dic|exe|dll)$/i);
});
test('dictionary charset admission rejects a different table encoding before starting synthesis', async () => {
  const sys = new Uint8Array(72);
  sys.set(new TextEncoder().encode('UTF-8'), 40);
  const dictionary = new Map(
    ['char.bin', 'matrix.bin', 'unk.dic'].map((name) => [name, new Uint8Array()]),
  );
  dictionary.set('sys.dic', sys);
  await assert.rejects(
    createOpenJTalkBackend({ dictionary }),
    /Unsupported Open JTalk dictionary charset: UTF-8/,
  );
});

test('the finite dedicated Worker entry and its backend belong to the ordinary module closure', async () => {
  const modules = await nativeEntryGraph(
    fileURLToPath(new URL('..', import.meta.url)),
    'src/audio/openjtalk.mjs',
    new Map(),
    { strict: true },
  );
  assert.ok(modules.includes('src/audio/openjtalk-worker.mjs'));
  assert.ok(modules.includes('src/audio/openjtalk-backend.mjs'));
});

test('Worker resource rejection retains its classification and initialization closes the owner', async (t) => {
  const previous = globalThis.Worker;
  let terminated = 0;
  globalThis.Worker = class {
    postMessage({ id }) {
      queueMicrotask(() =>
        this.onmessage({
          data: {
            id,
            error: 'Open JTalk voice could not be opened',
            code: 'CATSYSTEM2_OPENJTALK_RESOURCE',
          },
        }),
      );
    }
    terminate() {
      terminated++;
    }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.Worker;
    else globalThis.Worker = previous;
  });
  await assert.rejects(createOpenJTalk({ dictionary: new Map() }), {
    code: 'CATSYSTEM2_OPENJTALK_RESOURCE',
    message: 'Open JTalk voice could not be opened',
  });
  assert.equal(terminated, 1);
});
