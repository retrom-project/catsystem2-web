// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { readScene } from '../src/formats/scene.mjs';
import { NativeSceneReader } from '../src/native/scene-data.mjs';

function sceneBody(padding = 0) {
  const strings = new TextEncoder().encode(
      `\x01\x30next child\0\x01\x20Dialogue ${'x'.repeat(padding)}\0`,
    ),
    body = new Uint8Array(32 + strings.length),
    view = new DataView(body.buffer);
  [body.length - 16, 1, 8, 16, 2, 0, 0, 13].forEach((word, i) => view.setUint32(i * 4, word, true));
  body.set(strings, 32);
  return body;
}

function scene(body, { encoded = false, packed = true, level = 0 } = {}) {
  const payload = packed ? deflateSync(body, { level }) : body,
    file = new Uint8Array(16 + payload.length),
    view = new DataView(file.buffer);
  file.set(new TextEncoder().encode('CatScene'));
  view.setUint32(8, packed ? payload.length : 0, true);
  view.setUint32(12, body.length, true);
  file.set(payload, 16);
  if (encoded) {
    const blocks = Math.floor(file.length / 16),
      stateAt = blocks * 4 - 4,
      step = view.getUint32(stateAt + 4, true);
    let key = view.getUint32(stateAt, true) ^ step;
    for (let at = 16; at < blocks * 16 - 12; at += 4) {
      if (at === stateAt) {
        at += 4;
        continue;
      }
      view.setUint32(at, view.getUint32(at, true) ^ key, true);
      key = (key + step) >>> 0;
    }
  }
  return file;
}

async function assertBoth(file, padding = 0) {
  const parsed = await readScene(file),
    reader = new NativeSceneReader();
  assert.equal(parsed.lines[0].text, 'next child');
  assert.equal(parsed.lines[1].text, `Dialogue ${'x'.repeat(padding)}`);
  assert.equal(await reader.load(file), true);
  assert.equal(reader.type(0, -1), 2);
  assert.equal(new TextDecoder().decode(reader.text(0, 1)), parsed.lines[1].text);
}

test('both CST readers decode the self-keyed DWORD body without changing source bytes', async () => {
  for (let padding = 0; padding < 32; padding++) {
    const file = scene(sceneBody(padding), { encoded: true }),
      snapshot = file.slice();
    await assertBoth(file, padding);
    assert.deepEqual(file, snapshot);
    // Reading a view must use its own origin for key and DWORD offsets.
    const storage = new Uint8Array(file.length + 9);
    storage.set(file, 5);
    await assertBoth(storage.subarray(5, 5 + file.length), padding);
    const buffer = Buffer.alloc(file.length + 13);
    buffer.set(file, 7);
    const member = buffer.subarray(7, 7 + file.length),
      before = Buffer.from(buffer);
    await assertBoth(member, padding);
    await assertBoth(member, padding);
    assert.deepEqual(buffer, before);
  }
});

test('ordinary compressed and uncompressed CST members retain their normal path', async () => {
  for (const packed of [true, false]) await assertBoth(scene(sceneBody(), { packed }));
});

test('translated CST records use the verified decoded member bounds when the inner size is stale', async () => {
  for (const packed of [true, false])
    for (const delta of [-7, 93]) {
      const body = sceneBody(),
        view = new DataView(body.buffer);
      view.setUint32(0, body.length - 16 + delta, true);
      await assertBoth(scene(body, { packed }));
    }
});

test('a stale CST size never permits a record outside the decoded member', async () => {
  const body = sceneBody(),
    view = new DataView(body.buffer),
    reader = new NativeSceneReader();
  view.setUint32(0, body.length + 4096, true);
  view.setUint32(28, body.length, true);
  assert.equal(await reader.load(scene(body)), true);
  assert.equal(reader.text(0, 1), null);
  assert.throws(() => reader.type(0, 1), /exceeds/);
  await assert.rejects(readScene(scene(body)), /exceeds/);
});

test('short encoded CST recovers the overwritten state only through a verified fixed-Huffman prefix', async () => {
  const flags = new Set();
  for (const level of [1, 2, 6, 9])
    for (let padding = 0; padding < 16; padding++) {
      const body = sceneBody(padding),
        plain = scene(body, { level }),
        file = scene(body, { encoded: true, level }),
        snapshot = file.slice();
      assert.equal(Math.floor(file.length / 16), 4);
      flags.add(plain[17]);
      assert.equal(new DataView(file.buffer).getUint32(16, true), body.length);
      await assertBoth(file, padding);
      assert.deepEqual(file, snapshot);
      if (padding === 0) {
        const source = Buffer.concat([Buffer.alloc(5), file]),
          member = source.subarray(5),
          before = Buffer.from(source);
        await assertBoth(member, padding);
        await assertBoth(member, padding);
        assert.deepEqual(source, before);
      }
      file[file.length - 1] ^= 1;
      await assert.rejects(readScene(file));
      await assert.rejects(new NativeSceneReader().load(file));
    }
  assert.deepEqual(
    [...flags].sort((a, b) => a - b),
    [0x01, 0x5e, 0x9c, 0xda],
  );
});

