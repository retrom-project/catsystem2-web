// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { loadNativeZlib, nativeInflate, nativeDeflate } from '../src/native/zlib.mjs';
import { authoredDeflateBytes } from './fixtures/deflate-fixture.mjs';
const golden = JSON.parse(
  await readFile(new URL('./fixtures/native-zlib-golden.json', import.meta.url), 'utf8'),
);
test('zlib 1.2.3 matches both original engine wrappers including partial and invalid streams', async () => {
  for (const row of golden.cases) {
    const input = new Uint8Array(Buffer.from(row.input, 'base64')),
      initial = new Uint8Array(row.capacity).fill(row.fill),
      actual = await nativeInflate(input, initial);
    assert.equal(actual.result, row.result, row.name);
    assert.deepEqual(actual.bytes, new Uint8Array(Buffer.from(row.output, 'base64')), row.name);
  }
});
test('level-9 deflate bytes and whole-block capacity behavior match 144 goldens from both original engines', async () => {
  const golden = JSON.parse(
    await readFile(new URL('./fixtures/native-deflate-golden.json', import.meta.url)),
  );
  for (const row of golden.cases) {
    const source = authoredDeflateBytes(row.length, row.pattern),
      actual = await nativeDeflate(source, new Uint8Array(row.capacity).fill(row.fill));
    assert.equal(actual.result, row.result, JSON.stringify(row));
    assert.equal(
      createHash('sha256').update(actual.bytes).digest('hex'),
      row.sha256,
      JSON.stringify(row),
    );
  }
});

test('cs2_inflate and cs2_deflate reject negative capacity, avoid overflow and stop early when full', async () => {
  const zlib = await loadNativeZlib();
  const payload = deflateSync(new Uint8Array(2 * 1024 * 1024));
  const input = zlib._malloc(payload.length);
  const guardSize = 64;
  const destSize = 32;
  const rawBuf = zlib._malloc(guardSize + destSize + guardSize);
  try {
    zlib.HEAPU8.set(payload, input);
    const sentinel = new Uint8Array(guardSize + destSize + guardSize).fill(0xa5);
    const destPtr = rawBuf + guardSize;

    // Negative capacity must fail with -1 and leave destination/guards untouched.
    for (const badCap of [-1, -4096, -0x80000000]) {
      zlib.HEAPU8.set(sentinel, rawBuf);
      assert.equal(zlib._cs2_inflate(destPtr, badCap, input, payload.length), -1);
      assert.deepEqual(
        zlib.HEAPU8.slice(rawBuf, rawBuf + sentinel.length),
        sentinel,
        `cs2_inflate negative capacity ${badCap}`,
      );
      assert.equal(zlib._cs2_deflate(destPtr, badCap, input, payload.length), -1);
      assert.deepEqual(
        zlib.HEAPU8.slice(rawBuf, rawBuf + sentinel.length),
        sentinel,
        `cs2_deflate negative capacity ${badCap}`,
      );
    }

    // Null pointer with non-zero length/capacity must fail safely.
    assert.equal(zlib._cs2_inflate(0, 16, input, payload.length), -1);
    assert.equal(zlib._cs2_inflate(destPtr, 16, 0, payload.length), -1);
    assert.equal(zlib._cs2_deflate(0, 16, input, payload.length), -1);
    assert.equal(zlib._cs2_deflate(destPtr, 16, 0, payload.length), -1);

    // Zero capacity returns immediately without modifying guards.
    zlib.HEAPU8.set(sentinel, rawBuf);
    assert.equal(zlib._cs2_inflate(destPtr, 0, input, payload.length), 0);
    assert.deepEqual(zlib.HEAPU8.slice(rawBuf, rawBuf + sentinel.length), sentinel);

    // Inflating a 2 MiB compressed zero stream into a 32-byte buffer stops early without overflowing guards.
    zlib.HEAPU8.set(sentinel, rawBuf);
    const t0 = performance.now();
    const inflated = zlib._cs2_inflate(destPtr, destSize, input, payload.length);
    const elapsedMs = performance.now() - t0;
    assert.equal(inflated, destSize);
    assert.ok(elapsedMs < 100, `Expected early inflate break, took ${elapsedMs.toFixed(2)}ms`);
    assert.deepEqual(
      zlib.HEAPU8.slice(rawBuf, rawBuf + guardSize),
      new Uint8Array(guardSize).fill(0xa5),
    );
    assert.deepEqual(zlib.HEAPU8.slice(destPtr, destPtr + destSize), new Uint8Array(destSize));
    assert.deepEqual(
      zlib.HEAPU8.slice(destPtr + destSize, rawBuf + sentinel.length),
      new Uint8Array(guardSize).fill(0xa5),
    );

    // Multi-block deflate (> 65536 bytes compressed) with insufficient capacity preserves guards and reports full size.
    const incompressible = new Uint8Array(80_000);
    let state = 0x12345678;
    for (let i = 0; i < incompressible.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      incompressible[i] = state >>> 24;
    }
    const bigIn = zlib._malloc(incompressible.length);
    try {
      zlib.HEAPU8.set(incompressible, bigIn);
      zlib.HEAPU8.set(sentinel, rawBuf);
      const total = zlib._cs2_deflate(destPtr, destSize, bigIn, incompressible.length);
      assert.ok(total > 65536, `Expected multi-block deflate > 65536, got ${total}`);
      assert.deepEqual(
        zlib.HEAPU8.slice(rawBuf, rawBuf + sentinel.length),
        sentinel,
        'cs2_deflate must not overwrite destination or guards when whole block exceeds capacity',
      );
    } finally {
      zlib._free(bigIn);
    }
  } finally {
    zlib._free(input);
    zlib._free(rawBuf);
  }
});