test('encoded CST rejection checks inflation and every table, block and line', async () => {
  const corruptions = [
    (b, v) => v.setUint32(0, b.length, true),
    (_b, v) => v.setUint32(4, 0xffffffff, true),
    (_b, v) => v.setUint32(8, 0, true),
    (_b, v) => v.setUint32(12, 17, true),
    (_b, v) => v.setUint32(16, 3, true),
    (_b, v) => v.setUint32(20, 2, true),
    (_b, v) => v.setUint32(24, 0xffffffff, true),
    (b) => {
      b[32] = 0;
    },
    (b) => {
      b[b.length - 1] = 65;
    },
  ];
  for (const corrupt of corruptions) {
    const body = sceneBody();
    corrupt(body, new DataView(body.buffer));
    const file = scene(body, { encoded: true });
    await assert.rejects(readScene(file));
    await assert.rejects(new NativeSceneReader().load(file));
  }
  const understated = scene(sceneBody(), { encoded: true });
  const view = new DataView(understated.buffer);
  view.setUint32(12, view.getUint32(12, true) - 1, true);
  await assert.rejects(readScene(understated));
  await assert.rejects(new NativeSceneReader().load(understated));
  const damaged = scene(sceneBody(), { encoded: true });
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(readScene(damaged));
  await assert.rejects(new NativeSceneReader().load(damaged));
});

test('tiny, truncated and oversized encoded candidates cannot bypass the CST bounds', async () => {
  for (let length = 0; length < 48; length++) {
    const tiny = new Uint8Array(length);
    tiny.set(new TextEncoder().encode('CatScene').subarray(0, length));
    await assert.rejects(readScene(tiny));
    if (length === 16) await assert.rejects(new NativeSceneReader().load(tiny));
    else if (length > 16) assert.equal(await new NativeSceneReader().load(tiny), false);
  }
  const file = scene(sceneBody(), { encoded: true });
  await assert.rejects(readScene(file.subarray(0, file.length - 1)));
  assert.equal(await new NativeSceneReader().load(file.subarray(0, file.length - 1)), false);
  new DataView(file.buffer).setUint32(12, 256 * 1024 * 1024 + 1, true);
  await assert.rejects(readScene(file), /Invalid inflated size/);
  await assert.rejects(new NativeSceneReader().load(file), /Invalid inflated size/);
});

function omitFinalChecksumZero(file) {
  assert.equal(file.at(-1), 0);
  const shortened = file.slice(0, -1);
  new DataView(shortened.buffer).setUint32(8, shortened.length - 16, true);
  return shortened;
}

test('CST missing only a final zero checksum byte retains full stream and structure validation', async () => {
  // Pick two independent authored bodies whose Adler-32 low byte is zero.
  const bodies = [];
  for (let n = 0; bodies.length < 2; n++) {
    const body = sceneBody(n),
      file = scene(body, { level: 6 });
    if (file.at(-1) === 0) bodies.push({ n, body, file });
  }
  for (const { n, body, file } of bodies) {
    await assertBoth(file, n);
    const shortened = omitFinalChecksumZero(file),
      buffer = Buffer.concat([Buffer.alloc(7), shortened]),
      source = buffer.subarray(7),
      snapshot = Buffer.from(buffer);
    await assertBoth(source, n);
    await assertBoth(source, n);
    assert.deepEqual(buffer, snapshot);
    const corrupt = shortened.slice();
    corrupt[corrupt.length - 1] ^= 1;
    for (const invalid of [corrupt, shortened.slice(0, -1)]) {
      new DataView(invalid.buffer).setUint32(8, invalid.length - 16, true);
      await assert.rejects(readScene(invalid));
      await assert.rejects(new NativeSceneReader().load(invalid));
    }
    const badBody = body.slice();
    badBody[0]++;
    badBody[badBody.length - 2]--;
    const malformed = omitFinalChecksumZero(scene(badBody, { level: 6 }));
    await assert.rejects(readScene(malformed));
    await assert.rejects(new NativeSceneReader().load(malformed));
    const oversized = shortened.slice();
    new DataView(oversized.buffer).setUint32(12, 256 * 1024 * 1024 + 1, true);
    await assert.rejects(readScene(oversized));
    await assert.rejects(new NativeSceneReader().load(oversized));
  }
});
